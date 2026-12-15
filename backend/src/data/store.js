import crypto from "node:crypto";
import { isDbEnabled, getPool } from "../db/index.js";
import * as mock from "./mockStore.js";
import { computeAnalyticsSummary, filterOrdersByDateRange } from "../utils/ropAnalytics.js";
import { convertQuantity, normalizeUnitName } from "../utils/unitConversion.js";
import { sha256Hex } from "../utils/auth.js";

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
    const active = m.is_active !== false;
    let maxServings = 0;
    if (active) {
      if (recs.length === 0) {
        maxServings = 50;
      } else {
        let minServings = Infinity;
        for (const r of recs) {
          const ing = ingredients.find((i) => i.id === r.ingredient_id);
          if (!ing) { minServings = 0; break; }
          const possible = Math.floor(Number(ing.current_stock) / Number(r.qty_per_serving));
          if (possible < minServings) minServings = possible;
        }
        maxServings = minServings === Infinity ? 0 : minServings;
      }
    }
    return {
      id: m.id,
      name: m.name,
      category: m.category,
      price: Number(m.price),
      description: m.description,
      image_url: m.image_url,
      is_active: active,
      is_available: active && maxServings > 0,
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

function normalizeOrderRow(o, itemsOverride = null) {
  return {
    order_id: Number(o.order_id ?? o.id),
    order_code: o.order_code,
    customer_name: o.customer_name,
    customer_phone: o.customer_phone || "",
    channel: o.channel,
    fulfillment_type: o.fulfillment_type || "pickup_now",
    scheduled_at: o.scheduled_at || "",
    delivery_address: o.delivery_address || "",
    buyer_lat: o.buyer_lat !== null && o.buyer_lat !== undefined ? Number(o.buyer_lat) : null,
    buyer_lng: o.buyer_lng !== null && o.buyer_lng !== undefined ? Number(o.buyer_lng) : null,
    distance_km: o.distance_km !== null && o.distance_km !== undefined ? Number(o.distance_km) : null,
    delivery_fee: Number(o.delivery_fee || 0),
    payment_method: o.payment_method || null,
    payment_status: o.payment_status || (o.channel === "offline_kasir" ? "Lunas" : "Belum Bayar"),
    payment_proof_url: o.payment_proof_url || "",
    pickup_pin: o.pickup_pin || "",
    user_id: o.user_id !== null && o.user_id !== undefined ? Number(o.user_id) : null,
    customer_email: o.customer_email || "",
    status: o.status,
    notes: o.notes || "",
    total_amount: Number(o.total_amount || 0),
    items: itemsOverride || o.items || [],
    created_at: o.created_at instanceof Date ? o.created_at.toISOString() : o.created_at
  };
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
  const itemsByOrder = new Map();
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
  return ordersRes.rows.map((o) => normalizeOrderRow(o, itemsByOrder.get(o.id) || []));
}

async function nextOrderIdCode(prefix) {
  const pool = db();
  const { rows } = await pool.query("SELECT COALESCE(MAX(id),100) AS m FROM orders");
  const nextId = rows[0].m + 1;
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return { nextId, code: `${prefix}-${datePart}-${nextId}` };
}

// ---------- public API ----------

function filterActivePromos(list = []) {
  const todayIso = new Date().toISOString().slice(0, 10);
  return list.filter((p) => {
    if (p.is_active === false) return false;
    if (p.start_date && String(p.start_date).slice(0, 10) > todayIso) return false;
    if (p.end_date && String(p.end_date).slice(0, 10) < todayIso) return false;
    return true;
  });
}

function normalizePromoRow(p) {
  return {
    id: Number(p.id),
    title: p.title,
    subtitle: p.subtitle || "",
    badge_text: p.badge_text || "",
    promo_type: p.promo_type || "banner",
    discount_percent: Number(p.discount_percent || 0),
    menu_id: p.menu_id ? Number(p.menu_id) : null,
    banner_color: p.banner_color || "crimson",
    image_url: p.image_url || "",
    cta_text: p.cta_text || "",
    start_date: p.start_date ? String(p.start_date).slice(0, 10) : "",
    end_date: p.end_date ? String(p.end_date).slice(0, 10) : "",
    is_active: p.is_active !== false,
    created_at: p.created_at || new Date().toISOString()
  };
}

export async function getPromos({ activeOnly = false } = {}) {
  let rawList;
  if (!useDb()) {
    rawList = (mock.promotions || []).map(normalizePromoRow);
  } else {
    const { rows } = await db().query("SELECT * FROM promotions ORDER BY id DESC");
    rawList = rows.map(normalizePromoRow);
  }
  return activeOnly ? filterActivePromos(rawList) : rawList;
}

export async function createPromo({
  title,
  subtitle = "",
  badge_text = "PROMO",
  promo_type = "banner",
  discount_percent = 0,
  menu_id = null,
  banner_color = "crimson",
  image_url = "",
  cta_text = "Pesan Sekarang",
  start_date = "",
  end_date = "",
  is_active = true
}) {
  const clean = {
    title: String(title || "").trim(),
    subtitle: String(subtitle || "").trim(),
    badge_text: String(badge_text || "").trim() || (Number(discount_percent) > 0 ? `DISKON ${Number(discount_percent)}%` : "PROMO"),
    promo_type: ["banner", "discount", "bundle"].includes(promo_type) ? promo_type : "banner",
    discount_percent: Math.max(0, Math.min(90, Math.round(Number(discount_percent) || 0))),
    menu_id: menu_id ? Number(menu_id) : null,
    banner_color: ["crimson", "amber", "emerald", "dark"].includes(banner_color) ? banner_color : "crimson",
    image_url: String(image_url || "").trim(),
    cta_text: String(cta_text || "").trim() || "Pesan Sekarang",
    start_date: String(start_date || "").trim(),
    end_date: String(end_date || "").trim(),
    is_active: is_active !== false
  };

  if (!useDb()) {
    const nextId = (mock.promotions || []).reduce((m, p) => Math.max(m, Number(p.id) || 0), 0) + 1;
    const item = { id: nextId, ...clean, created_at: new Date().toISOString() };
    mock.promotions.unshift(item);
    return normalizePromoRow(item);
  }

  const { rows } = await db().query(
    `INSERT INTO promotions (title,subtitle,badge_text,promo_type,discount_percent,menu_id,banner_color,image_url,cta_text,start_date,end_date,is_active)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
    [
      clean.title,
      clean.subtitle,
      clean.badge_text,
      clean.promo_type,
      clean.discount_percent,
      clean.menu_id,
      clean.banner_color,
      clean.image_url,
      clean.cta_text,
      clean.start_date || null,
      clean.end_date || null,
      clean.is_active
    ]
  );
  return normalizePromoRow(rows[0]);
}

export async function updatePromo(id, patch = {}) {
  const promoId = Number(id);
  if (!useDb()) {
    const p = (mock.promotions || []).find((x) => Number(x.id) === promoId);
    if (!p) return { notFound: true };
    if (patch.title !== undefined) p.title = String(patch.title).trim();
    if (patch.subtitle !== undefined) p.subtitle = String(patch.subtitle ?? "").trim();
    if (patch.badge_text !== undefined) p.badge_text = String(patch.badge_text ?? "").trim();
    if (patch.promo_type !== undefined && ["banner", "discount", "bundle"].includes(patch.promo_type)) p.promo_type = patch.promo_type;
    if (patch.discount_percent !== undefined) p.discount_percent = Math.max(0, Math.min(90, Math.round(Number(patch.discount_percent) || 0)));
    if (patch.menu_id !== undefined) p.menu_id = patch.menu_id ? Number(patch.menu_id) : null;
    if (patch.banner_color !== undefined && ["crimson", "amber", "emerald", "dark"].includes(patch.banner_color)) p.banner_color = patch.banner_color;
    if (patch.image_url !== undefined) p.image_url = String(patch.image_url ?? "").trim();
    if (patch.cta_text !== undefined) p.cta_text = String(patch.cta_text ?? "").trim();
    if (patch.start_date !== undefined) p.start_date = String(patch.start_date ?? "").trim();
    if (patch.end_date !== undefined) p.end_date = String(patch.end_date ?? "").trim();
    if (patch.is_active !== undefined) p.is_active = Boolean(patch.is_active);
    return { promo: normalizePromoRow(p) };
  }

  const { rows: existing } = await db().query("SELECT * FROM promotions WHERE id=$1", [promoId]);
  if (existing.length === 0) return { notFound: true };
  const cur = normalizePromoRow(existing[0]);
  const next = {
    title: patch.title !== undefined ? String(patch.title).trim() : cur.title,
    subtitle: patch.subtitle !== undefined ? String(patch.subtitle ?? "").trim() : cur.subtitle,
    badge_text: patch.badge_text !== undefined ? String(patch.badge_text ?? "").trim() : cur.badge_text,
    promo_type: patch.promo_type !== undefined && ["banner", "discount", "bundle"].includes(patch.promo_type) ? patch.promo_type : cur.promo_type,
    discount_percent: patch.discount_percent !== undefined ? Math.max(0, Math.min(90, Math.round(Number(patch.discount_percent) || 0))) : cur.discount_percent,
    menu_id: patch.menu_id !== undefined ? (patch.menu_id ? Number(patch.menu_id) : null) : cur.menu_id,
    banner_color: patch.banner_color !== undefined && ["crimson", "amber", "emerald", "dark"].includes(patch.banner_color) ? patch.banner_color : cur.banner_color,
    image_url: patch.image_url !== undefined ? String(patch.image_url ?? "").trim() : cur.image_url,
    cta_text: patch.cta_text !== undefined ? String(patch.cta_text ?? "").trim() : cur.cta_text,
    start_date: patch.start_date !== undefined ? String(patch.start_date ?? "").trim() : cur.start_date,
    end_date: patch.end_date !== undefined ? String(patch.end_date ?? "").trim() : cur.end_date,
    is_active: patch.is_active !== undefined ? Boolean(patch.is_active) : cur.is_active
  };
  const { rows } = await db().query(
    `UPDATE promotions SET title=$1,subtitle=$2,badge_text=$3,promo_type=$4,discount_percent=$5,menu_id=$6,banner_color=$7,image_url=$8,cta_text=$9,start_date=$10,end_date=$11,is_active=$12
     WHERE id=$13 RETURNING *`,
    [next.title, next.subtitle, next.badge_text, next.promo_type, next.discount_percent, next.menu_id, next.banner_color, next.image_url, next.cta_text, next.start_date || null, next.end_date || null, next.is_active, promoId]
  );
  return { promo: normalizePromoRow(rows[0]) };
}

export async function deletePromo(id) {
  const promoId = Number(id);
  if (!useDb()) {
    const idx = (mock.promotions || []).findIndex((p) => Number(p.id) === promoId);
    if (idx === -1) return { notFound: true };
    const [removed] = mock.promotions.splice(idx, 1);
    return { deleted: normalizePromoRow(removed) };
  }
  const { rows } = await db().query("DELETE FROM promotions WHERE id=$1 RETURNING *", [promoId]);
  if (rows.length === 0) return { notFound: true };
  return { deleted: normalizePromoRow(rows[0]) };
}

function applyActivePromosToMenus(menusList, activePromos = []) {
  return menusList.map((m) => {
    const basePrice = Number(m.price || 0);
    const matching = activePromos.filter(
      (p) => (p.menu_id && Number(p.menu_id) === Number(m.id)) || (!p.menu_id && Number(p.discount_percent) > 0)
    );
    const discountPromos = matching.filter((p) => Number(p.discount_percent) > 0);
    if (discountPromos.length > 0) {
      discountPromos.sort((a, b) => Number(b.discount_percent) - Number(a.discount_percent));
      const best = discountPromos[0];
      const pct = Number(best.discount_percent);
      const finalPrice = Math.max(100, Math.round((basePrice * (100 - pct)) / 100));
      return {
        ...m,
        base_price: basePrice,
        original_price: basePrice,
        price: finalPrice,
        promo_id: best.id,
        promo_discount_percent: pct,
        promo_badge: best.badge_text || `DISKON ${pct}%`,
        promo_title: best.title
      };
    }
    const tagged = matching[0];
    if (tagged) {
      return {
        ...m,
        base_price: basePrice,
        promo_id: tagged.id,
        promo_discount_percent: 0,
        promo_badge: tagged.badge_text || "PROMO",
        promo_title: tagged.title
      };
    }
    return { ...m, base_price: basePrice, promo_discount_percent: 0 };
  });
}

export async function getMenus() {
  const [rawMenus, activePromos] = await Promise.all([
    !useDb()
      ? Promise.resolve(
          mock.menus.map((m) => {
            const maxServings = mock.computeMaxServings(m.id);
            const active = m.is_active !== false;
            return { ...m, is_active: active, is_available: active && maxServings > 0, max_servings_available: maxServings };
          })
        )
      : dbGetMenusWithAvailability(),
    getPromos({ activeOnly: true })
  ]);
  return applyActivePromosToMenus(rawMenus, activePromos);
}

function normalizeRecipesInput(recipesInput = []) {
  if (!Array.isArray(recipesInput)) return [];
  const merged = new Map();
  for (const r of recipesInput) {
    const ingId = Number(r?.ingredient_id);
    const qty = Number(r?.qty_per_serving);
    if (Number.isInteger(ingId) && ingId > 0 && Number.isFinite(qty) && qty > 0) {
      merged.set(ingId, round2((merged.get(ingId) || 0) + qty));
    }
  }
  return Array.from(merged.entries()).map(([ingredient_id, qty_per_serving]) => ({ ingredient_id, qty_per_serving }));
}

export async function createMenu({ name, category = "Makanan", price, description = "", image_url = "", is_active = true, recipes = [] }) {
  const cleanName = String(name || "").trim();
  const cleanCat = String(category || "Makanan").trim() || "Makanan";
  const cleanPrice = Math.round(Number(price));
  const cleanDesc = String(description || "").trim();
  const cleanImg = String(image_url || "").trim();
  const active = is_active !== false;
  const cleanRecipes = normalizeRecipesInput(recipes);

  if (!useDb()) {
    const nextId = mock.menus.reduce((max, m) => Math.max(max, Number(m.id) || 0), 0) + 1;
    mock.menus.push({
      id: nextId,
      name: cleanName,
      category: cleanCat,
      price: cleanPrice,
      description: cleanDesc,
      image_url: cleanImg,
      is_active: active
    });
    if (cleanRecipes.length > 0) {
      mock.recipes[nextId] = cleanRecipes;
    } else {
      mock.recipes[nextId] = [];
    }
    return getMenuById(nextId);
  }

  const pool = db();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const inserted = await client.query(
      "INSERT INTO menus (name,category,price,description,image_url,is_active) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
      [cleanName, cleanCat, cleanPrice, cleanDesc, cleanImg, active]
    );
    const menuId = inserted.rows[0].id;
    for (const r of cleanRecipes) {
      await client.query(
        "INSERT INTO recipes (menu_id,ingredient_id,qty_per_serving) VALUES ($1,$2,$3)",
        [menuId, r.ingredient_id, r.qty_per_serving]
      );
    }
    await client.query("COMMIT");
    return getMenuById(menuId);
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

export async function updateMenu(id, patch = {}) {
  const menuId = Number(id);
  const hasRecipes = Array.isArray(patch.recipes);
  const cleanRecipes = hasRecipes ? normalizeRecipesInput(patch.recipes) : null;

  if (!useDb()) {
    const menu = mock.menus.find((m) => m.id === menuId);
    if (!menu) return { notFound: true };
    if (patch.name !== undefined) menu.name = String(patch.name).trim();
    if (patch.category !== undefined) menu.category = String(patch.category).trim() || menu.category;
    if (patch.price !== undefined) menu.price = Math.round(Number(patch.price));
    if (patch.description !== undefined) menu.description = String(patch.description ?? "").trim();
    if (patch.image_url !== undefined) menu.image_url = String(patch.image_url ?? "").trim();
    if (patch.is_active !== undefined) menu.is_active = Boolean(patch.is_active);
    if (hasRecipes) {
      mock.recipes[menuId] = cleanRecipes;
    }
    return { menu: await getMenuById(menuId) };
  }

  const pool = db();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query("SELECT * FROM menus WHERE id=$1 FOR UPDATE", [menuId]);
    if (existing.rows.length === 0) {
      await client.query("ROLLBACK");
      return { notFound: true };
    }
    const cur = existing.rows[0];
    const nextName = patch.name !== undefined ? String(patch.name).trim() : cur.name;
    const nextCat = patch.category !== undefined ? (String(patch.category).trim() || cur.category) : cur.category;
    const nextPrice = patch.price !== undefined ? Math.round(Number(patch.price)) : Number(cur.price);
    const nextDesc = patch.description !== undefined ? String(patch.description ?? "").trim() : cur.description;
    const nextImg = patch.image_url !== undefined ? String(patch.image_url ?? "").trim() : cur.image_url;
    const nextActive = patch.is_active !== undefined ? Boolean(patch.is_active) : cur.is_active !== false;

    await client.query(
      "UPDATE menus SET name=$1, category=$2, price=$3, description=$4, image_url=$5, is_active=$6 WHERE id=$7",
      [nextName, nextCat, nextPrice, nextDesc, nextImg, nextActive, menuId]
    );
    if (hasRecipes) {
      await client.query("DELETE FROM recipes WHERE menu_id=$1", [menuId]);
      for (const r of cleanRecipes) {
        await client.query(
          "INSERT INTO recipes (menu_id,ingredient_id,qty_per_serving) VALUES ($1,$2,$3)",
          [menuId, r.ingredient_id, r.qty_per_serving]
        );
      }
    }
    await client.query("COMMIT");
    return { menu: await getMenuById(menuId) };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

export async function deleteMenu(id) {
  const menuId = Number(id);
  if (!useDb()) {
    const idx = mock.menus.findIndex((m) => m.id === menuId);
    if (idx === -1) return { notFound: true };
    const [removed] = mock.menus.splice(idx, 1);
    delete mock.recipes[menuId];
    return { deleted: removed };
  }
  const { rows } = await db().query("DELETE FROM menus WHERE id=$1 RETURNING *", [menuId]);
  if (rows.length === 0) return { notFound: true };
  return { deleted: rows[0] };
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
    return filtered.map((o) => normalizeOrderRow({ ...o }));
  }
  return dbGetOrders(status);
}

export async function countActiveUnverifiedOrdersByPhone(normalizedPhone) {
  if (!normalizedPhone) return 0;
  if (!useDb()) {
    return mock.orders.filter(
      (o) =>
        o.customer_phone === normalizedPhone &&
        o.status === "Menunggu Konfirmasi" &&
        o.payment_status !== "Lunas"
    ).length;
  }
  const { rows } = await db().query(
    "SELECT COUNT(*)::int AS c FROM orders WHERE customer_phone=$1 AND status='Menunggu Konfirmasi' AND payment_status<>'Lunas'",
    [normalizedPhone]
  );
  return rows[0]?.c || 0;
}

export async function createOrder({
  customer_name,
  customer_phone = "",
  customer_email = "",
  user_id = null,
  notes = "",
  itemsResolved,
  fulfillment_type = "pickup_now",
  scheduled_at = "",
  delivery_address = "",
  buyer_lat = null,
  buyer_lng = null,
  distance_km = null,
  delivery_fee = 0,
  payment_method = null,
  payment_status = "Belum Bayar",
  payment_proof_url = "",
  pickup_pin = ""
}) {
  const itemsSubtotal = itemsResolved.reduce((a, i) => a + i.subtotal, 0);
  const fee = Math.max(0, Number(delivery_fee || 0));
  const totalAmount = itemsSubtotal + fee;
  const cleanEmail = String(customer_email || "").trim().toLowerCase();

  if (!useDb()) {
    const nextId = mock.orders.length > 0 ? Math.max(...mock.orders.map((o) => o.order_id)) + 1 : 101;
    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const orderCode = `ORD-${datePart}-${nextId}`;
    const newOrder = normalizeOrderRow({
      order_id: nextId,
      order_code: orderCode,
      customer_name,
      customer_phone,
      customer_email: cleanEmail,
      user_id: user_id ? Number(user_id) : null,
      channel: "online_katalog",
      fulfillment_type,
      scheduled_at,
      delivery_address,
      buyer_lat,
      buyer_lng,
      distance_km,
      delivery_fee: fee,
      payment_method,
      payment_status,
      payment_proof_url,
      pickup_pin,
      status: "Menunggu Konfirmasi",
      notes,
      total_amount: totalAmount,
      items: itemsResolved,
      created_at: new Date().toISOString()
    });
    mock.orders.unshift(newOrder);
    return newOrder;
  }
  const pool = db();
  const { nextId, code } = await nextOrderIdCode("ORD");
  const res = await pool.query(
    `INSERT INTO orders (
      id,order_code,customer_name,customer_phone,customer_email,user_id,channel,fulfillment_type,scheduled_at,
      delivery_address,buyer_lat,buyer_lng,distance_km,delivery_fee,payment_method,
      payment_status,payment_proof_url,pickup_pin,status,notes,total_amount,created_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,NOW()) RETURNING *`,
    [
      nextId,
      code,
      customer_name,
      customer_phone || null,
      cleanEmail || null,
      user_id ? Number(user_id) : null,
      "online_katalog",
      fulfillment_type,
      scheduled_at || null,
      delivery_address || null,
      buyer_lat,
      buyer_lng,
      distance_km,
      fee,
      payment_method,
      payment_status,
      payment_proof_url || null,
      pickup_pin || null,
      "Menunggu Konfirmasi",
      notes,
      totalAmount
    ]
  );
  for (const it of itemsResolved) {
    await pool.query(
      "INSERT INTO order_items (order_id,menu_id,menu_name,quantity,subtotal) VALUES ($1,$2,$3,$4,$5)",
      [nextId, it.menu_id, it.menu_name, it.quantity, it.subtotal]
    );
  }
  await pool.query("SELECT setval(pg_get_serial_sequence('orders','id'), (SELECT COALESCE(MAX(id),1) FROM orders))");
  return normalizeOrderRow(res.rows[0], itemsResolved);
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

export async function getOrderByCodeAndPin(orderCode, pickupPin) {
  const cleanCode = String(orderCode || "").trim().toUpperCase();
  const cleanPin = String(pickupPin || "").trim().toUpperCase();
  if (!cleanCode || !cleanPin) return null;

  if (!useDb()) {
    const order = mock.orders.find(
      (o) =>
        String(o.order_code || "").toUpperCase() === cleanCode &&
        String(o.pickup_pin || "").toUpperCase() === cleanPin
    );
    return order ? normalizeOrderRow({ ...order }) : null;
  }

  const pool = db();
  const { rows } = await pool.query(
    "SELECT * FROM orders WHERE UPPER(order_code)=$1 AND UPPER(pickup_pin)=$2",
    [cleanCode, cleanPin]
  );
  if (!rows.length) return null;
  const o = rows[0];
  const itemsRes = await pool.query("SELECT * FROM order_items WHERE order_id=$1", [o.id]);
  const items = itemsRes.rows.map((it) => ({
    menu_id: it.menu_id,
    menu_name: it.menu_name,
    quantity: it.quantity,
    subtotal: Number(it.subtotal)
  }));
  return normalizeOrderRow(o, items);
}

export async function cancelOrderByBuyer(orderCode, pickupPin, reason = "") {
  const cleanCode = String(orderCode || "").trim().toUpperCase();
  const cleanPin = String(pickupPin || "").trim().toUpperCase();
  const cancelNote = reason ? ` [Dibatalkan pembeli: ${reason}]` : " [Dibatalkan pembeli untuk revisi pesanan]";

  if (!cleanCode || !cleanPin) return { notFound: true };

  if (!useDb()) {
    const order = mock.orders.find(
      (o) =>
        String(o.order_code || "").toUpperCase() === cleanCode &&
        String(o.pickup_pin || "").toUpperCase() === cleanPin
    );
    if (!order) return { notFound: true };
    if (order.status === "Selesai") return { alreadyCompleted: true };
    if (order.status === "Dibatalkan") return { alreadyCancelled: true };
    if (order.payment_status === "Lunas") return { paymentAlreadyApproved: true };
    order.status = "Dibatalkan";
    order.notes = `${order.notes || ""}${cancelNote}`.trim();
    return { order: normalizeOrderRow({ ...order }) };
  }

  const pool = db();
  const { rows } = await pool.query(
    "SELECT * FROM orders WHERE UPPER(order_code)=$1 AND UPPER(pickup_pin)=$2",
    [cleanCode, cleanPin]
  );
  if (!rows.length) return { notFound: true };
  const cur = rows[0];
  if (cur.status === "Selesai") return { alreadyCompleted: true };
  if (cur.status === "Dibatalkan") return { alreadyCancelled: true };
  if (cur.payment_status === "Lunas") return { paymentAlreadyApproved: true };

  const nextNotes = `${cur.notes || ""}${cancelNote}`.trim();
  const updated = await pool.query(
    "UPDATE orders SET status='Dibatalkan', notes=$1 WHERE id=$2 RETURNING *",
    [nextNotes, cur.id]
  );
  const itemsRes = await pool.query("SELECT * FROM order_items WHERE order_id=$1", [cur.id]);
  const items = itemsRes.rows.map((it) => ({
    menu_id: it.menu_id,
    menu_name: it.menu_name,
    quantity: it.quantity,
    subtotal: Number(it.subtotal)
  }));
  return { order: normalizeOrderRow(updated.rows[0], items) };
}

export async function verifyOrderPayment(orderId, decision, reason = "") {
  const isApprove = decision === "approve";
  const nextPayStatus = isApprove ? "Lunas" : "Ditolak";
  const reasonNote = reason ? ` [Pembayaran ditolak: ${reason}]` : " [Pembayaran ditolak kasir]";

  if (!useDb()) {
    const order = mock.orders.find((o) => o.order_id === orderId);
    if (!order) return { notFound: true };
    if (order.status === "Selesai") return { alreadyCompleted: true };
    if (order.status === "Dibatalkan") return { alreadyCancelled: true };
    order.payment_status = nextPayStatus;
    if (!isApprove) {
      order.status = "Dibatalkan";
      order.notes = `${order.notes || ""}${reasonNote}`.trim();
    }
    return { order: normalizeOrderRow(order) };
  }

  const pool = db();
  const { rows } = await pool.query("SELECT * FROM orders WHERE id=$1", [orderId]);
  if (!rows.length) return { notFound: true };
  const cur = rows[0];
  if (cur.status === "Selesai") return { alreadyCompleted: true };
  if (cur.status === "Dibatalkan") return { alreadyCancelled: true };

  const nextStatus = isApprove ? cur.status : "Dibatalkan";
  const nextNotes = isApprove ? cur.notes : `${cur.notes || ""}${reasonNote}`.trim();
  const updated = await pool.query(
    "UPDATE orders SET payment_status=$1, status=$2, notes=$3 WHERE id=$4 RETURNING *",
    [nextPayStatus, nextStatus, nextNotes, orderId]
  );
  return { order: normalizeOrderRow(updated.rows[0]) };
}

export async function completeOrder(orderId, status) {
  if (!useDb()) {
    const order = mock.orders.find((o) => o.order_id === orderId);
    if (!order) return { notFound: true };
    if (order.status === "Selesai") return { alreadyCompleted: true };
    const requiresPrepay = order.fulfillment_type === "delivery" || order.fulfillment_type === "scheduled_pickup";
    if (status === "Selesai" && requiresPrepay && order.payment_status !== "Lunas") {
      return { paymentUnverified: true };
    }
    order.status = status;
    let deduction = { deducted_ingredients: [], low_stock_alerts: [] };
    if (status === "Selesai") {
      deduction = mock.deductIngredientsForItems(order.items, `Pesanan selesai ${order.order_code}`);
    }
    return { order: normalizeOrderRow(order), deduction };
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
    const requiresPrepay = order.fulfillment_type === "delivery" || order.fulfillment_type === "scheduled_pickup";
    if (status === "Selesai" && requiresPrepay && order.payment_status !== "Lunas") {
      await client.query("ROLLBACK");
      return { paymentUnverified: true };
    }
    await client.query("UPDATE orders SET status=$1 WHERE id=$2", [status, orderId]);
    let deduction = { deducted_ingredients: [], low_stock_alerts: [] };
    if (status === "Selesai") {
      const itemsRes = await client.query("SELECT * FROM order_items WHERE order_id=$1", [orderId]);
      const items = itemsRes.rows.map((it) => ({ menu_id: it.menu_id, quantity: it.quantity }));
      deduction = await deductForItemsWithClient(client, items, `Pesanan selesai ${order.order_code}`);
    }
    await client.query("COMMIT");
    return { order: normalizeOrderRow({ ...order, status }), deduction };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

export async function restockIngredients({ source, notes, items, restockDate }) {
  const effectiveAtIso = restockDate ? `${restockDate}T12:00:00.000Z` : new Date().toISOString();
  const stripUnitSuffix = (n) => String(n || "").replace(/\s*\([^)]+\)\s*$/, "").trim();

  function resolveCompatibleOrVariant(candidates, cleanName, rawQty, inputUnit) {
    const normUnit = normalizeUnitName(inputUnit);
    // 1. Cari kandidat dengan satuan kompatibel (exact match dulu, lalu varian "Nama (satuan)")
    const exactBase = candidates.find((c) => c.name.toLowerCase() === cleanName.toLowerCase());
    if (exactBase) {
      const conv = convertQuantity(rawQty, inputUnit || exactBase.unit, exactBase.unit);
      if (conv.ok) {
        return { target: exactBase, qtyToAdd: conv.quantity, isVariant: false };
      }
    }
    const variantBaseName = stripUnitSuffix(cleanName).toLowerCase();
    for (const c of candidates) {
      if (stripUnitSuffix(c.name).toLowerCase() === variantBaseName) {
        const conv = convertQuantity(rawQty, inputUnit || c.unit, c.unit);
        if (conv.ok) {
          return { target: c, qtyToAdd: conv.quantity, isVariant: false };
        }
      }
    }
    // 2. Belum ada yang kompatibel -> buat bahan baru (jika nama dasar sudah dipakai satuan beda, beri sufiks satuan)
    const nameTakenByIncompatible = Boolean(exactBase);
    const newName = nameTakenByIncompatible ? `${stripUnitSuffix(cleanName)} (${normUnit})` : cleanName;
    return {
      target: null,
      qtyToAdd: round2(rawQty),
      newName,
      newUnit: normUnit,
      isVariant: nameTakenByIncompatible
    };
  }

  if (!useDb()) {
    const updated_items = [];
    // Validasi seluruh item sebelum mutasi
    for (const item of items) {
      const qty = Number(item.quantity);
      const cleanName = String(item.name || "").trim();
      const byId = item.ingredient_id ? mock.ingredients.find((i) => i.id === Number(item.ingredient_id)) : null;
      if (!byId && !cleanName) return { notFound: true, message: "Bahan baku tidak ditemukan" };
      if (!Number.isFinite(qty) || qty <= 0) return { notFound: true, message: "Kuantitas tidak valid" };
    }

    for (const item of items) {
      const qty = Number(item.quantity);
      const cleanName = String(item.name || "").trim();
      const byId = item.ingredient_id ? mock.ingredients.find((i) => i.id === Number(item.ingredient_id)) : null;

      let ing = byId;
      let qtyToAdd = round2(qty);
      let isNew = false;
      let isVariant = false;

      if (ing) {
        if (item.unit) {
          const conv = convertQuantity(qty, item.unit, ing.unit);
          if (conv.ok) qtyToAdd = round2(conv.quantity);
        }
      } else {
        const res = resolveCompatibleOrVariant(mock.ingredients, cleanName, qty, item.unit || "pcs");
        if (res.target) {
          ing = res.target;
          qtyToAdd = round2(res.qtyToAdd);
        } else {
          const nextId = mock.ingredients.length > 0 ? Math.max(...mock.ingredients.map((i) => i.id)) + 1 : 1;
          const newRop = Number.isFinite(Number(item.rop)) && Number(item.rop) >= 0 ? round2(item.rop) : 0;
          ing = {
            id: nextId,
            name: res.newName,
            current_stock: 0,
            unit: res.newUnit,
            rop: newRop,
            updated_at: new Date().toISOString()
          };
          mock.ingredients.push(ing);
          qtyToAdd = round2(res.qtyToAdd);
          isNew = true;
          isVariant = res.isVariant;
        }
      }

      const previousStock = round2(ing.current_stock);
      ing.current_stock = round2(previousStock + qtyToAdd);
      ing.updated_at = new Date().toISOString();
      mock.stockLogs.push({
        type: "restock",
        source,
        ingredient_id: ing.id,
        qty: qtyToAdd,
        previous_stock: previousStock,
        new_stock: ing.current_stock,
        notes: isNew
          ? `${notes ? `${notes} • ` : ""}${isVariant ? "Varian satuan baru ditambahkan otomatis" : "Bahan baru ditambahkan otomatis"}`
          : notes,
        at: effectiveAtIso
      });
      updated_items.push({
        ingredient_id: ing.id,
        name: ing.name,
        added_qty: qtyToAdd,
        new_stock: ing.current_stock,
        unit: ing.unit,
        is_low_stock: ing.current_stock <= ing.rop,
        is_new: isNew,
        unit_variant: isVariant
      });
    }
    return { updated_items };
  }
  const pool = db();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const updated_items = [];
    for (const item of items) {
      const qty = Number(item.quantity);
      const cleanName = String(item.name || "").trim();
      const parsedIngId = Number(item.ingredient_id);
      let ing = null;
      let qtyToAdd = round2(qty);
      let isNew = false;
      let isVariant = false;

      if (Number.isInteger(parsedIngId) && parsedIngId > 0) {
        const idRes = await client.query("SELECT * FROM ingredients WHERE id=$1 FOR UPDATE", [parsedIngId]);
        if (idRes.rows.length) {
          ing = idRes.rows[0];
          if (item.unit) {
            const conv = convertQuantity(qty, item.unit, ing.unit);
            if (conv.ok) qtyToAdd = round2(conv.quantity);
          }
        }
      }

      if (!ing) {
        if (!cleanName) {
          await client.query("ROLLBACK");
          return { notFound: true };
        }
        const baseClean = stripUnitSuffix(cleanName);
        const candRes = await client.query(
          "SELECT * FROM ingredients WHERE LOWER(name)=LOWER($1) OR LOWER(name) LIKE LOWER($2) FOR UPDATE",
          [cleanName, `${baseClean} (%)`]
        );
        const res = resolveCompatibleOrVariant(candRes.rows, cleanName, qty, item.unit || "pcs");
        if (res.target) {
          ing = res.target;
          qtyToAdd = round2(res.qtyToAdd);
        } else {
          const rop = Number.isFinite(Number(item.rop)) && Number(item.rop) >= 0 ? round2(item.rop) : 0;
          const inserted = await client.query(
            "INSERT INTO ingredients (name,current_stock,unit,rop,updated_at) VALUES ($1,0,$2,$3,NOW()) RETURNING *",
            [res.newName, res.newUnit, rop]
          );
          ing = inserted.rows[0];
          qtyToAdd = round2(res.qtyToAdd);
          isNew = true;
          isVariant = res.isVariant;
        }
      }

      const previousStock = round2(ing.current_stock);
      const newStock = round2(previousStock + qtyToAdd);
      await client.query("UPDATE ingredients SET current_stock=$1, updated_at=NOW() WHERE id=$2", [newStock, ing.id]);
      await client.query(
        "INSERT INTO stock_logs (type,source,ingredient_id,qty,previous_stock,new_stock,notes,at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
        [
          "restock",
          source,
          ing.id,
          qtyToAdd,
          previousStock,
          newStock,
          isNew
            ? `${notes ? `${notes} • ` : ""}${isVariant ? "Varian satuan baru ditambahkan otomatis" : "Bahan baru ditambahkan otomatis"}`
            : notes,
          effectiveAtIso
        ]
      );
      updated_items.push({
        ingredient_id: ing.id,
        name: ing.name,
        added_qty: qtyToAdd,
        new_stock: newStock,
        unit: ing.unit,
        is_low_stock: newStock <= Number(ing.rop),
        is_new: isNew,
        unit_variant: isVariant
      });
    }
    await client.query("COMMIT");
    return { updated_items };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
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
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query("SELECT * FROM ingredients WHERE id=$1 FOR UPDATE", [Number(id)]);
    if (!rows.length) {
      await client.query("ROLLBACK");
      return { notFound: true };
    }
    const ing = rows[0];
    const previous_stock = round2(ing.current_stock);
    await client.query("UPDATE ingredients SET current_stock=$1, updated_at=NOW() WHERE id=$2", [roundedNewStock, id]);
    await client.query(
      "INSERT INTO stock_logs (type,source,ingredient_id,previous_stock,new_stock,reason,at) VALUES ($1,$2,$3,$4,$5,$6,NOW())",
      ["adjustment", "manual_adjustment", id, previous_stock, roundedNewStock, reason]
    );
    await client.query("COMMIT");
    return { previous_stock, new_stock: roundedNewStock };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

export async function checkStockSufficiency(itemsResolved) {
  const [ingredients, recipes] = await Promise.all([getIngredients(), getRecipes()]);
  const ingMap = new Map(ingredients.map((i) => [i.id, i]));
  const neededByIng = new Map();

  for (const item of itemsResolved) {
    const recs = recipes[item.menu_id] || [];
    for (const r of recs) {
      const needed = round2(Number(r.qty_per_serving) * Number(item.quantity));
      neededByIng.set(r.ingredient_id, round2((neededByIng.get(r.ingredient_id) || 0) + needed));
    }
  }

  const shortages = [];
  for (const [ingId, needed] of neededByIng.entries()) {
    const ing = ingMap.get(ingId);
    if (!ing || round2(ing.current_stock) < needed) {
      shortages.push({
        ingredient_id: ingId,
        name: ing?.name || `Bahan #${ingId}`,
        required: needed,
        available: ing ? round2(ing.current_stock) : 0,
        unit: ing?.unit || ""
      });
    }
  }
  return { ok: shortages.length === 0, shortages };
}

export async function getStockLogs(limit = 50) {
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
  if (!useDb()) {
    const ingMap = new Map(mock.ingredients.map((i) => [i.id, i]));
    return [...mock.stockLogs]
      .reverse()
      .slice(0, safeLimit)
      .map((l, idx) => {
        const ing = ingMap.get(l.ingredient_id);
        return {
          id: mock.stockLogs.length - idx,
          type: l.type,
          source: l.source || null,
          ingredient_id: l.ingredient_id,
          ingredient_name: ing?.name || `Bahan #${l.ingredient_id}`,
          unit: ing?.unit || "",
          qty: l.qty !== undefined && l.qty !== null ? Number(l.qty) : null,
          previous_stock: l.previous_stock !== undefined && l.previous_stock !== null ? Number(l.previous_stock) : null,
          new_stock: l.new_stock !== undefined && l.new_stock !== null ? Number(l.new_stock) : null,
          notes: l.notes || null,
          reason: l.reason || null,
          at: l.at
        };
      });
  }
  const { rows } = await db().query(
    `SELECT l.*, i.name AS ingredient_name, i.unit AS ingredient_unit
     FROM stock_logs l
     LEFT JOIN ingredients i ON i.id = l.ingredient_id
     ORDER BY l.at DESC, l.id DESC
     LIMIT $1`,
    [safeLimit]
  );
  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    source: r.source,
    ingredient_id: r.ingredient_id,
    ingredient_name: r.ingredient_name || `Bahan #${r.ingredient_id}`,
    unit: r.ingredient_unit || "",
    qty: r.qty !== null ? Number(r.qty) : null,
    previous_stock: r.previous_stock !== null ? Number(r.previous_stock) : null,
    new_stock: r.new_stock !== null ? Number(r.new_stock) : null,
    notes: r.notes,
    reason: r.reason,
    at: r.at
  }));
}

export async function getAnalyticsSummary(options = 7) {
  const params = typeof options === "object" && options !== null ? options : { days: options };
  const { days = 7, startDate, endDate } = params;
  const [orders, ingredients, recipes] = await Promise.all([
    getOrders(),
    getIngredients(),
    getRecipes()
  ]);
  return computeAnalyticsSummary({ orders, ingredients, recipes, days, startDate, endDate });
}

export async function getSalesExportRows({ startDate, endDate } = {}) {
  const orders = await getOrders("Selesai");
  return filterOrdersByDateRange(orders, { startDate, endDate });
}

// ---------- Users, Auth, Password Resets, & Email Outbox ----------

export function toPublicUser(u) {
  if (!u) return null;
  return {
    id: Number(u.id),
    username: u.username || "",
    email: u.email,
    name: u.name || u.username || "Pengguna",
    phone: u.phone || "",
    default_address: u.default_address || "",
    avatar_url: u.avatar_url || "",
    role: u.role || "customer",
    is_verified: Boolean(u.is_verified),
    has_password: Boolean(u.password_hash),
    has_google: Boolean(u.google_id),
    created_at: u.created_at
  };
}

export async function findUserByIdentifier(identifier) {
  const clean = String(identifier || "").trim().toLowerCase();
  if (!clean) return null;
  if (!useDb()) {
    const u = (mock.users || []).find(
      (x) =>
        (x.username && x.username.toLowerCase() === clean) ||
        (x.email && x.email.toLowerCase() === clean)
    );
    return u ? { ...u } : null;
  }
  const { rows } = await db().query(
    "SELECT * FROM users WHERE LOWER(username)=$1 OR LOWER(email)=$1 LIMIT 1",
    [clean]
  );
  return rows[0] ? { ...rows[0] } : null;
}

export async function findUserById(id) {
  const uid = Number(id);
  if (!Number.isInteger(uid) || uid <= 0) return null;
  if (!useDb()) {
    const u = (mock.users || []).find((x) => Number(x.id) === uid);
    return u ? { ...u } : null;
  }
  const { rows } = await db().query("SELECT * FROM users WHERE id=$1", [uid]);
  return rows[0] ? { ...rows[0] } : null;
}

export async function findUserByGoogleOrEmail(googleId, email) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (!useDb()) {
    const u = (mock.users || []).find(
      (x) => (googleId && x.google_id === googleId) || (cleanEmail && x.email?.toLowerCase() === cleanEmail)
    );
    return u ? { ...u } : null;
  }
  const { rows } = await db().query(
    "SELECT * FROM users WHERE ($1::text IS NOT NULL AND google_id=$1) OR LOWER(email)=$2 LIMIT 1",
    [googleId || null, cleanEmail]
  );
  return rows[0] ? { ...rows[0] } : null;
}

export async function createUser({
  username = "",
  email,
  name,
  phone = "",
  default_address = "",
  password_hash = null,
  google_id = null,
  avatar_url = "",
  role = "customer",
  is_verified = false
}) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanUsername = String(username || "").trim() || null;
  const cleanName = String(name || "").trim() || cleanEmail.split("@")[0];
  const cleanRole = ["owner", "admin", "staff", "customer"].includes(role) ? role : "customer";

  if (!useDb()) {
    const nextId = (mock.users || []).reduce((m, u) => Math.max(m, Number(u.id) || 0), 0) + 1;
    const item = {
      id: nextId,
      username: cleanUsername,
      email: cleanEmail,
      name: cleanName,
      phone: String(phone || "").trim(),
      default_address: String(default_address || "").trim(),
      password_hash,
      google_id,
      avatar_url: String(avatar_url || "").trim(),
      role: cleanRole,
      is_verified: Boolean(is_verified),
      created_at: new Date().toISOString()
    };
    mock.users.push(item);
    return { ...item };
  }

  const { rows } = await db().query(
    `INSERT INTO users (username,email,name,phone,default_address,password_hash,google_id,avatar_url,role,is_verified)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [
      cleanUsername,
      cleanEmail,
      cleanName,
      String(phone || "").trim() || null,
      String(default_address || "").trim() || null,
      password_hash,
      google_id,
      String(avatar_url || "").trim() || null,
      cleanRole,
      Boolean(is_verified)
    ]
  );
  return { ...rows[0] };
}

export async function updateUserProfile(userId, patch = {}) {
  const uid = Number(userId);
  if (!useDb()) {
    const u = (mock.users || []).find((x) => Number(x.id) === uid);
    if (!u) return null;
    if (patch.name !== undefined) u.name = String(patch.name).trim() || u.name;
    if (patch.phone !== undefined) u.phone = String(patch.phone ?? "").trim();
    if (patch.default_address !== undefined) u.default_address = String(patch.default_address ?? "").trim();
    if (patch.google_id !== undefined) u.google_id = patch.google_id;
    if (patch.avatar_url !== undefined) u.avatar_url = String(patch.avatar_url ?? "").trim();
    if (patch.is_verified !== undefined) u.is_verified = Boolean(patch.is_verified);
    if (patch.email !== undefined) u.email = String(patch.email).trim().toLowerCase();
    return { ...u };
  }
  const cur = await findUserById(uid);
  if (!cur) return null;
  const next = {
    name: patch.name !== undefined ? String(patch.name).trim() || cur.name : cur.name,
    phone: patch.phone !== undefined ? String(patch.phone ?? "").trim() : cur.phone,
    default_address: patch.default_address !== undefined ? String(patch.default_address ?? "").trim() : cur.default_address,
    google_id: patch.google_id !== undefined ? patch.google_id : cur.google_id,
    avatar_url: patch.avatar_url !== undefined ? String(patch.avatar_url ?? "").trim() : cur.avatar_url,
    is_verified: patch.is_verified !== undefined ? Boolean(patch.is_verified) : cur.is_verified,
    email: patch.email !== undefined ? String(patch.email).trim().toLowerCase() : cur.email
  };
  const { rows } = await db().query(
    `UPDATE users SET name=$1,phone=$2,default_address=$3,google_id=$4,avatar_url=$5,is_verified=$6,email=$7 WHERE id=$8 RETURNING *`,
    [next.name, next.phone || null, next.default_address || null, next.google_id || null, next.avatar_url || null, next.is_verified, next.email, uid]
  );
  return rows[0] ? { ...rows[0] } : null;
}

export async function updateUserPassword(userId, passwordHash) {
  const uid = Number(userId);
  if (!useDb()) {
    const u = (mock.users || []).find((x) => Number(x.id) === uid);
    if (!u) return false;
    u.password_hash = passwordHash;
    return true;
  }
  const res = await db().query("UPDATE users SET password_hash=$1 WHERE id=$2", [passwordHash, uid]);
  return res.rowCount > 0;
}

export async function createPasswordResetToken({ userId, email, ttlMinutes = 15 }) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  const otpCode = String(crypto.randomInt(100000, 999999));
  const resetToken = crypto.randomBytes(24).toString("hex");
  const tokenHash = sha256Hex(resetToken);
  const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000).toISOString();

  if (!useDb()) {
    const nextId = (mock.passwordResets || []).reduce((m, r) => Math.max(m, r.id || 0), 0) + 1;
    mock.passwordResets.unshift({
      id: nextId,
      user_id: Number(userId),
      email: cleanEmail,
      otp_code: otpCode,
      token_hash: tokenHash,
      expires_at: expiresAt,
      used_at: null,
      created_at: new Date().toISOString()
    });
    return { otpCode, resetToken, expiresAt };
  }

  await db().query(
    `INSERT INTO password_resets (user_id,email,otp_code,token_hash,expires_at) VALUES ($1,$2,$3,$4,$5)`,
    [Number(userId), cleanEmail, otpCode, tokenHash, expiresAt]
  );
  return { otpCode, resetToken, expiresAt };
}

export async function consumePasswordResetToken({ email, otpOrToken }) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanSecret = String(otpOrToken || "").trim();
  if (!cleanSecret) return { ok: false, message: "Kode OTP atau token reset wajib diisi." };
  const secretHash = sha256Hex(cleanSecret);
  const nowMs = Date.now();

  if (!useDb()) {
    const hit = (mock.passwordResets || []).find((r) => {
      if (cleanEmail && r.email.toLowerCase() !== cleanEmail) return false;
      return r.otp_code === cleanSecret || r.token_hash === secretHash;
    });
    if (!hit) return { ok: false, message: "Kode OTP atau tautan reset tidak valid." };
    if (hit.used_at) return { ok: false, message: "Kode reset ini sudah pernah digunakan." };
    if (new Date(hit.expires_at).getTime() <= nowMs) {
      return { ok: false, message: "Kode reset sudah kedaluwarsa (lebih dari 15 menit). Minta ulang kode baru." };
    }
    hit.used_at = new Date().toISOString();
    return { ok: true, user_id: hit.user_id, email: hit.email };
  }

  const pool = db();
  const { rows } = await pool.query(
    `SELECT * FROM password_resets
     WHERE ($1::text = '' OR LOWER(email) = LOWER($1))
       AND (otp_code = $2 OR token_hash = $3)
     ORDER BY id DESC LIMIT 1`,
    [cleanEmail, cleanSecret, secretHash]
  );
  if (!rows.length) return { ok: false, message: "Kode OTP atau tautan reset tidak valid." };
  const row = rows[0];
  if (row.used_at) return { ok: false, message: "Kode reset ini sudah pernah digunakan." };
  if (new Date(row.expires_at).getTime() <= nowMs) {
    return { ok: false, message: "Kode reset sudah kedaluwarsa (lebih dari 15 menit). Minta ulang kode baru." };
  }
  await pool.query("UPDATE password_resets SET used_at=NOW() WHERE id=$1", [row.id]);
  return { ok: true, user_id: row.user_id, email: row.email };
}

export async function getOrdersByUser(userId, email = "") {
  const uid = Number(userId || 0);
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (!useDb()) {
    return mock.orders
      .filter(
        (o) =>
          (uid > 0 && Number(o.user_id) === uid) ||
          (cleanEmail && String(o.customer_email || "").toLowerCase() === cleanEmail)
      )
      .map((o) => normalizeOrderRow({ ...o }));
  }
  const all = await dbGetOrders();
  return all.filter(
    (o) =>
      (uid > 0 && Number(o.user_id) === uid) ||
      (cleanEmail && String(o.customer_email || "").toLowerCase() === cleanEmail)
  );
}

export async function saveEmailLog(entry) {
  if (!useDb()) {
    const nextId = (mock.emailLogs || []).reduce((m, e) => Math.max(m, e.id || 0), 0) + 1;
    const saved = { id: nextId, ...entry, created_at: new Date().toISOString() };
    mock.emailLogs.unshift(saved);
    if (mock.emailLogs.length > 200) mock.emailLogs.length = 200;
    return saved;
  }
  const { rows } = await db().query(
    `INSERT INTO email_logs (preview_token,recipient_email,recipient_name,category,subject,html_body,text_body,delivery_status,provider,error_message)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [
      entry.preview_token,
      entry.recipient_email,
      entry.recipient_name || null,
      entry.category,
      entry.subject,
      entry.html_body,
      entry.text_body,
      entry.delivery_status,
      entry.provider || null,
      entry.error_message || null
    ]
  );
  return rows[0];
}

export async function getEmailLogByPreviewToken(previewToken) {
  const clean = String(previewToken || "").trim();
  if (!clean) return null;
  if (!useDb()) {
    return (mock.emailLogs || []).find((e) => e.preview_token === clean) || null;
  }
  const { rows } = await db().query("SELECT * FROM email_logs WHERE preview_token=$1 LIMIT 1", [clean]);
  return rows[0] || null;
}

export async function getRecentEmailLogs(limit = 50) {
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
  if (!useDb()) {
    return (mock.emailLogs || []).slice(0, safeLimit);
  }
  const { rows } = await db().query("SELECT * FROM email_logs ORDER BY id DESC LIMIT $1", [safeLimit]);
  return rows;
}
