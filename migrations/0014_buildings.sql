-- Phase 15 : grandes résidences (immeubles, lots communs, autres revenus)
CREATE TABLE IF NOT EXISTS buildings (id TEXT PRIMARY KEY, residence_id TEXT NOT NULL, name TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE (residence_id, name));
CREATE INDEX IF NOT EXISTS idx_buildings_res ON buildings (residence_id);
ALTER TABLE units ADD COLUMN building_id TEXT;
ALTER TABLE units ADD COLUMN common INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_units_building ON units (building_id);
CREATE TABLE IF NOT EXISTS syndic_incomes (id TEXT PRIMARY KEY, residence_id TEXT NOT NULL, label TEXT NOT NULL, amount INTEGER NOT NULL CHECK (amount > 0), received_at TEXT NOT NULL, unit_id TEXT, recorded_by TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_incomes_res ON syndic_incomes (residence_id, received_at);
