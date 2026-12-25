-- Phase 10 : etats des lieux (entree / sortie) avec photos
CREATE TABLE IF NOT EXISTS rental_inspections (id TEXT PRIMARY KEY, owner_uid TEXT NOT NULL, lease_id TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('entry','exit')), inspected_on TEXT NOT NULL, notes TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_rinsp_lease ON rental_inspections (lease_id, created_at);
CREATE TABLE IF NOT EXISTS rental_inspection_items (id TEXT PRIMARY KEY, inspection_id TEXT NOT NULL, owner_uid TEXT NOT NULL, position INTEGER NOT NULL, room TEXT NOT NULL, label TEXT NOT NULL, condition TEXT NOT NULL CHECK (condition IN ('good','fair','poor')), comment TEXT, photos TEXT NOT NULL DEFAULT '[]');
CREATE INDEX IF NOT EXISTS idx_rinspi_insp ON rental_inspection_items (inspection_id, position);
