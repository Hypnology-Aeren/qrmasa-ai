const express = require('express');
const db = require('../db');
const { optionalAuth, requireAuth } = require('../middleware/auth');

const router = express.Router();

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

async function getTableBillSummary(tableSessionId, client = db) {
  const sessionRes = await client.query(
    `SELECT ts.*, t.table_code, t.table_name, v.name AS venue_name, v.slug AS venue_slug
     FROM table_sessions ts
     JOIN cafe_tables t ON t.id = ts.table_id
     JOIN venues v ON v.id = ts.venue_id
     WHERE ts.id = $1`,
    [tableSessionId]
  );

  if (sessionRes.rows.length === 0) {
    return null;
  }
  const session = sessionRes.rows[0];

  const ordersRes = await client.query(
    `SELECT * FROM orders
     WHERE table_session_id = $1
     ORDER BY created_at DESC, id DESC`,
    [tableSessionId]
  );

  const orderIds = ordersRes.rows.map((o) => o.id);
  let itemsByOrder = {};
  let allActiveItems = [];

  if (orderIds.length > 0) {
    const placeholders = orderIds.map((_, i) => `$${i + 1}`).join(', ');
    const itemsRes = await client.query(
      `SELECT * FROM order_items WHERE order_id IN (${placeholders}) ORDER BY id ASC`,
      orderIds
    );

    const cancelledOrderIds = new Set(
      ordersRes.rows.filter((o) => o.status === 'CANCELLED').map((o) => o.id)
    );

    for (const item of itemsRes.rows) {
      const formatted = {
        id: item.id,
        orderId: item.order_id,
        productId: item.product_id,
        productName: item.product_name,
        quantity: Number(item.quantity),
        basePrice: Number(item.base_price),
        extrasPrice: Number(item.extras_price),
        unitPrice: Number(item.unit_price),
        lineTotal: Number(item.line_total),
        removedIngredients: item.removed_ingredients || [],
        addedExtras: item.added_extras || [],
        itemNote: item.item_note || '',
        isPaid: Boolean(item.is_paid),
        paidByPaymentId: item.paid_by_payment_id,
      };

      if (!itemsByOrder[item.order_id]) {
        itemsByOrder[item.order_id] = [];
      }
      itemsByOrder[item.order_id].push(formatted);

      if (!cancelledOrderIds.has(item.order_id)) {
        allActiveItems.push(formatted);
      }
    }
  }

  const orders = ordersRes.rows.map((o) => ({
    id: o.id,
    venueId: o.venue_id,
    tableSessionId: o.table_session_id,
    userId: o.user_id,
    customerName: o.customer_name,
    status: o.status,
    note: o.note || '',
    cancelReason: o.cancel_reason || '',
    totalAmount: Number(o.total_amount),
    createdAt: o.created_at,
    updatedAt: o.updated_at,
    items: itemsByOrder[o.id] || [],
  }));

  const paymentsRes = await client.query(
    `SELECT id, payer_name, payment_mode, split_info, amount, tip_amount, discount_amount, coupon_code,
            currency, provider, status, masked_card, transaction_ref, created_at, completed_at
     FROM payments
     WHERE table_session_id = $1 AND status = 'SUCCESS'
     ORDER BY completed_at DESC, id DESC`,
    [tableSessionId]
  );

  const totalAmount = round2(
    orders
      .filter((o) => o.status !== 'CANCELLED')
      .reduce((acc, o) => acc + Number(o.totalAmount), 0)
  );

  const paidAmount = round2(
    paymentsRes.rows.reduce((acc, p) => {
      const credit =
        p.split_info && Number.isFinite(Number(p.split_info.billCreditAmount))
          ? Number(p.split_info.billCreditAmount)
          : Number(p.amount);
      return acc + credit;
    }, 0)
  );

  const remainingAmount = Math.max(0, round2(totalAmount - paidAmount));
  const isFullyPaid = totalAmount > 0 && remainingAmount <= 0.01;

  for (const item of allActiveItems) {
    item.isPaid = Boolean(item.isPaid) && (Boolean(item.paidByPaymentId) || isFullyPaid);
  }
  const unpaidItems = allActiveItems.filter((item) => !item.isPaid);

  return {
    session: {
      id: session.id,
      sessionToken: session.session_token,
      shareCode: session.share_code || '',
      status: session.status,
      venueId: session.venue_id,
      venueName: session.venue_name,
      venueSlug: session.venue_slug,
      tableId: session.table_id,
      tableCode: session.table_code,
      tableName: session.table_name,
    },
    totalAmount,
    paidAmount,
    remainingAmount,
    isFullyPaid,
    orders,
    unpaidItems,
    payments: paymentsRes.rows.map((p) => ({
      ...p,
      amount: Number(p.amount),
      tipAmount: Number(p.tip_amount || 0),
      discountAmount: Number(p.discount_amount || 0),
      couponCode: p.coupon_code || '',
    })),
  };
}

router.post('/', optionalAuth, async (req, res) => {
  try {
    const { sessionToken, customerName, note = '', items = [] } = req.body || {};

    if (!sessionToken) {
      return res.status(400).json({ error: 'Aktif masa oturumu (sessionToken) bulunamadı.' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Sipariş oluşturmak için sepette en az 1 ürün olmalıdır.' });
    }

    const result = await db.withTransaction(async (tx) => {
      const sessionRes = await tx.query(
        `SELECT * FROM table_sessions WHERE session_token = $1`,
        [String(sessionToken)]
      );
      if (sessionRes.rows.length === 0) {
        const err = new Error('Masa oturumu bulunamadı.');
        err.status = 404;
        throw err;
      }

      const session = sessionRes.rows[0];
      if (session.status === 'CLOSED') {
        // Kapalı oturumda yeni sipariş verilirse aynı masada oturumu tekrar aç
        await tx.query(`UPDATE table_sessions SET status = 'OPEN', closed_at = NULL WHERE id = $1`, [
          session.id,
        ]);
      }

      const resolvedItems = [];
      let orderTotal = 0;

      for (const cartItem of items) {
        const productId = Number(cartItem.productId);
        const quantity = Math.max(1, Math.floor(Number(cartItem.quantity || 1)));

        const prodRes = await tx.query(
          `SELECT * FROM products WHERE id = $1 AND venue_id = $2`,
          [productId, session.venue_id]
        );

        if (prodRes.rows.length === 0) {
          const err = new Error(`Ürün bulunamadı (ID: ${productId}).`);
          err.status = 400;
          throw err;
        }

        const product = prodRes.rows[0];
        if (!product.is_available) {
          const err = new Error(`"${product.name}" şu anda satışta değil.`);
          err.status = 400;
          throw err;
        }

        const removableNames = new Set(
          (product.ingredients || []).filter((i) => i.removable).map((i) => i.name)
        );
        const validRemoved = (cartItem.removedIngredients || []).filter((name) =>
          removableNames.has(name)
        );

        const availableExtrasMap = new Map(
          (product.optional_extras || []).map((ext) => [ext.id || ext.name, ext])
        );
        const validExtras = [];
        let extrasPrice = 0;

        for (const reqExtra of cartItem.addedExtras || []) {
          const key = typeof reqExtra === 'string' ? reqExtra : reqExtra.id || reqExtra.name;
          const found =
            availableExtrasMap.get(key) ||
            (product.optional_extras || []).find((e) => e.name === (reqExtra.name || reqExtra));
          if (found) {
            const p = Number(found.price || 0);
            validExtras.push({ id: found.id || found.name, name: found.name, price: p });
            extrasPrice += p;
          }
        }

        const basePrice = Number(product.price);
        const unitPrice = round2(basePrice + extrasPrice);
        const lineTotal = round2(unitPrice * quantity);
        orderTotal = round2(orderTotal + lineTotal);

        // Popülerlik sayacını güncelle
        await tx.query(
          `UPDATE products
           SET order_count = order_count + $1
           WHERE id = $2`,
          [quantity, product.id]
        );

        resolvedItems.push({
          productId: product.id,
          productName: product.name,
          quantity,
          basePrice,
          extrasPrice: round2(extrasPrice),
          unitPrice,
          lineTotal,
          removedIngredients: validRemoved,
          addedExtras: validExtras,
          itemNote: String(cartItem.itemNote || '').trim(),
        });
      }

      const displayCustomer =
        (req.user && req.user.full_name) ||
        (customerName && String(customerName).trim()) ||
        'Misafir';

      const orderInsert = await tx.query(
        `INSERT INTO orders (venue_id, table_session_id, user_id, customer_name, status, note, total_amount)
         VALUES ($1, $2, $3, $4, 'PENDING', $5, $6)
         RETURNING *`,
        [
          session.venue_id,
          session.id,
          req.user ? req.user.id : null,
          displayCustomer,
          String(note || '').trim(),
          orderTotal,
        ]
      );

      const order = orderInsert.rows[0];

      for (const item of resolvedItems) {
        await tx.query(
          `INSERT INTO order_items (
            order_id, product_id, product_name, quantity,
            base_price, extras_price, unit_price, line_total,
            removed_ingredients, added_extras, item_note
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11)`,
          [
            order.id,
            item.productId,
            item.productName,
            item.quantity,
            item.basePrice,
            item.extrasPrice,
            item.unitPrice,
            item.lineTotal,
            JSON.stringify(item.removedIngredients),
            JSON.stringify(item.addedExtras),
            item.itemNote,
          ]
        );
      }

      const billSummary = await getTableBillSummary(session.id, tx);
      return { orderId: order.id, billSummary };
    });

    return res.status(201).json(result);
  } catch (err) {
    console.error('[Create Order Error]', err);
    return res.status(err.status || 500).json({
      error: err.message || 'Sipariş oluşturulurken bir hata oluştu.',
    });
  }
});

router.get('/session/:sessionToken', async (req, res) => {
  try {
    const sRes = await db.query('SELECT id FROM table_sessions WHERE session_token = $1', [
      req.params.sessionToken,
    ]);
    if (sRes.rows.length === 0) {
      return res.status(404).json({ error: 'Masa oturumu bulunamadı.' });
    }
    const billSummary = await getTableBillSummary(sRes.rows[0].id);
    return res.json(billSummary);
  } catch (err) {
    console.error('[Get Session Orders Error]', err);
    return res.status(500).json({ error: 'Sipariş ve hesap bilgileri alınamadı.' });
  }
});

router.post('/service-request', optionalAuth, async (req, res) => {
  try {
    const { sessionToken, requestType = 'WAITER', note = '' } = req.body || {};
    if (!sessionToken) {
      return res.status(400).json({ error: 'Aktif masa oturumu bulunamadı.' });
    }
    const allowedTypes = new Set(['WAITER', 'WATER_NAPKIN', 'BILL_CASH']);
    const safeType = allowedTypes.has(String(requestType).toUpperCase())
      ? String(requestType).toUpperCase()
      : 'WAITER';

    const sRes = await db.query(
      'SELECT * FROM table_sessions WHERE session_token = $1 LIMIT 1',
      [String(sessionToken)]
    );
    if (sRes.rows.length === 0) {
      return res.status(404).json({ error: 'Masa oturumu bulunamadı.' });
    }
    const session = sRes.rows[0];
    const insertRes = await db.query(
      `INSERT INTO service_requests (venue_id, table_id, table_session_id, request_type, note, status)
       VALUES ($1, $2, $3, $4, $5, 'PENDING')
       RETURNING *`,
      [session.venue_id, session.table_id, session.id, safeType, String(note || '').trim().slice(0, 200)]
    );

    return res.status(201).json({ request: insertRes.rows[0] });
  } catch (err) {
    console.error('[Create Service Request Error]', err);
    return res.status(500).json({ error: 'Çağrı gönderilemedi.' });
  }
});

router.get('/my-history', requireAuth, async (req, res) => {
  try {
    const ordersRes = await db.query(
      `SELECT o.*, v.name AS venue_name, t.table_name
       FROM orders o
       JOIN venues v ON v.id = o.venue_id
       JOIN table_sessions ts ON ts.id = o.table_session_id
       JOIN cafe_tables t ON t.id = ts.table_id
       WHERE o.user_id = $1
       ORDER BY o.created_at DESC, o.id DESC
       LIMIT 30`,
      [req.user.id]
    );
    const orderIds = ordersRes.rows.map((o) => o.id);
    const itemsByOrder = {};
    if (orderIds.length > 0) {
      const placeholders = orderIds.map((_, i) => `$${i + 1}`).join(', ');
      const itemsRes = await db.query(
        `SELECT * FROM order_items WHERE order_id IN (${placeholders}) ORDER BY id ASC`,
        orderIds
      );
      for (const it of itemsRes.rows) {
        if (!itemsByOrder[it.order_id]) itemsByOrder[it.order_id] = [];
        itemsByOrder[it.order_id].push({
          id: it.id,
          productId: it.product_id,
          productName: it.product_name,
          quantity: Number(it.quantity),
          unitPrice: Number(it.unit_price),
          lineTotal: Number(it.line_total),
          removedIngredients: it.removed_ingredients || [],
          addedExtras: it.added_extras || [],
        });
      }
    }
    return res.json({
      orders: ordersRes.rows.map((o) => ({
        id: o.id,
        venueId: o.venue_id,
        venueName: o.venue_name,
        tableName: o.table_name,
        status: o.status,
        note: o.note || '',
        cancelReason: o.cancel_reason || '',
        totalAmount: Number(o.total_amount),
        createdAt: o.created_at,
        items: itemsByOrder[o.id] || [],
      })),
    });
  } catch (err) {
    console.error('[Get My Order History Error]', err);
    return res.status(500).json({ error: 'Sipariş geçmişi alınamadı.' });
  }
});

router.get('/my', requireAuth, async (req, res) => {
  try {
    const ordersRes = await db.query(
      `SELECT o.*, v.name AS venue_name, t.table_name
       FROM orders o
       JOIN venues v ON v.id = o.venue_id
       JOIN table_sessions ts ON ts.id = o.table_session_id
       JOIN cafe_tables t ON t.id = ts.table_id
       WHERE o.user_id = $1
       ORDER BY o.created_at DESC
       LIMIT 25`,
      [req.user.id]
    );
    return res.json({ orders: ordersRes.rows });
  } catch (err) {
    console.error('[Get My Orders Error]', err);
    return res.status(500).json({ error: 'Geçmiş siparişler alınamadı.' });
  }
});

module.exports = {
  router,
  getTableBillSummary,
  round2,
};
