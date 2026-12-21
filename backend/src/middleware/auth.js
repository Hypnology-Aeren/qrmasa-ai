const jwt = require('jsonwebtoken');
const config = require('../config/env');
const db = require('../db');

function extractToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return null;
}

async function optionalAuth(req, _res, next) {
  const token = extractToken(req);
  if (!token) {
    req.user = null;
    return next();
  }
  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    const userRes = await db.query(
      `SELECT u.id, u.full_name, u.email, u.phone, u.role, u.managed_venue_id,
              v.name AS managed_venue_name, u.allergies, u.disliked_ingredients
       FROM users u
       LEFT JOIN venues v ON v.id = u.managed_venue_id
       WHERE u.id = $1`,
      [decoded.id]
    );
    req.user = userRes.rows[0] || null;
  } catch (_err) {
    req.user = null;
  }
  return next();
}

async function requireAuth(req, res, next) {
  await optionalAuth(req, res, () => {});
  if (!req.user) {
    return res.status(401).json({
      error: 'Bu işlem için oturum açmanız gerekmektedir.',
    });
  }
  return next();
}

async function requireAdmin(req, res, next) {
  await optionalAuth(req, res, () => {});
  if (!req.user) {
    return res.status(401).json({
      error: 'Yönetici veya işletme yetkisi için giriş yapmalısınız.',
    });
  }
  if (req.user.role !== 'ADMIN' && req.user.role !== 'RESTAURANT') {
    return res.status(403).json({
      error: 'Bu işlem yalnızca işletme hesapları veya yöneticiler tarafından gerçekleştirilebilir.',
    });
  }
  return next();
}

module.exports = {
  optionalAuth,
  requireAuth,
  requireAdmin,
};
