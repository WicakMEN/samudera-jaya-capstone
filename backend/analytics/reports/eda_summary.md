# Laporan Data Wrangling & EDA — UMKM Samudera Jaya (Tim A26-CS098)

Disusun oleh **I Gede Putu Oka Pramana Putra (`DS232B6Y0749`)** pada branch `feat/backend-api`.

## 1. Pertanyaan Bisnis yang Dijawab
1. Bagaimana rentang harga menu asli UMKM Samudera Jaya dan komposisi bahan baku utamanya?
2. Berapa kisaran omzet harian aktual dari catatan manual toko, serta pos belanja bahan apa saja yang rutin dibeli pemilik di pasar?
3. Bagaimana kualitas data mentah (duplikasi, inkonsistensi format, dan *missing values*) sebelum masuk ke basis data PostgreSQL dan perhitungan **Reorder Point (ROP)**?

## 2. Ringkasan *Data Wrangling* (Gathering, Assessing, Cleaning)
- **Menu Real UMKM (`umkm_menu_real_cleaned.csv`):** 10 menu makanan & tambahan terbaca 100% dari foto daftar menu (`IMG_20261126_175511.jpg`), harga berkisar **Rp 1,000 – Rp 18,000** (median **Rp 15,000**).
- **Chat Pembelian WA (`umkm_chat_wa_cleaned.csv`):** 5 transaksi WA riil disamarkan tanpa nomor HP atau nama asli pelanggan.
- **Catatan Penjualan Manual (`umkm_ocr_manual_recap_cleaned.csv`):** Dari total **34** berkas gambar catatan manual, **20 berkas** terbaca OCR dan **14 berkas (41.2%)** kosong (foto tulisan tangan tidak terekstrak OCR). Seluruh berkas kosong **tidak dipalsukan/dikarang** dan ditandai `is_missing_ocr = True`.
- **Standarisasi Satuan & Skema:** Menyelaraskan 10 menu real + 2 minuman serta 13 bahan baku kanonis (`gram`, `butir`, `pcs`, `lembar`, `ml`, `botol`) ke `backend/src/data/seedData.js`.

## 3. Temuan Analisis Eksplorasi (EDA)
- **Omzet Harian Terbaca (n = 17 catatan satu-hari dengan total jelas):**
  - Minimum: **Rp 174,000**
  - Median: **Rp 402,000**
  - Rata-rata: **Rp 418,647**
  - Maksimum: **Rp 802,000**
- **Menu Paling Sering Muncul di Catatan:** Mie Yamin (16 catatan), Mie Ayam (12 catatan), Bakso Kuah (12 catatan), Pangsit (11 catatan).
- **Pengeluaran Belanja Pasar Terdeteksi (`umkm_ocr_expenses_cleaned.csv`):** 19 entri belanja (seperti *Ayam*, *Sayuran*, *Minyak Goreng*, *Krupuk*, *Beras*) dengan total tercatat **Rp 629,000**, menegaskan kebutuhan fitur Asisten Cerdas AI Restock & kalkulasi ROP harian.

![Visualisasi EDA UMKM Samudera Jaya](./eda_umkm_samudera_jaya.png)
