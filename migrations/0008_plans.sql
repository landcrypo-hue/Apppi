-- Phase 9 : abonnements par palier (Locations, Dossiers, Stockage), période de grâce, paliers syndic par lots
CREATE TABLE IF NOT EXISTS plan_subscriptions (uid TEXT NOT NULL, plan TEXT NOT NULL, tier INTEGER NOT NULL, ends_at TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (uid, plan));
CREATE TABLE IF NOT EXISTS plan_payments (pi_payment_id TEXT PRIMARY KEY, uid TEXT NOT NULL, plan TEXT NOT NULL, tier INTEGER NOT NULL, months INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS plan_grace (uid TEXT NOT NULL, plan TEXT NOT NULL, ends_at TEXT NOT NULL, PRIMARY KEY (uid, plan));
ALTER TABLE syndic_subscriptions ADD COLUMN max_units INTEGER;
INSERT OR IGNORE INTO plan_grace (uid, plan, ends_at) SELECT DISTINCT owner_uid, 'rentals', datetime('now', '+30 days') FROM rental_properties;
INSERT OR IGNORE INTO plan_grace (uid, plan, ends_at) SELECT uid, 'procedures', datetime('now', '+30 days') FROM procedures WHERE status != 'done' GROUP BY uid HAVING COUNT(*) >= 5;
INSERT OR IGNORE INTO plan_grace (uid, plan, ends_at) SELECT owner_uid, 'storage', datetime('now', '+30 days') FROM files GROUP BY owner_uid HAVING SUM(size) > 52428800;
