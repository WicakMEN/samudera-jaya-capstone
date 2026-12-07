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

  const parts = WIB_FORMATTER.formatToParts(now);
  const hourPart = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
  const minutePart = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const currentMinutes = hourPart * 60 + minutePart;

  const isOpen =
    openMinutes <= closeMinutes
      ? currentMinutes >= openMinutes && currentMinutes < closeMinutes
      : currentMinutes >= openMinutes || currentMinutes < closeMinutes;

  const scheduleText = `${openTime} - ${closeTime} WIB`;
  return {
    isOpen,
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
  const d = new Date(dateStr);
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
