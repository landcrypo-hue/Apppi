-- Phase 14 : dépenses par bien (revenu net)
CREATE TABLE IF NOT EXISTS rental_expenses (id TEXT PRIMARY KEY, owner_uid TEXT NOT NULL, property_id TEXT NOT NULL, amount_cents INTEGER NOT NULL CHECK (amount_cents > 0), currency TEXT NOT NULL DEFAULT 'MAD', category TEXT NOT NULL, spent_at TEXT NOT NULL, note TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_rexp_prop ON rental_expenses (property_id, spent_at);
CREATE INDEX IF NOT EXISTS idx_rexp_owner ON rental_expenses (owner_uid, spent_at);
