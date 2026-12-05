# Data Dictionary & Pedoman Kualitas Data — UMKM Samudera Jaya (Tim A26-CS098)

Dokumen ini mendefinisikan struktur tabel basis data PostgreSQL, kamus variabel, standar konversi satuan bahan baku, ringkasan hasil *data wrangling* (gathering, assessing, cleaning), serta pemisahan tegas antara **data primer UMKM** dan **data sintetis/dummy** sesuai pedoman **Capstone Playbook Asah 2026**.

---

## 1. Sumber Data & Pemisahan Data Primer vs Sintetis

| Sumber / Artefak | Kategori Data | Status & Keterangan |
| :--- | :--- | :--- |
| Foto Daftar Menu (`IMG_20261126_175511.jpg`) | **Data Primer Real UMKM** | 100% terbaca: 10 item menu makanan & tambahan beserta harga jual asli (Rp 1.000 – Rp 18.000). |
| Chat Pembelian WA (`chat pembelian / 1–3`) | **Data Primer Real UMKM** | 5 transaksi pemesanan anonim via WhatsApp (disamarkan tanpa identitas/nomor pelanggan nyata). |
| Catatan Penjualan Manual (`Catatan_Manual_OCR`) | **Data Primer Real UMKM** | 34 entri catatan tulisan tangan: **20 entri terbaca oleh OCR** (17 catatan satu-hari dengan total jelas Rp 174.000 – Rp 802.000, 1 tanpa total, 2 rekap multi-hari), **14 entri kosong** (`41.2%`) tidak terbaca OCR otomatis sehingga ditandai `is_missing_ocr = True` (tidak dikarang/diisi paksa). |
| Dataset Dummy Drive (`Dummy_Katalog_Menu`, `Dummy_Inventaris_Bahan`, `Dummy_Transaksi`, `Dummy_Log_WA`) | **Data Dummy / Sintetis** | Digunakan untuk melengkapi komponen minuman (`Teh Botol Sosro`, `Air Mineral 600ml`) dan struktur tabel awal sebelum operasional web penuh. |
| Seed Transaksi 7 Hari (`SAMPLE_SEED_ORDERS` di `backend/src/data/seedData.js`) | **Data Sintetis Terkalibrasi** | 8 contoh pesanan anonim (1 antrean `Menunggu Konfirmasi`, 7 `Selesai` tersebar 7 hari terakhir) yang skalanya dikalibrasi terhadap rentang omzet harian catatan manual UMKM agar grafik tren & rumus ROP dapat diuji tanpa mengekspose data pribadi. |
| Dataset Intent AI (`ai-service/data/restock_intent_dataset.csv`) | **Data Sintetis Representatif** | 140 sampel seimbang (70 `restock_inventaris`, 70 `out_of_scope`) dengan stratified split 75%/25% (105 train / 35 test) dan 5-fold CV. |

> **Kepatuhan Privasi & Playbook:** Tidak ada nomor HP pelanggan, nama lengkap pelanggan nyata, maupun kredensial yang disimpan di repositori atau seed database. Seluruh data dummy/sintetis diberi label eksplisit agar tidak disajikan seolah-olah data operasional langsung.

---

## 2. Ringkasan *Data Wrangling* Catatan Penjualan Manual (OCR)

1. **Gathering:** Mengumpulkan 36 file dari folder Google Drive mitra (1 foto menu, 3 screenshot chat WA, 31 foto catatan buku manual, dan 4 tabel dummy referensi).
2. **Assessing:**
   - Format penulisan buku fisik tidak konsisten (campuran satuan `rb` dan `.000`, beberapa baris menggabungkan omzet kotor dengan catatan pengeluaran belanja pasar seperti `Ayam 66.000`, `Sayuran 25.000`, `ayam fillet 50rb`, `minyak goreng 25rb`, `byr krupuk 28.000`).
   - 14 dari 34 entri foto tulisan tangan tidak terbaca oleh OCR Drive (`41.2%` *missing OCR*).
   - Ketidaksinkronan awal antara `mockStore.js` (3 menu, 4 bahan) dengan `db/index.js` (13 bahan) dan foto menu real (10 menu).
3. **Cleaning & Standardisasi:**
   - Menormalisasi seluruh angka nominal ke integer Rupiah (`IDR`) dan memisahkan item penjualan menu dari pos pengeluaran belanja bahan baku (`backend/analytics/eda_data_wrangling.py`).
   - Menghitung statistik deskriptif dari **17 catatan satu-hari OCR terbaca** (rentang omzet harian tercatat: min **Rp 174.000**, median **Rp 402.000**, rata-rata **Rp 418.647**, maks **Rp 802.000**) sebagai dasar kalibrasi stok awal dan batas ROP realistis, tanpa memalsukan 14 entri yang kosong.
   - Menyatukan daftar menu real (10 item) + minuman (2 item) serta **13 bahan baku kanonis** ke dalam `backend/src/data/seedData.js` agar `mockStore.js`, PostgreSQL (`db/index.js`), dan `ai-service/app/nlp_extractor.py` 100% konsisten.

---

## 3. Kamus Data Basis Data PostgreSQL (`backend/src/db/schema.sql`)

### 3.1 Tabel `menus`
| Kolom | Tipe Data | Constraint | Deskripsi & Aturan Validasi |
| :--- | :--- | :--- | :--- |
| `id` | `SERIAL` | `PRIMARY KEY` | ID unik menu. |
| `name` | `TEXT` | `NOT NULL` | Nama menu sesuai daftar menu UMKM Samudera Jaya. |
| `category` | `TEXT` | `NULLABLE` | Kategori menu: `Makanan`, `Tambahan`, atau `Minuman`. |
| `price` | `NUMERIC(12,2)` | `NOT NULL DEFAULT 0` | Harga jual satuan dalam Rupiah (`> 0`). |
| `description` | `TEXT` | `NULLABLE` | Deskripsi singkat menu untuk Web Katalog publik. |
| `image_url` | `TEXT` | `NULLABLE` | URL gambar ilustrasi menu. |

### 3.2 Tabel `ingredients`
| Kolom | Tipe Data | Constraint | Deskripsi & Aturan Validasi |
| :--- | :--- | :--- | :--- |
| `id` | `SERIAL` | `PRIMARY KEY` | ID unik bahan baku (1–13 kanonis). |
| `name` | `TEXT` | `NOT NULL UNIQUE` | Nama kanonis bahan baku (harus cocok dengan `INGREDIENT_CATALOG` di `nlp_extractor.py`). |
| `current_stock` | `NUMERIC(12,2)` | `NOT NULL DEFAULT 0` | Sisa stok saat ini dalam satuan standar (`>= 0`). |
| `unit` | `TEXT` | `NOT NULL` | Satuan standar: `gram`, `butir`, `pcs`, `lembar`, `ml`, atau `botol`. |
| `rop` | `NUMERIC(12,2)` | `NOT NULL DEFAULT 0` | Batas *Reorder Point* baseline (`>= 0`). Alert aktif bila `current_stock <= rop`. |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Waktu pembaruan stok terakhir (UTC ISO-8601). |

### 3.3 Tabel `recipes`
| Kolom | Tipe Data | Constraint | Deskripsi & Aturan Validasi |
| :--- | :--- | :--- | :--- |
| `id` | `SERIAL` | `PRIMARY KEY` | ID unik baris resep. |
| `menu_id` | `INTEGER` | `FK -> menus(id) ON DELETE CASCADE` | Referensi menu yang dijual. |
| `ingredient_id` | `INTEGER` | `FK -> ingredients(id) ON DELETE CASCADE` | Referensi bahan baku yang digunakan. |
| `qty_per_serving` | `NUMERIC(12,2)` | `NOT NULL` | Takaran bahan per 1 porsi menu dalam satuan standar bahan (`> 0`). |

### 3.4 Tabel `orders` & `order_items`
| Tabel & Kolom | Tipe Data | Constraint | Deskripsi & Aturan Validasi |
| :--- | :--- | :--- | :--- |
| `orders.id` | `SERIAL` | `PRIMARY KEY` | ID internal pesanan. |
| `orders.order_code` | `TEXT` | `NOT NULL UNIQUE` | Kode transaksi (`ORD-YYYYMMDD-ID` untuk online, `TRX-YYYYMMDD-ID` untuk offline). |
| `orders.customer_name` | `TEXT` | `NOT NULL` | Nama pemesan (atau `"Pelanggan Kasir"` untuk transaksi di tempat). |
| `orders.channel` | `TEXT` | `NOT NULL` | Kanal transaksi: `online_katalog` atau `offline_kasir`. |
| `orders.payment_method` | `TEXT` | `NULLABLE` | Metode bayar (`tunai`, `qris`, `transfer`, atau `null` jika belum selesai). |
| `orders.status` | `TEXT` | `NOT NULL` | Status antrean: `Menunggu Konfirmasi`, `Selesai`, atau `Dibatalkan`. |
| `orders.notes` | `TEXT` | `NULLABLE` | Catatan pesanan / meja. |
| `orders.total_amount` | `NUMERIC(12,2)` | `NOT NULL DEFAULT 0` | Total nilai transaksi dalam Rupiah (`>= 0`). |
| `orders.created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Waktu transaksi dibuat. |
| `order_items.order_id` | `INTEGER` | `FK -> orders(id) ON DELETE CASCADE` | Referensi pesanan induk. |
| `order_items.menu_id` | `INTEGER` | `NULLABLE` | ID menu yang dipesan. |
| `order_items.menu_name` | `TEXT` | `NOT NULL` | Snapshot nama menu saat transaksi disimpan. |
| `order_items.quantity` | `INTEGER` | `NOT NULL` | Jumlah porsi dipesan (integer `> 0`). |
| `order_items.subtotal` | `NUMERIC(12,2)` | `NOT NULL` | `menus.price * quantity`. |

### 3.5 Tabel `stock_logs`
| Kolom | Tipe Data | Constraint | Deskripsi & Aturan Validasi |
| :--- | :--- | :--- | :--- |
| `id` | `SERIAL` | `PRIMARY KEY` | ID log pergerakan stok. |
| `type` | `TEXT` | `NOT NULL` | Jenis mutasi: `deduction`, `restock`, atau `adjustment`. |
| `source` | `TEXT` | `NULLABLE` | Sumber mutasi: `order`, `ai_assistant`, `manual_form`, atau `manual_adjustment`. |
| `ingredient_id` | `INTEGER` | `FK -> ingredients(id) ON DELETE SET NULL` | Bahan baku terkait. |
| `qty` | `NUMERIC(12,2)` | `NULLABLE` | Perubahan kuantitas (`deduction` atau `restock`). |
| `previous_stock` | `NUMERIC(12,2)` | `NULLABLE` | Stok sebelum perubahan. |
| `new_stock` | `NUMERIC(12,2)` | `NULLABLE` | Stok setelah perubahan. |
| `notes` / `reason` | `TEXT` | `NULLABLE` | Keterangan transaksi/restock atau alasan koreksi fisik. |
| `at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Timestamp mutasi stok. |

---

## 4. Standarisasi Satuan & Rumus *Data-Driven* Reorder Point (ROP)

### 4.1 Tabel Konversi Satuan Standar
| Bahan Baku Kanonis | Satuan Standar DB | Konversi Umum dari Input Pasar / NLP |
| :--- | :--- | :--- |
| `Mie Basah`, `Bumbu Yamin`, `Daging Ayam`, `Ceker Ayam`, `Sawi Hijau` | `gram` | `1 kg = 1000 gram`, `1 ons = 100 gram`, `1 porsi Mie Basah = 150 gram` |
| `Bakso`, `Telur` | `butir` | `1 rak/tray Telur = 30 butir`, `1 biji = 1 butir` |
| `Kemasan Bowl` | `pcs` | `1 lusin = 12 pcs`, `1 kodi = 20 pcs`, `1 buah/bungkus = 1 pcs` |
| `Kulit Pangsit` | `lembar` | `1 lbr = 1 lembar` |
| `Minyak Bawang` | `ml` | `1 liter = 1000 ml` |
| `Kecap Manis`, `Teh Botol Sosro`, `Air Mineral` | `botol` | `1 btl = 1 botol` |

### 4.2 Rumus Kalkulasi ROP Berbasis Data (`backend/src/utils/ropAnalytics.js`)
Untuk setiap bahan baku $i$ pada rentang observasi historis (`days` hari, default 7 hari):
1. **Total Pemakaian Historis ($U_i$):** $\sum (\text{qty\_per\_serving}_{m,i} \times \text{quantity}_{m})$ dari seluruh transaksi berstatus `Selesai`.
2. **Rata-rata Pemakaian Harian ($\bar{d}_i$):** $U_i / D_{\text{aktif}}$, dengan $D_{\text{aktif}}$ adalah jumlah hari unik yang memiliki transaksi selesai.
3. **Safety Stock ($SS_i$):** $0.5 \times \bar{d}_i$ (cadangan 50% kebutuhan harian).
4. **ROP Terhitung ($\text{ROP}_{\text{calc},i}$):** $\lceil (\bar{d}_i \times L) + SS_i \rceil$, dengan *lead time* belanja pasar harian $L = 1\text{ hari}$.
5. **ROP Efektif:** $\max(\text{ROP}_{\text{baseline}}, \text{ROP}_{\text{calc},i})$ saat terdapat histori pemakaian ($\bar{d}_i > 0$), atau fallback ke $\text{ROP}_{\text{baseline}}$ jika belum ada histori.
6. **Rekomendasi Jumlah Beli (`recommended_buy_qty`):** Target stok untuk cakupan 3 hari operasional ditambah *safety stock* dikurangi `current_stock` (minimal `effective_rop`), dibulatkan ke kelipatan praktis sesuai satuan (`50` untuk `gram`/`ml`, `5` untuk `pcs`/`lembar`/`butir`, integer untuk `botol`).
