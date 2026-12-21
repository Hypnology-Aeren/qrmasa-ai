-- ============================================================================
-- QRMasa AI - Kafe & Restoran QR Menü, Sipariş, Hesap Bölme ve AI Asistanı
-- MySQL 8.0 Alternatif Veritabanı Şeması (PostgreSQL / MySQL uyumluluğu için)
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  phone VARCHAR(30),
  role ENUM('CUSTOMER', 'RESTAURANT', 'ADMIN') NOT NULL DEFAULT 'CUSTOMER',
  managed_venue_id INT NULL,
  allergies JSON NOT NULL,
  disliked_ingredients JSON NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci;

CREATE TABLE IF NOT EXISTS saved_payment_methods (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  card_holder VARCHAR(120) NOT NULL,
  card_brand VARCHAR(30) NOT NULL DEFAULT 'Mastercard',
  masked_pan VARCHAR(25) NOT NULL,
  last4 VARCHAR(4) NOT NULL,
  expiry_month VARCHAR(2) NOT NULL,
  expiry_year VARCHAR(4) NOT NULL,
  encrypted_token TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci;

CREATE TABLE IF NOT EXISTS venues (
  id INT AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(80) UNIQUE NOT NULL,
  name VARCHAR(150) NOT NULL,
  description TEXT,
  address TEXT,
  phone VARCHAR(30),
  cover_image TEXT,
  is_open BOOLEAN NOT NULL DEFAULT TRUE,
  service_fee_percent DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci;

CREATE TABLE IF NOT EXISTS cafe_tables (
  id INT AUTO_INCREMENT PRIMARY KEY,
  venue_id INT NOT NULL,
  table_code VARCHAR(40) NOT NULL,
  table_name VARCHAR(60) NOT NULL,
  capacity INT NOT NULL DEFAULT 4,
  qr_code_payload VARCHAR(255) UNIQUE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE KEY uq_venue_table (venue_id, table_code),
  FOREIGN KEY (venue_id) REFERENCES venues(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci;

CREATE TABLE IF NOT EXISTS table_sessions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  venue_id INT NOT NULL,
  table_id INT NOT NULL,
  session_token VARCHAR(100) UNIQUE NOT NULL,
  status ENUM('OPEN', 'PARTIALLY_PAID', 'CLOSED') NOT NULL DEFAULT 'OPEN',
  opened_by_user_id INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  closed_at TIMESTAMP NULL,
  FOREIGN KEY (venue_id) REFERENCES venues(id) ON DELETE CASCADE,
  FOREIGN KEY (table_id) REFERENCES cafe_tables(id) ON DELETE CASCADE,
  FOREIGN KEY (opened_by_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci;

CREATE TABLE IF NOT EXISTS categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  venue_id INT NOT NULL,
  name VARCHAR(100) NOT NULL,
  icon VARCHAR(30) DEFAULT '',
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  FOREIGN KEY (venue_id) REFERENCES venues(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci;

CREATE TABLE IF NOT EXISTS products (
  id INT AUTO_INCREMENT PRIMARY KEY,
  venue_id INT NOT NULL,
  category_id INT NOT NULL,
  name VARCHAR(150) NOT NULL,
  description TEXT NOT NULL,
  price DECIMAL(10,2) NOT NULL,
  image_url TEXT,
  stock INT NOT NULL DEFAULT 50,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  is_popular BOOLEAN NOT NULL DEFAULT FALSE,
  order_count INT NOT NULL DEFAULT 0,
  spice_level INT NOT NULL DEFAULT 0,
  satiety_level ENUM('LIGHT', 'MEDIUM', 'FILLING') NOT NULL DEFAULT 'MEDIUM',
  calories INT DEFAULT 450,
  prep_time_minutes INT DEFAULT 15,
  dietary_tags JSON NOT NULL,
  allergens JSON NOT NULL,
  ingredients JSON NOT NULL,
  optional_extras JSON NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (venue_id) REFERENCES venues(id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci;

CREATE TABLE IF NOT EXISTS orders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  venue_id INT NOT NULL,
  table_session_id INT NOT NULL,
  user_id INT NULL,
  customer_name VARCHAR(120) NOT NULL DEFAULT 'Misafir',
  status ENUM('PENDING', 'PREPARING', 'READY', 'SERVED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
  note TEXT,
  total_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (venue_id) REFERENCES venues(id) ON DELETE CASCADE,
  FOREIGN KEY (table_session_id) REFERENCES table_sessions(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci;

CREATE TABLE IF NOT EXISTS order_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT NOT NULL,
  product_id INT NOT NULL,
  product_name VARCHAR(150) NOT NULL,
  quantity INT NOT NULL,
  base_price DECIMAL(10,2) NOT NULL,
  extras_price DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  unit_price DECIMAL(10,2) NOT NULL,
  line_total DECIMAL(10,2) NOT NULL,
  removed_ingredients JSON NOT NULL,
  added_extras JSON NOT NULL,
  item_note TEXT,
  is_paid BOOLEAN NOT NULL DEFAULT FALSE,
  paid_by_payment_id INT NULL,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci;

CREATE TABLE IF NOT EXISTS payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  table_session_id INT NOT NULL,
  user_id INT NULL,
  payer_name VARCHAR(120) NOT NULL DEFAULT 'Misafir',
  payment_mode ENUM('FULL', 'EQUAL_SPLIT', 'ITEM_SPLIT', 'CUSTOM') NOT NULL,
  split_info JSON NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'TRY',
  provider VARCHAR(40) NOT NULL DEFAULT 'QRMASA_3DS_WEBVIEW',
  checkout_token VARCHAR(140) UNIQUE NOT NULL,
  status ENUM('PENDING', 'SUCCESS', 'FAILED') NOT NULL DEFAULT 'PENDING',
  masked_card VARCHAR(30),
  transaction_ref VARCHAR(100),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMP NULL,
  FOREIGN KEY (table_session_id) REFERENCES table_sessions(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci;

CREATE TABLE IF NOT EXISTS venue_reviews (
  id INT AUTO_INCREMENT PRIMARY KEY,
  venue_id INT NOT NULL,
  user_id INT NULL,
  table_session_id INT NULL,
  customer_name VARCHAR(120) NOT NULL DEFAULT 'Misafir',
  rating INT NOT NULL,
  comment TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (venue_id) REFERENCES venues(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (table_session_id) REFERENCES table_sessions(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci;
