import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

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
  pool = new Pool({ connectionString: url, ssl: process.env.DB_SSL === "false" ? false : { rejectUnauthorized: false } });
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

  const menus = [
    [1, "Mie Ayam Original", "Makanan", 15000, "Mie basah kenyal dengan topping ayam kecap gurih dan sawi segar.", "https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=600&q=80"],
    [2, "Bakso Yamin Spesial", "Makanan", 18000, "Mie yamin manis gurih dipadukan dengan 5 butir bakso daging sapi.", "https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=600&q=80"],
    [3, "Bakso Kuah Polos", "Makanan", 14000, "6 butir bakso daging sapi dengan kuah kaldu hangat.", "https://images.unsplash.com/photo-1547592166-23ac45744acd?auto=format&fit=crop&w=600&q=80"]
  ];
  for (const m of menus) {
    await pool.query("INSERT INTO menus (id,name,category,price,description,image_url) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING", m);
  }
  await pool.query("SELECT setval(pg_get_serial_sequence('menus','id'), (SELECT COALESCE(MAX(id),1) FROM menus))");

  const ingredients = [
    [1, "Mie Basah", 4500, "gram", 1500],
    [2, "Bakso", 90, "butir", 30],
    [3, "Bumbu Yamin", 1800, "gram", 600],
    [4, "Kemasan Bowl", 22, "pcs", 25],
    [5, "Daging Ayam", 3000, "gram", 1000],
    [6, "Ceker Ayam", 1000, "gram", 300],
    [7, "Telur", 120, "butir", 30],
    [8, "Kulit Pangsit", 200, "lembar", 50],
    [9, "Sawi Hijau", 1500, "gram", 500],
    [10, "Minyak Bawang", 500, "ml", 150],
    [11, "Kecap Manis", 20, "botol", 5],
    [12, "Teh Botol Sosro", 24, "botol", 6],
    [13, "Air Mineral", 24, "botol", 6]
  ];
  for (const i of ingredients) {
    await pool.query("INSERT INTO ingredients (id,name,current_stock,unit,rop,updated_at) VALUES ($1,$2,$3,$4,$5,NOW()) ON CONFLICT (id) DO NOTHING", i);
  }
  await pool.query("SELECT setval(pg_get_serial_sequence('ingredients','id'), (SELECT COALESCE(MAX(id),1) FROM ingredients))");

  const recipes = [
    [1, 1, 150], [1, 3, 30], [1, 4, 1],
    [2, 1, 150], [2, 2, 5], [2, 3, 40], [2, 4, 1],
    [3, 2, 6], [3, 4, 1]
  ];
  for (const r of recipes) {
    await pool.query("INSERT INTO recipes (menu_id,ingredient_id,qty_per_serving) VALUES ($1,$2,$3)", r);
  }

  // seed sample orders
  const o1 = await pool.query(
    "INSERT INTO orders (order_code,customer_name,channel,status,notes,total_amount,created_at) VALUES ($1,$2,$3,$4,$5,$6,NOW() - INTERVAL '15 minutes') RETURNING id",
    ["ORD-20261126-101", "Siti Aminah", "online_katalog", "Menunggu Konfirmasi", "Pedas sedang", 33000]
  );
  await pool.query("INSERT INTO order_items (order_id,menu_id,menu_name,quantity,subtotal) VALUES ($1,$2,$3,$4,$5)", [o1.rows[0].id, 1, "Mie Ayam Original", 1, 15000]);
  await pool.query("INSERT INTO order_items (order_id,menu_id,menu_name,quantity,subtotal) VALUES ($1,$2,$3,$4,$5)", [o1.rows[0].id, 2, "Bakso Yamin Spesial", 1, 18000]);

  const o2 = await pool.query(
    "INSERT INTO orders (order_code,customer_name,channel,payment_method,status,notes,total_amount,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,NOW() - INTERVAL '1 hour') RETURNING id",
    ["TRX-20261126-100", "Pelanggan Kasir", "offline_kasir", "tunai", "Selesai", "Meja 2", 30000]
  );
  await pool.query("INSERT INTO order_items (order_id,menu_id,menu_name,quantity,subtotal) VALUES ($1,$2,$3,$4,$5)", [o2.rows[0].id, 1, "Mie Ayam Original", 2, 30000]);
}
