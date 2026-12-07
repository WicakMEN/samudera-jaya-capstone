# Laporan Audit Dataset Model AI Restock — Tim A26-CS098

Disusun oleh **I Gede Putu Oka Pramana Putra (`DS232B6Y0749`)** untuk memverifikasi kesiapan dataset `ai-service/data/restock_intent_dataset.csv`.

## 1. Pemeriksaan Keseimbangan Kelas (*Class Imbalance*) & Kualitas Data
- **Total Sampel:** 140 baris (data sintetis representatif berlabel sumber jelas)
- **Missing Values:** 0
- **Duplikasi Teks Persis:** 0
- **Distribusi Kelas Keseluruhan:**
  - `restock_inventaris`: **70** sampel (50.0%)
  - `out_of_scope`: **70** sampel (50.0%)
- **Rasio Ketidakseimbangan (Max / Min):** **1.0** (**Seimbang / Tidak Memerlukan Oversampling**)

## 2. Verifikasi *Stratified Train/Test Split* & *Data Leakage*
- **Train Split (75%):** 105 sampel (`restock_inventaris`: 53, `out_of_scope`: 52)
- **Test Split (25%):** 35 sampel (`restock_inventaris`: 17, `out_of_scope`: 18)
- **Overlap Teks Train vs Test (*Data Leakage*):** **0** sampel (Aman / Bebas Leakage)
- **Boundary Test Samples (Kuantitas `<= 0`):** 2 sampel (`-5 kg`, `0 butir`) untuk menguji guardrails penolakan input tidak valid.

## 3. Cakupan 13 Bahan Baku Kanonis pada Kelas `restock_inventaris`
| Bahan Baku Kanonis | Jumlah Sampel |
| :--- | :---: |
| `Mie Basah` | 23 |
| `Bakso` | 21 |
| `Bumbu Yamin` | 14 |
| `Kemasan Bowl` | 14 |
| `Daging Ayam` | 9 |
| `Ceker Ayam` | 7 |
| `Telur` | 7 |
| `Kulit Pangsit` | 7 |
| `Sawi Hijau` | 9 |
| `Minyak Bawang` | 6 |
| `Kecap Manis` | 6 |
| `Teh Botol Sosro` | 4 |
| `Air Mineral` | 3 |

![Audit Dataset Intent AI](./ai_dataset_audit.png)
