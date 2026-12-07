export const MAX_RESTOCK_QTY = 1000000;
export const MAX_OCR_IMAGE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const DEFAULT_OPEN_TIME = "11:00";
export const DEFAULT_CLOSE_TIME = "20:30";
export const DEFAULT_HERO_IMAGE =
  "https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=1200&q=80";

const WIB_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Jakarta",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false
});

export const parseTimeToMinutes = (hhmm, fallbackMinutes) => {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(hhmm || "").trim());
  if (!match) return fallbackMinutes;
  return Number(match[1]) * 60 + Number(match[2]);
};

export const getStoreStatus = (now = new Date(), openTimeOverride, closeTimeOverride) => {
  const env = typeof import.meta !== "undefined" && import.meta.env ? import.meta.env : {};
  const openRaw = openTimeOverride || env.VITE_STORE_OPEN_TIME || DEFAULT_OPEN_TIME;
  const closeRaw = closeTimeOverride || env.VITE_STORE_CLOSE_TIME || DEFAULT_CLOSE_TIME;

  const openMinutes = parseTimeToMinutes(openRaw, 11 * 60);
  const closeMinutes = parseTimeToMinutes(closeRaw, 20 * 60 + 30);
  const openTime = parseTimeToMinutes(openRaw, -1) >= 0 ? String(openRaw).trim() : DEFAULT_OPEN_TIME;
  const closeTime = parseTimeToMinutes(closeRaw, -1) >= 0 ? String(closeRaw).trim() : DEFAULT_CLOSE_TIME;
  const scheduleText = `${openTime} - ${closeTime} WIB`;

  const queryDemo =
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("demo") === "1";
  const bypassHours = env.VITE_BYPASS_STORE_HOURS === "true" || queryDemo;
  if (bypassHours) {
    return {
      isOpen: true,
      isDemoMode: true,
      openTime,
      closeTime,
      scheduleText,
      shortLabel: "Buka (Demo)",
      badgeLabel: `Buka (Mode Demo • ${scheduleText})`,
      closedMessage: ""
    };
  }

  const parts = WIB_FORMATTER.formatToParts(now);
  const hourPart = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
  const minutePart = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const currentMinutes = hourPart * 60 + minutePart;

  const isOpen =
    openMinutes <= closeMinutes
      ? currentMinutes >= openMinutes && currentMinutes < closeMinutes
      : currentMinutes >= openMinutes || currentMinutes < closeMinutes;

  return {
    isOpen,
    isDemoMode: false,
    openTime,
    closeTime,
    scheduleText,
    shortLabel: isOpen ? "Buka" : "Tutup",
    badgeLabel: isOpen ? `Buka (${scheduleText})` : `Tutup (Buka ${openTime} WIB)`,
    closedMessage: `Samudera Jaya sedang tutup. Jam operasional setiap hari pukul ${openTime} sampai ${closeTime} WIB.`
  };
};

export const getStockStatus = (ingredient) => {
  const stock = Number(ingredient?.current_stock ?? ingredient?.remaining_stock ?? 0);
  const rop = Number(ingredient?.rop ?? 0);
  if (stock <= 0) {
    return { key: "out", label: "Habis", tone: "critical", sortRank: 0 };
  }
  if (Boolean(ingredient?.is_low_stock) || stock <= rop) {
    return { key: "low", label: "Stok Tipis", tone: "error", sortRank: 1 };
  }
  return { key: "ok", label: "Aman", tone: "success", sortRank: 2 };
};

function isSafeHttpsUrl(raw) {
  const val = String(raw || "").trim();
  return /^https:\/\/.+/i.test(val) ? val : "";
}

function isSafeMapsEmbedUrl(raw) {
  const val = String(raw || "").trim();
  return /^https:\/\/(www\.google\.com\/maps\/embed|maps\.google\.com\/)/i.test(val) ? val : "";
}

export const getStoreProfile = (overrides = {}) => {
  const env = typeof import.meta !== "undefined" && import.meta.env ? import.meta.env : {};
  const address = String(overrides.address ?? env.VITE_STORE_ADDRESS ?? "").trim();
  const mapsHref = isSafeHttpsUrl(overrides.mapsUrl ?? env.VITE_STORE_MAPS_URL);
  const mapsEmbedSrc = isSafeMapsEmbedUrl(overrides.mapsEmbedUrl ?? env.VITE_STORE_MAPS_EMBED_URL);
  const heroImage = String(overrides.heroImage ?? env.VITE_STORE_HERO_IMAGE ?? "").trim() || DEFAULT_HERO_IMAGE;

  return {
    address,
    mapsHref,
    mapsEmbedSrc,
    heroImage,
    hasAddress: Boolean(address),
    hasMaps: Boolean(mapsHref),
    hasMapsEmbed: Boolean(mapsEmbedSrc)
  };
};

export const formatRupiah = (amount) => `Rp${Number(amount || 0).toLocaleString("id-ID")}`;

export const formatDateTime = (iso) => {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });
};

export const formatShortDate = (dateStr) => {
  if (!dateStr) return "";
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr).trim())
    ? `${String(dateStr).trim()}T00:00:00`
    : dateStr;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("id-ID", { day: "2-digit", month: "short" });
};

export const formatFileSize = (bytes) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

export const validateReceiptImage = (file) => {
  if (!file) return "";
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return "Format foto harus JPG, PNG, atau WEBP.";
  }
  if (file.size > MAX_OCR_IMAGE_BYTES) {
    return `Ukuran foto ${formatFileSize(file.size)} melebihi batas 5 MB.`;
  }
  return "";
};

/**
 * Mengompres foto kamera HP berukuran besar (> 4.5 MB) atau format kamera lain
 * menjadi JPEG <= 5 MB agar tetap tajam dibaca OCR tanpa ditolak batas ukuran.
 */
export const prepareReceiptImage = async (file) => {
  if (!file) return { file: null, error: "" };
  const isImage = file.type.startsWith("image/");
  if (!isImage) {
    return { file: null, error: "File yang dipilih harus berupa gambar (JPG, PNG, atau WEBP)." };
  }
  if (ALLOWED_IMAGE_TYPES.includes(file.type) && file.size <= 4.5 * 1024 * 1024) {
    return { file, error: "" };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Gambar tidak dapat dibaca."));
      el.src = objectUrl;
    });

    const maxDim = 1800;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round((img.width || 1) * scale));
    const height = Math.max(1, Math.round((img.height || 1) * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86));
    if (!blob) {
      return { file: null, error: "Gagal memproses foto kamera." };
    }
    const baseName = (file.name || "nota-kamera").replace(/\.[^.]+$/, "");
    const compressed = new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
    const err = validateReceiptImage(compressed);
    return err ? { file: null, error: err } : { file: compressed, error: "" };
  } catch {
    const fallbackErr = validateReceiptImage(file);
    return { file: fallbackErr ? null : file, error: fallbackErr || "Format foto kamera belum didukung browser ini. Gunakan JPG, PNG, atau WEBP." };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
};

const WEIGHT_TO_GRAM = { mg: 0.001, gram: 1, gr: 1, g: 1, ons: 100, pon: 500, kg: 1000, kilogram: 1000, kilo: 1000, kiloan: 1000 };
const VOLUME_TO_ML = { ml: 1, mililiter: 1, mili: 1, cl: 10, dl: 100, liter: 1000, ltr: 1000, l: 1000 };
const GENERIC_COUNT = { pcs: 1, pieces: 1, piece: 1, pc: 1, buah: 1, bh: 1, bungkus: 1, bks: 1, lusin: 12, kodi: 20 };
const SPECIFIC_COUNT = new Set(["pcs", "butir", "lembar", "botol"]);
const UNIT_ALIASES = {
  gr: "gram", g: "gram", kilogram: "kg", kilo: "kg", kiloan: "kg",
  mililiter: "ml", mili: "ml", ltr: "liter", l: "liter",
  pieces: "pcs", piece: "pcs", pc: "pcs", buah: "pcs", bh: "pcs", bungkus: "pcs", bks: "pcs",
  btr: "butir", biji: "butir", lbr: "lembar", helai: "lembar", btl: "botol"
};

export const normalizeUnitLabel = (u) => {
  const raw = String(u || "pcs").trim().toLowerCase();
  return UNIT_ALIASES[raw] || raw || "pcs";
};

export const convertUnitQuantity = (qty, fromUnit, toUnit) => {
  const n = Number(qty);
  if (!Number.isFinite(n)) return { ok: false };
  const fromNorm = normalizeUnitLabel(fromUnit);
  const toNorm = normalizeUnitLabel(toUnit);
  const fromRaw = String(fromUnit || "").trim().toLowerCase();
  const round = (v) => Math.round((v + Number.EPSILON) * 10000) / 10000;

  if (fromNorm === toNorm) return { ok: true, quantity: round(n) };
  if (fromNorm in WEIGHT_TO_GRAM && toNorm in WEIGHT_TO_GRAM) {
    return { ok: true, quantity: round((n * WEIGHT_TO_GRAM[fromNorm]) / WEIGHT_TO_GRAM[toNorm]) };
  }
  if (fromNorm in VOLUME_TO_ML && toNorm in VOLUME_TO_ML) {
    return { ok: true, quantity: round((n * VOLUME_TO_ML[fromNorm]) / VOLUME_TO_ML[toNorm]) };
  }
  if (fromRaw in GENERIC_COUNT && SPECIFIC_COUNT.has(toNorm)) {
    return { ok: true, quantity: round(n * GENERIC_COUNT[fromRaw]) };
  }
  return { ok: false };
};

export const resolveMediaUrl = (url) => {
  const clean = String(url || "").trim();
  if (!clean) return "";
  if (clean.startsWith("/uploads/") || clean.startsWith("/api/v1/")) {
    const apiBase =
      (typeof import.meta !== "undefined" && import.meta.env?.VITE_API_BASE_URL) || "http://localhost:3000/api/v1";
    const origin = apiBase.replace(/\/api\/v1\/?$/, "");
    return `${origin}${clean}`;
  }
  return clean;
};
