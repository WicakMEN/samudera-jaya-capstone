import { isDbEnabled, getPool } from "../db/index.js";
import * as mock from "./mockStore.js";
import { computeAnalyticsSummary, filterOrdersByDateRange } from "../utils/ropAnalytics.js";

function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function useDb() {
  return isDbEnabled();
}

function db() {
  return getPool();
}

// ---------- helpers ----------
async function dbGetMenusWithAvailability() {
  const pool = db();
  const menusRes = await pool.query("SELECT * FROM menus ORDER BY id");
  const ingRes = await pool.query("SELECT * FROM ingredients");
  const recRes = await pool.query("SELECT * FROM recipes");
  const ingredients = ingRes.rows;
  const recipesByMenu = new Map();
  for (const r of recRes.rows) {
    if (!recipesByMenu.has(r.menu_id)) recipesByMenu.set(r.menu_id, []);
    recipesByMenu.get(r.menu_id).push(r);
  }
  return menusRes.rows.map((m) => {
    const recs = recipesByMenu.get(m.id) || [];
    let minServings = Infinity;
    for (const r of recs) {
      const ing = ingredients.find((i) => i.id === r.ingredient_id);
      if (!ing) { minServings = 0; break; }
      const possible = Math.floor(Number(ing.current_stock) / Number(r.qty_per_serving));
      if (possible < minServings) minServings = possible;
    }
    const maxServings = minServings === Infinity ? 0 : minServings;
    return {
      id: m.id,
      name: m.name,
      category: m.category,
      price: Number(m.price),
      description: m.description,
      image_url: m.image_url,
      is_available: maxServings > 0,
      max_servings_available: maxServings
    };
  });
}

async function dbGetIngredients() {
  const { rows } = await db().query("SELECT * FROM ingredients ORDER BY id");
  return rows.map((i) => ({
    id: i.id,
    name: i.name,
    current_stock: Number(i.current_stock),
    unit: i.unit,
    rop: Number(i.rop),
    updated_at: i.updated_at,
    is_low_stock: Number(i.current_stock) <= Number(i.rop)
  }));
}

async function dbGetRecipes() {
  const { rows } = await db().query("SELECT * FROM recipes");
  // group by menu_id
  const map = {};
  for (const r of rows) {
    if (!map[r.menu_id]) map[r.menu_id] = [];
    map[r.menu_id].push({ ingredient_id: r.ingredient_id, qty_per_serving: Number(r.qty_per_serving) });
  }
  return map;
}

async function dbGetOrders(status) {
  const pool = db();
  let sql = "SELECT * FROM orders ORDER BY created_at DESC, id DESC";
  const params = [];
  if (status) {
    sql = "SELECT * FROM orders WHERE status=$1 ORDER BY created_at DESC, id DESC";
    params.push(status);
  }
  const ordersRes = await pool.query(sql, params);
  const ids = ordersRes.rows.map((o) => o.id);
  let itemsByOrder = new Map();
  if (ids.length) {
    const itemsRes = await pool.query("SELECT * FROM order_items WHERE order_id = ANY($1::int[])", [ids]);
    for (const it of itemsRes.rows) {
      if (!itemsByOrder.has(it.order_id)) itemsByOrder.set(it.order_id, []);
      itemsByOrder.get(it.order_id).push({
        menu_id: it.menu_id,
        menu_name: it.menu_name,
        quantity: it.quantity,
        subtotal: Number(it.subtotal)
      });
    }
  }
  return ordersRes.rows.map((o) => ({
    order_id: o.id,
    order_code: o.order_code,
    customer_name: o.customer_name,
    channel: o.channel,
    payment_method: o.payment_method,
    status: o.status,
    notes: o.notes,
    total_amount: Number(o.total_amount),
    items: itemsByOrder.get(o.id) || [],
    created_at: o.created_at
  }));
}

async function nextOrderIdCode(prefix) {
  const pool = db();
  const { rows } = await pool.query("SELECT COALESCE(MAX(id),100) AS m FROM orders");
  const nextId = rows[0].m + 1;
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return { nextId, code: `${prefix}-${datePart}-${nextId}` };
}

// ---------- public API ----------

export async function getMenus() {
  if (!useDb()) {
    return mock.menus.map((m) => {
      const maxServings = mock.computeMaxServings(m.id);
      return { ...m, is_available: maxServings > 0, max_servings_available: maxServings };
    });
  }
  return dbGetMenusWithAvailability();
}

export async function getMenuById(id) {
  const menus = await getMenus();
  return menus.find((m) => m.id === Number(id)) || null;
}

export async function getIngredients() {
  if (!useDb()) {
    return mock.ingredients.map((ing) => ({ ...ing, is_low_stock: ing.current_stock <= ing.rop }));
  }
  return dbGetIngredients();
}

export async function getIngredientByIdOrName(id, name) {
  const ings = await getIngredients();
  return ings.find((i) => (id && i.id === Number(id)) || (name && i.name.toLowerCase() === String(name).toLowerCase())) || null;
}

export async function getRecipes() {
  if (!useDb()) {
    return mock.recipes;
  }
  return dbGetRecipes();
}

export async function getOrders(status) {
  if (!useDb()) {
    const filtered = status ? mock.orders.filter((o) => o.status === status) : mock.orders;
    return filtered.map((o) => ({ ...o }));
  }
  return dbGetOrders(status);
}

export async function createOrder({ customer_name, notes, itemsResolved }) {
  if (!useDb()) {
    const nextId = mock.orders.length > 0 ? Math.max(...mock.orders.map((o) => o.order_id)) + 1 : 101;
    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const orderCode = `ORD-${datePart}-${nextId}`;
    const newOrder = {
      order_id: nextId,
      order_code: orderCode,
      customer_name,
      channel: "online_katalog",
      status: "Menunggu Konfirmasi",
      notes,
      total_amount: itemsResolved.reduce((a, i) => a + i.subtotal, 0),
      items: itemsResolved,
      created_at: new Date().toISOString()
    };
    mock.orders.unshift(newOrder);
    return newOrder;
  }
  const pool = db();
  const { nextId, code } = await nextOrderIdCode("ORD");
  const total = itemsResolved.reduce((a, i) => a + i.subtotal, 0);
  const res = await pool.query(
    "INSERT INTO orders (id,order_code,customer_name,channel,status,notes,total_amount,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,NOW()) RETURNING *",
    [nextId, code, customer_name, "online_katalog", "Menunggu Konfirmasi", notes, total]
  );
  for (const it of itemsResolved) {
    await pool.query(
      "INSERT INTO order_items (order_id,menu_id,menu_name,quantity,subtotal) VALUES ($1,$2,$3,$4,$5)",
      [nextId, it.menu_id, it.menu_name, it.quantity, it.subtotal]
    );
  }
  await pool.query("SELECT setval(pg_get_serial_sequence('orders','id'), (SELECT COALESCE(MAX(id),1) FROM orders))");
  return {
    order_id: nextId,
    order_code: code,
    customer_name,
    channel: "online_katalog",
    status: "Menunggu Konfirmasi",
    notes,
    total_amount: total,
    items: itemsResolved,
    created_at: res.rows[0].created_at
  };
}

export async function createOfflineTransaction({ payment_method, notes, itemsResolved }) {
  if (!useDb()) {
    const nextId = mock.orders.length > 0 ? Math.max(...mock.orders.map((o) => o.order_id)) + 1 : 101;
    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const orderCode = `TRX-${datePart}-${nextId}`;
    const newTrx = {
      order_id: nextId,
      order_code: orderCode,
      customer_name: "Pelanggan Kasir",
      channel: "offline_kasir",
      payment_method,
      status: "Selesai",
      notes,
      total_amount: itemsResolved.reduce((a, i) => a + i.subtotal, 0),
      items: itemsResolved,
      created_at: new Date().toISOString()
    };
    mock.orders.unshift(newTrx);
    const deduction = mock.deductIngredientsForItems(itemsResolved, `Transaksi kasir ${orderCode}`);
    return { order: newTrx, deduction };
  }
  const pool = db();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const maxRes = await client.query("SELECT COALESCE(MAX(id),100) AS m FROM orders");
    const nextId = maxRes.rows[0].m + 1;
    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const code = `TRX-${datePart}-${nextId}`;
    const total = itemsResolved.reduce((a, i) => a + i.subtotal, 0);

    const res = await client.query(
      "INSERT INTO orders (id,order_code,customer_name,channel,payment_method,status,notes,total_amount,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NOW()) RETURNING *",
      [nextId, code, "Pelanggan Kasir", "offline_kasir", payment_method, "Selesai", notes, total]
    );
    for (const it of itemsResolved) {
      await client.query(
        "INSERT INTO order_items (order_id,menu_id,menu_name,quantity,subtotal) VALUES ($1,$2,$3,$4,$5)",
        [nextId, it.menu_id, it.menu_name, it.quantity, it.subtotal]
      );
    }
    await client.query("SELECT setval(pg_get_serial_sequence('orders','id'), (SELECT COALESCE(MAX(id),1) FROM orders))");
    const deduction = await deductForItemsWithClient(client, itemsResolved, `Transaksi kasir ${code}`);
    await client.query("COMMIT");

    return {
      order: {
        order_id: nextId,
        order_code: code,
        channel: "offline_kasir",
        status: "Selesai",
        total_amount: total,
        items: itemsResolved,
        created_at: res.rows[0].created_at
      },
      deduction
    };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

async function deductForItemsWithClient(client, items, note = "Pemotongan stok otomatis dari pesanan selesai") {
  const recRes = await client.query("SELECT * FROM recipes");
  const recipes = {};
  for (const r of recRes.rows) {
    if (!recipes[r.menu_id]) recipes[r.menu_id] = [];
    recipes[r.menu_id].push({ ingredient_id: r.ingredient_id, qty_per_serving: Number(r.qty_per_serving) });
  }

  const deductedMap = new Map();
  for (const item of items) {
    const recs = recipes[item.menu_id] || [];
    for (const r of recs) {
      const ingRes = await client.query("SELECT * FROM ingredients WHERE id=$1 FOR UPDATE", [r.ingredient_id]);
      const ing = ingRes.rows[0];
      if (!ing) continue;
      const qtyToDeduct = round2(r.qty_per_serving * item.quantity);
      const previousStock = round2(ing.current_stock);
      const newStock = round2(Math.max(0, previousStock - qtyToDeduct));
      await client.query("UPDATE ingredients SET current_stock=$1, updated_at=NOW() WHERE id=$2", [newStock, ing.id]);
      await client.query(
        "INSERT INTO stock_logs (type,source,ingredient_id,qty,previous_stock,new_stock,notes,at) VALUES ($1,$2,$3,$4,$5,$6,$7,NOW())",
        ["deduction", "order", ing.id, qtyToDeduct, previousStock, newStock, note]
      );
      const existing = deductedMap.get(ing.id);
      if (existing) {
        existing.deducted_qty = round2(existing.deducted_qty + qtyToDeduct);
        existing.remaining_stock = newStock;
        existing.is_low_stock = newStock <= Number(ing.rop);
      } else {
        deductedMap.set(ing.id, {
          ingredient_id: ing.id,
          name: ing.name,
          deducted_qty: qtyToDeduct,
          unit: ing.unit,
          remaining_stock: newStock,
          rop: Number(ing.rop),
          is_low_stock: newStock <= Number(ing.rop)
        });
      }
    }
  }
  const deducted = Array.from(deductedMap.values());
  const low_stock_alerts = deducted
    .filter((d) => d.is_low_stock)
    .map((d) => ({
      ingredient_id: d.ingredient_id,
      name: d.name,
      remaining_stock: d.remaining_stock,
      rop: d.rop,
      unit: d.unit
    }));
  return { deducted_ingredients: deducted, low_stock_alerts };
}

export async function completeOrder(orderId, status) {
  if (!useDb()) {
    const order = mock.orders.find((o) => o.order_id === orderId);
    if (!order) return { notFound: true };
    if (order.status === "Selesai") return { alreadyCompleted: true };
    order.status = status;
    let deduction = { deducted_ingredients: [], low_stock_alerts: [] };
    if (status === "Selesai") {
      deduction = mock.deductIngredientsForItems(order.items, `Pesanan selesai ${order.order_code}`);
    }
    return { order, deduction };
  }
  const pool = db();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [orderId]);
    if (!rows.length) {
      await client.query("ROLLBACK");
      return { notFound: true };
    }
    const order = rows[0];
    if (order.status === "Selesai") {
      await client.query("ROLLBACK");
      return { alreadyCompleted: true };
    }
    await client.query("UPDATE orders SET status=$1 WHERE id=$2", [status, orderId]);
    let deduction = { deducted_ingredients: [], low_stock_alerts: [] };
    if (status === "Selesai") {
      const itemsRes = await client.query("SELECT * FROM order_items WHERE order_id=$1", [orderId]);
      const items = itemsRes.rows.map((it) => ({ menu_id: it.menu_id, quantity: it.quantity }));
      deduction = await deductForItemsWithClient(client, items, `Pesanan selesai ${order.order_code}`);
    }
    await client.query("COMMIT");
    return { order: { ...order, status }, deduction };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

export async function restockIngredients({ source, notes, items }) {
  if (!useDb()) {
    const updated_items = [];
    for (const item of items) {
      const qty = round2(item.quantity);
      const ing = mock.ingredients.find((i) => i.id === Number(item.ingredient_id) || i.name.toLowerCase() === String(item.name || "").toLowerCase());
      if (!ing) return { notFound: true, message: "Bahan baku tidak ditemukan" };
      const previousStock = round2(ing.current_stock);
      ing.current_stock = round2(previousStock + qty);
      ing.updated_at = new Date().toISOString();
      mock.stockLogs.push({
        type: "restock",
        source,
        ingredient_id: ing.id,
        qty,
        previous_stock: previousStock,
        new_stock: ing.current_stock,
        notes,
        at: ing.updated_at
      });
      updated_items.push({
        ingredient_id: ing.id,
        name: ing.name,
        added_qty: qty,
        new_stock: ing.current_stock,
        unit: ing.unit,
        is_low_stock: ing.current_stock <= ing.rop
      });
    }
    return { updated_items };
  }
  const pool = db();
  const updated_items = [];
  for (const item of items) {
    const qty = round2(item.quantity);
    const parsedIngId = Number(item.ingredient_id);
    let ingRes = { rows: [] };
    if (Number.isInteger(parsedIngId) && parsedIngId > 0) {
      ingRes = await pool.query("SELECT * FROM ingredients WHERE id=$1", [parsedIngId]);
    }
    if (!ingRes.rows.length && item.name) {
      ingRes = await pool.query("SELECT * FROM ingredients WHERE LOWER(name)=LOWER($1)", [String(item.name).trim()]);
    }
    if (!ingRes.rows.length) return { notFound: true };
    const ing = ingRes.rows[0];
    const previousStock = round2(ing.current_stock);
    const newStock = round2(previousStock + qty);
    await pool.query("UPDATE ingredients SET current_stock=$1, updated_at=NOW() WHERE id=$2", [newStock, ing.id]);
    await pool.query(
      "INSERT INTO stock_logs (type,source,ingredient_id,qty,previous_stock,new_stock,notes,at) VALUES ($1,$2,$3,$4,$5,$6,$7,NOW())",
      ["restock", source, ing.id, qty, previousStock, newStock, notes]
    );
    updated_items.push({
      ingredient_id: ing.id,
      name: ing.name,
      added_qty: qty,
      new_stock: newStock,
      unit: ing.unit,
      is_low_stock: newStock <= Number(ing.rop)
    });
  }
  return { updated_items };
}

export async function adjustIngredient(id, newStock, reason) {
  const roundedNewStock = round2(newStock);
  if (!useDb()) {
    const ing = mock.ingredients.find((i) => i.id === Number(id));
    if (!ing) return { notFound: true };
    const previous_stock = round2(ing.current_stock);
    ing.current_stock = roundedNewStock;
    ing.updated_at = new Date().toISOString();
    mock.stockLogs.push({
      type: "adjustment",
      source: "manual_adjustment",
      ingredient_id: ing.id,
      previous_stock,
      new_stock: roundedNewStock,
      reason,
      at: ing.updated_at
    });
    return { ingredient: ing, previous_stock, new_stock: roundedNewStock };
  }
  const pool = db();
  const { rows } = await pool.query("SELECT * FROM ingredients WHERE id=$1", [Number(id)]);
  if (!rows.length) return { notFound: true };
  const ing = rows[0];
  const previous_stock = round2(ing.current_stock);
  await pool.query("UPDATE ingredients SET current_stock=$1, updated_at=NOW() WHERE id=$2", [roundedNewStock, id]);
  await pool.query(
    "INSERT INTO stock_logs (type,source,ingredient_id,previous_stock,new_stock,reason,at) VALUES ($1,$2,$3,$4,$5,$6,NOW())",
    ["adjustment", "manual_adjustment", id, previous_stock, roundedNewStock, reason]
  );
  return { previous_stock, new_stock: roundedNewStock };
}

export async function getAnalyticsSummary(days = 7) {
  const [orders, ingredients, recipes] = await Promise.all([
    getOrders(),
    getIngredients(),
    getRecipes()
  ]);
  return computeAnalyticsSummary({ orders, ingredients, recipes, days });
}

export async function getSalesExportRows({ startDate, endDate } = {}) {
  const orders = await getOrders("Selesai");
  return filterOrdersByDateRange(orders, { startDate, endDate });
}
