import { NextResponse } from "next/server"
import { getDb, type D1DatabaseLike } from "@/lib/server/cloudflare"
import { HttpError } from "@/lib/server/errors"
import { errorResponse, readJson } from "@/lib/server/http"
import { notify } from "@/lib/server/notify"
import { requireUser, type PiUserInfo } from "@/lib/server/pi-api"
import { optDate, optStr, reqEnum, reqId, reqStr } from "@/lib/server/validate"

type Row = Record<string, any>
interface Ctx {
  db: D1DatabaseLike
  user: PiUserInfo
  body: Record<string, unknown>
  p: Record<string, string>
  q: URLSearchParams
}
interface Route {
  method: string
  re: RegExp
  keys: string[]
  status: number
  h: (c: Ctx) => Promise<Record<string, unknown>>
}

function route(method: string, pattern: string, status: number, h: Route["h"]): Route {
  const keys: string[] = []
  const re = new RegExp("^" + pattern.replace(/:(\w+)/g, (_m, k: string) => (keys.push(k), "([^/]+)")) + "$")
  return { method, re, keys, status, h }
}

async function dispatch(request: Request, prefix: RegExp, routes: Route[]): Promise<Response> {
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

async function isAdmin(db: D1DatabaseLike, uid: string): Promise<boolean> {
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
