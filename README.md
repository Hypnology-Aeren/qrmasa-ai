# 🍽️ QRMasa AI — Akıllı Kafe & Restoran QR Menü, Sipariş, Hesap Bölme ve Yapay Zeka Asistanı

Kafelerde ve restoranlarda **QR kod veya mobil uygulama** üzerinden menü inceleme, malzeme özelleştirme, sipariş oluşturma, canlı sipariş takibi, **hesap bölme / 3D Secure WebView ödeme** ve **yapay zeka destekli kişiselleştirilmiş ürün önerisi** süreçlerini tek bir platformda birleştiren tam kapsamlı mobil uygulama ve yönetim sistemi.

---

## 👥 Grup Üyeleri

- **Selman Özoğul**
- **Abdullah Emirhan Yıldırım**
- **Burhan Keseli**
- **Eren Akın Özdemir**

---

## 🛠️ Kullanılan Teknolojiler

| Katman | Teknoloji |
| :--- | :--- |
| **Mobil Framework** | React Native (Expo SDK 58 + TypeScript — Android, iOS ve Web uyumlu) |
| **Durum Yönetimi** | Zustand (`useAuthStore`, `useSessionStore`, `useCartStore`, `useChatStore`) |
| **Backend** | Node.js + Express (`helmet`, `cors`, `express-rate-limit`, `jsonwebtoken`, `bcryptjs`) |
| **Veritabanı** | PostgreSQL (`pg` + sıfır kurulum kalıcı `@electric-sql/pglite` desteği) & MySQL şeması (`database/schema.mysql.sql`) |
| **Ödeme Sistemi** | 3D Secure WebView Entegrasyonu (`react-native-webview`) + AES-256-GCM kart tokenizasyonu |
| **Yapay Zeka** | Google Gemini API / OpenAI API entegrasyonu + Hibrit Türkçe NLP Menü & Alerjen Analiz Motoru |
| **Güvenlik & Bağlantı** | `expo-secure-store` şifreli oturum saklama, `@react-native-community/netinfo` aktif internet kontrolü |

---

## ✨ Karşılanan Gereksinimler ve Özellikler

1. **QR Kod veya Uygulama Üzerinden Giriş:** `expo-camera` ile masadaki QR kodu tarayarak veya uygulama içinden işletme ve masa seçerek ortak masa oturumuna (`table_session`) katılma.
2. **Menü, İçerik ve Malzeme Görüntüleme:** Kategorize menü, kalori, hazırlık süresi, acı seviyesi (`0-3`), kullanılan malzemeler ve alerjen uyarıları.
3. **Malzeme Çıkarma & Opsiyonel Ekstra Ekleme:** Ürün içerisinden istenmeyen malzemeleri çıkarma (`- Kırmızı Soğan Olmasın`) ve ücretli opsiyonel malzeme ekleme (`+ Avokado Dilimleri`).
4. **Sepet ve Stok Kontrollü Sipariş:** Atomik veritabanı işlemi (transaction) ile stok kontrolü, stok düşümü ve mutfağa sipariş iletimi.
5. **Canlı Sipariş Takibi:** `Alındı` → `Hazırlanıyor` → `Servise Hazır` → `Servis Edildi` adımlarının anlık takibi.
6. **Hesap Görüntüleme ve 3 Farklı Hesap Bölme Modu:**
   - **Tek Seferde Öde:** Kalan tüm masa hesabını tek seferde kapatma.
   - **Kişi Sayısına Eşit Böl:** Masadaki kişi sayısına (`2..12 kişi`) göre eşit pay hesaplama ve kendi payını ödeme.
   - **Ürün Seçerek Öde:** Masadaki ödenmemiş kalemlerden yalnızca kendi yediğin ürünleri seçerek ödeme.
7. **Güvenli 3D Secure WebView Ödeme ve Şifreli Kart Saklama:** Ham kart numarası veya CVV asla saklanmaz; yalnızca maskeli kart (`**** **** **** 4242`) ve AES-256-GCM şifreli token saklanır.
8. **Yapay Zeka Destekli Gurme Chatbot & Alerji Koruması:**
   - *"Çok acı olmayan, tavuklu ve doyurucu bir yemek istiyorum."* gibi doğal Türkçe ifadeleri analiz ederek stoktaki en uygun ürünleri önerir.
   - Alerjileri (`Laktoz`, `Gluten`, `Kuruyemiş`, `Yumurta` vb.) kesin olarak filtreler; çıkarılabilir istenmeyen malzemeleri otomatik özelleştirme önerisiyle sunar.
9. **Popüler Ürünler Vitrini:** Gerçek sipariş sayısına (`order_count`) göre işletmenin en popüler ürünlerini öne çıkarır.
10. **İşletme Yöneticisi Paneli:** Menü, kategori, ürün, fiyat ve stok yönetimi (`-1 / +10 / Tükendi`), gelen siparişlerin mutfak özelleştirme detaylarını görme ve sipariş durumunu güncelleme.
11. **Aktif İnternet Bağlantısı Kontrolü:** Bağlantı kesildiğinde `NetworkGuard` bileşeni kullanıcıyı bilgilendirir ve çevrimdışı hatalı işlemleri engeller.

---

## 📂 Proje Dizin Yapısı

```text
qrmasa-ai/
├── docker-compose.yml            # PostgreSQL 16 + Adminer konteyner kurulumu
├── database/
│   ├── schema.postgresql.sql     # PostgreSQL tablo ve indeks şeması
│   ├── seed.postgresql.sql       # Başlangıç işletme kayıtları
│   └── schema.mysql.sql          # Alternatif MySQL 8.0 uyumlu veritabanı şeması
├── backend/                      # Node.js + Express REST API
│   ├── src/
│   │   ├── config/env.js
│   │   ├── db/                   # PostgreSQL (pg / PGlite) bağlantı ve zengin Türkçe seed verisi
│   │   ├── middleware/auth.js    # JWT ve Yönetici (ADMIN) yetki kontrolü
│   │   ├── routes/               # auth, venues, orders, payments, ai, admin uç noktaları
│   │   ├── services/             # AI öneri motoru & 3D Secure WebView ödeme sayfası üretici
│   │   └── utils/security.js     # AES-256-GCM kart token şifreleme
│   └── tests/api.test.js         # Uçtan uca otomatik API doğrulama testleri
└── mobile/                       # React Native (Expo + TypeScript) Mobil Uygulama
    ├── App.tsx
    └── src/
        ├── components/           # NetworkGuard, ProductCustomizeModal, CartModal, PaymentWebViewModal, ProfileModal
        ├── screens/              # EntryScreen, MenuScreen, AIChatScreen, OrdersAndBillScreen, AdminDashboardScreen
        ├── services/api.ts       # Otomatik IP algılayıcı HTTP istemcisi
        └── store/                # Zustand state depoları
```

---

## 🚀 Kurulum ve Çalıştırma

### 1. Backend Sunucusunu Başlatma

```bash
cd backend
npm install
npm start
```

> **Not:** `backend/.env` içerisinde `DATABASE_URL` tanımlarsanız harici **PostgreSQL** sunucusuna bağlanır; boş bırakırsanız herhangi bir ek kurulum gerektirmeden yerleşik **PostgreSQL (PGlite)** motorunu `backend/data/pgdata` dizininde otomatik başlatır ve örnek menü verilerini yükler.
> Gerçek Gemini veya OpenAI LLM yanıtları için `backend/.env` içerisine `GEMINI_API_KEY` veya `OPENAI_API_KEY` ekleyebilirsiniz.

Backend uçtan uca testlerini çalıştırmak için:

```bash
cd backend
npm test
```

### 2. React Native Mobil Uygulamayı Başlatma

```bash
cd mobile
npm install
npx expo start
```

- Fiziksel telefonda **Expo Go** ile QR okutarak, Android Emülatörde (`a`), iOS Simülatörde (`i`) veya Web tarayıcısında (`w`) çalıştırabilirsiniz.

---

## 🔑 Hazır Demo Hesapları

| Rol | E-posta | Şifre |
| :--- | :--- | :--- |
| **İşletme Yöneticisi (Admin)** | `admin@qrmasa.com` | `Admin123!` |
| **Müşteri (Eren Akın Özdemir)** | `eren@qrmasa.com` | `123456` |
| **Müşteri (Selman Özoğul)** | `selman@qrmasa.com` | `123456` |
| **Müşteri (Abdullah Emirhan Yıldırım)** | `emirhan@qrmasa.com` | `123456` |
| **Müşteri (Burhan Keseli)** | `burhan@qrmasa.com` | `123456` |
| **3D Secure Demo SMS Kodu** | — | `123456` |
