import type { D1DatabaseLike } from "@/lib/server/cloudflare"
import { HttpError } from "@/lib/server/errors"
import type { PiUserInfo } from "@/lib/server/pi-api"

export const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const
export const VIDEO_MIME = ["video/mp4", "video/webm", "video/quicktime"] as const
export const MAX_VIDEO_BYTES = 15 * 1024 * 1024
export const PART_CHARS = 1_000_000 // base64 chars per part (750 KB), well under D1's 2 MB row limit
export const MAX_BASE64_CHARS = 6_000_000 // ~4.5 MB file
export const MAX_USER_BYTES = 100 * 1024 * 1024
const CHUNK_CHARS = 600_000 // stays far below D1's 2 MB row limit

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function bytesToB64(bytes: Uint8Array): string {
  let s = ""
  const step = 0x8000
  for (let i = 0; i < bytes.length; i += step) s += String.fromCharCode(...bytes.subarray(i, i + step))
  return btoa(s)
}

function magicMatches(mime: string, b: Uint8Array): boolean {
  const eq = (sig: number[], off = 0) => sig.every((x, i) => b[off + i] === x)
  if (mime === "image/jpeg") return eq([0xff, 0xd8, 0xff])
  if (mime === "image/png") return eq([0x89, 0x50, 0x4e, 0x47])
  if (mime === "image/webp") return eq([0x52, 0x49, 0x46, 0x46]) && eq([0x57, 0x45, 0x42, 0x50], 8)
  if (mime === "application/pdf") return eq([0x25, 0x50, 0x44, 0x46])
  if (mime === "video/mp4" || mime === "video/quicktime") return eq([0x66, 0x74, 0x79, 0x70], 4) // "ftyp"
  if (mime === "video/webm") return eq([0x1a, 0x45, 0xdf, 0xa3])
  return false
}

export async function saveFile(
  db: D1DatabaseLike,
  user: PiUserInfo,
  input: Record<string, unknown>,
): Promise<{ id: string; name: string; mime: string; size: number }> {
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 120) : ""
  if (!name) throw new HttpError(400, "Invalid name")
  const mime = typeof input.mime === "string" ? input.mime : ""
  if (!(ALLOWED_MIME as readonly string[]).includes(mime)) throw new HttpError(400, "File type not allowed (JPEG, PNG, WebP or PDF)")
  const data = typeof input.data === "string" ? input.data : ""
  if (!data || data.length > MAX_BASE64_CHARS) throw new HttpError(413, "File too large (max 4 MB)")
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data) || data.length % 4 !== 0) throw new HttpError(400, "Invalid file data")

  let bytes: Uint8Array
  try {
    bytes = b64ToBytes(data)
  } catch {
    throw new HttpError(400, "Invalid file data")
  }
  if (!magicMatches(mime, bytes)) throw new HttpError(400, "File content does not match its type")

  const used = await db.prepare("SELECT COALESCE(SUM(size), 0) AS total FROM files WHERE owner_uid = ?").bind(user.uid).first<{ total: number }>()
  if ((used?.total ?? 0) + bytes.length > MAX_USER_BYTES) throw new HttpError(413, "Storage quota reached (100 MB)")

  const id = crypto.randomUUID()
  const chunks: string[] = []
  for (let i = 0; i < data.length; i += CHUNK_CHARS) chunks.push(data.slice(i, i + CHUNK_CHARS))

  const stmts = [
    db.prepare("INSERT INTO files (id, owner_uid, name, mime, size, chunks) VALUES (?, ?, ?, ?, ?, ?)").bind(id, user.uid, name, mime, bytes.length, chunks.length),
    ...chunks.map((c, i) => db.prepare("INSERT INTO file_chunks (file_id, idx, data) VALUES (?, ?, ?)").bind(id, i, c)),
  ]
  await db.batch(stmts)
  return { id, name, mime, size: bytes.length }
}

const MEMBER_MATCH = "(m.uid = ?1 OR (m.uid IS NULL AND m.pi_username IS NOT NULL AND lower(m.pi_username) = lower(?2)))"

// A file is readable by its owner, or by any member of a residence where it is attached.
export async function canReadFile(db: D1DatabaseLike, user: PiUserInfo, fileId: string): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT 1 AS ok FROM files f WHERE f.id = ?3 AND (
         f.owner_uid = ?1
         OR EXISTS (SELECT 1 FROM syndic_documents d JOIN syndic_members m ON m.residence_id = d.residence_id WHERE d.file_id = f.id AND ${MEMBER_MATCH})
         OR EXISTS (SELECT 1 FROM expenses e JOIN syndic_members m ON m.residence_id = e.residence_id WHERE e.file_id = f.id AND ${MEMBER_MATCH})
         OR EXISTS (SELECT 1 FROM incidents i JOIN syndic_members m ON m.residence_id = i.residence_id WHERE i.photo_file_id = f.id AND ${MEMBER_MATCH})
         OR EXISTS (SELECT 1 FROM meetings g JOIN syndic_members m ON m.residence_id = g.residence_id WHERE g.minutes_file_id = f.id AND ${MEMBER_MATCH})
       ) LIMIT 1`,
    )
    .bind(user.uid, user.username, fileId)
    .first<{ ok: number }>()
  return !!row
}

export async function readFile(db: D1DatabaseLike, fileId: string): Promise<{ name: string; mime: string; bytes: Uint8Array } | null> {
  const meta = await db.prepare("SELECT name, mime, chunks FROM files WHERE id = ?").bind(fileId).first<{ name: string; mime: string; chunks: number }>()
  if (!meta) return null
  const rows = await db.prepare("SELECT data FROM file_chunks WHERE file_id = ? ORDER BY idx").bind(fileId).all<{ data: string }>()
  const parts = rows.results ?? []
  if (parts.length !== meta.chunks) throw new HttpError(500, "File is incomplete")
  return { name: meta.name, mime: meta.mime, bytes: b64ToBytes(parts.map((p) => p.data).join("")) }
}

export { bytesToB64 }

// Large files (videos) arrive in parts of at most PART_CHARS base64 characters, then are assembled.
// Parts are staged in upload_parts so a half-finished upload never creates a readable file.
export async function uploadPart(db: D1DatabaseLike, user: PiUserInfo, input: Record<string, unknown>): Promise<{ ok: true }> {
  const uploadId = typeof input.upload_id === "string" ? input.upload_id : ""
  if (!/^[0-9a-f-]{36}$/.test(uploadId)) throw new HttpError(400, "Invalid upload")
  const idx = Number(input.idx)
  const maxParts = Math.ceil((MAX_VIDEO_BYTES * 4) / 3 / PART_CHARS) + 1
  if (!Number.isInteger(idx) || idx < 0 || idx >= maxParts) throw new HttpError(400, "Invalid part")
  const data = typeof input.data === "string" ? input.data : ""
  if (!data || data.length > PART_CHARS) throw new HttpError(413, "Part too large")
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new HttpError(400, "Invalid file data")
  // One statement per part (fast): the insert is refused if another user already owns this upload id.
  const taken = await db.prepare("SELECT 1 AS ok FROM upload_parts WHERE upload_id = ? AND owner_uid <> ? LIMIT 1").bind(uploadId, user.uid).first()
  if (taken) throw new HttpError(403, "Invalid upload")
  if (idx === 0) await db.prepare("DELETE FROM upload_parts WHERE created_at < datetime('now', '-1 day')").run()
  await db.prepare("INSERT OR REPLACE INTO upload_parts (upload_id, idx, data, owner_uid) VALUES (?, ?, ?, ?)").bind(uploadId, idx, data, user.uid).run()
  return { ok: true }
}

export async function finishUpload(db: D1DatabaseLike, user: PiUserInfo, input: Record<string, unknown>): Promise<{ id: string; name: string; mime: string; size: number }> {
  const uploadId = typeof input.upload_id === "string" ? input.upload_id : ""
  if (!/^[0-9a-f-]{36}$/.test(uploadId)) throw new HttpError(400, "Invalid upload")
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 120) : ""
  if (!name) throw new HttpError(400, "Invalid name")
  const mime = typeof input.mime === "string" ? input.mime : ""
  if (!(VIDEO_MIME as readonly string[]).includes(mime)) throw new HttpError(400, "Video type not allowed (MP4, WebM or MOV)")
  const parts = (await db.prepare("SELECT idx, data FROM upload_parts WHERE upload_id = ? AND owner_uid = ? ORDER BY idx").bind(uploadId, user.uid).all<{ idx: number; data: string }>()).results ?? []
  if (!parts.length) throw new HttpError(400, "Nothing uploaded")
  let size = 0
  parts.forEach((p, i) => {
    if (p.idx !== i) throw new HttpError(400, "Upload incomplete")
    const last = i === parts.length - 1
    if (p.data.length % 4 !== 0 || (!last && p.data.includes("="))) throw new HttpError(400, "Invalid file data")
    size += (p.data.length * 3) / 4 - (p.data.endsWith("==") ? 2 : p.data.endsWith("=") ? 1 : 0)
  })
  const expected = Number(input.size)
  if (Number.isFinite(expected) && expected > 0 && expected !== size) throw new HttpError(400, "Upload incomplete")
  if (size > MAX_VIDEO_BYTES) throw new HttpError(413, "Video too large (max 15 MB)")
  if (!magicMatches(mime, b64ToBytes(parts[0].data.slice(0, 16)))) throw new HttpError(400, "File content does not match its type")
  const used = await db.prepare("SELECT COALESCE(SUM(size), 0) AS total FROM files WHERE owner_uid = ?").bind(user.uid).first<{ total: number }>()
  if ((used?.total ?? 0) + size > MAX_USER_BYTES) throw new HttpError(413, "Storage quota reached (100 MB)")
  const id = crypto.randomUUID()
  await db.batch([
    db.prepare("INSERT INTO files (id, owner_uid, name, mime, size, chunks) VALUES (?, ?, ?, ?, ?, ?)").bind(id, user.uid, name, mime, size, parts.length),
    db.prepare("INSERT INTO file_chunks (file_id, idx, data) SELECT ?, idx, data FROM upload_parts WHERE upload_id = ? AND owner_uid = ?").bind(id, uploadId, user.uid),
    db.prepare("DELETE FROM upload_parts WHERE upload_id = ? AND owner_uid = ?").bind(uploadId, user.uid),
  ])
  return { id, name, mime, size }
}

export async function deleteFile(db: D1DatabaseLike, uid: string, fileId: string): Promise<void> {
  await db.batch([
    db.prepare("DELETE FROM file_chunks WHERE file_id IN (SELECT id FROM files WHERE id = ? AND owner_uid = ?)").bind(fileId, uid),
    db.prepare("DELETE FROM files WHERE id = ? AND owner_uid = ?").bind(fileId, uid),
  ])
}
