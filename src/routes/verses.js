// src/routes/verses.js
// Ayet okuma ve düzenleme endpoint'leri

const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireWriteAuth } = require('../middleware/auth');

// ─────────────────────────────────────────────
// OKUMA endpoint'leri (herkese açık)
// ─────────────────────────────────────────────

/**
 * GET /api/verses
 * Tüm sure listesi
 */
router.get('/', (req, res) => {
  const surahs = db.prepare(`
    SELECT
      surah_number,
      surah_name_arabic,
      surah_name_latin,
      COUNT(*) as verse_count
    FROM verses
    GROUP BY surah_number
    ORDER BY surah_number
  `).all();

  res.json({ count: surahs.length, surahs });
});

/**
 * GET /api/verses/:surah
 * Bir surenin tüm ayetleri
 */
router.get('/:surah', (req, res) => {
  const surahNum = parseInt(req.params.surah);

  if (isNaN(surahNum) || surahNum < 1 || surahNum > 114) {
    return res.status(400).json({ error: 'Geçersiz sure numarası. 1-114 arasında olmalı.' });
  }

  const verses = db.prepare(`
    SELECT
      surah_number,
      verse_number,
      surah_name_arabic,
      surah_name_latin,
      arabic_text,
      word_analysis,
      COALESCE(custom_translation, translation) as translation,
      CASE WHEN custom_translation IS NOT NULL THEN 1 ELSE 0 END as is_edited,
      updated_at
    FROM verses
    WHERE surah_number = ?
    ORDER BY verse_number
  `).all(surahNum);

  if (verses.length === 0) {
    return res.status(404).json({ error: 'Sure bulunamadı veya henüz yüklenmemiş.' });
  }

  // word_analysis JSON string'ini parse et
  const parsed = verses.map(v => ({
    ...v,
    word_analysis: v.word_analysis ? JSON.parse(v.word_analysis) : null
  }));

  res.json({
    surah: surahNum,
    name_arabic: parsed[0]?.surah_name_arabic,
    name_latin: parsed[0]?.surah_name_latin,
    verse_count: parsed.length,
    verses: parsed
  });
});

/**
 * GET /api/verses/:surah/:verse
 * Tek ayet
 */
router.get('/:surah/:verse', (req, res) => {
  const surahNum = parseInt(req.params.surah);
  const verseNum = parseInt(req.params.verse);

  if (isNaN(surahNum) || isNaN(verseNum)) {
    return res.status(400).json({ error: 'Geçersiz parametre.' });
  }

  const verse = db.prepare(`
    SELECT
      surah_number,
      verse_number,
      surah_name_arabic,
      surah_name_latin,
      arabic_text,
      word_analysis,
      COALESCE(custom_translation, translation) as translation,
      CASE WHEN custom_translation IS NOT NULL THEN 1 ELSE 0 END as is_edited,
      updated_at
    FROM verses
    WHERE surah_number = ? AND verse_number = ?
  `).get(surahNum, verseNum);

  if (!verse) {
    return res.status(404).json({ error: 'Ayet bulunamadı.' });
  }

  res.json({
    ...verse,
    word_analysis: verse.word_analysis ? JSON.parse(verse.word_analysis) : null
  });
});

/**
 * GET /api/verses/:surah/:verse/raw
 * Ham veri — custom_translation ve translation ayrı ayrı
 * (sadece admin paneli için kullanışlı)
 */
router.get('/:surah/:verse/raw', requireWriteAuth, (req, res) => {
  const surahNum = parseInt(req.params.surah);
  const verseNum = parseInt(req.params.verse);

  const verse = db.prepare(`
    SELECT * FROM verses
    WHERE surah_number = ? AND verse_number = ?
  `).get(surahNum, verseNum);

  if (!verse) {
    return res.status(404).json({ error: 'Ayet bulunamadı.' });
  }

  res.json({
    ...verse,
    word_analysis: verse.word_analysis ? JSON.parse(verse.word_analysis) : null
  });
});

// ─────────────────────────────────────────────
// YAZMA endpoint'leri (çift auth zorunlu)
// ─────────────────────────────────────────────

/**
 * PATCH /api/verses/:surah/:verse
 * Ayetin çevirisini veya kelime analizini güncelle
 *
 * Body:
 * {
 *   "translation": "...",          // isteğe bağlı
 *   "word_analysis": [...],        // isteğe bağlı
 * }
 *
 * NOT: arabic_text değiştirilemez. Metin sabittir.
 */
router.patch('/:surah/:verse', (req, res) => {
  const surahNum = parseInt(req.params.surah);
  const verseNum = parseInt(req.params.verse);

  if (isNaN(surahNum) || isNaN(verseNum)) {
    return res.status(400).json({ error: 'Geçersiz parametre.' });
  }

  const { translation, word_analysis } = req.body;

  if (!translation && !word_analysis) {
    return res.status(400).json({
      error: 'En az bir alan gerekli: translation veya word_analysis'
    });
  }

  // Ayet var mı?
  const existing = db.prepare(
    'SELECT * FROM verses WHERE surah_number = ? AND verse_number = ?'
  ).get(surahNum, verseNum);

  if (!existing) {
    return res.status(404).json({ error: 'Ayet bulunamadı.' });
  }

  // Değişiklikleri transaction içinde kaydet
  const updateTx = db.transaction(() => {
    if (translation !== undefined) {
      db.prepare(`
        INSERT INTO edit_log (surah_number, verse_number, field, old_value, new_value)
        VALUES (?, ?, 'custom_translation', ?, ?)
      `).run(surahNum, verseNum, existing.custom_translation, translation);

      db.prepare(`
        UPDATE verses
        SET custom_translation = ?, updated_at = datetime('now')
        WHERE surah_number = ? AND verse_number = ?
      `).run(translation, surahNum, verseNum);
    }

    if (word_analysis !== undefined) {
      const wordAnalysisStr = JSON.stringify(word_analysis);

      db.prepare(`
        INSERT INTO edit_log (surah_number, verse_number, field, old_value, new_value)
        VALUES (?, ?, 'word_analysis', ?, ?)
      `).run(surahNum, verseNum, existing.word_analysis, wordAnalysisStr);

      db.prepare(`
        UPDATE verses
        SET word_analysis = ?, updated_at = datetime('now')
        WHERE surah_number = ? AND verse_number = ?
      `).run(wordAnalysisStr, surahNum, verseNum);
    }
  });

  updateTx();

  const updated = db.prepare(
    'SELECT * FROM verses WHERE surah_number = ? AND verse_number = ?'
  ).get(surahNum, verseNum);

  res.json({
    message: 'Ayet güncellendi.',
    verse: {
      ...updated,
      word_analysis: updated.word_analysis ? JSON.parse(updated.word_analysis) : null
    }
  });
});

/**
 * DELETE /api/verses/:surah/:verse/custom
 * Özel çeviriyi sil — orijinal çeviriye dön
 */
router.delete('/:surah/:verse/custom', requireWriteAuth, (req, res) => {
  const surahNum = parseInt(req.params.surah);
  const verseNum = parseInt(req.params.verse);

  db.prepare(`
    UPDATE verses
    SET custom_translation = NULL, updated_at = datetime('now')
    WHERE surah_number = ? AND verse_number = ?
  `).run(surahNum, verseNum);

  res.json({ message: 'Özel çeviri silindi. Orijinal çeviri geçerli.' });
});

/**
 * GET /api/verses/:surah/:verse/history
 * Düzenleme geçmişi
 */
router.get('/:surah/:verse/history', requireWriteAuth, (req, res) => {
  const surahNum = parseInt(req.params.surah);
  const verseNum = parseInt(req.params.verse);

  const logs = db.prepare(`
    SELECT * FROM edit_log
    WHERE surah_number = ? AND verse_number = ?
    ORDER BY edited_at DESC
  `).all(surahNum, verseNum);

  res.json({ logs });
});

module.exports = router;
