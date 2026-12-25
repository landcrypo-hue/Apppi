-- Phase 6 : abonnement syndic (paiement Pi) + photos/videos des biens loues
CREATE TABLE IF NOT EXISTS syndic_subscriptions (residence_id TEXT PRIMARY KEY, active_until TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS syndic_subscription_payments (pi_payment_id TEXT PRIMARY KEY, residence_id TEXT NOT NULL, uid TEXT NOT NULL, months INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS rental_media (id TEXT PRIMARY KEY, property_id TEXT NOT NULL, owner_uid TEXT NOT NULL, file_id TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('photo','video')), category TEXT NOT NULL DEFAULT 'general', caption TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_rmedia_prop ON rental_media (property_id, created_at);
CREATE TABLE IF NOT EXISTS upload_parts (upload_id TEXT NOT NULL, idx INTEGER NOT NULL, data TEXT NOT NULL, owner_uid TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (upload_id, idx));
