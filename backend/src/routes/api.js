import { Router } from "express";
import multer from "multer";
import {
  getMenus,
  getIngredients,
  getOrders,
  createOrder,
  createOfflineTransaction,
  completeOrder,
  restockIngredients,
  adjustIngredient,
  getAnalyticsSummary,
  getSalesExportRows
} from "../data/store.js";
import { HISTORICAL_OCR_BASELINE } from "../data/seedData.js";
import {
  buildSalesCsv,
  buildSalesReportPdf,
  parseDaysParam
} from "../utils/ropAnalytics.js";

const router = Router();
const OWNER_WA = process.env.OWNER_WHATSAPP_NUMBER || "6281234567890";
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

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

// 1.1 Health Check
router.get("/health", (_req, res) => {
  res.json({
    success: true,
    message: "Backend API is running",
    data: { status: "ok", timestamp: new Date().toISOString() }
  });
});

// 1.2 Daftar Menu
router.get("/menus", async (_req, res) => {
  try {
    const data = await getMenus();
    res.json({ success: true, message: "Daftar menu berhasil diambil", data });
  } catch (e) {
    sendInternalError(res, e);
  }
});

// 1.3 Pesanan Online
router.post("/orders", async (req, res) => {
  try {
    const { customer_name = "Pelanggan", notes = "", items = [] } = req.body || {};
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Item pesanan tidak boleh kosong", details: [] } });
    }
    const menus = await getMenus();
    const menuMap = new Map(menus.map((m) => [m.id, m]));
    let totalAmount = 0;
    const resolvedItems = [];
    for (const item of items) {
      const qty = Number(item.quantity);
      if (!Number.isInteger(qty) || qty <= 0 || qty > 1000) {
        return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Kuantitas pesanan harus bilangan bulat 1-1000", details: [] } });
      }
      const menu = menuMap.get(Number(item.menu_id));
      if (!menu) {
        return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: `Menu ID ${item.menu_id} tidak ditemukan`, details: [] } });
      }
      const subtotal = menu.price * qty;
      totalAmount += subtotal;
      resolvedItems.push({ menu_id: menu.id, menu_name: menu.name, quantity: qty, subtotal });
    }

    const newOrder = await createOrder({
      customer_name: String(customer_name).trim() || "Pelanggan",
      notes: String(notes).trim(),
      itemsResolved: resolvedItems
    });

    const itemLines = resolvedItems.map((i) => `- ${i.menu_name} x${i.quantity} (Rp${i.subtotal.toLocaleString("id-ID")})`).join("\n");
    const waText = [
      `Halo Samudera Jaya, saya ingin memesan:`,
      `Kode: ${newOrder.order_code}`,
      `Nama: ${newOrder.customer_name}`,
      ``,
      itemLines,
      ``,
      `Total: Rp${totalAmount.toLocaleString("id-ID")}`,
      newOrder.notes ? `Catatan: ${newOrder.notes}` : null
    ].filter(Boolean).join("\n");
    const whatsapp_url = `https://wa.me/${OWNER_WA}?text=${encodeURIComponent(waText)}`;

    return res.status(201).json({
      success: true,
      message: "Pesanan masuk ke antrean kasir",
      data: {
        order_id: newOrder.order_id,
        order_code: newOrder.order_code,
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

// 1.4 Daftar Pesanan
router.get("/orders", async (req, res) => {
  try {
    const { status } = req.query;
    const data = await getOrders(status);
    res.json({ success: true, message: "Daftar pesanan berhasil diambil", data });
  } catch (e) {
    sendInternalError(res, e);
  }
});

// 1.5 Update status pesanan
router.patch("/orders/:id/status", async (req, res) => {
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
    const order = result.order;
    const deductionResult = result.deduction;
    return res.json({
      success: true,
      message: status === "Selesai" ? "Pesanan selesai dan stok bahan baku berhasil dipotong" : "Pesanan dibatalkan",
      data: {
        order_id: order.order_id || order.id,
        status: order.status,
        total_amount: Number(order.total_amount),
        ...deductionResult
      }
    });
  } catch (e) {
    return sendInternalError(res, e);
  }
});

// 1.6 Transaksi offline
router.post("/transactions/offline", async (req, res) => {
  try {
    const { payment_method = "tunai", notes = "", items = [] } = req.body || {};
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Item transaksi tidak boleh kosong", details: [] } });
    }
    const menus = await getMenus();
    const menuMap = new Map(menus.map((m) => [m.id, m]));
    const resolvedItems = [];
    for (const item of items) {
      const qty = Number(item.quantity);
      if (!Number.isInteger(qty) || qty <= 0 || qty > 1000) {
        return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Kuantitas transaksi harus bilangan bulat 1-1000", details: [] } });
      }
      const menu = menuMap.get(Number(item.menu_id));
      if (!menu) {
        return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: `Menu ID ${item.menu_id} tidak ditemukan`, details: [] } });
      }
      const subtotal = menu.price * qty;
      resolvedItems.push({ menu_id: menu.id, menu_name: menu.name, quantity: qty, subtotal });
    }

    const { order, deduction } = await createOfflineTransaction({
      payment_method: String(payment_method).trim() || "tunai",
      notes: String(notes).trim(),
      itemsResolved: resolvedItems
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

// 1.7 Ingredients
router.get("/ingredients", async (_req, res) => {
  try {
    const data = await getIngredients();
    res.json({ success: true, message: "Data inventaris berhasil diambil", data });
  } catch (e) {
    sendInternalError(res, e);
  }
});

// 1.8 Restock
router.post("/ingredients/restock", async (req, res) => {
  try {
    const { source = "manual_form", notes = "", items = [] } = req.body || {};
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Daftar bahan restock tidak boleh kosong", details: [] } });
    }
    for (const item of items) {
      const qty = Number(item.quantity);
      if (!Number.isFinite(qty) || qty <= 0 || qty > 1000000) {
        return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Kuantitas restock harus lebih dari 0 dan dalam batas wajar", details: [] } });
      }
    }
    const result = await restockIngredients({ source, notes, items });
    if (result.notFound) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Bahan baku tidak ditemukan", details: [] } });
    }
    return res.json({ success: true, message: "Stok bahan baku berhasil ditambahkan", data: { updated_items: result.updated_items } });
  } catch (e) {
    return sendInternalError(res, e);
  }
});

// 1.9 Adjust
router.patch("/ingredients/:id/adjust", async (req, res) => {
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

// 1.10 Analytics (Data Science & Data-Driven ROP)
router.get("/analytics/summary", async (req, res) => {
  try {
    const daysCheck = parseDaysParam(req.query.days);
    if (!daysCheck.valid) {
      return res.status(400).json({
        success: false,
        error: { code: "VALIDATION_ERROR", message: daysCheck.message, details: [] }
      });
    }
    const data = await getAnalyticsSummary(daysCheck.days);
    return res.json({ success: true, message: "Data analitik berhasil diambil", data });
  } catch (e) {
    return sendInternalError(res, e);
  }
});

router.get("/analytics/historical-baseline", (_req, res) => {
  res.json({
    success: true,
    message: "Ringkasan baseline historis catatan penjualan UMKM berhasil diambil",
    data: HISTORICAL_OCR_BASELINE
  });
});

// 1.11 Export CSV & PDF
router.get("/reports/sales/export", async (req, res) => {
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

// 1.12 Auth
router.post("/auth/login", (req, res) => {
  const { username = "", password = "" } = req.body || {};
  const validUser = process.env.ADMIN_USERNAME || "admin";
  const validPass = process.env.ADMIN_PASSWORD || "samudera2026";
  if (username.trim() !== validUser || password !== validPass) {
    return res.status(401).json({ success: false, error: { code: "INVALID_CREDENTIALS", message: "Username atau password salah", details: [] } });
  }
  return res.json({ success: true, message: "Login berhasil", data: { token: "mock-admin-session-token", user: { username: validUser, role: "owner" } } });
});

// 2. Proxy ke FastAPI AI Service (Side Quest Playbook)
const AI_SERVICE_URL = process.env.AI_SERVICE_URL || "http://localhost:8000";

router.get("/ai/health", async (_req, res) => {
  try {
    const r = await fetch(`${AI_SERVICE_URL}/api/v1/ai/health`);
    const text = await r.text();
    let json; try { json = JSON.parse(text); } catch { json = { raw: text }; }
    res.status(r.status).json(json);
  } catch (e) {
    res.status(502).json({ success: false, error: { code: "AI_SERVICE_UNAVAILABLE", message: e.message, details: [] } });
  }
});

router.post("/ai/restock-parse", upload.single("image"), async (req, res) => {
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
      fetchOptions = { method: "POST", body: form };
    } else {
      fetchOptions = {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req.body || {})
      };
    }
    const r = await fetch(`${AI_SERVICE_URL}/api/v1/ai/restock-parse`, fetchOptions);
    const text = await r.text();
    let json; try { json = JSON.parse(text); } catch { json = { raw: text }; }
    res.status(r.status).json(json);
  } catch (e) {
    res.status(502).json({ success: false, error: { code: "AI_SERVICE_UNAVAILABLE", message: `Gagal menghubungi AI service: ${e.message}`, details: [] } });
  }
});

export default router;
