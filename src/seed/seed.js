// src/seed/seed.js
// Kuran verisini dışarıdan çekip veritabanına yazar
// Çalıştır: npm run seed
//
// Veri kaynağı: api.alquran.cloud (açık kaynak, ücretsiz)
// Arapça metin: Uthmani yazım
// Çeviri: Başlangıçta boş — sen ekleyeceksin (kök analizi yöntemiyle)
//
// Bu script idempotent'tir: tekrar çalıştırılırsa mevcut verinin
// üzerine yazmaz, sadece eksikleri ekler.

require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });
const fetch = require('node-fetch');
const db = require('../db');

const BASE_URL = 'https://api.alquran.cloud/v1';

// Sure adları (Latin transkript)
const SURAH_LATIN = [
  '', // 0 index yok
  'Al-Fatihah','Al-Baqarah','Ali \'Imran','An-Nisa','Al-Ma\'idah',
  'Al-An\'am','Al-A\'raf','Al-Anfal','At-Tawbah','Yunus',
  'Hud','Yusuf','Ar-Ra\'d','Ibrahim','Al-Hijr',
  'An-Nahl','Al-Isra','Al-Kahf','Maryam','Ta Ha',
  'Al-Anbiya','Al-Hajj','Al-Mu\'minun','An-Nur','Al-Furqan',
  'Ash-Shu\'ara','An-Naml','Al-Qasas','Al-\'Ankabut','Ar-Rum',
  'Luqman','As-Sajdah','Al-Ahzab','Saba','Fatir',
  'Ya Sin','As-Saffat','Sad','Az-Zumar','Ghafir',
  'Fussilat','Ash-Shura','Az-Zukhruf','Ad-Dukhan','Al-Jathiyah',
  'Al-Ahqaf','Muhammad','Al-Fath','Al-Hujurat','Qaf',
  'Adh-Dhariyat','At-Tur','An-Najm','Al-Qamar','Ar-Rahman',
  'Al-Waqi\'ah','Al-Hadid','Al-Mujadila','Al-Hashr','Al-Mumtahanah',
  'As-Saf','Al-Jumu\'ah','Al-Munafiqun','At-Taghabun','At-Talaq',
  'At-Tahrim','Al-Mulk','Al-Qalam','Al-Haqqah','Al-Ma\'arij',
  'Nuh','Al-Jinn','Al-Muzzammil','Al-Muddathir','Al-Qiyamah',
  'Al-Insan','Al-Mursalat','An-Naba','An-Nazi\'at','\'Abasa',
  'At-Takwir','Al-Infitar','Al-Mutaffifin','Al-Inshiqaq','Al-Buruj',
  'At-Tariq','Al-A\'la','Al-Ghashiyah','Al-Fajr','Al-Balad',
  'Ash-Shams','Al-Layl','Ad-Duha','Ash-Sharh','At-Tin',
  'Al-\'Alaq','Al-Qadr','Al-Bayyinah','Az-Zalzalah','Al-\'Adiyat',
  'Al-Qari\'ah','At-Takathur','Al-\'Asr','Al-Humazah','Al-Fil',
  'Quraysh','Al-Ma\'un','Al-Kawthar','Al-Kafirun','An-Nasr',
  'Al-Masad','Al-Ikhlas','Al-Falaq','An-Nas'
];

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function fetchSurah(surahNum) {
  const url = `${BASE_URL}/surah/${surahNum}/quran-uthmani`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} — Sure ${surahNum}`);
  const data = await res.json();
  return data.data;
}

async function seed() {
  console.log('═══════════════════════════════════════');
  console.log('  Kuran API — Veri Yükleme Başlıyor');
  console.log('═══════════════════════════════════════\n');

  // Mevcut ayet sayısını kontrol et
  const existing = db.prepare('SELECT COUNT(*) as count FROM verses').get();
  console.log(`Veritabanında mevcut ayet: ${existing.count}\n`);

  const insertVerse = db.prepare(`
    INSERT OR IGNORE INTO verses
      (surah_number, verse_number, surah_name_arabic, surah_name_latin, arabic_text, word_analysis, translation)
    VALUES
      (?, ?, ?, ?, ?, ?, ?)
  `);

  let totalInserted = 0;
  let totalSkipped = 0;

  // 114 sure
  for (let s = 1; s <= 114; s++) {
    try {
      const surah = await fetchSurah(s);
      const surahNameArabic = surah.name;
      const surahNameLatin = SURAH_LATIN[s];

      const insertMany = db.transaction((ayahs) => {
        for (const ayah of ayahs) {
          // Besmele'yi ayrı sure 1'de tut, tekrar ekleme
          const verseNum = ayah.numberInSurah;
          const arabicText = ayah.text;

          // Kelime analizi şablonu (boş — kök analizi ile doldurulacak)
          // Her kelime için: { arabic, transcript, root, meaning }
          const words = arabicText.trim().split(/\s+/);
          const wordAnalysis = words.map(w => ({
            arabic: w,
            transcript: '',
            root: '',
            meaning: ''
          }));

          const result = insertVerse.run(
            s,
            verseNum,
            surahNameArabic,
            surahNameLatin,
            arabicText,
            JSON.stringify(wordAnalysis),
            '' // çeviri başlangıçta boş
          );

          if (result.changes > 0) totalInserted++;
          else totalSkipped++;
        }
      });

      insertMany(surah.ayahs);

      process.stdout.write(`\r Sure ${s}/114 (${surahNameLatin}) — eklendi: ${totalInserted}, atlandı: ${totalSkipped}`);

      // API rate limit için kısa bekleme
      await sleep(200);

    } catch (err) {
      console.error(`\n[HATA] Sure ${s}: ${err.message}`);
      // 3 saniye bekle, devam et
      await sleep(3000);
    }
  }

  console.log('\n\n═══════════════════════════════════════');
  console.log(`  Tamamlandı!`);
  console.log(`  Eklenen ayet : ${totalInserted}`);
  console.log(`  Atlanan ayet : ${totalSkipped} (zaten vardı)`);
  console.log(`  Toplam       : ${totalInserted + totalSkipped}`);
  console.log('═══════════════════════════════════════\n');
  console.log('Sıradaki adım:');
  console.log('  Çevirileri eklemek için PATCH /api/verses/:surah/:verse kullan');
  console.log('  veya data/quran.db dosyasını doğrudan düzenle.\n');

  process.exit(0);
}

seed().catch(err => {
  console.error('\n[KRİTİK HATA]', err);
  process.exit(1);
});
