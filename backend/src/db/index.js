import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import {
  SEED_INGREDIENTS,
  SEED_MENUS,
  SEED_RECIPES,
  createSeedOrders
} from "../data/seedData.js";

const { Pool } = pg;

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
  pool = new Pool({
    connectionString: url,
    ssl: process.env.DB_SSL === "false" ? false : { rejectUnauthorized: false }
  });
  const schema = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");
  await pool.query(schema);
  await seedIfEmpty();
  useDb = true;
  return true;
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
}
