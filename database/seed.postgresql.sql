-- ============================================================================
-- QRMasa AI - Başlangıç Örnek Verileri (PostgreSQL Seed)
-- Detaylı dinamik tohumlama (bcrypt şifreli kullanıcılar dahil) backend/src/db/seed.js
-- tarafından uygulama ilk kez ayağa kalktığında otomatik çalıştırılır.
-- ============================================================================

INSERT INTO venues (slug, name, description, address, phone, cover_image, is_open, service_fee_percent)
VALUES
  ('anadolu-bistro', 'Anadolu Bistro & Roastery', 'Özel kavrum kahveler, dünya mutfağı kaseleri, gurme burgerler ve ev yapımı tatlılar.', 'Caferağa Mah. Moda Cad. No:42 Kadıköy / İstanbul', '+90 216 555 01 42', 'https://images.unsplash.com/photo-1554118811-1e0d58224f24?w=800', TRUE, 0.00),
  ('moda-sahil-kafe', 'Moda Sahil Kahve & Mutfak', 'Deniz esintisi eşliğinde taze kahvaltı, salata ve artizan kahve deneyimi.', 'Moda Sahil Yolu No:18 Kadıköy / İstanbul', '+90 216 555 01 99', 'https://images.unsplash.com/photo-1559925393-8be0ec4767c8?w=800', TRUE, 0.00)
ON CONFLICT (slug) DO NOTHING;
