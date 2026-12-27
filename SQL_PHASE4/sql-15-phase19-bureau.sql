ALTER TABLE syndic_members ADD COLUMN title TEXT;
CREATE TABLE IF NOT EXISTS syndic_audit (id TEXT PRIMARY KEY, residence_id TEXT NOT NULL, actor_uid TEXT NOT NULL, actor_name TEXT NOT NULL DEFAULT '', action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_syndic_audit_res ON syndic_audit (residence_id, created_at);
UPDATE syndic_members SET title = 'president' WHERE role = 'manager' AND uid IS NOT NULL AND uid = (SELECT created_by FROM residences WHERE id = syndic_members.residence_id);
UPDATE syndic_members SET title = 'president' WHERE role = 'manager' AND title IS NULL AND id = (SELECT m2.id FROM syndic_members m2 WHERE m2.residence_id = syndic_members.residence_id AND m2.role = 'manager' ORDER BY m2.created_at, m2.id LIMIT 1) AND NOT EXISTS (SELECT 1 FROM syndic_members p WHERE p.residence_id = syndic_members.residence_id AND p.title = 'president');
UPDATE syndic_members SET title = 'treasurer' WHERE role = 'manager' AND title IS NULL;
