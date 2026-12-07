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
  startDate = undefined,
  endDate = undefined,
  leadTimeDays = 1,
  safetyFactor = 0.5,
  referenceDate = new Date()
}) {
  const completedAll = orders.filter((o) => o.status === "Selesai");

  let completedOrders = completedAll;
  if (startDate || endDate) {
    const ranged = filterOrdersByDateRange(completedAll, { startDate, endDate });
    completedOrders = ranged.valid ? ranged.orders : [];
  } else if (days !== "all") {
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
      period_days: startDate || endDate ? "custom" : days,
      period_start: startDate || null,
      period_end: endDate || null,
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
    period_days: startDate || endDate ? "custom" : days,
    period_start: startDate || null,
    period_end: endDate || null,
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

function clipText(val, maxLen) {
  const s = String(val ?? "");
  return maxLen && s.length > maxLen ? `${s.slice(0, Math.max(1, maxLen - 3))}...` : s;
}

/**
 * Menghasilkan dokumen PDF 1.4 tabular murni di Node.js tanpa dependensi eksternal.
 */
export function buildTabularPdf({
  title,
  subtitle = "",
  summaryLines = [],
  columns = [],
  rows = [],
  emptyText = "Belum ada data tersedia."
}) {
  const PAGE_W = 595.28;
  const PAGE_H = 841.89;
  const rowsPerPage = 23;
  const chunks = [];
  for (let i = 0; i < Math.max(1, rows.length); i += rowsPerPage) {
    chunks.push(rows.slice(i, i + rowsPerPage));
  }

  const pageStreams = chunks.map((chunk, pageIdx) => {
    const cmds = [];
    const py = (top) => (PAGE_H - top).toFixed(2);
    const addText = (x, top, txt, size = 9, bold = false) => {
      const font = bold ? "/F2" : "/F1";
      cmds.push(`BT ${font} ${size} Tf 0.06 0.09 0.16 rg 1 0 0 1 ${Number(x).toFixed(2)} ${py(top)} Tm (${pdfEscapeText(txt)}) Tj ET`);
    };

    // Header banner
    cmds.push("0.06 0.09 0.16 rg");
    cmds.push(`40 ${PAGE_H - 94} ${PAGE_W - 80} 54 re f`);
    cmds.push(`BT /F2 13.5 Tf 1 1 1 rg 1 0 0 1 54 ${py(60)} Tm (${pdfEscapeText(title)}) Tj ET`);
    cmds.push(`BT /F1 8.8 Tf 0.80 0.85 0.92 rg 1 0 0 1 54 ${py(78)} Tm (${pdfEscapeText(subtitle)}) Tj ET`);

    let curY = 112;
    if (pageIdx === 0) {
      const boxH = summaryLines.length > 0 ? 18 + summaryLines.length * 16 + 14 : 32;
      cmds.push("0.97 0.98 0.99 rg 0.80 0.84 0.88 RG 0.8 w");
      cmds.push(`40 ${PAGE_H - (curY + boxH)} ${PAGE_W - 80} ${boxH} re B`);
      let sy = curY + 18;
      summaryLines.forEach((line, idx) => {
        if (Array.isArray(line)) {
          line.forEach((seg) => addText(seg.x, sy, seg.text, seg.size || 9, seg.bold ?? (idx === 0)));
        } else {
          addText(52, sy, String(line), 9, idx === 0);
        }
        sy += 16;
      });
      addText(52, curY + boxH - 10, `Dicetak pada: ${new Date().toISOString().slice(0, 19).replace("T", " ")} UTC`, 7.8, false);
      curY += boxH + 14;
    }

    // Table Header
    cmds.push("0.95 0.96 0.98 rg 0.80 0.84 0.88 RG 0.6 w");
    cmds.push(`40 ${PAGE_H - (curY + 22)} ${PAGE_W - 80} 22 re B`);
    for (const col of columns) {
      addText(col.x, curY + 15, col.header, 8.2, true);
    }
    curY += 22;

    if (chunk.length === 0) {
      cmds.push("0.88 0.90 0.94 RG 0.5 w");
      cmds.push(`40 ${PAGE_H - (curY + 28)} ${PAGE_W - 80} 28 re S`);
      addText(54, curY + 18, emptyText, 8.5, false);
    } else {
      for (const row of chunk) {
        cmds.push("0.88 0.90 0.94 RG 0.5 w");
        cmds.push(`40 ${PAGE_H - (curY + 22)} ${PAGE_W - 80} 22 re S`);
        for (const col of columns) {
          const val = clipText(col.getValue(row), col.maxChars || 32);
          addText(col.x, curY + 15, val, 7.8, Boolean(col.bold));
        }
        curY += 22;
      }
    }

    addText(40, 816, `Samudera Jaya Operational Report | Halaman ${pageIdx + 1} dari ${chunks.length}`, 7.5, false);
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

/**
 * Menghasilkan file PDF 1.4 laporan penjualan valid secara murni di Node.js.
 */
export function buildSalesReportPdf(orders, { startDate, endDate } = {}) {
  const totalRevenue = orders.reduce((sum, o) => sum + (Number(o.total_amount) || 0), 0);
  const avgOrder = orders.length > 0 ? Math.round(totalRevenue / orders.length) : 0;
  const periodLabel =
    startDate || endDate
      ? `Periode: ${startDate || "Awal"} s.d. ${endDate || "Sekarang"}`
      : "Periode: Semua Transaksi Selesai";

  return buildTabularPdf({
    title: "Laporan Penjualan - UMKM Samudera Jaya",
    subtitle: periodLabel,
    summaryLines: [
      [
        { x: 52, text: `Transaksi Selesai: ${orders.length}` },
        { x: 225, text: `Total Omzet: ${formatRupiah(totalRevenue)}` },
        { x: 405, text: `Rata-rata: ${formatRupiah(avgOrder)}` }
      ]
    ],
    columns: [
      { header: "Kode Transaksi", x: 46, maxChars: 20, getValue: (o) => o.order_code },
      { header: "Tanggal", x: 154, maxChars: 12, getValue: (o) => String(o.created_at || "").slice(0, 10) },
      { header: "Kanal", x: 218, maxChars: 15, getValue: (o) => o.channel },
      {
        header: "Rincian Menu",
        x: 294,
        maxChars: 35,
        getValue: (o) => (o.items || []).map((i) => `${i.menu_name} x${i.quantity}`).join(", ") || "-"
      },
      { header: "Total (Rp)", x: 486, maxChars: 14, bold: true, getValue: (o) => formatRupiah(o.total_amount) }
    ],
    rows: orders,
    emptyText: "Belum ada transaksi berstatus Selesai pada periode yang dipilih."
  });
}

export function buildMenusCsv(menus) {
  const header = "id,nama_menu,kategori,harga,maks_porsi_tersedia,status,deskripsi";
  const rows = menus.map((m) =>
    [
      escapeCsvCell(m.id),
      escapeCsvCell(m.name),
      escapeCsvCell(m.category),
      escapeCsvCell(m.price),
      escapeCsvCell(m.max_servings_available),
      escapeCsvCell(m.is_available ? "Tersedia" : "Habis/Nonaktif"),
      escapeCsvCell(m.description || "")
    ].join(",")
  );
  return `${header}\n${rows.join("\n")}`;
}

export function buildMenusReportPdf(menus) {
  const availableCount = menus.filter((m) => m.is_available).length;
  return buildTabularPdf({
    title: "Daftar Menu & Harga - UMKM Samudera Jaya",
    subtitle: `Total Menu: ${menus.length} | Tersedia Saat Ini: ${availableCount}`,
    summaryLines: [
      [
        { x: 52, text: `Total Menu Terdaftar: ${menus.length}` },
        { x: 230, text: `Tersedia: ${availableCount}` },
        { x: 380, text: `Habis/Nonaktif: ${menus.length - availableCount}` }
      ]
    ],
    columns: [
      { header: "ID", x: 46, maxChars: 5, getValue: (m) => `#${m.id}` },
      { header: "Nama Menu", x: 76, maxChars: 34, bold: true, getValue: (m) => m.name },
      { header: "Kategori", x: 256, maxChars: 14, getValue: (m) => m.category || "-" },
      { header: "Harga", x: 334, maxChars: 14, bold: true, getValue: (m) => formatRupiah(m.price) },
      { header: "Stok Porsi", x: 416, maxChars: 12, getValue: (m) => `${m.max_servings_available ?? 0} porsi` },
      { header: "Status", x: 486, maxChars: 12, getValue: (m) => (m.is_available ? "Tersedia" : "Habis") }
    ],
    rows: menus,
    emptyText: "Belum ada menu terdaftar."
  });
}

export function buildInventoryCsv(ingredients, { onlyLowStock = false, recommendations = [] } = {}) {
  const recMap = new Map((recommendations || []).map((r) => [r.ingredient_id, r]));
  const items = onlyLowStock
    ? ingredients.filter((i) => i.is_low_stock || Number(i.current_stock) <= Number(i.rop))
    : ingredients;
  const header = "id,nama_bahan,stok_saat_ini,batas_rop,satuan,status,rekomendasi_beli,prioritas";
  const rows = items.map((i) => {
    const rec = recMap.get(i.id);
    const status = Number(i.current_stock) <= 0 ? "Habis" : i.is_low_stock ? "Menipis (<= ROP)" : "Aman";
    return [
      escapeCsvCell(i.id),
      escapeCsvCell(i.name),
      escapeCsvCell(i.current_stock),
      escapeCsvCell(i.rop),
      escapeCsvCell(i.unit),
      escapeCsvCell(status),
      escapeCsvCell(rec?.recommended_buy_qty || 0),
      escapeCsvCell(rec?.priority || "-")
    ].join(",");
  });
  return `${header}\n${rows.join("\n")}`;
}

export function buildInventoryReportPdf(ingredients, { onlyLowStock = false, recommendations = [] } = {}) {
  const recMap = new Map((recommendations || []).map((r) => [r.ingredient_id, r]));
  const rows = onlyLowStock
    ? ingredients.filter((i) => i.is_low_stock || Number(i.current_stock) <= Number(i.rop))
    : ingredients;
  const outCount = rows.filter((i) => Number(i.current_stock) <= 0).length;

  return buildTabularPdf({
    title: onlyLowStock
      ? "Daftar Bahan Kurang & Rekomendasi Belanja - Samudera Jaya"
      : "Laporan Stok Inventaris & ROP - Samudera Jaya",
    subtitle: onlyLowStock
      ? "Fokus bahan baku dengan stok habis atau di bawah Reorder Point (ROP)"
      : "Kondisi seluruh stok bahan baku dapur",
    summaryLines: [
      [
        { x: 52, text: `Total Item Ditampilkan: ${rows.length}` },
        { x: 245, text: `Stok Habis (0): ${outCount}` },
        { x: 400, text: `Menipis (<= ROP): ${rows.filter((i) => i.is_low_stock).length}` }
      ]
    ],
    columns: [
      { header: "Bahan Baku", x: 46, maxChars: 28, bold: true, getValue: (i) => i.name },
      { header: "Stok", x: 205, maxChars: 14, getValue: (i) => `${i.current_stock} ${i.unit}` },
      { header: "Batas ROP", x: 288, maxChars: 14, getValue: (i) => `${i.rop} ${i.unit}` },
      {
        header: "Status",
        x: 368,
        maxChars: 14,
        getValue: (i) => (Number(i.current_stock) <= 0 ? "HABIS" : i.is_low_stock ? "MENIPIS" : "Aman")
      },
      {
        header: "Saran Beli",
        x: 446,
        maxChars: 18,
        bold: true,
        getValue: (i) => {
          const rec = recMap.get(i.id);
          return rec?.recommended_buy_qty ? `+${rec.recommended_buy_qty} ${i.unit}` : "-";
        }
      }
    ],
    rows,
    emptyText: onlyLowStock
      ? "Semua stok bahan baku saat ini aman di atas batas ROP."
      : "Belum ada bahan baku tercatat."
  });
}

export function buildAnalyticsCsv(analytics) {
  const header = "tipe,nama_atau_tanggal,metrik_1,metrik_2,keterangan";
  const rows = [];
  const chOnline = analytics?.channel_breakdown?.online_katalog || { orders: 0, revenue: 0 };
  const chOffline = analytics?.channel_breakdown?.offline_kasir || { orders: 0, revenue: 0 };
  rows.push(["RINGKASAN", "Total Omzet", analytics?.total_revenue || 0, analytics?.total_orders || 0, `AOV=${analytics?.avg_order_value || 0}`].map(escapeCsvCell).join(","));
  rows.push(["KANAL", "Online Katalog", chOnline.revenue, chOnline.orders, "Pesanan Online"].map(escapeCsvCell).join(","));
  rows.push(["KANAL", "Kasir Offline", chOffline.revenue, chOffline.orders, "Transaksi Kasir"].map(escapeCsvCell).join(","));
  for (const m of analytics?.top_menus || []) {
    rows.push(["TOP_MENU", m.name, m.revenue, m.total_sold, "Porsi terjual"].map(escapeCsvCell).join(","));
  }
  for (const r of analytics?.restock_recommendations || []) {
    rows.push(["RESTOCK_ROP", r.name, r.current_stock, r.recommended_buy_qty, `${r.unit} (ROP ${r.rop})`].map(escapeCsvCell).join(","));
  }
  return `${header}\n${rows.join("\n")}`;
}

export function buildAnalyticsReportPdf(analytics) {
  const topMenus = analytics?.top_menus || [];
  const recs = analytics?.restock_recommendations || [];
  const periodLabel =
    analytics?.period_start || analytics?.period_end
      ? `Periode: ${analytics.period_start || "Awal"} s.d. ${analytics.period_end || "Sekarang"}`
      : analytics?.period_days === "all"
        ? "Periode: Seluruh Riwayat"
        : `Periode: ${analytics?.period_days || 7} Hari Terakhir`;

  const online = analytics?.channel_breakdown?.online_katalog || { orders: 0, revenue: 0 };
  const offline = analytics?.channel_breakdown?.offline_kasir || { orders: 0, revenue: 0 };

  const tableRows = [
    ...topMenus.map((m) => ({
      section: "Menu Terlaris",
      label: m.name,
      metric1: `${m.total_sold} porsi`,
      metric2: formatRupiah(m.revenue),
      note: "Penjualan"
    })),
    ...recs.map((r) => ({
      section: "Saran Restock",
      label: r.name,
      metric1: `${r.current_stock}/${r.rop} ${r.unit}`,
      metric2: `+${r.recommended_buy_qty} ${r.unit}`,
      note: r.priority === "high" ? "Prioritas Tinggi" : "Perlu Restock"
    }))
  ];

  return buildTabularPdf({
    title: "Ringkasan Analitik Bisnis & ROP - Samudera Jaya",
    subtitle: periodLabel,
    summaryLines: [
      [
        { x: 52, text: `Omzet: ${formatRupiah(analytics?.total_revenue || 0)}` },
        { x: 220, text: `Pesanan: ${analytics?.total_orders || 0}` },
        { x: 350, text: `Rata-rata Order: ${formatRupiah(analytics?.avg_order_value || 0)}` }
      ],
      [
        { x: 52, text: `Online Katalog: ${online.orders} order (${formatRupiah(online.revenue)})`, bold: false },
        { x: 310, text: `Kasir Offline: ${offline.orders} order (${formatRupiah(offline.revenue)})`, bold: false }
      ]
    ],
    columns: [
      { header: "Bagian", x: 46, maxChars: 16, getValue: (r) => r.section },
      { header: "Item / Menu", x: 144, maxChars: 30, bold: true, getValue: (r) => r.label },
      { header: "Volume / Sisa", x: 318, maxChars: 18, getValue: (r) => r.metric1 },
      { header: "Nilai / Saran Beli", x: 418, maxChars: 16, bold: true, getValue: (r) => r.metric2 },
      { header: "Catatan", x: 500, maxChars: 10, getValue: (r) => r.note }
    ],
    rows: tableRows,
    emptyText: "Belum ada transaksi selesai untuk periode analitik ini."
  });
}

export function buildStockLogsCsv(logs) {
  const header = "waktu,bahan,tipe,qty,stok_awal,stok_akhir,catatan";
  const rows = logs.map((l) =>
    [
      escapeCsvCell(l.at),
      escapeCsvCell(l.ingredient_name),
      escapeCsvCell(l.type),
      escapeCsvCell(l.qty ?? ""),
      escapeCsvCell(l.previous_stock ?? ""),
      escapeCsvCell(l.new_stock ?? ""),
      escapeCsvCell(l.notes || l.reason || "")
    ].join(",")
  );
  return `${header}\n${rows.join("\n")}`;
}

export function buildStockLogsReportPdf(logs) {
  return buildTabularPdf({
    title: "Riwayat Mutasi Stok - Samudera Jaya",
    subtitle: `Menampilkan ${logs.length} mutasi stok terbaru`,
    summaryLines: [
      `Total Entri Mutasi: ${logs.length} (Restock, Pengurangan Pesanan, & Penyesuaian Fisik)`
    ],
    columns: [
      { header: "Waktu", x: 46, maxChars: 16, getValue: (l) => String(l.at || "").slice(0, 16).replace("T", " ") },
      { header: "Bahan Baku", x: 140, maxChars: 24, bold: true, getValue: (l) => l.ingredient_name },
      { header: "Tipe", x: 268, maxChars: 12, getValue: (l) => l.type },
      {
        header: "Perubahan",
        x: 334,
        maxChars: 20,
        getValue: (l) =>
          l.previous_stock !== null && l.new_stock !== null
            ? `${l.previous_stock} -> ${l.new_stock} ${l.unit}`
            : `${l.qty ?? 0} ${l.unit}`
      },
      { header: "Catatan", x: 446, maxChars: 20, getValue: (l) => l.notes || l.reason || "-" }
    ],
    rows: logs,
    emptyText: "Belum ada riwayat mutasi stok tercatat."
  });
}

export function buildAiLogsCsv(logs) {
  const header = "timestamp,action,status,intent,model_used,latency_ms,items_count,input_preview,summary";
  const rows = logs.map((l) =>
    [
      escapeCsvCell(l.timestamp),
      escapeCsvCell(l.action),
      escapeCsvCell(l.status),
      escapeCsvCell(l.intent),
      escapeCsvCell(l.model_used),
      escapeCsvCell(l.latency_ms),
      escapeCsvCell(l.items_count),
      escapeCsvCell(l.input_preview),
      escapeCsvCell(l.summary)
    ].join(",")
  );
  return `${header}\n${rows.join("\n")}`;
}

export function buildAiLogsReportPdf(logs) {
  return buildTabularPdf({
    title: "Log Aktivitas Asisten AI - Samudera Jaya",
    subtitle: `Total Aktivitas Tercatat: ${logs.length}`,
    summaryLines: [
      `Ringkasan Log Chat AI, OCR Nota, STT Suara, Ekspor Laporan, dan Perubahan Pengaturan`
    ],
    columns: [
      { header: "Waktu", x: 46, maxChars: 16, getValue: (l) => String(l.timestamp || "").slice(0, 16).replace("T", " ") },
      { header: "Aksi", x: 138, maxChars: 14, getValue: (l) => l.action },
      { header: "Status", x: 214, maxChars: 16, bold: true, getValue: (l) => l.status },
      { header: "Model", x: 300, maxChars: 20, getValue: (l) => l.model_used || "-" },
      { header: "Latensi", x: 410, maxChars: 10, getValue: (l) => `${Math.round(l.latency_ms || 0)} ms` },
      { header: "Ringkasan", x: 458, maxChars: 18, getValue: (l) => l.summary || l.input_preview || "-" }
    ],
    rows: logs,
    emptyText: "Belum ada log aktivitas AI yang tercatat."
  });
}

export function buildPromosCsv(promos) {
  const header = "id,judul,tipe,badge,diskon_persen,menu_id,mulai,selesai,status,keterangan";
  const rows = promos.map((p) =>
    [
      escapeCsvCell(p.id),
      escapeCsvCell(p.title),
      escapeCsvCell(p.promo_type),
      escapeCsvCell(p.badge_text || ""),
      escapeCsvCell(p.discount_percent || 0),
      escapeCsvCell(p.menu_id || ""),
      escapeCsvCell(p.start_date || ""),
      escapeCsvCell(p.end_date || ""),
      escapeCsvCell(p.is_active ? "Aktif" : "Nonaktif"),
      escapeCsvCell(p.subtitle || "")
    ].join(",")
  );
  return `${header}\n${rows.join("\n")}`;
}

export function buildPromosReportPdf(promos) {
  const activeCount = promos.filter((p) => p.is_active).length;
  return buildTabularPdf({
    title: "Daftar Iklan & Promo Aktif - Samudera Jaya",
    subtitle: `Total Promo: ${promos.length} | Sedang Aktif: ${activeCount}`,
    summaryLines: [
      `Ringkasan kampanye iklan, banner, dan promo diskon katalog Samudera Jaya`
    ],
    columns: [
      { header: "ID", x: 46, maxChars: 5, getValue: (p) => `#${p.id}` },
      { header: "Judul Promo / Iklan", x: 76, maxChars: 32, bold: true, getValue: (p) => p.title },
      { header: "Tipe", x: 254, maxChars: 12, getValue: (p) => p.promo_type },
      { header: "Badge / Diskon", x: 324, maxChars: 18, getValue: (p) => (p.discount_percent > 0 ? `${p.discount_percent}% OFF` : (p.badge_text || "-")) },
      { header: "Periode", x: 422, maxChars: 18, getValue: (p) => (p.start_date || p.end_date ? `${p.start_date || "*"}..${p.end_date || "*"}` : "Harian") },
      { header: "Status", x: 506, maxChars: 10, bold: true, getValue: (p) => (p.is_active ? "Aktif" : "Jeda") }
    ],
    rows: promos,
    emptyText: "Belum ada promo atau iklan terdaftar."
  });
}
