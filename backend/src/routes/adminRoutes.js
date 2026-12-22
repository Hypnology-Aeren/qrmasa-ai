const express = require('express');
const db = require('../db');
const { requireAdmin } = require('../middleware/auth');
const { formatProduct, getVenueReviewsData } = require('./venueRoutes');
const { getTableBillSummary, round2 } = require('./orderRoutes');
const { generateSecureToken } = require('../utils/security');

const router = express.Router();

router.use(requireAdmin);

function resolveVenueId(req, rawVenueId) {
  if (req.user && req.user.role === 'RESTAURANT') {
    const managed = Number(req.user.managed_venue_id);
    if (!Number.isFinite(managed) || managed <= 0) {
      const err = new Error('Bu restoran hesabına atanmış bir işletme bulunamadı.');
      err.status = 403;
      throw err;
    }
    return managed;
  }
  const parsed = Number(rawVenueId || 1);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function assertVenueOwnership(req, resourceVenueId) {
  if (
    req.user &&
    req.user.role === 'RESTAURANT' &&
    Number(resourceVenueId) !== Number(req.user.managed_venue_id)
  ) {
    const err = new Error('Bu işlem yalnızca kendi işletmenize ait kayıtlar için yapılabilir.');
    err.status = 403;
    throw err;
  }
}

router.get('/dashboard', async (req, res) => {
  try {
    const venueId = resolveVenueId(req, req.query.venueId);

    const [
      ordersStats,
      paymentStats,
      periodRevenueRes,
      periodOrdersRes,
      productsCountRes,
      activeSessionsRes,
      topProductsRes,
    ] = await Promise.all([
      db.query(
        `SELECT
          COUNT(*)::int AS total_orders,
          COUNT(*) FILTER (WHERE status = 'PENDING')::int AS pending_orders,
          COUNT(*) FILTER (WHERE status = 'PREPARING')::int AS preparing_orders,
          COUNT(*) FILTER (WHERE status = 'READY')::int AS ready_orders,
          COUNT(*) FILTER (WHERE status = 'SERVED')::int AS served_orders
         FROM orders
         WHERE venue_id = $1`,
        [venueId]
      ),
      db.query(
        `SELECT COALESCE(SUM(p.amount), 0) AS total_revenue
         FROM payments p
         JOIN table_sessions ts ON ts.id = p.table_session_id
         WHERE ts.venue_id = $1 AND p.status = 'SUCCESS'`,
        [venueId]
      ),
      db.query(
        `SELECT
          COALESCE(SUM(p.amount) FILTER (WHERE COALESCE(p.completed_at, p.created_at) >= CURRENT_DATE), 0) AS day_rev,
          COALESCE(SUM(p.amount) FILTER (WHERE COALESCE(p.completed_at, p.created_at) >= NOW() - INTERVAL '7 days'), 0) AS week_rev,
          COALESCE(SUM(p.amount) FILTER (WHERE COALESCE(p.completed_at, p.created_at) >= NOW() - INTERVAL '30 days'), 0) AS month_rev,
          COALESCE(SUM(p.amount), 0) AS all_rev
         FROM payments p
         JOIN table_sessions ts ON ts.id = p.table_session_id
         WHERE ts.venue_id = $1 AND p.status = 'SUCCESS'`,
        [venueId]
      ),
      db.query(
        `SELECT
          COUNT(*) FILTER (WHERE status <> 'CANCELLED' AND created_at >= CURRENT_DATE)::int AS day_ord,
          COUNT(*) FILTER (WHERE status <> 'CANCELLED' AND created_at >= NOW() - INTERVAL '7 days')::int AS week_ord,
          COUNT(*) FILTER (WHERE status <> 'CANCELLED' AND created_at >= NOW() - INTERVAL '30 days')::int AS month_ord,
          COUNT(*) FILTER (WHERE status <> 'CANCELLED')::int AS all_ord
         FROM orders
         WHERE venue_id = $1`,
        [venueId]
      ),
      db.query(
        `SELECT COUNT(*)::int AS total_products
         FROM products
         WHERE venue_id = $1 AND is_available = TRUE`,
        [venueId]
      ),
      db.query(
        `SELECT COUNT(*)::int AS active_tables
         FROM table_sessions
         WHERE venue_id = $1 AND status IN ('OPEN', 'PARTIALLY_PAID')`,
        [venueId]
      ),
      db.query(
        `SELECT p.id, p.name, p.price, p.order_count, p.is_popular,
                COALESCE(SUM(oi.quantity), 0)::int AS sold_qty,
                COALESCE(SUM(oi.line_total), 0) AS sold_revenue
         FROM products p
         LEFT JOIN order_items oi ON oi.product_id = p.id
         LEFT JOIN orders o ON o.id = oi.order_id AND o.status <> 'CANCELLED'
         WHERE p.venue_id = $1
         GROUP BY p.id
         ORDER BY sold_qty DESC, p.order_count DESC
         LIMIT 5`,
        [venueId]
      ),
    ]);

    const pr = periodRevenueRes.rows[0] || {};
    const po = periodOrdersRes.rows[0] || {};

    return res.json({
      stats: {
        ...ordersStats.rows[0],
        totalRevenue: Number(paymentStats.rows[0]?.total_revenue || 0),
        totalProducts: Number(productsCountRes.rows[0]?.total_products || 0),
        activeTables: Number(activeSessionsRes.rows[0]?.active_tables || 0),
        periodStats: {
          day: { revenue: Number(pr.day_rev || 0), orders: Number(po.day_ord || 0) },
          week: { revenue: Number(pr.week_rev || 0), orders: Number(po.week_ord || 0) },
          month: { revenue: Number(pr.month_rev || 0), orders: Number(po.month_ord || 0) },
          all: { revenue: Number(pr.all_rev || 0), orders: Number(po.all_ord || 0) },
        },
      },
      topProducts: topProductsRes.rows.map((p) => ({
        ...p,
        productId: p.id,
        productName: p.name,
        price: Number(p.price),
        orderCount: Number(p.order_count),
        totalQty: Number(p.sold_qty || p.order_count || 0),
        totalRevenue: Number(p.sold_revenue || 0),
      })),
    });
  } catch (err) {
    console.error('[Admin Dashboard Error]', err);
    return res.status(500).json({ error: 'Yönetici istatistikleri alınamadı.' });
  }
});

router.get('/orders', async (req, res) => {
  try {
    const venueId = resolveVenueId(req, req.query.venueId);
    const statusFilter = req.query.status ? String(req.query.status).toUpperCase() : null;

    const params = [venueId];
    let statusClause = '';
    if (statusFilter && statusFilter !== 'ALL') {
      params.push(statusFilter);
      statusClause = `AND o.status = $2`;
    }

    const ordersRes = await db.query(
      `SELECT o.*, t.table_code, t.table_name, ts.status AS session_status
       FROM orders o
       JOIN table_sessions ts ON ts.id = o.table_session_id
       JOIN cafe_tables t ON t.id = ts.table_id
       WHERE o.venue_id = $1 ${statusClause}
       ORDER BY
         CASE o.status
           WHEN 'PENDING' THEN 1
           WHEN 'PREPARING' THEN 2
           WHEN 'READY' THEN 3
           WHEN 'SERVED' THEN 4
           ELSE 5
         END,
         o.created_at DESC
       LIMIT 100`,
      params
    );

    const orderIds = ordersRes.rows.map((o) => o.id);
    const itemsMap = {};

    if (orderIds.length > 0) {
      const placeholders = orderIds.map((_, idx) => `$${idx + 1}`).join(', ');
      const itemsRes = await db.query(
        `SELECT * FROM order_items WHERE order_id IN (${placeholders}) ORDER BY id ASC`,
        orderIds
      );

      for (const item of itemsRes.rows) {
        if (!itemsMap[item.order_id]) itemsMap[item.order_id] = [];
        itemsMap[item.order_id].push({
          id: item.id,
          productId: item.product_id,
          productName: item.product_name,
          quantity: Number(item.quantity),
          unitPrice: Number(item.unit_price),
          lineTotal: Number(item.line_total),
          removedIngredients: item.removed_ingredients || [],
          addedExtras: item.added_extras || [],
          itemNote: item.item_note || '',
          isPaid: Boolean(item.is_paid),
          paidByPaymentId: item.paid_by_payment_id || null,
        });
      }
    }

    const sessionIds = [...new Set(ordersRes.rows.map((o) => o.table_session_id))];
    const sessionTotalsMap = {};
    const sessionPaymentsMap = {};
    const paymentByIdMap = {};

    if (sessionIds.length > 0) {
      const sessPlaceholders = sessionIds.map((_, idx) => `$${idx + 1}`).join(', ');
      const [totalsRes, paysRes] = await Promise.all([
        db.query(
          `SELECT table_session_id,
                  COALESCE(SUM(total_amount) FILTER (WHERE status <> 'CANCELLED'), 0) AS session_total
           FROM orders
           WHERE table_session_id IN (${sessPlaceholders})
           GROUP BY table_session_id`,
          sessionIds
        ),
        db.query(
          `SELECT id, table_session_id, amount, provider
           FROM payments
           WHERE table_session_id IN (${sessPlaceholders}) AND status = 'SUCCESS'
           ORDER BY id ASC`,
          sessionIds
        ),
      ]);

      for (const row of totalsRes.rows) {
        sessionTotalsMap[row.table_session_id] = round2(Number(row.session_total || 0));
      }

      for (const p of paysRes.rows) {
        const payObj = {
          id: p.id,
          tableSessionId: p.table_session_id,
          amount: Number(p.amount || 0),
          provider: p.provider || '',
        };
        paymentByIdMap[p.id] = payObj;
        if (!sessionPaymentsMap[p.table_session_id]) {
          sessionPaymentsMap[p.table_session_id] = [];
        }
        sessionPaymentsMap[p.table_session_id].push(payObj);
      }
    }

    const orders = ordersRes.rows.map((o) => {
      const items = itemsMap[o.id] || [];
      const sessionTotal = sessionTotalsMap[o.table_session_id] || 0;
      const sessionPayments = sessionPaymentsMap[o.table_session_id] || [];
      const sessionPaid = round2(sessionPayments.reduce((acc, p) => acc + p.amount, 0));
      const sessionRemaining = Math.max(0, round2(sessionTotal - sessionPaid));
      const sessionFullyPaid = sessionTotal > 0 && sessionRemaining <= 0.01;
      const normalizedItems = items.map((it) => ({
        ...it,
        isPaid: Boolean(it.isPaid) && (Boolean(it.paidByPaymentId) || sessionFullyPaid),
      }));
      const unpaidItemsTotal = round2(
        normalizedItems.filter((it) => !it.isPaid).reduce((acc, it) => acc + it.lineTotal, 0)
      );

      let isPaid = false;
      let unpaidAmount = 0;
      let paymentMethod = null;

      if (o.status !== 'CANCELLED') {
        const allItemsMarkedPaid =
          normalizedItems.length > 0 && normalizedItems.every((it) => it.isPaid);
        isPaid = allItemsMarkedPaid || (Number(o.total_amount) > 0 && sessionRemaining <= 0.01);
        unpaidAmount = isPaid ? 0 : round2(Math.min(unpaidItemsTotal, sessionRemaining));

        if (isPaid) {
          const linkedIds = [
            ...new Set(normalizedItems.map((it) => it.paidByPaymentId).filter(Boolean)),
          ];
          const matchedPayments =
            linkedIds.length > 0
              ? linkedIds.map((id) => paymentByIdMap[id]).filter(Boolean)
              : sessionPayments;
          if (matchedPayments.length > 0) {
            const hasCash = matchedPayments.some((p) => p.provider === 'CASH');
            const hasNonCash = matchedPayments.some((p) => p.provider !== 'CASH');
            if (hasCash && hasNonCash) {
              paymentMethod = 'MIXED';
            } else if (hasCash) {
              paymentMethod = 'CASH';
            } else {
              paymentMethod = 'CARD';
            }
          }
        }
      }

      return {
        id: o.id,
        venueId: o.venue_id,
        tableSessionId: o.table_session_id,
        tableCode: o.table_code,
        tableName: o.table_name,
        sessionStatus: o.session_status,
        customerName: o.customer_name,
        status: o.status,
        note: o.note || '',
        totalAmount: Number(o.total_amount),
        isPaid,
        unpaidAmount,
        sessionRemainingAmount: sessionRemaining,
        paymentMethod,
        createdAt: o.created_at,
        updatedAt: o.updated_at,
        items: normalizedItems,
      };
    });

    return res.json({ orders });
  } catch (err) {
    console.error('[Admin Orders Error]', err);
    return res.status(500).json({ error: 'Sipariş listesi yüklenemedi.' });
  }
});

router.patch('/orders/:orderId/status', async (req, res) => {
  try {
    const orderId = Number(req.params.orderId);
    const { status } = req.body || {};
    const allowed = ['PENDING', 'PREPARING', 'READY', 'SERVED', 'CANCELLED'];

    if (!allowed.includes(status)) {
      return res.status(400).json({ error: 'Geçersiz sipariş durumu.' });
    }

    const updated = await db.withTransaction(async (tx) => {
      const currentRes = await tx.query('SELECT * FROM orders WHERE id = $1', [orderId]);
      if (currentRes.rows.length === 0) {
        const err = new Error('Sipariş bulunamadı.');
        err.status = 404;
        throw err;
      }

      const current = currentRes.rows[0];
      assertVenueOwnership(req, current.venue_id);

      if (current.status === 'CANCELLED' && status !== 'CANCELLED') {
        const err = new Error('İptal edilmiş sipariş tekrar aktif edilemez.');
        err.status = 400;
        throw err;
      }

      const cancelReason =
        status === 'CANCELLED'
          ? String(req.body?.cancelReason || 'Restoran tarafından iptal edildi').trim().slice(0, 200)
          : current.cancel_reason || '';

      // Sipariş iptal ediliyorsa ödeme kontrolü yap ve ürün sayaçlarını geri al
      if (status === 'CANCELLED' && current.status !== 'CANCELLED') {
        const itemsRes = await tx.query('SELECT * FROM order_items WHERE order_id = $1', [orderId]);
        const hasPaidItem = itemsRes.rows.some((it) => Boolean(it.is_paid));
        const activeAfterRes = await tx.query(
          `SELECT COALESCE(SUM(total_amount), 0) AS active_total
           FROM orders
           WHERE table_session_id = $1 AND status <> 'CANCELLED' AND id <> $2`,
          [current.table_session_id, orderId]
        );
        const paidCheckRes = await tx.query(
          `SELECT COALESCE(SUM(amount), 0) AS paid_total
           FROM payments
           WHERE table_session_id = $1 AND status = 'SUCCESS'`,
          [current.table_session_id]
        );
        const activeTotalAfterCancel = Number(activeAfterRes.rows[0]?.active_total || 0);
        const paidTotalCheck = Number(paidCheckRes.rows[0]?.paid_total || 0);

        if (hasPaidItem || activeTotalAfterCancel < paidTotalCheck - 0.01) {
          const err = new Error('Ödemesi alınmış sipariş iptal edilemez.');
          err.status = 400;
          throw err;
        }

        for (const item of itemsRes.rows) {
          await tx.query(
            `UPDATE products
             SET order_count = GREATEST(0, order_count - $1)
             WHERE id = $2`,
            [Number(item.quantity), item.product_id]
          );
        }
      }

      const upRes = await tx.query(
        `UPDATE orders
         SET status = $1, cancel_reason = $2, updated_at = CURRENT_TIMESTAMP
         WHERE id = $3
         RETURNING *`,
        [status, cancelReason, orderId]
      );

      if (status === 'CANCELLED') {
        const remOrders = await tx.query(
          `SELECT COALESCE(SUM(total_amount), 0) AS active_total,
                  COUNT(*)::int AS active_cnt
           FROM orders
           WHERE table_session_id = $1 AND status <> 'CANCELLED'`,
          [current.table_session_id]
        );
        const paidRes = await tx.query(
          `SELECT COALESCE(SUM(amount), 0) AS paid_total
           FROM payments
           WHERE table_session_id = $1 AND status = 'SUCCESS'`,
          [current.table_session_id]
        );
        const activeCnt = Number(remOrders.rows[0]?.active_cnt || 0);
        const activeTotal = Number(remOrders.rows[0]?.active_total || 0);
        const paidTotal = Number(paidRes.rows[0]?.paid_total || 0);
        if (activeCnt === 0 || activeTotal <= paidTotal + 0.01) {
          await tx.query(
            `UPDATE table_sessions
             SET status = 'CLOSED', closed_at = CURRENT_TIMESTAMP
             WHERE id = $1`,
            [current.table_session_id]
          );
        }
      }

      return upRes.rows[0];
    });

    return res.json({
      order: {
        ...updated,
        total_amount: Number(updated.total_amount),
      },
    });
  } catch (err) {
    console.error('[Admin Update Order Status Error]', err);
    return res.status(err.status || 500).json({
      error: err.message || 'Sipariş durumu güncellenemedi.',
    });
  }
});

router.post('/orders/:orderId/pay-cash', async (req, res) => {
  try {
    const orderId = Number(req.params.orderId);

    const result = await db.withTransaction(async (tx) => {
      const orderRes = await tx.query('SELECT * FROM orders WHERE id = $1', [orderId]);
      if (orderRes.rows.length === 0) {
        const err = new Error('Sipariş bulunamadı.');
        err.status = 404;
        throw err;
      }

      const order = orderRes.rows[0];
      assertVenueOwnership(req, order.venue_id);

      if (order.status === 'CANCELLED') {
        const err = new Error('İptal edilmiş sipariş için ödeme alınamaz.');
        err.status = 400;
        throw err;
      }
      if (order.status !== 'SERVED') {
        const err = new Error('Nakit ödeme yalnızca servis edilmiş siparişler için alınabilir.');
        err.status = 400;
        throw err;
      }

      const bill = await getTableBillSummary(order.table_session_id, tx);
      const targetOrder = bill?.orders.find((o) => o.id === orderId);
      const unpaidOrderItems = (targetOrder?.items || []).filter((it) => !it.isPaid);
      const unpaidOrderTotal = round2(
        unpaidOrderItems.reduce((acc, it) => acc + Number(it.lineTotal), 0)
      );

      if (
        !bill ||
        bill.remainingAmount <= 0.01 ||
        unpaidOrderItems.length === 0 ||
        unpaidOrderTotal <= 0.01
      ) {
        const err = new Error('Bu siparişin hesabı zaten ödenmiş.');
        err.status = 400;
        throw err;
      }

      const amountToPay = round2(Math.min(bill.remainingAmount, unpaidOrderTotal));
      const isFullRemaining = Math.abs(amountToPay - bill.remainingAmount) <= 0.01;
      const paymentMode = isFullRemaining ? 'FULL' : 'ITEM_SPLIT';
      const payerName =
        (req.body?.payerName && String(req.body.payerName).trim()) ||
        order.customer_name ||
        'Misafir';
      const checkoutToken = generateSecureToken('cash');
      const txRef = `NAKIT-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const splitInfo = {
        type: 'CASH_ORDER',
        method: 'CASH',
        orderId: order.id,
        itemIds: unpaidOrderItems.map((i) => i.id),
        recordedByUserId: req.user.id,
        recordedByRole: req.user.role,
      };

      const insertRes = await tx.query(
        `INSERT INTO payments (
          table_session_id, user_id, payer_name, payment_mode,
          split_info, amount, currency, provider, checkout_token,
          status, masked_card, transaction_ref, completed_at
        ) VALUES (
          $1, $2, $3, $4,
          $5::jsonb, $6, 'TRY', 'CASH', $7,
          'SUCCESS', 'Nakit', $8, CURRENT_TIMESTAMP
        ) RETURNING *`,
        [
          order.table_session_id,
          order.user_id || null,
          payerName,
          paymentMode,
          JSON.stringify(splitInfo),
          amountToPay,
          checkoutToken,
          txRef,
        ]
      );

      const payment = insertRes.rows[0];

      await tx.query(
        `UPDATE order_items
         SET is_paid = TRUE,
             paid_by_payment_id = COALESCE(paid_by_payment_id, $1)
         WHERE order_id = $2`,
        [payment.id, order.id]
      );

      const billAfter = await getTableBillSummary(order.table_session_id, tx);
      if (billAfter.remainingAmount <= 0.01) {
        for (const ord of billAfter.orders) {
          if (ord.status !== 'CANCELLED') {
            await tx.query(
              `UPDATE order_items
               SET is_paid = TRUE,
                   paid_by_payment_id = COALESCE(paid_by_payment_id, $1)
               WHERE order_id = $2`,
              [payment.id, ord.id]
            );
          }
        }
        await tx.query(
          `UPDATE table_sessions
           SET status = 'CLOSED', closed_at = COALESCE(closed_at, CURRENT_TIMESTAMP)
           WHERE id = $1`,
          [order.table_session_id]
        );
      } else if (bill.session.status !== 'CLOSED') {
        await tx.query(
          `UPDATE table_sessions
           SET status = 'PARTIALLY_PAID'
           WHERE id = $1`,
          [order.table_session_id]
        );
      }

      const finalBill = await getTableBillSummary(order.table_session_id, tx);
      return {
        payment: {
          ...payment,
          amount: Number(payment.amount),
        },
        billSummary: finalBill,
      };
    });

    return res.json(result);
  } catch (err) {
    console.error('[Admin Pay Order Cash Error]', err);
    return res.status(err.status || 500).json({
      error: err.message || 'Nakit ödeme kaydedilemedi.',
    });
  }
});

router.get('/products', async (req, res) => {
  try {
    const venueId = resolveVenueId(req, req.query.venueId);
    const categoriesRes = await db.query(
      'SELECT * FROM categories WHERE venue_id = $1 ORDER BY sort_order ASC, id ASC',
      [venueId]
    );
    const productsRes = await db.query(
      `SELECT p.*, c.name AS category_name
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.venue_id = $1
       ORDER BY c.sort_order ASC, p.id DESC`,
      [venueId]
    );

    return res.json({
      categories: categoriesRes.rows,
      products: productsRes.rows.map(formatProduct),
    });
  } catch (err) {
    console.error('[Admin Get Products Error]', err);
    return res.status(500).json({ error: 'Ürünler yüklenemedi.' });
  }
});

router.post('/categories', async (req, res) => {
  try {
    const { venueId: rawVenueId, name, icon = '', sortOrder = 10 } = req.body || {};
    const venueId = resolveVenueId(req, rawVenueId);
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Kategori adı zorunludur.' });
    }
    const insertRes = await db.query(
      `INSERT INTO categories (venue_id, name, icon, sort_order, is_active)
       VALUES ($1, $2, $3, $4, TRUE)
       RETURNING *`,
      [Number(venueId), String(name).trim(), String(icon), Number(sortOrder)]
    );
    return res.status(201).json({ category: insertRes.rows[0] });
  } catch (err) {
    console.error('[Admin Create Category Error]', err);
    return res.status(500).json({ error: 'Kategori eklenemedi.' });
  }
});

router.post('/products', async (req, res) => {
  try {
    const {
      venueId: rawVenueId,
      categoryId,
      name,
      description,
      price,
      imageUrl = 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=600',
      stock = 30,
      isAvailable = true,
      isPopular = false,
      spiceLevel = 0,
      satietyLevel = 'MEDIUM',
      calories = 450,
      prepTimeMinutes = 15,
      dietaryTags = [],
      allergens = [],
      ingredients = [],
      optionalExtras = [],
    } = req.body || {};
    const venueId = resolveVenueId(req, rawVenueId);

    if (!categoryId || !name || price === undefined) {
      return res.status(400).json({ error: 'Kategori, ürün adı ve fiyat zorunludur.' });
    }
    const parsedPrice = Number(price);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      return res.status(400).json({ error: 'Geçerli ve 0 veya üzeri bir fiyat giriniz.' });
    }
    const catCheck = await db.query(
      'SELECT id FROM categories WHERE id = $1 AND venue_id = $2',
      [Number(categoryId), Number(venueId)]
    );
    if (catCheck.rows.length === 0) {
      return res.status(400).json({ error: 'Seçilen kategori bu işletmeye ait değil.' });
    }

    const insertRes = await db.query(
      `INSERT INTO products (
        venue_id, category_id, name, description, price, image_url, stock,
        is_available, is_popular, spice_level, satiety_level, calories,
        prep_time_minutes, dietary_tags, allergens, ingredients, optional_extras
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        $8, $9, $10, $11, $12,
        $13, $14::jsonb, $15::jsonb, $16::jsonb, $17::jsonb
      ) RETURNING *`,
      [
        Number(venueId),
        Number(categoryId),
        String(name).trim(),
        String(description || name).trim(),
        parsedPrice,
        String(imageUrl || ''),
        Math.max(0, Number(stock)),
        Boolean(isAvailable),
        Boolean(isPopular),
        Math.min(3, Math.max(0, Number(spiceLevel || 0))),
        ['LIGHT', 'MEDIUM', 'FILLING'].includes(satietyLevel) ? satietyLevel : 'MEDIUM',
        Number(calories || 450),
        Number(prepTimeMinutes || 15),
        JSON.stringify(Array.isArray(dietaryTags) ? dietaryTags : []),
        JSON.stringify(Array.isArray(allergens) ? allergens : []),
        JSON.stringify(Array.isArray(ingredients) ? ingredients : []),
        JSON.stringify(Array.isArray(optionalExtras) ? optionalExtras : []),
      ]
    );

    return res.status(201).json({ product: formatProduct(insertRes.rows[0]) });
  } catch (err) {
    console.error('[Admin Create Product Error]', err);
    return res.status(500).json({ error: 'Ürün eklenirken bir hata oluştu.' });
  }
});

router.put('/products/:productId', async (req, res) => {
  try {
    const productId = Number(req.params.productId);
    const existingRes = await db.query('SELECT venue_id FROM products WHERE id = $1', [productId]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ error: 'Ürün bulunamadı.' });
    }
    assertVenueOwnership(req, existingRes.rows[0].venue_id);
    const {
      categoryId,
      name,
      description,
      price,
      imageUrl,
      stock,
      isAvailable,
      isPopular,
      spiceLevel,
      satietyLevel,
      allergens,
      dietaryTags,
      ingredients,
      optionalExtras,
    } = req.body || {};

    if (price !== undefined) {
      const parsedPrice = Number(price);
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        return res.status(400).json({ error: 'Geçerli ve 0 veya üzeri bir fiyat giriniz.' });
      }
    }
    if (categoryId !== undefined) {
      const catCheck = await db.query(
        'SELECT id FROM categories WHERE id = $1 AND venue_id = $2',
        [Number(categoryId), Number(existingRes.rows[0].venue_id)]
      );
      if (catCheck.rows.length === 0) {
        return res.status(400).json({ error: 'Seçilen kategori bu işletmeye ait değil.' });
      }
    }

    const updateRes = await db.query(
      `UPDATE products
       SET category_id = COALESCE($1, category_id),
           name = COALESCE($2, name),
           description = COALESCE($3, description),
           price = COALESCE($4, price),
           image_url = COALESCE($5, image_url),
           stock = COALESCE($6, stock),
           is_available = COALESCE($7, is_available),
           is_popular = COALESCE($8, is_popular),
           spice_level = COALESCE($9, spice_level),
           satiety_level = COALESCE($10, satiety_level),
           allergens = COALESCE($11::jsonb, allergens),
           dietary_tags = COALESCE($12::jsonb, dietary_tags),
           ingredients = COALESCE($13::jsonb, ingredients),
           optional_extras = COALESCE($14::jsonb, optional_extras)
       WHERE id = $15
       RETURNING *`,
      [
        categoryId !== undefined ? Number(categoryId) : null,
        name !== undefined ? String(name).trim() : null,
        description !== undefined ? String(description).trim() : null,
        price !== undefined ? Number(price) : null,
        imageUrl !== undefined ? String(imageUrl) : null,
        stock !== undefined ? Math.max(0, Number(stock)) : null,
        isAvailable !== undefined ? Boolean(isAvailable) : null,
        isPopular !== undefined ? Boolean(isPopular) : null,
        spiceLevel !== undefined ? Math.min(3, Math.max(0, Number(spiceLevel))) : null,
        satietyLevel !== undefined ? satietyLevel : null,
        Array.isArray(allergens) ? JSON.stringify(allergens) : null,
        Array.isArray(dietaryTags) ? JSON.stringify(dietaryTags) : null,
        Array.isArray(ingredients) ? JSON.stringify(ingredients) : null,
        Array.isArray(optionalExtras) ? JSON.stringify(optionalExtras) : null,
        productId,
      ]
    );

    if (updateRes.rows.length === 0) {
      return res.status(404).json({ error: 'Ürün bulunamadı.' });
    }

    return res.json({ product: formatProduct(updateRes.rows[0]) });
  } catch (err) {
    console.error('[Admin Update Product Error]', err);
    return res.status(err.status || 500).json({ error: err.message || 'Ürün güncellenemedi.' });
  }
});

router.patch('/products/:productId/stock', async (req, res) => {
  try {
    const productId = Number(req.params.productId);
    const existingRes = await db.query('SELECT venue_id FROM products WHERE id = $1', [productId]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ error: 'Ürün bulunamadı.' });
    }
    assertVenueOwnership(req, existingRes.rows[0].venue_id);
    const { stock, price, isAvailable, isPopular } = req.body || {};

    if (price !== undefined) {
      const parsedPrice = Number(price);
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        return res.status(400).json({ error: 'Geçerli ve 0 veya üzeri bir fiyat giriniz.' });
      }
    }

    const updateRes = await db.query(
      `UPDATE products
       SET stock = COALESCE($1, stock),
           price = COALESCE($2, price),
           is_available = COALESCE($3, is_available),
           is_popular = COALESCE($4, is_popular)
       WHERE id = $5
       RETURNING *`,
      [
        stock !== undefined ? Math.max(0, Number(stock)) : null,
        price !== undefined ? Math.max(0, Number(price)) : null,
        isAvailable !== undefined ? Boolean(isAvailable) : null,
        isPopular !== undefined ? Boolean(isPopular) : null,
        productId,
      ]
    );

    if (updateRes.rows.length === 0) {
      return res.status(404).json({ error: 'Ürün bulunamadı.' });
    }

    return res.json({ product: formatProduct(updateRes.rows[0]) });
  } catch (err) {
    console.error('[Admin Patch Stock Error]', err);
    return res.status(err.status || 500).json({ error: err.message || 'Stok ve fiyat bilgisi güncellenemedi.' });
  }
});

router.delete('/products/:productId', async (req, res) => {
  try {
    const productId = Number(req.params.productId);
    const existingRes = await db.query('SELECT venue_id FROM products WHERE id = $1', [productId]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ error: 'Ürün bulunamadı.' });
    }
    assertVenueOwnership(req, existingRes.rows[0].venue_id);
    const usedRes = await db.query(
      'SELECT COUNT(*)::int AS cnt FROM order_items WHERE product_id = $1',
      [productId]
    );

    if (Number(usedRes.rows[0]?.cnt || 0) > 0) {
      // Geçmiş sipariş bütünlüğünü korumak için satıştan kaldır
      await db.query('UPDATE products SET is_available = FALSE WHERE id = $1', [
        productId,
      ]);
      return res.json({ deleted: false, archived: true });
    }

    await db.query('DELETE FROM products WHERE id = $1', [productId]);
    return res.json({ deleted: true });
  } catch (err) {
    console.error('[Admin Delete Product Error]', err);
    return res.status(500).json({ error: 'Ürün silinemedi.' });
  }
});

router.get('/overview', async (req, res) => {
  try {
    if (!req.user || req.user.role !== 'ADMIN') {
      return res.status(403).json({
        error: 'Bu özet raporu yalnızca sistem yöneticisi tarafından görüntülenebilir.',
      });
    }

    const filterVenueId =
      req.query.venueId && String(req.query.venueId).toLowerCase() !== 'all'
        ? Number(req.query.venueId)
        : null;

    const [venuesRes, revenueRes, ordersRes, ratingRes, reviewsData] = await Promise.all([
      db.query(
        `SELECT id, slug, name, description, address, cover_image, is_open
         FROM venues
         ORDER BY id ASC`
      ),
      db.query(
        `SELECT ts.venue_id, COALESCE(SUM(p.amount), 0) AS total_revenue
         FROM payments p
         JOIN table_sessions ts ON ts.id = p.table_session_id
         WHERE p.status = 'SUCCESS'
         GROUP BY ts.venue_id`
      ),
      db.query(
        `SELECT venue_id,
                COUNT(*) FILTER (WHERE status <> 'CANCELLED')::int AS total_orders
         FROM orders
         GROUP BY venue_id`
      ),
      db.query(
        `SELECT venue_id,
                COUNT(*)::int AS total_reviews,
                COALESCE(ROUND(AVG(rating)::numeric, 1), 0) AS avg_rating,
                COUNT(*) FILTER (WHERE rating = 5)::int AS count_5,
                COUNT(*) FILTER (WHERE rating = 4)::int AS count_4,
                COUNT(*) FILTER (WHERE rating = 3)::int AS count_3,
                COUNT(*) FILTER (WHERE rating = 2)::int AS count_2,
                COUNT(*) FILTER (WHERE rating = 1)::int AS count_1
         FROM venue_reviews
         GROUP BY venue_id`
      ),
      getVenueReviewsData(filterVenueId, { includeHidden: true }),
    ]);

    const revMap = new Map(revenueRes.rows.map((r) => [Number(r.venue_id), round2(Number(r.total_revenue || 0))]));
    const ordMap = new Map(ordersRes.rows.map((r) => [Number(r.venue_id), Number(r.total_orders || 0)]));
    const rateMap = new Map(ratingRes.rows.map((r) => [Number(r.venue_id), r]));

    const restaurants = venuesRes.rows.map((v) => {
      const rate = rateMap.get(Number(v.id)) || {};
      return {
        id: Number(v.id),
        slug: v.slug,
        name: v.name,
        description: v.description || '',
        address: v.address || '',
        coverImage: v.cover_image || '',
        isOpen: Boolean(v.is_open),
        totalRevenue: revMap.get(Number(v.id)) || 0,
        totalOrders: ordMap.get(Number(v.id)) || 0,
        averageRating: Number(rate.avg_rating || 0),
        totalReviews: Number(rate.total_reviews || 0),
        ratingDistribution: {
          5: Number(rate.count_5 || 0),
          4: Number(rate.count_4 || 0),
          3: Number(rate.count_3 || 0),
          2: Number(rate.count_2 || 0),
          1: Number(rate.count_1 || 0),
        },
      };
    });

    const totalRevenue = round2(restaurants.reduce((acc, r) => acc + r.totalRevenue, 0));
    const totalOrders = restaurants.reduce((acc, r) => acc + r.totalOrders, 0);
    const allReviewsSummary = await getVenueReviewsData(null);

    return res.json({
      summary: {
        totalRevenue,
        totalOrders,
        totalVenues: restaurants.length,
        totalReviews: allReviewsSummary.summary.totalReviews,
        averageRating: allReviewsSummary.summary.averageRating,
      },
      restaurants,
      reviewsSummary: reviewsData.summary,
      reviews: reviewsData.reviews,
    });
  } catch (err) {
    console.error('[Admin Overview Error]', err);
    return res.status(500).json({ error: 'Yönetici özeti alınamadı.' });
  }
});

router.get('/reviews', async (req, res) => {
  try {
    let targetVenueId = null;
    if (req.user && req.user.role === 'RESTAURANT') {
      targetVenueId = Number(req.user.managed_venue_id || 1);
    } else if (req.query.venueId && String(req.query.venueId).toLowerCase() !== 'all') {
      targetVenueId = Number(req.query.venueId);
    }
    const data = await getVenueReviewsData(targetVenueId);
    return res.json(data);
  } catch (err) {
    console.error('[Admin Reviews Error]', err);
    return res.status(500).json({ error: 'Yorumlar alınamadı.' });
  }
});

router.get('/tables', async (req, res) => {
  try {
    const venueId = resolveVenueId(req, req.query.venueId);
    const tablesRes = await db.query(
      `SELECT t.*, v.slug AS venue_slug, v.name AS venue_name,
        (SELECT ts.id FROM table_sessions ts
         WHERE ts.table_id = t.id
           AND ts.status IN ('OPEN', 'PARTIALLY_PAID')
           AND EXISTS (
             SELECT 1 FROM orders o
             WHERE o.table_session_id = ts.id AND o.status <> 'CANCELLED'
           )
         ORDER BY ts.id DESC LIMIT 1) AS active_session_id,
        (SELECT ts.session_token FROM table_sessions ts
         WHERE ts.table_id = t.id
           AND ts.status IN ('OPEN', 'PARTIALLY_PAID')
           AND EXISTS (
             SELECT 1 FROM orders o
             WHERE o.table_session_id = ts.id AND o.status <> 'CANCELLED'
           )
         ORDER BY ts.id DESC LIMIT 1) AS active_session_token
       FROM cafe_tables t
       JOIN venues v ON v.id = t.venue_id
       WHERE t.venue_id = $1 AND t.is_active = TRUE
       ORDER BY t.id ASC`,
      [venueId]
    );
    const activeSessionIds = tablesRes.rows.map((t) => t.active_session_id).filter(Boolean);
    const tableTotalsMap = {};
    const tablePaidMap = {};
    const tableUnservedMap = {};

    if (activeSessionIds.length > 0) {
      const sessPlaceholders = activeSessionIds.map((_, idx) => `$${idx + 1}`).join(', ');
      const [totalsRes, paidRes] = await Promise.all([
        db.query(
          `SELECT table_session_id,
                  COALESCE(SUM(total_amount) FILTER (WHERE status <> 'CANCELLED'), 0) AS total_amount,
                  COUNT(*) FILTER (WHERE status IN ('PENDING', 'PREPARING', 'READY'))::int AS unserved_count
           FROM orders
           WHERE table_session_id IN (${sessPlaceholders})
           GROUP BY table_session_id`,
          activeSessionIds
        ),
        db.query(
          `SELECT table_session_id,
                  COALESCE(SUM(amount), 0) AS paid_amount
           FROM payments
           WHERE table_session_id IN (${sessPlaceholders}) AND status = 'SUCCESS'
           GROUP BY table_session_id`,
          activeSessionIds
        ),
      ]);

      for (const r of totalsRes.rows) {
        tableTotalsMap[r.table_session_id] = round2(Number(r.total_amount || 0));
        tableUnservedMap[r.table_session_id] = Number(r.unserved_count || 0);
      }
      for (const r of paidRes.rows) {
        tablePaidMap[r.table_session_id] = round2(Number(r.paid_amount || 0));
      }
    }

    const tables = tablesRes.rows.map((t) => {
      if (!t.active_session_id) {
        return {
          ...t,
          total_amount: 0,
          paid_amount: 0,
          remaining_amount: 0,
          all_orders_served: false,
        };
      }
      const totalAmount = tableTotalsMap[t.active_session_id] || 0;
      const paidAmount = tablePaidMap[t.active_session_id] || 0;
      const remainingAmount = Math.max(0, round2(totalAmount - paidAmount));
      return {
        ...t,
        total_amount: totalAmount,
        paid_amount: paidAmount,
        remaining_amount: remainingAmount,
        all_orders_served: (tableUnservedMap[t.active_session_id] || 0) === 0,
      };
    });

    return res.json({ tables });
  } catch (err) {
    console.error('[Admin Tables Error]', err);
    return res.status(500).json({ error: 'Masalar yüklenemedi.' });
  }
});

function getNextTableNumber(existingRows) {
  let maxNo = 0;
  for (const row of existingRows) {
    const match = String(row.table_code || '').match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNo) {
        maxNo = n;
      }
    }
  }
  return maxNo + 1;
}

function formatTableCode(num) {
  return `MASA-${String(num).padStart(2, '0')}`;
}

router.post('/tables', async (req, res) => {
  try {
    const { venueId: rawVenueId, tableCode, tableName, capacity = 4, count = 1, areaName = '' } =
      req.body || {};
    const venueId = resolveVenueId(req, rawVenueId);

    const venueRes = await db.query('SELECT id, slug, name FROM venues WHERE id = $1', [venueId]);
    if (venueRes.rows.length === 0) {
      return res.status(404).json({ error: 'İşletme bulunamadı.' });
    }
    const venue = venueRes.rows[0];
    assertVenueOwnership(req, venue.id);

    const parsedCapacity = Math.min(24, Math.max(1, Math.round(Number(capacity) || 4)));
    const parsedCount = Math.min(30, Math.max(1, Math.round(Number(count) || 1)));
    const cleanArea = String(areaName || '').trim();

    if (parsedCount > 1) {
      const createdTables = await db.withTransaction(async (tx) => {
        const existingRes = await tx.query('SELECT table_code FROM cafe_tables WHERE venue_id = $1', [
          venue.id,
        ]);
        const existingCodes = new Set(
          existingRes.rows.map((r) => String(r.table_code || '').toUpperCase())
        );
        let nextNum = getNextTableNumber(existingRes.rows);
        const inserted = [];

        for (let i = 0; i < parsedCount; i++) {
          let code = formatTableCode(nextNum);
          while (existingCodes.has(code)) {
            nextNum++;
            code = formatTableCode(nextNum);
          }
          existingCodes.add(code);
          const name = cleanArea ? `Masa ${nextNum} (${cleanArea})` : `Masa ${nextNum}`;
          const qrPayload = `qrmasa://venue/${venue.slug}/table/${code}`;
          const insRes = await tx.query(
            `INSERT INTO cafe_tables (venue_id, table_code, table_name, capacity, qr_code_payload, is_active)
             VALUES ($1, $2, $3, $4, $5, TRUE)
             RETURNING *`,
            [venue.id, code, name, parsedCapacity, qrPayload]
          );
          inserted.push({
            ...insRes.rows[0],
            venue_slug: venue.slug,
            venue_name: venue.name,
            total_amount: 0,
            paid_amount: 0,
            remaining_amount: 0,
            all_orders_served: false,
          });
          nextNum++;
        }
        return inserted;
      });

      return res.status(201).json({
        tables: createdTables,
        table: createdTables[0],
        createdCount: createdTables.length,
      });
    }

    // Tekli masa oluşturma
    const existingRes = await db.query(
      'SELECT id, table_code, is_active FROM cafe_tables WHERE venue_id = $1',
      [venue.id]
    );
    let normalizedCode = String(tableCode || '')
      .trim()
      .toUpperCase()
      .replace(/\s+/g, '-');

    const nextNum = getNextTableNumber(existingRes.rows);
    if (!normalizedCode) {
      normalizedCode = formatTableCode(nextNum);
    }

    if (!/^[A-Z0-9_-]{2,40}$/.test(normalizedCode)) {
      return res.status(400).json({
        error: 'Masa kodu 2-40 karakter olmalı ve yalnızca harf, rakam, tire (-) veya alt çizgi (_) içermelidir.',
      });
    }

    const cleanName = String(tableName || '').trim() || `Masa ${nextNum}`;
    const existingMatch = existingRes.rows.find(
      (r) => String(r.table_code || '').toUpperCase() === normalizedCode
    );

    if (existingMatch && existingMatch.is_active) {
      return res.status(409).json({ error: 'Bu masa kodu işletmenizde zaten kayıtlı.' });
    }

    const qrPayload = `qrmasa://venue/${venue.slug}/table/${normalizedCode}`;
    let row;
    if (existingMatch && !existingMatch.is_active) {
      const updRes = await db.query(
        `UPDATE cafe_tables
         SET table_name = $1,
             capacity = $2,
             qr_code_payload = $3,
             is_active = TRUE
         WHERE id = $4
         RETURNING *`,
        [cleanName, parsedCapacity, qrPayload, existingMatch.id]
      );
      row = updRes.rows[0];
    } else {
      const insRes = await db.query(
        `INSERT INTO cafe_tables (venue_id, table_code, table_name, capacity, qr_code_payload, is_active)
         VALUES ($1, $2, $3, $4, $5, TRUE)
         RETURNING *`,
        [venue.id, normalizedCode, cleanName, parsedCapacity, qrPayload]
      );
      row = insRes.rows[0];
    }

    const formatted = {
      ...row,
      venue_slug: venue.slug,
      venue_name: venue.name,
      total_amount: 0,
      paid_amount: 0,
      remaining_amount: 0,
      all_orders_served: false,
    };

    return res.status(201).json({ table: formatted, tables: [formatted] });
  } catch (err) {
    console.error('[Admin Create Table Error]', err);
    return res.status(err.status || 500).json({
      error: err.message || 'Masa ve QR kodu oluşturulamadı.',
    });
  }
});

router.patch('/tables/:tableId', async (req, res) => {
  try {
    const tableId = Number(req.params.tableId);
    const existingRes = await db.query(
      `SELECT t.*, v.slug AS venue_slug, v.name AS venue_name
       FROM cafe_tables t
       JOIN venues v ON v.id = t.venue_id
       WHERE t.id = $1`,
      [tableId]
    );
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ error: 'Masa bulunamadı.' });
    }
    const existing = existingRes.rows[0];
    assertVenueOwnership(req, existing.venue_id);

    const { tableName, capacity } = req.body || {};
    const nextName =
      tableName !== undefined && String(tableName).trim()
        ? String(tableName).trim()
        : existing.table_name;
    const nextCapacity =
      capacity !== undefined
        ? Math.min(24, Math.max(1, Math.round(Number(capacity) || existing.capacity)))
        : existing.capacity;

    const updRes = await db.query(
      `UPDATE cafe_tables
       SET table_name = $1,
           capacity = $2
       WHERE id = $3
       RETURNING *`,
      [nextName, nextCapacity, tableId]
    );

    return res.json({
      table: {
        ...updRes.rows[0],
        venue_slug: existing.venue_slug,
        venue_name: existing.venue_name,
      },
    });
  } catch (err) {
    console.error('[Admin Update Table Error]', err);
    return res.status(err.status || 500).json({
      error: err.message || 'Masa bilgileri güncellenemedi.',
    });
  }
});

router.post('/tables/:tableId/regenerate-qr', async (req, res) => {
  try {
    const tableId = Number(req.params.tableId);
    const existingRes = await db.query(
      `SELECT t.*, v.slug AS venue_slug, v.name AS venue_name
       FROM cafe_tables t
       JOIN venues v ON v.id = t.venue_id
       WHERE t.id = $1 AND t.is_active = TRUE`,
      [tableId]
    );
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ error: 'Masa bulunamadı.' });
    }
    const existing = existingRes.rows[0];
    assertVenueOwnership(req, existing.venue_id);

    const key = generateSecureToken('qr').slice(-8);
    const newPayload = `qrmasa://venue/${existing.venue_slug}/table/${existing.table_code}?k=${key}`;

    const updRes = await db.query(
      `UPDATE cafe_tables
       SET qr_code_payload = $1
       WHERE id = $2
       RETURNING *`,
      [newPayload, tableId]
    );

    return res.json({
      table: {
        ...updRes.rows[0],
        venue_slug: existing.venue_slug,
        venue_name: existing.venue_name,
      },
    });
  } catch (err) {
    console.error('[Admin Regenerate QR Error]', err);
    return res.status(err.status || 500).json({
      error: err.message || 'QR kodu yenilenemedi.',
    });
  }
});

router.delete('/tables/:tableId', async (req, res) => {
  try {
    const tableId = Number(req.params.tableId);
    const existingRes = await db.query('SELECT * FROM cafe_tables WHERE id = $1', [tableId]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ error: 'Masa bulunamadı.' });
    }
    const table = existingRes.rows[0];
    assertVenueOwnership(req, table.venue_id);

    const openOrdRes = await db.query(
      `SELECT COUNT(*)::int AS cnt
       FROM table_sessions ts
       WHERE ts.table_id = $1
         AND ts.status IN ('OPEN', 'PARTIALLY_PAID')
         AND EXISTS (
           SELECT 1 FROM orders o
           WHERE o.table_session_id = ts.id AND o.status <> 'CANCELLED'
         )`,
      [tableId]
    );
    if (Number(openOrdRes.rows[0]?.cnt || 0) > 0) {
      return res.status(400).json({
        error: 'Açık hesabı bulunan masa kaldırılamaz. Önce masa hesabını kapatın.',
      });
    }

    // table_sessions ON DELETE CASCADE olduğundan geçmiş oturumu/ödemesi olan masayı arşivle
    const sessCountRes = await db.query(
      'SELECT COUNT(*)::int AS cnt FROM table_sessions WHERE table_id = $1',
      [tableId]
    );
    if (Number(sessCountRes.rows[0]?.cnt || 0) > 0) {
      await db.query('UPDATE cafe_tables SET is_active = FALSE WHERE id = $1', [tableId]);
      return res.json({ deleted: false, archived: true });
    }

    await db.query('DELETE FROM cafe_tables WHERE id = $1', [tableId]);
    return res.json({ deleted: true });
  } catch (err) {
    console.error('[Admin Delete Table Error]', err);
    return res.status(err.status || 500).json({
      error: err.message || 'Masa kaldırılamadı.',
    });
  }
});

router.post('/tables/:tableId/pay-cash', async (req, res) => {
  try {
    const tableId = Number(req.params.tableId);
    const tableRes = await db.query('SELECT * FROM cafe_tables WHERE id = $1', [tableId]);
    if (tableRes.rows.length === 0) {
      return res.status(404).json({ error: 'Masa bulunamadı.' });
    }
    const table = tableRes.rows[0];
    assertVenueOwnership(req, table.venue_id);

    const result = await db.withTransaction(async (tx) => {
      const openSessRes = await tx.query(
        `SELECT * FROM table_sessions
         WHERE table_id = $1 AND status IN ('OPEN', 'PARTIALLY_PAID')
         ORDER BY id DESC LIMIT 1`,
        [tableId]
      );
      if (openSessRes.rows.length === 0) {
        const err = new Error('Bu masada açık bir hesap bulunmuyor.');
        err.status = 400;
        throw err;
      }

      const session = openSessRes.rows[0];
      const bill = await getTableBillSummary(session.id, tx);
      if (!bill || bill.totalAmount <= 0 || bill.remainingAmount <= 0.01) {
        const err = new Error('Bu masada ödenecek kalan hesap bulunmuyor.');
        err.status = 400;
        throw err;
      }

      const hasUnserved = bill.orders.some((o) =>
        ['PENDING', 'PREPARING', 'READY'].includes(o.status)
      );
      if (hasUnserved) {
        const err = new Error(
          'Masadaki tüm siparişler servis edilmeden nakit hesap kapatılamaz.'
        );
        err.status = 400;
        throw err;
      }

      const activeCustomerNames = [
        ...new Set(
          bill.orders
            .filter((o) => o.status !== 'CANCELLED')
            .map((o) => String(o.customerName || '').trim())
            .filter(Boolean)
        ),
      ];
      const payerName =
        (req.body?.payerName && String(req.body.payerName).trim()) ||
        (activeCustomerNames.length === 1 ? activeCustomerNames[0] : table.table_name);
      const checkoutToken = generateSecureToken('cash');
      const txRef = `NAKIT-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const splitInfo = {
        type: 'CASH_TABLE',
        method: 'CASH',
        tableId: table.id,
        recordedByUserId: req.user.id,
        recordedByRole: req.user.role,
      };

      const insertRes = await tx.query(
        `INSERT INTO payments (
          table_session_id, user_id, payer_name, payment_mode,
          split_info, amount, currency, provider, checkout_token,
          status, masked_card, transaction_ref, completed_at
        ) VALUES (
          $1, NULL, $2, 'FULL',
          $3::jsonb, $4, 'TRY', 'CASH', $5,
          'SUCCESS', 'Nakit', $6, CURRENT_TIMESTAMP
        ) RETURNING *`,
        [
          session.id,
          payerName,
          JSON.stringify(splitInfo),
          bill.remainingAmount,
          checkoutToken,
          txRef,
        ]
      );

      const payment = insertRes.rows[0];

      for (const ord of bill.orders) {
        if (ord.status !== 'CANCELLED') {
          await tx.query(
            `UPDATE order_items
             SET is_paid = TRUE,
                 paid_by_payment_id = COALESCE(paid_by_payment_id, $1)
             WHERE order_id = $2`,
            [payment.id, ord.id]
          );
        }
      }

      await tx.query(
        `UPDATE table_sessions
         SET status = 'CLOSED', closed_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [session.id]
      );

      const finalBill = await getTableBillSummary(session.id, tx);
      return {
        payment: {
          ...payment,
          amount: Number(payment.amount),
        },
        billSummary: finalBill,
      };
    });

    return res.json(result);
  } catch (err) {
    console.error('[Admin Pay Table Cash Error]', err);
    return res.status(err.status || 500).json({
      error: err.message || 'Nakit ödeme kaydedilemedi.',
    });
  }
});

router.post('/tables/:tableId/close', async (req, res) => {
  try {
    const tableId = Number(req.params.tableId);
    const tableRes = await db.query('SELECT * FROM cafe_tables WHERE id = $1', [tableId]);
    if (tableRes.rows.length === 0) {
      return res.status(404).json({ error: 'Masa bulunamadı.' });
    }
    assertVenueOwnership(req, tableRes.rows[0].venue_id);

    await db.withTransaction(async (tx) => {
      const openSessRes = await tx.query(
        `SELECT id FROM table_sessions
         WHERE table_id = $1 AND status IN ('OPEN', 'PARTIALLY_PAID')`,
        [tableId]
      );
      const sessIds = openSessRes.rows.map((r) => r.id);

      if (sessIds.length > 0) {
        const placeholders = sessIds.map((_, idx) => `$${idx + 1}`).join(', ');
        await tx.query(
          `UPDATE orders
           SET status = CASE WHEN status IN ('PENDING', 'PREPARING', 'READY') THEN 'SERVED' ELSE status END,
               updated_at = CURRENT_TIMESTAMP
           WHERE table_session_id IN (${placeholders})`,
          sessIds
        );
        await tx.query(
          `UPDATE table_sessions
           SET status = 'CLOSED', closed_at = CURRENT_TIMESTAMP
           WHERE id IN (${placeholders})`,
          sessIds
        );
      }
    });

    return res.json({ closed: true });
  } catch (err) {
    console.error('[Admin Close Table Error]', err);
    return res.status(err.status || 500).json({
      error: err.message || 'Masa oturumu kapatılamadı.',
    });
  }
});

router.get('/service-requests', async (req, res) => {
  try {
    const venueId = resolveVenueId(req, req.query.venueId);
    const reqRes = await db.query(
      `SELECT sr.*, t.table_code, t.table_name
       FROM service_requests sr
       JOIN cafe_tables t ON t.id = sr.table_id
       WHERE sr.venue_id = $1
         AND (sr.status = 'PENDING' OR sr.created_at >= NOW() - INTERVAL '1 day')
       ORDER BY CASE sr.status WHEN 'PENDING' THEN 0 ELSE 1 END, sr.created_at DESC
       LIMIT 30`,
      [venueId]
    );
    return res.json({
      requests: reqRes.rows.map((r) => ({
        id: r.id,
        venueId: r.venue_id,
        tableId: r.table_id,
        tableCode: r.table_code,
        tableName: r.table_name,
        requestType: r.request_type,
        note: r.note || '',
        status: r.status,
        createdAt: r.created_at,
        resolvedAt: r.resolved_at,
      })),
    });
  } catch (err) {
    console.error('[Admin Service Requests Error]', err);
    return res.status(err.status || 500).json({ error: err.message || 'Çağrılar yüklenemedi.' });
  }
});

router.patch('/service-requests/:id/resolve', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const existingRes = await db.query('SELECT venue_id FROM service_requests WHERE id = $1', [id]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ error: 'Çağrı kaydı bulunamadı.' });
    }
    assertVenueOwnership(req, existingRes.rows[0].venue_id);
    const updRes = await db.query(
      `UPDATE service_requests
       SET status = 'RESOLVED', resolved_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING *`,
      [id]
    );
    return res.json({ request: updRes.rows[0] });
  } catch (err) {
    console.error('[Admin Resolve Service Request Error]', err);
    return res.status(err.status || 500).json({ error: err.message || 'Çağrı kapatılamadı.' });
  }
});

router.post('/venues', async (req, res) => {
  try {
    if (req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Yeni restoran ekleme yetkisi sadece Sistem Yöneticisine aittir.' });
    }
    const { name, address = '', description = '', coverImage = '' } = req.body || {};
    const cleanName = String(name || '').trim();
    if (!cleanName) {
      return res.status(400).json({ error: 'Restoran adı zorunludur.' });
    }
    const slugBase = cleanName
      .toLocaleLowerCase('tr-TR')
      .replace(/ğ/g, 'g')
      .replace(/ü/g, 'u')
      .replace(/ş/g, 's')
      .replace(/ı/g, 'i')
      .replace(/ö/g, 'o')
      .replace(/ç/g, 'c')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'restoran';
    const slug = `${slugBase}-${Math.floor(100 + Math.random() * 900)}`;

    const createdVenue = await db.withTransaction(async (tx) => {
      const vRes = await tx.query(
        `INSERT INTO venues (slug, name, description, address, cover_image, is_open)
         VALUES ($1, $2, $3, $4, $5, TRUE)
         RETURNING *`,
        [
          slug,
          cleanName,
          String(description || '').trim(),
          String(address || '').trim(),
          String(coverImage || '').trim(),
        ]
      );
      const venue = vRes.rows[0];
      await tx.query(
        `INSERT INTO categories (venue_id, name, icon, sort_order, is_active)
         VALUES ($1, 'Ana Menü', 'restaurant', 1, TRUE)`,
        [venue.id]
      );
      const qrKey = generateSecureToken('k').slice(0, 12);
      await tx.query(
        `INSERT INTO cafe_tables (venue_id, table_code, table_name, capacity, qr_code_payload, is_active)
         VALUES ($1, 'MASA-01', 'Masa 1', 4, $2, TRUE)`,
        [venue.id, `qrmasa://enter/${slug}/MASA-01?k=${qrKey}`]
      );
      return venue;
    });

    return res.status(201).json({ venue: createdVenue });
  } catch (err) {
    console.error('[Admin Create Venue Error]', err);
    return res.status(err.status || 500).json({ error: err.message || 'Restoran eklenemedi.' });
  }
});

router.patch('/venues/:venueId/status', async (req, res) => {
  try {
    if (req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'İşletme durumunu değiştirme yetkisi sadece Sistem Yöneticisine aittir.' });
    }
    const venueId = Number(req.params.venueId);
    const { isOpen } = req.body || {};
    const updRes = await db.query(
      'UPDATE venues SET is_open = $1 WHERE id = $2 RETURNING id, name, slug, is_open',
      [Boolean(isOpen), venueId]
    );
    if (updRes.rows.length === 0) {
      return res.status(404).json({ error: 'Restoran bulunamadı.' });
    }
    return res.json({ venue: updRes.rows[0] });
  } catch (err) {
    console.error('[Admin Venue Status Error]', err);
    return res.status(500).json({ error: 'Restoran durumu güncellenemedi.' });
  }
});

router.patch('/reviews/:reviewId/visibility', async (req, res) => {
  try {
    if (req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Yorum moderasyon yetkisi sadece Sistem Yöneticisine aittir.' });
    }
    const reviewId = Number(req.params.reviewId);
    const { isHidden } = req.body || {};
    const updRes = await db.query(
      'UPDATE venue_reviews SET is_hidden = $1 WHERE id = $2 RETURNING *',
      [Boolean(isHidden), reviewId]
    );
    if (updRes.rows.length === 0) {
      return res.status(404).json({ error: 'Yorum bulunamadı.' });
    }
    return res.json({ review: updRes.rows[0] });
  } catch (err) {
    console.error('[Admin Review Visibility Error]', err);
    return res.status(500).json({ error: 'Yorum görünürlüğü güncellenemedi.' });
  }
});

router.delete('/reviews/:reviewId', async (req, res) => {
  try {
    if (req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Yorum silme yetkisi sadece Sistem Yöneticisine aittir.' });
    }
    const reviewId = Number(req.params.reviewId);
    const delRes = await db.query('DELETE FROM venue_reviews WHERE id = $1 RETURNING id', [reviewId]);
    if (delRes.rows.length === 0) {
      return res.status(404).json({ error: 'Yorum bulunamadı.' });
    }
    return res.json({ deleted: true });
  } catch (err) {
    console.error('[Admin Delete Review Error]', err);
    return res.status(500).json({ error: 'Yorum silinemedi.' });
  }
});

module.exports = router;
