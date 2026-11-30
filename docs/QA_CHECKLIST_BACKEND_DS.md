# QA Checklist & Log Verifikasi Backend, Data Science, & Analitik — Tim A26-CS098

Dokumen acuan pengujian modul Backend & Data Science pada branch `feat/backend-api` (kolaborasi **Mochamad Fahrul Rizqi**, **I Gede Putu Oka Pramana Putra**, dan **Titi Alfiana Pramesti**).

---

## 1. Skenario Pengujian Kualitas (Project Plan Bagian F & SRS)

| ID Uji | Modul / Fitur | Skenario Pengujian & Boundary Case | Hasil yang Diharapkan | Status |
| :--- | :--- | :--- | :--- | :--- |
| **QA-BE-01** | Katalog Menu & Ketersediaan Stok | `GET /api/v1/menus` mengambil 12 menu (10 menu real UMKM + 2 minuman) dengan perhitungan `max_servings_available` berdasarkan seluruh resep. | HTTP `200`, harga asli Rp 1.000–Rp 18.000, stok porsi akurat. | **Lulus (`npm test`)** |
| **QA-BE-02** | Pemesanan Online + Click-to-Chat | `POST /api/v1/orders` dengan item valid vs item kosong / kuantitas `<= 0`. | Valid: HTTP `201` + `whatsapp_url` `wa.me` + antrean `Menunggu Konfirmasi`. Invalid: HTTP `400`. | **Lulus (`npm test`)** |
| **QA-BE-03** | Konfirmasi `Selesai` & Potong Stok Atomik | `PATCH /api/v1/orders/:id/status` menjadi `Selesai`, lalu diuji kirim ulang (`double completion`) dan ID non-numerik (`abc`). | Potong stok sesuai resep & tercatat di `stock_logs`; ulang `400 ALREADY_COMPLETED`; ID invalid `400`. | **Lulus (`npm test`)** |
| **QA-BE-04** | Transaksi Kasir Offline | `POST /api/v1/transactions/offline` valid vs kuantitas `0` / negatif. | Valid: HTTP `201`, stok terpotong atomik, memicu alert jika `<= ROP`. Invalid: HTTP `400`. | **Lulus (`npm test`)** |
| **QA-BE-05** | Restock & Stock Adjustment | `POST /api/v1/ingredients/restock` (berdasarkan `ingredient_id` maupun `name`), restock `<= 0`, dan `PATCH /api/v1/ingredients/:id/adjust` dengan stok negatif / alasan kosong. | Restock valid menambah stok & log `stock_logs`; input negatif/alasan kosong ditolak `400`. | **Lulus (`npm test`)** |
| **QA-DS-01** | Analitik Tren & ROP Berbasis Data | `GET /api/v1/analytics/summary?days=7` dan parameter invalid (`days=-3`). | Mengembalikan `daily_sales_trend`, `top_menus`, `restock_recommendations` dengan `calculated_rop` & `days_of_supply`. `days=-3` ditolak `400`. | **Lulus (`npm test`)** |
| **QA-DS-02** | *Empty State* Dasbor Analitik | `GET /api/v1/analytics/summary?days=7` saat tabel/riwayat transaksi `Selesai` kosong. | HTTP `200`, `is_empty: true`, array kosong, tidak *crash* (`500`). | **Lulus (`npm test`)** |
| **QA-DS-03** | Baseline Historis UMKM Terpisah | `GET /api/v1/analytics/historical-baseline` | Mengembalikan statistik bersih 20 catatan terbaca OCR (17 catatan satu-hari dengan total jelas) tanpa mencampur data dummy. | **Lulus (`npm test`)** |
| **QA-BE-06** | Ekspor Laporan CSV & PDF | `GET /api/v1/reports/sales/export?format=csv`, `?format=pdf`, filter `start_date`/`end_date`, & format invalid (`xlsx`). | CSV berformat RFC-4180; PDF valid (`%PDF-1.4`); format/tanggal invalid `400`. | **Lulus (`npm test`)** |
| **QA-AI-DS** | Audit Dataset Intent AI | Jalankan `python3 backend/analytics/audit_ai_dataset.py` pada `ai-service/data/restock_intent_dataset.csv`. | 140 sampel seimbang (70:70), duplikat `0`, *train/test overlap* `0` (*no leakage*). | **Lulus (Terverifikasi)** |
| **QA-WR-01** | Pipeline Data Wrangling & EDA | Jalankan `python3 backend/analytics/eda_data_wrangling.py`. | Menghasilkan 4 CSV bersih, statistik deskriptif, laporan Markdown, & grafik PNG. | **Lulus (Terverifikasi)** |

---

## 2. Draf Ringkas Laporan Kemajuan Checkpoint 2 (4–6 Desember 2026) — Porsi Oka

Gunakan poin-poin berikut untuk pengisian **Logbook Individu** & **Formulir Laporan Kemajuan Checkpoint 2**:

- **Pekerjaan yang telah diselesaikan:**
  1. Konsolidasi branch kerja Data Science ke `feat/backend-api` dan pembaruan dokumen tim (`README.md`, `PROJECT_CONTEXT.md`, `API_CONTRACT.md`, `SRS_DAN_DESAIN_SISTEM_A26-CS098.pdf`).
  2. Penyusunan kamus data lengkap (`docs/DATA_DICTIONARY.md`) termasuk pemisahan tegas antara data primer UMKM dan data sintetis, serta standarisasi satuan bahan baku (`gram`, `butir`, `pcs`, `lembar`, `ml`, `botol`).
  3. Eksekusi *data wrangling* & EDA (`backend/analytics/eda_data_wrangling.py` & `01_data_wrangling_and_rop_analysis.ipynb`) pada 10 menu real, 5 chat WA anonim, dan 34 entri catatan penjualan manual (20 terbaca OCR, 14 ditandai *missing* tanpa pemalsuan data).
  4. Audit kualitas dataset model AI Restock (`backend/analytics/audit_ai_dataset.py`): verifikasi keseimbangan kelas 50:50 (70:70), duplikasi 0, dan *stratified train/test split* 75/25 bebas *data leakage*.
  5. Implementasi integrasi data bersih (`seedData.js`), rumus *Data-Driven* Reorder Point (`ropAnalytics.js`), perbaikan transaksi SQL atomik + `stock_logs` (`store.js`), serta ekspor laporan penjualan CSV & PDF (`api.js`).
- **Status Verifikasi Terakhir:**
  - `python3 backend/analytics/eda_data_wrangling.py` — **Lulus**.
  - `python3 backend/analytics/audit_ai_dataset.py` — **Lulus**.
  - `cd backend && npm test` (`tests/backend_ds.test.js`) — **Lulus (9/9 test pass: 5 unit tests & 4 integration tests)**.
- **Tindak lanjut berikutnya:**
  - Sinkronisasi PR merge dengan `feat/frontend-dashboard` dan pengujian end-to-end dengan PostgreSQL (Supabase/Neon) sebelum Checkpoint 2 (4–6 Desember 2026).
