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

  before(async () => {
    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(() => {
    resetMockStore();
  });

  test("GET /menus & GET /ingredients return synced 12 menus and 13 canonical ingredients", async () => {
    const menusRes = await fetch(`${baseUrl}/menus`);
    const menusJson = await menusRes.json();
    assert.equal(menusRes.status, 200);
    assert.equal(menusJson.data.length, SEED_MENUS.length);
    assert.equal(menusJson.data[0].name, "Mie Ayam");
    assert.equal(menusJson.data[0].price, 11000);
    assert.equal(menusJson.data[0].is_available, true);

    const ingRes = await fetch(`${baseUrl}/ingredients`);
    const ingJson = await ingRes.json();
    assert.equal(ingRes.status, 200);
    assert.equal(ingJson.data.length, 13);
    const bowl = ingJson.data.find((i) => i.name === "Kemasan Bowl");
    assert.equal(bowl.is_low_stock, true);
  });

  test("Online order -> confirm Selesai deducts stock & logs stockLogs; prevents double completion", async () => {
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
      headers: { "Content-Type": "application/json" },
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
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "Selesai" })
    });
    assert.equal(dupRes.status, 400);

    const badIdRes = await fetch(`${baseUrl}/orders/not-an-id/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "Selesai" })
    });
    assert.equal(badIdRes.status, 400);
  });

  test("Offline transaction, restock, and stock adjustment enforce validation rules", async () => {
    const badTx = await fetch(`${baseUrl}/transactions/offline`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: [{ menu_id: 1, quantity: 0 }] })
    });
    assert.equal(badTx.status, 400);

    const okTx = await fetch(`${baseUrl}/transactions/offline`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ payment_method: "tunai", items: [{ menu_id: 7, quantity: 1 }] })
    });
    assert.equal(okTx.status, 201);

    const badRestock = await fetch(`${baseUrl}/ingredients/restock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: [{ ingredient_id: 1, quantity: -100 }] })
    });
    assert.equal(badRestock.status, 400);

    const okRestock = await fetch(`${baseUrl}/ingredients/restock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source: "ai_assistant",
        items: [{ name: "Kemasan Bowl", quantity: 50 }]
      })
    });
    const restockJson = await okRestock.json();
    assert.equal(okRestock.status, 200);
    assert.equal(restockJson.data.updated_items[0].new_stock, 71);

    const badAdj = await fetch(`${baseUrl}/ingredients/1/adjust`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ new_stock: -5, reason: "Test" })
    });
    assert.equal(badAdj.status, 400);
  });

  test("Analytics summary, empty state, historical baseline, and CSV/PDF exports work", async () => {
    const anaRes = await fetch(`${baseUrl}/analytics/summary?days=7`);
    const anaJson = await anaRes.json();
    assert.equal(anaRes.status, 200);
    assert.equal(anaJson.data.is_empty, false);
    assert.ok(anaJson.data.daily_sales_trend.length >= 6);
    assert.ok(anaJson.data.restock_recommendations.length >= 1);

    const badDaysRes = await fetch(`${baseUrl}/analytics/summary?days=-3`);
    assert.equal(badDaysRes.status, 400);

    const baseRes = await fetch(`${baseUrl}/analytics/historical-baseline`);
    const baseJson = await baseRes.json();
    assert.equal(baseRes.status, 200);
    assert.equal(baseJson.data.readable_ocr_records, 20);
    assert.equal(baseJson.data.single_day_revenue_records, 17);

    const csvRes = await fetch(`${baseUrl}/reports/sales/export?format=csv`);
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get("content-type"), /text\/csv/);
    const csvBody = await csvRes.text();
    assert.match(csvBody, /^order_code,/);

    const pdfRes = await fetch(`${baseUrl}/reports/sales/export?format=pdf`);
    assert.equal(pdfRes.status, 200);
    assert.match(pdfRes.headers.get("content-type"), /application\/pdf/);
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdfBuf.subarray(0, 8).toString("latin1"), "%PDF-1.4");

    const badExport = await fetch(`${baseUrl}/reports/sales/export?format=xlsx`);
    assert.equal(badExport.status, 400);

    // Empty state test on live API
    orders.splice(0, orders.length);
    const emptyAnaRes = await fetch(`${baseUrl}/analytics/summary?days=7`);
    const emptyAnaJson = await emptyAnaRes.json();
    assert.equal(emptyAnaRes.status, 200);
    assert.equal(emptyAnaJson.data.is_empty, true);
  });
});
