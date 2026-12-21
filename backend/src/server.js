const os = require('os');
const config = require('./config/env');
const { initDb, closeDb } = require('./db');
const createApp = require('./app');

function getLanUrls(port) {
  const urls = [];
  const interfaces = os.networkInterfaces();
  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal) {
        urls.push(`http://${info.address}:${port}`);
      }
    }
  }
  return urls;
}

async function startServer() {
  try {
    await initDb();
    const app = createApp();

    const server = app.listen(config.port, '0.0.0.0', () => {
      const lanUrls = getLanUrls(config.port);
      console.log('============================================================');
      console.log(`QRMasa Backend Sunucusu Calisiyor: http://localhost:${config.port}`);
      if (lanUrls.length > 0) {
        console.log(`Yerel Ag (LAN) Adresleri: ${lanUrls.join(', ')}`);
      }
      console.log(`Saglik Kontrolu: http://localhost:${config.port}/api/health`);
      console.log('Yonetici Girisi: admin@qrmasa.com / Admin123!');
      console.log('Restoran Girisi: restoran@qrmasa.com / Restoran123!');
      console.log('Musteri Girisi : eren@qrmasa.com / 123456');
      console.log('============================================================');
    });

    let shuttingDown = false;
    const shutdown = (signal) => {
      if (shuttingDown) return;
      shuttingDown = true;
      console.log(`[Server] ${signal} alindi, sunucu ve veritabani kapatiliyor...`);
      server.close(async () => {
        try {
          await closeDb();
        } catch (err) {
          console.error('[Server] Veritabani kapatilirken hata:', err);
        }
        process.exit(0);
      });
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (err) {
    console.error('[Server Fatal Error] Sunucu başlatılamadı:', err);
    process.exit(1);
  }
}

startServer();
