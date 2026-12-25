-- Phase 11 : rappels (echeances de documents, report de rappels)
CREATE TABLE IF NOT EXISTS doc_expiries (id TEXT PRIMARY KEY, uid TEXT NOT NULL, label TEXT NOT NULL, expires_on TEXT NOT NULL, remind_days INTEGER NOT NULL DEFAULT 30, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_docexp_uid ON doc_expiries (uid, expires_on);
CREATE TABLE IF NOT EXISTS reminder_snoozes (uid TEXT NOT NULL, key TEXT NOT NULL, until TEXT NOT NULL, PRIMARY KEY (uid, key));
