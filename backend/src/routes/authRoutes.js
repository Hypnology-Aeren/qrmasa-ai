const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const config = require('../config/env');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

function signUserToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, managedVenueId: user.managedVenueId || null },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );
}

function formatUser(row) {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone || '',
    role: row.role,
    managedVenueId: row.managed_venue_id ? Number(row.managed_venue_id) : null,
    managedVenueName: row.managed_venue_name || null,
    allergies: row.allergies || [],
    dislikedIngredients: row.disliked_ingredients || [],
  };
}

function slugifyVenueName(name) {
  const trMap = {
    ç: 'c',
    ğ: 'g',
    ı: 'i',
    i: 'i',
    ö: 'o',
    ş: 's',
    ü: 'u',
    Ç: 'c',
    Ğ: 'g',
    İ: 'i',
    I: 'i',
    Ö: 'o',
    Ş: 's',
    Ü: 'u',
  };
  return String(name || '')
    .split('')
    .map((ch) => trMap[ch] || ch)
    .join('')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

router.post('/register', async (req, res) => {
  try {
    const {
      fullName,
      email,
      password,
      phone = '',
      allergies = [],
      dislikedIngredients = [],
    } = req.body || {};

    if (!fullName || !email || !password) {
      return res.status(400).json({ error: 'Ad soyad, e-posta ve şifre zorunludur.' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Şifre en az 6 karakter olmalıdır.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = await db.query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'Bu e-posta adresi ile kayıtlı bir hesap zaten mevcut.' });
    }

    const passwordHash = await bcrypt.hash(String(password), 10);
    const insertRes = await db.query(
      `INSERT INTO users (full_name, email, password_hash, phone, role, allergies, disliked_ingredients)
       VALUES ($1, $2, $3, $4, 'CUSTOMER', $5::jsonb, $6::jsonb)
       RETURNING id, full_name, email, phone, role, managed_venue_id, allergies, disliked_ingredients`,
      [
        String(fullName).trim(),
        normalizedEmail,
        passwordHash,
        String(phone).trim(),
        JSON.stringify(Array.isArray(allergies) ? allergies : []),
        JSON.stringify(Array.isArray(dislikedIngredients) ? dislikedIngredients : []),
      ]
    );

    const user = formatUser(insertRes.rows[0]);
    const token = signUserToken(user);
    return res.status(201).json({ token, user });
  } catch (err) {
    console.error('[Auth Register Error]', err);
    return res.status(500).json({ error: 'Kayıt işlemi sırasında sunucu hatası oluştu.' });
  }
});

router.post('/register-restaurant', async (req, res) => {
  try {
    const {
      venueName,
      description = '',
      address = '',
      phone = '',
      fullName = '',
      email,
      password,
    } = req.body || {};

    if (!venueName || !String(venueName).trim() || !email || !password) {
      return res.status(400).json({ error: 'Restoran adı, e-posta ve şifre zorunludur.' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Şifre en az 6 karakter olmalıdır.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = await db.query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'Bu e-posta adresi ile kayıtlı bir hesap zaten mevcut.' });
    }

    const passwordHash = await bcrypt.hash(String(password), 10);
    const baseSlug = slugifyVenueName(venueName) || `restoran-${Date.now()}`;

    const created = await db.withTransaction(async (tx) => {
      let finalSlug = baseSlug;
      const slugCheck = await tx.query('SELECT id FROM venues WHERE slug = $1', [finalSlug]);
      if (slugCheck.rows.length > 0) {
        finalSlug = `${baseSlug}-${Math.floor(100 + Math.random() * 900)}`;
      }

      const venueRes = await tx.query(
        `INSERT INTO venues (slug, name, description, address, phone, cover_image, is_open, service_fee_percent)
         VALUES ($1, $2, $3, $4, $5, $6, TRUE, 0.00)
         RETURNING *`,
        [
          finalSlug,
          String(venueName).trim(),
          String(description || '').trim() || 'Özenle hazırlanan taze menü ve masa servisi.',
          String(address || '').trim() || 'İstanbul',
          String(phone || '').trim(),
          'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=800',
        ]
      );
      const venue = venueRes.rows[0];

      for (let i = 1; i <= 6; i++) {
        const code = `MASA-0${i}`;
        const qr = `qrmasa://venue/${finalSlug}/table/${code}`;
        await tx.query(
          `INSERT INTO cafe_tables (venue_id, table_code, table_name, capacity, qr_code_payload)
           VALUES ($1, $2, $3, $4, $5)`,
          [venue.id, code, `Masa ${i}`, i % 2 === 0 ? 4 : 2, qr]
        );
      }

      const defaultCats = [
        { name: 'Ana Yemekler', sort: 1 },
        { name: 'Atıştırmalıklar', sort: 2 },
        { name: 'Tatlılar', sort: 3 },
        { name: 'İçecekler', sort: 4 },
      ];
      for (const cat of defaultCats) {
        await tx.query(
          `INSERT INTO categories (venue_id, name, icon, sort_order)
           VALUES ($1, $2, '', $3)`,
          [venue.id, cat.name, cat.sort]
        );
      }

      const displayOwner = String(fullName || '').trim() || `${String(venueName).trim()} İşletmesi`;
      const userRes = await tx.query(
        `INSERT INTO users (full_name, email, password_hash, phone, role, managed_venue_id, allergies, disliked_ingredients)
         VALUES ($1, $2, $3, $4, 'RESTAURANT', $5, '[]'::jsonb, '[]'::jsonb)
         RETURNING id, full_name, email, phone, role, managed_venue_id, allergies, disliked_ingredients`,
        [displayOwner, normalizedEmail, passwordHash, String(phone || '').trim(), venue.id]
      );

      return { venue, user: formatUser({ ...userRes.rows[0], managed_venue_name: venue.name }) };
    });

    const token = signUserToken(created.user);
    return res.status(201).json({ token, user: created.user, venue: created.venue });
  } catch (err) {
    console.error('[Auth Register Restaurant Error]', err);
    return res.status(500).json({ error: 'Restoran kaydı sırasında sunucu hatası oluştu.' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { email, password, expectedRole } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'E-posta ve şifre giriniz.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const userRes = await db.query(
      `SELECT u.id, u.full_name, u.email, u.password_hash, u.phone, u.role, u.managed_venue_id,
              v.name AS managed_venue_name, u.allergies, u.disliked_ingredients
       FROM users u
       LEFT JOIN venues v ON v.id = u.managed_venue_id
       WHERE u.email = $1`,
      [normalizedEmail]
    );

    if (userRes.rows.length === 0) {
      return res.status(401).json({ error: 'E-posta veya şifre hatalı.' });
    }

    const row = userRes.rows[0];
    const valid = await bcrypt.compare(String(password), row.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'E-posta veya şifre hatalı.' });
    }

    if (expectedRole && row.role !== expectedRole) {
      return res.status(403).json({ error: 'Bu hesap seçilen giriş türüyle eşleşmiyor.' });
    }

    const user = formatUser(row);
    const token = signUserToken(user);
    return res.json({ token, user });
  } catch (err) {
    console.error('[Auth Login Error]', err);
    return res.status(500).json({ error: 'Giriş işlemi sırasında sunucu hatası oluştu.' });
  }
});

router.get('/me', requireAuth, async (req, res) => {
  try {
    const [cardsRes, favRes] = await Promise.all([
      db.query(
        `SELECT id, card_holder, card_brand, masked_pan, last4, expiry_month, expiry_year, created_at
         FROM saved_payment_methods
         WHERE user_id = $1
         ORDER BY id DESC`,
        [req.user.id]
      ),
      db.query(
        'SELECT product_id FROM user_favorites WHERE user_id = $1 ORDER BY created_at DESC',
        [req.user.id]
      ),
    ]);

    return res.json({
      user: formatUser(req.user),
      savedCards: cardsRes.rows,
      favoriteIds: favRes.rows.map((r) => Number(r.product_id)),
    });
  } catch (err) {
    console.error('[Auth Me Error]', err);
    return res.status(500).json({ error: 'Kullanıcı bilgileri alınamadı.' });
  }
});

router.put('/preferences', requireAuth, async (req, res) => {
  try {
    const { allergies, dislikedIngredients, fullName, phone } = req.body || {};

    const updatedRes = await db.query(
      `UPDATE users
       SET allergies = COALESCE($1::jsonb, allergies),
           disliked_ingredients = COALESCE($2::jsonb, disliked_ingredients),
           full_name = COALESCE($3, full_name),
           phone = COALESCE($4, phone)
       WHERE id = $5
       RETURNING id, full_name, email, phone, role, managed_venue_id, allergies, disliked_ingredients`,
      [
        Array.isArray(allergies) ? JSON.stringify(allergies) : null,
        Array.isArray(dislikedIngredients) ? JSON.stringify(dislikedIngredients) : null,
        fullName ? String(fullName).trim() : null,
        typeof phone === 'string' ? phone.trim() : null,
        req.user.id,
      ]
    );

    return res.json({ user: formatUser(updatedRes.rows[0]) });
  } catch (err) {
    console.error('[Preferences Update Error]', err);
    return res.status(500).json({ error: 'Tercihler güncellenemedi.' });
  }
});

router.get('/favorites', requireAuth, async (req, res) => {
  try {
    const favRes = await db.query(
      `SELECT p.id, p.venue_id, p.name, p.price, p.image_url, v.name AS venue_name
       FROM user_favorites uf
       JOIN products p ON p.id = uf.product_id
       JOIN venues v ON v.id = p.venue_id
       WHERE uf.user_id = $1
       ORDER BY uf.created_at DESC`,
      [req.user.id]
    );
    return res.json({
      favoriteIds: favRes.rows.map((r) => Number(r.id)),
      favorites: favRes.rows,
    });
  } catch (err) {
    console.error('[Get Favorites Error]', err);
    return res.status(500).json({ error: 'Favoriler alınamadı.' });
  }
});

router.post('/favorites/:productId/toggle', requireAuth, async (req, res) => {
  try {
    const productId = Number(req.params.productId);
    if (!Number.isFinite(productId) || productId <= 0) {
      return res.status(400).json({ error: 'Geçersiz ürün numarası.' });
    }
    const existing = await db.query(
      'SELECT 1 FROM user_favorites WHERE user_id = $1 AND product_id = $2',
      [req.user.id, productId]
    );
    let favorited = false;
    if (existing.rows.length > 0) {
      await db.query('DELETE FROM user_favorites WHERE user_id = $1 AND product_id = $2', [
        req.user.id,
        productId,
      ]);
      favorited = false;
    } else {
      await db.query(
        'INSERT INTO user_favorites (user_id, product_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [req.user.id, productId]
      );
      favorited = true;
    }
    const favRes = await db.query(
      'SELECT product_id FROM user_favorites WHERE user_id = $1 ORDER BY created_at DESC',
      [req.user.id]
    );
    return res.json({
      favorited,
      favoriteIds: favRes.rows.map((r) => Number(r.product_id)),
    });
  } catch (err) {
    console.error('[Toggle Favorite Error]', err);
    return res.status(500).json({ error: 'Favori durumu güncellenemedi.' });
  }
});

router.delete('/cards/:cardId', requireAuth, async (req, res) => {
  try {
    const cardId = Number(req.params.cardId);
    if (!Number.isFinite(cardId) || cardId <= 0) {
      return res.status(400).json({ error: 'Geçersiz kart numarası.' });
    }
    await db.query('DELETE FROM saved_payment_methods WHERE id = $1 AND user_id = $2', [
      cardId,
      req.user.id,
    ]);
    return res.json({ success: true });
  } catch (err) {
    console.error('[Delete Card Error]', err);
    return res.status(500).json({ error: 'Kart silinemedi.' });
  }
});

module.exports = router;
