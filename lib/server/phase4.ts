import { NextResponse } from "next/server"
import { getDb, type D1DatabaseLike } from "@/lib/server/cloudflare"
import { HttpError } from "@/lib/server/errors"
import { errorResponse, readJson } from "@/lib/server/http"
import { requireProcedureSlot } from "@/lib/server/plans"
import { notify } from "@/lib/server/notify"
import { requireUser, type PiUserInfo } from "@/lib/server/pi-api"
import { optDate, optStr, reqEnum, reqId, reqStr } from "@/lib/server/validate"

export type Row = Record<string, any>
export interface Ctx {
  db: D1DatabaseLike
  user: PiUserInfo
  body: Record<string, unknown>
  p: Record<string, string>
  q: URLSearchParams
}
export interface Route {
  method: string
  re: RegExp
  keys: string[]
  status: number
  h: (c: Ctx) => Promise<Record<string, unknown>>
}

export function route(method: string, pattern: string, status: number, h: Route["h"]): Route {
  const keys: string[] = []
  const re = new RegExp("^" + pattern.replace(/:(\w+)/g, (_m, k: string) => (keys.push(k), "([^/]+)")) + "$")
  return { method, re, keys, status, h }
}

export async function dispatch(request: Request, prefix: RegExp, routes: Route[]): Promise<Response> {
  try {
    const url = new URL(request.url)
    const path = url.pathname.replace(prefix, "").replace(/\/+$/, "") || "/"
    const method = request.method.toUpperCase()
    const found = routes.find((r) => r.method === method && r.re.test(path))
    if (!found) throw new HttpError(404, "Not found")
    const m = found.re.exec(path)!
    const p: Record<string, string> = {}
    found.keys.forEach((k, i) => (p[k] = decodeURIComponent(m[i + 1])))
    const user = await requireUser(request)
    const body = method === "POST" || method === "PATCH" ? await readJson(request) : {}
    const data = await found.h({ db: getDb(), user, body, p, q: url.searchParams })
    return NextResponse.json({ success: true, ...data }, { status: found.status, headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    return errorResponse(error)
  }
}

// ───────────────────────────── Support tickets ─────────────────────────────
export const TICKET_CATEGORIES = ["account", "payment", "syndic", "documents", "technical", "other"] as const
const MAX_OPEN_TICKETS = 5

export async function isAdmin(db: D1DatabaseLike, uid: string): Promise<boolean> {
  return !!(await db.prepare("SELECT 1 AS ok FROM admins WHERE uid = ?").bind(uid).first())
}
async function adminUids(db: D1DatabaseLike): Promise<string[]> {
  const r = await db.prepare("SELECT uid FROM admins").all<{ uid: string }>()
  return (r.results ?? []).map((x) => x.uid)
}
async function loadTicket(c: Ctx, id: string): Promise<{ t: Row; staff: boolean }> {
  const t = await c.db.prepare("SELECT * FROM tickets WHERE id = ?").bind(id).first<Row>()
  const staff = await isAdmin(c.db, c.user.uid)
  if (!t || (t.uid !== c.user.uid && !staff)) throw new HttpError(404, "Ticket not found")
  return { t, staff }
}

const supportRoutes: Route[] = [
  route("GET", "/me", 200, async (c) => ({ isAdmin: await isAdmin(c.db, c.user.uid) })),

  route("GET", "/tickets", 200, async (c) => {
    const all = c.q.get("all") === "1"
    if (all && !(await isAdmin(c.db, c.user.uid))) throw new HttpError(403, "Not allowed")
    const status = c.q.get("status")
    const where: string[] = []
    const args: unknown[] = []
    if (!all) (where.push("uid = ?"), args.push(c.user.uid))
    if (status && ["open", "answered", "closed"].includes(status)) (where.push("status = ?"), args.push(status))
    const sql = `SELECT id, uid, username, subject, category, status, created_at, updated_at FROM tickets ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY updated_at DESC LIMIT 100`
    const r = await c.db.prepare(sql).bind(...args).all<Row>()
    return { tickets: r.results ?? [] }
  }),

  route("POST", "/tickets", 201, async (c) => {
    const subject = reqStr(c.body.subject, "subject", 120)
    const category = reqEnum(c.body.category, "category", TICKET_CATEGORIES)
    const message = reqStr(c.body.message, "message", 2000)
    const open = await c.db.prepare("SELECT COUNT(*) AS n FROM tickets WHERE uid = ? AND status != 'closed'").bind(c.user.uid).first<{ n: number }>()
    if ((open?.n ?? 0) >= MAX_OPEN_TICKETS) throw new HttpError(429, `You already have ${MAX_OPEN_TICKETS} open tickets. Close one first.`)
    const id = crypto.randomUUID()
    await c.db.batch([
      c.db.prepare("INSERT INTO tickets (id, uid, username, subject, category) VALUES (?, ?, ?, ?, ?)").bind(id, c.user.uid, c.user.username, subject, category),
      c.db.prepare("INSERT INTO ticket_messages (id, ticket_id, author_uid, is_staff, body) VALUES (?, ?, ?, 0, ?)").bind(crypto.randomUUID(), id, c.user.uid, message),
    ])
    await notify(c.db, await adminUids(c.db), { kind: "support", title: "New support ticket", body: subject, link: "/services/support" })
    return { id }
  }),

  route("GET", "/tickets/:id", 200, async (c) => {
    const id = reqId(c.p.id, "id")
    const { t, staff } = await loadTicket(c, id)
    const m = await c.db.prepare("SELECT id, author_uid, is_staff, body, created_at FROM ticket_messages WHERE ticket_id = ? ORDER BY created_at, rowid").bind(id).all<Row>()
    return { ticket: t, messages: m.results ?? [], staff, mine: t.uid === c.user.uid }
  }),

  route("POST", "/tickets/:id/messages", 201, async (c) => {
    const id = reqId(c.p.id, "id")
    const body = reqStr(c.body.body, "body", 2000)
    const { t, staff } = await loadTicket(c, id)
    if (t.status === "closed") throw new HttpError(409, "This ticket is closed")
    const fromStaff = staff && t.uid !== c.user.uid
    await c.db.batch([
      c.db.prepare("INSERT INTO ticket_messages (id, ticket_id, author_uid, is_staff, body) VALUES (?, ?, ?, ?, ?)").bind(crypto.randomUUID(), id, c.user.uid, fromStaff ? 1 : 0, body),
      c.db.prepare("UPDATE tickets SET status = ?, updated_at = datetime('now') WHERE id = ?").bind(fromStaff ? "answered" : "open", id),
    ])
    if (fromStaff) await notify(c.db, [t.uid], { kind: "support", title: "Reply to your support ticket", body: t.subject, link: "/services/support" })
    else await notify(c.db, await adminUids(c.db), { kind: "support", title: "New reply on a ticket", body: t.subject, link: "/services/support" })
    return { ok: true }
  }),

  route("POST", "/tickets/:id/close", 200, async (c) => {
    const id = reqId(c.p.id, "id")
    const { t } = await loadTicket(c, id)
    await c.db.prepare("UPDATE tickets SET status = 'closed', updated_at = datetime('now') WHERE id = ?").bind(id).run()
    if (t.uid !== c.user.uid) await notify(c.db, [t.uid], { kind: "support", title: "Your support ticket was closed", body: t.subject, link: "/services/support" })
    return { ok: true }
  }),

  route("POST", "/tickets/:id/reopen", 200, async (c) => {
    const id = reqId(c.p.id, "id")
    const { t } = await loadTicket(c, id)
    if (t.uid !== c.user.uid) throw new HttpError(403, "Only the ticket owner can reopen it")
    const open = await c.db.prepare("SELECT COUNT(*) AS n FROM tickets WHERE uid = ? AND status != 'closed'").bind(c.user.uid).first<{ n: number }>()
    if ((open?.n ?? 0) >= MAX_OPEN_TICKETS) throw new HttpError(429, `You already have ${MAX_OPEN_TICKETS} open tickets. Close one first.`)
    await c.db.prepare("UPDATE tickets SET status = 'open', updated_at = datetime('now') WHERE id = ?").bind(id).run()
    return { ok: true }
  }),
]

export const handleSupport = (request: Request) => dispatch(request, /^\/api\/support/, supportRoutes)

// ───────────────────────────── Procedures (dossiers) ─────────────────────────────
export const PROCEDURE_KINDS = ["identity", "civil", "residence", "tax", "business", "property", "other"] as const
const MAX_PROCEDURES = 50
const MAX_ITEMS = 40

async function loadProc(c: Ctx, id: string): Promise<Row> {
  const p = await c.db.prepare("SELECT * FROM procedures WHERE id = ? AND uid = ?").bind(id, c.user.uid).first<Row>()
  if (!p) throw new HttpError(404, "File not found")
  return p
}
async function recompute(db: D1DatabaseLike, id: string) {
  const r = await db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(done), 0) AS d FROM procedure_items WHERE procedure_id = ?").bind(id).first<{ n: number; d: number }>()
  const n = r?.n ?? 0
  const d = r?.d ?? 0
  const status = n > 0 && d === n ? "done" : d > 0 ? "in_progress" : "todo"
  await db.prepare("UPDATE procedures SET status = ?, updated_at = datetime('now') WHERE id = ?").bind(status, id).run()
}

const procRoutes: Route[] = [
  route("GET", "/", 200, async (c) => {
    const r = await c.db
      .prepare(
        `SELECT p.id, p.kind, p.title, p.due_date, p.status, p.updated_at,
                (SELECT COUNT(*) FROM procedure_items i WHERE i.procedure_id = p.id) AS total,
                (SELECT COALESCE(SUM(done), 0) FROM procedure_items i WHERE i.procedure_id = p.id) AS done
         FROM procedures p WHERE p.uid = ? ORDER BY p.status = 'done', p.updated_at DESC LIMIT 100`,
      )
      .bind(c.user.uid)
      .all<Row>()
    return { procedures: r.results ?? [] }
  }),

  route("POST", "/", 201, async (c) => {
    const kind = reqEnum(c.body.kind, "kind", PROCEDURE_KINDS)
    const title = reqStr(c.body.title, "title", 120)
    const notes = optStr(c.body.notes, "notes", 1000)
    const due = optDate(c.body.due_date, "due_date")
    const raw = Array.isArray(c.body.items) ? c.body.items : []
    const items = raw.map((x) => (typeof x === "string" ? x.trim().slice(0, 120) : "")).filter(Boolean).slice(0, MAX_ITEMS)
    await requireProcedureSlot(c)
    const n = await c.db.prepare("SELECT COUNT(*) AS n FROM procedures WHERE uid = ?").bind(c.user.uid).first<{ n: number }>()
    if ((n?.n ?? 0) >= MAX_PROCEDURES) throw new HttpError(429, `Limit of ${MAX_PROCEDURES} files reached`)
    const id = crypto.randomUUID()
    await c.db.batch([
      c.db.prepare("INSERT INTO procedures (id, uid, kind, title, notes, due_date) VALUES (?, ?, ?, ?, ?, ?)").bind(id, c.user.uid, kind, title, notes, due),
      ...items.map((label, i) => c.db.prepare("INSERT INTO procedure_items (id, procedure_id, label, position) VALUES (?, ?, ?, ?)").bind(crypto.randomUUID(), id, label, i)),
    ])
    return { id }
  }),

  route("GET", "/:id", 200, async (c) => {
    const id = reqId(c.p.id, "id")
    const procedure = await loadProc(c, id)
    const items = await c.db.prepare("SELECT id, label, done, position FROM procedure_items WHERE procedure_id = ? ORDER BY position, rowid").bind(id).all<Row>()
    return { procedure, items: items.results ?? [] }
  }),

  route("PATCH", "/:id", 200, async (c) => {
    const id = reqId(c.p.id, "id")
    const cur = await loadProc(c, id)
    const title = c.body.title === undefined ? cur.title : reqStr(c.body.title, "title", 120)
    const notes = c.body.notes === undefined ? cur.notes : optStr(c.body.notes, "notes", 1000)
    const due = c.body.due_date === undefined ? cur.due_date : optDate(c.body.due_date, "due_date")
    await c.db.prepare("UPDATE procedures SET title = ?, notes = ?, due_date = ?, updated_at = datetime('now') WHERE id = ?").bind(title, notes, due, id).run()
    return { ok: true }
  }),

  route("DELETE", "/:id", 200, async (c) => {
    const id = reqId(c.p.id, "id")
    await loadProc(c, id)
    await c.db.batch([c.db.prepare("DELETE FROM procedure_items WHERE procedure_id = ?").bind(id), c.db.prepare("DELETE FROM procedures WHERE id = ?").bind(id)])
    return { ok: true }
  }),

  route("POST", "/:id/items", 201, async (c) => {
    const id = reqId(c.p.id, "id")
    await loadProc(c, id)
    const label = reqStr(c.body.label, "label", 120)
    const n = await c.db.prepare("SELECT COUNT(*) AS n, COALESCE(MAX(position), -1) AS mx FROM procedure_items WHERE procedure_id = ?").bind(id).first<{ n: number; mx: number }>()
    if ((n?.n ?? 0) >= MAX_ITEMS) throw new HttpError(429, `Limit of ${MAX_ITEMS} items reached`)
    const iid = crypto.randomUUID()
    await c.db.prepare("INSERT INTO procedure_items (id, procedure_id, label, position) VALUES (?, ?, ?, ?)").bind(iid, id, label, (n?.mx ?? -1) + 1).run()
    await recompute(c.db, id)
    return { id: iid }
  }),

  route("PATCH", "/:id/items/:iid", 200, async (c) => {
    const id = reqId(c.p.id, "id")
    const iid = reqId(c.p.iid, "item")
    await loadProc(c, id)
    const it = await c.db.prepare("SELECT * FROM procedure_items WHERE id = ? AND procedure_id = ?").bind(iid, id).first<Row>()
    if (!it) throw new HttpError(404, "Item not found")
    const label = c.body.label === undefined ? it.label : reqStr(c.body.label, "label", 120)
    const done = c.body.done === undefined ? it.done : c.body.done ? 1 : 0
    await c.db.prepare("UPDATE procedure_items SET label = ?, done = ? WHERE id = ?").bind(label, done, iid).run()
    await recompute(c.db, id)
    return { ok: true }
  }),

  route("DELETE", "/:id/items/:iid", 200, async (c) => {
    const id = reqId(c.p.id, "id")
    const iid = reqId(c.p.iid, "item")
    await loadProc(c, id)
    await c.db.prepare("DELETE FROM procedure_items WHERE id = ? AND procedure_id = ?").bind(iid, id).run()
    await recompute(c.db, id)
    return { ok: true }
  }),
]

export const handleProcedures = (request: Request) => dispatch(request, /^\/api\/procedures/, procRoutes)

// ───────────────────────────── Places that accept Pi (community directory) ─────────────────────────────
export const PLACE_CATEGORIES = ["food", "grocery", "shopping", "health", "transport", "services", "hospitality", "education", "other"] as const
const MAX_SUBMISSIONS_PER_DAY = 10
const R_EARTH_KM = 6371

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180
  const dLat = (lat2 - lat1) * rad
  const dLng = (lng2 - lng1) * rad
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2
  return 2 * R_EARTH_KM * Math.asin(Math.min(1, Math.sqrt(a)))
}
function coord(v: unknown, field: string, lim: number): number {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v
  if (typeof n !== "number" || !Number.isFinite(n) || Math.abs(n) > lim) throw new HttpError(400, `Invalid ${field}`)
  return n
}
function phoneOk(v: unknown): string | null {
  const s = optStr(v, "phone", 30)
  if (s && !/^[+0-9 ()./-]{5,30}$/.test(s)) throw new HttpError(400, "Invalid phone")
  return s
}

const PLACE_FIELDS = "id, name, category, address, city, lat, lng, phone, notes, status, created_at"

const placeRoutes: Route[] = [
  route("GET", "/nearby", 200, async (c) => {
    const lat = coord(c.q.get("lat"), "lat", 90)
    const lng = coord(c.q.get("lng"), "lng", 180)
    const radius = Math.min(100, Math.max(1, Number(c.q.get("radius") ?? 10) || 10))
    const cat = c.q.get("category")
    const dLat = radius / 111
    const dLng = radius / (111 * Math.max(0.05, Math.cos((lat * Math.PI) / 180)))
    const args: unknown[] = [lat - dLat, lat + dLat, lng - dLng, lng + dLng]
    let sql = `SELECT ${PLACE_FIELDS},
      (SELECT COUNT(*) FROM pi_place_votes v WHERE v.place_id = pi_places.id AND v.kind = 'confirm') AS confirms,
      (SELECT COUNT(*) FROM pi_place_votes v WHERE v.place_id = pi_places.id AND v.kind = 'report') AS reports,
      (SELECT kind FROM pi_place_votes v WHERE v.place_id = pi_places.id AND v.uid = ?) AS my_vote
      FROM pi_places WHERE status = 'approved' AND lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?`
    args.unshift(c.user.uid)
    if (cat && (PLACE_CATEGORIES as readonly string[]).includes(cat)) (sql += " AND category = ?", args.push(cat))
    sql += " LIMIT 300"
    const r = await c.db.prepare(sql).bind(...args).all<Row>()
    const places = (r.results ?? [])
      .map((p) => ({ ...p, distance_km: Math.round(haversineKm(lat, lng, p.lat, p.lng) * 10) / 10 }))
      .filter((p) => p.distance_km <= radius)
      .sort((a, b) => a.distance_km - b.distance_km)
      .slice(0, 50)
    return { places }
  }),

  route("GET", "/mine", 200, async (c) => {
    const r = await c.db.prepare(`SELECT ${PLACE_FIELDS} FROM pi_places WHERE owner_uid = ? ORDER BY created_at DESC LIMIT 50`).bind(c.user.uid).all<Row>()
    return { places: r.results ?? [] }
  }),

  route("GET", "/pending", 200, async (c) => {
    if (!(await isAdmin(c.db, c.user.uid))) throw new HttpError(403, "Not allowed")
    const r = await c.db
      .prepare(
        `SELECT ${PLACE_FIELDS}, owner_uid,
          (SELECT COUNT(*) FROM pi_place_votes v WHERE v.place_id = pi_places.id AND v.kind = 'report') AS reports
         FROM pi_places WHERE status = 'pending' ORDER BY created_at LIMIT 100`,
      )
      .all<Row>()
    return { places: r.results ?? [] }
  }),

  route("POST", "/", 201, async (c) => {
    const name = reqStr(c.body.name, "name", 100)
    const category = reqEnum(c.body.category, "category", PLACE_CATEGORIES)
    const lat = coord(c.body.lat, "lat", 90)
    const lng = coord(c.body.lng, "lng", 180)
    if (lat === 0 && lng === 0) throw new HttpError(400, "Invalid location")
    const address = optStr(c.body.address, "address", 200)
    const city = optStr(c.body.city, "city", 80)
    const phone = phoneOk(c.body.phone)
    const notes = optStr(c.body.notes, "notes", 300)
    const admin = await isAdmin(c.db, c.user.uid)
    if (!admin) {
      const n = await c.db.prepare("SELECT COUNT(*) AS n FROM pi_places WHERE owner_uid = ? AND created_at > datetime('now', '-1 day')").bind(c.user.uid).first<{ n: number }>()
      if ((n?.n ?? 0) >= MAX_SUBMISSIONS_PER_DAY) throw new HttpError(429, "Daily limit reached. Try again tomorrow.")
    }
    const dup = await c.db
      .prepare("SELECT 1 AS ok FROM pi_places WHERE lower(name) = lower(?) AND status != 'rejected' AND abs(lat - ?) < 0.0005 AND abs(lng - ?) < 0.0005")
      .bind(name, lat, lng)
      .first()
    if (dup) throw new HttpError(409, "This place is already listed")
    const id = crypto.randomUUID()
    const status = admin ? "approved" : "pending"
    await c.db.prepare("INSERT INTO pi_places (id, owner_uid, name, category, address, city, lat, lng, phone, notes, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(id, c.user.uid, name, category, address, city, lat, lng, phone, notes, status).run()
    if (!admin) await notify(c.db, await adminUids(c.db), { kind: "places", title: "New place to review", body: name, link: "/services/nearby" })
    return { id, status }
  }),

  route("POST", "/:id/approve", 200, async (c) => decide(c, "approved")),
  route("POST", "/:id/reject", 200, async (c) => decide(c, "rejected")),

  route("POST", "/:id/vote", 200, async (c) => {
    const id = reqId(c.p.id, "id")
    const kind = reqEnum(c.body.kind, "kind", ["confirm", "report"] as const)
    const p = await c.db.prepare("SELECT id, owner_uid, name, status FROM pi_places WHERE id = ?").bind(id).first<Row>()
    if (!p || p.status !== "approved") throw new HttpError(404, "Place not found")
    if (p.owner_uid === c.user.uid) throw new HttpError(403, "You cannot vote on your own place")
    await c.db.prepare("INSERT INTO pi_place_votes (place_id, uid, kind) VALUES (?, ?, ?) ON CONFLICT(place_id, uid) DO UPDATE SET kind = excluded.kind, created_at = datetime('now')").bind(id, c.user.uid, kind).run()
    const t = await c.db
      .prepare("SELECT COALESCE(SUM(kind = 'confirm'), 0) AS confirms, COALESCE(SUM(kind = 'report'), 0) AS reports FROM pi_place_votes WHERE place_id = ?")
      .bind(id)
      .first<{ confirms: number; reports: number }>()
    // 3+ reports that outweigh confirmations send the place back to review.
    if ((t?.reports ?? 0) >= 3 && (t?.reports ?? 0) > (t?.confirms ?? 0)) {
      await c.db.prepare("UPDATE pi_places SET status = 'pending', updated_at = datetime('now') WHERE id = ?").bind(id).run()
      await notify(c.db, await adminUids(c.db), { kind: "places", title: "Place reported by users", body: p.name, link: "/services/nearby" })
    }
    return { confirms: t?.confirms ?? 0, reports: t?.reports ?? 0 }
  }),

  route("DELETE", "/:id", 200, async (c) => {
    const id = reqId(c.p.id, "id")
    const p = await c.db.prepare("SELECT owner_uid FROM pi_places WHERE id = ?").bind(id).first<Row>()
    if (!p || (p.owner_uid !== c.user.uid && !(await isAdmin(c.db, c.user.uid)))) throw new HttpError(404, "Place not found")
    await c.db.batch([c.db.prepare("DELETE FROM pi_place_votes WHERE place_id = ?").bind(id), c.db.prepare("DELETE FROM pi_places WHERE id = ?").bind(id)])
    return { ok: true }
  }),
]

async function decide(c: Ctx, status: "approved" | "rejected") {
  if (!(await isAdmin(c.db, c.user.uid))) throw new HttpError(403, "Not allowed")
  const id = reqId(c.p.id, "id")
  const p = await c.db.prepare("SELECT owner_uid, name FROM pi_places WHERE id = ?").bind(id).first<Row>()
  if (!p) throw new HttpError(404, "Place not found")
  await c.db.batch([
    c.db.prepare("UPDATE pi_places SET status = ?, updated_at = datetime('now') WHERE id = ?").bind(status, id),
    c.db.prepare("DELETE FROM pi_place_votes WHERE place_id = ?").bind(id),
  ])
  await notify(c.db, [p.owner_uid], { kind: "places", title: status === "approved" ? "Your place was approved" : "Your place was not approved", body: p.name, link: "/services/nearby" })
  return { ok: true }
}

export const handlePlaces = (request: Request) => dispatch(request, /^\/api\/places/, placeRoutes)
