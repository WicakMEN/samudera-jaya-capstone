/**
 * Modul Data Science & Analitik untuk UMKM Samudera Jaya.
 * Menghitung tren penjualan harian, menu terlaris, Reorder Point (ROP) berbasis data,
 * estimasi kebutuhan belanja, serta ekspor laporan penjualan CSV dan PDF.
 */

const UNIT_ROUNDING_STEP = {
  gram: 50,
  ml: 50,
  butir: 5,
  lembar: 5,
  pcs: 5,
  botol: 1
};

function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function smartRoundUp(value, unit) {
  const numeric = Math.max(0, Number(value) || 0);
  if (numeric === 0) return 0;
  const step = UNIT_ROUNDING_STEP[unit] || 1;
  return Math.ceil(numeric / step) * step;
}

/**
 * Memvalidasi parameter query ?days= (default: 7, mendukung integer 1..365 atau "all").
 */
export function parseDaysParam(rawDays) {
  if (rawDays === undefined || rawDays === null || rawDays === "") {
    return { valid: true, days: 7 };
  }
  const normalized = String(rawDays).trim().toLowerCase();
  if (normalized === "all") {
    return { valid: true, days: "all" };
  }
  const parsed = Number(normalized);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 365) {
    return {
      valid: false,
      message: "Parameter days harus berupa bilangan bulat 1-365 atau 'all'"
    };
  }
  return { valid: true, days: parsed };
}

/**
 * Memvalidasi dan memfilter pesanan berdasarkan rentang tanggal YYYY-MM-DD (inklusif UTC date).
 */
export function filterOrdersByDateRange(orders, { startDate, endDate } = {}) {
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  const isRealIsoDate = (str) => {
    if (!datePattern.test(str)) return false;
    const d = new Date(`${str}T00:00:00.000Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === str;
  };

  if (startDate && !isRealIsoDate(String(startDate))) {
    return { valid: false, message: "Format start_date tidak valid (gunakan YYYY-MM-DD)" };
  }
  if (endDate && !isRealIsoDate(String(endDate))) {
    return { valid: false, message: "Format end_date tidak valid (gunakan YYYY-MM-DD)" };
  }
  if (startDate && endDate && String(startDate) > String(endDate)) {
    return { valid: false, message: "start_date tidak boleh lebih besar dari end_date" };
  }

  const filtered = orders.filter((ord) => {
    const dayKey = String(ord.created_at || "").slice(0, 10);
    if (!dayKey) return false;
    if (startDate && dayKey < startDate) return false;
    if (endDate && dayKey > endDate) return false;
    return true;
  });

  return { valid: true, orders: filtered };
}

/**
 * Menghitung ringkasan analitik bisnis dan Reorder Point (ROP) berbasis pemakaian historis.
 */
export function computeAnalyticsSummary({
  orders = [],
  ingredients = [],
  recipes = {},
  days = 7,
  leadTimeDays = 1,
  safetyFactor = 0.5,
  referenceDate = new Date()
}) {
  const completedAll = orders.filter((o) => o.status === "Selesai");

  let completedOrders = completedAll;
  if (days !== "all") {
    const cutoff = new Date(referenceDate);
    cutoff.setUTCHours(0, 0, 0, 0);
    cutoff.setUTCDate(cutoff.getUTCDate() - (days - 1));
    const cutoffKey = cutoff.toISOString().slice(0, 10);
    const refKey = referenceDate.toISOString().slice(0, 10);
    completedOrders = completedAll.filter((o) => {
      const dateKey = String(o.created_at || "").slice(0, 10);
      return dateKey >= cutoffKey && dateKey <= refKey;
    });
  }

  const emptyChannel = {
    online_katalog: { orders: 0, revenue: 0 },
    offline_kasir: { orders: 0, revenue: 0 }
  };

  if (completedOrders.length === 0) {
    return {
      is_empty: true,
      period_days: days,
      total_revenue: 0,
      total_orders: 0,
      avg_order_value: 0,
      channel_breakdown: emptyChannel,
      daily_sales_trend: [],
      top_menus: [],
      restock_recommendations: [],
      rop_overview: []
    };
  }

  let total_revenue = 0;
  const dailyMap = new Map();
  const menuMap = new Map();
  const usageByIngredient = new Map();
  const channel_breakdown = {
    online_katalog: { orders: 0, revenue: 0 },
    offline_kasir: { orders: 0, revenue: 0 }
  };

  for (const ord of completedOrders) {
    const amount = Number(ord.total_amount) || 0;
    total_revenue += amount;

    const ch = ord.channel === "online_katalog" ? "online_katalog" : "offline_kasir";
    channel_breakdown[ch].orders += 1;
    channel_breakdown[ch].revenue += amount;

    const dateKey = String(ord.created_at).slice(0, 10);
    const curDay = dailyMap.get(dateKey) || { date: dateKey, revenue: 0, orders: 0 };
    curDay.revenue += amount;
    curDay.orders += 1;
    dailyMap.set(dateKey, curDay);

    for (const item of ord.items || []) {
      const curMenu = menuMap.get(item.menu_id) || {
        menu_id: item.menu_id,
        name: item.menu_name,
        total_sold: 0,
        revenue: 0
      };
      curMenu.total_sold += Number(item.quantity) || 0;
      curMenu.revenue += Number(item.subtotal) || 0;
      menuMap.set(item.menu_id, curMenu);

      const menuRecipes = recipes[item.menu_id] || [];
      for (const rec of menuRecipes) {
        const used = Number(rec.qty_per_serving) * (Number(item.quantity) || 0);
        usageByIngredient.set(
          rec.ingredient_id,
          (usageByIngredient.get(rec.ingredient_id) || 0) + used
        );
      }
    }
  }

  const activeDays = Math.max(1, dailyMap.size);
  const rop_overview = ingredients.map((ing) => {
    const totalUsed = round2(usageByIngredient.get(ing.id) || 0);
    const avgDailyUsage = round2(totalUsed / activeDays);
    const safetyStock = round2(avgDailyUsage * safetyFactor);
    const baselineRop = Number(ing.rop) || 0;
    const calculatedRop =
      avgDailyUsage > 0
        ? smartRoundUp(avgDailyUsage * leadTimeDays + safetyStock, ing.unit)
        : baselineRop;
    const effectiveRop = avgDailyUsage > 0 ? Math.max(baselineRop, calculatedRop) : baselineRop;
    const currentStock = round2(ing.current_stock);
    const daysOfSupply = avgDailyUsage > 0 ? Number((currentStock / avgDailyUsage).toFixed(1)) : null;
    const isLow = currentStock <= effectiveRop;

    const targetStock =
      avgDailyUsage > 0
        ? smartRoundUp(avgDailyUsage * 3 + safetyStock, ing.unit)
        : effectiveRop * 2;
    const recommendedBuyQty = isLow
      ? smartRoundUp(Math.max(targetStock - currentStock, effectiveRop), ing.unit)
      : 0;

    return {
      ingredient_id: ing.id,
      name: ing.name,
      current_stock: currentStock,
      unit: ing.unit,
      rop: effectiveRop,
      baseline_rop: baselineRop,
      calculated_rop: calculatedRop,
      avg_daily_usage: avgDailyUsage,
      safety_stock: safetyStock,
      days_of_supply: daysOfSupply,
      rop_method: avgDailyUsage > 0 ? "data_driven" : "baseline_fallback",
      is_low_stock: isLow,
      recommended_buy_qty: recommendedBuyQty
    };
  });

  const restock_recommendations = rop_overview
    .filter((item) => item.is_low_stock)
    .map((item) => ({
      ingredient_id: item.ingredient_id,
      name: item.name,
      current_stock: item.current_stock,
      rop: item.rop,
      baseline_rop: item.baseline_rop,
      calculated_rop: item.calculated_rop,
      avg_daily_usage: item.avg_daily_usage,
      safety_stock: item.safety_stock,
      days_of_supply: item.days_of_supply,
      rop_method: item.rop_method,
      recommended_buy_qty: item.recommended_buy_qty,
      unit: item.unit,
      priority:
        item.current_stock <= item.rop * 0.5 ||
        (item.days_of_supply !== null && item.days_of_supply <= 1.0)
          ? "high"
          : "medium"
    }));

  return {
    is_empty: false,
    period_days: days,
    active_sales_days: activeDays,
    total_revenue,
    total_orders: completedOrders.length,
    avg_order_value: Math.round(total_revenue / completedOrders.length),
    channel_breakdown,
    daily_sales_trend: Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
    top_menus: Array.from(menuMap.values()).sort((a, b) => b.total_sold - a.total_sold),
    restock_recommendations,
    rop_overview
  };
}

function escapeCsvCell(value) {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Menghasilkan laporan penjualan dalam format CSV sesuai standar RFC-4180.
 */
export function buildSalesCsv(orders) {
  const header = "order_code,tanggal,kanal,metode_bayar,rincian_item,total_amount,created_at";
  const rows = orders.map((o) => {
    const tanggal = String(o.created_at || "").slice(0, 10);
    const itemsText = (o.items || []).map((i) => `${i.menu_name} x${i.quantity}`).join("; ");
    return [
      escapeCsvCell(o.order_code),
      escapeCsvCell(tanggal),
      escapeCsvCell(o.channel),
      escapeCsvCell(o.payment_method || "-"),
      escapeCsvCell(itemsText),
      escapeCsvCell(o.total_amount),
      escapeCsvCell(o.created_at)
    ].join(",");
  });
  return `${header}\n${rows.join("\n")}`;
}

function pdfEscapeText(text) {
  return String(text ?? "")
    .replace(/[^\x20-\x7E]/g, "?")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function formatRupiah(amount) {
  return `Rp${Number(amount || 0).toLocaleString("id-ID")}`;
}

/**
 * Menghasilkan file PDF 1.4 valid secara murni di Node.js tanpa dependensi eksternal.
 */
export function buildSalesReportPdf(orders, { startDate, endDate } = {}) {
  const PAGE_W = 595.28;
  const PAGE_H = 841.89;
  const totalRevenue = orders.reduce((sum, o) => sum + (Number(o.total_amount) || 0), 0);
  const avgOrder = orders.length > 0 ? Math.round(totalRevenue / orders.length) : 0;
  const periodLabel =
    startDate || endDate
      ? `Periode: ${startDate || "Awal"} s.d. ${endDate || "Sekarang"}`
      : "Periode: Semua Transaksi Selesai";

  const rowsPerPage = 24;
  const chunks = [];
  for (let i = 0; i < Math.max(1, orders.length); i += rowsPerPage) {
    chunks.push(orders.slice(i, i + rowsPerPage));
  }

  const pageStreams = chunks.map((chunk, pageIdx) => {
    const cmds = [];
    const py = (top) => (PAGE_H - top).toFixed(2);
    const addText = (x, top, txt, size = 9, bold = false) => {
      const font = bold ? "/F2" : "/F1";
      cmds.push(`BT ${font} ${size} Tf 0.06 0.09 0.16 rg 1 0 0 1 ${x.toFixed(2)} ${py(top)} Tm (${pdfEscapeText(txt)}) Tj ET`);
    };

    // Header banner
    cmds.push("0.06 0.09 0.16 rg");
    cmds.push(`40 ${PAGE_H - 94} ${PAGE_W - 80} 54 re f`);
    cmds.push(`BT /F2 14 Tf 1 1 1 rg 1 0 0 1 54 ${py(60)} Tm (Laporan Penjualan - UMKM Samudera Jaya) Tj ET`);
    cmds.push(`BT /F1 9 Tf 0.80 0.85 0.92 rg 1 0 0 1 54 ${py(78)} Tm (${pdfEscapeText(periodLabel)}) Tj ET`);

    let curY = 114;
    if (pageIdx === 0) {
      cmds.push("0.97 0.98 0.99 rg 0.80 0.84 0.88 RG 0.8 w");
      cmds.push(`40 ${PAGE_H - (curY + 46)} ${PAGE_W - 80} 46 re B`);
      addText(54, curY + 18, `Total Transaksi Selesai: ${orders.length}`, 9.5, true);
      addText(225, curY + 18, `Total Omzet: ${formatRupiah(totalRevenue)}`, 9.5, true);
      addText(410, curY + 18, `Rata-rata: ${formatRupiah(avgOrder)}`, 9.5, true);
      addText(54, curY + 35, `Dicetak pada: ${new Date().toISOString().slice(0, 19).replace("T", " ")} UTC`, 8, false);
      curY += 64;
    }

    // Table Header
    cmds.push("0.95 0.96 0.98 rg 0.80 0.84 0.88 RG 0.6 w");
    cmds.push(`40 ${PAGE_H - (curY + 22)} ${PAGE_W - 80} 22 re B`);
    addText(46, curY + 15, "Kode Transaksi", 8.2, true);
    addText(154, curY + 15, "Tanggal", 8.2, true);
    addText(218, curY + 15, "Kanal", 8.2, true);
    addText(294, curY + 15, "Rincian Menu", 8.2, true);
    addText(486, curY + 15, "Total (Rp)", 8.2, true);
    curY += 22;

    if (chunk.length === 0) {
      cmds.push("0.88 0.90 0.94 RG 0.5 w");
      cmds.push(`40 ${PAGE_H - (curY + 28)} ${PAGE_W - 80} 28 re S`);
      addText(54, curY + 18, "Belum ada transaksi berstatus Selesai pada periode yang dipilih.", 8.5, false);
    } else {
      for (const ord of chunk) {
        cmds.push("0.88 0.90 0.94 RG 0.5 w");
        cmds.push(`40 ${PAGE_H - (curY + 22)} ${PAGE_W - 80} 22 re S`);
        const itemsSummary = (ord.items || []).map((i) => `${i.menu_name} x${i.quantity}`).join(", ");
        const clippedItems = itemsSummary.length > 36 ? `${itemsSummary.slice(0, 33)}...` : itemsSummary;
        addText(46, curY + 15, ord.order_code, 7.8, false);
        addText(154, curY + 15, String(ord.created_at || "").slice(0, 10), 7.8, false);
        addText(218, curY + 15, ord.channel, 7.8, false);
        addText(294, curY + 15, clippedItems || "-", 7.8, false);
        addText(486, curY + 15, formatRupiah(ord.total_amount), 7.8, true);
        curY += 22;
      }
    }

    addText(40, 816, `Tim Capstone A26-CS098 - Asah 2026 | Halaman ${pageIdx + 1} dari ${chunks.length}`, 7.5, false);
    return cmds.join("\n");
  });

  const objects = [];
  const addObj = (content) => {
    objects.push(content);
    return objects.length;
  };
  const catId = addObj("");
  const pagesId = addObj("");
  const f1Id = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const f2Id = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");

  const pageIds = pageStreams.map((streamStr) => {
    const len = Buffer.byteLength(streamStr, "latin1");
    const cId = addObj(`<< /Length ${len} >>\nstream\n${streamStr}\nendstream`);
    return addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 ${f1Id} 0 R /F2 ${f2Id} 0 R >> >> /Contents ${cId} 0 R >>`
    );
  });

  objects[catId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

  const parts = ["%PDF-1.4\n"];
  const offsets = [0];
  let byteLen = Buffer.byteLength(parts[0], "latin1");
  objects.forEach((obj, idx) => {
    offsets.push(byteLen);
    const block = `${idx + 1} 0 obj\n${obj}\nendobj\n`;
    parts.push(block);
    byteLen += Buffer.byteLength(block, "latin1");
  });

  const xrefOffset = byteLen;
  parts.push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (let i = 1; i <= objects.length; i += 1) {
    parts.push(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }
  parts.push(`trailer\n<< /Size ${objects.length + 1} /Root ${catId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  return Buffer.from(parts.join(""), "latin1");
}
