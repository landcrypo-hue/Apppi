-- Phase 12 : portail locataire / adherent (liens prives en lecture seule) et signalements
CREATE TABLE IF NOT EXISTS portal_links (token TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('lease','member')), ref_id TEXT NOT NULL, owner_uid TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_portal_ref ON portal_links (kind, ref_id);
CREATE TABLE IF NOT EXISTS portal_requests (id TEXT PRIMARY KEY, kind TEXT NOT NULL, ref_id TEXT NOT NULL, title TEXT NOT NULL, body TEXT, status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done')), created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_portal_req ON portal_requests (kind, ref_id, created_at);
