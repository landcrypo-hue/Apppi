-- Phase 4 : liens temporaires de fichier, support (tickets), demarches (dossiers)
CREATE TABLE IF NOT EXISTS file_shares (token TEXT PRIMARY KEY, file_id TEXT NOT NULL, expires_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_file_shares_exp ON file_shares (expires_at);
CREATE TABLE IF NOT EXISTS admins (uid TEXT PRIMARY KEY, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS tickets (id TEXT PRIMARY KEY, uid TEXT NOT NULL, username TEXT NOT NULL DEFAULT '', subject TEXT NOT NULL, category TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','answered','closed')), created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_tickets_uid ON tickets (uid, updated_at);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets (status, updated_at);
CREATE TABLE IF NOT EXISTS ticket_messages (id TEXT PRIMARY KEY, ticket_id TEXT NOT NULL, author_uid TEXT NOT NULL, is_staff INTEGER NOT NULL DEFAULT 0, body TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_tmsg_ticket ON ticket_messages (ticket_id, created_at);
CREATE TABLE IF NOT EXISTS procedures (id TEXT PRIMARY KEY, uid TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, notes TEXT, due_date TEXT, status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','in_progress','done')), created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_proc_uid ON procedures (uid, updated_at);
CREATE TABLE IF NOT EXISTS procedure_items (id TEXT PRIMARY KEY, procedure_id TEXT NOT NULL, label TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, position INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS idx_pitems_proc ON procedure_items (procedure_id, position);
