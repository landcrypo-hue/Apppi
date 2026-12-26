-- Phase 13 : parrainage (code, filleuls, mois offerts)
CREATE TABLE IF NOT EXISTS referral_codes (uid TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS referrals (invitee_uid TEXT PRIMARY KEY, referrer_uid TEXT NOT NULL, claimed_at TEXT NOT NULL DEFAULT (datetime('now')), rewarded_at TEXT);
CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals (referrer_uid);
CREATE TABLE IF NOT EXISTS referral_credits (uid TEXT PRIMARY KEY, used INTEGER NOT NULL DEFAULT 0);
