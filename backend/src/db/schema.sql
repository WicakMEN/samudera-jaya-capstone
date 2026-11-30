-- Skema basis data PostgreSQL untuk UMKM Samudera Jaya (Tim A26-CS098)
-- Dijalankan otomatis oleh backend saat DATABASE_URL tersedia.

CREATE TABLE IF NOT EXISTS menus (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT,
  price NUMERIC(12,2) NOT NULL DEFAULT 0,
  description TEXT,
  image_url TEXT
);

CREATE TABLE IF NOT EXISTS ingredients (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  current_stock NUMERIC(12,2) NOT NULL DEFAULT 0,
  unit TEXT NOT NULL,
  rop NUMERIC(12,2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS recipes (
  id SERIAL PRIMARY KEY,
  menu_id INTEGER NOT NULL REFERENCES menus(id) ON DELETE CASCADE,
  ingredient_id INTEGER NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
  qty_per_serving NUMERIC(12,2) NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  order_code TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  channel TEXT NOT NULL,
  payment_method TEXT,
  status TEXT NOT NULL,
  notes TEXT,
  total_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  menu_id INTEGER,
  menu_name TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  subtotal NUMERIC(12,2) NOT NULL
);

CREATE TABLE IF NOT EXISTS stock_logs (
  id SERIAL PRIMARY KEY,
  type TEXT NOT NULL,
  source TEXT,
  ingredient_id INTEGER REFERENCES ingredients(id) ON DELETE SET NULL,
  qty NUMERIC(12,2),
  previous_stock NUMERIC(12,2),
  new_stock NUMERIC(12,2),
  notes TEXT,
  reason TEXT,
  at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
