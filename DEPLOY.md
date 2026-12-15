# Panduan Deploy 100% Gratis Tanpa Kartu Kredit — Samudera Jaya (Neon + Vercel)

Semua komponen dapat dideploy **100% gratis (Rp0/bulan) tanpa kartu kredit**:
- **PostgreSQL:** Neon (`neon.tech`) — project `falling-rain-48088442` sudah tertaut.
- **AI Service, Backend API, & Frontend:** 3 Project di **Vercel** (`vercel.com` Hobby Free, login GitHub saja, tanpa kartu kredit).

---

## Langkah 1 — Siapkan `DATABASE_URL` dari Neon
1. Buka Console Neon project Anda: https://console.neon.tech/app/projects/falling-rain-48088442/
2. Klik **Connect** -> salin connection string **`DATABASE_URL`** (`postgresql://...?sslmode=require`).

---

## Langkah 2 — Deploy `ai-service` di Vercel
1. Buka [vercel.com](https://vercel.com) -> **Add New -> Project** -> pilih repo `WicakMEN/samudera-jaya-capstone`.
2. Atur **Root Directory** = **`ai-service`**.
3. Tambahkan Environment Variables:
   - `AI_PROVIDER_PREFERENCE` = `auto`
   - `GEMINI_API_KEY` = *(API key Gemini Anda)*
   - *(Opsional)* `GROQ_API_KEY`, `INDOBART_SUNDA_URL`
4. Klik **Deploy** -> salin URL-nya (misal `https://samudera-jaya-ai.vercel.app`).

---

## Langkah 3 — Deploy `backend` di Vercel
1. Di Vercel -> **Add New -> Project** -> pilih repo `WicakMEN/samudera-jaya-capstone` lagi.
2. Atur **Root Directory** = **`backend`**.
3. Tambahkan Environment Variables:
   - `DATABASE_URL` = *(connection string Neon dari Langkah 1)*
   - `DB_SSL` = `true`
   - `DB_REQUIRED` = `true`
   - `AI_SERVICE_URL` = `https://<url-ai-service-vercel>` *(tanpa `/api/v1`)*
   - `CORS_ORIGIN` = `*` *(sementara, ganti ke URL frontend di Langkah 5)*
   - `ADMIN_USERNAME` = `admin`
   - `ADMIN_PASSWORD` = *(password owner pilihan Anda)*
   - `ADMIN_TOKEN_SECRET` = *(string acak panjang, mis. 32+ karakter)*
   - *(Opsional)* `GOOGLE_CLIENT_ID`, `SMTP_HOST` (`smtp.gmail.com`), `SMTP_PORT` (`587`), `SMTP_USER`, `SMTP_PASS`
4. Klik **Deploy** -> salin URL-nya (misal `https://samudera-jaya-api.vercel.app`).

---

## Langkah 4 — Deploy `frontend` di Vercel
1. Di Vercel -> **Add New -> Project** -> pilih repo `WicakMEN/samudera-jaya-capstone` lagi.
2. Atur **Root Directory** = **`frontend`** (Framework: `Vite`, Build: `npm run build`, Output: `dist`).
3. Tambahkan Environment Variable:
   - `VITE_API_URL` = `https://<url-backend-vercel>/api/v1`
4. Klik **Deploy** -> salin URL frontend Anda (misal `https://samudera-jaya.vercel.app`).

---

## Langkah 5 — Kunci CORS & Verifikasi
1. Buka Project **`backend`** di Vercel -> **Settings -> Environment Variables**:
   - Ubah `CORS_ORIGIN` menjadi URL frontend Vercel Anda tanpa garis miring di akhir (`https://samudera-jaya.vercel.app`).
   - Tambahkan `PUBLIC_APP_URL` = URL frontend Vercel yang sama.
2. Klik **Redeploy** pada project `backend`.
3. Buka URL frontend Vercel Anda — katalog, GPS/ongkir, auth opsional + Google, email HTML, dan `/dashboard` siap dipakai!
