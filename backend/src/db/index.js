import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { Pool as NeonPool, neonConfig } from "@neondatabase/serverless";
import {
  SEED_INGREDIENTS,
  SEED_MENUS,
  SEED_PROMOS,
  SEED_RECIPES,
  createSeedOrders
} from "../data/seedData.js";
import { getOwnerWhatsappNumber } from "../data/storeConfig.js";
import { hashPassword } from "../utils/auth.js";

const { Pool } = pg;
if (typeof globalThis.WebSocket === "function") {
  neonConfig.webSocketConstructor = globalThis.WebSocket;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let pool = null;
let useDb = false;

export function isDbEnabled() {
  return useDb;
}

export async function initDb() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    useDb = false;
    return false;
  }
  const isNeon = /\.neon\.tech\b/i.test(url) || process.env.DB_DRIVER === "neon";
  pool = isNeon
    ? new NeonPool({ connectionString: url })
    : new Pool({
        connectionString: url,
        connectionTimeoutMillis: process.env.DB_REQUIRED === "true" ? 15000 : 4000,
        ssl: process.env.DB_SSL === "false" ? false : { rejectUnauthorized: false }
      });
  try {
    const schema = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");
    await pool.query(schema);
  } catch (err) {
    const offlineCodes = new Set(["ECONNREFUSED", "ETIMEDOUT", "ENETUNREACH", "ENOTFOUND", "EHOSTUNREACH"]);
    const isDbUnreachable =
      offlineCodes.has(err?.code) ||
      /timeout|terminated/i.test(String(err?.message || "")) ||
      (Array.isArray(err?.errors) && err.errors.some((e) => offlineCodes.has(e?.code)));
    if (isDbUnreachable && process.env.DB_REQUIRED !== "true") {
      console.warn(
        `[Samudera Jaya Backend] PERINGATAN: PostgreSQL tidak terjangkau (${err?.code || "network"}); berjalan sementara dalam mode in-memory mock.`
      );
      await pool.end().catch(() => {});
      pool = null;
      useDb = false;
      return false;
    }
    throw err;
  }
  await pool.query("ALTER TABLE menus ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE");
  await pool.query("ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_phone TEXT");
  await pool.query("ALTER TABLE orders ADD COLUMN IF NOT EXISTS fulfillment_type TEXT NOT NULL DEFAULT 'pickup_now'");
  await pool.query("ALTER TABLE orders ADD COLUMN IF NOT EXISTS scheduled_at TEXT");
  await pool.query("ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_address TEXT");
  await pool.query("ALTER TABLE orders ADD COLUMN IF NOT EXISTS buyer_lat NUMERIC(10,7)");
  await pool.query("ALTER TABLE orders ADD COLUMN IF NOT EXISTS buyer_lng NUMERIC(10,7)");
  await pool.query("ALTER TABLE orders ADD COLUMN IF NOT EXISTS distance_km NUMERIC(8,2)");
  await pool.query("ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_fee NUMERIC(12,2) NOT NULL DEFAULT 0");
  await pool.query("ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'Belum Bayar'");
  await pool.query("ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_proof_url TEXT");
  await pool.query("ALTER TABLE orders ADD COLUMN IF NOT EXISTS pickup_pin TEXT");
  await pool.query("ALTER TABLE orders ADD COLUMN IF NOT EXISTS user_id INTEGER");
  await pool.query("ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_email TEXT");
  await seedIfEmpty();
  await seedOwnerUserIfEmpty();
  useDb = true;
  return true;
}

async function seedOwnerUserIfEmpty() {
  const { rows } = await pool.query("SELECT COUNT(*)::int AS c FROM users");
  if (rows[0].c > 0) return;
  const ownerUsername = process.env.ADMIN_USERNAME || "admin";
  const ownerPassword = process.env.ADMIN_PASSWORD || "samudera2026";
  const ownerEmail = (process.env.ADMIN_EMAIL || "admin@samuderajaya.id").trim().toLowerCase();
  await pool.query(
    `INSERT INTO users (username,email,name,phone,default_address,password_hash,role,is_verified)
     VALUES ($1,$2,$3,$4,$5,$6,'owner',TRUE) ON CONFLICT DO NOTHING`,
    [
      ownerUsername,
      ownerEmail,
      "Pemilik Samudera Jaya",
      getOwnerWhatsappNumber(),
      "Cinunuk, Kec. Cileunyi, Kab. Bandung",
      hashPassword(ownerPassword)
    ]
  );
}

export function getPool() {
  return pool;
}

async function seedIfEmpty() {
  const { rows } = await pool.query("SELECT COUNT(*)::int AS c FROM menus");
  if (rows[0].c > 0) return;

  for (const m of SEED_MENUS) {
    await pool.query(
      "INSERT INTO menus (id,name,category,price,description,image_url) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING",
      [m.id, m.name, m.category, m.price, m.description, m.image_url]
    );
  }
  await pool.query("SELECT setval(pg_get_serial_sequence('menus','id'), (SELECT COALESCE(MAX(id),1) FROM menus))");

  for (const i of SEED_INGREDIENTS) {
    await pool.query(
      "INSERT INTO ingredients (id,name,current_stock,unit,rop,updated_at) VALUES ($1,$2,$3,$4,$5,NOW()) ON CONFLICT (id) DO NOTHING",
      [i.id, i.name, i.current_stock, i.unit, i.rop]
    );
  }
  await pool.query("SELECT setval(pg_get_serial_sequence('ingredients','id'), (SELECT COALESCE(MAX(id),1) FROM ingredients))");

  for (const [menuId, items] of Object.entries(SEED_RECIPES)) {
    for (const r of items) {
      await pool.query(
        "INSERT INTO recipes (menu_id,ingredient_id,qty_per_serving) VALUES ($1,$2,$3)",
        [Number(menuId), r.ingredient_id, r.qty_per_serving]
      );
    }
  }

  const sampleOrders = createSeedOrders();
  for (const ord of sampleOrders) {
    const inserted = await pool.query(
      "INSERT INTO orders (order_code,customer_name,channel,payment_method,status,notes,total_amount,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
      [
        ord.order_code,
        ord.customer_name,
        ord.channel,
        ord.payment_method,
        ord.status,
        ord.notes,
        ord.total_amount,
        ord.created_at
      ]
    );
    const dbOrderId = inserted.rows[0].id;
    for (const item of ord.items) {
      await pool.query(
        "INSERT INTO order_items (order_id,menu_id,menu_name,quantity,subtotal) VALUES ($1,$2,$3,$4,$5)",
        [dbOrderId, item.menu_id, item.menu_name, item.quantity, item.subtotal]
      );
    }
  }

  const { rows: promoCount } = await pool.query("SELECT COUNT(*)::int AS c FROM promotions");
  if (promoCount[0].c === 0) {
    for (const p of SEED_PROMOS) {
      await pool.query(
        `INSERT INTO promotions (id,title,subtitle,badge_text,promo_type,discount_percent,menu_id,banner_color,image_url,cta_text,start_date,end_date,is_active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT (id) DO NOTHING`,
        [p.id, p.title, p.subtitle, p.badge_text, p.promo_type, p.discount_percent, p.menu_id, p.banner_color, p.image_url, p.cta_text, p.start_date || null, p.end_date || null, p.is_active]
      );
    }
    await pool.query("SELECT setval(pg_get_serial_sequence('promotions','id'), (SELECT COALESCE(MAX(id),1) FROM promotions))");
  }
}
