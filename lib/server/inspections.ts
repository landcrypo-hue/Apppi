import type { D1DatabaseLike } from "@/lib/server/cloudflare"
import { HttpError } from "@/lib/server/errors"
import { deleteFile } from "@/lib/server/files"
import { requireRentals } from "@/lib/server/plans"
import { route, type Ctx, type Route, type Row } from "@/lib/server/phase4"
import { optStr, reqDate, reqEnum, reqId, reqStr } from "@/lib/server/validate"

const KINDS = ["entry", "exit"] as const
const CONDITIONS = ["good", "fair", "poor"] as const
const MAX_ITEMS = 60
const MAX_PHOTOS = 4
const MAX_PER_LEASE = 10

async function ownLease(c: Ctx, id: string): Promise<Row> {
  const l = await c.db.prepare("SELECT * FROM rental_leases WHERE id = ? AND owner_uid = ?").bind(id, c.user.uid).first<Row>()
  if (!l) throw new HttpError(404, "Lease not found")
  return l
}
async function ownInspection(c: Ctx, id: string): Promise<Row> {
  const i = await c.db.prepare("SELECT * FROM rental_inspections WHERE id = ? AND owner_uid = ?").bind(id, c.user.uid).first<Row>()
  if (!i) throw new HttpError(404, "Inspection not found")
  return i
}

interface Item { room: string; label: string; condition: string; comment: string | null; photos: string[] }

async function parseItems(c: Ctx): Promise<Item[]> {
  const raw = Array.isArray(c.body.items) ? c.body.items : []
  if (!raw.length) throw new HttpError(400, "Add at least one item")
  if (raw.length > MAX_ITEMS) throw new HttpError(400, `At most ${MAX_ITEMS} items`)
  const items: Item[] = []
  const seen = new Set<string>()
  for (const x of raw as Row[]) {
    const photos = Array.isArray(x.photos) ? x.photos.filter((p: unknown): p is string => typeof p === "string") : []
    if (photos.length > MAX_PHOTOS) throw new HttpError(400, `At most ${MAX_PHOTOS} photos per item`)
    for (const f of photos) {
      reqId(f, "photo")
      if (seen.has(f)) throw new HttpError(400, "This file is already attached")
      seen.add(f)
      const ok = await c.db.prepare("SELECT mime FROM files WHERE id = ? AND owner_uid = ?").bind(f, c.user.uid).first<{ mime: string }>()
      if (!ok || !ok.mime.startsWith("image/")) throw new HttpError(400, "Invalid file: upload it first")
    }
    items.push({
      room: reqStr(x.room, "room", 60),
      label: reqStr(x.label, "label", 80),
      condition: reqEnum(x.condition, "condition", CONDITIONS),
      comment: optStr(x.comment, "comment", 300),
      photos,
    })
  }
  return items
}

function itemInserts(db: D1DatabaseLike, uid: string, inspectionId: string, items: Item[]) {
  return items.map((it, i) =>
    db.prepare("INSERT INTO rental_inspection_items (id, inspection_id, owner_uid, position, room, label, condition, comment, photos) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(crypto.randomUUID(), inspectionId, uid, i, it.room, it.label, it.condition, it.comment, JSON.stringify(it.photos)),
  )
}

// Removes an inspection with its photo files. Used by DELETE and by lease deletion.
export async function removeInspections(db: D1DatabaseLike, uid: string, where: "id" | "lease_id", value: string): Promise<void> {
  const ids = ((await db.prepare(`SELECT id FROM rental_inspections WHERE ${where} = ? AND owner_uid = ?`).bind(value, uid).all<{ id: string }>()).results ?? []).map((x) => x.id)
  for (const id of ids) {
    const items = (await db.prepare("SELECT photos FROM rental_inspection_items WHERE inspection_id = ?").bind(id).all<{ photos: string }>()).results ?? []
    for (const it of items) for (const f of JSON.parse(it.photos) as string[]) await deleteFile(db, uid, f)
    await db.batch([db.prepare("DELETE FROM rental_inspection_items WHERE inspection_id = ?").bind(id), db.prepare("DELETE FROM rental_inspections WHERE id = ?").bind(id)])
  }
}

export const inspectionRoutes: Route[] = [
  route("GET", "/leases/:id/inspections", 200, async (c) => {
    const l = await ownLease(c, reqId(c.p.id, "id"))
    const r = await c.db
      .prepare("SELECT i.id, i.kind, i.inspected_on, i.created_at, (SELECT COUNT(*) FROM rental_inspection_items x WHERE x.inspection_id = i.id) AS item_count FROM rental_inspections i WHERE i.lease_id = ? AND i.owner_uid = ? ORDER BY i.inspected_on DESC, i.created_at DESC")
      .bind(l.id, c.user.uid)
      .all<Row>()
    return { inspections: r.results ?? [] }
  }),

  route("POST", "/leases/:id/inspections", 201, async (c) => {
    await requireRentals(c)
    const l = await ownLease(c, reqId(c.p.id, "id"))
    const n = await c.db.prepare("SELECT COUNT(*) AS n FROM rental_inspections WHERE lease_id = ?").bind(l.id).first<{ n: number }>()
    if ((n?.n ?? 0) >= MAX_PER_LEASE) throw new HttpError(429, `Limit of ${MAX_PER_LEASE} inspections reached`)
    const kind = reqEnum(c.body.kind, "kind", KINDS)
    const date = reqDate(c.body.inspected_on, "inspected_on")
    const items = await parseItems(c)
    const id = crypto.randomUUID()
    await c.db.batch([
      c.db.prepare("INSERT INTO rental_inspections (id, owner_uid, lease_id, kind, inspected_on, notes) VALUES (?, ?, ?, ?, ?, ?)").bind(id, c.user.uid, l.id, kind, date, optStr(c.body.notes, "notes", 500)),
      ...itemInserts(c.db, c.user.uid, id, items),
    ])
    return { id }
  }),

  route("GET", "/inspections/:id", 200, async (c) => {
    const i = await ownInspection(c, reqId(c.p.id, "id"))
    const lease = (await c.db.prepare("SELECT * FROM rental_leases WHERE id = ?").bind(i.lease_id).first<Row>())!
    const property = (await c.db.prepare("SELECT * FROM rental_properties WHERE id = ?").bind(lease.property_id).first<Row>())!
    const items = ((await c.db.prepare("SELECT id, position, room, label, condition, comment, photos FROM rental_inspection_items WHERE inspection_id = ? ORDER BY position").bind(i.id).all<Row>()).results ?? []).map((x) => ({ ...x, photos: JSON.parse(x.photos) as string[] }))
    return { inspection: i, items, lease: { id: lease.id, tenant_name: lease.tenant_name, start_date: lease.start_date }, property: { name: property.name, address: property.address, city: property.city }, landlord: c.user.username }
  }),

  // Replaces the whole inspection (date, notes, items). Photos dropped from the list are deleted.
  route("PATCH", "/inspections/:id", 200, async (c) => {
    await requireRentals(c)
    const i = await ownInspection(c, reqId(c.p.id, "id"))
    const date = c.body.inspected_on === undefined ? i.inspected_on : reqDate(c.body.inspected_on, "inspected_on")
    const items = await parseItems(c)
    const old = ((await c.db.prepare("SELECT photos FROM rental_inspection_items WHERE inspection_id = ?").bind(i.id).all<{ photos: string }>()).results ?? []).flatMap((x) => JSON.parse(x.photos) as string[])
    const keep = new Set(items.flatMap((x) => x.photos))
    await c.db.batch([
      c.db.prepare("UPDATE rental_inspections SET inspected_on = ?, notes = ? WHERE id = ?").bind(date, c.body.notes === undefined ? i.notes : optStr(c.body.notes, "notes", 500), i.id),
      c.db.prepare("DELETE FROM rental_inspection_items WHERE inspection_id = ?").bind(i.id),
      ...itemInserts(c.db, c.user.uid, i.id, items),
    ])
    for (const f of old) if (!keep.has(f)) await deleteFile(c.db, c.user.uid, f)
    return { ok: true }
  }),

  // Discards a photo uploaded in a form that was never saved (only if no inspection or rental media uses it).
  route("DELETE", "/inspection-photo/:id", 200, async (c) => {
    const f = reqId(c.p.id, "photo")
    const used = await c.db.prepare("SELECT 1 AS ok FROM rental_inspection_items WHERE owner_uid = ? AND photos LIKE ?").bind(c.user.uid, `%${f}%`).first()
    const media = await c.db.prepare("SELECT 1 AS ok FROM rental_media WHERE owner_uid = ? AND file_id = ?").bind(c.user.uid, f).first()
    if (!used && !media) await deleteFile(c.db, c.user.uid, f)
    return { ok: true }
  }),

  route("DELETE", "/inspections/:id", 200, async (c) => {
    const i = await ownInspection(c, reqId(c.p.id, "id"))
    await removeInspections(c.db, c.user.uid, "id", i.id)
    return { ok: true }
  }),
]
