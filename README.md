# Kuran Motamot Çeviri — Ollama Yükleyici

## Kurulum (bir kez)
```bash
npm install
```

## Başlatma
```bash
# 1. Ayrı terminalde Ollama'nın çalıştığından emin ol:
ollama serve

# 2. Scripti başlat:
node upload.js

# Kaldığı yerden devam:
node upload.js --resume
```

## Beklenen çıktı
```
▶ Sure 1/114 — Al-Fatihah (7 ayet)
  1:3 | 10/6236 (0.2%) | ETA: ~4 saat | Hata: 0
```

## Notlar
- progress.json her ayetten sonra kaydedilir → bilgisayar kapansa sorun yok
- Hatalı ayetler errors.log'a yazılır
- Vercel API'de auth açıksa önce requireWriteAuth'u kaldır
