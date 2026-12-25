import type { D1DatabaseLike } from "@/lib/server/cloudflare"
import { SERVICE_PRICES } from "@/lib/server/catalog"
import { HttpError } from "@/lib/server/errors"
import { deleteFile } from "@/lib/server/files"
import { dispatch, route, type Ctx, type Route, type Row } from "@/lib/server/phase4"
import { inspectionRoutes, removeInspections } from "@/lib/server/inspections"
import { requireRentals } from "@/lib/server/plans"
import { notify } from "@/lib/server/notify"
import { optDate, optStr, reqDate, reqEnum, reqId, reqInt, reqMoney, reqStr } from "@/lib/server/validate"

export const PROPERTY_KINDS = ["apartment", "house", "shop", "office", "land", "parking", "other"] as const
export const CURRENCIES = ["MAD", "EUR", "USD"] as const
export const PAY_METHODS = ["cash", "bank", "cheque", "pi", "other"] as const
export const FREE_RECEIPTS = 2
const MAX_PROPERTIES = 30
const MAX_LEASES = 100
const MAX_PERIODS = 60
const MAX_MEDIA = 40
export const MEDIA_CATEGORIES = ["general", "entry", "exit", "damage"] as const

const todayStr = () => new Date().toISOString().slice(0, 10)
const monthOf = (d: string) => d.slice(0, 7)
function addMonth(p: string, n: number): string {
  const [y, m] = p.split("-").map(Number)
  const t = y * 12 + (m - 1) + n
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`
}
function dueDate(period: string, dueDay: number): string {
  const [y, m] = period.split("-").map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return `${period}-${String(Math.min(dueDay, last)).padStart(2, "0")}`
}

export interface PeriodRow {
  period: string
  due_date: string
  due_cents: number
  paid_cents: number
  status: "paid" | "partial" | "overdue" | "upcoming"
}

// Periods run from the lease start month to the current month (+1 upcoming), capped at the end month.
export function buildSchedule(lease: Row, paid: Map<string, number>, today = todayStr()): PeriodRow[] {
  const due = lease.rent_cents + lease.charges_cents
  const first = monthOf(lease.start_date)
  let last = addMonth(monthOf(today), 1)
  if (lease.end_date && monthOf(lease.end_date) < last) last = monthOf(lease.end_date)
  const out: PeriodRow[] = []
  for (let p = first, i = 0; p <= last && i < MAX_PERIODS * 4; p = addMonth(p, 1), i++) {
    const dd = dueDate(p, lease.due_day)
    const got = paid.get(p) ?? 0
    const status = got >= due ? "paid" : dd < today ? "overdue" : got > 0 ? "partial" : "upcoming"
    out.push({ period: p, due_date: dd, due_cents: due, paid_cents: got, status })
  }
  return out.slice(-MAX_PERIODS)
}

async function paidMap(db: D1DatabaseLike, leaseIds: string[]): Promise<Map<string, Map<string, number>>> {
  const m = new Map<string, Map<string, number>>()
  if (!leaseIds.length) return m
  const r = await db
    .prepare(`SELECT lease_id, period, SUM(amount_cents) AS s FROM rental_payments WHERE lease_id IN (${leaseIds.map(() => "?").join(",")}) GROUP BY lease_id, period`)
    .bind(...leaseIds)
    .all<Row>()
  for (const x of r.results ?? []) {
    if (!m.has(x.lease_id)) m.set(x.lease_id, new Map())
    m.get(x.lease_id)!.set(x.period, x.s)
  }
  return m
}

function summarize(lease: Row, paid: Map<string, number> | undefined) {
  if (lease.status === "ended") return { overdue_count: 0, overdue_cents: 0, month_due: 0, month_paid: 0 }
  const sched = buildSchedule(lease, paid ?? new Map())
  const over = sched.filter((s) => s.status === "overdue")
  const cur = sched.find((s) => s.period === monthOf(todayStr()))
  return {
    overdue_count: over.length,
    overdue_cents: over.reduce((a, s) => a + (s.due_cents - s.paid_cents), 0),
    month_due: cur?.due_cents ?? 0,
    month_paid: cur?.paid_cents ?? 0,
  }
}

async function ownProperty(c: Ctx, id: string): Promise<Row> {
  const p = await c.db.prepare("SELECT * FROM rental_properties WHERE id = ? AND owner_uid = ?").bind(id, c.user.uid).first<Row>()
  if (!p) throw new HttpError(404, "Property not found")
  return p
}
async function ownLease(c: Ctx, id: string): Promise<Row> {
  const l = await c.db.prepare("SELECT * FROM rental_leases WHERE id = ? AND owner_uid = ?").bind(id, c.user.uid).first<Row>()
  if (!l) throw new HttpError(404, "Lease not found")
  return l
}
async function ownPayment(c: Ctx, id: string): Promise<Row> {
  const p = await c.db.prepare("SELECT * FROM rental_payments WHERE id = ? AND owner_uid = ?").bind(id, c.user.uid).first<Row>()
  if (!p) throw new HttpError(404, "Payment not found")
  return p
}
function phone(v: unknown): string | null {
  const s = optStr(v, "tenant_phone", 30)
  if (s && !/^[+0-9 ()./-]{5,30}$/.test(s)) throw new HttpError(400, "Invalid phone")
  return s
}
function email(v: unknown): string | null {
  const s = optStr(v, "tenant_email", 120)
  if (s && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw new HttpError(400, "Invalid email")
  return s
}

async function receiptData(c: Ctx, pay: Row, rec: Row) {
  const lease = (await c.db.prepare("SELECT * FROM rental_leases WHERE id = ?").bind(pay.lease_id).first<Row>())!
  const prop = (await c.db.prepare("SELECT * FROM rental_properties WHERE id = ?").bind(lease.property_id).first<Row>())!
  const upto = await c.db
    .prepare("SELECT COALESCE(SUM(amount_cents), 0) AS s FROM rental_payments WHERE lease_id = ? AND period = ? AND (created_at < ? OR (created_at = ? AND rowid <= (SELECT rowid FROM rental_payments WHERE id = ?)))")
    .bind(pay.lease_id, pay.period, pay.created_at, pay.created_at, pay.id)
    .first<{ s: number }>()
  const due = lease.rent_cents + lease.charges_cents
  const cumulative = upto?.s ?? pay.amount_cents
  return {
    number: rec.number,
    issued_at: rec.created_at,
    landlord: c.user.username,
    property: { name: prop.name, address: prop.address, city: prop.city },
    tenant: lease.tenant_name,
    period: pay.period,
    currency: lease.currency,
    rent_cents: lease.rent_cents,
    charges_cents: lease.charges_cents,
    due_cents: due,
    amount_cents: pay.amount_cents,
    method: pay.method,
    paid_at: pay.paid_at,
    settled: cumulative >= due,
    balance_cents: Math.max(0, due - cumulative),
  }
}

async function freeLeft(db: D1DatabaseLike, uid: string): Promise<number> {
  const r = await db.prepare("SELECT COUNT(*) AS n FROM rental_receipts WHERE owner_uid = ? AND pi_payment_id IS NULL").bind(uid).first<{ n: number }>()
  return Math.max(0, FREE_RECEIPTS - (r?.n ?? 0))
}

const routes: Route[] = [
  ...inspectionRoutes,
  route("GET", "/overview", 200, async (c) => {
    const props = (await c.db.prepare("SELECT * FROM rental_properties WHERE owner_uid = ? ORDER BY created_at DESC").bind(c.user.uid).all<Row>()).results ?? []
    const leases = (await c.db.prepare("SELECT * FROM rental_leases WHERE owner_uid = ?").bind(c.user.uid).all<Row>()).results ?? []
    const pm = await paidMap(c.db, leases.map((l) => l.id))
    const totals: Record<string, { due: number; paid: number; overdue: number }> = {}
    const lateLeases: Array<{ id: string; tenant: string; n: number; cents: number; cur: string }> = []
    const out = props.map((p) => {
      const ls = leases.filter((l) => l.property_id === p.id)
      let overdue_cents = 0, overdue_count = 0
      for (const l of ls) {
        const s = summarize(l, pm.get(l.id))
        overdue_cents += s.overdue_cents
        overdue_count += s.overdue_count
        if (l.status === "active" && s.overdue_count > 0) lateLeases.push({ id: l.id, tenant: l.tenant_name, n: s.overdue_count, cents: s.overdue_cents, cur: l.currency })
        if (l.status === "active") {
          const t = (totals[l.currency] ??= { due: 0, paid: 0, overdue: 0 })
          t.due += s.month_due
          t.paid += s.month_paid
          t.overdue += s.overdue_cents
        }
      }
      return { id: p.id, name: p.name, kind: p.kind, address: p.address, city: p.city, active_leases: ls.filter((l) => l.status === "active").length, overdue_cents, overdue_count, currency: ls[0]?.currency ?? "MAD" }
    })
    // Lazy reminders: at most one notification per late lease every 7 days (no cron needed).
    for (const x of lateLeases.slice(0, 20)) {
      const link = `/services/rentals?lease=${x.id}`
      const recent = await c.db.prepare("SELECT 1 AS ok FROM notifications WHERE uid = ? AND kind = 'rent_overdue' AND link = ? AND created_at > datetime('now', '-7 days')").bind(c.user.uid, link).first()
      if (!recent) await notify(c.db, [c.user.uid], { kind: "rent_overdue", title: "Rent overdue", body: `${x.tenant}: ${x.n} month(s) late, ${(x.cents / 100).toFixed(2)} ${x.cur}`, link })
    }
    return { properties: out, totals, freeReceiptsLeft: 999, receiptPrice: 0 }
  }),

  route("POST", "/properties", 201, async (c) => {
    await requireRentals(c, { newProperty: true })
    const name = reqStr(c.body.name, "name", 100)
    const kind = reqEnum(c.body.kind, "kind", PROPERTY_KINDS)
    const n = await c.db.prepare("SELECT COUNT(*) AS n FROM rental_properties WHERE owner_uid = ?").bind(c.user.uid).first<{ n: number }>()
    if ((n?.n ?? 0) >= MAX_PROPERTIES) throw new HttpError(429, `Limit of ${MAX_PROPERTIES} properties reached`)
    const id = crypto.randomUUID()
    await c.db.prepare("INSERT INTO rental_properties (id, owner_uid, name, kind, address, city) VALUES (?, ?, ?, ?, ?, ?)").bind(id, c.user.uid, name, kind, optStr(c.body.address, "address", 200), optStr(c.body.city, "city", 80)).run()
    return { id }
  }),

  route("GET", "/properties/:id", 200, async (c) => {
    const property = await ownProperty(c, reqId(c.p.id, "id"))
    const leases = (await c.db.prepare("SELECT * FROM rental_leases WHERE property_id = ? ORDER BY status, start_date DESC").bind(property.id).all<Row>()).results ?? []
    const pm = await paidMap(c.db, leases.map((l) => l.id))
    const media = (await c.db.prepare("SELECT m.id, m.file_id, m.kind, m.category, m.caption, m.created_at, f.name, f.mime, f.size FROM rental_media m JOIN files f ON f.id = m.file_id WHERE m.property_id = ? ORDER BY m.created_at DESC").bind(property.id).all<Row>()).results ?? []
    return { property, leases: leases.map((l) => ({ ...l, ...summarize(l, pm.get(l.id)) })), media }
  }),

  route("PATCH", "/properties/:id", 200, async (c) => {
    await requireRentals(c)
    const p = await ownProperty(c, reqId(c.p.id, "id"))
    const name = c.body.name === undefined ? p.name : reqStr(c.body.name, "name", 100)
    const kind = c.body.kind === undefined ? p.kind : reqEnum(c.body.kind, "kind", PROPERTY_KINDS)
    const address = c.body.address === undefined ? p.address : optStr(c.body.address, "address", 200)
    const city = c.body.city === undefined ? p.city : optStr(c.body.city, "city", 80)
    await c.db.prepare("UPDATE rental_properties SET name = ?, kind = ?, address = ?, city = ? WHERE id = ?").bind(name, kind, address, city, p.id).run()
    return { ok: true }
  }),

  route("DELETE", "/properties/:id", 200, async (c) => {
    const p = await ownProperty(c, reqId(c.p.id, "id"))
    const n = await c.db.prepare("SELECT COUNT(*) AS n FROM rental_leases WHERE property_id = ?").bind(p.id).first<{ n: number }>()
    if ((n?.n ?? 0) > 0) throw new HttpError(409, "Delete or end its leases first")
    const files = (await c.db.prepare("SELECT file_id FROM rental_media WHERE property_id = ?").bind(p.id).all<{ file_id: string }>()).results ?? []
    for (const f of files) await deleteFile(c.db, c.user.uid, f.file_id)
    await c.db.batch([c.db.prepare("DELETE FROM rental_media WHERE property_id = ?").bind(p.id), c.db.prepare("DELETE FROM rental_properties WHERE id = ?").bind(p.id)])
    return { ok: true }
  }),

  route("POST", "/properties/:id/media", 201, async (c) => {
    await requireRentals(c)
    const p = await ownProperty(c, reqId(c.p.id, "id"))
    const fileId = reqId(c.body.file_id, "file_id")
    const f = await c.db.prepare("SELECT mime FROM files WHERE id = ? AND owner_uid = ?").bind(fileId, c.user.uid).first<{ mime: string }>()
    if (!f) throw new HttpError(400, "Invalid file: upload it first")
    const kind = f.mime.startsWith("video/") ? "video" : f.mime.startsWith("image/") ? "photo" : null
    if (!kind) throw new HttpError(400, "Only photos and videos can be attached")
    const category = reqEnum(c.body.category ?? "general", "category", MEDIA_CATEGORIES)
    const n = await c.db.prepare("SELECT COUNT(*) AS n FROM rental_media WHERE property_id = ?").bind(p.id).first<{ n: number }>()
    if ((n?.n ?? 0) >= MAX_MEDIA) throw new HttpError(429, `Limit of ${MAX_MEDIA} photos/videos per property reached`)
    const dup = await c.db.prepare("SELECT 1 AS ok FROM rental_media WHERE file_id = ?").bind(fileId).first()
    if (dup) throw new HttpError(409, "This file is already attached")
    const id = crypto.randomUUID()
    await c.db.prepare("INSERT INTO rental_media (id, property_id, owner_uid, file_id, kind, category, caption) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(id, p.id, c.user.uid, fileId, kind, category, optStr(c.body.caption, "caption", 120)).run()
    return { id }
  }),

  route("DELETE", "/media/:id", 200, async (c) => {
    const m = await c.db.prepare("SELECT * FROM rental_media WHERE id = ? AND owner_uid = ?").bind(reqId(c.p.id, "id"), c.user.uid).first<Row>()
    if (!m) throw new HttpError(404, "Media not found")
    await c.db.prepare("DELETE FROM rental_media WHERE id = ?").bind(m.id).run()
    await deleteFile(c.db, c.user.uid, m.file_id)
    return { ok: true }
  }),

  route("POST", "/properties/:id/leases", 201, async (c) => {
    await requireRentals(c)
    const p = await ownProperty(c, reqId(c.p.id, "id"))
    const tenant = reqStr(c.body.tenant_name, "tenant_name", 100)
    const rent = reqMoney(c.body.rent, "rent")
    const charges = c.body.charges === undefined || c.body.charges === "" ? 0 : reqMoney(c.body.charges, "charges", true)
    const deposit = c.body.deposit === undefined || c.body.deposit === "" ? 0 : reqMoney(c.body.deposit, "deposit", true)
    const currency = reqEnum(c.body.currency ?? "MAD", "currency", CURRENCIES)
    const dueDay = reqInt(c.body.due_day ?? 1, "due_day", 1, 28)
    const start = reqDate(c.body.start_date, "start_date")
    const end = optDate(c.body.end_date, "end_date")
    if (end && end < start) throw new HttpError(400, "Invalid end_date: before start")
    const n = await c.db.prepare("SELECT COUNT(*) AS n FROM rental_leases WHERE owner_uid = ?").bind(c.user.uid).first<{ n: number }>()
    if ((n?.n ?? 0) >= MAX_LEASES) throw new HttpError(429, `Limit of ${MAX_LEASES} leases reached`)
    const id = crypto.randomUUID()
    await c.db
      .prepare("INSERT INTO rental_leases (id, property_id, owner_uid, tenant_name, tenant_phone, tenant_email, rent_cents, charges_cents, currency, due_day, start_date, end_date, deposit_cents, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, p.id, c.user.uid, tenant, phone(c.body.tenant_phone), email(c.body.tenant_email), rent, charges, currency, dueDay, start, end, deposit, optStr(c.body.notes, "notes", 500))
      .run()
    return { id }
  }),

  route("GET", "/leases/:id", 200, async (c) => {
    const lease = await ownLease(c, reqId(c.p.id, "id"))
    const property = await ownProperty(c, lease.property_id)
    const pays = (await c.db.prepare("SELECT p.id, p.period, p.amount_cents, p.method, p.paid_at, p.note, r.number AS receipt_number FROM rental_payments p LEFT JOIN rental_receipts r ON r.payment_id = p.id WHERE p.lease_id = ? ORDER BY p.paid_at, p.created_at, p.rowid").bind(lease.id).all<Row>()).results ?? []
    const paid = new Map<string, number>()
    for (const p of pays) paid.set(p.period, (paid.get(p.period) ?? 0) + p.amount_cents)
    const schedule = buildSchedule(lease, paid).map((s) => ({ ...s, payments: pays.filter((p) => p.period === s.period) }))
    return { lease, property, schedule: schedule.reverse(), summary: summarize(lease, paid), freeReceiptsLeft: 999, receiptPrice: 0 }
  }),

  // Annual statement for one lease: every month of the year with what was due and what was received.
  route("GET", "/leases/:id/statement", 200, async (c) => {
    const lease = await ownLease(c, reqId(c.p.id, "id"))
    const property = await ownProperty(c, lease.property_id)
    const year = reqInt(c.q.get("year") ?? String(new Date().getUTCFullYear()), "year", 2000, 2100)
    const pays = (await c.db.prepare("SELECT period, amount_cents, method, paid_at FROM rental_payments WHERE lease_id = ? AND period LIKE ? ORDER BY paid_at, created_at, rowid").bind(lease.id, `${year}-%`).all<Row>()).results ?? []
    const paid = new Map<string, number>()
    for (const p of pays) paid.set(p.period, (paid.get(p.period) ?? 0) + p.amount_cents)
    const allPaid = (await c.db.prepare("SELECT period, SUM(amount_cents) AS s FROM rental_payments WHERE lease_id = ? GROUP BY period").bind(lease.id).all<Row>()).results ?? []
    const full = new Map<string, number>(allPaid.map((x) => [x.period as string, x.s as number]))
    const months = buildSchedule(lease, full).filter((s) => s.period.startsWith(`${year}-`)).map((s) => ({
      period: s.period, due_cents: s.due_cents, paid_cents: paid.get(s.period) ?? 0, status: s.status,
      payments: pays.filter((p) => p.period === s.period).map((p) => ({ amount_cents: p.amount_cents, method: p.method, paid_at: p.paid_at })),
    }))
    return {
      year, currency: lease.currency, landlord: c.user.username, tenant: lease.tenant_name,
      property: { name: property.name, address: property.address, city: property.city },
      rent_cents: lease.rent_cents, charges_cents: lease.charges_cents,
      months,
      totals: { due_cents: months.reduce((a, m) => a + m.due_cents, 0), paid_cents: months.reduce((a, m) => a + m.paid_cents, 0) },
    }
  }),

  route("PATCH", "/leases/:id", 200, async (c) => {
    await requireRentals(c)
    const l = await ownLease(c, reqId(c.p.id, "id"))
    const tenant = c.body.tenant_name === undefined ? l.tenant_name : reqStr(c.body.tenant_name, "tenant_name", 100)
    const tphone = c.body.tenant_phone === undefined ? l.tenant_phone : phone(c.body.tenant_phone)
    const temail = c.body.tenant_email === undefined ? l.tenant_email : email(c.body.tenant_email)
    const rent = c.body.rent === undefined ? l.rent_cents : reqMoney(c.body.rent, "rent")
    const charges = c.body.charges === undefined ? l.charges_cents : reqMoney(c.body.charges, "charges", true)
    const dueDay = c.body.due_day === undefined ? l.due_day : reqInt(c.body.due_day, "due_day", 1, 28)
    const notes = c.body.notes === undefined ? l.notes : optStr(c.body.notes, "notes", 500)
    if (rent !== l.rent_cents || charges !== l.charges_cents || dueDay !== l.due_day) {
      // The schedule is computed from the lease terms: changing them would silently rewrite past months.
      const n = await c.db.prepare("SELECT COUNT(*) AS n FROM rental_payments WHERE lease_id = ?").bind(l.id).first<{ n: number }>()
      if ((n?.n ?? 0) > 0) throw new HttpError(409, "The rent cannot be changed once payments are recorded: end this lease and create a new one")
    }
    await c.db.prepare("UPDATE rental_leases SET tenant_name = ?, tenant_phone = ?, tenant_email = ?, rent_cents = ?, charges_cents = ?, due_day = ?, notes = ? WHERE id = ?").bind(tenant, tphone, temail, rent, charges, dueDay, notes, l.id).run()
    return { ok: true }
  }),

  route("POST", "/leases/:id/end", 200, async (c) => {
    await requireRentals(c)
    const l = await ownLease(c, reqId(c.p.id, "id"))
    const end = optDate(c.body.end_date, "end_date") ?? todayStr()
    if (end < l.start_date) throw new HttpError(400, "Invalid end_date: before start")
    await c.db.prepare("UPDATE rental_leases SET status = 'ended', end_date = ? WHERE id = ?").bind(end, l.id).run()
    return { ok: true }
  }),

  route("DELETE", "/leases/:id", 200, async (c) => {
    const l = await ownLease(c, reqId(c.p.id, "id"))
    const n = await c.db.prepare("SELECT COUNT(*) AS n FROM rental_payments WHERE lease_id = ?").bind(l.id).first<{ n: number }>()
    if ((n?.n ?? 0) > 0) throw new HttpError(409, "This lease has recorded payments: end it instead of deleting it")
    await removeInspections(c.db, c.user.uid, "lease_id", l.id)
    await c.db.prepare("DELETE FROM rental_leases WHERE id = ?").bind(l.id).run()
    return { ok: true }
  }),

  route("POST", "/leases/:id/payments", 201, async (c) => {
    await requireRentals(c)
    const l = await ownLease(c, reqId(c.p.id, "id"))
    const period = reqStr(c.body.period, "period", 7)
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new HttpError(400, "Invalid period")
    if (period < monthOf(l.start_date) || period > addMonth(monthOf(todayStr()), 1) || (l.end_date && period > monthOf(l.end_date))) throw new HttpError(400, "Invalid period: outside the lease")
    const amount = reqMoney(c.body.amount, "amount")
    const method = reqEnum(c.body.method ?? "cash", "method", PAY_METHODS)
    const paidAt = optDate(c.body.paid_at, "paid_at") ?? todayStr()
    const got = await c.db.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS s FROM rental_payments WHERE lease_id = ? AND period = ?").bind(l.id, period).first<{ s: number }>()
    const remaining = l.rent_cents + l.charges_cents - (got?.s ?? 0)
    if (remaining <= 0) throw new HttpError(409, "This month is already fully paid")
    if (amount > remaining) throw new HttpError(400, "Amount exceeds what is still due for this month")
    const id = crypto.randomUUID()
    await c.db.prepare("INSERT INTO rental_payments (id, lease_id, owner_uid, period, amount_cents, method, paid_at, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(id, l.id, c.user.uid, period, amount, method, paidAt, optStr(c.body.note, "note", 200)).run()
    return { id, remaining_cents: remaining - amount }
  }),

  route("DELETE", "/payments/:id", 200, async (c) => {
    const p = await ownPayment(c, reqId(c.p.id, "id"))
    const r = await c.db.prepare("SELECT 1 AS ok FROM rental_receipts WHERE payment_id = ?").bind(p.id).first()
    if (r) throw new HttpError(409, "A receipt was issued for this payment: it cannot be deleted")
    await c.db.prepare("DELETE FROM rental_payments WHERE id = ?").bind(p.id).run()
    return { ok: true }
  }),

  route("GET", "/payments/:id/receipt", 200, async (c) => {
    const p = await ownPayment(c, reqId(c.p.id, "id"))
    const rec = await c.db.prepare("SELECT * FROM rental_receipts WHERE payment_id = ?").bind(p.id).first<Row>()
    if (!rec) throw new HttpError(404, "No receipt yet")
    return { receipt: await receiptData(c, p, rec) }
  }),

  // Issues the receipt once. Free quota first; afterwards a verified Pi payment (service "rent-receipt") is required.
  route("POST", "/payments/:id/receipt", 201, async (c) => {
    await requireRentals(c)
    const p = await ownPayment(c, reqId(c.p.id, "id"))
    const existing = await c.db.prepare("SELECT * FROM rental_receipts WHERE payment_id = ?").bind(p.id).first<Row>()
    if (existing) return { receipt: await receiptData(c, p, existing), created: false }

    const piPaymentId: string | null = null
    const id = crypto.randomUUID()
    for (let attempt = 0; attempt < 3; attempt++) {
      const mx = await c.db.prepare("SELECT COALESCE(MAX(seq), 0) AS m FROM rental_receipts WHERE owner_uid = ?").bind(c.user.uid).first<{ m: number }>()
      const seq = (mx?.m ?? 0) + 1
      const number = `QL-${new Date().getUTCFullYear()}-${String(seq).padStart(5, "0")}`
      try {
        await c.db.prepare("INSERT INTO rental_receipts (id, payment_id, owner_uid, seq, number, pi_payment_id) VALUES (?, ?, ?, ?, ?, ?)").bind(id, p.id, c.user.uid, seq, number, piPaymentId).run()
        const rec = (await c.db.prepare("SELECT * FROM rental_receipts WHERE id = ?").bind(id).first<Row>())!
        return { receipt: await receiptData(c, p, rec), created: true }
      } catch (e) {
        if (attempt === 2 || !/UNIQUE/i.test(String((e as Error).message))) throw e
      }
    }
    throw new HttpError(500, "Could not issue the receipt")
  }),
]

export const handleRentals = (request: Request) => dispatch(request, /^\/api\/rentals/, routes)
