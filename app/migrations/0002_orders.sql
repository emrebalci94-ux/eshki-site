-- Eshki orders. Additive only.
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  status TEXT NOT NULL DEFAULT 'yeni',
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  city TEXT NOT NULL,
  address TEXT NOT NULL,
  note TEXT,
  gift INTEGER NOT NULL DEFAULT 0,
  gift_note TEXT,
  items_json TEXT NOT NULL,
  subtotal_kurus INTEGER NOT NULL,
  item_count INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS orders_status_idx ON orders (status);
