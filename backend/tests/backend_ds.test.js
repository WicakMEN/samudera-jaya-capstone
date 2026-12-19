import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, before, beforeEach, after, describe } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { orders, resetMockStore, stockLogs } from "../src/data/mockStore.js";
import { SEED_INGREDIENTS, SEED_MENUS, SEED_RECIPES } from "../src/data/seedData.js";
import {
  buildSalesCsv,
  buildSalesReportPdf,
  computeAnalyticsSummary,
  filterOrdersByDateRange,
  parseDaysParam
} from "../src/utils/ropAnalytics.js";

describe("Unit Tests — ROP Analytics, Data Wrangling, & Export Helpers", () => {
  test("parseDaysParam validates positive integers and 'all'", () => {
    assert.deepEqual(parseDaysParam(undefined), { valid: true, days: 7 });
    assert.deepEqual(parseDaysParam("30"), { valid: true, days: 30 });
    assert.deepEqual(parseDaysParam("all"), { valid: true, days: "all" });
    assert.equal(parseDaysParam("0").valid, false);
    assert.equal(parseDaysParam("-5").valid, false);
    assert.equal(parseDaysParam("abc").valid, false);
  });

  test("computeAnalyticsSummary handles empty state safely without crashing", () => {
    const summary = computeAnalyticsSummary({
      orders: [],
      ingredients: SEED_INGREDIENTS,
      recipes: SEED_RECIPES,
      days: 7
    });
    assert.equal(summary.is_empty, true);
    assert.equal(summary.total_revenue, 0);
    assert.equal(summary.total_orders, 0);
    assert.deepEqual(summary.daily_sales_trend, []);
    assert.deepEqual(summary.top_menus, []);
    assert.deepEqual(summary.restock_recommendations, []);
  });

  test("computeAnalyticsSummary calculates data-driven ROP and top menus accurately", () => {
    const refDate = new Date("2026-11-30T12:00:00.000Z");
    const sampleOrders = [
      {
        order_id: 1,
        status: "Selesai",
        channel: "offline_kasir",
        total_amount: 110000,
        created_at: "2026-11-29T10:00:00.000Z",
        items: [{ menu_id: 1, menu_name: "Mie Ayam", quantity: 10, subtotal: 110000 }]
      },
      {
        order_id: 2,
        status: "Selesai",
        channel: "online_katalog",
        total_amount: 150000,
        created_at: "2026-11-30T10:00:00.000Z",
        items: [{ menu_id: 7, menu_name: "Mie Yamin Bakso", quantity: 10, subtotal: 150000 }]
      }
    ];
    const customIngredients = SEED_INGREDIENTS.map((ing) =>
      ing.id === 1 ? { ...ing, current_stock: 1800 } : { ...ing }
    );
    const summary = computeAnalyticsSummary({
      orders: sampleOrders,
      ingredients: customIngredients,
      recipes: SEED_RECIPES,
      days: 7,
      referenceDate: refDate
    });

    assert.equal(summary.is_empty, false);
    assert.equal(summary.active_sales_days, 2);
    assert.equal(summary.total_revenue, 260000);
    assert.equal(summary.total_orders, 2);
    assert.equal(summary.daily_sales_trend.length, 2);

    const mieBasahRec = summary.restock_recommendations.find((r) => r.ingredient_id === 1);
    assert.ok(mieBasahRec, "Mie Basah should be flagged by dynamic ROP when daily usage is 1500g");
    assert.equal(mieBasahRec.avg_daily_usage, 1500);
    assert.equal(mieBasahRec.calculated_rop, 2250);
    assert.equal(mieBasahRec.rop, 2250);
    assert.equal(mieBasahRec.rop_method, "data_driven");
    assert.ok(mieBasahRec.recommended_buy_qty > 0);
  });

  test("filterOrdersByDateRange validates ISO date strings and range order", () => {
    const sample = [
      { order_code: "A", created_at: "2026-11-25T10:00:00Z" },
      { order_code: "B", created_at: "2026-11-28T10:00:00Z" }
    ];
    const ok = filterOrdersByDateRange(sample, { startDate: "2026-11-26", endDate: "2026-11-30" });
    assert.equal(ok.valid, true);
    assert.equal(ok.orders.length, 1);
    assert.equal(ok.orders[0].order_code, "B");

    assert.equal(filterOrdersByDateRange(sample, { startDate: "2026-02-30" }).valid, false);
    assert.equal(
      filterOrdersByDateRange(sample, { startDate: "2026-11-30", endDate: "2026-11-25" }).valid,
      false
    );
  });

  test("buildSalesCsv escapes commas and buildSalesReportPdf generates valid PDF bytes", () => {
    const sample = [
      {
        order_code: "TRX-1",
        channel: "offline_kasir",
        payment_method: "tunai",
        total_amount: 13000,
        created_at: "2026-11-30T10:00:00.000Z",
        items: [{ menu_name: "Mie Ayam Ceker, Pangsit Goreng", quantity: 1 }]
      }
    ];
    const csv = buildSalesCsv(sample);
    assert.match(csv, /^order_code,tanggal,kanal,metode_bayar,rincian_item,total_amount,created_at/);
    assert.match(csv, /"Mie Ayam Ceker, Pangsit Goreng x1"/);

    const pdf = buildSalesReportPdf(sample, {});
    assert.equal(pdf.subarray(0, 8).toString("latin1"), "%PDF-1.4");
    assert.match(pdf.toString("latin1"), /%%EOF\s*$/);
  });
});

describe("Integration Tests — Backend REST API (/api/v1/*)", () => {
  let server;
  let baseUrl;
  let adminToken;

  before(async () => {
    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;
        resolve();
      });
    });

    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: process.env.ADMIN_USERNAME || "admin",
        password: process.env.ADMIN_PASSWORD || "samudera2026"
      })
    });
    const loginJson = await loginRes.json();
    assert.equal(loginRes.status, 200);
    adminToken = loginJson.data.token;
    assert.ok(adminToken && adminToken.includes("."), "Expected signed HMAC token");
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(() => {
    resetMockStore();
  });

  function authHeaders(extra = {}) {
    return { Authorization: `Bearer ${adminToken}`, ...extra };
  }

  test("Protected admin routes reject unauthenticated requests with 401 while public catalog remains open", async () => {
    const unauthIng = await fetch(`${baseUrl}/ingredients`);
    assert.equal(unauthIng.status, 401);
    const unauthOrders = await fetch(`${baseUrl}/orders`);
    assert.equal(unauthOrders.status, 401);
    const unauthAnalytics = await fetch(`${baseUrl}/analytics/summary`);
    assert.equal(unauthAnalytics.status, 401);

    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    assert.ok(healthRes.headers.get("x-response-time"), "Expected X-Response-Time header");
  });

  test("GET /menus & GET /ingredients return synced 12 menus and 13 canonical ingredients", async () => {
    const menusRes = await fetch(`${baseUrl}/menus`);
    const menusJson = await menusRes.json();
    assert.equal(menusRes.status, 200);
    assert.equal(menusJson.data.length, SEED_MENUS.length);
    assert.equal(menusJson.data[0].name, "Mie Ayam");
    assert.equal(menusJson.data[0].price, 11000);
    assert.equal(menusJson.data[0].is_available, true);

    const ingRes = await fetch(`${baseUrl}/ingredients`, { headers: authHeaders() });
    const ingJson = await ingRes.json();
    assert.equal(ingRes.status, 200);
    assert.equal(ingJson.data.length, 13);
    const bowl = ingJson.data.find((i) => i.name === "Kemasan Bowl");
    assert.equal(bowl.is_low_stock, true);
  });

  test("Online order -> confirm Selesai deducts stock & logs stockLogs; prevents double completion & overselling", async () => {
    const overOrder = await fetch(`${baseUrl}/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer_name: "Over",
        items: [{ menu_id: 1, quantity: 500 }]
      })
    });
    assert.equal(overOrder.status, 400);
    assert.equal((await overOrder.json()).error.code, "INSUFFICIENT_STOCK");

    const createRes = await fetch(`${baseUrl}/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer_name: "Tester",
        notes: "Pedas",
        items: [{ menu_id: 1, quantity: 2 }]
      })
    });
    const created = await createRes.json();
    assert.equal(createRes.status, 201);
    assert.equal(created.data.total_amount, 22000);
    assert.match(created.data.whatsapp_url, /^https:\/\/wa\.me\//);

    const orderId = created.data.order_id;
    const confirmRes = await fetch(`${baseUrl}/orders/${orderId}/status`, {
      method: "PATCH",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ status: "Selesai" })
    });
    const confirmed = await confirmRes.json();
    assert.equal(confirmRes.status, 200);
    const mieDeducted = confirmed.data.deducted_ingredients.find((d) => d.name === "Mie Basah");
    assert.equal(mieDeducted.deducted_qty, 300);
    assert.equal(mieDeducted.remaining_stock, 4200);
    assert.ok(stockLogs.some((l) => l.type === "deduction" && l.ingredient_id === 1));

    const dupRes = await fetch(`${baseUrl}/orders/${orderId}/status`, {
      method: "PATCH",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ status: "Selesai" })
    });
    assert.equal(dupRes.status, 400);

    const badIdRes = await fetch(`${baseUrl}/orders/not-an-id/status`, {
      method: "PATCH",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ status: "Selesai" })
    });
    assert.equal(badIdRes.status, 400);
  });

  test("Offline transaction, restock, adjustment, and stock logs enforce validation rules", async () => {
    const badTx = await fetch(`${baseUrl}/transactions/offline`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ items: [{ menu_id: 1, quantity: 0 }] })
    });
    assert.equal(badTx.status, 400);

    const okTx = await fetch(`${baseUrl}/transactions/offline`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ payment_method: "tunai", items: [{ menu_id: 7, quantity: 1 }] })
    });
    assert.equal(okTx.status, 201);

    const badRestock = await fetch(`${baseUrl}/ingredients/restock`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ items: [{ ingredient_id: 1, quantity: -100 }] })
    });
    assert.equal(badRestock.status, 400);

    const okRestock = await fetch(`${baseUrl}/ingredients/restock`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        source: "ai_assistant",
        items: [{ name: "Kemasan Bowl", quantity: 50 }]
      })
    });
    const restockJson = await okRestock.json();
    assert.equal(okRestock.status, 200);
    assert.equal(restockJson.data.updated_items[0].new_stock, 71);

    const newIngRestock = await fetch(`${baseUrl}/ingredients/restock`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        source: "ai_assistant",
        items: [{ name: "Bawang Putih", quantity: 2000, unit: "gram" }]
      })
    });
    const newIngJson = await newIngRestock.json();
    assert.equal(newIngRestock.status, 200);
    assert.equal(newIngJson.data.updated_items[0].is_new, true);
    assert.equal(newIngJson.data.updated_items[0].new_stock, 2000);

    // Same-dimension conversion: adding 0.5 kg into Bawang Putih (gram) merges as +500 gram -> 2500 gram
    const convMergeRes = await fetch(`${baseUrl}/ingredients/restock`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        source: "ai_assistant",
        items: [{ name: "Bawang Putih", quantity: 0.5, unit: "kg" }]
      })
    });
    const convMergeJson = await convMergeRes.json();
    assert.equal(convMergeRes.status, 200);
    assert.equal(convMergeJson.data.updated_items[0].is_new, false);
    assert.equal(convMergeJson.data.updated_items[0].added_qty, 500);
    assert.equal(convMergeJson.data.updated_items[0].new_stock, 2500);
    assert.equal(convMergeJson.data.updated_items[0].unit, "gram");

    // Different dimension on existing Bakso (butir): 5000 gram creates Bakso (gram) without corrupting Bakso (butir)
    const variantRes = await fetch(`${baseUrl}/ingredients/restock`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        source: "ai_assistant",
        items: [{ name: "Bakso", quantity: 5, unit: "kg" }]
      })
    });
    const variantJson = await variantRes.json();
    assert.equal(variantRes.status, 200);
    assert.equal(variantJson.data.updated_items[0].is_new, true);
    assert.equal(variantJson.data.updated_items[0].unit_variant, true);
    assert.equal(variantJson.data.updated_items[0].name, "Bakso (kg)");
    assert.equal(variantJson.data.updated_items[0].new_stock, 5);

    // Subsequent 500 gram Bakso merges cleanly into Bakso (kg) as +0.5 kg -> 5.5 kg
    const variantMergeRes = await fetch(`${baseUrl}/ingredients/restock`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        source: "ai_assistant",
        items: [{ name: "Bakso", quantity: 500, unit: "gram" }]
      })
    });
    const variantMergeJson = await variantMergeRes.json();
    assert.equal(variantMergeRes.status, 200);
    assert.equal(variantMergeJson.data.updated_items[0].is_new, false);
    assert.equal(variantMergeJson.data.updated_items[0].name, "Bakso (kg)");
    assert.equal(variantMergeJson.data.updated_items[0].added_qty, 0.5);
    assert.equal(variantMergeJson.data.updated_items[0].new_stock, 5.5);

    const badAdj = await fetch(`${baseUrl}/ingredients/1/adjust`, {
      method: "PATCH",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ new_stock: -5, reason: "Test" })
    });
    assert.equal(badAdj.status, 400);

    const logsRes = await fetch(`${baseUrl}/ingredients/logs?limit=10`, { headers: authHeaders() });
    const logsJson = await logsRes.json();
    assert.equal(logsRes.status, 200);
    assert.ok(logsJson.data.length >= 2);
    assert.ok(logsJson.data[0].ingredient_name);
  });

  test("Analytics summary, empty state, historical baseline, and CSV/PDF exports work", async () => {
    const anaRes = await fetch(`${baseUrl}/analytics/summary?days=7`, { headers: authHeaders() });
    const anaJson = await anaRes.json();
    assert.equal(anaRes.status, 200);
    assert.equal(anaJson.data.is_empty, false);
    assert.ok(anaJson.data.daily_sales_trend.length >= 6);
    assert.ok(anaJson.data.restock_recommendations.length >= 1);

    const badDaysRes = await fetch(`${baseUrl}/analytics/summary?days=-3`, { headers: authHeaders() });
    assert.equal(badDaysRes.status, 400);

    const allRes = await fetch(`${baseUrl}/analytics/summary?days=all`, { headers: authHeaders() });
    assert.equal(allRes.status, 200);

    const badRangeRes = await fetch(`${baseUrl}/analytics/summary?start_date=2026-12-10&end_date=2026-12-01`, {
      headers: authHeaders()
    });
    assert.equal(badRangeRes.status, 400);

    const todayIso = new Date().toISOString().slice(0, 10);
    const customRangeRes = await fetch(`${baseUrl}/analytics/summary?start_date=2020-01-01&end_date=${todayIso}`, {
      headers: authHeaders()
    });
    const customRangeJson = await customRangeRes.json();
    assert.equal(customRangeRes.status, 200);
    assert.equal(customRangeJson.data.period_days, "custom");

    const baseRes = await fetch(`${baseUrl}/analytics/historical-baseline`, { headers: authHeaders() });
    const baseJson = await baseRes.json();
    assert.equal(baseRes.status, 200);
    assert.equal(baseJson.data.readable_ocr_records, 20);
    assert.equal(baseJson.data.single_day_revenue_records, 17);

    const csvRes = await fetch(`${baseUrl}/reports/sales/export?format=csv`, { headers: authHeaders() });
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get("content-type"), /text\/csv/);
    const csvBody = await csvRes.text();
    assert.match(csvBody, /^order_code,/);

    const pdfRes = await fetch(`${baseUrl}/reports/sales/export?format=pdf`, { headers: authHeaders() });
    assert.equal(pdfRes.status, 200);
    assert.match(pdfRes.headers.get("content-type"), /application\/pdf/);
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdfBuf.subarray(0, 8).toString("latin1"), "%PDF-1.4");

    const badExport = await fetch(`${baseUrl}/reports/sales/export?format=xlsx`, { headers: authHeaders() });
    assert.equal(badExport.status, 400);

    // Empty state test on live API
    orders.splice(0, orders.length);
    const emptyAnaRes = await fetch(`${baseUrl}/analytics/summary?days=7`, { headers: authHeaders() });
    const emptyAnaJson = await emptyAnaRes.json();
    assert.equal(emptyAnaRes.status, 200);
    assert.equal(emptyAnaJson.data.is_empty, true);
  });

  test("Menu CRUD, photo upload, and multi-report PDF/CSV exports work cleanly", async () => {
    // 1. Create Menu
    const badCreate = await fetch(`${baseUrl}/menus`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ name: "X", price: 0 })
    });
    assert.equal(badCreate.status, 400);

    const createRes = await fetch(`${baseUrl}/menus`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        name: "Es Jeruk Peras",
        category: "Minuman",
        price: 6000,
        description: "Jeruk peras segar"
      })
    });
    const createdJson = await createRes.json();
    assert.equal(createRes.status, 201);
    const createdId = createdJson.data.id;
    assert.equal(createdJson.data.name, "Es Jeruk Peras");
    assert.equal(createdJson.data.price, 6000);
    assert.equal(createdJson.data.is_available, true);

    // 2. Update Menu price
    const patchRes = await fetch(`${baseUrl}/menus/${createdId}`, {
      method: "PATCH",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ price: 7500 })
    });
    const patchJson = await patchRes.json();
    assert.equal(patchRes.status, 200);
    assert.equal(patchJson.data.price, 7500);

    // 3. Upload Menu Photo (with clean file removal afterwards)
    const fakeJpg = new Blob([Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])], { type: "image/jpeg" });
    const form = new FormData();
    form.append("photo", fakeJpg, "es-jeruk.jpg");
    const photoRes = await fetch(`${baseUrl}/menus/${createdId}/photo`, {
      method: "POST",
      headers: authHeaders(),
      body: form
    });
    const photoJson = await photoRes.json();
    assert.equal(photoRes.status, 200);
    const imgUrl = photoJson.data.image_url;
    assert.match(imgUrl, /^\/uploads\/menus\/menu-.*\.jpg$/);

    const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const uploadedDiskPath = path.join(backendRoot, imgUrl.replace(/^\//, ""));
    try {
      assert.equal(fs.existsSync(uploadedDiskPath), true);
    } finally {
      if (fs.existsSync(uploadedDiskPath)) fs.unlinkSync(uploadedDiskPath);
    }

    // 4. Unified Multi-Report PDF/CSV Exports
    for (const rtype of ["sales", "analytics", "menus", "promos", "low_stock", "inventory", "stock_logs", "ai_logs"]) {
      const repPdf = await fetch(`${baseUrl}/reports/export?type=${rtype}&format=pdf`, { headers: authHeaders() });
      assert.equal(repPdf.status, 200, `Expected 200 PDF for ${rtype}`);
      assert.match(repPdf.headers.get("content-type"), /application\/pdf/);
      const buf = Buffer.from(await repPdf.arrayBuffer());
      assert.equal(buf.subarray(0, 8).toString("latin1"), "%PDF-1.4");
    }

    const menusCsv = await fetch(`${baseUrl}/reports/export?type=menus&format=csv`, { headers: authHeaders() });
    assert.equal(menusCsv.status, 200);
    assert.match(await menusCsv.text(), /^id,nama_menu,kategori,harga/);

    const badType = await fetch(`${baseUrl}/reports/export?type=unknown&format=pdf`, { headers: authHeaders() });
    assert.equal(badType.status, 400);

    // 5. Delete Created Menu
    const delRes = await fetch(`${baseUrl}/menus/${createdId}`, {
      method: "DELETE",
      headers: authHeaders()
    });
    assert.equal(delRes.status, 200);
  });

  test("Promotions CRUD, photo upload, public filtering, and automatic discount order pricing", async () => {
    const unauthAdmin = await fetch(`${baseUrl}/promos/admin`);
    assert.equal(unauthAdmin.status, 401);

    const pubRes = await fetch(`${baseUrl}/promos`);
    const pubJson = await pubRes.json();
    assert.equal(pubRes.status, 200);
    assert.ok(pubJson.data.length >= 2);

    // Create 20% discount promo on Menu #1 (base price 11000 -> 8800)
    const createRes = await fetch(`${baseUrl}/promos`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        title: "Diskon 20% Mie Ayam Siang",
        promo_type: "discount",
        discount_percent: 20,
        menu_id: 1,
        banner_color: "crimson",
        is_active: true
      })
    });
    const createdJson = await createRes.json();
    assert.equal(createRes.status, 201);
    const promoId = createdJson.data.id;

    // Verify discounted price appears on GET /menus & applies to POST /orders
    const menusRes = await fetch(`${baseUrl}/menus`);
    const mieAyam = (await menusRes.json()).data.find((m) => m.id === 1);
    assert.equal(mieAyam.original_price, 11000);
    assert.equal(mieAyam.price, 8800);
    assert.equal(mieAyam.promo_discount_percent, 20);

    const orderRes = await fetch(`${baseUrl}/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customer_name: "Pembeli Promo", items: [{ menu_id: 1, quantity: 2 }] })
    });
    const orderJson = await orderRes.json();
    assert.equal(orderRes.status, 201);
    assert.equal(orderJson.data.total_amount, 17600);

    // Upload promo photo and clean up file on disk
    const fakeJpg = new Blob([Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])], { type: "image/jpeg" });
    const form = new FormData();
    form.append("photo", fakeJpg, "banner.jpg");
    const photoRes = await fetch(`${baseUrl}/promos/${promoId}/photo`, {
      method: "POST",
      headers: authHeaders(),
      body: form
    });
    const photoJson = await photoRes.json();
    assert.equal(photoRes.status, 200);
    assert.match(photoJson.data.image_url, /^\/uploads\/promos\/promo-.*\.jpg$/);

    const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const uploadedPath = path.join(backendRoot, photoJson.data.image_url.replace(/^\//, ""));
    try {
      assert.equal(fs.existsSync(uploadedPath), true);
    } finally {
      if (fs.existsSync(uploadedPath)) fs.unlinkSync(uploadedPath);
    }

    // Pause promo -> reverts menu price cleanly & excludes from public /promos
    const pauseRes = await fetch(`${baseUrl}/promos/${promoId}`, {
      method: "PATCH",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ is_active: false })
    });
    assert.equal(pauseRes.status, 200);

    const menusAfterPause = await (await fetch(`${baseUrl}/menus`)).json();
    const mieAfter = menusAfterPause.data.find((m) => m.id === 1);
    assert.equal(mieAfter.price, 11000);

    const delRes = await fetch(`${baseUrl}/promos/${promoId}`, {
      method: "DELETE",
      headers: authHeaders()
    });
    assert.equal(delRes.status, 200);
  });

  test("Store location endpoint, delivery GPS quote, scheduled pickup, and pay-first anti-fake-order guards", async () => {
    // 1. Public store location + Haversine quote without requiring login
    const locRes = await fetch(`${baseUrl}/store/location?lat=-6.955&lng=107.740`);
    assert.equal(locRes.status, 200);
    const locJson = await locRes.json();
    assert.equal(locJson.data.lat, -6.9478799);
    assert.equal(locJson.data.lng, 107.7336231);
    assert.equal(locJson.data.google_maps_url, "https://maps.app.goo.gl/vnAQk8YVeSqPTv9g6");
    assert.ok(locJson.data.quote.distance_km > 0);

    // 2. Security guard: reject delivery & scheduled pickup without payment proof or valid WA phone
    const badNoProof = await fetch(`${baseUrl}/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer_name: "Fake Bot",
        customer_phone: "081234567890",
        fulfillment_type: "delivery",
        buyer_lat: -6.955,
        buyer_lng: 107.74,
        payment_method: "qris",
        payment_proof_url: "/uploads/payments/nonexistent-fake.jpg",
        items: [{ menu_id: 1, quantity: 1 }]
      })
    });
    assert.equal(badNoProof.status, 400);
    assert.equal((await badNoProof.json()).error.code, "PAYMENT_PROOF_REQUIRED");

    const badCod = await fetch(`${baseUrl}/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer_name: "COD Tester",
        customer_phone: "081234567890",
        fulfillment_type: "scheduled_pickup",
        scheduled_date: "2099-01-01",
        scheduled_time: "12:30",
        payment_method: "tunai",
        items: [{ menu_id: 1, quantity: 1 }]
      })
    });
    assert.equal(badCod.status, 400);
    assert.equal((await badCod.json()).error.code, "PAYMENT_REQUIRED");

    // 3. Upload valid payment proof publicly (no buyer login needed)
    const fakePng = new Blob([Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], {
      type: "image/png"
    });
    const form = new FormData();
    form.append("photo", fakePng, "bukti-qris.png");
    const uploadRes = await fetch(`${baseUrl}/uploads/payment-proof`, {
      method: "POST",
      body: form
    });
    assert.equal(uploadRes.status, 201);
    const proofUrl = (await uploadRes.json()).data.image_url;
    assert.match(proofUrl, /^\/uploads\/payments\/proof-.*\.png$/);

    const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const uploadedPath = path.join(backendRoot, proofUrl.replace(/^\//, ""));

    try {
      // 4. Reject past schedule or out-of-hours schedule even with proof
      const badTime = await fetch(`${baseUrl}/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer_name: "Early Bird",
          customer_phone: "081234567890",
          fulfillment_type: "scheduled_pickup",
          scheduled_date: "2020-01-01",
          scheduled_time: "12:00",
          payment_method: "qris",
          payment_proof_url: proofUrl,
          items: [{ menu_id: 1, quantity: 1 }]
        })
      });
      assert.equal(badTime.status, 400);
      assert.equal((await badTime.json()).error.code, "INVALID_SCHEDULE");

      // 4B. Unrestricted future scheduled pickup (e.g., +45 days ahead at 08:15 WIB -> 201, does NOT deduct today's stock early)
      const farFutureDate = new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10);
      const stockBeforeSched = (await (await fetch(`${baseUrl}/ingredients`, { headers: authHeaders() })).json()).data
        .find((i) => i.id === 1).current_stock;
      const schedRes = await fetch(`${baseUrl}/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer_name: "Preorder Acara +45 Hari",
          customer_phone: "081234567891",
          fulfillment_type: "scheduled_pickup",
          scheduled_date: farFutureDate,
          scheduled_time: "08:15",
          payment_method: "transfer",
          payment_proof_url: proofUrl,
          items: [{ menu_id: 1, quantity: 3 }]
        })
      });
      assert.equal(schedRes.status, 201);
      const schedData = (await schedRes.json()).data;
      assert.equal(schedData.scheduled_at, `${farFutureDate} 08:15 WIB`);
      assert.equal(schedData.items.length, 1);
      const stockAfterSched = (await (await fetch(`${baseUrl}/ingredients`, { headers: authHeaders() })).json()).data
        .find((i) => i.id === 1).current_stock;
      assert.equal(stockAfterSched, stockBeforeSched, "Scheduled order should not deduct stock before cashier completes it");

      // 4C. Public receipt lookup & buyer self-cancel with Code + PIN
      const badLookup = await fetch(`${baseUrl}/orders/lookup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_code: schedData.order_code, pickup_pin: "SJ-0000" })
      });
      assert.equal(badLookup.status, 404);

      const goodLookup = await fetch(`${baseUrl}/orders/lookup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_code: schedData.order_code, pickup_pin: schedData.pickup_pin })
      });
      assert.equal(goodLookup.status, 200);
      assert.equal((await goodLookup.json()).data.items[0].menu_id, 1);

      const badCancel = await fetch(`${baseUrl}/orders/cancel-by-buyer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_code: schedData.order_code, pickup_pin: "SJ-0000" })
      });
      assert.equal(badCancel.status, 404);

      const goodCancel = await fetch(`${baseUrl}/orders/cancel-by-buyer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_code: schedData.order_code, pickup_pin: schedData.pickup_pin })
      });
      assert.equal(goodCancel.status, 200);
      assert.equal((await goodCancel.json()).data.status, "Dibatalkan");

      // 5. Valid Delivery Order (>2km -> adds delivery fee + generates PIN + Menunggu Verifikasi)
      const delivRes = await fetch(`${baseUrl}/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer_name: "Pembeli Maps",
          customer_phone: "081234567899",
          fulfillment_type: "delivery",
          buyer_lat: -6.975,
          buyer_lng: 107.75,
          delivery_address: "Jl. Raya Cileunyi Depan Minimarket",
          payment_method: "qris",
          payment_proof_url: proofUrl,
          items: [{ menu_id: 1, quantity: 1 }]
        })
      });
      assert.equal(delivRes.status, 201);
      const delivData = (await delivRes.json()).data;
      assert.equal(delivData.payment_status, "Menunggu Verifikasi");
      assert.match(delivData.pickup_pin, /^SJ-\d{4}$/);
      assert.ok(delivData.distance_km > 2);
      assert.ok(delivData.delivery_fee > 0);
      assert.equal(delivData.total_amount, 11000 + delivData.delivery_fee);

      // 6. Block completing order before Cashier verifies payment as Lunas
      const blockComplete = await fetch(`${baseUrl}/orders/${delivData.order_id}/status`, {
        method: "PATCH",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ status: "Selesai" })
      });
      assert.equal(blockComplete.status, 400);
      assert.equal((await blockComplete.json()).error.code, "PAYMENT_NOT_VERIFIED");

      // 7. Approve payment -> complete order succeeds & deducts stock
      const payOk = await fetch(`${baseUrl}/orders/${delivData.order_id}/payment`, {
        method: "PATCH",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ action: "approve" })
      });
      assert.equal(payOk.status, 200);
      assert.equal((await payOk.json()).data.payment_status, "Lunas");

      const completeOk = await fetch(`${baseUrl}/orders/${delivData.order_id}/status`, {
        method: "PATCH",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ status: "Selesai" })
      });
      assert.equal(completeOk.status, 200);
    } finally {
      if (fs.existsSync(uploadedPath)) fs.unlinkSync(uploadedPath);
    }
  });

  test("Optional customer auth, register, forgot/reset password, Google OAuth, role guard, and HTML email previews", async () => {
    const serverOrigin = baseUrl.replace(/\/api\/v1$/, "");

    // 1. Auth config
    const cfgRes = await fetch(`${baseUrl}/auth/config`);
    assert.equal(cfgRes.status, 200);
    assert.equal((await cfgRes.json()).data.auth_optional_for_buyers, true);

    // 2. Register optional buyer account + receive Welcome Email HTML preview
    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Budi Pembeli",
        email: "budi@example.com",
        phone: "081234567890",
        password: "rahasia123"
      })
    });
    assert.equal(regRes.status, 201);
    const regJson = (await regRes.json()).data;
    assert.equal(regJson.user.role, "customer");
    assert.match(regJson.email_preview_url, /^\/api\/v1\/emails\/preview\//);

    const welcomeHtml = await (await fetch(`${serverOrigin}${regJson.email_preview_url}`)).text();
    assert.match(welcomeHtml, /Selamat Datang|Akun Anda Berhasil Terhubung/);

    // Duplicate email rejected
    const dupReg = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Budi 2", email: "budi@example.com", password: "rahasia123" })
    });
    assert.equal(dupReg.status, 409);

    // 3. Customer token is blocked from admin routes (403) while permitted on /auth/me & /my/orders
    const custHeaders = { Authorization: `Bearer ${regJson.token}` };
    const custAdminAttempt = await fetch(`${baseUrl}/ingredients`, { headers: custHeaders });
    assert.equal(custAdminAttempt.status, 403);

    const meRes = await fetch(`${baseUrl}/auth/me`, { headers: custHeaders });
    assert.equal(meRes.status, 200);
    assert.equal((await meRes.json()).data.email, "budi@example.com");

    // 4. Order placed while logged in attaches user_id, sends Order Receipt Email, and appears in /my/orders
    const ordRes = await fetch(`${baseUrl}/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...custHeaders },
      body: JSON.stringify({
        customer_name: "Budi Pembeli",
        items: [{ menu_id: 1, quantity: 1 }]
      })
    });
    assert.equal(ordRes.status, 201);
    const ordData = (await ordRes.json()).data;
    assert.equal(ordData.customer_email, "budi@example.com");
    assert.match(ordData.email_preview_url, /^\/api\/v1\/emails\/preview\//);

    const myOrds = await (await fetch(`${baseUrl}/my/orders`, { headers: custHeaders })).json();
    assert.equal(myOrds.data.length, 1);
    assert.equal(myOrds.data[0].order_code, ordData.order_code);

    // 5. Forgot password -> HTML email preview with 6-digit OTP -> reset password -> verify new login
    const forgotRes = await fetch(`${baseUrl}/auth/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "budi@example.com" })
    });
    assert.equal(forgotRes.status, 200);
    const forgotData = (await forgotRes.json()).data;
    assert.match(forgotData.preview_url, /^\/api\/v1\/emails\/preview\//);

    const resetHtml = await (await fetch(`${serverOrigin}${forgotData.preview_url}`)).text();
    const otpMatch = resetHtml.match(/Kode Reset Password<\/div>[\s\S]*?>\s*(\d{6})\s*<\/div>/);
    assert.ok(otpMatch, "Expected 6-digit OTP inside reset HTML email");
    const otpCode = otpMatch[1];

    const resetRes = await fetch(`${baseUrl}/auth/reset-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "budi@example.com",
        otp: otpCode,
        new_password: "baruPassword2026"
      })
    });
    assert.equal(resetRes.status, 200);

    // Reuse OTP rejected
    const reuseOtp = await fetch(`${baseUrl}/auth/reset-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "budi@example.com", otp: otpCode, new_password: "otherPassword1" })
    });
    assert.equal(reuseOtp.status, 400);

    // Old password rejected, new password succeeds
    const oldLogin = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: "budi@example.com", password: "rahasia123" })
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: "budi@example.com", password: "baruPassword2026" })
    });
    assert.equal(newLogin.status, 200);

    // 6. Google OAuth login (mocking Google tokeninfo endpoint)
    const prevGoogleId = process.env.GOOGLE_CLIENT_ID;
    const origFetch = globalThis.fetch;
    process.env.GOOGLE_CLIENT_ID = "test-google-client-id.apps.googleusercontent.com";
    globalThis.fetch = async (url, opts) => {
      if (String(url).startsWith("https://oauth2.googleapis.com/tokeninfo")) {
        return new Response(
          JSON.stringify({
            aud: "test-google-client-id.apps.googleusercontent.com",
            sub: "google-sub-999",
            email: "sari.google@example.com",
            email_verified: "true",
            name: "Sari Google",
            picture: "https://example.com/avatar.png"
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return origFetch(url, opts);
    };
    try {
      const gRes = await origFetch(`${baseUrl}/auth/google`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential: "mock-google-id-token" })
      });
      assert.equal(gRes.status, 200);
      const gData = (await gRes.json()).data;
      assert.equal(gData.user.email, "sari.google@example.com");
      assert.equal(gData.user.has_google, true);
      assert.equal(gData.is_new_user, true);
    } finally {
      globalThis.fetch = origFetch;
      if (prevGoogleId === undefined) delete process.env.GOOGLE_CLIENT_ID;
      else process.env.GOOGLE_CLIENT_ID = prevGoogleId;
    }

    // 7. Admin emails outbox & test email endpoint
    const testMailRes = await fetch(`${baseUrl}/admin/emails/test`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ to_email: "admin@samuderajaya.id" })
    });
    assert.equal(testMailRes.status, 200);

    const mailList = await fetch(`${baseUrl}/admin/emails?limit=20`, { headers: authHeaders() });
    assert.equal(mailList.status, 200);
    const mailRows = (await mailList.json()).data;
    assert.ok(mailRows.length >= 4, "Expected welcome, order receipt, password reset, Google welcome, and test emails logged");
  });

  test("Custom AI-generated document export endpoint renders multi-section PDF, Excel UTF-8 CSV, and Markdown", async () => {
    const sampleDoc = {
      title: "Laporan Penjualan Hari Ini & Strategi Besok",
      subtitle: "Disusun otomatis oleh Asisten AI dari data live Neon",
      filename_slug: "penjualan-hari-ini-strategi",
      summary_metrics: [
        { label: "Omzet Hari Ini", value: "Rp275.000" },
        { label: "Total Porsi", value: "21 porsi" },
        { label: "Menu Terlaris", value: "Mie Ayam (12)" },
        { label: "Stok Kritis", value: "1 bahan" }
      ],
      sections: [
        {
          heading: "Ringkasan Performa Harian",
          paragraphs: ["Penjualan didominasi Mie Ayam saat jam makan siang dengan rasio QRIS meningkat 18%."],
          bullets: ["Mie Ayam terjual 12 porsi", "Es Teh Manis terjual 9 porsi"]
        }
      ],
      table: {
        title: "Rincian Menu Terjual Hari Ini",
        columns: ["Nama Menu", "Porsi", "Omzet", "Status"],
        rows: [
          ["Mie Ayam", "12 porsi", "Rp132.000", "Terlaris"],
          ["Mie Bakso Kuah", "6 porsi", "Rp90.000", "Stabil"],
          ["Es Teh Manis", "9 porsi", "Rp36.000", "Pendamping"]
        ]
      },
      recommendations: [
        "Siapkan ekstra 2 kg Mie Basah untuk jam makan siang besok.",
        "Pasang promo bundle Mie Ayam + Es Teh Manis untuk meningkatkan AOV."
      ]
    };

    const unauth = await fetch(`${baseUrl}/reports/custom-export`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ document: sampleDoc, format: "pdf" })
    });
    assert.equal(unauth.status, 401);

    const pdfRes = await fetch(`${baseUrl}/reports/custom-export`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ document: sampleDoc, format: "pdf" })
    });
    assert.equal(pdfRes.status, 200);
    assert.match(pdfRes.headers.get("content-type"), /application\/pdf/);
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdfBuf.subarray(0, 8).toString("latin1"), "%PDF-1.4");
    assert.ok(pdfBuf.length > 1200, "Custom AI PDF should have non-trivial rendered content");

    const csvRes = await fetch(`${baseUrl}/reports/custom-export`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ document: sampleDoc, format: "csv" })
    });
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get("content-type"), /text\/csv/);
    const csvBuf = Buffer.from(await csvRes.arrayBuffer());
    assert.deepEqual([...csvBuf.subarray(0, 3)], [0xef, 0xbb, 0xbf], "CSV should include UTF-8 BOM bytes for Excel");
    const csvText = csvBuf.subarray(3).toString("utf8");
    assert.match(csvText, /Nama Menu,Porsi,Omzet,Status/);
    assert.match(csvText, /Mie Ayam,12 porsi/);

    const mdRes = await fetch(`${baseUrl}/reports/custom-export`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ document: sampleDoc, format: "md" })
    });
    assert.equal(mdRes.status, 200);
    const mdText = await mdRes.text();
    assert.match(mdText, /# Laporan Penjualan Hari Ini/);
    assert.match(mdText, /\| Nama Menu \| Porsi \| Omzet \| Status \|/);
  });

  test("QA Regression TC010/TC027 & Bu Sandra WA: multi-order queue stays intact, WA points to 6282233097384, and stock=0 blocks offline POS", async () => {
    // 1. Verify /store/location exposes Bu Sandra's real WhatsApp number
    const locRes = await fetch(`${baseUrl}/store/location`);
    assert.equal(locRes.status, 200);
    const locData = (await locRes.json()).data;
    assert.equal(locData.whatsapp_number, "6282233097384");
    assert.equal(locData.whatsapp_display, "+62 822-3309-7384");

    // 2. TC010: Create 5 concurrent pending orders, complete 1 -> 4 others must remain Menunggu Konfirmasi
    const createdIds = [];
    for (let i = 1; i <= 5; i += 1) {
      const r = await fetch(`${baseUrl}/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer_name: `Antrean QA ${i}`,
          items: [{ menu_id: 1, quantity: 1 }]
        })
      });
      assert.equal(r.status, 201);
      const d = (await r.json()).data;
      assert.ok(d.whatsapp_url.startsWith("https://wa.me/6282233097384?text="));
      createdIds.push(d.order_id);
    }

    const doneOne = await fetch(`${baseUrl}/orders/${createdIds[0]}/status`, {
      method: "PATCH",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ status: "Selesai" })
    });
    assert.equal(doneOne.status, 200);

    const listRes = await fetch(`${baseUrl}/orders`, { headers: authHeaders() });
    assert.equal(listRes.status, 200);
    const allOrders = (await listRes.json()).data;
    const stillPending = createdIds
      .slice(1)
      .map((id) => allOrders.find((o) => o.order_id === id))
      .filter((o) => o && o.status === "Menunggu Konfirmasi");
    assert.equal(stillPending.length, 4, "Remaining 4 queued orders must stay pending after completing 1 order");

    // 3. TC027: Set an ingredient stock to 0 -> dependent menu becomes unavailable & offline POS rejects HTTP 400
    const ingRes = await fetch(`${baseUrl}/ingredients`, { headers: authHeaders() });
    const tehSosro = (await ingRes.json()).data.find((i) => i.name === "Teh Botol Sosro");
    assert.ok(tehSosro, "Teh Botol Sosro should exist");
    const prevStock = tehSosro.current_stock;

    const zeroRes = await fetch(`${baseUrl}/ingredients/${tehSosro.id}/adjust`, {
      method: "PATCH",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ new_stock: 0, reason: "QA TC027 cek stok habis 0" })
    });
    assert.equal(zeroRes.status, 200);

    const menusAfter = (await (await fetch(`${baseUrl}/menus`)).json()).data;
    const tehMenu = menusAfter.find((m) => m.name === "Teh Botol Sosro");
    assert.ok(tehMenu);
    assert.equal(tehMenu.max_servings_available, 0);
    assert.equal(tehMenu.is_available, false);

    const offlineBlocked = await fetch(`${baseUrl}/transactions/offline`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        payment_method: "tunai",
        items: [{ menu_id: tehMenu.id, quantity: 1 }]
      })
    });
    assert.equal(offlineBlocked.status, 400);

    // Restore stock cleanly
    await fetch(`${baseUrl}/ingredients/${tehSosro.id}/adjust`, {
      method: "PATCH",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ new_stock: prevStock, reason: "Restore pasca QA TC027" })
    });
  });
});
