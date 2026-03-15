// src/db.js
// Veritabanı bağlantısı ve tablo kurulumu

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

// data/ klasörü yoksa oluştur
const dataDir = path.join(__dirname, '..', 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const DB_PATH = path.join(dataDir, 'quran.db');
const db = new Database(DB_PATH);

// Performans ayarları
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Tablo oluştur
db.exec(`
  CREATE TABLE IF NOT EXISTS verses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    surah_number INTEGER NOT NULL,
    verse_number INTEGER NOT NULL,
    surah_name_arabic TEXT,
    surah_name_latin TEXT,
    arabic_text TEXT NOT NULL,
    -- Kelime kelime tablo: JSON array formatında
    -- Her eleman: { arabic, transcript, root, meaning }
    word_analysis TEXT,
    -- Akıcı Türkçe meal (motamot, kök tabanlı)
    translation TEXT,
    -- Admin tarafından düzenlenmiş özel çeviri
    -- NULL ise translation kullanılır, doluysa custom_translation kullanılır
    custom_translation TEXT,
    -- Son güncelleme
    updated_at TEXT DEFAULT (datetime('now')),
    -- Benzersiz kısıt
    UNIQUE(surah_number, verse_number)
  );

  CREATE TABLE IF NOT EXISTS edit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    surah_number INTEGER NOT NULL,
    verse_number INTEGER NOT NULL,
    field TEXT NOT NULL,
    old_value TEXT,
    new_value TEXT,
    edited_at TEXT DEFAULT (datetime('now'))
  );
`);

module.exports = db;
