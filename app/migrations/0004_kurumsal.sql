-- Corporate (kurumsal) order requests. Uploaded files live in R2 under kurumsal/<code>/. Additive only.
CREATE TABLE IF NOT EXISTS corporate_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  status TEXT NOT NULL DEFAULT 'yeni',
  company TEXT NOT NULL,
  contact_name TEXT NOT NULL,
  role TEXT,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  city TEXT,
  quantity TEXT NOT NULL,
  products TEXT,
  customizations TEXT,
  deadline TEXT,
  message TEXT,
  files_json TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS corporate_requests_status_idx ON corporate_requests (status);
