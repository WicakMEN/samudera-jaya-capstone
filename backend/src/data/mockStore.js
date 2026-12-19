// In-memory mock store saat DATABASE_URL tidak disetel.
// Menggunakan dataset terpadu dari ./seedData.js agar 100% sinkron dengan PostgreSQL & AI Service.

import {
  SEED_INGREDIENTS,
  SEED_MENUS,
  SEED_PROMOS,
  SEED_RECIPES,
  createSeedOrders
} from "./seedData.js";
import { getOwnerWhatsappNumber } from "./storeConfig.js";
import { hashPassword } from "../utils/auth.js";

function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export const ingredients = [];
export const recipes = {};
export const menus = [];
export const promotions = [];
export const orders = [];
export const stockLogs = [];
export const users = [];
export const passwordResets = [];
export const emailLogs = [];

export function resetMockStore(referenceNow = new Date()) {
  const nowIso = referenceNow.toISOString();
  ingredients.splice(
    0,
    ingredients.length,
    ...SEED_INGREDIENTS.map((ing) => ({ ...ing, updated_at: nowIso }))
  );

  for (const key of Object.keys(recipes)) {
    delete recipes[key];
  }
  for (const [menuId, items] of Object.entries(SEED_RECIPES)) {
    recipes[menuId] = items.map((r) => ({ ...r }));
  }

  menus.splice(
    0,
    menus.length,
    ...SEED_MENUS.map(({ data_source: _ds, ...menu }) => ({ is_active: true, ...menu }))
  );
  promotions.splice(
    0,
    promotions.length,
    ...SEED_PROMOS.map((p) => ({ ...p, created_at: nowIso }))
  );
  orders.splice(0, orders.length, ...createSeedOrders(referenceNow));
  stockLogs.splice(0, stockLogs.length);

  const ownerUsername = process.env.ADMIN_USERNAME || "admin";
  const ownerPassword = process.env.ADMIN_PASSWORD || "samudera2026";
  const ownerEmail = (process.env.ADMIN_EMAIL || "admin@samuderajaya.id").trim().toLowerCase();
  users.splice(0, users.length, {
    id: 1,
    username: ownerUsername,
    email: ownerEmail,
    name: "Pemilik Samudera Jaya",
    phone: getOwnerWhatsappNumber(),
    default_address: "Cinunuk, Kec. Cileunyi, Kab. Bandung",
    password_hash: hashPassword(ownerPassword),
    google_id: null,
    avatar_url: "",
    role: "owner",
    is_verified: true,
    created_at: nowIso
  });
  passwordResets.splice(0, passwordResets.length);
  emailLogs.splice(0, emailLogs.length);
}

resetMockStore();

export function computeMaxServings(menuId) {
  const menu = menus.find((m) => m.id === Number(menuId));
  if (menu && menu.is_active === false) return 0;
  const recipe = recipes[menuId] || [];
  if (recipe.length === 0) return 50;
  let minServings = Infinity;
  for (const r of recipe) {
    const ing = ingredients.find((i) => i.id === r.ingredient_id);
    if (!ing) return 0;
    const possible = Math.floor(ing.current_stock / r.qty_per_serving);
    if (possible < minServings) minServings = possible;
  }
  return minServings === Infinity ? 0 : minServings;
}

export function deductIngredientsForItems(items, note = "Pemotongan stok otomatis dari pesanan selesai") {
  const deducted = [];
  for (const item of items) {
    const recipe = recipes[item.menu_id] || [];
    for (const r of recipe) {
      const ing = ingredients.find((i) => i.id === r.ingredient_id);
      if (!ing) continue;
      const qtyToDeduct = round2(r.qty_per_serving * item.quantity);
      const previousStock = round2(ing.current_stock);
      const newStock = round2(Math.max(0, previousStock - qtyToDeduct));
      ing.current_stock = newStock;
      ing.updated_at = new Date().toISOString();

      stockLogs.push({
        type: "deduction",
        source: "order",
        ingredient_id: ing.id,
        qty: qtyToDeduct,
        previous_stock: previousStock,
        new_stock: newStock,
        notes: note,
        at: ing.updated_at
      });

      const existing = deducted.find((d) => d.ingredient_id === ing.id);
      if (existing) {
        existing.deducted_qty = round2(existing.deducted_qty + qtyToDeduct);
        existing.remaining_stock = ing.current_stock;
        existing.is_low_stock = ing.current_stock <= ing.rop;
      } else {
        deducted.push({
          ingredient_id: ing.id,
          name: ing.name,
          deducted_qty: qtyToDeduct,
          unit: ing.unit,
          remaining_stock: ing.current_stock,
          rop: ing.rop,
          is_low_stock: ing.current_stock <= ing.rop
        });
      }
    }
  }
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
