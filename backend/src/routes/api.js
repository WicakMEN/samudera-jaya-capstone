import { Router } from "express";
import multer from "multer";
import {
  getMenus,
  getMenuById,
  getIngredients,
  getIngredientByIdOrName,
  getRecipes,
  getOrders,
  createOrder,
  createOfflineTransaction,
  completeOrder,
  restockIngredients,
  adjustIngredient,
  getAnalyticsSummary,
  getSalesExportRows
} from "../data/store.js";

const router = Router();
const OWNER_WA = process.env.OWNER_WHATSAPP_NUMBER || "6281234567890";
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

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
    res.status(500).json({ success: false, error: { code: "INTERNAL_ERROR", message: e.message, details: [] } });
  }
});

// 1.3 Pesanan Online
router.post("/orders", async (req, res) => {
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
    if (!Number.isInteger(qty) || qty <= 0) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Kuantitas pesanan harus lebih dari 0", details: [] } });
    }
    const menu = menuMap.get(Number(item.menu_id));
    if (!menu) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: `Menu ID ${item.menu_id} tidak ditemukan`, details: [] } });
    }
    const subtotal = menu.price * qty;
    totalAmount += subtotal;
    resolvedItems.push({ menu_id: menu.id, menu_name: menu.name, quantity: qty, subtotal });
  }

  const newOrder = await createOrder({ customer_name: String(customer_name).trim() || "Pelanggan", notes: String(notes).trim(), itemsResolved: resolvedItems });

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
});

// 1.4 Daftar Pesanan
router.get("/orders", async (req, res) => {
  const { status } = req.query;
  const data = await getOrders(status);
  res.json({ success: true, message: "Daftar pesanan berhasil diambil", data });
});

// 1.5 Update status pesanan
router.patch("/orders/:id/status", async (req, res) => {
  const orderId = Number(req.params.id);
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
});

// 1.6 Transaksi offline
router.post("/transactions/offline", async (req, res) => {
  const { payment_method = "tunai", notes = "", items = [] } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Item transaksi tidak boleh kosong", details: [] } });
  }
  const menus = await getMenus();
  const menuMap = new Map(menus.map((m) => [m.id, m]));
  let totalAmount = 0;
  const resolvedItems = [];
  for (const item of items) {
    const qty = Number(item.quantity);
    if (!Number.isInteger(qty) || qty <= 0) {
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Kuantitas transaksi harus lebih dari 0", details: [] } });
    }
    const menu = menuMap.get(Number(item.menu_id));
    if (!menu) {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: `Menu ID ${item.menu_id} tidak ditemukan`, details: [] } });
    }
    const subtotal = menu.price * qty;
    totalAmount += subtotal;
    resolvedItems.push({ menu_id: menu.id, menu_name: menu.name, quantity: qty, subtotal });
  }

  const { order, deduction } = await createOfflineTransaction({ payment_method, notes: String(notes).trim(), itemsResolved: resolvedItems });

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
});

// 1.7 Ingredients
router.get("/ingredients", async (_req, res) => {
  const data = await getIngredients();
  res.json({ success: true, message: "Data inventaris berhasil diambil", data });
});

// 1.8 Restock
router.post("/ingredients/restock", async (req, res) => {
  const { source = "manual_form", notes = "", items = [] } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Daftar bahan restock tidak boleh kosong", details: [] } });
  }
  // validate qty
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
});

// 1.9 Adjust
router.patch("/ingredients/:id/adjust", async (req, res) => {
  const ingId = Number(req.params.id);
  const { new_stock, reason } = req.body || {};
  const parsedStock = Number(new_stock);
  if (!Number.isFinite(parsedStock) || parsedStock < 0) {
    return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Stok baru tidak boleh bernilai negatif", details: [] } });
  }
  if (!reason || String(reason).trim().length < 3) {
    return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Alasan penyesuaian stok wajib diisi", details: [] } });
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
});

// 1.10 Analytics
router.get("/analytics/summary", async (_req, res) => {
  const data = await getAnalyticsSummary();
  res.json({ success: true, message: "Data analitik berhasil diambil", data });
});

// 1.11 Export CSV
router.get("/reports/sales/export", async (_req, res) => {
  const completedOrders = await getSalesExportRows();
  const header = "order_code,channel,total_amount,created_at\n";
  const rows = completedOrders.map((o) => `${o.order_code},${o.channel},${o.total_amount},${o.created_at}`).join("\n");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="laporan-penjualan-samudera-jaya.csv"');
  res.send(header + rows);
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
