/**
 * Utilitas konversi satuan & deteksi kompatibilitas dimensi (berat, volume, hitung)
 * untuk penggabungan stok bahan baku di database UMKM Samudera Jaya.
 */

const WEIGHT_FACTORS_TO_GRAM = {
  mg: 0.001,
  gram: 1,
  gr: 1,
  g: 1,
  ons: 100,
  pon: 500,
  kg: 1000,
  kilogram: 1000,
  kilo: 1000,
  kiloan: 1000
};

const VOLUME_FACTORS_TO_ML = {
  ml: 1,
  mililiter: 1,
  mili: 1,
  cl: 10,
  dl: 100,
  liter: 1000,
  ltr: 1000,
  l: 1000
};

const GENERIC_COUNT_MULTIPLIERS = {
  pcs: 1,
  pieces: 1,
  piece: 1,
  pc: 1,
  buah: 1,
  bh: 1,
  unit: 1,
  bungkus: 1,
  bks: 1,
  lusin: 12,
  kodi: 20
};

const UNIT_CANONICAL_MAP = {
  gr: "gram",
  g: "gram",
  kilogram: "kg",
  kilo: "kg",
  kiloan: "kg",
  mililiter: "ml",
  mili: "ml",
  ltr: "liter",
  l: "liter",
  pieces: "pcs",
  piece: "pcs",
  pc: "pcs",
  buah: "pcs",
  bh: "pcs",
  bungkus: "pcs",
  bks: "pcs",
  btr: "butir",
  biji: "butir",
  lbr: "lembar",
  helai: "lembar",
  btl: "botol"
};

const SPECIFIC_COUNT_UNITS = new Set(["pcs", "butir", "lembar", "botol"]);

function roundQty(value) {
  return Math.round((Number(value) + Number.EPSILON) * 10000) / 10000;
}

export function normalizeUnitName(unit) {
  const raw = String(unit || "pcs").trim().toLowerCase().slice(0, 20) || "pcs";
  return UNIT_CANONICAL_MAP[raw] || raw;
}

/**
 * Mengonversi kuantitas dari `fromUnit` ke `toUnit` bila masih dalam dimensi yang sama.
 * Mengembalikan `{ ok: true, quantity, unit }` atau `{ ok: false }` jika beda dimensi (mis. gram vs butir).
 */
export function convertQuantity(qty, fromUnit, toUnit) {
  const numericQty = Number(qty);
  if (!Number.isFinite(numericQty)) return { ok: false };

  const fromNorm = normalizeUnitName(fromUnit);
  const toNorm = normalizeUnitName(toUnit);
  const fromRaw = String(fromUnit || "").trim().toLowerCase();

  if (fromNorm === toNorm) {
    return { ok: true, quantity: roundQty(numericQty), unit: toUnit };
  }

  // Dimensi berat (mg, gram, ons, pon, kg)
  if (fromNorm in WEIGHT_FACTORS_TO_GRAM && toNorm in WEIGHT_FACTORS_TO_GRAM) {
    const grams = numericQty * WEIGHT_FACTORS_TO_GRAM[fromNorm];
    return {
      ok: true,
      quantity: roundQty(grams / WEIGHT_FACTORS_TO_GRAM[toNorm]),
      unit: toUnit
    };
  }

  // Dimensi volume (ml, cl, dl, liter)
  if (fromNorm in VOLUME_FACTORS_TO_ML && toNorm in VOLUME_FACTORS_TO_ML) {
    const ml = numericQty * VOLUME_FACTORS_TO_ML[fromNorm];
    return {
      ok: true,
      quantity: roundQty(ml / VOLUME_FACTORS_TO_ML[toNorm]),
      unit: toUnit
    };
  }

  // Satuan hitung generik (pcs/pieces/lusin/kodi) -> satuan hitung spesifik (pcs/butir/lembar/botol)
  if (fromRaw in GENERIC_COUNT_MULTIPLIERS && SPECIFIC_COUNT_UNITS.has(toNorm)) {
    return {
      ok: true,
      quantity: roundQty(numericQty * GENERIC_COUNT_MULTIPLIERS[fromRaw]),
      unit: toUnit
    };
  }

  return { ok: false };
}
