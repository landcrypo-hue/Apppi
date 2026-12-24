-- Phase 5 : annuaire communautaire des commerces et services qui acceptent Pi
CREATE TABLE IF NOT EXISTS pi_places (id TEXT PRIMARY KEY, owner_uid TEXT NOT NULL, name TEXT NOT NULL, category TEXT NOT NULL, address TEXT, city TEXT, lat REAL NOT NULL, lng REAL NOT NULL, phone TEXT, notes TEXT, status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')), created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_places_geo ON pi_places (status, lat, lng);
CREATE INDEX IF NOT EXISTS idx_places_owner ON pi_places (owner_uid, created_at);
CREATE TABLE IF NOT EXISTS pi_place_votes (place_id TEXT NOT NULL, uid TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('confirm','report')), created_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (place_id, uid));
