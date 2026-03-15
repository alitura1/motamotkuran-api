/**
 * upload.js — Ollama (qwen2.5) ile Kuran Motamot Çeviri Yükleyici
 * ─────────────────────────────────────────────────────────────
 * Kullanım:
 *   node upload.js           → baştan başla
 *   node upload.js --resume  → kaldığı yerden devam et
 * ─────────────────────────────────────────────────────────────
 */

import fetch from 'node-fetch';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const [key, ...rest] = line.split('=');
    if (key?.trim() && rest.length) process.env[key.trim()] = rest.join('=').trim();
  }
}
loadEnv();

const CONFIG = {
  OLLAMA_URL:    process.env.OLLAMA_URL   || 'http://localhost:11434',
  OLLAMA_MODEL:  process.env.OLLAMA_MODEL || 'qwen3.5',
  API_URL:       process.env.API_URL      || 'https://motamotkuran-api.vercel.app',
  API_SECRET:    process.env.API_SECRET   || '',
  ADMIN_TOKEN:   process.env.ADMIN_TOKEN  || '',
  ALQURAN_API:   'https://api.alquran.cloud/v1',
  PROGRESS_FILE: path.join(__dirname, 'progress.json'),
  ERROR_LOG:     path.join(__dirname, 'errors.log'),
  DELAY_VERSE:   400,
  DELAY_SURAH:   800,
};

function loadProgress() {
  if (fs.existsSync(CONFIG.PROGRESS_FILE))
    return JSON.parse(fs.readFileSync(CONFIG.PROGRESS_FILE, 'utf8'));
  return { completed: {}, totalDone: 0 };
}
function saveProgress(p) { fs.writeFileSync(CONFIG.PROGRESS_FILE, JSON.stringify(p, null, 2)); }
function logError(ref, msg) { fs.appendFileSync(CONFIG.ERROR_LOG, `[${new Date().toISOString()}] ${ref} → ${msg}\n`); }
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function fetchRetry(url, opts = {}, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, opts);
      if (res.ok) return res;
      if (res.status === 429) { await sleep(6000 * (i + 1)); continue; }
      const body = await res.text();
      throw new Error(`HTTP ${res.status}: ${body.slice(0, 150)}`);
    } catch (e) {
      if (i === tries - 1) throw e;
      await sleep(2000 * (i + 1));
    }
  }
}

async function fetchSurah(n) {
  const res = await fetchRetry(`${CONFIG.ALQURAN_API}/surah/${n}/quran-uthmani`);
  return (await res.json()).data;
}

const SYSTEM = `Sen bir Arapça-Türkçe Kuran çevirmenisın. Şu metodolojiye kesinlikle uy:

KURALLAR:
1. Başlangıç noktası yalnızca Arapça metin, kök ve ektir. Gelenek/hadis/tefsir kaynak değil.
2. Her kelimenin anlamını kök belirler. Referans: Kitabü'l-Ayn ve Lisanü'l-Arab.
3. Ekler anlam kurar: بِ (araçlık/ile), فِي (bulunma/içinde), إِلَى (yönelme/doğru), ال (belirlilik) — her ek açıklanır.
4. Ayette olmayan eklenmez. Ayette olan çıkarılmaz. Kelimesi kelimesine.
5. Motamot çeviri: akıcılık değil doğruluk önce gelir.

ÇIKTI: Sadece JSON, başka hiçbir şey yazma:
{
  "translation": "ayetin motamot Türkçe çevirisi",
  "word_analysis": [
    {
      "arabic": "kelime",
      "transcript": "latin transkript",
      "root": "ك-ت-ب",
      "meaning": "kökten çıkan anlam + ekin işlevi"
    }
  ]
}`;

async function translateVerse(arabic, surahNum, verseNum) {
  const res = await fetchRetry(
    `${CONFIG.OLLAMA_URL}/api/chat`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: CONFIG.OLLAMA_MODEL,
        stream: false,
        options: { temperature: 0.1, num_predict: 2048 },
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user',   content: `Sure ${surahNum}, Ayet ${verseNum}:\n${arabic}\n\nBu ayeti motamot Türkçeye çevir.` },
        ],
      }),
    }
  );

  const data = await res.json();
  let raw = data.message?.content?.trim() || '';

  // Qwen3'ün <think>...</think> bloğunu temizle
  raw = raw.replace(/<think>[\s\S]*?<\/think>/g, '').trim();

  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) throw new Error(`JSON bulunamadı. Ham: ${raw.slice(0, 120)}`);
  return JSON.parse(match[0]);
}

async function uploadVerse(s, v, payload) {
  const headers = { 'Content-Type': 'application/json' };
  if (CONFIG.API_SECRET)  headers['X-Api-Secret']  = CONFIG.API_SECRET;
  if (CONFIG.ADMIN_TOKEN) headers['X-Admin-Token'] = CONFIG.ADMIN_TOKEN;
  await fetchRetry(
    `${CONFIG.API_URL}/api/verses/${s}/${v}`,
    { method: 'PATCH', headers, body: JSON.stringify(payload) }
  );
}

async function main() {
  const resume = process.argv.includes('--resume');
  const progress = resume ? loadProgress() : { completed: {}, totalDone: 0 };

  // Ollama çalışıyor mu?
  try {
    await fetch(`${CONFIG.OLLAMA_URL}/api/tags`);
  } catch {
    console.error(`\n[HATA] Ollama çalışmıyor: ${CONFIG.OLLAMA_URL}`);
    console.error('  Yeni bir terminal aç ve şunu çalıştır: ollama serve\n');
    process.exit(1);
  }

  console.log('\n═══════════════════════════════════════════════════');
  console.log('  Kuran Motamot Çeviri — Ollama Yükleyici');
  console.log(`  Model  : ${CONFIG.OLLAMA_MODEL}`);
  console.log(`  Hedef  : ${CONFIG.API_URL}`);
  console.log(`  Mod    : ${resume ? 'DEVAM (--resume)' : 'BAŞTAN'}`);
  console.log(`  Yapılan: ${progress.totalDone}/6236`);
  console.log('═══════════════════════════════════════════════════\n');

  let sessionDone = 0, sessionErrors = 0;
  const startTime = Date.now();

  for (let s = 1; s <= 114; s++) {
    if (progress.completed[`s${s}`]) {
      console.log(`  ✓ Sure ${s} tamamlanmış, atlanıyor`);
      continue;
    }

    let surah;
    try {
      surah = await fetchSurah(s);
    } catch (e) {
      console.error(`\n[HATA] Sure ${s} çekilemedi: ${e.message}`);
      await sleep(5000); continue;
    }

    console.log(`\n▶ Sure ${s}/114 — ${surah.englishName} (${surah.ayahs.length} ayet)`);

    let surahAllDone = true;

    for (const ayah of surah.ayahs) {
      const v = ayah.numberInSurah;
      const key = `${s}:${v}`;
      if (progress.completed[key]) continue;

      try {
        const result = await translateVerse(ayah.text, s, v);
        await uploadVerse(s, v, result);

        progress.completed[key] = true;
        progress.totalDone++;
        sessionDone++;
        saveProgress(progress);

        const elapsed = (Date.now() - startTime) / 1000;
        const rate = sessionDone / elapsed;
        const rem = Math.round((6236 - progress.totalDone) / rate);
        const eta = rem > 3600 ? `~${Math.round(rem/3600)} saat`
                  : rem > 60   ? `~${Math.round(rem/60)} dk`
                  : `~${rem} sn`;
        const pct = ((progress.totalDone / 6236) * 100).toFixed(1);

        process.stdout.write(
          `\r  ${s}:${v.toString().padStart(3)} | ${progress.totalDone}/6236 (${pct}%) | ETA: ${eta} | Hata: ${sessionErrors}  `
        );

        await sleep(CONFIG.DELAY_VERSE);
      } catch (e) {
        surahAllDone = false;
        sessionErrors++;
        logError(`${s}:${v}`, e.message);
        console.error(`\n  [HATA] ${s}:${v} → ${e.message}`);
        await sleep(2000);
      }
    }

    if (surahAllDone) {
      progress.completed[`s${s}`] = true;
      saveProgress(progress);
      console.log(`\n  ✓ Sure ${s} tamamlandı`);
    }
    await sleep(CONFIG.DELAY_SURAH);
  }

  const totalMin = Math.round((Date.now() - startTime) / 60000);
  console.log('\n\n═══════════════════════════════════════════════════');
  console.log(`  Tamamlandı! (${totalMin} dakika)`);
  console.log(`  Yüklenen : ${sessionDone} | Toplam: ${progress.totalDone}/6236`);
  console.log(`  Hata     : ${sessionErrors}${sessionErrors > 0 ? ' → errors.log bakabilirsin' : ''}`);
  console.log('═══════════════════════════════════════════════════\n');
}

main().catch(e => { console.error('\n[KRİTİK]', e); process.exit(1); });
