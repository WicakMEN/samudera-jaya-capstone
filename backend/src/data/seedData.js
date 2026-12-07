/**
 * Dataset seed terpadu untuk UMKM Samudera Jaya (Tim A26-CS098).
 * Memisahkan secara jelas sumber data primer UMKM (menu real & rekap OCR)
 * dengan data sintetis/dummy untuk simulasi operasional 7 hari terakhir.
 */

export const HISTORICAL_OCR_BASELINE = {
  source: "umkm_primary_ocr_cleaned",
  total_manual_records: 34,
  readable_ocr_records: 20,
  single_day_revenue_records: 17,
  missing_ocr_records: 14,
  daily_revenue_stats_idr: {
    min: 174000,
    median: 402000,
    mean: 418647,
    max: 802000
  },
  note: "Statistik dihitung dari 17 catatan satu-hari dengan total jelas (dari 20 catatan terbaca OCR); 14 foto tulisan tangan kosong tidak diimputasi paksa."
};

export const SEED_PROMOS = [
  {
    id: 1,
    title: "Paket Kenyang Mie Ayam + Es Teh",
    subtitle: "Nikmati porsi lengkap Mie Ayam klasik dengan potongan ayam kecap gurih dan minuman segar!",
    badge_text: "PAKET HEMAT",
    promo_type: "bundle",
    discount_percent: 0,
    menu_id: 1,
    banner_color: "crimson",
    image_url: "",
    cta_text: "Pesan Sekarang",
    start_date: "",
    end_date: "",
    is_active: true
  },
  {
    id: 2,
    title: "Rekomendasi Spesial: Mie Bakso Kuah",
    subtitle: "6 butir bakso daging sapi dalam kuah kaldu gurih hangat yang siap memanjakan selera.",
    badge_text: "FAVORIT",
    promo_type: "banner",
    discount_percent: 0,
    menu_id: 5,
    banner_color: "amber",
    image_url: "",
    cta_text: "Lihat Menu",
    start_date: "",
    end_date: "",
    is_active: true
  }
];

export const SEED_MENUS = [
  {
    id: 1,
    name: "Mie Ayam",
    category: "Makanan",
    price: 11000,
    description: "Mie basah kenyal dengan topping ayam kecap gurih dan sawi hijau segar.",
    image_url: "https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=600&q=80",
    data_source: "umkm_primary_menu"
  },
  {
    id: 2,
    name: "Mie Ayam Ceker, Pangsit Goreng",
    category: "Makanan",
    price: 13000,
    description: "Mie ayam klasik dilengkapi ceker empuk berbumbu dan pangsit goreng renyah.",
    image_url: "https://images.unsplash.com/photo-1612929633738-8fe44f7ec841?auto=format&fit=crop&w=600&q=80",
    data_source: "umkm_primary_menu"
  },
  {
    id: 3,
    name: "Mie Ayam Bakso, Pangsit Goreng",
    category: "Makanan",
    price: 16000,
    description: "Mie ayam kecap lengkap dengan 4 butir bakso sapi dan pangsit goreng.",
    image_url: "https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=600&q=80",
    data_source: "umkm_primary_menu"
  },
  {
    id: 4,
    name: "Mie Ayam Telor, Pangsit Goreng",
    category: "Makanan",
    price: 16000,
    description: "Mie ayam gurih dengan tambahan telur ayam rebus dan pangsit goreng.",
    image_url: "https://images.unsplash.com/photo-1552611052-33e04de081de?auto=format&fit=crop&w=600&q=80",
    data_source: "umkm_primary_menu"
  },
  {
    id: 5,
    name: "Mie Bakso Kuah",
    category: "Makanan",
    price: 15000,
    description: "Mie basah dengan 6 butir bakso daging sapi dalam kuah kaldu gurih hangat.",
    image_url: "https://images.unsplash.com/photo-1547592166-23ac45744acd?auto=format&fit=crop&w=600&q=80",
    data_source: "umkm_primary_menu"
  },
  {
    id: 6,
    name: "Mie Bakso Kuah Ceker, Pangsit Ayam",
    category: "Makanan",
    price: 17000,
    description: "Mie bakso kuah kaldu dilengkapi ceker ayam empuk dan pangsit ayam rebus.",
    image_url: "https://images.unsplash.com/photo-1617093727343-374698b1b08d?auto=format&fit=crop&w=600&q=80",
    data_source: "umkm_primary_menu"
  },
  {
    id: 7,
    name: "Mie Yamin Bakso",
    category: "Makanan",
    price: 15000,
    description: "Mie yamin manis gurih khas Samudera Jaya dengan 5 butir bakso sapi.",
    image_url: "https://images.unsplash.com/photo-1582878826629-29b7ad1cdc43?auto=format&fit=crop&w=600&q=80",
    data_source: "umkm_primary_menu"
  },
  {
    id: 8,
    name: "Mie Yamin Bakso Ceker, Pangsit Ayam",
    category: "Makanan",
    price: 18000,
    description: "Paket komplit mie yamin bakso ditambah ceker ayam dan pangsit ayam.",
    image_url: "https://images.unsplash.com/photo-1555126634-323283e090fa?auto=format&fit=crop&w=600&q=80",
    data_source: "umkm_primary_menu"
  },
  {
    id: 9,
    name: "Pangsit Ayam",
    category: "Tambahan",
    price: 2000,
    description: "Tambahan pangsit rebus isi daging ayam gurih.",
    image_url: "https://images.unsplash.com/photo-1496116218417-1a781b1c416c?auto=format&fit=crop&w=600&q=80",
    data_source: "umkm_primary_menu"
  },
  {
    id: 10,
    name: "Pangsit Goreng",
    category: "Tambahan",
    price: 1000,
    description: "Tambahan kerupuk pangsit goreng renyah.",
    image_url: "https://images.unsplash.com/photo-1625938145744-e380515399bf?auto=format&fit=crop&w=600&q=80",
    data_source: "umkm_primary_menu"
  },
  {
    id: 11,
    name: "Teh Botol Sosro",
    category: "Minuman",
    price: 6000,
    description: "Minuman teh melati siap saji dingin/normal.",
    image_url: "https://images.unsplash.com/photo-1556679343-c7306c1976bc?auto=format&fit=crop&w=600&q=80",
    data_source: "synthetic_catalog_beverage"
  },
  {
    id: 12,
    name: "Air Mineral 600ml",
    category: "Minuman",
    price: 4000,
    description: "Air mineral kemasan botol 600 ml.",
    image_url: "https://images.unsplash.com/photo-1548839140-29a749e1cf4d?auto=format&fit=crop&w=600&q=80",
    data_source: "synthetic_catalog_beverage"
  }
];

// 13 bahan baku kanonis selaras dengan backend/src/db/index.js & ai-service/app/nlp_extractor.py
export const SEED_INGREDIENTS = [
  { id: 1, name: "Mie Basah", current_stock: 4500, unit: "gram", rop: 1500 },
  { id: 2, name: "Bakso", current_stock: 90, unit: "butir", rop: 30 },
  { id: 3, name: "Bumbu Yamin", current_stock: 1800, unit: "gram", rop: 600 },
  { id: 4, name: "Kemasan Bowl", current_stock: 22, unit: "pcs", rop: 25 },
  { id: 5, name: "Daging Ayam", current_stock: 3000, unit: "gram", rop: 1000 },
  { id: 6, name: "Ceker Ayam", current_stock: 1000, unit: "gram", rop: 300 },
  { id: 7, name: "Telur", current_stock: 120, unit: "butir", rop: 30 },
  { id: 8, name: "Kulit Pangsit", current_stock: 200, unit: "lembar", rop: 50 },
  { id: 9, name: "Sawi Hijau", current_stock: 1500, unit: "gram", rop: 500 },
  { id: 10, name: "Minyak Bawang", current_stock: 500, unit: "ml", rop: 150 },
  { id: 11, name: "Kecap Manis", current_stock: 20, unit: "botol", rop: 5 },
  { id: 12, name: "Teh Botol Sosro", current_stock: 24, unit: "botol", rop: 6 },
  { id: 13, name: "Air Mineral", current_stock: 24, unit: "botol", rop: 6 }
];

// Komposisi takaran bahan baku per 1 porsi menu (dalam satuan standar DB)
export const SEED_RECIPES = {
  1: [
    { ingredient_id: 1, qty_per_serving: 150 },
    { ingredient_id: 5, qty_per_serving: 50 },
    { ingredient_id: 9, qty_per_serving: 30 },
    { ingredient_id: 10, qty_per_serving: 10 },
    { ingredient_id: 11, qty_per_serving: 0.02 },
    { ingredient_id: 4, qty_per_serving: 1 }
  ],
  2: [
    { ingredient_id: 1, qty_per_serving: 150 },
    { ingredient_id: 5, qty_per_serving: 50 },
    { ingredient_id: 6, qty_per_serving: 60 },
    { ingredient_id: 8, qty_per_serving: 2 },
    { ingredient_id: 9, qty_per_serving: 30 },
    { ingredient_id: 10, qty_per_serving: 10 },
    { ingredient_id: 11, qty_per_serving: 0.02 },
    { ingredient_id: 4, qty_per_serving: 1 }
  ],
  3: [
    { ingredient_id: 1, qty_per_serving: 150 },
    { ingredient_id: 2, qty_per_serving: 4 },
    { ingredient_id: 5, qty_per_serving: 50 },
    { ingredient_id: 8, qty_per_serving: 2 },
    { ingredient_id: 9, qty_per_serving: 30 },
    { ingredient_id: 10, qty_per_serving: 10 },
    { ingredient_id: 11, qty_per_serving: 0.02 },
    { ingredient_id: 4, qty_per_serving: 1 }
  ],
  4: [
    { ingredient_id: 1, qty_per_serving: 150 },
    { ingredient_id: 5, qty_per_serving: 50 },
    { ingredient_id: 7, qty_per_serving: 1 },
    { ingredient_id: 8, qty_per_serving: 2 },
    { ingredient_id: 9, qty_per_serving: 30 },
    { ingredient_id: 10, qty_per_serving: 10 },
    { ingredient_id: 11, qty_per_serving: 0.02 },
    { ingredient_id: 4, qty_per_serving: 1 }
  ],
  5: [
    { ingredient_id: 1, qty_per_serving: 150 },
    { ingredient_id: 2, qty_per_serving: 6 },
    { ingredient_id: 9, qty_per_serving: 30 },
    { ingredient_id: 10, qty_per_serving: 8 },
    { ingredient_id: 4, qty_per_serving: 1 }
  ],
  6: [
    { ingredient_id: 1, qty_per_serving: 150 },
    { ingredient_id: 2, qty_per_serving: 5 },
    { ingredient_id: 5, qty_per_serving: 30 },
    { ingredient_id: 6, qty_per_serving: 60 },
    { ingredient_id: 8, qty_per_serving: 2 },
    { ingredient_id: 9, qty_per_serving: 30 },
    { ingredient_id: 10, qty_per_serving: 8 },
    { ingredient_id: 4, qty_per_serving: 1 }
  ],
  7: [
    { ingredient_id: 1, qty_per_serving: 150 },
    { ingredient_id: 2, qty_per_serving: 5 },
    { ingredient_id: 3, qty_per_serving: 35 },
    { ingredient_id: 5, qty_per_serving: 40 },
    { ingredient_id: 9, qty_per_serving: 30 },
    { ingredient_id: 10, qty_per_serving: 10 },
    { ingredient_id: 11, qty_per_serving: 0.03 },
    { ingredient_id: 4, qty_per_serving: 1 }
  ],
  8: [
    { ingredient_id: 1, qty_per_serving: 150 },
    { ingredient_id: 2, qty_per_serving: 5 },
    { ingredient_id: 3, qty_per_serving: 35 },
    { ingredient_id: 5, qty_per_serving: 40 },
    { ingredient_id: 6, qty_per_serving: 60 },
    { ingredient_id: 8, qty_per_serving: 2 },
    { ingredient_id: 9, qty_per_serving: 30 },
    { ingredient_id: 10, qty_per_serving: 10 },
    { ingredient_id: 11, qty_per_serving: 0.03 },
    { ingredient_id: 4, qty_per_serving: 1 }
  ],
  9: [
    { ingredient_id: 5, qty_per_serving: 15 },
    { ingredient_id: 8, qty_per_serving: 2 }
  ],
  10: [{ ingredient_id: 8, qty_per_serving: 2 }],
  11: [{ ingredient_id: 12, qty_per_serving: 1 }],
  12: [{ ingredient_id: 13, qty_per_serving: 1 }]
};

const MENU_BY_ID = new Map(SEED_MENUS.map((m) => [m.id, m]));

function buildOrderItems(specs) {
  return specs.map(([menuId, quantity]) => {
    const menu = MENU_BY_ID.get(menuId);
    return {
      menu_id: menu.id,
      menu_name: menu.name,
      quantity,
      subtotal: menu.price * quantity
    };
  });
}

/**
 * Menghasilkan contoh pesanan anonim (data sintetis terkalibrasi)
 * untuk menampilkan tren 7 hari dan kalkulasi ROP berbasis data sejak awal.
 */
export function createSeedOrders(referenceNow = new Date()) {
  const specs = [
    {
      order_id: 108,
      prefix: "ORD",
      minutesAgo: 15,
      customer_name: "Pelanggan_Online_1",
      channel: "online_katalog",
      payment_method: null,
      status: "Menunggu Konfirmasi",
      notes: "Pisah kuah, sambal sedang (seed demo)",
      items: [
        [1, 1],
        [7, 1]
      ]
    },
    {
      order_id: 107,
      prefix: "TRX",
      minutesAgo: 90,
      customer_name: "Pelanggan Kasir",
      channel: "offline_kasir",
      payment_method: "tunai",
      status: "Selesai",
      notes: "Meja 2 (seed sintetis terkalibrasi)",
      items: [
        [1, 3],
        [3, 2],
        [11, 2]
      ]
    },
    {
      order_id: 106,
      prefix: "ORD",
      daysAgo: 1,
      customer_name: "Pelanggan_Online_2",
      channel: "online_katalog",
      payment_method: "qris",
      status: "Selesai",
      notes: "Diambil siang (seed sintetis terkalibrasi)",
      items: [
        [7, 4],
        [2, 2],
        [10, 4]
      ]
    },
    {
      order_id: 105,
      prefix: "TRX",
      daysAgo: 2,
      customer_name: "Pelanggan Kasir",
      channel: "offline_kasir",
      payment_method: "tunai",
      status: "Selesai",
      notes: "Dine-in sore (seed sintetis terkalibrasi)",
      items: [
        [8, 3],
        [5, 2],
        [12, 3]
      ]
    },
    {
      order_id: 104,
      prefix: "ORD",
      daysAgo: 3,
      customer_name: "Pelanggan_Online_3",
      channel: "online_katalog",
      payment_method: "transfer",
      status: "Selesai",
      notes: "Takeaway (seed sintetis terkalibrasi)",
      items: [
        [1, 4],
        [4, 2],
        [9, 3]
      ]
    },
    {
      order_id: 103,
      prefix: "TRX",
      daysAgo: 4,
      customer_name: "Pelanggan Kasir",
      channel: "offline_kasir",
      payment_method: "qris",
      status: "Selesai",
      notes: "Meja 1 & 4 (seed sintetis terkalibrasi)",
      items: [
        [3, 3],
        [7, 3],
        [11, 3]
      ]
    },
    {
      order_id: 102,
      prefix: "TRX",
      daysAgo: 5,
      customer_name: "Pelanggan Kasir",
      channel: "offline_kasir",
      payment_method: "tunai",
      status: "Selesai",
      notes: "Jam makan siang (seed sintetis terkalibrasi)",
      items: [
        [1, 5],
        [6, 2],
        [10, 5]
      ]
    },
    {
      order_id: 101,
      prefix: "ORD",
      daysAgo: 6,
      customer_name: "Pelanggan_Online_4",
      channel: "online_katalog",
      payment_method: "qris",
      status: "Selesai",
      notes: "Pesanan keluarga (seed sintetis terkalibrasi)",
      items: [
        [7, 4],
        [8, 2],
        [5, 2],
        [12, 2]
      ]
    }
  ];

  const baseMs = referenceNow.getTime();
  return specs.map((spec) => {
    const offsetMs = spec.minutesAgo
      ? spec.minutesAgo * 60 * 1000
      : (spec.daysAgo || 0) * 24 * 60 * 60 * 1000 + 3 * 60 * 60 * 1000;
    const createdDate = new Date(baseMs - offsetMs);
    const datePart = createdDate.toISOString().slice(0, 10).replace(/-/g, "");
    const items = buildOrderItems(spec.items);
    const total_amount = items.reduce((sum, item) => sum + item.subtotal, 0);

    return {
      order_id: spec.order_id,
      order_code: `${spec.prefix}-${datePart}-${spec.order_id}`,
      customer_name: spec.customer_name,
      channel: spec.channel,
      payment_method: spec.payment_method,
      status: spec.status,
      notes: spec.notes,
      total_amount,
      items,
      created_at: createdDate.toISOString()
    };
  });
}
