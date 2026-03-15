// src/middleware/auth.js
// Çift katmanlı yetkilendirme
// KURAL: Yazma işlemleri için ikisi de gerekli:
//   1. X-Api-Secret  → sitenin kodunda saklı şifre (API_SECRET env)
//   2. X-Admin-Token → admin kullanıcısının token'ı (ADMIN_TOKEN env)

require('dotenv').config();

/**
 * Yazma yetkisi kontrolü
 * İkisi de doğru değilse 403 döner, birini açıklayarak değil —
 * güvenlik gereği hangisinin yanlış olduğu söylenmez.
 */
function requireWriteAuth(req, res, next) {
  const apiSecret = req.headers['x-api-secret'];
  const adminToken = req.headers['x-admin-token'];

  const validApiSecret = process.env.API_SECRET;
  const validAdminToken = process.env.ADMIN_TOKEN;

  if (!validApiSecret || !validAdminToken) {
    console.error('[AUTH] .env dosyasında API_SECRET veya ADMIN_TOKEN tanımlı değil!');
    return res.status(500).json({
      error: 'Sunucu kimlik doğrulama yapılandırması eksik.'
    });
  }

  // Sabit zamanlı karşılaştırma (timing attack önlemi)
  const apiSecretOk = safeCompare(apiSecret, validApiSecret);
  const adminTokenOk = safeCompare(adminToken, validAdminToken);

  if (!apiSecretOk || !adminTokenOk) {
    return res.status(403).json({
      error: 'Yetkisiz erişim. Bu işlem için hem site API şifresi hem admin token gereklidir.'
    });
  }

  next();
}

/**
 * Sabit zamanlı string karşılaştırma
 * Timing attack'a karşı: her zaman aynı sürede tamamlanır
 */
function safeCompare(a, b) {
  if (!a || !b) return false;
  if (a.length !== b.length) {
    // Uzunluk bilgisini sızdırmamak için yine de döngü çalıştır
    let diff = 0;
    for (let i = 0; i < b.length; i++) {
      diff |= (a.charCodeAt(i % a.length) ^ b.charCodeAt(i));
    }
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= (a.charCodeAt(i) ^ b.charCodeAt(i));
  }
  return diff === 0;
}

module.exports = { requireWriteAuth };
