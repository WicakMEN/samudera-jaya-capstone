import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Router } from "express";
import multer from "multer";
import {
  getMenus,
  createMenu,
  updateMenu,
  deleteMenu,
  getPromos,
  createPromo,
  updatePromo,
  deletePromo,
  getRecipes,
  getIngredients,
  getStockLogs,
  getOrders,
  getOrderByCodeAndPin,
  cancelOrderByBuyer,
  countActiveUnverifiedOrdersByPhone,
  createOrder,
  createOfflineTransaction,
  verifyOrderPayment,
  completeOrder,
  restockIngredients,
  adjustIngredient,
  checkStockSufficiency,
  getAnalyticsSummary,
  getSalesExportRows
} from "../data/store.js";
import {
  STORE_INFO,
  computeDeliveryQuote,
  generatePickupPin,
  isValidCoordinates,
  isValidIndonesianPhone,
  normalizePhoneNumber,
  validateScheduledPickup
} from "../data/storeConfig.js";
import { HISTORICAL_OCR_BASELINE } from "../data/seedData.js";
import { issueAdminToken, requireAdminAuth } from "../utils/auth.js";
import {
  buildAiLogsCsv,
  buildAiLogsReportPdf,
  buildAnalyticsCsv,
  buildAnalyticsReportPdf,
  buildInventoryCsv,
  buildInventoryReportPdf,
  buildMenusCsv,
  buildMenusReportPdf,
  buildPromosCsv,
  buildPromosReportPdf,
  buildSalesCsv,
  buildSalesReportPdf,
  buildStockLogsCsv,
  buildStockLogsReportPdf,
  filterOrdersByDateRange,
  parseDaysParam
} from "../utils/ropAnalytics.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOADS_ROOT_DIR = path.resolve(__dirname, "../../uploads");

function saveUploadedImage(file, subdir = "menus", prefix = "menu") {
  if (!file || !file.buffer || file.buffer.length === 0) {
    return { status: 400, code: "VALIDATION_ERROR", message: "File foto tidak ditemukan (gunakan field 'photo')." };
  }
  if (file.buffer.length > 5 * 1024 * 1024) {
    return { status: 400, code: "VALIDATION_ERROR", message: "Ukuran foto maksimal 5 MB." };
  }
  const buf = file.buffer;
  let ext = null;
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    ext = "jpg";
  } else if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    ext = "png";
  } else if (buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") {
    ext = "webp";
  }
  if (!ext) {
    return { status: 400, code: "VALIDATION_ERROR", message: "Format foto harus JPG, PNG, atau WEBP yang valid." };
  }
  const destDir = path.join(UPLOADS_ROOT_DIR, subdir);
  fs.mkdirSync(destDir, { recursive: true });
  const filename = `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}.${ext}`;
  fs.writeFileSync(path.join(destDir, filename), buf);
  return { image_url: `/uploads/${subdir}/${filename}` };
}

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

function getOwnerWa() {
  return process.env.OWNER_WHATSAPP_NUMBER || "6281234567890";
}

function getAiServiceUrl() {
  return process.env.AI_SERVICE_URL || "http://localhost:8000";
}

function parsePositiveIntId(raw) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function sendInternalError(res, err) {
  return res.status(500).json({
    success: false,
    error: { code: "INTERNAL_ERROR", message: err.message, details: [] }
  });
}

async function resolveAndCheckOrderItems(items, emptyMessage, qtyMessage) {
  if (!Array.isArray(items) || items.length === 0) {
    return { status: 400, code: "VALIDATION_ERROR", message: emptyMessage };
  }
  const menus = await getMenus();
  const menuMap = new Map(menus.map((m) => [m.id, m]));
  let totalAmount = 0;
  const resolvedItems = [];

  for (const item of items) {
    const qty = Number(item.quantity);
    if (!Number.isInteger(qty) || qty <= 0 || qty > 1000) {
      return { status: 400, code: "VALIDATION_ERROR", message: qtyMessage };
    }
    const menu = menuMap.get(Number(item.menu_id));
    if (!menu) {
      return { status: 404, code: "NOT_FOUND", message: `Menu ID ${item.menu_id} tidak ditemukan` };
    }
    const subtotal = menu.price * qty;
    totalAmount += subtotal;
    resolvedItems.push({ menu_id: menu.id, menu_name: menu.name, quantity: qty, subtotal });
  }

  const stockCheck = await checkStockSufficiency(resolvedItems);
  if (!stockCheck.ok) {
    const first = stockCheck.shortages[0];
    return {
      status: 400,
      code: "INSUFFICIENT_STOCK",
      message: `Stok bahan baku tidak mencukupi (${first.name}: butuh ${first.required} ${first.unit}, tersedia ${first.available} ${first.unit}).`,
      details: stockCheck.shortages
    };
  }

  return { resolvedItems, totalAmount };
}

// 1.1 Health Check
router.get("/health", (_req, res) => {
  res.json({
    success: true,
    message: "Backend API is running",
    data: { status: "ok", timestamp: new Date().toISOString() }
  });
});

// 1.2 Daftar Menu & Manajemen Menu
router.get("/menus", async (_req, res) => {
  try {
    const data = await getMenus();
    res.json({ success: true, message: "Daftar menu berhasil diambil", data });
  } catch (e) {
    sendInternalError(res, e);
  }
});

router.get("/recipes", requireAdminAuth, async (_req, res) => {
  try {
    const data = await getRecipes();
    res.json({ success: true, message: "Resep menu berhasil diambil", data });
  } catch (e) {
    sendInternalError(res, e);
  }
});

router.post("/menus", requireAdminAuth, async (req, res) => {
  try {
    const { name, category = "Makanan", price, description = "", image_url = "", is_active = true, recipes = [] } = req.body || {};
    const cleanName = String(name || "").trim();
    const numPrice = Number(price);
    if (cleanName.length < 2) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Nama menu minimal 2 karakter", details: [] } });
    }
    if (!Number.isFinite(numPrice) || numPrice <= 0 || numPrice > 10000000) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Harga menu harus lebih dari 0 dan maksimal Rp10.000.000", details: [] } });
    }
    const created = await createMenu({
      name: cleanName,
      category,
      price: numPrice,
      description,
      image_url,
      is_active,
      recipes
    });
    return res.status(201).json({ success: true, message: `Menu '${created.name}' berhasil ditambahkan`, data: created });
  } catch (e) {
    return sendInternalError(res, e);
  }
});

router.patch("/menus/:id", requireAdminAuth, async (req, res) => {
  try {
    const menuId = parsePositiveIntId(req.params.id);
    if (!menuId) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "ID menu tidak valid", details: [] } });
    }
    const body = req.body || {};
    const patch = {};
    if (body.name !== undefined) {
      if (String(body.name).trim().length < 2) {
        return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Nama menu minimal 2 karakter", details: [] } });
      }
      patch.name = String(body.name).trim();
    }
    if (body.price !== undefined) {
      const p = Number(body.price);
      if (!Number.isFinite(p) || p <= 0 || p > 10000000) {
        return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Harga menu harus lebih dari 0 dan maksimal Rp10.000.000", details: [] } });
      }
      patch.price = p;
    }
    if (body.category !== undefined) patch.category = String(body.category || "Makanan").trim() || "Makanan";
    if (body.description !== undefined) patch.description = String(body.description ?? "").trim();
    if (body.image_url !== undefined) patch.image_url = String(body.image_url ?? "").trim();
    if (body.is_active !== undefined) patch.is_active = Boolean(body.is_active);
    if (Array.isArray(body.recipes)) patch.recipes = body.recipes;

    const result = await updateMenu(menuId, patch);
    if (result.notFound) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Menu tidak ditemukan", details: [] } });
    }
    return res.json({ success: true, message: `Menu '${result.menu.name}' berhasil diperbarui`, data: result.menu });
  } catch (e) {
    return sendInternalError(res, e);
  }
});

router.delete("/menus/:id", requireAdminAuth, async (req, res) => {
  try {
    const menuId = parsePositiveIntId(req.params.id);
    if (!menuId) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "ID menu tidak valid", details: [] } });
    }
    const result = await deleteMenu(menuId);
    if (result.notFound) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Menu tidak ditemukan", details: [] } });
    }
    return res.json({ success: true, message: `Menu '${result.deleted.name}' berhasil dihapus`, data: result.deleted });
  } catch (e) {
    return sendInternalError(res, e);
  }
});

router.post("/uploads/menu-photo", requireAdminAuth, upload.single("photo"), (req, res) => {
  try {
    const saved = saveUploadedImage(req.file, "menus", "menu");
    if (saved.status) {
      return res.status(saved.status).json({ success: false, error: { code: saved.code, message: saved.message, details: [] } });
    }
    return res.status(201).json({ success: true, message: "Foto menu berhasil diunggah", data: { image_url: saved.image_url } });
  } catch (e) {
    return sendInternalError(res, e);
  }
});

router.post("/menus/:id/photo", requireAdminAuth, upload.single("photo"), async (req, res) => {
  try {
    const menuId = parsePositiveIntId(req.params.id);
    if (!menuId) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "ID menu tidak valid", details: [] } });
    }
    const saved = saveUploadedImage(req.file, "menus", "menu");
    if (saved.status) {
      return res.status(saved.status).json({ success: false, error: { code: saved.code, message: saved.message, details: [] } });
    }
    const result = await updateMenu(menuId, { image_url: saved.image_url });
    if (result.notFound) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Menu tidak ditemukan", details: [] } });
    }
    return res.json({ success: true, message: `Foto menu '${result.menu.name}' berhasil diperbarui`, data: result.menu });
  } catch (e) {
    return sendInternalError(res, e);
  }
});

// 1.2B Iklan & Promo Katalog (Publik aktif + Admin CRUD)
router.get("/promos", async (_req, res) => {
  try {
    const data = await getPromos({ activeOnly: true });
    res.json({ success: true, message: "Daftar promo aktif berhasil diambil", data });
  } catch (e) {
    sendInternalError(res, e);
  }
});

router.get("/promos/admin", requireAdminAuth, async (_req, res) => {
  try {
    const data = await getPromos({ activeOnly: false });
    res.json({ success: true, message: "Seluruh promo & iklan berhasil diambil", data });
  } catch (e) {
    sendInternalError(res, e);
  }
});

router.post("/promos", requireAdminAuth, async (req, res) => {
  try {
    const body = req.body || {};
    const cleanTitle = String(body.title || "").trim();
    if (cleanTitle.length < 3) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Judul iklan/promo minimal 3 karakter", details: [] } });
    }
    const pct = body.discount_percent !== undefined ? Number(body.discount_percent) : 0;
    if (!Number.isFinite(pct) || pct < 0 || pct > 90) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Diskon promo harus antara 0% sampai 90%", details: [] } });
    }
    const created = await createPromo(body);
    return res.status(201).json({ success: true, message: `Promo '${created.title}' berhasil dibuat`, data: created });
  } catch (e) {
    return sendInternalError(res, e);
  }
});

router.patch("/promos/:id", requireAdminAuth, async (req, res) => {
  try {
    const promoId = parsePositiveIntId(req.params.id);
    if (!promoId) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "ID promo tidak valid", details: [] } });
    }
    const body = req.body || {};
    if (body.title !== undefined && String(body.title).trim().length < 3) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Judul iklan/promo minimal 3 karakter", details: [] } });
    }
    if (body.discount_percent !== undefined) {
      const pct = Number(body.discount_percent);
      if (!Number.isFinite(pct) || pct < 0 || pct > 90) {
        return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Diskon promo harus antara 0% sampai 90%", details: [] } });
      }
    }
    const result = await updatePromo(promoId, body);
    if (result.notFound) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Promo tidak ditemukan", details: [] } });
    }
    return res.json({ success: true, message: `Promo '${result.promo.title}' berhasil diperbarui`, data: result.promo });
  } catch (e) {
    return sendInternalError(res, e);
  }
});

router.delete("/promos/:id", requireAdminAuth, async (req, res) => {
  try {
    const promoId = parsePositiveIntId(req.params.id);
    if (!promoId) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "ID promo tidak valid", details: [] } });
    }
    const result = await deletePromo(promoId);
    if (result.notFound) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Promo tidak ditemukan", details: [] } });
    }
    return res.json({ success: true, message: `Promo '${result.deleted.title}' berhasil dihapus`, data: result.deleted });
  } catch (e) {
    return sendInternalError(res, e);
  }
});

router.post("/uploads/promo-photo", requireAdminAuth, upload.single("photo"), (req, res) => {
  try {
    const saved = saveUploadedImage(req.file, "promos", "promo");
    if (saved.status) {
      return res.status(saved.status).json({ success: false, error: { code: saved.code, message: saved.message, details: [] } });
    }
    return res.status(201).json({ success: true, message: "Foto banner promo berhasil diunggah", data: { image_url: saved.image_url } });
  } catch (e) {
    return sendInternalError(res, e);
  }
});

router.post("/promos/:id/photo", requireAdminAuth, upload.single("photo"), async (req, res) => {
  try {
    const promoId = parsePositiveIntId(req.params.id);
    if (!promoId) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "ID promo tidak valid", details: [] } });
    }
    const saved = saveUploadedImage(req.file, "promos", "promo");
    if (saved.status) {
      return res.status(saved.status).json({ success: false, error: { code: saved.code, message: saved.message, details: [] } });
    }
    const result = await updatePromo(promoId, { image_url: saved.image_url });
    if (result.notFound) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Promo tidak ditemukan", details: [] } });
    }
    return res.json({ success: true, message: `Banner foto promo '${result.promo.title}' diperbarui`, data: result.promo });
  } catch (e) {
    return sendInternalError(res, e);
  }
});

// 1.3 Pesanan Online & Lokasi Warung (Publik — Katalog Pelanggan tanpa wajib akun)
router.get("/store/location", (req, res) => {
  const lat = req.query.lat;
  const lng = req.query.lng;
  const quote = lat !== undefined && lng !== undefined ? computeDeliveryQuote(lat, lng) : null;
  return res.json({
    success: true,
    message: "Informasi lokasi dan pengiriman warung berhasil diambil",
    data: {
      ...STORE_INFO,
      quote
    }
  });
});

router.post("/uploads/payment-proof", upload.single("photo"), (req, res) => {
  try {
    const saved = saveUploadedImage(req.file, "payments", "proof");
    if (saved.status) {
      return res.status(saved.status).json({
        success: false,
        error: { code: saved.code, message: saved.message, details: [] }
      });
    }
    return res.status(201).json({
      success: true,
      message: "Bukti pembayaran berhasil diunggah",
      data: { image_url: saved.image_url }
    });
  } catch (e) {
    return sendInternalError(res, e);
  }
});

router.post("/orders", async (req, res) => {
  try {
    const body = req.body || {};
    const {
      customer_name = "Pelanggan",
      customer_phone = "",
      notes = "",
      items = [],
      fulfillment_type = "pickup_now",
      scheduled_date = "",
      scheduled_time = "",
      delivery_address = "",
      buyer_lat = null,
      buyer_lng = null,
      payment_method = null,
      payment_proof_url = ""
    } = body;

    const allowedModes = ["pickup_now", "scheduled_pickup", "delivery"];
    const mode = allowedModes.includes(String(fulfillment_type)) ? String(fulfillment_type) : "pickup_now";
    const requiresPrepayment = mode === "delivery" || mode === "scheduled_pickup";

    let normPhone = "";
    if (customer_phone) {
      if (!isValidIndonesianPhone(customer_phone)) {
        return res.status(400).json({
          success: false,
          error: { code: "VALIDATION_ERROR", message: "Nomor WhatsApp tidak valid (gunakan format 08... atau 628...).", details: [] }
        });
      }
      normPhone = normalizePhoneNumber(customer_phone);
    }

    let scheduledAtText = "";
    let deliveryQuote = null;
    let cleanAddress = String(delivery_address || "").trim();
    let finalLat = null;
    let finalLng = null;

    if (requiresPrepayment) {
      if (!normPhone) {
        return res.status(400).json({
          success: false,
          error: { code: "PHONE_REQUIRED", message: "Nomor WhatsApp aktif wajib diisi untuk pesanan antar atau ambil terjadwal.", details: [] }
        });
      }
      const pendingByPhone = await countActiveUnverifiedOrdersByPhone(normPhone);
      if (pendingByPhone >= 3) {
        return res.status(429).json({
          success: false,
          error: {
            code: "RATE_LIMITED",
            message: "Maksimal 3 pesanan aktif yang menunggu verifikasi bayar untuk nomor WA ini. Selesaikan/konfirmasi pesanan sebelumnya terlebih dahulu.",
            details: []
          }
        });
      }

      if (!["qris", "transfer"].includes(String(payment_method || "").toLowerCase())) {
        return res.status(400).json({
          success: false,
          error: {
            code: "PAYMENT_REQUIRED",
            message: "Pesanan Diantar dan Ambil Terjadwal wajib membayar di muka via QRIS atau Transfer Bank.",
            details: []
          }
        });
      }

      const proofStr = String(payment_proof_url || "").trim();
      const safeProofFile = proofStr.startsWith("/uploads/payments/") && !proofStr.includes("..")
        ? path.join(UPLOADS_ROOT_DIR, "payments", path.basename(proofStr))
        : "";
      if (!safeProofFile || !fs.existsSync(safeProofFile)) {
        return res.status(400).json({
          success: false,
          error: {
            code: "PAYMENT_PROOF_REQUIRED",
            message: "Wajib mengunggah foto/screenshot bukti pembayaran QRIS atau Transfer sebelum mengirim pesanan.",
            details: []
          }
        });
      }
    }

    if (mode === "scheduled_pickup" || (mode === "delivery" && (scheduled_date || scheduled_time))) {
      const sched = validateScheduledPickup(scheduled_date, scheduled_time);
      if (!sched.valid) {
        return res.status(400).json({
          success: false,
          error: { code: "INVALID_SCHEDULE", message: sched.message, details: [] }
        });
      }
      scheduledAtText = sched.scheduled_at;
    }

    if (mode === "delivery") {
      const hasCoords = buyer_lat !== null && buyer_lat !== undefined && buyer_lng !== null && buyer_lng !== undefined;
      if (hasCoords) {
        if (!isValidCoordinates(buyer_lat, buyer_lng)) {
          return res.status(400).json({
            success: false,
            error: { code: "INVALID_LOCATION", message: "Koordinat GPS pembeli tidak valid.", details: [] }
          });
        }
        finalLat = Number(buyer_lat);
        finalLng = Number(buyer_lng);
        deliveryQuote = computeDeliveryQuote(finalLat, finalLng);
        if (!cleanAddress) {
          cleanAddress = `Pin Peta GPS (${finalLat.toFixed(5)}, ${finalLng.toFixed(5)})`;
        }
      } else if (cleanAddress.length < 10) {
        return res.status(400).json({
          success: false,
          error: {
            code: "LOCATION_REQUIRED",
            message: "Untuk pengantaran, cek GPS / pasang pin di peta atau isi alamat lengkap minimal 10 karakter.",
            details: []
          }
        });
      }
    }

    const resolved = await resolveAndCheckOrderItems(
      items,
      "Item pesanan tidak boleh kosong",
      "Kuantitas pesanan harus bilangan bulat 1-1000"
    );
    if (resolved.status) {
      return res.status(resolved.status).json({
        success: false,
        error: { code: resolved.code, message: resolved.message, details: resolved.details || [] }
      });
    }
    const { resolvedItems, totalAmount: itemsSubtotal } = resolved;
    const deliveryFee = deliveryQuote?.delivery_fee || 0;
    const totalAmount = itemsSubtotal + deliveryFee;
    const cleanPayMethod = payment_method ? String(payment_method).toLowerCase() : null;
    const proofClean = String(payment_proof_url || "").trim();
    const paymentStatus = proofClean ? "Menunggu Verifikasi" : "Belum Bayar";
    const pickupPin = generatePickupPin();

    const newOrder = await createOrder({
      customer_name: String(customer_name).trim() || "Pelanggan",
      customer_phone: normPhone,
      notes: String(notes).trim(),
      itemsResolved: resolvedItems,
      fulfillment_type: mode,
      scheduled_at: scheduledAtText,
      delivery_address: cleanAddress,
      buyer_lat: finalLat,
      buyer_lng: finalLng,
      distance_km: deliveryQuote?.distance_km ?? null,
      delivery_fee: deliveryFee,
      payment_method: cleanPayMethod,
      payment_status: paymentStatus,
      payment_proof_url: proofClean,
      pickup_pin: pickupPin
    });

    const itemLines = resolvedItems.map((i) => `- ${i.menu_name} x${i.quantity} (Rp${i.subtotal.toLocaleString("id-ID")})`).join("\n");
    const modeLabel =
      mode === "delivery"
        ? `Diantar ke Lokasi${deliveryQuote ? ` (${deliveryQuote.distance_km} km)` : ""}${scheduledAtText ? ` • Jadwal ${scheduledAtText}` : ""}`
        : mode === "scheduled_pickup"
          ? `Ambil Sendiri Terjadwal (${scheduledAtText})`
          : "Ambil Langsung / Makan di Tempat";

    const waText = [
      `Halo Samudera Jaya, saya ingin memesan:`,
      `Kode: ${newOrder.order_code}`,
      `PIN Pengaman: ${pickupPin}`,
      `Nama: ${newOrder.customer_name}`,
      normPhone ? `No. WA: +${normPhone}` : null,
      `Mode: ${modeLabel}`,
      mode === "delivery" && cleanAddress ? `Alamat: ${cleanAddress}` : null,
      mode === "delivery" && finalLat !== null ? `Pin Google Maps: https://maps.google.com/?q=${finalLat},${finalLng}` : null,
      ``,
      itemLines,
      deliveryFee > 0 ? `Ongkir Estimasi: Rp${deliveryFee.toLocaleString("id-ID")}` : null,
      `Total: Rp${totalAmount.toLocaleString("id-ID")}`,
      cleanPayMethod ? `Metode Bayar: ${cleanPayMethod.toUpperCase()} (${paymentStatus})` : null,
      newOrder.notes ? `Catatan: ${newOrder.notes}` : null
    ].filter(Boolean).join("\n");
    const whatsapp_url = `https://wa.me/${getOwnerWa()}?text=${encodeURIComponent(waText)}`;

    return res.status(201).json({
      success: true,
      message: "Pesanan masuk ke antrean kasir",
      data: {
        order_id: newOrder.order_id,
        order_code: newOrder.order_code,
        pickup_pin: newOrder.pickup_pin,
        customer_name: newOrder.customer_name,
        customer_phone: newOrder.customer_phone,
        fulfillment_type: newOrder.fulfillment_type,
        scheduled_at: newOrder.scheduled_at,
        delivery_address: newOrder.delivery_address,
        buyer_lat: newOrder.buyer_lat,
        buyer_lng: newOrder.buyer_lng,
        distance_km: newOrder.distance_km,
        delivery_fee: newOrder.delivery_fee,
        payment_method: newOrder.payment_method,
        payment_status: newOrder.payment_status,
        payment_proof_url: newOrder.payment_proof_url,
        notes: newOrder.notes,
        items: newOrder.items,
        status: newOrder.status,
        total_amount: newOrder.total_amount,
        whatsapp_url,
        created_at: newOrder.created_at
      }
    });
  } catch (e) {
    return sendInternalError(res, e);
  }
});

// 1.3B Cek Nota Pembelian & Batalkan Pesanan Salah Oleh Pembeli (berbasis Kode + PIN Pengaman, tanpa akun)
router.post("/orders/lookup", async (req, res) => {
  try {
    const { order_code = "", pickup_pin = "" } = req.body || {};
    const found = await getOrderByCodeAndPin(order_code, pickup_pin);
    if (!found) {
      return res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Kode pesanan atau PIN pengaman tidak cocok.", details: [] }
      });
    }
    const itemLines = (found.items || []).map((i) => `- ${i.menu_name} x${i.quantity} (Rp${Number(i.subtotal).toLocaleString("id-ID")})`).join("\n");
    const waText = [
      `Halo Samudera Jaya, cek status pesanan:`,
      `Kode: ${found.order_code} (PIN ${found.pickup_pin})`,
      `Nama: ${found.customer_name}`,
      itemLines,
      `Total: Rp${Number(found.total_amount).toLocaleString("id-ID")} (${found.status})`
    ].filter(Boolean).join("\n");
    return res.json({
      success: true,
      message: "Data nota pesanan ditemukan",
      data: {
        ...found,
        whatsapp_url: `https://wa.me/${getOwnerWa()}?text=${encodeURIComponent(waText)}`
      }
    });
  } catch (e) {
    return sendInternalError(res, e);
  }
});

router.post("/orders/cancel-by-buyer", async (req, res) => {
  try {
    const { order_code = "", pickup_pin = "", reason = "" } = req.body || {};
    const result = await cancelOrderByBuyer(order_code, pickup_pin, String(reason || "").trim());
    if (result.notFound) {
      return res.status(404).json({
        success: false,
        error: { code: "INVALID_PIN_OR_CODE", message: "Kode pesanan atau PIN pengaman tidak valid.", details: [] }
      });
    }
    if (result.alreadyCompleted) {
      return res.status(400).json({
        success: false,
        error: { code: "ALREADY_COMPLETED", message: "Pesanan sudah selesai diproses warung, tidak dapat dibatalkan.", details: [] }
      });
    }
    if (result.alreadyCancelled) {
      return res.status(400).json({
        success: false,
        error: { code: "ALREADY_CANCELLED", message: "Pesanan sudah dibatalkan sebelumnya.", details: [] }
      });
    }
    if (result.paymentAlreadyApproved) {
      return res.status(400).json({
        success: false,
        error: { code: "PAYMENT_ALREADY_VERIFIED", message: "Pembayaran sudah diverifikasi Lunas oleh kasir. Hubungi WhatsApp warung untuk revisi.", details: [] }
      });
    }
    return res.json({
      success: true,
      message: `Pesanan ${result.order.order_code} berhasil dibatalkan untuk revisi.`,
      data: result.order
    });
  } catch (e) {
    return sendInternalError(res, e);
  }
});

// 1.4 Daftar Pesanan (Admin)
router.get("/orders", requireAdminAuth, async (req, res) => {
  try {
    const { status } = req.query;
    const data = await getOrders(status);
    res.json({ success: true, message: "Daftar pesanan berhasil diambil", data });
  } catch (e) {
    sendInternalError(res, e);
  }
});

// 1.4B Verifikasi atau tolak bukti pembayaran pesanan online (Admin)
router.patch("/orders/:id/payment", requireAdminAuth, async (req, res) => {
  try {
    const orderId = parsePositiveIntId(req.params.id);
    if (!orderId) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "ID pesanan tidak valid", details: [] } });
    }
    const action = String(req.body?.action || "").trim().toLowerCase();
    const reason = String(req.body?.reason || "").trim();
    if (!["approve", "reject"].includes(action)) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Aksi pembayaran harus 'approve' atau 'reject'", details: [] } });
    }
    const result = await verifyOrderPayment(orderId, action, reason);
    if (result.notFound) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Pesanan tidak ditemukan", details: [] } });
    }
    if (result.alreadyCompleted) {
      return res.status(400).json({ success: false, error: { code: "ALREADY_COMPLETED", message: "Pesanan sudah berstatus Selesai", details: [] } });
    }
    if (result.alreadyCancelled) {
      return res.status(400).json({ success: false, error: { code: "ALREADY_CANCELLED", message: "Pesanan sudah dibatalkan", details: [] } });
    }
    return res.json({
      success: true,
      message: action === "approve"
        ? `Pembayaran pesanan #${orderId} terverifikasi LUNAS.`
        : `Pembayaran pesanan #${orderId} ditolak dan pesanan dibatalkan.`,
      data: result.order
    });
  } catch (e) {
    return sendInternalError(res, e);
  }
});

// 1.5 Update status pesanan (Admin)
router.patch("/orders/:id/status", requireAdminAuth, async (req, res) => {
  try {
    const orderId = parsePositiveIntId(req.params.id);
    if (!orderId) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "ID pesanan tidak valid", details: [] } });
    }
    const { status } = req.body || {};
    if (!["Selesai", "Dibatalkan"].includes(status)) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Status harus 'Selesai' atau 'Dibatalkan'", details: [] } });
    }
    const result = await completeOrder(orderId, status);
    if (result.notFound) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Pesanan tidak ditemukan", details: [] } });
    }
    if (result.alreadyCompleted) {
      return res.status(400).json({ success: false, error: { code: "ALREADY_COMPLETED", message: "Pesanan sudah berstatus Selesai", details: [] } });
    }
    if (result.paymentUnverified) {
      return res.status(400).json({
        success: false,
        error: {
          code: "PAYMENT_NOT_VERIFIED",
          message: "Verifikasi pembayaran pembeli hingga LUNAS terlebih dahulu sebelum menyelesaikan pesanan antar/terjadwal.",
          details: []
        }
      });
    }
    const order = result.order;
    const deductionResult = result.deduction;
    return res.json({
      success: true,
      message: status === "Selesai" ? "Pesanan selesai dan stok bahan baku berhasil dipotong" : "Pesanan dibatalkan",
      data: {
        order_id: order.order_id || order.id,
        status: order.status,
        payment_status: order.payment_status,
        total_amount: Number(order.total_amount),
        ...deductionResult
      }
    });
  } catch (e) {
    return sendInternalError(res, e);
  }
});

// 1.6 Transaksi offline (Admin)
router.post("/transactions/offline", requireAdminAuth, async (req, res) => {
  try {
    const { payment_method = "tunai", notes = "", items = [] } = req.body || {};
    const resolved = await resolveAndCheckOrderItems(
      items,
      "Item transaksi tidak boleh kosong",
      "Kuantitas transaksi harus bilangan bulat 1-1000"
    );
    if (resolved.status) {
      return res.status(resolved.status).json({
        success: false,
        error: { code: resolved.code, message: resolved.message, details: resolved.details || [] }
      });
    }

    const { order, deduction } = await createOfflineTransaction({
      payment_method: String(payment_method).trim() || "tunai",
      notes: String(notes).trim(),
      itemsResolved: resolved.resolvedItems
    });

    return res.status(201).json({
      success: true,
      message: "Transaksi offline berhasil disimpan dan stok diperbarui",
      data: {
        order_id: order.order_id,
        order_code: order.order_code,
        channel: order.channel,
        status: order.status,
        total_amount: order.total_amount,
        ...deduction
      }
    });
  } catch (e) {
    return sendInternalError(res, e);
  }
});

// 1.7 Ingredients & Stock Logs (Admin)
router.get("/ingredients", requireAdminAuth, async (_req, res) => {
  try {
    const data = await getIngredients();
    res.json({ success: true, message: "Data inventaris berhasil diambil", data });
  } catch (e) {
    sendInternalError(res, e);
  }
});

router.get("/ingredients/logs", requireAdminAuth, async (req, res) => {
  try {
    const limit = req.query.limit ? Number(req.query.limit) : 50;
    const data = await getStockLogs(limit);
    res.json({ success: true, message: "Riwayat mutasi stok berhasil diambil", data });
  } catch (e) {
    sendInternalError(res, e);
  }
});

// 1.8 Restock (Admin)
router.post("/ingredients/restock", requireAdminAuth, async (req, res) => {
  try {
    const { source = "manual_form", notes = "", items = [], restock_date } = req.body || {};
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Daftar bahan restock tidak boleh kosong", details: [] } });
    }
    let cleanRestockDate;
    if (restock_date !== undefined && restock_date !== null && String(restock_date).trim() !== "") {
      const dateStr = String(restock_date).trim();
      const check = filterOrdersByDateRange([], { startDate: dateStr });
      if (!check.valid) {
        return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Format tanggal nota tidak valid (gunakan YYYY-MM-DD)", details: [] } });
      }
      cleanRestockDate = dateStr;
    }
    for (const item of items) {
      const qty = Number(item.quantity);
      if (!Number.isFinite(qty) || qty <= 0 || qty > 1000000) {
        return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Kuantitas restock harus lebih dari 0 dan dalam batas wajar", details: [] } });
      }
    }
    const result = await restockIngredients({ source, notes, items, restockDate: cleanRestockDate });
    if (result.notFound) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Bahan baku tidak ditemukan", details: [] } });
    }
    return res.json({ success: true, message: "Stok bahan baku berhasil ditambahkan", data: { updated_items: result.updated_items } });
  } catch (e) {
    return sendInternalError(res, e);
  }
});

// 1.9 Adjust (Admin)
router.patch("/ingredients/:id/adjust", requireAdminAuth, async (req, res) => {
  try {
    const ingId = parsePositiveIntId(req.params.id);
    if (!ingId) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "ID bahan baku tidak valid", details: [] } });
    }
    const { new_stock, reason } = req.body || {};
    const parsedStock = Number(new_stock);
    if (!Number.isFinite(parsedStock) || parsedStock < 0 || parsedStock > 1000000) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Stok baru harus bernilai >= 0 dan dalam batas wajar", details: [] } });
    }
    if (!reason || String(reason).trim().length < 3) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Alasan penyesuaian stok wajib diisi (min. 3 karakter)", details: [] } });
    }
    const result = await adjustIngredient(ingId, parsedStock, String(reason).trim());
    if (result.notFound) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Bahan baku tidak ditemukan", details: [] } });
    }
    return res.json({
      success: true,
      message: "Penyesuaian stok berhasil dicatat",
      data: {
        ingredient_id: ingId,
        previous_stock: result.previous_stock,
        new_stock: result.new_stock,
        reason: String(reason).trim()
      }
    });
  } catch (e) {
    return sendInternalError(res, e);
  }
});

// 1.10 Analytics (Data Science & Data-Driven ROP) (Admin)
router.get("/analytics/summary", requireAdminAuth, async (req, res) => {
  try {
    const startDate = req.query.start_date ? String(req.query.start_date).trim() : undefined;
    const endDate = req.query.end_date ? String(req.query.end_date).trim() : undefined;
    if (startDate || endDate) {
      const rangeCheck = filterOrdersByDateRange([], { startDate, endDate });
      if (!rangeCheck.valid) {
        return res.status(400).json({
          success: false,
          error: { code: "VALIDATION_ERROR", message: rangeCheck.message, details: [] }
        });
      }
    }
    const daysCheck = parseDaysParam(req.query.days);
    if (!daysCheck.valid) {
      return res.status(400).json({
        success: false,
        error: { code: "VALIDATION_ERROR", message: daysCheck.message, details: [] }
      });
    }
    const data = await getAnalyticsSummary({ days: daysCheck.days, startDate, endDate });
    return res.json({ success: true, message: "Data analitik berhasil diambil", data });
  } catch (e) {
    return sendInternalError(res, e);
  }
});

router.get("/analytics/historical-baseline", requireAdminAuth, (_req, res) => {
  res.json({
    success: true,
    message: "Ringkasan baseline historis catatan penjualan UMKM berhasil diambil",
    data: HISTORICAL_OCR_BASELINE
  });
});

// 1.11 Export CSV & PDF (Admin)
router.get("/reports/sales/export", requireAdminAuth, async (req, res) => {
  try {
    const format = String(req.query.format || "csv").trim().toLowerCase();
    if (!["csv", "pdf"].includes(format)) {
      return res.status(400).json({
        success: false,
        error: { code: "VALIDATION_ERROR", message: "Format ekspor harus 'csv' atau 'pdf'", details: [] }
      });
    }

    const startDate = req.query.start_date ? String(req.query.start_date).trim() : undefined;
    const endDate = req.query.end_date ? String(req.query.end_date).trim() : undefined;
    const exportResult = await getSalesExportRows({ startDate, endDate });
    if (!exportResult.valid) {
      return res.status(400).json({
        success: false,
        error: { code: "VALIDATION_ERROR", message: exportResult.message, details: [] }
      });
    }

    const completedOrders = exportResult.orders;
    if (format === "pdf") {
      const pdfBuffer = buildSalesReportPdf(completedOrders, { startDate, endDate });
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", 'attachment; filename="laporan-penjualan-samudera-jaya.pdf"');
      return res.send(pdfBuffer);
    }

    const csvContent = buildSalesCsv(completedOrders);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="laporan-penjualan-samudera-jaya.csv"');
    return res.send(csvContent);
  } catch (e) {
    return sendInternalError(res, e);
  }
});

const SUPPORTED_EXPORT_TYPES = ["sales", "analytics", "menus", "promos", "low_stock", "inventory", "stock_logs", "ai_logs"];

router.get("/reports/export", requireAdminAuth, async (req, res) => {
  try {
    const type = String(req.query.type || "sales").trim().toLowerCase();
    const format = String(req.query.format || "pdf").trim().toLowerCase();
    if (!SUPPORTED_EXPORT_TYPES.includes(type)) {
      return res.status(400).json({
        success: false,
        error: { code: "VALIDATION_ERROR", message: `Tipe laporan harus salah satu dari: ${SUPPORTED_EXPORT_TYPES.join(", ")}`, details: [] }
      });
    }
    if (!["csv", "pdf"].includes(format)) {
      return res.status(400).json({
        success: false,
        error: { code: "VALIDATION_ERROR", message: "Format ekspor harus 'csv' atau 'pdf'", details: [] }
      });
    }

    const startDate = req.query.start_date ? String(req.query.start_date).trim() : undefined;
    const endDate = req.query.end_date ? String(req.query.end_date).trim() : undefined;
    const daysCheck = parseDaysParam(req.query.days);
    if (!daysCheck.valid) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: daysCheck.message, details: [] } });
    }
    if (startDate || endDate) {
      const rangeCheck = filterOrdersByDateRange([], { startDate, endDate });
      if (!rangeCheck.valid) {
        return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: rangeCheck.message, details: [] } });
      }
    }

    let payloadBufferOrText;
    if (type === "sales") {
      const exportResult = await getSalesExportRows({ startDate, endDate });
      if (!exportResult.valid) {
        return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: exportResult.message, details: [] } });
      }
      payloadBufferOrText =
        format === "pdf"
          ? buildSalesReportPdf(exportResult.orders, { startDate, endDate })
          : buildSalesCsv(exportResult.orders);
    } else if (type === "analytics") {
      const summary = await getAnalyticsSummary({ days: daysCheck.days, startDate, endDate });
      payloadBufferOrText = format === "pdf" ? buildAnalyticsReportPdf(summary) : buildAnalyticsCsv(summary);
    } else if (type === "menus") {
      const menus = await getMenus();
      payloadBufferOrText = format === "pdf" ? buildMenusReportPdf(menus) : buildMenusCsv(menus);
    } else if (type === "promos") {
      const promos = await getPromos({ activeOnly: false });
      payloadBufferOrText = format === "pdf" ? buildPromosReportPdf(promos) : buildPromosCsv(promos);
    } else if (type === "low_stock" || type === "inventory") {
      const [ingredients, summary] = await Promise.all([
        getIngredients(),
        getAnalyticsSummary({ days: daysCheck.days, startDate, endDate })
      ]);
      const opts = { onlyLowStock: type === "low_stock", recommendations: summary.restock_recommendations || [] };
      payloadBufferOrText =
        format === "pdf" ? buildInventoryReportPdf(ingredients, opts) : buildInventoryCsv(ingredients, opts);
    } else if (type === "stock_logs") {
      const logs = await getStockLogs(200);
      payloadBufferOrText = format === "pdf" ? buildStockLogsReportPdf(logs) : buildStockLogsCsv(logs);
    } else if (type === "ai_logs") {
      let aiLogs = [];
      try {
        const r = await fetch(`${getAiServiceUrl()}/api/v1/ai/logs?limit=200`, { signal: AbortSignal.timeout(5000) });
        if (r.ok) {
          const json = await r.json();
          aiLogs = json?.data?.logs || [];
        }
      } catch {
        aiLogs = [];
      }
      payloadBufferOrText = format === "pdf" ? buildAiLogsReportPdf(aiLogs) : buildAiLogsCsv(aiLogs);
    }

    const safeSlug = type.replace(/_/g, "-");
    const ext = format === "pdf" ? "pdf" : "csv";
    res.setHeader("Content-Type", format === "pdf" ? "application/pdf" : "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="laporan-${safeSlug}-samudera-jaya.${ext}"`);
    return res.send(payloadBufferOrText);
  } catch (e) {
    return sendInternalError(res, e);
  }
});

// 1.12 Auth (Publik)
router.post("/auth/login", (req, res) => {
  const { username = "", password = "" } = req.body || {};
  const validUser = process.env.ADMIN_USERNAME || "admin";
  const validPass = process.env.ADMIN_PASSWORD || "samudera2026";
  if (username.trim() !== validUser || password !== validPass) {
    return res.status(401).json({ success: false, error: { code: "INVALID_CREDENTIALS", message: "Username atau password salah", details: [] } });
  }
  const user = { username: validUser, role: "owner" };
  const token = issueAdminToken(user);
  return res.json({ success: true, message: "Login berhasil", data: { token, user } });
});

// 2. Proxy ke FastAPI AI Service (Side Quest Playbook) (Admin)
router.get("/ai/health", requireAdminAuth, async (_req, res) => {
  try {
    const r = await fetch(`${getAiServiceUrl()}/api/v1/ai/health`, {
      signal: AbortSignal.timeout(5000)
    });
    const text = await r.text();
    let json; try { json = JSON.parse(text); } catch { json = { raw: text }; }
    res.status(r.status).json(json);
  } catch (e) {
    const isTimeout = e?.name === "TimeoutError" || e?.name === "AbortError";
    res.status(isTimeout ? 504 : 502).json({
      success: false,
      error: { code: "AI_SERVICE_UNAVAILABLE", message: e.message, details: [] }
    });
  }
});

router.post("/ai/restock-parse", requireAdminAuth, upload.single("image"), async (req, res) => {
  try {
    const contentType = req.headers["content-type"] || "";
    let fetchOptions;
    if (contentType.includes("multipart/form-data")) {
      const form = new FormData();
      if (req.file) {
        const blob = new Blob([req.file.buffer], { type: req.file.mimetype });
        form.append("image", blob, req.file.originalname || "nota.jpg");
      }
      const inputType = req.body?.input_type || (req.file ? "image" : "text");
      form.append("input_type", inputType);
      if (req.body?.text) form.append("text", req.body.text);
      fetchOptions = { method: "POST", body: form, signal: AbortSignal.timeout(55000) };
    } else {
      fetchOptions = {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req.body || {}),
        signal: AbortSignal.timeout(55000)
      };
    }
    const r = await fetch(`${getAiServiceUrl()}/api/v1/ai/restock-parse`, fetchOptions);
    const text = await r.text();
    let json; try { json = JSON.parse(text); } catch { json = { raw: text }; }
    res.status(r.status).json(json);
  } catch (e) {
    const isTimeout = e?.name === "TimeoutError" || e?.name === "AbortError";
    res.status(isTimeout ? 504 : 502).json({
      success: false,
      error: { code: "AI_SERVICE_UNAVAILABLE", message: `Gagal menghubungi AI service: ${e.message}`, details: [] }
    });
  }
});

router.post("/ai/transcribe", requireAdminAuth, upload.single("audio"), async (req, res) => {
  try {
    const form = new FormData();
    if (req.file) {
      const blob = new Blob([req.file.buffer], { type: req.file.mimetype });
      form.append("audio", blob, req.file.originalname || "voice.webm");
    }
    const r = await fetch(`${getAiServiceUrl()}/api/v1/ai/transcribe`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(45000)
    });
    const text = await r.text();
    let json; try { json = JSON.parse(text); } catch { json = { raw: text }; }
    res.status(r.status).json(json);
  } catch (e) {
    const isTimeout = e?.name === "TimeoutError" || e?.name === "AbortError";
    res.status(isTimeout ? 504 : 502).json({
      success: false,
      error: { code: "AI_SERVICE_UNAVAILABLE", message: `Gagal menghubungi layanan transkripsi AI: ${e.message}`, details: [] }
    });
  }
});

async function forwardAiRequest(res, path, fetchOptions = {}, timeoutMs = 30000) {
  try {
    const r = await fetch(`${getAiServiceUrl()}${path}`, {
      ...fetchOptions,
      signal: AbortSignal.timeout(timeoutMs)
    });
    const text = await r.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text };
    }
    res.status(r.status).json(json);
  } catch (e) {
    const isTimeout = e?.name === "TimeoutError" || e?.name === "AbortError";
    res.status(isTimeout ? 504 : 502).json({
      success: false,
      error: { code: "AI_SERVICE_UNAVAILABLE", message: `Gagal menghubungi AI service: ${e.message}`, details: [] }
    });
  }
}

router.post("/ai/chat", requireAdminAuth, upload.single("image"), async (req, res) => {
  const isMultipart = Boolean(req.file) || (req.headers["content-type"] || "").includes("multipart/form-data");
  if (isMultipart) {
    const form = new FormData();
    form.append("session_id", String(req.body?.session_id || "default"));
    form.append("message", String(req.body?.message || ""));
    if (req.body?.inventory_context !== undefined) {
      const ctxVal = typeof req.body.inventory_context === "string"
        ? req.body.inventory_context
        : JSON.stringify(req.body.inventory_context);
      form.append("inventory_context", ctxVal);
    }
    if (req.file) {
      const blob = new Blob([req.file.buffer], { type: req.file.mimetype });
      form.append("image", blob, req.file.originalname || "nota.jpg");
    }
    return forwardAiRequest(res, "/api/v1/ai/chat", { method: "POST", body: form }, 45000);
  }

  return forwardAiRequest(
    res,
    "/api/v1/ai/chat",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req.body || {})
    },
    45000
  );
});

router.get("/ai/chat/:sessionId", requireAdminAuth, async (req, res) => {
  const sid = encodeURIComponent(req.params.sessionId || "default");
  return forwardAiRequest(res, `/api/v1/ai/chat/${sid}`, { method: "GET" }, 10000);
});

router.delete("/ai/chat/:sessionId", requireAdminAuth, async (req, res) => {
  const sid = encodeURIComponent(req.params.sessionId || "default");
  return forwardAiRequest(res, `/api/v1/ai/chat/${sid}`, { method: "DELETE" }, 10000);
});

router.get("/ai/logs", requireAdminAuth, async (req, res) => {
  const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 50));
  return forwardAiRequest(res, `/api/v1/ai/logs?limit=${limit}`, { method: "GET" }, 10000);
});

router.delete("/ai/logs", requireAdminAuth, async (_req, res) => {
  return forwardAiRequest(res, "/api/v1/ai/logs", { method: "DELETE" }, 10000);
});

router.get("/ai/settings", requireAdminAuth, async (_req, res) => {
  return forwardAiRequest(res, "/api/v1/ai/settings", { method: "GET" }, 10000);
});

router.patch("/ai/settings", requireAdminAuth, async (req, res) => {
  return forwardAiRequest(
    res,
    "/api/v1/ai/settings",
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req.body || {})
    },
    10000
  );
});

router.post("/ai/settings/test", requireAdminAuth, async (_req, res) => {
  return forwardAiRequest(res, "/api/v1/ai/settings/test", { method: "POST" }, 20000);
});

export default router;
