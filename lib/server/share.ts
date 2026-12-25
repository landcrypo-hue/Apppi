import type { D1DatabaseLike } from "@/lib/server/cloudflare"
import { HttpError } from "@/lib/server/errors"
import { canReadFile, readFile, saveFile } from "@/lib/server/files"
import type { PiUserInfo } from "@/lib/server/pi-api"

const TTL_MINUTES = 10
const MAX_ACTIVE = 5

function token(): string {
  const a = new Uint8Array(24)
  crypto.getRandomValues(a)
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("")
}

export async function purgeExpiredShares(db: D1DatabaseLike) {
  const expired = "(SELECT file_id FROM file_shares WHERE expires_at <= datetime('now'))"
  await db.batch([
    db.prepare(`DELETE FROM file_chunks WHERE file_id IN ${expired}`),
    db.prepare(`DELETE FROM files WHERE id IN ${expired}`),
    db.prepare("DELETE FROM file_shares WHERE expires_at <= datetime('now')"),
  ])
}

// Temporary public link (unguessable, 10 minutes) so the phone's own browser can open/save the file.
export async function createShare(db: D1DatabaseLike, user: PiUserInfo, input: Record<string, unknown>): Promise<{ token: string; expiresInMinutes: number }> {
  await purgeExpiredShares(db)
  const active = await db
    .prepare("SELECT COUNT(*) AS n FROM file_shares s JOIN files f ON f.id = s.file_id WHERE f.owner_uid = ?")
    .bind(user.uid)
    .first<{ n: number }>()
  if ((active?.n ?? 0) >= MAX_ACTIVE) throw new HttpError(429, "Too many active links. Wait a few minutes.")
  let fileId: string
  if (typeof input.file_id === "string") {
    // Share an already stored file (e.g. a syndic attachment or a video): the link serves a private copy that expires with it.
    if (!/^[0-9a-f-]{36}$/.test(input.file_id) || !(await canReadFile(db, user, input.file_id))) throw new HttpError(404, "File not found")
    fileId = crypto.randomUUID()
    await db.batch([
      db.prepare("INSERT INTO files (id, owner_uid, name, mime, size, chunks) SELECT ?, ?, name, mime, size, chunks FROM files WHERE id = ?").bind(fileId, user.uid, input.file_id),
      db.prepare("INSERT INTO file_chunks (file_id, idx, data) SELECT ?, idx, data FROM file_chunks WHERE file_id = ?").bind(fileId, input.file_id),
    ])
  } else {
    fileId = (await saveFile(db, user, input)).id
  }
  const t = token()
  await db.prepare(`INSERT INTO file_shares (token, file_id, expires_at) VALUES (?, ?, datetime('now', '+${TTL_MINUTES} minutes'))`).bind(t, fileId).run()
  return { token: t, expiresInMinutes: TTL_MINUTES }
}

export async function readShare(db: D1DatabaseLike, tok: string) {
  if (!/^[0-9a-f]{48}$/.test(tok)) throw new HttpError(404, "Link not found or expired")
  const row = await db.prepare("SELECT file_id FROM file_shares WHERE token = ? AND expires_at > datetime('now')").bind(tok).first<{ file_id: string }>()
  if (!row) throw new HttpError(404, "Link not found or expired")
  const file = await readFile(db, row.file_id)
  if (!file) throw new HttpError(404, "Link not found or expired")
  return file
}

// Metadata only (no file bytes) for the landing page.
export async function readShareMeta(db: D1DatabaseLike, tok: string): Promise<{ name: string; mime: string; size: number; minutesLeft: number }> {
  if (!/^[0-9a-f]{48}$/.test(tok)) throw new HttpError(404, "Link not found or expired")
  const row = await db
    .prepare("SELECT f.name, f.mime, f.size, CAST((julianday(s.expires_at) - julianday('now')) * 1440 AS INTEGER) AS left FROM file_shares s JOIN files f ON f.id = s.file_id WHERE s.token = ? AND s.expires_at > datetime('now')")
    .bind(tok)
    .first<{ name: string; mime: string; size: number; left: number }>()
  if (!row) throw new HttpError(404, "Link not found or expired")
  return { name: row.name, mime: row.mime, size: row.size, minutesLeft: Math.max(1, row.left) }
}
