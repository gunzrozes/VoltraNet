# GUNZ Billing Enterprise

Platform **Billing ISP & Manajemen MikroTik** modern berbasis web (PWA) yang responsif untuk mobile, tablet, dan desktop serta dapat diinstal langsung ke perangkat layaknya aplikasi native.

## Fitur Utama
- **Dashboard Operasional Live:** Pantau CPU, RAM, uptime, trafik Rx/Tx, latency router asli, status pelanggan online/offline, dan kelola **Simple Queue** (tambah, pause/aktifkan, hapus) dari desktop maupun kartu mobile.
- **Integrasi MikroTik Lengkap:**
  - **RouterOS v7 REST API (HTTP/HTTPS)** termasuk opsi sertifikat SSL self-signed & deteksi interface otomatis.
  - **RouterOS Binary API (8728/8729)**.
  - **Push NAT Agent (RouterOS v6 & v7)** — bekerja penuh di balik IP publik dinamis & **CGNAT** tanpa IP publik atau port forwarding. Membaca RAM asli, trafik Rx/Tx live WAN, user aktif PPPoE/Hotspot, Simple Queue, serta mengeksekusi perintah isolir/queue otomatis.
- **Manajemen Pelanggan & Billing QRIS Dinamis:** Konversi payload **QRIS statis (EMVCo)** ke nominal dinamis otomatis lengkap dengan validasi CRC16, serta unduh invoice PDF resmi.
- **Broadcast & Antrean WhatsApp:** Template pesan kustom dengan variabel otomatis untuk pengingat, tagihan, isolir, dan bukti lunas.
- **Peta GIS ODP & Analisis Jangkauan:** Pemetaan node ODP, sebaran klien, dan saran titik ODP baru berdasarkan densitas klien yang belum tercover.
- **Tiket Gangguan, Laporan Keuangan & Studio Brosur:** Pencatatan tiket dengan badge real-time, kalkulasi arus kas & pengeluaran, serta editor brosur promosi ISP siap cetak.
- **Sinkronisasi Cloud & Google Sheets:** Firebase Auth/Firestore + sinkronisasi otomatis ke Google Sheets + backup JSON manual/cloud.
- **PWA Siap Install (Semua Perangkat):** Pop-up install otomatis, tombol Install App di header & menu, panduan instalasi iOS Safari, ikon maskable Android, dan indikator mode offline.

## Teknologi
- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS 4, Lucide Icons, Chart.js, Leaflet, jsPDF, QRious, Motion
- **Backend:** Express + TypeScript (`tsx server.ts`)
- **PWA:** `vite-plugin-pwa` (Workbox service worker, auto-update, Web App Manifest)
- **Integrasi:** Firebase Auth & Firestore, Google Sheets API v4, MikroTik RouterOS REST/Binary/Push API

## Menjalankan Secara Lokal

1. **Install dependency:**
   ```bash
   npm install
   ```
2. **Salin konfigurasi environment:**
   ```bash
   cp .env.example .env
   ```
   Isi variabel yang diperlukan pada `.env` (jangan pernah commit `.env` ke GitHub).
3. **Jalankan mode development:**
   ```bash
   npm run dev
   ```
   Aplikasi berjalan di `http://localhost:3000`.
4. **Build & jalankan produksi:**
   ```bash
   npm run build
   npm start
   ```

## Cara Publish ke GitHub

Jalankan perintah berikut di terminal komputer Anda setelah mengunduh/mengekspor proyek ini:

```bash
git init
git add .
git commit -m "feat: ready-to-use ISP billing PWA with MikroTik REST & Push NAT"
git branch -M main
git remote add origin https://github.com/USERNAME/NAMA-REPO.git
git push -u origin main
```

> **Catatan keamanan:** File `.env*` dan `.aistudio/` sudah otomatis dikecualikan di `.gitignore`. Pastikan Anda tidak menyimpan password router atau API key rahasia di dalam kode sebelum melakukan push.
