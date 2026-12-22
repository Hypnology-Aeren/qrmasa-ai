-- ============================================================================
-- QRMasa AI - Kafe & Restoran QR Menü, Sipariş, Hesap Bölme ve AI Asistanı
-- PostgreSQL Veritabanı Şeması
-- Grup Üyeleri:
--   - Selman Özoğul
--   - Abdullah Emirhan Yıldırım
--   - Burhan Keseli
--   - Eren Akın Özdemir
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  phone VARCHAR(30),
  role VARCHAR(20) NOT NULL DEFAULT 'CUSTOMER' CHECK (role IN ('CUSTOMER', 'RESTAURANT', 'ADMIN')),
  managed_venue_id INTEGER,
  allergies JSONB NOT NULL DEFAULT '[]'::jsonb,
  disliked_ingredients JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS saved_payment_methods (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  card_holder VARCHAR(120) NOT NULL,
  card_brand VARCHAR(30) NOT NULL DEFAULT 'Mastercard',
  masked_pan VARCHAR(25) NOT NULL,
  last4 VARCHAR(4) NOT NULL,
  expiry_month VARCHAR(2) NOT NULL,
  expiry_year VARCHAR(4) NOT NULL,
  encrypted_token TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS venues (
  id SERIAL PRIMARY KEY,
  slug VARCHAR(80) UNIQUE NOT NULL,
  name VARCHAR(150) NOT NULL,
  description TEXT,
  address TEXT,
  phone VARCHAR(30),
  cover_image TEXT,
  is_open BOOLEAN NOT NULL DEFAULT TRUE,
  service_fee_percent NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS cafe_tables (
  id SERIAL PRIMARY KEY,
  venue_id INTEGER NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  table_code VARCHAR(40) NOT NULL,
  table_name VARCHAR(60) NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 4,
  qr_code_payload VARCHAR(255) UNIQUE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE(venue_id, table_code)
);

CREATE TABLE IF NOT EXISTS table_sessions (
  id SERIAL PRIMARY KEY,
  venue_id INTEGER NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  table_id INTEGER NOT NULL REFERENCES cafe_tables(id) ON DELETE CASCADE,
  session_token VARCHAR(100) UNIQUE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'PARTIALLY_PAID', 'CLOSED')),
  opened_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  closed_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  venue_id INTEGER NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  icon VARCHAR(30) DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  venue_id INTEGER NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  name VARCHAR(150) NOT NULL,
  description TEXT NOT NULL,
  price NUMERIC(10,2) NOT NULL CHECK (price >= 0),
  image_url TEXT,
  stock INTEGER NOT NULL DEFAULT 50 CHECK (stock >= 0),
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  is_popular BOOLEAN NOT NULL DEFAULT FALSE,
  order_count INTEGER NOT NULL DEFAULT 0,
  spice_level INTEGER NOT NULL DEFAULT 0 CHECK (spice_level BETWEEN 0 AND 3),
  satiety_level VARCHAR(20) NOT NULL DEFAULT 'MEDIUM' CHECK (satiety_level IN ('LIGHT', 'MEDIUM', 'FILLING')),
  calories INTEGER DEFAULT 450,
  prep_time_minutes INTEGER DEFAULT 15,
  dietary_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  allergens JSONB NOT NULL DEFAULT '[]'::jsonb,
  ingredients JSONB NOT NULL DEFAULT '[]'::jsonb,
  optional_extras JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  venue_id INTEGER NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  table_session_id INTEGER NOT NULL REFERENCES table_sessions(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  customer_name VARCHAR(120) NOT NULL DEFAULT 'Misafir',
  status VARCHAR(25) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'PREPARING', 'READY', 'SERVED', 'CANCELLED')),
  note TEXT,
  total_amount NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS order_items (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  product_name VARCHAR(150) NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  base_price NUMERIC(10,2) NOT NULL,
  extras_price NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  unit_price NUMERIC(10,2) NOT NULL,
  line_total NUMERIC(10,2) NOT NULL,
  removed_ingredients JSONB NOT NULL DEFAULT '[]'::jsonb,
  added_extras JSONB NOT NULL DEFAULT '[]'::jsonb,
  item_note TEXT,
  is_paid BOOLEAN NOT NULL DEFAULT FALSE,
  paid_by_payment_id INTEGER
);

CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  table_session_id INTEGER NOT NULL REFERENCES table_sessions(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  payer_name VARCHAR(120) NOT NULL DEFAULT 'Misafir',
  payment_mode VARCHAR(25) NOT NULL CHECK (payment_mode IN ('FULL', 'EQUAL_SPLIT', 'ITEM_SPLIT', 'CUSTOM')),
  split_info JSONB NOT NULL DEFAULT '{}'::jsonb,
  amount NUMERIC(10,2) NOT NULL CHECK (amount > 0),
  currency VARCHAR(10) NOT NULL DEFAULT 'TRY',
  provider VARCHAR(40) NOT NULL DEFAULT 'QRMASA_3DS_WEBVIEW',
  checkout_token VARCHAR(140) UNIQUE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SUCCESS', 'FAILED')),
  masked_card VARCHAR(30),
  transaction_ref VARCHAR(100),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS ai_chat_logs (
  id SERIAL PRIMARY KEY,
  venue_id INTEGER NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  user_message TEXT NOT NULL,
  ai_response TEXT NOT NULL,
  recommended_product_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS venue_reviews (
  id SERIAL PRIMARY KEY,
  venue_id INTEGER NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  table_session_id INTEGER REFERENCES table_sessions(id) ON DELETE SET NULL,
  customer_name VARCHAR(120) NOT NULL DEFAULT 'Misafir',
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_products_venue_category ON products(venue_id, category_id);
CREATE INDEX IF NOT EXISTS idx_orders_session ON orders(table_session_id);
CREATE INDEX IF NOT EXISTS idx_orders_venue_status ON orders(venue_id, status);
CREATE INDEX IF NOT EXISTS idx_payments_session ON payments(table_session_id);
CREATE INDEX IF NOT EXISTS idx_venue_reviews_venue ON venue_reviews(venue_id, created_at DESC);

-- ============================================================================
-- Yeni Tablolar ve Güvenli Migrasyonlar (Garson Çağır, Favoriler, Paylaşım Kodu,
-- İptal Nedeni, Bahşiş/Kupon, Yorum Moderasyonu)
-- ============================================================================

CREATE TABLE IF NOT EXISTS service_requests (
  id SERIAL PRIMARY KEY,
  venue_id INTEGER NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  table_id INTEGER NOT NULL REFERENCES cafe_tables(id) ON DELETE CASCADE,
  table_session_id INTEGER REFERENCES table_sessions(id) ON DELETE SET NULL,
  request_type VARCHAR(40) NOT NULL DEFAULT 'WAITER',
  note TEXT NOT NULL DEFAULT '',
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'RESOLVED')),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_service_requests_venue_status ON service_requests(venue_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS user_favorites (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, product_id)
);

ALTER TABLE table_sessions ADD COLUMN IF NOT EXISTS share_code VARCHAR(12);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancel_reason TEXT DEFAULT '';
ALTER TABLE payments ADD COLUMN IF NOT EXISTS tip_amount NUMERIC(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS coupon_code VARCHAR(40) DEFAULT '';
ALTER TABLE venue_reviews ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN NOT NULL DEFAULT FALSE;
