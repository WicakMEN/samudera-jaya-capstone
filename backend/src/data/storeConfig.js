import crypto from "node:crypto";

export const DEFAULT_OWNER_WHATSAPP_NUMBER = "6282233097384";

export function getOwnerWhatsappNumber() {
  const digits = String(process.env.OWNER_WHATSAPP_NUMBER || "").replace(/[^\d]/g, "");
  // Treat legacy placeholder number as unset so Bu Sandra's verified number is always active
  if (!digits || digits === "6281234567890") return DEFAULT_OWNER_WHATSAPP_NUMBER;
  return digits.startsWith("0") ? `62${digits.slice(1)}` : digits;
}

export function formatWhatsappDisplay(digits = getOwnerWhatsappNumber()) {
  const clean = String(digits || DEFAULT_OWNER_WHATSAPP_NUMBER).replace(/[^\d]/g, "");
  if (clean.startsWith("62") && clean.length >= 11) {
    const rest = clean.slice(2);
    return `+62 ${rest.slice(0, 3)}-${rest.slice(3, 7)}-${rest.slice(7)}`;
  }
  return `+${clean}`;
}

export const STORE_INFO = {
  name: "Bakso & Mie Ayam Samudera Jaya",
  short_name: "Samudera Jaya",
  address: "Cinunuk, Kec. Cileunyi, Kabupaten Bandung, Jawa Barat 40622",
  lat: -6.9478799,
  lng: 107.7336231,
  whatsapp_number: DEFAULT_OWNER_WHATSAPP_NUMBER,
  whatsapp_display: "+62 822-3309-7384",
  google_maps_url: "https://maps.app.goo.gl/vnAQk8YVeSqPTv9g6",
  directions_url: "https://www.google.com/maps/dir/?api=1&destination=-6.9478799,107.7336231",
  open_time: process.env.STORE_OPEN_TIME || "11:00",
  close_time: process.env.STORE_CLOSE_TIME || "20:30",
  free_delivery_radius_km: 2,
  delivery_rate_per_km: 2000,
  max_recommended_radius_km: 15,
  payment_channels: {
    qris: {
      label: "QRIS Samudera Jaya",
      merchant_name: "BAKSO SAMUDERA JAYA - CINUNUK",
      nmid: "ID1026009847123",
      instruction: "Scan kode QRIS di atas menggunakan GoPay, OVO, DANA, ShopeePay, atau m-Banking, lalu unggah screenshot bukti berhasil."
    },
    transfer: {
      label: "Transfer Bank",
      bank_name: "BCA / BRI",
      account_number: "7770891234",
      account_holder: "Samudera Jaya Kuliner",
      instruction: "Transfer tepat sesuai total tagihan ke rekening di atas, lalu unggah foto/screenshot struk transfer."
    }
  }
};

export function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (Number(deg) * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

export function isValidCoordinates(lat, lng) {
  const nLat = Number(lat);
  const nLng = Number(lng);
  return (
    Number.isFinite(nLat) &&
    Number.isFinite(nLng) &&
    nLat >= -90 &&
    nLat <= 90 &&
    nLng >= -180 &&
    nLng <= 180 &&
    !(nLat === 0 && nLng === 0)
  );
}

export function computeDeliveryQuote(buyerLat, buyerLng) {
  if (!isValidCoordinates(buyerLat, buyerLng)) {
    return { valid: false, distance_km: null, delivery_fee: 0, within_radius: false };
  }
  const lat = Number(buyerLat);
  const lng = Number(buyerLng);
  const distKm = haversineKm(STORE_INFO.lat, STORE_INFO.lng, lat, lng);
  const chargeableKm = Math.max(0, distKm - STORE_INFO.free_delivery_radius_km);
  const rawFee = Math.round((chargeableKm * STORE_INFO.delivery_rate_per_km) / 500) * 500;
  const deliveryFee = distKm <= STORE_INFO.free_delivery_radius_km ? 0 : Math.min(50000, Math.max(2000, rawFee));
  const withinRadius = distKm <= STORE_INFO.max_recommended_radius_km;
  return {
    valid: true,
    distance_km: distKm,
    delivery_fee: deliveryFee,
    within_radius: withinRadius,
    buyer_maps_url: `https://www.google.com/maps/dir/?api=1&origin=${STORE_INFO.lat},${STORE_INFO.lng}&destination=${lat},${lng}`,
    note: withinRadius
      ? distKm <= STORE_INFO.free_delivery_radius_km
        ? `Gratis ongkir (dalam radius ${STORE_INFO.free_delivery_radius_km} km dari warung).`
        : `Estimasi ongkir Rp${deliveryFee.toLocaleString("id-ID")} untuk jarak ${distKm} km.`
      : `Jarak ${distKm} km di luar radius reguler ${STORE_INFO.max_recommended_radius_km} km — pengiriman menyesuaikan konfirmasi WhatsApp / disarankan Ambil Sendiri.`
  };
}

function parseHhmmToMinutes(hhmm, fallback) {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(hhmm || "").trim());
  if (!m) return fallback;
  return Number(m[1]) * 60 + Number(m[2]);
}

function getCurrentWibDateTime(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(now);
  const get = (t) => parts.find((p) => p.type === t)?.value || "00";
  const dateStr = `${get("year")}-${get("month")}-${get("day")}`;
  const minutes = (Number(get("hour")) % 24) * 60 + Number(get("minute"));
  return { dateStr, minutes };
}

export function validateScheduledPickup(scheduledDate, scheduledTime, now = new Date()) {
  const cleanDate = String(scheduledDate || "").trim();
  const cleanTime = String(scheduledTime || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    return { valid: false, message: "Tanggal pengambilan wajib diisi dengan format YYYY-MM-DD." };
  }
  const timeMatch = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(cleanTime);
  if (!timeMatch) {
    return { valid: false, message: "Jam pengambilan wajib diisi dengan format HH:MM (contoh 12:30)." };
  }

  const [y, m, d] = cleanDate.split("-").map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
    return { valid: false, message: "Tanggal pengambilan tidak valid." };
  }

  const wibNow = getCurrentWibDateTime(now);
  if (cleanDate < wibNow.dateStr) {
    return { valid: false, message: "Tanggal jadwal tidak boleh di masa lalu." };
  }

  const pickMin = Number(timeMatch[1]) * 60 + Number(timeMatch[2]);
  if (cleanDate === wibNow.dateStr && pickMin < wibNow.minutes) {
    return { valid: false, message: "Jam jadwal untuk hari ini tidak boleh sudah terlewat." };
  }

  const openMin = parseHhmmToMinutes(STORE_INFO.open_time, 11 * 60);
  const closeMin = parseHhmmToMinutes(STORE_INFO.close_time, 20 * 60 + 30);
  const nowUtcDate = new Date(`${wibNow.dateStr}T00:00:00Z`);
  const daysAhead = Math.round((check.getTime() - nowUtcDate.getTime()) / 86400000);

  return {
    valid: true,
    scheduled_at: `${cleanDate} ${cleanTime} WIB`,
    scheduled_date: cleanDate,
    scheduled_time: cleanTime,
    days_ahead: daysAhead,
    outside_regular_hours: pickMin < openMin || pickMin > closeMin
  };
}

export function normalizePhoneNumber(raw) {
  const digits = String(raw || "").replace(/[^\d]/g, "");
  if (digits.startsWith("62")) return digits;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  return digits;
}

export function isValidIndonesianPhone(raw) {
  const norm = normalizePhoneNumber(raw);
  return /^628\d{7,12}$/.test(norm);
}

export function generatePickupPin() {
  const num = crypto.randomInt(1000, 9999);
  return `SJ-${num}`;
}
