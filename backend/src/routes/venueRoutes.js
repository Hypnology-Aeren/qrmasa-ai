const express = require('express');
const db = require('../db');
const { optionalAuth } = require('../middleware/auth');
const { generateSecureToken } = require('../utils/security');
const { renderQrSvg } = require('../utils/qrCode');

const router = express.Router();

function formatProduct(row) {
  return {
    id: row.id,
    venueId: row.venue_id,
    categoryId: row.category_id,
    categoryName: row.category_name || '',
    name: row.name,
    description: row.description,
    price: Number(row.price),
    imageUrl: row.image_url,
    stock: Number(row.stock),
    isAvailable: Boolean(row.is_available),
    rawIsAvailable: Boolean(row.is_available),
    isPopular: Boolean(row.is_popular),
    orderCount: Number(row.order_count || 0),
    spiceLevel: Number(row.spice_level || 0),
    satietyLevel: row.satiety_level || 'MEDIUM',
    calories: Number(row.calories || 0),
    prepTimeMinutes: Number(row.prep_time_minutes || 15),
    dietaryTags: row.dietary_tags || [],
    allergens: row.allergens || [],
    ingredients: row.ingredients || [],
    optionalExtras: (row.optional_extras || []).map((e) => ({
      ...e,
      price: Number(e.price || 0),
    })),
  };
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseQrPayload(qrPayload, depth = 0) {
  const raw = String(qrPayload || '').trim();
  if (!raw || depth > 2) return null;

  // Format 1: qrmasa://venue/<venueSlug>/table/<tableCode>
  const uriMatch = raw.match(/venue\/([^/?#\s]+)\/table\/([^/?#\s]+)/i);
  if (uriMatch) {
    return {
      venueSlug: decodeURIComponent(uriMatch[1]),
      tableCode: decodeURIComponent(uriMatch[2]).toUpperCase(),
    };
  }

  // Format 2: URL query string (?qr=... veya ?venue=...&table=...)
  const queryIndex = raw.indexOf('?');
  if (queryIndex !== -1) {
    const queryStr = raw.slice(queryIndex + 1).split('#')[0];
    try {
      const params = new URLSearchParams(queryStr);
      const nestedQr = params.get('qr');
      if (nestedQr && nestedQr.trim()) {
        return parseQrPayload(nestedQr.trim(), depth + 1);
      }
      const venueParam = params.get('venue');
      const tableParam = params.get('table');
      if (venueParam && tableParam) {
        return {
          venueSlug: venueParam.trim(),
          tableCode: tableParam.trim().toUpperCase(),
        };
      }
    } catch (_e) {
      // ignore
    }
  }

  // Format 3: JSON {"venue":"anadolu-bistro","table":"MASA-01"}
  if (raw.startsWith('{')) {
    try {
      const obj = JSON.parse(raw);
      if (obj.venue && obj.table) {
        return { venueSlug: String(obj.venue), tableCode: String(obj.table).toUpperCase() };
      }
    } catch (_e) {
      // ignore
    }
  }

  // Format 4: anadolu-bistro:MASA-01
  if (raw.includes(':') && !/^https?:\/\//i.test(raw)) {
    const [v, t] = raw.split(':');
    if (v && t) {
      return { venueSlug: v.trim(), tableCode: t.trim().toUpperCase() };
    }
  }

  return { rawPayload: raw };
}

router.get('/', async (_req, res) => {
  try {
    const venuesRes = await db.query(
      `SELECT v.*,
        (SELECT COUNT(*)::int FROM cafe_tables t WHERE t.venue_id = v.id AND t.is_active = TRUE) AS table_count,
        (SELECT COUNT(*)::int FROM products p WHERE p.venue_id = v.id AND p.is_available = TRUE) AS product_count
       FROM venues v
       ORDER BY v.id ASC`
    );
    return res.json({ venues: venuesRes.rows });
  } catch (err) {
    console.error('[Get Venues Error]', err);
    return res.status(500).json({ error: 'İşletmeler listelenemedi.' });
  }
});

router.get('/:slugOrId', async (req, res) => {
  try {
    const param = req.params.slugOrId;
    const isNumeric = /^\d+$/.test(param);
    const venueRes = await db.query(
      isNumeric ? 'SELECT * FROM venues WHERE id = $1' : 'SELECT * FROM venues WHERE slug = $1',
      [isNumeric ? Number(param) : param]
    );

    if (venueRes.rows.length === 0) {
      return res.status(404).json({ error: 'İşletme bulunamadı.' });
    }

    const venue = venueRes.rows[0];
    const tablesRes = await db.query(
      `SELECT t.id, t.table_code, t.table_name, t.capacity, t.qr_code_payload, t.is_active,
        (SELECT ts.session_token FROM table_sessions ts
         WHERE ts.table_id = t.id
           AND ts.status IN ('OPEN', 'PARTIALLY_PAID')
           AND EXISTS (
             SELECT 1 FROM orders o
             WHERE o.table_session_id = ts.id AND o.status <> 'CANCELLED'
           )
         ORDER BY ts.id DESC LIMIT 1) AS active_session_token
       FROM cafe_tables t
       WHERE t.venue_id = $1 AND t.is_active = TRUE
       ORDER BY t.id ASC`,
      [venue.id]
    );

    return res.json({
      venue,
      tables: tablesRes.rows,
    });
  } catch (err) {
    console.error('[Get Venue Detail Error]', err);
    return res.status(500).json({ error: 'İşletme detayları alınamadı.' });
  }
});

/**
 * QR Kod okutarak veya mobil uygulama üzerinden işletme + masa seçerek giriş yapar.
 * Aynı masada açık bir oturum (table_session) varsa aynı masa hesabına bağlar,
 * böylece masadaki birden fazla kişi birlikte sipariş verip hesabı paylaşabilir.
 */
const SHARE_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateShareCode(length = 6) {
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += SHARE_CODE_CHARS[Math.floor(Math.random() * SHARE_CODE_CHARS.length)];
  }
  return code;
}

router.post('/enter', optionalAuth, async (req, res) => {
  try {
    const { qrPayload, venueId, venueSlug, tableId, tableCode, shareCode } = req.body || {};

    let tableRow = null;
    let venueRow = null;
    let forcedSession = null;

    if (shareCode) {
      const normalizedCode = String(shareCode).trim().toUpperCase();
      if (!normalizedCode) {
        return res.status(400).json({ error: 'Lütfen geçerli bir masa paylaşım kodu giriniz.' });
      }
      const shareRes = await db.query(
        `SELECT ts.*, t.table_code, t.table_name, t.capacity, t.qr_code_payload,
                v.id AS v_id, v.slug AS venue_slug, v.name AS venue_name,
                v.description AS venue_description, v.address AS venue_address,
                v.cover_image AS venue_cover_image, v.is_open AS venue_is_open
         FROM table_sessions ts
         JOIN cafe_tables t ON t.id = ts.table_id
         JOIN venues v ON v.id = ts.venue_id
         WHERE UPPER(ts.share_code) = $1
           AND ts.status IN ('OPEN', 'PARTIALLY_PAID')
         ORDER BY ts.id DESC LIMIT 1`,
        [normalizedCode]
      );
      if (shareRes.rows.length === 0) {
        return res.status(404).json({
          error: 'Bu masa kodu ile açık bir oturum bulunamadı. Kodu kontrol ediniz.',
        });
      }
      const row = shareRes.rows[0];
      if (row.venue_is_open === false) {
        return res.status(403).json({ error: 'Bu işletme şu anda kapalı / hizmet dışı.' });
      }
      forcedSession = row;
      tableRow = {
        id: row.table_id,
        venue_id: row.v_id,
        venue_slug: row.venue_slug,
        venue_name: row.venue_name,
        venue_description: row.venue_description,
        venue_address: row.venue_address,
        venue_cover_image: row.venue_cover_image,
        venue_is_open: row.venue_is_open,
        table_code: row.table_code,
        table_name: row.table_name,
        capacity: row.capacity,
        qr_code_payload: row.qr_code_payload,
      };
    } else if (qrPayload) {
      const directRes = await db.query(
        `SELECT t.*, v.slug AS venue_slug, v.name AS venue_name, v.description AS venue_description,
                v.address AS venue_address, v.cover_image AS venue_cover_image, v.is_open AS venue_is_open
         FROM cafe_tables t
         JOIN venues v ON v.id = t.venue_id
         WHERE t.qr_code_payload = $1 AND t.is_active = TRUE`,
        [String(qrPayload).trim()]
      );

      if (directRes.rows.length > 0) {
        tableRow = directRes.rows[0];
      } else {
        const parsed = parseQrPayload(qrPayload);
        if (parsed && parsed.venueSlug && parsed.tableCode) {
          const parsedRes = await db.query(
            `SELECT t.*, v.slug AS venue_slug, v.name AS venue_name, v.description AS venue_description,
                    v.address AS venue_address, v.cover_image AS venue_cover_image, v.is_open AS venue_is_open
             FROM cafe_tables t
             JOIN venues v ON v.id = t.venue_id
             WHERE LOWER(v.slug) = LOWER($1) AND UPPER(t.table_code) = UPPER($2) AND t.is_active = TRUE`,
            [parsed.venueSlug, parsed.tableCode]
          );
          const candidate = parsedRes.rows[0] || null;
          // Yenilenmiş güvenlik anahtarı (?k=) taşıyan masalarda eski/anahtarsız QR kodunu reddet
          if (candidate && candidate.qr_code_payload && candidate.qr_code_payload.includes('?k=')) {
            tableRow =
              String(qrPayload).trim() === String(candidate.qr_code_payload).trim()
                ? candidate
                : null;
          } else {
            tableRow = candidate;
          }
        }
      }

      if (!tableRow) {
        return res.status(404).json({
          error: 'Geçersiz veya tanımsız masa QR kodu. Lütfen geçerli bir QRMasa kodu okutunuz.',
        });
      }
    } else {
      // Mobil uygulama üzerinden işletme ve masa seçimiyle giriş
      if (!tableId && !(tableCode && (venueId || venueSlug))) {
        return res.status(400).json({
          error: 'Giriş için QR kod, masa paylaşım kodu veya işletme ve masa seçimi gereklidir.',
        });
      }

      if (tableId) {
        const parsedTableId = Number(tableId);
        if (!Number.isFinite(parsedTableId) || parsedTableId <= 0) {
          return res.status(400).json({ error: 'Geçersiz masa numarası.' });
        }
        const tRes = await db.query(
          `SELECT t.*, v.slug AS venue_slug, v.name AS venue_name, v.description AS venue_description,
                  v.address AS venue_address, v.cover_image AS venue_cover_image, v.is_open AS venue_is_open
           FROM cafe_tables t
           JOIN venues v ON v.id = t.venue_id
           WHERE t.id = $1 AND t.is_active = TRUE`,
          [parsedTableId]
        );
        tableRow = tRes.rows[0] || null;
        if (tableRow && venueId && Number(venueId) !== Number(tableRow.venue_id)) {
          return res.status(400).json({ error: 'Seçilen masa bu işletmeye ait değildir.' });
        }
      } else {
        const tRes = await db.query(
          `SELECT t.*, v.slug AS venue_slug, v.name AS venue_name, v.description AS venue_description,
                  v.address AS venue_address, v.cover_image AS venue_cover_image, v.is_open AS venue_is_open
           FROM cafe_tables t
           JOIN venues v ON v.id = t.venue_id
           WHERE (${venueId ? 'v.id = $1' : 'LOWER(v.slug) = LOWER($1)'})
             AND UPPER(t.table_code) = UPPER($2)
             AND t.is_active = TRUE`,
          [venueId ? Number(venueId) : String(venueSlug), String(tableCode)]
        );
        tableRow = tRes.rows[0] || null;
      }

      if (!tableRow) {
        return res.status(404).json({ error: 'Seçilen işletme veya masa bulunamadı.' });
      }
    }

    if (tableRow.venue_is_open === false) {
      return res.status(403).json({ error: 'Bu işletme şu anda kapalı / hizmet dışı.' });
    }

    venueRow = {
      id: tableRow.venue_id,
      slug: tableRow.venue_slug,
      name: tableRow.venue_name,
      description: tableRow.venue_description,
      address: tableRow.venue_address,
      coverImage: tableRow.venue_cover_image,
      isOpen: tableRow.venue_is_open !== false,
    };

    // Masada açık oturum var mı kontrol et
    let session = forcedSession;
    if (!session) {
      const activeSessionRes = await db.query(
        `SELECT * FROM table_sessions
         WHERE table_id = $1 AND status IN ('OPEN', 'PARTIALLY_PAID')
         ORDER BY id DESC LIMIT 1`,
        [tableRow.id]
      );
      session = activeSessionRes.rows[0] || null;
    }

    if (!session) {
      const token = generateSecureToken('masa');
      const newShareCode = generateShareCode(6);
      const createRes = await db.query(
        `INSERT INTO table_sessions (venue_id, table_id, session_token, share_code, status, opened_by_user_id)
         VALUES ($1, $2, $3, $4, 'OPEN', $5)
         RETURNING *`,
        [venueRow.id, tableRow.id, token, newShareCode, req.user ? req.user.id : null]
      );
      session = createRes.rows[0];
    } else if (!session.share_code) {
      const backfilledCode = generateShareCode(6);
      await db.query('UPDATE table_sessions SET share_code = $1 WHERE id = $2', [
        backfilledCode,
        session.id,
      ]);
      session.share_code = backfilledCode;
    }

    return res.json({
      session: {
        id: session.id,
        sessionToken: session.session_token,
        shareCode: session.share_code,
        status: session.status,
        createdAt: session.created_at,
      },
      venue: venueRow,
      table: {
        id: tableRow.id,
        tableCode: tableRow.table_code,
        tableName: tableRow.table_name,
        capacity: tableRow.capacity,
        qrCodePayload: tableRow.qr_code_payload,
      },
    });
  } catch (err) {
    console.error('[Venue Enter Error]', err);
    return res.status(500).json({ error: 'Masaya giriş yapılırken bir hata oluştu.' });
  }
});

router.post('/leave', async (req, res) => {
  try {
    const { sessionToken } = req.body || {};
    if (!sessionToken) {
      return res.json({ left: true });
    }

    const sRes = await db.query('SELECT * FROM table_sessions WHERE session_token = $1', [
      String(sessionToken),
    ]);
    if (sRes.rows.length === 0) {
      return res.json({ left: true });
    }

    const session = sRes.rows[0];
    if (session.status === 'OPEN' || session.status === 'PARTIALLY_PAID') {
      const ordStats = await db.query(
        `SELECT
          COUNT(*)::int AS total_orders,
          COUNT(*) FILTER (WHERE status <> 'CANCELLED')::int AS active_orders,
          COALESCE(SUM(total_amount) FILTER (WHERE status <> 'CANCELLED'), 0) AS active_total
         FROM orders
         WHERE table_session_id = $1`,
        [session.id]
      );
      const payStats = await db.query(
        `SELECT COALESCE(SUM(amount), 0) AS paid_total
         FROM payments
         WHERE table_session_id = $1 AND status = 'SUCCESS'`,
        [session.id]
      );

      const totalOrders = Number(ordStats.rows[0]?.total_orders || 0);
      const activeOrders = Number(ordStats.rows[0]?.active_orders || 0);
      const activeTotal = Number(ordStats.rows[0]?.active_total || 0);
      const paidTotal = Number(payStats.rows[0]?.paid_total || 0);

      if (totalOrders === 0) {
        await db.query('DELETE FROM table_sessions WHERE id = $1', [session.id]);
      } else if (activeOrders === 0 || activeTotal <= paidTotal + 0.01) {
        await db.query(
          `UPDATE table_sessions
           SET status = 'CLOSED', closed_at = CURRENT_TIMESTAMP
           WHERE id = $1`,
          [session.id]
        );
      }
    }

    return res.json({ left: true });
  } catch (err) {
    console.error('[Venue Leave Error]', err);
    return res.status(500).json({ error: 'Masadan çıkış işlemi tamamlanamadı.' });
  }
});

router.get('/:venueId/menu', async (req, res) => {
  try {
    const venueId = Number(req.params.venueId);
    const categoriesRes = await db.query(
      `SELECT id, venue_id, name, icon, sort_order
       FROM categories
       WHERE venue_id = $1 AND is_active = TRUE
       ORDER BY sort_order ASC, id ASC`,
      [venueId]
    );

    const productsRes = await db.query(
      `SELECT p.*, c.name AS category_name
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.venue_id = $1 AND c.is_active = TRUE
       ORDER BY c.sort_order ASC, p.is_popular DESC, p.order_count DESC, p.id ASC`,
      [venueId]
    );

    const products = productsRes.rows.map(formatProduct);
    const popularProducts = [...products]
      .filter((p) => p.isAvailable && (p.isPopular || p.orderCount >= 100))
      .sort((a, b) => b.orderCount - a.orderCount)
      .slice(0, 6);

    return res.json({
      categories: categoriesRes.rows,
      products,
      popularProducts,
    });
  } catch (err) {
    console.error('[Get Menu Error]', err);
    return res.status(500).json({ error: 'Menü yüklenemedi.' });
  }
});

async function getVenueReviewsData(venueId = null, options = {}) {
  const { includeHidden = false } = options;
  const hasVenueFilter = venueId !== null && venueId !== undefined && Number.isFinite(Number(venueId));
  const params = hasVenueFilter ? [Number(venueId)] : [];
  const clauses = [];
  if (hasVenueFilter) clauses.push('r.venue_id = $1');
  if (!includeHidden) clauses.push('COALESCE(r.is_hidden, FALSE) = FALSE');
  const whereClause = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';

  const [reviewsRes, statsRes] = await Promise.all([
    db.query(
      `SELECT r.id, r.venue_id, r.customer_name, r.rating, r.comment, r.created_at,
              COALESCE(r.is_hidden, FALSE) AS is_hidden,
              v.name AS venue_name
       FROM venue_reviews r
       JOIN venues v ON v.id = r.venue_id
       ${whereClause}
       ORDER BY r.created_at DESC, r.id DESC
       LIMIT 50`,
      params
    ),
    db.query(
      `SELECT
        COUNT(*)::int AS total_reviews,
        COALESCE(ROUND(AVG(r.rating)::numeric, 1), 0) AS avg_rating,
        COUNT(*) FILTER (WHERE r.rating = 5)::int AS count_5,
        COUNT(*) FILTER (WHERE r.rating = 4)::int AS count_4,
        COUNT(*) FILTER (WHERE r.rating = 3)::int AS count_3,
        COUNT(*) FILTER (WHERE r.rating = 2)::int AS count_2,
        COUNT(*) FILTER (WHERE r.rating = 1)::int AS count_1
       FROM venue_reviews r
       ${whereClause}`,
      params
    ),
  ]);

  const st = statsRes.rows[0] || {};
  return {
    summary: {
      totalReviews: Number(st.total_reviews || 0),
      averageRating: Number(st.avg_rating || 0),
      distribution: {
        5: Number(st.count_5 || 0),
        4: Number(st.count_4 || 0),
        3: Number(st.count_3 || 0),
        2: Number(st.count_2 || 0),
        1: Number(st.count_1 || 0),
      },
    },
    reviews: reviewsRes.rows.map((r) => ({
      id: r.id,
      venueId: r.venue_id,
      venueName: r.venue_name,
      customerName: r.customer_name,
      rating: Number(r.rating),
      comment: r.comment,
      isHidden: Boolean(r.is_hidden),
      createdAt: r.created_at,
    })),
  };
}

router.get('/:venueId/reviews', async (req, res) => {
  try {
    const venueId = Number(req.params.venueId);
    if (!Number.isFinite(venueId) || venueId <= 0) {
      return res.status(400).json({ error: 'Geçersiz işletme numarası.' });
    }
    const data = await getVenueReviewsData(venueId);
    return res.json(data);
  } catch (err) {
    console.error('[Get Venue Reviews Error]', err);
    return res.status(500).json({ error: 'Yorumlar yüklenemedi.' });
  }
});

router.post('/:venueId/reviews', optionalAuth, async (req, res) => {
  try {
    const venueId = Number(req.params.venueId);
    const { rating, comment, customerName, tableSessionId } = req.body || {};

    if (!Number.isFinite(venueId) || venueId <= 0) {
      return res.status(400).json({ error: 'Geçersiz işletme numarası.' });
    }

    const venueCheck = await db.query('SELECT id, name FROM venues WHERE id = $1', [venueId]);
    if (venueCheck.rows.length === 0) {
      return res.status(404).json({ error: 'İşletme bulunamadı.' });
    }

    const parsedRating = Number(rating);
    if (!Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
      return res.status(400).json({ error: 'Lütfen 1 ile 5 arasında bir puan seçin.' });
    }

    const cleanComment = String(comment || '').trim();
    if (!cleanComment) {
      return res.status(400).json({ error: 'Lütfen kısa bir yorum yazın.' });
    }
    if (cleanComment.length > 500) {
      return res.status(400).json({ error: 'Yorum en fazla 500 karakter olabilir.' });
    }

    const displayName =
      (req.user && req.user.full_name) ||
      (customerName && String(customerName).trim()) ||
      'Misafir';

    const insertRes = await db.query(
      `INSERT INTO venue_reviews (venue_id, user_id, table_session_id, customer_name, rating, comment)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, venue_id, customer_name, rating, comment, created_at`,
      [
        venueId,
        req.user ? req.user.id : null,
        tableSessionId ? Number(tableSessionId) : null,
        displayName,
        parsedRating,
        cleanComment,
      ]
    );

    const row = insertRes.rows[0];
    const data = await getVenueReviewsData(venueId);

    return res.status(201).json({
      review: {
        id: row.id,
        venueId: row.venue_id,
        venueName: venueCheck.rows[0].name,
        customerName: row.customer_name,
        rating: Number(row.rating),
        comment: row.comment,
        createdAt: row.created_at,
      },
      summary: data.summary,
    });
  } catch (err) {
    console.error('[Create Venue Review Error]', err);
    return res.status(500).json({ error: 'Değerlendirme kaydedilemedi.' });
  }
});

router.get('/:venueId/tables/:tableId/qr.svg', async (req, res) => {
  try {
    const venueId = Number(req.params.venueId);
    const tableId = Number(req.params.tableId);
    if (!Number.isFinite(venueId) || !Number.isFinite(tableId)) {
      return res.status(400).json({ error: 'Geçersiz işletme veya masa numarası.' });
    }

    const tableRes = await db.query(
      `SELECT id, qr_code_payload
       FROM cafe_tables
       WHERE id = $1 AND venue_id = $2 AND is_active = TRUE`,
      [tableId, venueId]
    );
    if (tableRes.rows.length === 0) {
      return res.status(404).json({ error: 'Masa bulunamadı.' });
    }

    const svg = renderQrSvg(tableRes.rows[0].qr_code_payload, {
      size: 320,
      margin: 3,
      darkColor: '#1C1917',
      lightColor: '#FFFFFF',
    });

    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(svg);
  } catch (err) {
    console.error('[Get Table QR SVG Error]', err);
    return res.status(500).json({ error: 'QR görseli oluşturulamadı.' });
  }
});

router.get('/:venueId/qr-cards', async (req, res) => {
  try {
    const venueId = Number(req.params.venueId);
    const tableIdFilter = req.query.tableId ? Number(req.query.tableId) : null;
    if (!Number.isFinite(venueId) || venueId <= 0) {
      return res.status(400).send('Geçersiz işletme numarası.');
    }

    const venueRes = await db.query('SELECT id, name, slug FROM venues WHERE id = $1', [venueId]);
    if (venueRes.rows.length === 0) {
      return res.status(404).send('İşletme bulunamadı.');
    }
    const venue = venueRes.rows[0];

    const params = [venueId];
    let tableFilterSql = '';
    if (tableIdFilter && Number.isFinite(tableIdFilter)) {
      params.push(tableIdFilter);
      tableFilterSql = 'AND id = $2';
    }

    const tablesRes = await db.query(
      `SELECT id, table_code, table_name, capacity, qr_code_payload
       FROM cafe_tables
       WHERE venue_id = $1 AND is_active = TRUE ${tableFilterSql}
       ORDER BY id ASC`,
      params
    );

    const cardsHtml = tablesRes.rows
      .map((t) => {
        const svg = renderQrSvg(t.qr_code_payload, {
          size: 210,
          margin: 3,
          darkColor: '#1C1917',
          lightColor: '#FFFFFF',
        });
        return `
          <article class="card">
            <div class="card-brand">QRMasa</div>
            <h2 class="venue-name">${escapeHtml(venue.name)}</h2>
            <div class="table-name">${escapeHtml(t.table_name)}</div>
            <div class="table-meta">${escapeHtml(t.table_code)} - ${Number(t.capacity || 4)} kişilik</div>
            <div class="qr-frame">${svg}</div>
            <p class="scan-hint">Menüye erişmek ve ortak masa hesabına katılmak için QR kodu okutun.</p>
          </article>`;
      })
      .join('\n');

    const html = `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(venue.name)} - Masa QR Kartları</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #FAF8F5;
      color: #1C1917;
    }
    .toolbar {
      max-width: 820px;
      margin: 0 auto 24px;
      padding: 16px 20px;
      background: #FFFFFF;
      border: 1px solid #E6E1D8;
      border-radius: 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }
    .toolbar-title {
      font-size: 16px;
      font-weight: 700;
      margin: 0;
    }
    .toolbar-sub {
      font-size: 13px;
      color: #6B655E;
      margin-top: 2px;
    }
    .print-btn {
      background: #2D4F3C;
      color: #FFFFFF;
      border: none;
      border-radius: 8px;
      padding: 10px 18px;
      font-size: 14px;
      font-weight: 700;
      cursor: pointer;
    }
    .print-btn:hover { background: #223D2E; }
    .grid {
      max-width: 820px;
      margin: 0 auto;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
    }
    .card {
      background: #FFFFFF;
      border: 1px solid #E6E1D8;
      border-radius: 16px;
      padding: 20px 16px;
      text-align: center;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .card-brand {
      font-size: 12px;
      font-weight: 700;
      color: #2D4F3C;
      letter-spacing: 0.4px;
      margin-bottom: 4px;
    }
    .venue-name {
      font-size: 17px;
      font-weight: 700;
      margin: 0;
      color: #1C1917;
    }
    .table-name {
      font-size: 15px;
      font-weight: 700;
      margin-top: 6px;
      color: #2D4F3C;
    }
    .table-meta {
      font-size: 12px;
      color: #6B655E;
      margin-top: 2px;
    }
    .qr-frame {
      margin: 14px auto;
      width: 210px;
      height: 210px;
      padding: 6px;
      border: 1px solid #E6E1D8;
      border-radius: 12px;
      background: #FFFFFF;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .qr-frame svg {
      width: 100%;
      height: 100%;
      display: block;
    }
    .scan-hint {
      font-size: 12px;
      color: #57534E;
      margin: 8px auto 6px;
      max-width: 230px;
      line-height: 1.4;
    }
    .payload {
      font-size: 10px;
      color: #6B655E;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      word-break: break-all;
    }
    @media (max-width: 600px) {
      body { padding: 12px; }
      .grid { grid-template-columns: 1fr; }
    }
    @media print {
      body { background: #FFFFFF; padding: 0; }
      .toolbar { display: none; }
      .grid { max-width: none; gap: 12px; }
      .card { border-color: #CFC8BC; }
    }
  </style>
</head>
<body>
  <header class="toolbar">
    <div>
      <h1 class="toolbar-title">${escapeHtml(venue.name)}</h1>
      <div class="toolbar-sub">${tablesRes.rows.length} aktif masa QR kartı</div>
    </div>
    <button class="print-btn" type="button" onclick="window.print()">Yazdır veya PDF kaydet</button>
  </header>
  <main class="grid">
    ${cardsHtml || '<p>Aktif masa bulunamadı.</p>'}
  </main>
</body>
</html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(html);
  } catch (err) {
    console.error('[Get QR Cards HTML Error]', err);
    return res.status(500).send('QR kart sayfası oluşturulamadı.');
  }
});

module.exports = {
  router,
  formatProduct,
  getVenueReviewsData,
  parseQrPayload,
};
