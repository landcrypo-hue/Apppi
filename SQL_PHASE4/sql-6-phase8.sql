-- Phase 8 : lettres types (quota gratuit puis paiement Pi). Le contenu des lettres n'est jamais stocké.
CREATE TABLE IF NOT EXISTS letters (id TEXT PRIMARY KEY, owner_uid TEXT NOT NULL, seq INTEGER NOT NULL, number TEXT NOT NULL, kind TEXT NOT NULL, pi_payment_id TEXT UNIQUE, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE UNIQUE INDEX IF NOT EXISTS idx_letters_owner_seq ON letters (owner_uid, seq);
