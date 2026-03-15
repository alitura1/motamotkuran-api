// src/app.js
// Ana uygulama dosyası

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const versesRouter = require('./routes/verses');

const app = express();

// ─── Middleware ───────────────────────────────
app.use(cors({
  origin: process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',').map(s => s.trim())
    : '*',
  methods: ['GET', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'X-Api-Secret', 'X-Admin-Token']
}));

app.use(express.json());

// İstek logları (production'da kapatılabilir)
if (process.env.NODE_ENV !== 'production') {
  app.use((req, res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
    next();
  });
}

// ─── Routes ──────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    message: 'Kuran API çalışıyor',
    version: '1.0.0',
    timestamp: new Date().toISOString()
  });
});

app.use('/api/verses', versesRouter);

// 404
app.use((req, res) => {
  res.status(404).json({ error: 'Endpoint bulunamadı.' });
});

// Global hata yakalayıcı
app.use((err, req, res, next) => {
  console.error('[HATA]', err);
  res.status(500).json({ error: 'Sunucu hatası.' });
});

// ─── Başlat ───────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`\n✓ Kuran API ${PORT} portunda çalışıyor`);
  console.log(`  GET  /api/health`);
  console.log(`  GET  /api/verses`);
  console.log(`  GET  /api/verses/:surah`);
  console.log(`  GET  /api/verses/:surah/:verse`);
  console.log(`  PATCH /api/verses/:surah/:verse  (auth gerekli)\n`);
});
