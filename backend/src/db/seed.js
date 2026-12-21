const bcrypt = require('bcryptjs');

async function cleanupLegacyCategoryIcons(db) {
  const catRes = await db.query('SELECT id, icon FROM categories');
  for (const row of catRes.rows) {
    if (row.icon && /[^\x20-\x7E]/.test(row.icon)) {
      await db.query("UPDATE categories SET icon = '' WHERE id = $1", [row.id]);
    }
  }
}

async function ensureRestaurantAccounts(db) {
  const venueRes = await db.query('SELECT id, slug FROM venues ORDER BY id ASC');
  const bistro = venueRes.rows.find((v) => v.slug === 'anadolu-bistro');
  const sahil = venueRes.rows.find((v) => v.slug === 'moda-sahil-kafe');
  if (!bistro && !sahil) return;

  const restHash = await bcrypt.hash('Restoran123!', 10);
  const accounts = [];
  if (bistro) {
    accounts.push({
      fullName: 'Anadolu Bistro İşletmesi',
      email: 'restoran@qrmasa.com',
      phone: '+90 216 555 01 42',
      venueId: bistro.id,
    });
  }
  if (sahil) {
    accounts.push({
      fullName: 'Moda Sahil İşletmesi',
      email: 'modasahil@qrmasa.com',
      phone: '+90 216 555 01 99',
      venueId: sahil.id,
    });
  }

  for (const acc of accounts) {
    await db.query(
      `INSERT INTO users (full_name, email, password_hash, phone, role, managed_venue_id, allergies, disliked_ingredients)
       VALUES ($1, $2, $3, $4, 'RESTAURANT', $5, '[]'::jsonb, '[]'::jsonb)
       ON CONFLICT (email) DO UPDATE
       SET role = 'RESTAURANT',
           managed_venue_id = EXCLUDED.managed_venue_id`,
      [acc.fullName, acc.email, restHash, acc.phone, acc.venueId]
    );
  }
}

async function ensureInitialReviews(db) {
  const countRes = await db.query('SELECT COUNT(*)::int AS count FROM venue_reviews');
  if (countRes.rows[0] && Number(countRes.rows[0].count) > 0) {
    return;
  }

  const venueRes = await db.query('SELECT id, slug FROM venues ORDER BY id ASC');
  const bistro = venueRes.rows.find((v) => v.slug === 'anadolu-bistro');
  const sahil = venueRes.rows.find((v) => v.slug === 'moda-sahil-kafe');

  const sampleReviews = [];
  if (bistro) {
    sampleReviews.push(
      {
        venueId: bistro.id,
        customerName: 'Selin Demir',
        rating: 5,
        comment: 'Izgara tavuk bowl sıcak ve dengeli geldi. Servis hızı ve çalışanların ilgisi çok iyiydi.',
        interval: '2 hours',
      },
      {
        venueId: bistro.id,
        customerName: 'Mert Kaya',
        rating: 5,
        comment: 'Smash burger ekmeği taze ve eti tam kıvamındaydı. Masadan QR ile sipariş vermek pratik.',
        interval: '1 day',
      },
      {
        venueId: bistro.id,
        customerName: 'Zeynep Aydın',
        rating: 4,
        comment: 'Lezzetler güzel, özellikle soslar başarılı. Akşam yoğunluğunda sipariş biraz geç geldi.',
        interval: '2 days',
      },
      {
        venueId: bistro.id,
        customerName: 'Emre Çelik',
        rating: 5,
        comment: 'Alerjen uyarısı ve malzeme çıkarma seçeneği çok işime yaradı, gönül rahatlığıyla sipariş verdim.',
        interval: '4 days',
      },
      {
        venueId: bistro.id,
        customerName: 'Deniz Arslan',
        rating: 3,
        comment: 'Yemekler fena değildi ama porsiyon biraz daha doyurucu olabilirdi. Ortam temiz ve ferah.',
        interval: '6 days',
      }
    );
  }
  if (sahil) {
    sampleReviews.push(
      {
        venueId: sahil.id,
        customerName: 'Ece Yılmaz',
        rating: 5,
        comment: 'Avokadolu ekşi maya tost harika, kahveleri de çok taze. Hafta sonu favorimiz oldu.',
        interval: '3 hours',
      },
      {
        venueId: sahil.id,
        customerName: 'Burak Öztürk',
        rating: 4,
        comment: 'Flat white tam istediğim sertlikteydi. Sahile yakın sakin bir ortam.',
        interval: '1 day',
      },
      {
        venueId: sahil.id,
        customerName: 'Ayşe Şahin',
        rating: 5,
        comment: 'Kahvaltı tabağı doyurucu, masa servisi hızlı ve güler yüzlü.',
        interval: '3 days',
      },
      {
        venueId: sahil.id,
        customerName: 'Can Koç',
        rating: 4,
        comment: 'Müzik sesi ideal seviyede, çalışmak ve kahve içmek için uygun bir mekan.',
        interval: '5 days',
      }
    );
  }

  for (const rev of sampleReviews) {
    await db.query(
      `INSERT INTO venue_reviews (venue_id, customer_name, rating, comment, created_at)
       VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP - ($5)::interval)`,
      [rev.venueId, rev.customerName, rev.rating, rev.comment, rev.interval]
    );
  }
}

async function migrateAndCleanupDatabase(db) {
  await db.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS managed_venue_id INTEGER');
  await db.query('ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check');
  await db.query(
    "ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('CUSTOMER', 'RESTAURANT', 'ADMIN'))"
  );

  await cleanupLegacyCategoryIcons(db);

  // Önceki sürümde "Masayı boşalt" ile ödemesiz işaretlenmiş kalemleri geri aç
  await db.query(`
    UPDATE order_items oi
    SET is_paid = FALSE
    FROM orders o
    WHERE oi.order_id = o.id
      AND oi.is_paid = TRUE
      AND oi.paid_by_payment_id IS NULL
      AND o.status <> 'CANCELLED'
      AND COALESCE((
        SELECT SUM(o2.total_amount) FROM orders o2
        WHERE o2.table_session_id = o.table_session_id AND o2.status <> 'CANCELLED'
      ), 0) > COALESCE((
        SELECT SUM(p.amount) FROM payments p
        WHERE p.table_session_id = o.table_session_id AND p.status = 'SUCCESS'
      ), 0) + 0.01
  `);

  // Boş veya hesabı tamamen kapanmış eski masa oturumlarını temizle
  await db.query(`
    UPDATE table_sessions ts
    SET status = 'CLOSED', closed_at = COALESCE(closed_at, CURRENT_TIMESTAMP)
    WHERE ts.status IN ('OPEN', 'PARTIALLY_PAID')
      AND (
        NOT EXISTS (
          SELECT 1 FROM orders o
          WHERE o.table_session_id = ts.id AND o.status <> 'CANCELLED'
        )
        OR (
          COALESCE((SELECT SUM(o.total_amount) FROM orders o WHERE o.table_session_id = ts.id AND o.status <> 'CANCELLED'), 0)
          <= COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.table_session_id = ts.id AND p.status = 'SUCCESS'), 0) + 0.01
        )
      )
  `);
}

async function seedDatabase(db) {
  await migrateAndCleanupDatabase(db);

  const existing = await db.query('SELECT COUNT(*)::int AS count FROM venues');
  if (existing.rows[0] && Number(existing.rows[0].count) > 0) {
    // Eğer venues tablosu SQL init ile dolmuş ama ürünler henüz eklenmemişse kontrol et
    const prodCheck = await db.query('SELECT COUNT(*)::int AS count FROM products');
    if (prodCheck.rows[0] && Number(prodCheck.rows[0].count) > 0) {
      await ensureRestaurantAccounts(db);
      await ensureInitialReviews(db);
      return;
    }
  }

  console.log('[Seed] Başlangıç verileri yükleniyor...');

  const adminHash = await bcrypt.hash('Admin123!', 10);
  const userHash = await bcrypt.hash('123456', 10);

  // Grup üyeleri ve yönetici hesapları
  const usersToSeed = [
    {
      fullName: 'İşletme Yöneticisi',
      email: 'admin@qrmasa.com',
      hash: adminHash,
      phone: '+90 555 000 00 01',
      role: 'ADMIN',
      allergies: [],
      disliked: [],
    },
    {
      fullName: 'Eren Akın Özdemir',
      email: 'eren@qrmasa.com',
      hash: userHash,
      phone: '+90 555 100 00 01',
      role: 'CUSTOMER',
      allergies: [],
      disliked: ['Kırmızı Soğan'],
    },
    {
      fullName: 'Selman Özoğul',
      email: 'selman@qrmasa.com',
      hash: userHash,
      phone: '+90 555 100 00 02',
      role: 'CUSTOMER',
      allergies: [],
      disliked: [],
    },
    {
      fullName: 'Abdullah Emirhan Yıldırım',
      email: 'emirhan@qrmasa.com',
      hash: userHash,
      phone: '+90 555 100 00 03',
      role: 'CUSTOMER',
      allergies: ['Kuruyemiş'],
      disliked: [],
    },
    {
      fullName: 'Burhan Keseli',
      email: 'burhan@qrmasa.com',
      hash: userHash,
      phone: '+90 555 100 00 04',
      role: 'CUSTOMER',
      allergies: [],
      disliked: [],
    },
  ];

  for (const u of usersToSeed) {
    await db.query(
      `INSERT INTO users (full_name, email, password_hash, phone, role, allergies, disliked_ingredients)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb)
       ON CONFLICT (email) DO NOTHING`,
      [
        u.fullName,
        u.email,
        u.hash,
        u.phone,
        u.role,
        JSON.stringify(u.allergies),
        JSON.stringify(u.disliked),
      ]
    );
  }

  // İşletmeler
  await db.query(
    `INSERT INTO venues (slug, name, description, address, phone, cover_image, is_open, service_fee_percent)
     VALUES
     ('anadolu-bistro', 'Anadolu Bistro & Roastery', 'Özel kavrum kahveler, dünya mutfağı kaseleri, gurme burgerler ve ev yapımı tatlılar.', 'Caferağa Mah. Moda Cad. No:42 Kadıköy / İstanbul', '+90 216 555 01 42', 'https://images.unsplash.com/photo-1554118811-1e0d58224f24?w=800', TRUE, 0.00),
     ('moda-sahil-kafe', 'Moda Sahil Kahve & Mutfak', 'Deniz esintisi eşliğinde taze kahvaltı, salata ve artizan kahve deneyimi.', 'Moda Sahil Yolu No:18 Kadıköy / İstanbul', '+90 216 555 01 99', 'https://images.unsplash.com/photo-1559925393-8be0ec4767c8?w=800', TRUE, 0.00)
     ON CONFLICT (slug) DO NOTHING`
  );

  const venueRes = await db.query(`SELECT id, slug FROM venues ORDER BY id ASC`);
  const bistro = venueRes.rows.find((v) => v.slug === 'anadolu-bistro');
  const sahil = venueRes.rows.find((v) => v.slug === 'moda-sahil-kafe');

  // Masalar ve QR Kodları
  for (let i = 1; i <= 8; i++) {
    const code = `MASA-0${i}`;
    const qr = `qrmasa://venue/anadolu-bistro/table/${code}`;
    await db.query(
      `INSERT INTO cafe_tables (venue_id, table_code, table_name, capacity, qr_code_payload)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (qr_code_payload) DO NOTHING`,
      [bistro.id, code, `Masa ${i} (${i <= 4 ? 'Bahçe' : 'İç Mekan'})`, i % 2 === 0 ? 4 : 2, qr]
    );
  }

  for (let i = 1; i <= 5; i++) {
    const code = `MASA-0${i}`;
    const qr = `qrmasa://venue/moda-sahil-kafe/table/${code}`;
    await db.query(
      `INSERT INTO cafe_tables (venue_id, table_code, table_name, capacity, qr_code_payload)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (qr_code_payload) DO NOTHING`,
      [sahil.id, code, `Sahil Masa ${i}`, 4, qr]
    );
  }

  // Kategoriler (Anadolu Bistro)
  const categoriesData = [
    { name: 'Kaseler & Ana Yemekler', icon: '', sort: 1 },
    { name: 'Burger & Wrap', icon: '', sort: 2 },
    { name: 'Makarna & Pizza', icon: '', sort: 3 },
    { name: 'Salata & Hafif', icon: '', sort: 4 },
    { name: 'Başlangıç & Atıştırmalık', icon: '', sort: 5 },
    { name: 'Ev Yapımı Tatlılar', icon: '', sort: 6 },
    { name: 'Kahve & İçecekler', icon: '', sort: 7 },
  ];

  const categoryMap = {};
  for (const cat of categoriesData) {
    const res = await db.query(
      `INSERT INTO categories (venue_id, name, icon, sort_order)
       VALUES ($1, $2, $3, $4) RETURNING id, name`,
      [bistro.id, cat.name, cat.icon, cat.sort]
    );
    categoryMap[cat.name] = res.rows[0].id;
  }

  const productsData = [
    {
      category: 'Kaseler & Ana Yemekler',
      name: 'Izgara Tavuk Protein Bowl',
      description:
        'Özel baharatlarla marine edilmiş yumuşak ızgara tavuk göğsü, basmati pirinç, fırınlanmış tatlı patates, mısır, çeri domates ve hafif sarımsaklı yoğurt sos ile doyurucu kase.',
      price: 310,
      image: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=600',
      stock: 40,
      isPopular: true,
      orderCount: 164,
      spiceLevel: 0,
      satietyLevel: 'FILLING',
      calories: 620,
      prepTime: 16,
      dietaryTags: ['tavuklu', 'yüksek protein', 'glutensiz', 'doyurucu'],
      allergens: ['Laktoz', 'Sarımsak'],
      ingredients: [
        { name: 'Marine Izgara Tavuk Göğsü', removable: false },
        { name: 'Basmati Pirinç', removable: false },
        { name: 'Fırın Tatlı Patates', removable: true },
        { name: 'Kırmızı Soğan', removable: true },
        { name: 'Tatlı Mısır', removable: true },
        { name: 'Çeri Domates', removable: true },
        { name: 'Sarımsaklı Yoğurt Sos', removable: true },
      ],
      extras: [
        { id: 'ext_avokado', name: 'Avokado Dilimleri', price: 50 },
        { id: 'ext_tavuk', name: 'Ekstra Izgara Tavuk (+100g)', price: 85 },
        { id: 'ext_hellim', name: 'Izgara Hellim Peyniri', price: 45 },
      ],
    },
    {
      category: 'Kaseler & Ana Yemekler',
      name: 'Teriyaki Soslu Tavuk & Sebzeli Pilav',
      description:
        'Acısız ev yapımı tatlı-tuzlu teriyaki sosla sotelenmiş tavuk parçaları, sote brokoli, havuç, susam ve yasemin pilavı. Çok acı sevmeyenler için ideal ve doyurucu.',
      price: 325,
      image: 'https://images.unsplash.com/photo-1512058564366-18510be2db19?w=600',
      stock: 35,
      isPopular: true,
      orderCount: 128,
      spiceLevel: 0,
      satietyLevel: 'FILLING',
      calories: 650,
      prepTime: 18,
      dietaryTags: ['tavuklu', 'laktozsuz', 'doyurucu'],
      allergens: ['Soya', 'Susam', 'Gluten'],
      ingredients: [
        { name: 'Teriyaki Tavuk Bonfile', removable: false },
        { name: 'Yasemin Pilavı', removable: false },
        { name: 'Sote Brokoli & Havuç', removable: true },
        { name: 'Taze Soğan', removable: true },
        { name: 'Kavrulmuş Susam', removable: true },
      ],
      extras: [
        { id: 'ext_mantar', name: 'Kültür Mantarı Sote', price: 35 },
        { id: 'ext_tavuk2', name: 'Ekstra Tavuk Porsiyon', price: 85 },
      ],
    },
    {
      category: 'Kaseler & Ana Yemekler',
      name: 'Meksika Ateşi Acılı Tavuk Fajita',
      description:
        'Jalapeno biberi, kajun ve acı chipotle sos ile yüksek ateşte mühürlenmiş tavuk dilimleri, renkli biberler, karamelize soğan ve sıcak tortilla ekmeği.',
      price: 345,
      image: 'https://images.unsplash.com/photo-1534352956036-cd81e27dd615?w=600',
      stock: 25,
      isPopular: false,
      orderCount: 74,
      spiceLevel: 3,
      satietyLevel: 'FILLING',
      calories: 710,
      prepTime: 20,
      dietaryTags: ['tavuklu', 'acılı', 'doyurucu'],
      allergens: ['Gluten', 'Laktoz'],
      ingredients: [
        { name: 'Chipotle Soslu Tavuk', removable: false },
        { name: 'Renkli Köy Biberleri', removable: true },
        { name: 'Karamelize Soğan', removable: true },
        { name: 'Jalapeno Biberi', removable: true },
        { name: 'Ekşi Krema Sos', removable: true },
        { name: 'Tortilla Ekmeği', removable: false },
      ],
      extras: [
        { id: 'ext_guacamole', name: 'Guacamole Sos', price: 55 },
        { id: 'ext_cheddar_sos', name: 'Eritilmiş Cheddar Sos', price: 40 },
      ],
    },
    {
      category: 'Kaseler & Ana Yemekler',
      name: 'Izgara Bonfile & Kök Sebze Tabağı',
      description:
        '200g dinlendirilmiş dana bonfile dilimleri, biberiyeli fırın bebek patates, kuşkonmaz ve demi-glace sos.',
      price: 490,
      image: 'https://images.unsplash.com/photo-1600891964092-4316c288032e?w=600',
      stock: 18,
      isPopular: true,
      orderCount: 112,
      spiceLevel: 0,
      satietyLevel: 'FILLING',
      calories: 690,
      prepTime: 22,
      dietaryTags: ['etli', 'glutensiz', 'yüksek protein', 'doyurucu'],
      allergens: ['Laktoz'],
      ingredients: [
        { name: 'Dana Bonfile (200g)', removable: false },
        { name: 'Fırın Bebek Patates', removable: true },
        { name: 'Izgara Kuşkonmaz', removable: true },
        { name: 'Tereyağlı Demi-Glace Sos', removable: true },
      ],
      extras: [
        { id: 'ext_mantar_sos', name: 'Kremalı Mantar Sos', price: 45 },
        { id: 'ext_goz_yumurta', name: 'Göz Yumurta', price: 30 },
      ],
    },
    {
      category: 'Burger & Wrap',
      name: 'Anadolu Gurme Smash Burger',
      description:
        '160g çift kat dana kaburga smash köfte, brioche ekmeği, çift cheddar peyniri, karamelize soğan, kornişon turşu ve imza burger sos. Baharatlı patates kızartması ile.',
      price: 335,
      image: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=600',
      stock: 45,
      isPopular: true,
      orderCount: 215,
      spiceLevel: 0,
      satietyLevel: 'FILLING',
      calories: 840,
      prepTime: 15,
      dietaryTags: ['etli', 'burger', 'doyurucu'],
      allergens: ['Gluten', 'Laktoz', 'Yumurta', 'Susam'],
      ingredients: [
        { name: 'Brioche Burger Ekmeği', removable: false },
        { name: 'Dana Smash Köfte (160g)', removable: false },
        { name: 'Cheddar Peyniri', removable: true },
        { name: 'Karamelize Soğan', removable: true },
        { name: 'Kornişon Turşu', removable: true },
        { name: 'Domates Dilimi', removable: true },
        { name: 'İmza Burger Sos', removable: true },
      ],
      extras: [
        { id: 'ext_dana_fuze', name: 'Dana Füme Et', price: 65 },
        { id: 'ext_ekstra_kofte', name: 'Ekstra Smash Köfte (+80g)', price: 90 },
        { id: 'ext_cheddar_dilim', name: 'Ekstra Cheddar Peyniri', price: 35 },
      ],
    },
    {
      category: 'Burger & Wrap',
      name: 'Çıtır Tavuk & Avokado Wrap',
      description:
        'Altın sarısı çıtır tavuk dilimleri, taze avokado püresi, göbek marul, domates ve hafif ballı hardal sos ile lavaş dürüm. Çok acı olmayan doyurucu bir klasik.',
      price: 285,
      image: 'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?w=600',
      stock: 32,
      isPopular: true,
      orderCount: 143,
      spiceLevel: 1,
      satietyLevel: 'FILLING',
      calories: 640,
      prepTime: 14,
      dietaryTags: ['tavuklu', 'wrap', 'doyurucu'],
      allergens: ['Gluten', 'Yumurta'],
      ingredients: [
        { name: 'Tortilla Lavaş', removable: false },
        { name: 'Çıtır Tavuk Bonfile', removable: false },
        { name: 'Avokado Püresi', removable: true },
        { name: 'Göbek Marul', removable: true },
        { name: 'Domates', removable: true },
        { name: 'Kırmızı Soğan', removable: true },
        { name: 'Ballı Hardal Sos', removable: true },
      ],
      extras: [
        { id: 'ext_cheddar_wrap', name: 'Cheddar Peyniri', price: 35 },
        { id: 'ext_jalapeno_wrap', name: 'Jalapeno Biberi', price: 25 },
      ],
    },
    {
      category: 'Makarna & Pizza',
      name: 'Kremalı Mantarlı Tavuklu Penne',
      description:
        'Taze kültür mantarı, ızgara tavuk dilimleri, krema, fesleğen ve rendelenmiş parmesan peyniri ile pişirilmiş İtalyan penne makarna. Acısız ve oldukça doyurucu.',
      price: 295,
      image: 'https://images.unsplash.com/photo-1621996346565-e3dbc646d9a9?w=600',
      stock: 38,
      isPopular: true,
      orderCount: 158,
      spiceLevel: 0,
      satietyLevel: 'FILLING',
      calories: 720,
      prepTime: 15,
      dietaryTags: ['tavuklu', 'makarna', 'doyurucu'],
      allergens: ['Gluten', 'Laktoz', 'Sarımsak'],
      ingredients: [
        { name: 'Penne Makarna', removable: false },
        { name: 'Izgara Tavuk Dilimleri', removable: false },
        { name: 'Kültür Mantarı', removable: true },
        { name: 'Krema Sos', removable: false },
        { name: 'Sarımsak Aroması', removable: true },
        { name: 'Parmesan Peyniri', removable: true },
        { name: 'Taze Fesleğen', removable: true },
      ],
      extras: [
        { id: 'ext_truf', name: 'Trüf Yağı Dokunuşu', price: 45 },
        { id: 'ext_parmesan', name: 'Ekstra Parmesan', price: 35 },
      ],
    },
    {
      category: 'Makarna & Pizza',
      name: 'Odun Ateşinde Margherita Pizza',
      description:
        'İnce ekşi mayalı hamur, San Marzano domates sosu, taze suda mozzarella, sızma zeytinyağı ve taze fesleğen yaprakları.',
      price: 290,
      image: 'https://images.unsplash.com/photo-1574071318508-1cdbab80d002?w=600',
      stock: 30,
      isPopular: false,
      orderCount: 89,
      spiceLevel: 0,
      satietyLevel: 'FILLING',
      calories: 680,
      prepTime: 18,
      dietaryTags: ['vejetaryen', 'pizza', 'doyurucu'],
      allergens: ['Gluten', 'Laktoz'],
      ingredients: [
        { name: 'Ekşi Mayalı Pizza Hamuru', removable: false },
        { name: 'San Marzano Domates Sos', removable: false },
        { name: 'Suda Mozzarella', removable: false },
        { name: 'Taze Fesleğen', removable: true },
        { name: 'Çeri Domates', removable: true },
      ],
      extras: [
        { id: 'ext_mantar_piz', name: 'Taze Mantar', price: 35 },
        { id: 'ext_misir_piz', name: 'Tatlı Mısır', price: 25 },
        { id: 'ext_roka_piz', name: 'Taze Roka & Parmesan', price: 40 },
      ],
    },
    {
      category: 'Salata & Hafif',
      name: 'Kinoa & Avokadolu Akdeniz Salatası',
      description:
        'Üç renkli kinoa, taze avokado, Akdeniz yeşillikleri, salatalık, nar taneleri, çeri domates ve limon-zeytinyağı sos. %100 Vegan, glutensiz ve laktozsuz.',
      price: 255,
      image: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=600',
      stock: 28,
      isPopular: false,
      orderCount: 82,
      spiceLevel: 0,
      satietyLevel: 'LIGHT',
      calories: 380,
      prepTime: 10,
      dietaryTags: ['vegan', 'vejetaryen', 'glutensiz', 'laktozsuz', 'hafif'],
      allergens: [],
      ingredients: [
        { name: 'Akdeniz Yeşillikleri', removable: false },
        { name: 'Üç Renkli Kinoa', removable: false },
        { name: 'Avokado Dilimleri', removable: true },
        { name: 'Nar Taneleri', removable: true },
        { name: 'Çeri Domates & Salatalık', removable: true },
        { name: 'Limon Zeytinyağı Sos', removable: true },
      ],
      extras: [
        { id: 'ext_izgara_tavuk_sal', name: 'Izgara Tavuk Ekle', price: 80 },
        { id: 'ext_hellim_sal', name: 'Izgara Hellim (Laktoz içerir)', price: 45 },
      ],
    },
    {
      category: 'Başlangıç & Atıştırmalık',
      name: 'Trüflü & Parmesanlı Patates Kızartması',
      description:
        'Çıtır el yapımı patates kızartması, beyaz trüf yağı, rendelenmiş parmesan peyniri ve taze frenk soğanı.',
      price: 165,
      image: 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?w=600',
      stock: 50,
      isPopular: true,
      orderCount: 190,
      spiceLevel: 0,
      satietyLevel: 'MEDIUM',
      calories: 460,
      prepTime: 10,
      dietaryTags: ['vejetaryen', 'glutensiz'],
      allergens: ['Laktoz'],
      ingredients: [
        { name: 'El Yapımı Patates', removable: false },
        { name: 'Trüf Yağı', removable: true },
        { name: 'Parmesan Peyniri', removable: true },
        { name: 'Frenk Soğanı', removable: true },
      ],
      extras: [
        { id: 'ext_cheddar_dip', name: 'Sıcak Cheddar Dip Sos', price: 35 },
        { id: 'ext_aioli_dip', name: 'Sarımsaklı Aioli Sos', price: 25 },
      ],
    },
    {
      category: 'Ev Yapımı Tatlılar',
      name: 'Belçika Çikolatalı San Sebastian Cheesecake',
      description:
        'İçi akışkan kıvamda karamelize San Sebastian cheesecake, yanında sıcak eritilmiş Belçika sütlü çikolatası ile.',
      price: 225,
      image: 'https://images.unsplash.com/photo-1533134242443-d4fd215305ad?w=600',
      stock: 22,
      isPopular: true,
      orderCount: 230,
      spiceLevel: 0,
      satietyLevel: 'MEDIUM',
      calories: 540,
      prepTime: 5,
      dietaryTags: ['tatlı', 'vejetaryen', 'glutensiz'],
      allergens: ['Laktoz', 'Yumurta'],
      ingredients: [
        { name: 'San Sebastian Cheesecake Dilimi', removable: false },
        { name: 'Eritilmiş Belçika Çikolatası', removable: true },
        { name: 'Taze Çilek Dilimleri', removable: true },
      ],
      extras: [
        { id: 'ext_dondurma', name: 'Vanilyalı Dondurma Topu', price: 45 },
        { id: 'ext_fistik', name: 'Boz Antep Fıstığı Tozu (Kuruyemiş)', price: 35 },
      ],
    },
    {
      category: 'Ev Yapımı Tatlılar',
      name: 'Antep Fıstıklı & Çilekli Magnolia',
      description:
        'İpeksi pastacı kreması, taze çilekler, kavrulmuş Antep fıstığı parçaları ve yulaflı bisküvi katmanları.',
      price: 195,
      image: 'https://images.unsplash.com/photo-1488477181946-6428a0291777?w=600',
      stock: 20,
      isPopular: false,
      orderCount: 94,
      spiceLevel: 0,
      satietyLevel: 'LIGHT',
      calories: 410,
      prepTime: 5,
      dietaryTags: ['tatlı', 'vejetaryen'],
      allergens: ['Laktoz', 'Gluten', 'Yumurta', 'Kuruyemiş'],
      ingredients: [
        { name: 'Özel Magnolia Kreması', removable: false },
        { name: 'Taze Çilek', removable: true },
        { name: 'Antep Fıstığı Parçaları', removable: true },
        { name: 'Bisküvi Kıtırı', removable: false },
      ],
      extras: [],
    },
    {
      category: 'Kahve & İçecekler',
      name: 'Iced Spanish Latte',
      description:
        'Çift shot %100 Arabica espresso, soğuk süt, hafif yoğunlaştırılmış süt dokunuşu ve buz.',
      price: 135,
      image: 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?w=600',
      stock: 80,
      isPopular: true,
      orderCount: 275,
      spiceLevel: 0,
      satietyLevel: 'LIGHT',
      calories: 190,
      prepTime: 4,
      dietaryTags: ['kahve', 'soğuk içecek', 'vejetaryen'],
      allergens: ['Laktoz'],
      ingredients: [
        { name: 'Double Shot Espresso', removable: false },
        { name: 'Soğuk Süt', removable: false },
        { name: 'Tatlı Kondanse Süt Şurubu', removable: true },
        { name: 'Buz Küpleri', removable: true },
      ],
      extras: [
        { id: 'ext_yulaf_sut', name: 'Yulaf Sütü ile Hazırla (Laktozsuz)', price: 25 },
        { id: 'ext_extra_shot', name: 'Ekstra Espresso Shot', price: 30 },
      ],
    },
    {
      category: 'Kahve & İçecekler',
      name: 'Etiyopya V60 Demleme Filtre Kahve',
      description:
        'Çiçeksi ve narenciye notalarına sahip nitelikli Etiyopya Yirgacheffe çekirdeklerinden el demlemesi şekersiz sade kahve.',
      price: 125,
      image: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=600',
      stock: 60,
      isPopular: false,
      orderCount: 110,
      spiceLevel: 0,
      satietyLevel: 'LIGHT',
      calories: 5,
      prepTime: 6,
      dietaryTags: ['kahve', 'vegan', 'glutensiz', 'laktozsuz', 'hafif'],
      allergens: [],
      ingredients: [{ name: 'Etiyopya Yirgacheffe Kahve', removable: false }],
      extras: [{ id: 'ext_badem_sut', name: 'Yanında Badem Sütü', price: 25 }],
    },
    {
      category: 'Kahve & İçecekler',
      name: 'Ev Yapımı Taze Naneli Limonata',
      description:
        'Taze sıkılmış Mayer limonu, taze nane yaprakları ve az şekerli ferahlatıcı ev yapımı tarif.',
      price: 110,
      image: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=600',
      stock: 70,
      isPopular: true,
      orderCount: 168,
      spiceLevel: 0,
      satietyLevel: 'LIGHT',
      calories: 115,
      prepTime: 3,
      dietaryTags: ['soğuk içecek', 'vegan', 'glutensiz', 'laktozsuz'],
      allergens: [],
      ingredients: [
        { name: 'Taze Limon Suyu', removable: false },
        { name: 'Taze Nane Yaprakları', removable: true },
        { name: 'Buz', removable: true },
      ],
      extras: [{ id: 'ext_cilek_pure', name: 'Taze Çilek Püresi İlavesi', price: 25 }],
    },
  ];

  for (const p of productsData) {
    await db.query(
      `INSERT INTO products (
        venue_id, category_id, name, description, price, image_url, stock,
        is_available, is_popular, order_count, spice_level, satiety_level,
        calories, prep_time_minutes, dietary_tags, allergens, ingredients, optional_extras
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        TRUE, $8, $9, $10, $11,
        $12, $13, $14::jsonb, $15::jsonb, $16::jsonb, $17::jsonb
      )`,
      [
        bistro.id,
        categoryMap[p.category],
        p.name,
        p.description,
        p.price,
        p.image,
        p.stock,
        p.isPopular,
        p.orderCount,
        p.spiceLevel,
        p.satietyLevel,
        p.calories,
        p.prepTime,
        JSON.stringify(p.dietaryTags),
        JSON.stringify(p.allergens),
        JSON.stringify(p.ingredients),
        JSON.stringify(p.extras),
      ]
    );
  }

  // İkinci işletme (Moda Sahil Kahve & Mutfak) için temel kategori ve ürünler
  const sahilCat1 = await db.query(
    `INSERT INTO categories (venue_id, name, icon, sort_order)
     VALUES ($1, 'Kahvaltı & Tost', '', 1) RETURNING id`,
    [sahil.id]
  );
  const sahilCat2 = await db.query(
    `INSERT INTO categories (venue_id, name, icon, sort_order)
     VALUES ($1, 'Kahve & Tatlı', '', 2) RETURNING id`,
    [sahil.id]
  );

  await db.query(
    `INSERT INTO products (
      venue_id, category_id, name, description, price, image_url, stock,
      is_available, is_popular, order_count, spice_level, satiety_level,
      calories, prep_time_minutes, dietary_tags, allergens, ingredients, optional_extras
    ) VALUES
    ($1, $2, 'Avokadolu & Poşe Yumurtalı Ekşi Maya Tost', 'Kızarmış ekşi mayalı ekmek üzerinde ezilmiş avokado, iki adet poşe yumurta ve çörek otu.', 265, 'https://images.unsplash.com/photo-1525351484163-7529414344d8?w=600', 30, TRUE, TRUE, 95, 0, 'FILLING', 490, 12, '["vejetaryen","kahvaltı","doyurucu"]'::jsonb, '["Gluten","Yumurta"]'::jsonb, '[{"name":"Ekşi Mayalı Ekmek","removable":false},{"name":"Avokado Ezmesi","removable":false},{"name":"Poşe Yumurta","removable":true},{"name":"Çörek Otu","removable":true}]'::jsonb, '[{"id":"ext_som","name":"Füme Somon","price":95},{"id":"ext_beyaz","name":"Ezine Peyniri","price":40}]'::jsonb),
    ($1, $3, 'Flat White', 'Kadifemsi mikro süt köpüğü ve çift shot ristretto uyumu.', 120, 'https://images.unsplash.com/photo-1577968897966-3d4325b36b61?w=600', 60, TRUE, TRUE, 140, 0, 'LIGHT', 120, 4, '["kahve","vejetaryen"]'::jsonb, '["Laktoz"]'::jsonb, '[{"name":"Double Ristretto","removable":false},{"name":"Tam Yağlı Süt","removable":false}]'::jsonb, '[{"id":"ext_yulaf","name":"Yulaf Sütü","price":25}]'::jsonb)`,
    [sahil.id, sahilCat1.rows[0].id, sahilCat2.rows[0].id]
  );

  await ensureRestaurantAccounts(db);
  await ensureInitialReviews(db);
  console.log('[Seed] Başlangıç verileri başarıyla yüklendi.');
}

module.exports = seedDatabase;
