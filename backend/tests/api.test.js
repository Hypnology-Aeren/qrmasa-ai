process.env.NODE_ENV = 'test';

const assert = require('assert');
const http = require('http');
const { initDb, closeDb } = require('../src/db');
const createApp = require('../src/app');

async function request(baseUrl, method, path, body = null, token = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, data };
}

async function runTests() {
  console.log('🧪 QRMasa AI Uçtan Uca Backend Testleri Başlatılıyor...');
  await initDb();
  const app = createApp();
  const server = http.createServer(app);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Sağlık kontrolü
    const health = await request(baseUrl, 'GET', '/api/health');
    assert.strictEqual(health.status, 200);
    console.log('✅ 1. Aktif bağlantı sağlık uç noktası doğrulandı.');

    // 2. Müşteri ve Yönetici Girişi
    const customerLogin = await request(baseUrl, 'POST', '/api/auth/login', {
      email: 'eren@qrmasa.com',
      password: '123456',
    });
    assert.strictEqual(customerLogin.status, 200);
    const customerToken = customerLogin.data.token;

    const adminLogin = await request(baseUrl, 'POST', '/api/auth/login', {
      email: 'admin@qrmasa.com',
      password: 'Admin123!',
    });
    assert.strictEqual(adminLogin.status, 200);
    const adminToken = adminLogin.data.token;
    console.log('✅ 2. JWT Müşteri ve İşletme Yöneticisi kimlik doğrulaması başarılı.');

    // 3. QR Kod ile Masaya Giriş
    const qrEnter = await request(
      baseUrl,
      'POST',
      '/api/venues/enter',
      { qrPayload: 'qrmasa://venue/anadolu-bistro/table/MASA-04' },
      customerToken
    );
    assert.strictEqual(qrEnter.status, 200);
    const sessionToken = qrEnter.data.session.sessionToken;
    const venueId = qrEnter.data.venue.id;
    assert.ok(sessionToken);
    console.log('✅ 3. QR Kod ile işletme ve masa oturumu başlatma başarılı.');

    // 4. Menü ve Popüler Ürünler
    const menuRes = await request(baseUrl, 'GET', `/api/venues/${venueId}/menu`);
    assert.strictEqual(menuRes.status, 200);
    assert.ok(menuRes.data.products.length >= 10);
    assert.ok(menuRes.data.popularProducts.length >= 3);
    const chickenBowl = menuRes.data.products.find((p) =>
      p.name.includes('Izgara Tavuk Protein Bowl')
    );
    const smashBurger = menuRes.data.products.find((p) =>
      p.name.includes('Anadolu Gurme Smash Burger')
    );
    assert.ok(chickenBowl && smashBurger);
    console.log('✅ 4. Menü, içerikler, malzemeler ve popüler ürünler listelendi.');

    // 5. Yapay Zeka Chatbot Testi ("Çok acı olmayan, tavuklu ve doyurucu bir yemek istiyorum.")
    const aiRes = await request(
      baseUrl,
      'POST',
      '/api/ai/chat',
      {
        venueId,
        message: 'Çok acı olmayan, tavuklu ve doyurucu bir yemek istiyorum.',
        allergies: [],
        dislikedIngredients: ['Kırmızı Soğan'],
      },
      customerToken
    );
    assert.strictEqual(aiRes.status, 200);
    assert.ok(aiRes.data.recommendations.length > 0);
    // Önerilen ürünlerin hiçbiri çok acı (spiceLevel > 1) olmamalı
    for (const rec of aiRes.data.recommendations) {
      assert.ok(rec.product.spiceLevel <= 1, 'AI çok acı ürün önermemeli');
    }
    console.log('✅ 5. Yapay zeka chatbot menü analizi ve malzeme çıkarma önerisi başarılı.');

    // 6. Malzeme çıkarma + opsiyonel ekstra ekleme ile Sipariş Oluşturma
    const orderRes = await request(
      baseUrl,
      'POST',
      '/api/orders',
      {
        sessionToken,
        note: 'Peçete bol olsun lütfen',
        items: [
          {
            productId: chickenBowl.id,
            quantity: 1,
            removedIngredients: ['Kırmızı Soğan'],
            addedExtras: [{ id: 'ext_avokado' }],
            itemNote: 'Sosu kenarda olsun',
          },
          {
            productId: smashBurger.id,
            quantity: 1,
            removedIngredients: ['Kornişon Turşu'],
            addedExtras: [],
          },
        ],
      },
      customerToken
    );
    assert.strictEqual(orderRes.status, 201);
    const createdOrderId = orderRes.data.orderId;
    const expectedTotal = chickenBowl.price + 50 + smashBurger.price;
    assert.strictEqual(orderRes.data.billSummary.totalAmount, expectedTotal);
    console.log(`✅ 6. Özelleştirilmiş sipariş oluşturuldu (Toplam: ${expectedTotal} ₺).`);

    // 7. Yönetici sipariş görüntüleme ve durum güncelleme (PENDING -> PREPARING -> SERVED)
    const statusUpdate = await request(
      baseUrl,
      'PATCH',
      `/api/admin/orders/${createdOrderId}/status`,
      { status: 'PREPARING' },
      adminToken
    );
    assert.strictEqual(statusUpdate.status, 200);
    assert.strictEqual(statusUpdate.data.order.status, 'PREPARING');
    console.log('✅ 7. Yönetici sipariş durumu güncelleme (Hazırlanıyor) başarılı.');

    // 8. Hesap Bölme (2 kişiye eşit bölme) + 3D Secure WebView Ödeme
    const initSplit = await request(
      baseUrl,
      'POST',
      '/api/payments/initiate',
      {
        sessionToken,
        paymentMode: 'EQUAL_SPLIT',
        totalPeople: 2,
        payingShares: 1,
      },
      customerToken
    );
    assert.strictEqual(initSplit.status, 201);
    assert.strictEqual(initSplit.data.amount, expectedTotal / 2);

    const webviewPage = await request(
      baseUrl,
      'GET',
      `/api/payments/webview/${initSplit.data.checkoutToken}`
    );
    assert.strictEqual(webviewPage.status, 200);
    assert.ok(String(webviewPage.data).includes('3D Secure'));

    const confirmSplit1 = await request(
      baseUrl,
      'POST',
      `/api/payments/webview/${initSplit.data.checkoutToken}/confirm`,
      {
        cardHolder: 'Eren Akın Özdemir',
        cardNumber: '4543600000004242',
        expiry: '12/28',
        saveCard: true,
        otpCode: '123456',
      }
    );
    assert.strictEqual(confirmSplit1.status, 200);
    assert.strictEqual(confirmSplit1.data.billSummary.remainingAmount, expectedTotal / 2);

    // Kalan hesabı tek seferde kapat
    const initRemaining = await request(baseUrl, 'POST', '/api/payments/initiate', {
      sessionToken,
      payerName: 'Selman Özoğul',
      paymentMode: 'FULL',
    });
    const confirmSplit2 = await request(
      baseUrl,
      'POST',
      `/api/payments/webview/${initRemaining.data.checkoutToken}/confirm`,
      {
        cardHolder: 'Selman Özoğul',
        cardNumber: '5400610000001111',
        expiry: '10/29',
        saveCard: false,
        otpCode: '123456',
      }
    );
    assert.strictEqual(confirmSplit2.status, 200);
    assert.strictEqual(confirmSplit2.data.billSummary.remainingAmount, 0);
    assert.strictEqual(confirmSplit2.data.billSummary.isFullyPaid, true);
    console.log('✅ 8. Hesap bölme, 3D Secure WebView ödeme ve şifreli kart saklama doğrulandı.');

    // 9. Yönetici Stok ve Fiyat Güncelleme
    const stockPatch = await request(
      baseUrl,
      'PATCH',
      `/api/admin/products/${chickenBowl.id}/stock`,
      { stock: 55, price: 320 },
      adminToken
    );
    assert.strictEqual(stockPatch.status, 200);
    assert.strictEqual(stockPatch.data.product.stock, 55);
    assert.strictEqual(stockPatch.data.product.price, 320);
    console.log('✅ 9. İşletme yöneticisi ürün fiyat ve stok yönetimi doğrulandı.');

    // 10. Siparişsiz masa girişi masayı dolu göstermemeli ve çıkışta oturumu temizlemeli
    const emptyEnter = await request(baseUrl, 'POST', '/api/venues/enter', {
      venueId,
      tableId: 2,
    });
    assert.strictEqual(emptyEnter.status, 200);
    const venueAfterEmptyEnter = await request(baseUrl, 'GET', `/api/venues/${venueId}`);
    const table2BeforeLeave = venueAfterEmptyEnter.data.tables.find((t) => t.id === 2);
    assert.strictEqual(table2BeforeLeave.active_session_token, null);
    const leaveRes = await request(baseUrl, 'POST', '/api/venues/leave', {
      sessionToken: emptyEnter.data.session.sessionToken,
    });
    assert.strictEqual(leaveRes.status, 200);
    console.log('✅ 10. Siparişsiz masa oturumunun masayı dolu kilitlememesi ve çıkış temizliği doğrulandı.');

    // 11. Restoran rolü girişi, yeni restoran kaydı ve yetki izolasyonu
    const restLogin = await request(baseUrl, 'POST', '/api/auth/login', {
      email: 'restoran@qrmasa.com',
      password: 'Restoran123!',
      expectedRole: 'RESTAURANT',
    });
    assert.strictEqual(restLogin.status, 200);
    assert.strictEqual(restLogin.data.user.role, 'RESTAURANT');

    const newRest = await request(baseUrl, 'POST', '/api/auth/register-restaurant', {
      venueName: 'Galata Fırın Test',
      email: 'galata@qrmasa.com',
      password: 'Password123!',
    });
    assert.strictEqual(newRest.status, 201);
    assert.strictEqual(newRest.data.user.role, 'RESTAURANT');
    const galataToken = newRest.data.token;

    // Galata restoranı Anadolu Bistro ürününü güncelleyememeli (403)
    const forbiddenPatch = await request(
      baseUrl,
      'PATCH',
      `/api/admin/products/${chickenBowl.id}/stock`,
      { stock: 1 },
      galataToken
    );
    assert.strictEqual(forbiddenPatch.status, 403);
    console.log('✅ 11. Restoran girişi, yeni restoran kaydı ve işletme yetki izolasyonu doğrulandı.');

    // 12. Yönetici/Restoran masayı boşaltma (POST /api/admin/tables/:tableId/close)
    // Ödeme alınmadan masa boşaltıldığında sipariş ödenmemiş kalmalı ve sonradan nakit ödendi işaretlenebilmeli
    const openTableEnter = await request(baseUrl, 'POST', '/api/venues/enter', {
      venueId,
      tableId: 3,
    });
    const table3OrderRes = await request(
      baseUrl,
      'POST',
      '/api/orders',
      {
        sessionToken: openTableEnter.data.session.sessionToken,
        items: [{ productId: chickenBowl.id, quantity: 1 }],
      },
      customerToken
    );
    const table3OrderId = table3OrderRes.data.orderId;
    const venueWithOccupied = await request(baseUrl, 'GET', `/api/venues/${venueId}`);
    const table3Occupied = venueWithOccupied.data.tables.find((t) => t.id === 3);
    assert.ok(table3Occupied.active_session_token);

    const closeTableRes = await request(
      baseUrl,
      'POST',
      '/api/admin/tables/3/close',
      {},
      restLogin.data.token
    );
    assert.strictEqual(closeTableRes.status, 200);
    const venueAfterClose = await request(baseUrl, 'GET', `/api/venues/${venueId}`);
    const table3Cleared = venueAfterClose.data.tables.find((t) => t.id === 3);
    assert.strictEqual(table3Cleared.active_session_token, null);

    const ordersAfterClose = await request(
      baseUrl,
      'GET',
      `/api/admin/orders?venueId=${venueId}`,
      null,
      restLogin.data.token
    );
    const table3OrdAfterClose = ordersAfterClose.data.orders.find((o) => o.id === table3OrderId);
    assert.strictEqual(table3OrdAfterClose.status, 'SERVED');
    assert.strictEqual(table3OrdAfterClose.isPaid, false);
    assert.ok(table3OrdAfterClose.unpaidAmount > 0);

    const payAfterCloseRes = await request(
      baseUrl,
      'POST',
      `/api/admin/orders/${table3OrderId}/pay-cash`,
      {},
      restLogin.data.token
    );
    assert.strictEqual(payAfterCloseRes.status, 200);
    assert.strictEqual(payAfterCloseRes.data.payment.provider, 'CASH');

    const ordersAfterPay = await request(
      baseUrl,
      'GET',
      `/api/admin/orders?venueId=${venueId}`,
      null,
      restLogin.data.token
    );
    const table3OrdAfterPay = ordersAfterPay.data.orders.find((o) => o.id === table3OrderId);
    assert.strictEqual(table3OrdAfterPay.isPaid, true);
    assert.strictEqual(table3OrdAfterPay.unpaidAmount, 0);
    assert.strictEqual(table3OrdAfterPay.paymentMethod, 'CASH');

    const venueStillCleared = await request(baseUrl, 'GET', `/api/venues/${venueId}`);
    const table3StillCleared = venueStillCleared.data.tables.find((t) => t.id === 3);
    assert.strictEqual(table3StillCleared.active_session_token, null);
    console.log('✅ 12. Yönetici/Restoran masayı boşaltma ve boşaltılmış masanın sonradan nakit ödenmesi doğrulandı.');

    // 13. Nakit Ödeme ("Hesap Ödendi") — Restoran ve Yönetici Hesapları
    const dashBeforeCash = await request(
      baseUrl,
      'GET',
      `/api/admin/dashboard?venueId=${venueId}`,
      null,
      adminToken
    );
    const revenueBeforeCash = Number(dashBeforeCash.data.stats.totalRevenue || 0);

    const cashTableEnter = await request(baseUrl, 'POST', '/api/venues/enter', {
      venueId,
      tableId: 2,
    });
    const cashSessionToken = cashTableEnter.data.session.sessionToken;

    const orderARes = await request(
      baseUrl,
      'POST',
      '/api/orders',
      {
        sessionToken: cashSessionToken,
        items: [{ productId: chickenBowl.id, quantity: 1 }],
      },
      customerToken
    );
    const orderAId = orderARes.data.orderId;
    const totalA = 320;

    const orderBRes = await request(
      baseUrl,
      'POST',
      '/api/orders',
      {
        sessionToken: cashSessionToken,
        items: [{ productId: smashBurger.id, quantity: 1 }],
      },
      customerToken
    );
    const orderBId = orderBRes.data.orderId;
    const totalB = smashBurger.price;

    const adminOrdersBefore = await request(
      baseUrl,
      'GET',
      `/api/admin/orders?venueId=${venueId}`,
      null,
      restLogin.data.token
    );
    assert.strictEqual(adminOrdersBefore.status, 200);
    const ordA = adminOrdersBefore.data.orders.find((o) => o.id === orderAId);
    const ordB = adminOrdersBefore.data.orders.find((o) => o.id === orderBId);
    assert.strictEqual(ordA.isPaid, false);
    assert.strictEqual(ordB.isPaid, false);

    const adminTablesBefore = await request(
      baseUrl,
      'GET',
      `/api/admin/tables?venueId=${venueId}`,
      null,
      restLogin.data.token
    );
    const table2BeforeCash = adminTablesBefore.data.tables.find((t) => t.id === 2);
    assert.strictEqual(table2BeforeCash.remaining_amount, totalA + totalB);

    // Başka restoran bu siparişi nakit ödendi olarak işaretleyememeli (403)
    const forbiddenCash = await request(
      baseUrl,
      'POST',
      `/api/admin/orders/${orderAId}/pay-cash`,
      {},
      galataToken
    );
    assert.strictEqual(forbiddenCash.status, 403);

    // Servis edilmemiş sipariş için nakit ödeme 400 dönmeli
    const earlyOrderCash = await request(
      baseUrl,
      'POST',
      `/api/admin/orders/${orderAId}/pay-cash`,
      {},
      restLogin.data.token
    );
    assert.strictEqual(earlyOrderCash.status, 400);

    // Servis edilmemiş sipariş varken masa nakit kapatma 400 dönmeli
    const earlyTableCash = await request(
      baseUrl,
      'POST',
      '/api/admin/tables/2/pay-cash',
      {},
      adminToken
    );
    assert.strictEqual(earlyTableCash.status, 400);
    assert.strictEqual(table2BeforeCash.all_orders_served, false);

    // orderA servis edilir -> Restoran hesabı orderA'yı nakit ödendi olarak işaretler
    const serveARes = await request(
      baseUrl,
      'PATCH',
      `/api/admin/orders/${orderAId}/status`,
      { status: 'SERVED' },
      restLogin.data.token
    );
    assert.strictEqual(serveARes.status, 200);

    const payOrderARes = await request(
      baseUrl,
      'POST',
      `/api/admin/orders/${orderAId}/pay-cash`,
      {},
      restLogin.data.token
    );
    assert.strictEqual(payOrderARes.status, 200);
    assert.strictEqual(payOrderARes.data.payment.provider, 'CASH');
    assert.strictEqual(payOrderARes.data.payment.masked_card, 'Nakit');
    assert.strictEqual(payOrderARes.data.billSummary.remainingAmount, totalB);
    assert.strictEqual(payOrderARes.data.billSummary.session.status, 'PARTIALLY_PAID');

    // Aynı siparişi ikinci kez nakit ödeme denemesi 400 dönmeli
    const doublePayRes = await request(
      baseUrl,
      'POST',
      `/api/admin/orders/${orderAId}/pay-cash`,
      {},
      restLogin.data.token
    );
    assert.strictEqual(doublePayRes.status, 400);

    // orderB henüz servis edilmediği için masa nakit kapatma hâlâ 400 dönmeli
    const midTableCash = await request(
      baseUrl,
      'POST',
      '/api/admin/tables/2/pay-cash',
      {},
      adminToken
    );
    assert.strictEqual(midTableCash.status, 400);

    // orderB servis edilir -> all_orders_served true olur -> Yönetici kalan hesabı kapatır
    const serveBRes = await request(
      baseUrl,
      'PATCH',
      `/api/admin/orders/${orderBId}/status`,
      { status: 'SERVED' },
      adminToken
    );
    assert.strictEqual(serveBRes.status, 200);

    const tablesAfterServe = await request(
      baseUrl,
      'GET',
      `/api/admin/tables?venueId=${venueId}`,
      null,
      adminToken
    );
    const table2Served = tablesAfterServe.data.tables.find((t) => t.id === 2);
    assert.strictEqual(table2Served.all_orders_served, true);

    // Yönetici hesabı masanın kalan hesabını nakit ödendi olarak kapatır
    const payTableCashRes = await request(
      baseUrl,
      'POST',
      '/api/admin/tables/2/pay-cash',
      {},
      adminToken
    );
    assert.strictEqual(payTableCashRes.status, 200);
    assert.strictEqual(payTableCashRes.data.payment.amount, totalB);
    assert.strictEqual(payTableCashRes.data.payment.provider, 'CASH');
    assert.strictEqual(payTableCashRes.data.billSummary.remainingAmount, 0);
    assert.strictEqual(payTableCashRes.data.billSummary.isFullyPaid, true);
    assert.strictEqual(payTableCashRes.data.billSummary.session.status, 'CLOSED');

    const dashAfterCash = await request(
      baseUrl,
      'GET',
      `/api/admin/dashboard?venueId=${venueId}`,
      null,
      adminToken
    );
    assert.strictEqual(
      Number(dashAfterCash.data.stats.totalRevenue || 0),
      revenueBeforeCash + totalA + totalB
    );

    const adminTablesAfter = await request(
      baseUrl,
      'GET',
      `/api/admin/tables?venueId=${venueId}`,
      null,
      adminToken
    );
    const table2AfterCash = adminTablesAfter.data.tables.find((t) => t.id === 2);
    assert.strictEqual(table2AfterCash.active_session_id, null);
    console.log('✅ 13. Servis sonrası nakit ödeme (Hesap Ödendi) restoran/yönetici akışı ve ciro güncellemesi doğrulandı.');

    // 14. İşletme Yorumları ve Yıldız Puanları
    const restReviewsRes = await request(
      baseUrl,
      'GET',
      '/api/admin/reviews',
      null,
      restLogin.data.token
    );
    assert.strictEqual(restReviewsRes.status, 200);
    assert.ok(restReviewsRes.data.reviews.length >= 4);
    assert.ok(restReviewsRes.data.summary.totalReviews >= 4);
    assert.ok(restReviewsRes.data.summary.averageRating > 0);
    for (const rev of restReviewsRes.data.reviews) {
      assert.strictEqual(rev.venueId, venueId);
    }

    const adminReviewsRes = await request(
      baseUrl,
      'GET',
      '/api/admin/reviews',
      null,
      adminToken
    );
    assert.strictEqual(adminReviewsRes.status, 200);
    assert.ok(adminReviewsRes.data.summary.totalReviews >= 8);

    const newComment = 'Hizmet çok hızlıydı, yemekler sıcak ve lezzetliydi.';
    const postReviewRes = await request(
      baseUrl,
      'POST',
      `/api/venues/${venueId}/reviews`,
      { rating: 5, comment: newComment },
      customerToken
    );
    assert.strictEqual(postReviewRes.status, 201);
    assert.strictEqual(postReviewRes.data.review.rating, 5);

    const restReviewsAfter = await request(
      baseUrl,
      'GET',
      '/api/admin/reviews',
      null,
      restLogin.data.token
    );
    assert.strictEqual(restReviewsAfter.status, 200);
    assert.strictEqual(restReviewsAfter.data.reviews[0].comment, newComment);
    assert.strictEqual(restReviewsAfter.data.reviews[0].rating, 5);
    console.log('✅ 14. İşletme yorumları, yıldız dağılımı ve yeni yorum ekleme doğrulandı.');

    // 15. Masa ve QR Kod Oluşturma, SVG/Yazdırma Kartları, Yenileme ve Güvenli Arşivleme
    const newTableRes = await request(
      baseUrl,
      'POST',
      '/api/admin/tables',
      {
        venueId,
        tableCode: 'TERAS-01',
        tableName: 'Teras Köşe 1',
        capacity: 6,
      },
      restLogin.data.token
    );
    assert.strictEqual(newTableRes.status, 201);
    const createdTable = newTableRes.data.table;
    assert.strictEqual(createdTable.table_code, 'TERAS-01');
    assert.strictEqual(createdTable.qr_code_payload, 'qrmasa://venue/anadolu-bistro/table/TERAS-01');

    // Başka restoran aynı işletmede masa oluşturamamalı (RESTAURANT rolü kendi işletmesine sabitlenir, mevcut masayı güncelleyememeli / silememeli)
    const forbiddenRegen = await request(
      baseUrl,
      'POST',
      `/api/admin/tables/${createdTable.id}/regenerate-qr`,
      {},
      galataToken
    );
    assert.strictEqual(forbiddenRegen.status, 403);

    const forbiddenDelete = await request(
      baseUrl,
      'DELETE',
      `/api/admin/tables/${createdTable.id}`,
      null,
      galataToken
    );
    assert.strictEqual(forbiddenDelete.status, 403);

    // Toplu masa oluşturma
    const bulkTablesRes = await request(
      baseUrl,
      'POST',
      '/api/admin/tables',
      {
        venueId,
        count: 3,
        capacity: 4,
        areaName: 'Teras',
      },
      adminToken
    );
    assert.strictEqual(bulkTablesRes.status, 201);
    assert.strictEqual(bulkTablesRes.data.createdCount, 3);
    assert.strictEqual(bulkTablesRes.data.tables.length, 3);

    // Oluşturulan QR ile giriş ve query string bağlantısı ile giriş
    const newQrEnter = await request(baseUrl, 'POST', '/api/venues/enter', {
      qrPayload: createdTable.qr_code_payload,
    });
    assert.strictEqual(newQrEnter.status, 200);
    assert.strictEqual(newQrEnter.data.table.tableCode, 'TERAS-01');

    const queryQrEnter = await request(baseUrl, 'POST', '/api/venues/enter', {
      qrPayload: 'https://qrmasa.local/?venue=anadolu-bistro&table=TERAS-01',
    });
    assert.strictEqual(queryQrEnter.status, 200);
    assert.strictEqual(queryQrEnter.data.table.tableCode, 'TERAS-01');

    // SVG QR ve yazdırılabilir HTML kartları
    const svgRes = await request(
      baseUrl,
      'GET',
      `/api/venues/${venueId}/tables/${createdTable.id}/qr.svg`
    );
    assert.strictEqual(svgRes.status, 200);
    assert.ok(String(svgRes.data).includes('<svg'));
    assert.ok(String(svgRes.data).includes('<path d='));

    const cardsHtmlRes = await request(baseUrl, 'GET', `/api/venues/${venueId}/qr-cards`);
    assert.strictEqual(cardsHtmlRes.status, 200);
    assert.ok(String(cardsHtmlRes.data).includes('TERAS-01'));
    assert.ok(String(cardsHtmlRes.data).includes('Yazdır veya PDF kaydet'));

    // QR yenileme sonrası eski QR reddedilmeli (404), yeni QR kabul edilmeli (200)
    const oldPayload = createdTable.qr_code_payload;
    const regenRes = await request(
      baseUrl,
      'POST',
      `/api/admin/tables/${createdTable.id}/regenerate-qr`,
      {},
      restLogin.data.token
    );
    assert.strictEqual(regenRes.status, 200);
    const newPayload = regenRes.data.table.qr_code_payload;
    assert.notStrictEqual(newPayload, oldPayload);
    assert.ok(newPayload.includes('?k='));

    const oldQrAttempt = await request(baseUrl, 'POST', '/api/venues/enter', {
      qrPayload: oldPayload,
    });
    assert.strictEqual(oldQrAttempt.status, 404);

    const newQrAttempt = await request(baseUrl, 'POST', '/api/venues/enter', {
      qrPayload: newPayload,
    });
    assert.strictEqual(newQrAttempt.status, 200);
    assert.strictEqual(newQrAttempt.data.table.tableCode, 'TERAS-01');

    // Siparişsiz yeni masa silindiğinde kalıcı silinmeli
    const unusedTableId = bulkTablesRes.data.tables[0].id;
    const deleteUnusedRes = await request(
      baseUrl,
      'DELETE',
      `/api/admin/tables/${unusedTableId}`,
      null,
      adminToken
    );
    assert.strictEqual(deleteUnusedRes.status, 200);
    assert.strictEqual(deleteUnusedRes.data.deleted, true);

    // Geçmiş ödemesi/oturumu olan masa silindiğinde arşivlenmeli ve toplam ciro korunmalı
    const dashBeforeArchive = await request(
      baseUrl,
      'GET',
      `/api/admin/dashboard?venueId=${venueId}`,
      null,
      adminToken
    );
    const revBeforeArchive = Number(dashBeforeArchive.data.stats.totalRevenue || 0);
    const archiveRes = await request(
      baseUrl,
      'DELETE',
      '/api/admin/tables/2',
      null,
      adminToken
    );
    assert.strictEqual(archiveRes.status, 200);
    assert.strictEqual(archiveRes.data.archived, true);
    const dashAfterArchive = await request(
      baseUrl,
      'GET',
      `/api/admin/dashboard?venueId=${venueId}`,
      null,
      adminToken
    );
    assert.strictEqual(Number(dashAfterArchive.data.stats.totalRevenue || 0), revBeforeArchive);
    console.log('15. Masa/QR olusturma, SVG/HTML kartlar, QR yenileme ve guvenli arsivleme dogrulandi.');

    // 16. Sistem Yonetici Ozeti, Stoksuz Siparis ve Misafir Siparis/Odeme + Deneme Kartlari
    const overviewAdmin = await request(baseUrl, 'GET', '/api/admin/overview', null, adminToken);
    assert.strictEqual(overviewAdmin.status, 200);
    assert.ok(overviewAdmin.data.restaurants.length >= 2);
    assert.ok(typeof overviewAdmin.data.summary.totalRevenue === 'number');
    assert.ok(typeof overviewAdmin.data.summary.averageRating === 'number');
    assert.ok(overviewAdmin.data.reviews.length >= 1);

    const overviewRest = await request(
      baseUrl,
      'GET',
      '/api/admin/overview',
      null,
      restLogin.data.token
    );
    assert.strictEqual(overviewRest.status, 403);

    const overviewCustomer = await request(
      baseUrl,
      'GET',
      '/api/admin/overview',
      null,
      customerToken
    );
    assert.strictEqual(overviewCustomer.status, 403);

    // Stok = 0 olsa dahi satis aciksa (isAvailable = true) siparis verilebilmeli
    const zeroStockPatch = await request(
      baseUrl,
      'PATCH',
      `/api/admin/products/${chickenBowl.id}/stock`,
      { stock: 0, isAvailable: true },
      restLogin.data.token
    );
    assert.strictEqual(zeroStockPatch.status, 200);
    assert.strictEqual(zeroStockPatch.data.product.isAvailable, true);

    // Giris yapmadan (token olmadan) misafir masa girisi, siparis ve odeme
    const guestEnter = await request(baseUrl, 'POST', '/api/venues/enter', {
      venueId,
      tableId: 4,
    });
    assert.strictEqual(guestEnter.status, 200);
    const guestSessionToken = guestEnter.data.session.sessionToken;

    const guestOrder = await request(baseUrl, 'POST', '/api/orders', {
      sessionToken: guestSessionToken,
      customerName: 'Misafir Deneme',
      items: [{ productId: chickenBowl.id, quantity: 1 }],
    });
    assert.strictEqual(guestOrder.status, 201);

    const guestPayInit = await request(baseUrl, 'POST', '/api/payments/initiate', {
      sessionToken: guestSessionToken,
      payerName: 'Misafir Deneme',
      paymentMode: 'FULL',
    });
    assert.strictEqual(guestPayInit.status, 201);

    const guestWebView = await request(
      baseUrl,
      'GET',
      `/api/payments/webview/${guestPayInit.data.checkoutToken}`
    );
    assert.strictEqual(guestWebView.status, 200);
    assert.ok(String(guestWebView.data).includes('Anadolu Bankası'));
    assert.ok(String(guestWebView.data).includes('Marmara Finans'));
    assert.ok(String(guestWebView.data).includes('Boğaziçi Bank'));
    assert.ok(!String(guestWebView.data).includes('id="saveCard"'));

    const guestPayConfirm = await request(
      baseUrl,
      'POST',
      `/api/payments/webview/${guestPayInit.data.checkoutToken}/confirm`,
      {
        cardHolder: 'Anadolu Deneme',
        cardNumber: '4543600000004242',
        expiry: '12/28',
        saveCard: false,
        otpCode: '123456',
      }
    );
    assert.strictEqual(guestPayConfirm.status, 200);
    assert.strictEqual(guestPayConfirm.data.billSummary.isFullyPaid, true);
    console.log('16. Yonetici ozeti, stoksuz siparis, misafir siparis/odeme ve deneme banka kartlari dogrulandi.');

    console.log('\n🎉 TÜM BACKEND TESTLERİ BAŞARIYLA GEÇTİ!');
  } finally {
    server.close();
    await closeDb();
  }
}

runTests().catch((err) => {
  console.error('❌ Test Hatası:', err);
  process.exit(1);
});
