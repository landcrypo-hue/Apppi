-- Eservices : schema initial (Cloudflare D1 / SQLite)

CREATE TABLE IF NOT EXISTS users (
  uid           TEXT PRIMARY KEY,
  username      TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payments (
  payment_id TEXT PRIMARY KEY,
  uid        TEXT NOT NULL,
  service_id TEXT NOT NULL,
  amount     REAL NOT NULL,
  memo       TEXT,
  metadata   TEXT,
  status     TEXT NOT NULL CHECK (status IN ('approved', 'completed', 'cancelled')),
  txid       TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_payments_uid ON payments (uid, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_txid ON payments (txid) WHERE txid IS NOT NULL;
