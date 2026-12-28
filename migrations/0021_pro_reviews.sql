CREATE TABLE IF NOT EXISTS pro_reviews (id TEXT PRIMARY KEY, request_id TEXT NOT NULL UNIQUE, pro_uid TEXT NOT NULL, client_uid TEXT NOT NULL, client_username TEXT NOT NULL DEFAULT '', rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5), comment TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_pro_reviews_pro ON pro_reviews (pro_uid, created_at);
CREATE INDEX IF NOT EXISTS idx_pro_reviews_client ON pro_reviews (client_uid, pro_uid, created_at);
