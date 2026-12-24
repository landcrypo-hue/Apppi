-- Phase 5 : gestion locative (biens, baux, loyers, quittances)
CREATE TABLE IF NOT EXISTS rental_properties (id TEXT PRIMARY KEY, owner_uid TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL, address TEXT, city TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_rprop_owner ON rental_properties (owner_uid, created_at);
CREATE TABLE IF NOT EXISTS rental_leases (id TEXT PRIMARY KEY, property_id TEXT NOT NULL, owner_uid TEXT NOT NULL, tenant_name TEXT NOT NULL, tenant_phone TEXT, tenant_email TEXT, rent_cents INTEGER NOT NULL CHECK (rent_cents > 0), charges_cents INTEGER NOT NULL DEFAULT 0 CHECK (charges_cents >= 0), currency TEXT NOT NULL DEFAULT 'MAD', due_day INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 28), start_date TEXT NOT NULL, end_date TEXT, deposit_cents INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','ended')), notes TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_rlease_prop ON rental_leases (property_id);
CREATE INDEX IF NOT EXISTS idx_rlease_owner ON rental_leases (owner_uid, status);
CREATE TABLE IF NOT EXISTS rental_payments (id TEXT PRIMARY KEY, lease_id TEXT NOT NULL, owner_uid TEXT NOT NULL, period TEXT NOT NULL, amount_cents INTEGER NOT NULL CHECK (amount_cents > 0), method TEXT NOT NULL, paid_at TEXT NOT NULL, note TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_rpay_lease ON rental_payments (lease_id, period);
CREATE TABLE IF NOT EXISTS rental_receipts (id TEXT PRIMARY KEY, payment_id TEXT NOT NULL UNIQUE, owner_uid TEXT NOT NULL, seq INTEGER NOT NULL, number TEXT NOT NULL, pi_payment_id TEXT UNIQUE, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE UNIQUE INDEX IF NOT EXISTS idx_rrec_owner_seq ON rental_receipts (owner_uid, seq);
