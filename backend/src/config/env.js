const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

module.exports = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: (process.env.DATABASE_URL || '').trim(),
  jwtSecret: process.env.JWT_SECRET || 'qrmasa_dev_jwt_secret_change_in_prod_2026',
  jwtExpiresIn: '7d',
  paymentEncryptionKey:
    process.env.PAYMENT_ENCRYPTION_KEY ||
    '9f8e7d6c5b4a392817263544536271809f8e7d6c5b4a39281726354453627180',
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  openaiApiKey: (process.env.OPENAI_API_KEY || '').trim(),
  openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || '').trim(),
};
