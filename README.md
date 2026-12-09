# Gift Poll Live (Android)

Poll undi guna **gift TikTok LIVE**, terus dari telefon — tanpa PC. Dibuat untuk live **mod gaming / kongsi skrin**: poll terapung di atas skrin, jadi penonton nampak bar undi bergerak, graf, leaderboard dan keputusan akhir.

## Muat turun
Buka tab **Releases** → muat turun `GiftPollLive.apk` yang terbaru → pasang.

## Cara guna
1. Buka app → tab **Tetapan**: tulis soalan, pilihan (emoji / gambar / logo, warna), gift untuk setiap pilihan dan nombor chat.
2. Tetapkan had masa: **Auto** (countdown) atau **Manual**.
3. Mula LIVE di TikTok (mod **Mobile Gaming / skrin**).
4. Dalam app: taip username TikTok anda → **Sambung Live**.
5. Tekan **Overlay** (kali pertama: benarkan *Paparan atas app lain*).
6. Tekan **Mula**. Poll terapung di skrin — tekan **⤢ Saiz** untuk Kecil → Separuh → Penuh. Seret bar atas untuk alih.
7. Kawalan **Mula / Tamat / Saiz** juga ada dalam notifikasi.

## Nota teknikal
- Sambungan TikTok: `web/tt.js` (aliran sama seperti `tiktok-live-connector` v2.5 — sign server Euler Stream + WebSocket webcast), rangkaian dibuat oleh OkHttp melalui `NetBridge`.
- Bina semula bundle selepas ubah `web/tt.js`:
  ```
  cd web && npm install && npx esbuild entry.js --bundle --minify --format=iife --outfile=../app/src/main/assets/www/tt.bundle.js
  node test.mjs   # ujian protokol (mock)
  ```
- APK dibina automatik oleh GitHub Actions bagi setiap push.
