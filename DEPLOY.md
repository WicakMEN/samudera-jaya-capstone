# Panduan Deploy Gratis — Samudera Jaya (Neon + Render + Vercel)

Semua komponen dapat dideploy **100% gratis (Rp0/bulan)** tanpa kartu kredit:
- **PostgreSQL:** Neon (`neon.tech`) — data persisten, otomatis tidur saat idle dan bangun ~0,5–1 detik saat ada query.
- **Backend API & AI Service:** Render (`render.com`) via `render.yaml`.
- **Frontend:** Vercel (`vercel.com`) via `frontend/vercel.json`.

---

## Langkah 1 — Buat Database PostgreSQL di Neon
1. Buka [neon.tech](https://neon.tech) dan buat **New Project** (pilih region terdekat, misalnya Singapore).
2. Salin connection string **`DATABASE_URL`** (format `postgresql://user:pass@ep-xxx.aws.neon.tech/neondb?sslmode=require`).
3. Tabel & data awal (menu, bahan baku, resep, promo, akun owner) akan dibuat otomatis oleh backend saat pertama kali menyala.

---

## Langkah 2 — Deploy AI Service & Backend di Render
1. Buka [dashboard.render.com](https://dashboard.render.com) -> **New +** -> **Blueprint**.
2. Hubungkan repository GitHub `WicakMEN/samudera-jaya-capstone` (branch `main`).
3. Render otomatis membaca `render.yaml` dan menyiapkan 2 service: `samudera-jaya-ai` dan `samudera-jaya-backend`.
4. Isi environment variable yang diminta:
   - Pada **`samudera-jaya-ai`**:
     - `GEMINI_API_KEY`: API key Gemini Anda *(wajib untuk LLM chat/OCR/audio; atau kosongkan untuk mode NLP lokal)*.
     - `GROQ_API_KEY` / `INDOBART_SUNDA_URL`: *(opsional)*.
   - Pada **`samudera-jaya-backend`**:
     - `DATABASE_URL`: paste connection string dari **Neon** (Langkah 1).
     - `CORS_ORIGIN`: isi `*` dulu sementara (nanti diganti ke URL Vercel di Langkah 4).
     - `PUBLIC_APP_URL`: isi URL sementara atau URL Vercel Anda nanti.
     - `ADMIN_PASSWORD`: isi password login dashboard owner (misal `samudera2026` atau password pilihan Anda).
     - `GOOGLE_CLIENT_ID`, `SMTP_USER`, `SMTP_PASS`: *(opsional, bisa juga diisi nanti dari Dashboard -> Email & Integrasi)*.
5. Tunggu hingga kedua service berstatus **Live**, lalu salin URL **`samudera-jaya-backend`** (contoh: `https://samudera-jaya-backend.onrender.com`).

---

## Langkah 3 — Deploy Frontend di Vercel
1. Buka [vercel.com](https://vercel.com) -> **Add New Project** -> pilih repo `WicakMEN/samudera-jaya-capstone`.
2. Atur **Root Directory** menjadi **`frontend`**.
3. Pastikan Build & Output setting:
   - Framework Preset: `Vite`
   - Build Command: `npm run build`
   - Output Directory: `dist`
4. Tambahkan Environment Variable:
   - `VITE_API_URL` = `https://<url-backend-render>/api/v1` *(contoh: `https://samudera-jaya-backend.onrender.com/api/v1`)*.
5. Klik **Deploy** dan salin URL frontend Anda (contoh: `https://samudera-jaya.vercel.app`).

---

## Langkah 4 — Kunci CORS & Verifikasi
1. Kembali ke Render -> service **`samudera-jaya-backend`** -> **Environment**:
   - Ubah `CORS_ORIGIN` menjadi URL Vercel Anda tanpa garis miring di akhir (contoh: `https://samudera-jaya.vercel.app`).
   - Ubah `PUBLIC_APP_URL` menjadi URL Vercel yang sama.
2. Render akan otomatis redeploy sebentar. Setelah **Live**, buka URL Vercel Anda — katalog pembeli, GPS/ongkir, login opsional, dan `/dashboard` siap digunakan!

> **Catatan Free Tier:**
> - **Render Free** akan *sleep* setelah ~15 menit tanpa aktivitas, sehingga request pertama setelah *sleep* membutuhkan ~30–50 detik *cold start*.
> - File upload baru di `backend/uploads/` pada Render Free bersifat sementara jika container redeploy (gambar bawaan katalog aman karena ikut di repo/frontend).
