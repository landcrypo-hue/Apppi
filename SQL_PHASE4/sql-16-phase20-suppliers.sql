CREATE TABLE IF NOT EXISTS syndic_suppliers (id TEXT PRIMARY KEY, residence_id TEXT NOT NULL, name TEXT NOT NULL, trade TEXT NOT NULL DEFAULT 'other', phone TEXT, whatsapp TEXT, email TEXT, notes TEXT, created_by TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_syndic_suppliers_res ON syndic_suppliers (residence_id);
