const crypto = require('crypto');
const config = require('../config/env');

function getAesKey() {
  const raw = config.paymentEncryptionKey;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  return crypto.createHash('sha256').update(String(raw)).digest();
}

/**
 * Kart token bilgilerini AES-256-GCM ile şifreler.
 * CVV veya ham kart numarası veritabanında asla açık saklanmaz.
 */
function encryptCardToken(payload) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getAesKey(), iv);
  const json = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptCardToken(cipherString) {
  const [ivHex, tagHex, dataHex] = String(cipherString).split(':');
  if (!ivHex || !tagHex || !dataHex) {
    throw new Error('Geçersiz şifreli kart token formatı.');
  }
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    getAesKey(),
    Buffer.from(ivHex, 'hex')
  );
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return JSON.parse(decrypted.toString('utf8'));
}

function sanitizeDigits(value) {
  return String(value || '').replace(/\D/g, '');
}

function detectCardBrand(cardNumber) {
  const digits = sanitizeDigits(cardNumber);
  if (/^9792/.test(digits)) return 'Troy';
  if (/^4/.test(digits)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^3[47]/.test(digits)) return 'Amex';
  return 'Mastercard';
}

function maskCardNumber(cardNumber) {
  const digits = sanitizeDigits(cardNumber);
  const last4 = digits.slice(-4).padStart(4, '0');
  return `**** **** **** ${last4}`;
}

function generateSecureToken(prefix = 'tok') {
  return `${prefix}_${crypto.randomBytes(18).toString('hex')}`;
}

module.exports = {
  encryptCardToken,
  decryptCardToken,
  sanitizeDigits,
  detectCardBrand,
  maskCardNumber,
  generateSecureToken,
};
