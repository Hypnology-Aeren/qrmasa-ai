# QRMasa AI — Akıllı Kafe & Restoran QR Menü, Sipariş, Hesap Bölme ve Yapay Zeka Asistanı

Kafelerde ve restoranlarda **QR kod veya mobil uygulama** üzerinden menü inceleme, malzeme özelleştirme, sipariş oluşturma, canlı sipariş takibi, **hesap bölme / 3D Secure WebView ödeme**, işletme değerlendirmeleri ve **yapay zeka destekli kişiselleştirilmiş ürün önerisi** süreçlerini tek bir platformda birleştiren tam kapsamlı mobil uygulama ve yönetim sistemi.

---

## Grup Üyeleri

- **Selman Özoğul**
- **Abdullah Emirhan Yıldırım**
- **Burhan Keseli**
- **Eren Akın Özdemir**

---

## Kullanılan Teknolojiler

| Katman | Teknoloji |
| :--- | :--- |
| **Mobil Framework** | React Native `0.88`, Expo SDK `58`, TypeScript (Android, iOS ve Web uyumlu) |
| **Durum Yönetimi** | Zustand (`useAuthStore`, `useSessionStore`, `useCartStore`, `useChatStore`, `useDialogStore`) |
| **Backend** | Node.js + Express (`helmet`, `cors`, `express-rate-limit`, `jsonwebtoken`, `bcryptjs`) |
| **Veritabanı** | PostgreSQL (`pg` + sıfır kurulum kalıcı `@electric-sql/pglite` desteği) ve MySQL `8.0` şeması (`database/schema.mysql.sql`) |
| **Ödeme Sistemi** | 3D Secure WebView (`react-native-webview`) + AES-256-GCM kart tokenizasyonu + hazır test banka kartları |
| **Yapay Zeka** | Google Gemini API / OpenAI API entegrasyonu + Hibrit Türkçe NLP Menü & Alerjen Analiz Motoru |
| **Kamera & Medya** | `expo-camera` (QR tarayıcı), `expo-image-picker` (galeriden menü görseli ekleme) |
| **Güvenlik & Bağlantı** | `expo-secure-store` şifreli oturum saklama, `@react-native-community/netinfo` aktif internet kontrolü |

---

## Karşılanan Gereksinimler ve Özellikler

1. **QR Kod veya Uygulama Üzerinden Giriş:** `expo-camera` ile masadaki QR kodu tarayarak veya uygulama içinden işletme ve masa seçerek ortak masa oturumuna (`table_session`) katılma. Kamera testi için hazır yüksek çözünürlüklü PNG QR kodları `qr-kodlar/tum-qr-kodlar.html` sayfasında bulunur.
2. **Menü, İçerik ve Malzeme Görüntüleme:** Kategorize menü, kalori, hazırlık süresi, acı seviyesi (`0-3`), kullanılan malzemeler, alerjen uyarıları ve popüler ürünler vitrini.
3. **Malzeme Çıkarma ve Opsiyonel Ekstra Ekleme:** Ürün içerisinden istenmeyen malzemeleri çıkarma ve ücretli opsiyonel malzeme ekleme.
4. **Üye ve Misafir Sipariş / Ödeme Akışı:** Hem giriş yapmış kullanıcılar hem de giriş yapmadan masa açan misafirler sipariş oluşturabilir ve hesap ödeyebilir.
5. **Canlı Sipariş Takibi:** `Alındı` -> `Hazırlanıyor` -> `Hazır` -> `Servis edildi` adımlarının anlık takibi.
6. **Hesap Görüntüleme ve 3 Farklı Hesap Bölme Modu:**
   - **Tek Seferde Öde:** Kalan tüm masa hesabını tek seferde kapatma.
   - **Kişi Sayısına Eşit Böl:** Masadaki kişi sayısına göre eşit pay hesaplama ve kendi payını ödeme.
   - **Ürün Seçerek Öde:** Masadaki ödenmemiş kalemlerden yalnızca seçilen ürünleri ödeme.
7. **Güvenli 3D Secure WebView Ödeme ve Deneme Kartları:** Ham kart numarası veya CVV asla saklanmaz; yalnızca maskeli kart ve AES-256-GCM şifreli token saklanır. Ödeme ekranında tek dokunuşla doldurulabilen 3 hazır deneme banka kartı (Anadolu Bankası Visa, Marmara Finans Mastercard, Boğaziçi Bank Visa) bulunur.
8. **Yapay Zeka Destekli Gurme Asistan ve Alerjen Koruması:**
   - *"Çok acı olmayan, tavuklu ve doyurucu bir yemek istiyorum."* gibi doğal Türkçe ifadeleri analiz ederek uygun ürünleri önerir.
   - Giriş yapmış kullanıcıların alerji ve istenmeyen malzeme tercihlerini filtreler; giriş yapılmamışken alerjen seçimi yerine giriş uyarısı gösterir.
9. **İşletme Değerlendirmeleri ve Yıldız Puanları:** Ödeme sonrası müşteriler işletmeye 1-5 yıldız puan ve yorum bırakabilir.
10. **Restoran Paneli (`RESTAURANT` rolü):**
    - Girişte doğrudan Restoran Paneli açılır (müşteri ana menüsü gösterilmez).
    - Gelen siparişlerin mutfak özelleştirme detaylarını görme ve durum güncelleme.
    - Servis edilen siparişler ve masalar için nakit ödeme (**Hesap ödendi**) kaydı oluşturma ve masayı boşaltma.
    - Ürün ekleme/düzenleme ekranında bağlantı (URL) veya **galeriden fotoğraf seçme** (`expo-image-picker`). Stok takibi ve kritik stok bölümü kaldırılmıştır; ürünler satışa açık/kapalı olarak yönetilir.
    - Masalar sekmesinde masadaki ürünlerin fotoğraf, isim ve adet bilgilerini görme; uzun listelerde **Daha fazla göster / Daha az göster** geçişi.
    - Yeni masa ekleme, toplu masa oluşturma ve masa QR kartı görüntüleme/yazdırma.
11. **Sistem Yönetici Paneli (`ADMIN` rolü):**
    - Restoran operasyon panellerinden tamamen ayrılmıştır; girişte doğrudan Yönetici Paneli açılır.
    - Tüm restoranların toplam cirolarını, sipariş sayılarını, ortalama yıldız puanlarını, puan dağılımlarını ve gelen müşteri yorumlarını tek ekranda görüntüler.
12. **Aktif İnternet Bağlantısı ve Tutarlı Dialog Sistemi:** Bağlantı kesildiğinde `NetworkGuard` bileşeni kullanıcıyı bilgilendirir; tüm uyarı ve onay pencereleri ortak `AppDialog` bileşeni ile gösterilir.

---

## Proje Dizin Yapısı

```text
qrmasa-ai/
├── baslat-backend.bat              # Windows hızlı backend başlatma betiği
├── baslat-mobil.bat                # Windows hızlı mobil başlatma betiği
├── docker-compose.yml              # Opsiyonel PostgreSQL 16 + Adminer kurulumu
├── README.md                       # Proje ve teslim dokümantasyonu
├── qr-kodlar/                      # Kamera testi için hazır 13 masa QR PNG dosyası
│   └── tum-qr-kodlar.html          # Tüm QR kodlarını tek ekranda açan test sayfası
├── database/
│   ├── schema.postgresql.sql       # PostgreSQL tablo ve indeks şeması
│   ├── seed.postgresql.sql         # Başlangıç işletme kayıtları
│   └── schema.mysql.sql            # Alternatif MySQL 8.0 uyumlu veritabanı şeması
├── backend/                        # Node.js + Express REST API
│   ├── .env.example                # Örnek ortam değişkenleri
│   ├── src/
│   │   ├── app.js
│   │   ├── server.js
│   │   ├── config/env.js
│   │   ├── db/                     # PostgreSQL (pg / PGlite) bağlantı ve seed verisi
│   │   ├── middleware/auth.js      # JWT ve rol bazlı yetki kontrolü
│   │   ├── routes/                 # auth, venues, orders, payments, ai, admin
│   │   ├── services/               # AI öneri motoru & 3D Secure WebView ödeme sayfası
│   │   └── utils/                  # AES-256-GCM şifreleme ve çevrimdışı QR kod üretici
│   └── tests/api.test.js           # 16 bölümlük uçtan uca API doğrulama testi
└── mobile/                         # React Native (Expo + TypeScript) Mobil Uygulama
    ├── App.tsx
    └── src/
        ├── components/             # AppDialog, CartModal, NetworkGuard, PaymentWebViewModal,
        │                           # ProductCustomizeModal, ProfileModal, QrCodeImage, TableQrModal,
        │                           # AnimatedFoodLoader
        ├── screens/                # EntryScreen, AuthScreen, MenuScreen, AIChatScreen,
        │                           # OrdersAndBillScreen, AdminDashboardScreen, SystemAdminScreen
        ├── services/api.ts         # Otomatik IP algılayıcı HTTP istemcisi
        ├── store/                  # Zustand state depoları
        ├── theme/tokens.ts         # Ortak renk, tipografi ve boşluk tasarım tokenları
        ├── types/index.ts          # TypeScript veri tipleri
        └── utils/                  # imagePicker.ts, qrCode.ts, secureStorage.ts
```

---

## Kurulum, Çalıştırma ve Test

### Hızlı Başlatma (Windows)

- Backend sunucusu için: [baslat-backend.bat](baslat-backend.bat)
- Mobil uygulama için: [baslat-mobil.bat](baslat-mobil.bat)

### 1. Backend Sunucusunu Başlatma

```bash
cd backend
npm install
npm start
```

> **Not:** `backend/.env` içerisinde `DATABASE_URL` tanımlarsanız harici **PostgreSQL** sunucusuna bağlanır; boş bırakırsanız ek kurulum gerektirmeden yerleşik **PostgreSQL (PGlite)** motorunu `backend/data/pgdata` dizininde otomatik başlatır ve örnek verileri yükler.
> İsteğe bağlı olarak `docker-compose.yml` ile PostgreSQL 16 + Adminer ayağa kaldırabilirsiniz (`docker compose up -d`).
> Gerçek Gemini veya OpenAI yanıtları için `backend/.env` içerisine `GEMINI_API_KEY` veya `OPENAI_API_KEY` ekleyebilirsiniz.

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

TypeScript tip kontrolü için:

```bash
cd mobile
npm run typecheck
```

### 3. Kamera ile Masa QR Testi

Tarayıcıda `qr-kodlar/tum-qr-kodlar.html` dosyasını açıp telefon kamerasını istediğiniz masanın QR koduna tutarak doğrudan o masaya giriş yapabilirsiniz.

---

## Hazır Demo Hesapları

| Rol | E-posta | Şifre | Açılan Ekran |
| :--- | :--- | :--- | :--- |
| **Sistem Yöneticisi (`ADMIN`)** | `admin@qrmasa.com` | `Admin123!` | Sistem Yönetici Paneli (cirolar, yıldız puanları, yorumlar) |
| **Restoran — Anadolu Bistro (`RESTAURANT`)** | `restoran@qrmasa.com` | `Restoran123!` | Restoran Paneli (Anadolu Bistro & Roastery) |
| **Restoran — Moda Sahil (`RESTAURANT`)** | `modasahil@qrmasa.com` | `Restoran123!` | Restoran Paneli (Moda Sahil Kahve & Mutfak) |
| **Müşteri (Eren Akın Özdemir)** | `eren@qrmasa.com` | `123456` | Müşteri Uygulaması |
| **Müşteri (Selman Özoğul)** | `selman@qrmasa.com` | `123456` | Müşteri Uygulaması |
| **Müşteri (Abdullah Emirhan Yıldırım)** | `emirhan@qrmasa.com` | `123456` | Müşteri Uygulaması |
| **Müşteri (Burhan Keseli)** | `burhan@qrmasa.com` | `123456` | Müşteri Uygulaması |
| **3D Secure Demo SMS Kodu** | — | `123456` | Ödeme ekranında 3 hazır test kartı tek tıkla doldurulabilir |
