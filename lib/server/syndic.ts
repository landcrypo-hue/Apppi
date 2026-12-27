import { NextResponse } from "next/server"
import { getDb, type D1DatabaseLike, type D1StatementLike } from "@/lib/server/cloudflare"
import { HttpError } from "@/lib/server/errors"
import { errorResponse, readJson } from "@/lib/server/http"
import { SERVICE_PRICES } from "@/lib/server/catalog"
import { SYNDIC_TIERS, syndicServiceId, syndicTierFor } from "@/lib/server/plans-config"
import { allocate } from "@/lib/server/money"
import { FLOOR_MAX, FLOOR_MIN, LOT_KINDS, MAX_BUILDINGS_PER_REQUEST, MAX_LOTS_PER_REQUEST, planLots, spread, type BuildingSpec, type LotRowSpec } from "@/lib/syndic-lots-core"
import { peekCredits, rewardReferrer, useCreditsStatement } from "@/lib/server/referrals-core"
import { getPortalToken, revokePortalLink, setPortalLink } from "@/lib/server/portal-owner"
import { notify, notifyStatements } from "@/lib/server/notify"
import { requireUser, type PiUserInfo } from "@/lib/server/pi-api"
import {
  optDate, optEnum, optId, optInt, optNum, optStr, reqDate, reqDateTime, reqEnum, reqId, reqInt, reqMoney, reqStr, today,
} from "@/lib/server/validate"

type Row = Record<string, unknown>
interface Ctx {
  /** Bureau title of the signed-in manager (null for owners and tenants). */
  title?: Title | null
  /** Display name of the signed-in member in this residence (for the audit journal). */
  actor?: string
  db: D1DatabaseLike
  user: PiUserInfo
  body: Record<string, unknown>
  p: Record<string, string>
  q: URLSearchParams
}
type Handler = (c: Ctx) => Promise<Record<string, unknown>>

const ROLES = ["manager", "owner", "tenant"] as const
// Bureau titles. All of them have role "manager"; the title decides what they may change.
export const TITLES = ["president", "treasurer", "secretary", "board"] as const
export type Title = (typeof TITLES)[number]
const UNIT_KINDS = ["apartment", "shop", "parking", "cellar", "other"] as const
const BASES = ["tantiemes", "equal", "surface"] as const
const METHODS = ["cash", "bank", "pi", "other"] as const
const PRIORITIES = ["low", "normal", "urgent"] as const
const INCIDENT_STATUS = ["open", "in_progress", "resolved"] as const
const EXPENSE_CATS = ["water", "electricity", "elevator", "cleaning", "guard", "insurance", "repairs", "garden", "admin", "reserve", "other"] as const
const DOC_KINDS = ["regulation", "minutes", "insurance", "contract", "invoice", "plan", "notice", "other"] as const

export const TRIAL_DAYS = 30
export const SYNDIC_PLANS = { "syndic-1m": 1, "syndic-12m": 12 } as const
const CURRENCIES = ["MAD", "EUR", "USD"] as const

const LIMITS = { residencesPerUser: 10, units: 1000, members: 1000, lines: 12, expenses: 20000, documents: 1000, incidents: 5000, announcements: 1000, meetings: 500, suppliers: 200 }

// Per-residence cap so one account cannot fill the database (limits are generous for real use).
async function capCount(c: Ctx, table: string, rid: string, max: number) {
  const n = await c.db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE residence_id = ?`).bind(rid).first<{ n: number }>()
  if ((n?.n ?? 0) >= max) throw new HttpError(429, "Limit reached for this residence")
}

// ── helpers ────────────────────────────────────────────────────────────────

const ME = (a: number, b: number) => `(m.uid = ?${a} OR (m.uid IS NULL AND m.pi_username IS NOT NULL AND lower(m.pi_username) = lower(?${b})))`

async function membership(c: Ctx, rid: string): Promise<{ id: string; role: (typeof ROLES)[number]; title: Title | null; name: string } | null> {
  const row = await c.db
    .prepare(`SELECT m.id, m.role, m.uid, m.title, m.full_name FROM syndic_members m WHERE m.residence_id = ?1 AND ${ME(2, 3)} LIMIT 1`)
    .bind(rid, c.user.uid, c.user.username)
    .first<{ id: string; role: (typeof ROLES)[number]; uid: string | null; title: string | null; full_name: string }>()
  if (!row) return null
  if (!row.uid) await c.db.prepare("UPDATE syndic_members SET uid = ? WHERE id = ? AND uid IS NULL").bind(c.user.uid, row.id).run()
  // A manager without a title (legacy row) keeps the day-to-day powers of a treasurer.
  const title = row.role === "manager" ? ((TITLES as readonly string[]).includes(row.title ?? "") ? (row.title as Title) : "treasurer") : null
  return { id: row.id, role: row.role, title, name: row.full_name }
}

async function need(c: Ctx, managerOnly = false) {
  const rid = reqId(c.p.rid, "residence")
  const m = await membership(c, rid)
  if (!m) throw new HttpError(404, "Residence not found")
  if (managerOnly && m.role !== "manager") throw new HttpError(403, "Manager access required")
  c.title = m.title
  c.actor = m.name
  return { rid, m }
}

async function assertOwnFile(c: Ctx, fileId: string): Promise<void> {
  const row = await c.db.prepare("SELECT 1 AS ok FROM files WHERE id = ? AND owner_uid = ?").bind(fileId, c.user.uid).first()
  if (!row) throw new HttpError(400, "Invalid file: upload it first")
}

function multiInsert(db: D1DatabaseLike, table: string, cols: string[], rows: unknown[][], maxParams = 90): D1StatementLike[] {
  const per = Math.max(1, Math.floor(maxParams / cols.length))
  const out: D1StatementLike[] = []
  for (let i = 0; i < rows.length; i += per) {
    const chunk = rows.slice(i, i + per)
    const ph = chunk.map(() => `(${cols.map(() => "?").join(",")})`).join(",")
    out.push(db.prepare(`INSERT INTO ${table} (${cols.join(",")}) VALUES ${ph}`).bind(...chunk.flat()))
  }
  return out
}

function piUsername(v: unknown): string | null {
  const s = optStr(v, "pi_username", 60)
  if (!s) return null
  const u = s.replace(/^@/, "")
  if (!/^[A-Za-z0-9_.-]{2,40}$/.test(u)) throw new HttpError(400, "Invalid pi_username")
  return u
}

const link = (rid: string, tab?: string) => `/services/syndic/${rid}${tab ? `?tab=${tab}` : ""}`

async function residenceName(db: D1DatabaseLike, rid: string): Promise<string> {
  const r = await db.prepare("SELECT name FROM residences WHERE id = ?").bind(rid).first<{ name: string }>()
  return r?.name ?? ""
}

async function memberUids(db: D1DatabaseLike, rid: string, exceptUid?: string): Promise<string[]> {
  const rows = await db.prepare("SELECT uid FROM syndic_members WHERE residence_id = ? AND uid IS NOT NULL").bind(rid).all<{ uid: string }>()
  return (rows.results ?? []).map((r) => r.uid).filter((u) => u !== exceptUid)
}

// ── subscription ───────────────────────────────────────────────────────────
// Free trial of TRIAL_DAYS from creation, then one paid period per residence. Reads always work; writes need an active period.

export interface SubStatus { active: boolean; until: string; trial: boolean; maxUnits: number | null }
export async function subStatus(db: D1DatabaseLike, rid: string): Promise<SubStatus> {
  const r = await db
    .prepare(
      `SELECT datetime(r.created_at, '+${TRIAL_DAYS} days') AS trial_until, s.active_until AS paid_until, s.max_units AS max_units, datetime('now') AS now
       FROM residences r LEFT JOIN syndic_subscriptions s ON s.residence_id = r.id WHERE r.id = ?`,
    )
    .bind(rid)
    .first<{ trial_until: string; paid_until: string | null; max_units: number | null; now: string }>()
  if (!r) throw new HttpError(404, "Residence not found")
  const paid = r.paid_until && r.paid_until > r.trial_until ? r.paid_until : null
  const until = paid ?? r.trial_until
  return { active: until > r.now, until, trial: !paid, maxUnits: paid ? r.max_units ?? SYNDIC_TIERS[0].max : null }
}

async function requireActive(c: Ctx, rid: string) {
  if (!(await subStatus(c.db, rid)).active) throw new HttpError(402, "Subscription required: renew this residence to make changes")
}

// ── bureau permissions & audit journal ─────────────────────────────────────
// president: everything. treasurer: money + day-to-day. secretary: day-to-day, no money. board: read only.
const MONEY_ROUTES: Array<[string, RegExp]> = [
  ["POST", /^\/residences\/[^/]+\/calls$/], ["POST", /^\/residences\/[^/]+\/calls\/[^/]+\/cancel$/],
  ["POST", /^\/residences\/[^/]+\/invoices\/[^/]+\/payments$/], ["DELETE", /^\/residences\/[^/]+\/payments\/[^/]+$/],
  ["POST", /^\/residences\/[^/]+\/expenses$/], ["DELETE", /^\/residences\/[^/]+\/expenses\/[^/]+$/],
  ["POST", /^\/residences\/[^/]+\/incomes$/], ["DELETE", /^\/residences\/[^/]+\/incomes\/[^/]+$/],
  ["POST", /^\/residences\/[^/]+\/rents\/collect$/], ["POST", /^\/residences\/[^/]+\/subscription$/],
]

function requireTitle(c: Ctx, allowed: readonly Title[]) {
  if (!c.title || !allowed.includes(c.title)) throw new HttpError(403, allowed.length === 1 ? "Reserved for the president" : "Reserved for the president and the treasurer")
}

export function checkBureauWrite(role: string, title: Title | null, method: string, path: string) {
  if (role !== "manager" || method === "GET") return
  if (title === "board") throw new HttpError(403, "Read-only access: board members can only consult")
  if (title === "secretary" && MONEY_ROUTES.some(([m, re]) => m === method && re.test(path))) throw new HttpError(403, "Reserved for the president and the treasurer")
  if (method === "DELETE" && /^\/residences\/[^/]+$/.test(path) && title !== "president") throw new HttpError(403, "Reserved for the president")
}

interface AuditRule { m: string; re: RegExp; action: string; pre?: (c: Ctx) => Promise<string>; detail?: (c: Ctx, r: Record<string, unknown>) => string | null }
const one = async (c: Ctx, sql: string, ...v: unknown[]) => String(((await c.db.prepare(sql).bind(...v).first<{ v: string | null }>())?.v ?? "") || "")
const AUDIT_RULES: AuditRule[] = [
  { m: "POST", re: /^\/residences\/[^/]+\/calls$/, action: "call.issue", detail: (c) => String(c.body.title ?? "") },
  { m: "POST", re: /^\/residences\/[^/]+\/calls\/[^/]+\/cancel$/, action: "call.cancel", pre: (c) => one(c, "SELECT title AS v FROM charge_calls WHERE id = ?", c.p.cid) },
  { m: "POST", re: /^\/residences\/[^/]+\/invoices\/[^/]+\/payments$/, action: "payment.add", pre: (c) => one(c, "SELECT number AS v FROM invoices WHERE id = ?", c.p.iid), detail: (c) => String(c.body.amount ?? "") },
  { m: "DELETE", re: /^\/residences\/[^/]+\/payments\/[^/]+$/, action: "payment.void", pre: (c) => one(c, "SELECT i.number || ' · ' || printf('%.2f', p.amount / 100.0) AS v FROM syndic_payments p JOIN invoices i ON i.id = p.invoice_id WHERE p.id = ?", c.p.pid) },
  { m: "POST", re: /^\/residences\/[^/]+\/expenses$/, action: "expense.add", detail: (c) => `${c.body.label ?? ""} · ${c.body.amount ?? ""}` },
  { m: "DELETE", re: /^\/residences\/[^/]+\/expenses\/[^/]+$/, action: "expense.del", pre: (c) => one(c, "SELECT label AS v FROM expenses WHERE id = ?", c.p.eid) },
  { m: "POST", re: /^\/residences\/[^/]+\/incomes$/, action: "income.add", detail: (c) => `${c.body.label ?? ""} · ${c.body.amount ?? ""}` },
  { m: "DELETE", re: /^\/residences\/[^/]+\/incomes\/[^/]+$/, action: "income.del", pre: (c) => one(c, "SELECT label AS v FROM syndic_incomes WHERE id = ?", c.p.iid) },
  { m: "POST", re: /^\/residences\/[^/]+\/rents\/collect$/, action: "rent.collect", detail: (c, r) => `${r.recorded ?? ""} · ${c.body.period ?? ""}` },
  { m: "POST", re: /^\/residences\/[^/]+\/members$/, action: "member.add", detail: (c) => `${c.body.full_name ?? ""}${c.body.role === "manager" ? " · " + (c.body.title ?? "board") : ""}` },
  { m: "PATCH", re: /^\/residences\/[^/]+\/members\/[^/]+$/, action: "member.edit", pre: (c) => one(c, "SELECT full_name AS v FROM syndic_members WHERE id = ?", c.p.mid) },
  { m: "DELETE", re: /^\/residences\/[^/]+\/members\/[^/]+$/, action: "member.del", pre: (c) => one(c, "SELECT full_name AS v FROM syndic_members WHERE id = ?", c.p.mid) },
  { m: "POST", re: /^\/residences\/[^/]+\/units\/generate$/, action: "lots.generate", detail: (c, r) => (c.body.dry_run ? null : String(r.count ?? "")) },
  { m: "POST", re: /^\/residences\/[^/]+\/units\/bulk$/, action: "lots.bulk", detail: (_c, r) => String(r.updated ?? "") },
  { m: "POST", re: /^\/residences\/[^/]+\/units$/, action: "lot.add", detail: (c) => String(c.body.number ?? "") },
  { m: "DELETE", re: /^\/residences\/[^/]+\/units\/[^/]+$/, action: "lot.del", pre: (c) => one(c, "SELECT number AS v FROM units WHERE id = ?", c.p.uid) },
  { m: "POST", re: /^\/residences\/[^/]+\/arrears\/remind$/, action: "reminder.send", detail: (_c, r) => String(r.sent ?? "") },
  { m: "POST", re: /^\/residences\/[^/]+\/subscription$/, action: "sub.renew" },
  { m: "POST", re: /^\/residences\/[^/]+\/suppliers$/, action: "supplier.add", detail: (c) => String(c.body.name ?? "") },
  { m: "DELETE", re: /^\/residences\/[^/]+\/suppliers\/[^/]+$/, action: "supplier.del", pre: (c) => one(c, "SELECT name AS v FROM syndic_suppliers WHERE id = ?", c.p.sid) },
  { m: "POST", re: /^\/residences\/[^/]+\/meetings$/, action: "meeting.add", detail: (c) => String(c.body.title ?? "") },
  { m: "POST", re: /^\/residences\/[^/]+\/meetings\/[^/]+\/convoke$/, action: "meeting.convoke", pre: (c) => one(c, "SELECT title AS v FROM meetings WHERE id = ?", c.p.mid) },
  { m: "POST", re: /^\/residences\/[^/]+\/meetings\/[^/]+\/minutes$/, action: "meeting.minutes", pre: (c) => one(c, "SELECT title AS v FROM meetings WHERE id = ?", c.p.mid) },
  { m: "PATCH", re: /^\/residences\/[^/]+$/, action: "residence.edit" },
]

async function writeAudit(c: Ctx, rid: string, action: string, detail: string) {
  try {
    await c.db
      .prepare("INSERT INTO syndic_audit (id, residence_id, actor_uid, actor_name, action, detail) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(crypto.randomUUID(), rid, c.user.uid, (c.actor ?? "").slice(0, 120), action, detail.slice(0, 200))
      .run()
  } catch (e) {
    console.error("[audit]", e) // the journal must never block the action itself
  }
}

// ── route table ────────────────────────────────────────────────────────────

interface RouteDef { method: string; re: RegExp; keys: string[]; h: Handler; status: number }
const routes: RouteDef[] = []
function add(method: string, path: string, h: Handler, status = 200) {
  const keys: string[] = []
  const re = new RegExp("^" + path.replace(/:([a-z]+)/g, (_m, k: string) => (keys.push(k), "([^/]+)")) + "$")
  routes.push({ method, re, keys, h, status })
}

// ── residences ─────────────────────────────────────────────────────────────

add("GET", "/residences", async (c) => {
  if (c.user.username) {
    await c.db
      .prepare("UPDATE syndic_members SET uid = ? WHERE uid IS NULL AND pi_username IS NOT NULL AND lower(pi_username) = lower(?)")
      .bind(c.user.uid, c.user.username)
      .run()
  }
  const rows = await c.db
    .prepare(
      `SELECT r.id, r.name, r.address, r.city, r.floors, r.currency, r.created_at, m.role, m.title, m.id AS member_id,
              (SELECT COUNT(*) FROM units u WHERE u.residence_id = r.id) AS unit_count
       FROM residences r JOIN syndic_members m ON m.residence_id = r.id
       WHERE ${ME(1, 2)} ORDER BY r.created_at DESC`,
    )
    .bind(c.user.uid, c.user.username)
    .all<Row>()
  return { residences: rows.results ?? [] }
})

add("POST", "/residences", async (c) => {
  const name = reqStr(c.body.name, "name", 120)
  const address = optStr(c.body.address, "address", 200)
  const city = optStr(c.body.city, "city", 80)
  const floors = optInt(c.body.floors, "floors", 0, 100, 0)
  const cur = optStr(c.body.currency, "currency", 3) ?? "MAD"
  if (!(CURRENCIES as readonly string[]).includes(cur)) throw new HttpError(400, "Invalid currency (MAD, EUR or USD)")
  const mine = await c.db.prepare("SELECT COUNT(*) AS n FROM residences WHERE created_by = ?").bind(c.user.uid).first<{ n: number }>()
  if ((mine?.n ?? 0) >= LIMITS.residencesPerUser) throw new HttpError(409, "Residence limit reached")
  const id = crypto.randomUUID()
  const managerName = optStr(c.body.manager_name, "manager_name", 120) ?? c.user.username ?? "Manager"
  await c.db.batch([
    c.db.prepare("INSERT INTO residences (id, name, address, city, floors, currency, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(id, name, address, city, floors, cur, c.user.uid),
    c.db.prepare("INSERT INTO syndic_members (id, residence_id, uid, pi_username, full_name, role, title) VALUES (?, ?, ?, ?, ?, 'manager', 'president')").bind(crypto.randomUUID(), id, c.user.uid, c.user.username || null, managerName),
  ])
  return { residence: { id, name } }
}, 201)

add("GET", "/residences/:rid", async (c) => {
  const { rid, m } = await need(c)
  const r = await c.db.prepare("SELECT id, name, address, city, floors, currency, notes, created_at FROM residences WHERE id = ?").bind(rid).first<Row>()
  const counts = await c.db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM units WHERE residence_id = ?1) AS units,
              (SELECT COUNT(*) FROM syndic_members WHERE residence_id = ?1) AS members,
              (SELECT COUNT(*) FROM incidents WHERE residence_id = ?1 AND status <> 'resolved') AS open_incidents`,
    )
    .bind(rid)
    .first<Row>()
  return { residence: r, role: m.role, title: m.title, member_id: m.id, counts, subscription: await subStatus(c.db, rid) }
})

add("PATCH", "/residences/:rid", async (c) => {
  const { rid } = await need(c, true)
  const sets: string[] = []
  const vals: unknown[] = []
  if (c.body.name !== undefined) { sets.push("name = ?"); vals.push(reqStr(c.body.name, "name", 120)) }
  if (c.body.address !== undefined) { sets.push("address = ?"); vals.push(optStr(c.body.address, "address", 200)) }
  if (c.body.city !== undefined) { sets.push("city = ?"); vals.push(optStr(c.body.city, "city", 80)) }
  if (c.body.floors !== undefined) { sets.push("floors = ?"); vals.push(reqInt(c.body.floors, "floors", 0, 100)) }
  if (c.body.notes !== undefined) { sets.push("notes = ?"); vals.push(optStr(c.body.notes, "notes", 1000)) }
  if (c.body.currency !== undefined) {
    const cur = reqEnum(c.body.currency, "currency", CURRENCIES)
    const used = await c.db.prepare("SELECT (SELECT COUNT(*) FROM charge_calls WHERE residence_id = ?1) + (SELECT COUNT(*) FROM expenses WHERE residence_id = ?1) AS n").bind(rid).first<{ n: number }>()
    const current = await c.db.prepare("SELECT currency FROM residences WHERE id = ?").bind(rid).first<{ currency: string }>()
    if (cur !== current?.currency && (used?.n ?? 0) > 0) throw new HttpError(409, "The currency cannot be changed once charges or expenses exist")
    sets.push("currency = ?"); vals.push(cur)
  }
  if (!sets.length) throw new HttpError(400, "Nothing to update")
  await c.db.prepare(`UPDATE residences SET ${sets.join(", ")} WHERE id = ?`).bind(...vals, rid).run()
  return { ok: true }
})

// Lots that count for the plan: only billed lots. Shops and parkings owned by the residence are free.
async function unitCount(c: Ctx, rid: string): Promise<number> {
  return (await c.db.prepare("SELECT COUNT(*) AS n FROM units WHERE residence_id = ? AND common = 0").bind(rid).first<{ n: number }>())?.n ?? 0
}

// Plan limit on billed lots when some lots stop belonging to the residence (common -> billed).
async function assertPlanFits(c: Ctx, rid: string, extraBilled: number) {
  if (extraBilled <= 0) return
  const st = await subStatus(c.db, rid)
  if (st.maxUnits !== null && (await unitCount(c, rid)) + extraBilled > st.maxUnits) throw new HttpError(402, "Plan limit reached: upgrade your Syndic plan to add more lots")
}

add("GET", "/residences/:rid/subscription", async (c) => {
  const { m } = await need(c)
  const st = await subStatus(c.db, c.p.rid)
  const units = await unitCount(c, c.p.rid)
  const minTier = syndicTierFor(units)
  const plans: Array<{ id: string; months: number; price: number; tier: number; maxUnits: number }> = []
  SYNDIC_TIERS.forEach((t, i) => {
    if (i + 1 < minTier) return
    for (const months of [1, 12] as const) {
      const id = syndicServiceId(i + 1, months)
      plans.push({ id, months, price: SERVICE_PRICES[id], tier: i + 1, maxUnits: t.max })
    }
  })
  return { subscription: st, plans, units, trialDays: TRIAL_DAYS, canPay: m.role === "manager" }
})

// Activates/extends the subscription after a completed Pi payment for service "syndic-1m" or "syndic-12m".
add("POST", "/residences/:rid/subscription", async (c) => {
  const { rid } = await need(c, true)
  const pid = typeof c.body.pi_payment_id === "string" ? c.body.pi_payment_id : ""
  if (!pid) throw new HttpError(402, "Payment required")
  const pay = await c.db
    .prepare("SELECT service_id FROM payments WHERE payment_id = ? AND uid = ? AND status = 'completed' AND service_id LIKE 'syndic-%' AND json_extract(metadata, '$.residenceId') = ?")
    .bind(pid, c.user.uid, rid)
    .first<{ service_id: string }>()
  if (!pay) throw new HttpError(402, "No completed Pi payment found for this residence")
  const legacy = pay.service_id in SYNDIC_PLANS
  const mt = legacy ? null : /^syndic-t(\d+)-(1|12)m$/.exec(pay.service_id)
  if (!legacy && !mt) throw new HttpError(402, "No completed Pi payment found for this residence")
  const months = legacy ? SYNDIC_PLANS[pay.service_id as keyof typeof SYNDIC_PLANS] : Number(mt![2])
  const tier = legacy ? 1 : Number(mt![1])
  if (tier < syndicTierFor(await unitCount(c, rid)) || tier > SYNDIC_TIERS.length) throw new HttpError(402, "This payment does not cover the number of lots: choose a higher plan")
  const used = await c.db.prepare("SELECT 1 AS ok FROM syndic_subscription_payments WHERE pi_payment_id = ?").bind(pid).first()
  if (used) throw new HttpError(409, "This payment was already applied")
  const st = await subStatus(c.db, rid)
  const base = st.active ? st.until : (await c.db.prepare("SELECT datetime('now') AS n").first<{ n: string }>())!.n
  const bonus = await peekCredits(c.db, c.user.uid)
  const until = (await c.db.prepare(`SELECT datetime(?, '+${months + bonus} months') AS u`).bind(base).first<{ u: string }>())!.u
  await c.db.batch([
    ...(bonus > 0 ? [useCreditsStatement(c.db, c.user.uid, bonus)] : []),
    c.db.prepare("INSERT INTO syndic_subscription_payments (pi_payment_id, residence_id, uid, months) VALUES (?, ?, ?, ?)").bind(pid, rid, c.user.uid, months),
    c.db.prepare("INSERT INTO syndic_subscriptions (residence_id, active_until, max_units) VALUES (?, ?, ?) ON CONFLICT(residence_id) DO UPDATE SET active_until = excluded.active_until, max_units = MAX(excluded.max_units, CASE WHEN syndic_subscriptions.active_until > datetime('now') THEN COALESCE(syndic_subscriptions.max_units, 0) ELSE 0 END), updated_at = datetime('now')").bind(rid, until, SYNDIC_TIERS[tier - 1].max),
  ])
  await rewardReferrer(c.db, c.user.uid)
  return { subscription: { active: true, until, trial: false, maxUnits: SYNDIC_TIERS[tier - 1].max }, bonusMonths: bonus }
}, 201)

add("DELETE", "/residences/:rid", async (c) => {
  const { rid } = await need(c, true)
  const name = await residenceName(c.db, rid)
  if (c.q.get("confirm") !== name) throw new HttpError(400, "Type the residence name to confirm deletion")
  const by = (sql: string) => c.db.prepare(sql).bind(rid)
  await c.db.batch([
    c.db.prepare("DELETE FROM portal_links WHERE kind = 'member' AND ref_id IN (SELECT id FROM syndic_members WHERE residence_id = ?)").bind(rid),
    c.db.prepare("DELETE FROM portal_requests WHERE kind = 'member' AND ref_id IN (SELECT id FROM syndic_members WHERE residence_id = ?)").bind(rid),
    c.db.prepare("DELETE FROM invoice_lines WHERE invoice_id IN (SELECT id FROM invoices WHERE residence_id = ?)").bind(rid),
    c.db.prepare("DELETE FROM charge_lines WHERE call_id IN (SELECT id FROM charge_calls WHERE residence_id = ?)").bind(rid),
    by("DELETE FROM syndic_payments WHERE residence_id = ?"),
    by("DELETE FROM invoices WHERE residence_id = ?"),
    by("DELETE FROM charge_calls WHERE residence_id = ?"),
    by("DELETE FROM expenses WHERE residence_id = ?"),
    by("DELETE FROM syndic_documents WHERE residence_id = ?"),
    by("DELETE FROM incidents WHERE residence_id = ?"),
    by("DELETE FROM announcements WHERE residence_id = ?"),
    by("DELETE FROM meetings WHERE residence_id = ?"),
    by("DELETE FROM units WHERE residence_id = ?"),
    by("DELETE FROM buildings WHERE residence_id = ?"),
    by("DELETE FROM syndic_audit WHERE residence_id = ?"),
    by("DELETE FROM syndic_incomes WHERE residence_id = ?"),
    by("DELETE FROM syndic_suppliers WHERE residence_id = ?"),
    by("DELETE FROM syndic_members WHERE residence_id = ?"),
    by("DELETE FROM residences WHERE id = ?"),
  ])
  return { ok: true }
})

// ── units ──────────────────────────────────────────────────────────────────

add("GET", "/residences/:rid/units", async (c) => {
  const { rid } = await need(c)
  const rows = await c.db
    .prepare(
      `SELECT u.id, u.number, u.floor, u.kind, u.surface_m2, u.tantiemes, u.owner_member_id, u.occupant_name, u.notes, u.building_id, u.common, u.rent, b.name AS building_name, m.full_name AS owner_name
       FROM units u LEFT JOIN syndic_members m ON m.id = u.owner_member_id LEFT JOIN buildings b ON b.id = u.building_id WHERE u.residence_id = ? ORDER BY b.name, u.floor, u.number`,
    )
    .bind(rid)
    .all<Row>()
  return { units: rows.results ?? [] }
})

async function checkOwner(c: Ctx, rid: string, ownerId: string | null) {
  if (!ownerId) return
  const ok = await c.db.prepare("SELECT 1 AS ok FROM syndic_members WHERE id = ? AND residence_id = ? AND role IN ('owner','manager')").bind(ownerId, rid).first()
  if (!ok) throw new HttpError(400, "Invalid owner")
}

function uniqueGuard(e: unknown): never {
  if (e instanceof Error && /UNIQUE/i.test(e.message)) throw new HttpError(409, "This unit number already exists")
  throw e
}

async function checkBuilding(c: Ctx, rid: string, id: string | null): Promise<string | null> {
  if (!id) return null
  const ok = await c.db.prepare("SELECT 1 AS ok FROM buildings WHERE id = ? AND residence_id = ?").bind(id, rid).first()
  if (!ok) throw new HttpError(400, "Invalid building")
  return id
}

// Monthly rent of a lot owned by the residence (cents). Empty or 0 means "no rent".
function optRent(v: unknown): number {
  if (v === undefined || v === null || v === "" || Number(String(v).replace(",", ".")) === 0) return 0
  return reqMoney(v, "rent")
}

add("POST", "/residences/:rid/units", async (c) => {
  const { rid } = await need(c, true)
  const n = await c.db.prepare("SELECT COUNT(*) AS n FROM units WHERE residence_id = ?").bind(rid).first<{ n: number }>()
  if ((n?.n ?? 0) >= LIMITS.units) throw new HttpError(409, "Unit limit reached")
  const st = await subStatus(c.db, rid)
  if (st.maxUnits !== null && !c.body.common && (await unitCount(c, rid)) + 1 > st.maxUnits) throw new HttpError(402, "Plan limit reached: upgrade your Syndic plan to add more lots")
  const number = reqStr(c.body.number, "number", 20)
  const floor = optInt(c.body.floor, "floor", -5, 100, 0)
  const kind = optEnum(c.body.kind, "kind", UNIT_KINDS, "apartment")
  const surface = optNum(c.body.surface_m2, "surface_m2", 0, 100000, 0)
  const tant = optInt(c.body.tantiemes, "tantiemes", 0, 1_000_000, 0)
  const ownerId = optId(c.body.owner_member_id, "owner_member_id")
  await checkOwner(c, rid, ownerId)
  const buildingId = await checkBuilding(c, rid, optId(c.body.building_id, "building_id"))
  const common = c.body.common ? 1 : 0
  const rent = optRent(c.body.rent)
  const id = crypto.randomUUID()
  try {
    await c.db
      .prepare("INSERT INTO units (id, residence_id, number, floor, kind, surface_m2, tantiemes, owner_member_id, occupant_name, notes, building_id, common, rent) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, rid, number, floor, kind, surface, tant, ownerId, optStr(c.body.occupant_name, "occupant_name", 120), optStr(c.body.notes, "notes", 300), buildingId, common, rent)
      .run()
  } catch (e) { uniqueGuard(e) }
  return { unit: { id, number } }
}, 201)

add("PATCH", "/residences/:rid/units/:uid", async (c) => {
  const { rid } = await need(c, true)
  const uid = reqId(c.p.uid, "unit")
  const sets: string[] = []
  const vals: unknown[] = []
  if (c.body.number !== undefined) { sets.push("number = ?"); vals.push(reqStr(c.body.number, "number", 20)) }
  if (c.body.floor !== undefined) { sets.push("floor = ?"); vals.push(reqInt(c.body.floor, "floor", -5, 100)) }
  if (c.body.kind !== undefined) { sets.push("kind = ?"); vals.push(reqEnum(c.body.kind, "kind", UNIT_KINDS)) }
  if (c.body.surface_m2 !== undefined) { sets.push("surface_m2 = ?"); vals.push(optNum(c.body.surface_m2, "surface_m2", 0, 100000, 0)) }
  if (c.body.tantiemes !== undefined) { sets.push("tantiemes = ?"); vals.push(reqInt(c.body.tantiemes, "tantiemes", 0, 1_000_000)) }
  if (c.body.occupant_name !== undefined) { sets.push("occupant_name = ?"); vals.push(optStr(c.body.occupant_name, "occupant_name", 120)) }
  if (c.body.notes !== undefined) { sets.push("notes = ?"); vals.push(optStr(c.body.notes, "notes", 300)) }
  if (c.body.owner_member_id !== undefined) {
    const ownerId = optId(c.body.owner_member_id, "owner_member_id")
    await checkOwner(c, rid, ownerId)
    sets.push("owner_member_id = ?"); vals.push(ownerId)
  }
  if (c.body.common !== undefined) { sets.push("common = ?"); vals.push(c.body.common ? 1 : 0) }
  if (c.body.rent !== undefined) { sets.push("rent = ?"); vals.push(optRent(c.body.rent)) }
  if (c.body.building_id !== undefined) { sets.push("building_id = ?"); vals.push(await checkBuilding(c, rid, optId(c.body.building_id, "building_id"))) }
  if (!sets.length) throw new HttpError(400, "Nothing to update")
  if (c.body.common !== undefined && !c.body.common) {
    const cur = await c.db.prepare("SELECT common FROM units WHERE id = ? AND residence_id = ?").bind(uid, rid).first<{ common: number }>()
    if (cur?.common) await assertPlanFits(c, rid, 1)
  }
  try {
    await c.db.prepare(`UPDATE units SET ${sets.join(", ")} WHERE id = ? AND residence_id = ?`).bind(...vals, uid, rid).run()
  } catch (e) { uniqueGuard(e) }
  return { ok: true }
})

add("DELETE", "/residences/:rid/units/:uid", async (c) => {
  const { rid } = await need(c, true)
  const uid = reqId(c.p.uid, "unit")
  const inv = await c.db.prepare("SELECT 1 AS ok FROM invoices WHERE unit_id = ? LIMIT 1").bind(uid).first()
  if (inv) throw new HttpError(409, "This unit has invoices and cannot be deleted")
  await c.db.prepare("DELETE FROM units WHERE id = ? AND residence_id = ?").bind(uid, rid).run()
  return { ok: true }
})

// ── buildings and bulk lot tools (large residences) ───────────────────────

const BUILDING_NAME = (v: unknown) => reqStr(v, "name", 30)

add("GET", "/residences/:rid/buildings", async (c) => {
  const { rid } = await need(c)
  const rows = await c.db
    .prepare("SELECT b.id, b.name, COUNT(u.id) AS units FROM buildings b LEFT JOIN units u ON u.building_id = b.id WHERE b.residence_id = ? GROUP BY b.id ORDER BY b.name")
    .bind(rid)
    .all<Row>()
  return { buildings: rows.results ?? [] }
})

add("POST", "/residences/:rid/buildings", async (c) => {
  const { rid } = await need(c, true)
  const name = BUILDING_NAME(c.body.name)
  const id = crypto.randomUUID()
  try {
    await c.db.prepare("INSERT INTO buildings (id, residence_id, name) VALUES (?, ?, ?)").bind(id, rid, name).run()
  } catch (e) {
    if (e instanceof Error && /UNIQUE/i.test(e.message)) throw new HttpError(409, "This building already exists")
    throw e
  }
  return { building: { id, name } }
}, 201)

add("PATCH", "/residences/:rid/buildings/:bid", async (c) => {
  const { rid } = await need(c, true)
  const bid = reqId(c.p.bid, "building")
  try {
    await c.db.prepare("UPDATE buildings SET name = ? WHERE id = ? AND residence_id = ?").bind(BUILDING_NAME(c.body.name), bid, rid).run()
  } catch (e) {
    if (e instanceof Error && /UNIQUE/i.test(e.message)) throw new HttpError(409, "This building already exists")
    throw e
  }
  return { ok: true }
})

// Deletes a building. With ?with_units=1 its lots go too (only when none of them has an invoice).
add("DELETE", "/residences/:rid/buildings/:bid", async (c) => {
  const { rid } = await need(c, true)
  const bid = reqId(c.p.bid, "building")
  const b = await c.db.prepare("SELECT id FROM buildings WHERE id = ? AND residence_id = ?").bind(bid, rid).first()
  if (!b) throw new HttpError(404, "Building not found")
  const withUnits = c.q.get("with_units") === "1"
  const n = await c.db.prepare("SELECT COUNT(*) AS n FROM units WHERE building_id = ?").bind(bid).first<{ n: number }>()
  if ((n?.n ?? 0) > 0 && !withUnits) throw new HttpError(409, "This building still has lots")
  if (withUnits) {
    const inv = await c.db.prepare("SELECT 1 AS ok FROM invoices WHERE unit_id IN (SELECT id FROM units WHERE building_id = ?) LIMIT 1").bind(bid).first()
    if (inv) throw new HttpError(409, "A lot of this building has invoices and cannot be deleted")
    await c.db.prepare("UPDATE incidents SET unit_id = NULL WHERE unit_id IN (SELECT id FROM units WHERE building_id = ?)").bind(bid).run()
    await c.db.prepare("DELETE FROM units WHERE building_id = ?").bind(bid).run()
  }
  await c.db.prepare("DELETE FROM buildings WHERE id = ?").bind(bid).run()
  return { ok: true, deleted_units: withUnits ? n?.n ?? 0 : 0 }
})

function parseRows(v: unknown, where: string): LotRowSpec[] {
  const raw = Array.isArray(v) ? v : []
  if (raw.length < 1 || raw.length > 20) throw new HttpError(400, `${where}: between 1 and 20 rows are required`)
  return raw.map((r: unknown, i: number) => {
    const o = (r && typeof r === "object" ? r : {}) as Record<string, unknown>
    const from = reqInt(o.floor_from, `${where}.rows[${i}].floor_from`, FLOOR_MIN, FLOOR_MAX)
    const to = reqInt(o.floor_to ?? from, `${where}.rows[${i}].floor_to`, FLOOR_MIN, FLOOR_MAX)
    if (to < from) throw new HttpError(400, `${where}.rows[${i}]: floor_to must be >= floor_from`)
    const tpl = optStr(o.template, "template", 40)
    return {
      floor_from: from, floor_to: to,
      per_floor: reqInt(o.per_floor, `${where}.rows[${i}].per_floor`, 1, 500),
      kind: reqEnum(o.kind ?? "apartment", `${where}.rows[${i}].kind`, LOT_KINDS),
      surface_m2: optNum(o.surface_m2, "surface_m2", 0, 100000, 0),
      tantiemes: optInt(o.tantiemes, "tantiemes", 0, 1_000_000, 0),
      common: !!o.common,
      template: tpl || undefined,
    }
  })
}

// Generates many lots at once (dry_run: only returns what would be created).
add("POST", "/residences/:rid/units/generate", async (c) => {
  const { rid } = await need(c, true)
  const template = reqStr(c.body.template ?? "{b}-{f}{n2}", "template", 40)
  const rawB = Array.isArray(c.body.buildings) ? c.body.buildings : []
  if (rawB.length < 1 || rawB.length > MAX_BUILDINGS_PER_REQUEST) throw new HttpError(400, `Between 1 and ${MAX_BUILDINGS_PER_REQUEST} buildings are required`)
  const buildings: BuildingSpec[] = rawB.map((b: unknown, i: number) => {
    const o = (b && typeof b === "object" ? b : {}) as Record<string, unknown>
    return { name: typeof o.name === "string" ? o.name.trim().slice(0, 30) : "", rows: parseRows(o.rows, `buildings[${i}]`) }
  })
  const names = buildings.map((b) => b.name).filter(Boolean)
  if (new Set(names.map((x) => x.toLowerCase())).size !== names.length) throw new HttpError(400, "Building names must be different")
  const target = c.body.target_apartments === undefined || c.body.target_apartments === null || c.body.target_apartments === "" ? null : reqInt(c.body.target_apartments, "target_apartments", 1, LIMITS.units)
  const plan = planLots({ template, buildings, targetApartments: target })
  if (!plan.lots.length) throw new HttpError(400, "Nothing to generate")
  if (plan.lots.length > MAX_LOTS_PER_REQUEST) throw new HttpError(400, `At most ${MAX_LOTS_PER_REQUEST} lots per generation`)
  const existing = (await c.db.prepare("SELECT number FROM units WHERE residence_id = ?").bind(rid).all<{ number: string }>()).results ?? []
  if (existing.length + plan.lots.length > LIMITS.units) throw new HttpError(409, "Unit limit reached")
  const seen = new Set(existing.map((e) => e.number.toLowerCase()))
  const dups: string[] = []
  for (const l of plan.lots) {
    if (l.number.length > 20) throw new HttpError(400, `Lot number too long: ${l.number}`)
    const k = l.number.toLowerCase()
    if (seen.has(k)) dups.push(l.number)
    seen.add(k)
  }
  if (dups.length) throw new HttpError(409, `Duplicate lot numbers: ${dups.slice(0, 5).join(", ")}${dups.length > 5 ? "…" : ""}`)
  const preview = { count: plan.lots.length, apartments: plan.apartments, by_building: plan.byBuilding, sample: plan.lots.slice(0, 12).map((l) => l.number), last: plan.lots[plan.lots.length - 1].number }
  if (c.body.dry_run) return { dry_run: true, ...preview }

  const st = await subStatus(c.db, rid)
  if (st.maxUnits !== null && (await unitCount(c, rid)) + plan.lots.filter((l) => !l.common).length > st.maxUnits) throw new HttpError(402, "Plan limit reached: upgrade your Syndic plan to add more lots")
  // buildings: reuse by name, create the missing ones
  const have = new Map(((await c.db.prepare("SELECT id, name FROM buildings WHERE residence_id = ?").bind(rid).all<{ id: string; name: string }>()).results ?? []).map((b) => [b.name.toLowerCase(), b.id]))
  const newB: unknown[][] = []
  for (const b of plan.byBuilding) {
    if (b.name && !have.has(b.name.toLowerCase())) { const id = crypto.randomUUID(); have.set(b.name.toLowerCase(), id); newB.push([id, rid, b.name]) }
  }
  const unitRows = plan.lots.map((l) => [crypto.randomUUID(), rid, l.number, l.floor, l.kind, l.surface_m2, l.tantiemes, l.building ? have.get(l.building.toLowerCase()) ?? null : null, l.common ? 1 : 0])
  await c.db.batch([
    ...multiInsert(c.db, "buildings", ["id", "residence_id", "name"], newB),
    ...multiInsert(c.db, "units", ["id", "residence_id", "number", "floor", "kind", "surface_m2", "tantiemes", "building_id", "common"], unitRows),
  ])
  return { dry_run: false, ...preview }
}, 201)

// Updates up to 200 lots in one request (quick entry of surfaces, tantiemes...).
add("POST", "/residences/:rid/units/bulk", async (c) => {
  const { rid } = await need(c, true)
  const raw = Array.isArray(c.body.updates) ? c.body.updates : []
  if (raw.length < 1 || raw.length > 200) throw new HttpError(400, "Between 1 and 200 updates are required")
  const stmts: D1StatementLike[] = []
  const ids = new Set<string>()
  raw.forEach((u: unknown, i: number) => {
    const o = (u && typeof u === "object" ? u : {}) as Record<string, unknown>
    const id = reqId(o.id, `updates[${i}].id`)
    if (ids.has(id)) throw new HttpError(400, "Duplicate lot in updates")
    ids.add(id)
    const sets: string[] = []
    const vals: unknown[] = []
    if (o.number !== undefined) { sets.push("number = ?"); vals.push(reqStr(o.number, "number", 20)) }
    if (o.floor !== undefined) { sets.push("floor = ?"); vals.push(reqInt(o.floor, "floor", FLOOR_MIN, FLOOR_MAX)) }
    if (o.kind !== undefined) { sets.push("kind = ?"); vals.push(reqEnum(o.kind, "kind", LOT_KINDS)) }
    if (o.surface_m2 !== undefined) { sets.push("surface_m2 = ?"); vals.push(optNum(o.surface_m2, "surface_m2", 0, 100000, 0)) }
    if (o.tantiemes !== undefined) { sets.push("tantiemes = ?"); vals.push(reqInt(o.tantiemes, "tantiemes", 0, 1_000_000)) }
    if (o.common !== undefined) { sets.push("common = ?"); vals.push(o.common ? 1 : 0) }
    if (!sets.length) throw new HttpError(400, "Nothing to update")
    stmts.push(c.db.prepare(`UPDATE units SET ${sets.join(", ")} WHERE id = ? AND residence_id = ?`).bind(...vals, id, rid))
  })
  const found = await c.db.prepare(`SELECT COUNT(*) AS n FROM units WHERE residence_id = ? AND id IN (${[...ids].map(() => "?").join(",")})`).bind(rid, ...ids).first<{ n: number }>()
  if ((found?.n ?? 0) !== ids.size) throw new HttpError(404, "Unit not found")
  const toBilled = raw.filter((u: any) => u && u.common !== undefined && !u.common).map((u: any) => u.id as string)
  if (toBilled.length) {
    const was = await c.db.prepare(`SELECT COUNT(*) AS n FROM units WHERE residence_id = ? AND common = 1 AND id IN (${toBilled.map(() => "?").join(",")})`).bind(rid, ...toBilled).first<{ n: number }>()
    await assertPlanFits(c, rid, was?.n ?? 0)
  }
  try {
    await c.db.batch(stmts)
  } catch (e) { uniqueGuard(e) }
  return { updated: stmts.length }
})

// Sets the tantiemes of every billed lot in proportion to its surface so that the total is `total` (default 1000).
add("POST", "/residences/:rid/units/auto-tantiemes", async (c) => {
  const { rid } = await need(c, true)
  const total = reqInt(c.body.total ?? 1000, "total", 100, 1_000_000)
  const rows = (await c.db.prepare("SELECT id, surface_m2 FROM units WHERE residence_id = ? AND common = 0 ORDER BY number").bind(rid).all<{ id: string; surface_m2: number }>()).results ?? []
  if (!rows.length) throw new HttpError(400, "No billed lots")
  const missing = rows.filter((r) => !(r.surface_m2 > 0)).length
  if (missing) throw new HttpError(400, `${missing} lots have no surface yet`)
  const parts = spread(total, rows.map((r) => Math.round(r.surface_m2 * 100)))
  const stmts: D1StatementLike[] = []
  rows.forEach((r, i) => stmts.push(c.db.prepare("UPDATE units SET tantiemes = ? WHERE id = ?").bind(parts[i], r.id)))
  for (let i = 0; i < stmts.length; i += 90) await c.db.batch(stmts.slice(i, i + 90))
  return { updated: rows.length, total }
})

// ── other income of the residence (e.g. rent of the shops it owns) ──────────

add("GET", "/residences/:rid/incomes", async (c) => {
  const { rid } = await need(c, true)
  const rows = await c.db.prepare("SELECT i.id, i.label, i.amount, i.received_at, i.period, u.number AS unit FROM syndic_incomes i LEFT JOIN units u ON u.id = i.unit_id WHERE i.residence_id = ? ORDER BY i.received_at DESC, i.created_at DESC LIMIT 500").bind(rid).all<Row>()
  return { incomes: rows.results ?? [] }
})

add("POST", "/residences/:rid/incomes", async (c) => {
  const { rid } = await need(c, true)
  const unitId = optId(c.body.unit_id, "unit_id")
  if (unitId) {
    const ok = await c.db.prepare("SELECT 1 AS ok FROM units WHERE id = ? AND residence_id = ?").bind(unitId, rid).first()
    if (!ok) throw new HttpError(400, "Invalid lot")
  }
  const period = optPeriod(c.body.period)
  if (unitId && period) {
    const dup = await c.db.prepare("SELECT 1 AS ok FROM syndic_incomes WHERE unit_id = ? AND period = ?").bind(unitId, period).first()
    if (dup) throw new HttpError(409, "Rent already recorded for this period")
  }
  const id = crypto.randomUUID()
  await c.db.prepare("INSERT INTO syndic_incomes (id, residence_id, label, amount, received_at, unit_id, recorded_by, period) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, rid, reqStr(c.body.label, "label", 120), reqMoney(c.body.amount, "amount"), reqDate(c.body.received_at ?? today(), "received_at"), unitId, c.user.uid, period).run()
  return { income: { id } }
}, 201)

function optPeriod(v: unknown): string | null {
  if (v === undefined || v === null || v === "") return null
  if (typeof v !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) throw new HttpError(400, "Invalid period (YYYY-MM)")
  return v
}

// Rents of the lots owned by the residence (shops of the shopping centre, parkings…): who still has to pay this month.
add("GET", "/residences/:rid/rents", async (c) => {
  const { rid } = await need(c, true)
  const period = optPeriod(c.q.get("period")) ?? today().slice(0, 7)
  const rows = await c.db
    .prepare(
      `SELECT u.id, u.number, u.floor, u.kind, u.occupant_name, u.rent, b.name AS building_name,
              (SELECT i.received_at FROM syndic_incomes i WHERE i.unit_id = u.id AND i.period = ?2 LIMIT 1) AS paid_at
       FROM units u LEFT JOIN buildings b ON b.id = u.building_id
       WHERE u.residence_id = ?1 AND u.common = 1 AND u.rent > 0 ORDER BY b.name, u.floor, u.number LIMIT 1000`,
    )
    .bind(rid, period)
    .all<Row>()
  const list = rows.results ?? []
  const expected = list.reduce((a, r) => a + Number(r.rent), 0)
  const collected = list.reduce((a, r) => a + (r.paid_at ? Number(r.rent) : 0), 0)
  return { period, rents: list, expected, collected }
})

add("POST", "/residences/:rid/rents/collect", async (c) => {
  const { rid } = await need(c, true)
  const period = optPeriod(c.body.period)
  if (!period) throw new HttpError(400, "Invalid period (YYYY-MM)")
  const ids = Array.isArray(c.body.unit_ids) ? (c.body.unit_ids as unknown[]).map((x) => reqId(x, "unit")) : []
  if (ids.length < 1 || ids.length > 200) throw new HttpError(400, "Between 1 and 200 lots are required")
  const receivedAt = reqDate(c.body.received_at ?? today(), "received_at")
  const rows: unknown[][] = []
  for (let i = 0; i < ids.length; i += 40) {
    const part = ids.slice(i, i + 40)
    const q = await c.db
      .prepare(
        `SELECT u.id, u.number, u.rent FROM units u WHERE u.residence_id = ? AND u.common = 1 AND u.rent > 0 AND u.id IN (${part.map(() => "?").join(",")})
         AND NOT EXISTS (SELECT 1 FROM syndic_incomes i WHERE i.unit_id = u.id AND i.period = ?)`,
      )
      .bind(rid, ...part, period)
      .all<{ id: string; number: string; rent: number }>()
    for (const u of q.results ?? []) rows.push([crypto.randomUUID(), rid, `Rent ${u.number} ${period}`, u.rent, receivedAt, u.id, c.user.uid, period])
  }
  if (!rows.length) throw new HttpError(409, "Rent already recorded for this period")
  await c.db.batch(multiInsert(c.db, "syndic_incomes", ["id", "residence_id", "label", "amount", "received_at", "unit_id", "recorded_by", "period"], rows))
  return { recorded: rows.length }
})

add("DELETE", "/residences/:rid/incomes/:iid", async (c) => {
  const { rid } = await need(c, true)
  await c.db.prepare("DELETE FROM syndic_incomes WHERE id = ? AND residence_id = ?").bind(reqId(c.p.iid, "income"), rid).run()
  return { ok: true }
})

// ── members ────────────────────────────────────────────────────────────────

add("GET", "/residences/:rid/members", async (c) => {
  const { rid, m } = await need(c)
  const cols = m.role === "manager" ? "id, full_name, phone, email, pi_username, role, title, (uid IS NOT NULL) AS linked" : "id, full_name, role, title"
  const rows = await c.db.prepare(`SELECT ${cols} FROM syndic_members WHERE residence_id = ? ORDER BY role, full_name`).bind(rid).all<Row>()
  return { members: rows.results ?? [] }
})

add("POST", "/residences/:rid/members", async (c) => {
  const { rid } = await need(c, true)
  const n = await c.db.prepare("SELECT COUNT(*) AS n FROM syndic_members WHERE residence_id = ?").bind(rid).first<{ n: number }>()
  if ((n?.n ?? 0) >= LIMITS.members) throw new HttpError(409, "Member limit reached")
  const fullName = reqStr(c.body.full_name, "full_name", 120)
  const role = optEnum(c.body.role, "role", ROLES, "owner")
  // Adding someone to the bureau changes who can act on the money: president only.
  if (role === "manager") requireTitle(c, ["president"])
  const title = role === "manager" ? optEnum(c.body.title, "title", TITLES, "board") : null
  const uname = piUsername(c.body.pi_username)
  if (uname) {
    const dup = await c.db.prepare("SELECT 1 AS ok FROM syndic_members WHERE residence_id = ? AND lower(pi_username) = lower(?)").bind(rid, uname).first()
    if (dup) throw new HttpError(409, "This Pi username is already a member")
  }
  const known = uname ? await c.db.prepare("SELECT uid FROM users WHERE lower(username) = lower(?)").bind(uname).first<{ uid: string }>() : null
  const id = crypto.randomUUID()
  await c.db
    .prepare("INSERT INTO syndic_members (id, residence_id, uid, pi_username, full_name, phone, email, role, title) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, rid, known?.uid ?? null, uname, fullName, optStr(c.body.phone, "phone", 40), optStr(c.body.email, "email", 120), role, title)
    .run()
  if (known?.uid) {
    await notify(c.db, [known.uid], { kind: "syndic", title: "Added to a residence", body: await residenceName(c.db, rid), link: link(rid) })
  }
  return { member: { id, linked: !!known } }
}, 201)

async function managerCount(c: Ctx, rid: string): Promise<number> {
  const r = await c.db.prepare("SELECT COUNT(*) AS n FROM syndic_members WHERE residence_id = ? AND role = 'manager'").bind(rid).first<{ n: number }>()
  return r?.n ?? 0
}

async function presidentCount(c: Ctx, rid: string): Promise<number> {
  const r = await c.db.prepare("SELECT COUNT(*) AS n FROM syndic_members WHERE residence_id = ? AND role = 'manager' AND title = 'president'").bind(rid).first<{ n: number }>()
  return r?.n ?? 0
}

add("PATCH", "/residences/:rid/members/:mid", async (c) => {
  const { rid } = await need(c, true)
  const mid = reqId(c.p.mid, "member")
  const cur = await c.db.prepare("SELECT role, title FROM syndic_members WHERE id = ? AND residence_id = ?").bind(mid, rid).first<{ role: string; title: string | null }>()
  if (!cur) throw new HttpError(404, "Member not found")
  // Changing a role/title, or editing a bureau member, is for the president only.
  if (cur.role === "manager" || c.body.role !== undefined || c.body.title !== undefined) requireTitle(c, ["president"])
  const sets: string[] = []
  const vals: unknown[] = []
  if (c.body.full_name !== undefined) { sets.push("full_name = ?"); vals.push(reqStr(c.body.full_name, "full_name", 120)) }
  if (c.body.phone !== undefined) { sets.push("phone = ?"); vals.push(optStr(c.body.phone, "phone", 40)) }
  if (c.body.email !== undefined) { sets.push("email = ?"); vals.push(optStr(c.body.email, "email", 120)) }
  if (c.body.role !== undefined || c.body.title !== undefined) {
    const role = c.body.role !== undefined ? reqEnum(c.body.role, "role", ROLES) : (cur.role as (typeof ROLES)[number])
    const title = role === "manager" ? optEnum(c.body.title, "title", TITLES, (cur.title as Title | null) ?? "board") : null
    const wasPresident = cur.role === "manager" && cur.title === "president"
    if (cur.role === "manager" && role !== "manager" && (await managerCount(c, rid)) <= 1) throw new HttpError(409, "At least one manager is required")
    if (wasPresident && title !== "president" && (await presidentCount(c, rid)) <= 1) throw new HttpError(409, "At least one president is required")
    sets.push("role = ?", "title = ?"); vals.push(role, title)
  }
  if (!sets.length) throw new HttpError(400, "Nothing to update")
  await c.db.prepare(`UPDATE syndic_members SET ${sets.join(", ")} WHERE id = ? AND residence_id = ?`).bind(...vals, mid, rid).run()
  return { ok: true }
})
add("DELETE", "/residences/:rid/members/:mid", async (c) => {
  const { rid } = await need(c, true)
  const mid = reqId(c.p.mid, "member")
  const cur = await c.db.prepare("SELECT role, title FROM syndic_members WHERE id = ? AND residence_id = ?").bind(mid, rid).first<{ role: string; title: string | null }>()
  if (!cur) throw new HttpError(404, "Member not found")
  if (cur.role === "manager") requireTitle(c, ["president"])
  if (cur.role === "manager" && (await managerCount(c, rid)) <= 1) throw new HttpError(409, "At least one manager is required")
  if (cur.role === "manager" && cur.title === "president" && (await presidentCount(c, rid)) <= 1) throw new HttpError(409, "At least one president is required")
  await c.db.batch([
    c.db.prepare("UPDATE units SET owner_member_id = NULL WHERE owner_member_id = ? AND residence_id = ?").bind(mid, rid),
    c.db.prepare("DELETE FROM portal_links WHERE kind = 'member' AND ref_id = ?").bind(mid),
    c.db.prepare("DELETE FROM portal_requests WHERE kind = 'member' AND ref_id = ?").bind(mid),
    c.db.prepare("DELETE FROM syndic_members WHERE id = ? AND residence_id = ?").bind(mid, rid),
  ])
  return { ok: true }
})

// Private read-only portal link for one member (owner / tenant), managed by a manager.
async function portalMember(c: Ctx): Promise<{ rid: string; mid: string }> {
  const { rid } = await need(c, true)
  const mid = reqId(c.p.mid, "member")
  const m = await c.db.prepare("SELECT 1 AS ok FROM syndic_members WHERE id = ? AND residence_id = ?").bind(mid, rid).first()
  if (!m) throw new HttpError(404, "Member not found")
  return { rid, mid }
}
add("GET", "/residences/:rid/members/:mid/portal", async (c) => {
  const { mid } = await portalMember(c)
  return { token: await getPortalToken(c.db, "member", mid) }
})
add("POST", "/residences/:rid/members/:mid/portal", async (c) => {
  const { mid } = await portalMember(c)
  return { token: await setPortalLink(c.db, "member", mid, c.user.uid) }
}, 201)
add("DELETE", "/residences/:rid/members/:mid/portal", async (c) => {
  const { mid } = await portalMember(c)
  await revokePortalLink(c.db, "member", mid)
  return { ok: true }
})

// ── charge calls (appels de fonds) ─────────────────────────────────────────

add("GET", "/residences/:rid/calls", async (c) => {
  const { rid } = await need(c, true)
  const rows = await c.db
    .prepare(
      `SELECT c.id, c.seq, c.title, c.period_label, c.due_date, c.total, c.status, c.created_at,
              (SELECT COUNT(*) FROM invoices i WHERE i.call_id = c.id) AS invoice_count,
              (SELECT COALESCE(SUM(paid), 0) FROM invoices i WHERE i.call_id = c.id) AS collected
       FROM charge_calls c WHERE c.residence_id = ? ORDER BY c.seq DESC`,
    )
    .bind(rid)
    .all<Row>()
  return { calls: rows.results ?? [] }
})

add("POST", "/residences/:rid/calls", async (c) => {
  const { rid } = await need(c, true)
  const title = reqStr(c.body.title, "title", 120)
  const period = optStr(c.body.period_label, "period_label", 40)
  const due = reqDate(c.body.due_date, "due_date")
  const rawLines = Array.isArray(c.body.lines) ? c.body.lines : []
  if (rawLines.length < 1 || rawLines.length > LIMITS.lines) throw new HttpError(400, `Between 1 and ${LIMITS.lines} charge lines are required`)

  const lines = rawLines.map((l: unknown, i: number) => {
    const o = (l && typeof l === "object" ? l : {}) as Record<string, unknown>
    return {
      id: crypto.randomUUID(),
      category: reqEnum(o.category, `lines[${i}].category`, EXPENSE_CATS),
      label: reqStr(o.label ?? o.category, `lines[${i}].label`, 100),
      amount: reqMoney(o.amount, `lines[${i}].amount`),
      basis: reqEnum(o.basis ?? "tantiemes", `lines[${i}].basis`, BASES),
    }
  })

  const onlyBuilding = await checkBuilding(c, rid, optId(c.body.building_id, "building_id"))
  const unitRows = await c.db
    .prepare(`SELECT u.id, u.number, u.tantiemes, u.surface_m2, u.owner_member_id, m.uid AS owner_uid FROM units u LEFT JOIN syndic_members m ON m.id = u.owner_member_id WHERE u.residence_id = ? AND u.common = 0${onlyBuilding ? " AND u.building_id = ?" : ""} ORDER BY u.number`)
    .bind(...(onlyBuilding ? [rid, onlyBuilding] : [rid]))
    .all<{ id: string; number: string; tantiemes: number; surface_m2: number; owner_member_id: string | null; owner_uid: string | null }>()
  const units = unitRows.results ?? []
  if (!units.length) throw new HttpError(400, "Add units before issuing a charge call")

  const per = new Map<string, { total: number; parts: Array<{ lineId: string; label: string; amount: number }> }>()
  units.forEach((u) => per.set(u.id, { total: 0, parts: [] }))
  for (const line of lines) {
    const weights = units.map((u) => (line.basis === "tantiemes" ? u.tantiemes : line.basis === "equal" ? 1 : Math.round(u.surface_m2 * 100)))
    if (weights.reduce((a, b) => a + b, 0) <= 0) {
      throw new HttpError(400, `No unit has a positive ${line.basis === "tantiemes" ? "tantiemes" : "surface"} value for "${line.label}"`)
    }
    const parts = allocate(line.amount, weights)
    units.forEach((u, i) => {
      if (parts[i] > 0) {
        const e = per.get(u.id)!
        e.total += parts[i]
        e.parts.push({ lineId: line.id, label: line.label, amount: parts[i] })
      }
    })
  }

  const total = lines.reduce((a, l) => a + l.amount, 0)
  const seqRow = await c.db.prepare("SELECT COALESCE(MAX(seq), 0) + 1 AS seq FROM charge_calls WHERE residence_id = ?").bind(rid).first<{ seq: number }>()
  const seq = seqRow?.seq ?? 1
  const callId = crypto.randomUUID()

  const invoiceRows: unknown[][] = []
  const lineRows: unknown[][] = []
  for (const u of units) {
    const e = per.get(u.id)!
    if (e.total <= 0) continue
    const invId = crypto.randomUUID()
    invoiceRows.push([invId, rid, callId, u.id, u.owner_member_id, `FA-${String(seq).padStart(3, "0")}-${u.number}`.slice(0, 40), e.total, due])
    for (const p of e.parts) lineRows.push([invId, p.lineId, p.label, p.amount])
  }

  await c.db.batch([
    c.db.prepare("INSERT INTO charge_calls (id, residence_id, seq, title, period_label, due_date, total, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(callId, rid, seq, title, period, due, total, c.user.uid),
    ...multiInsert(c.db, "charge_lines", ["id", "call_id", "category", "label", "amount", "basis"], lines.map((l) => [l.id, callId, l.category, l.label, l.amount, l.basis])),
    ...multiInsert(c.db, "invoices", ["id", "residence_id", "call_id", "unit_id", "member_id", "number", "amount", "due_date"], invoiceRows),
    ...multiInsert(c.db, "invoice_lines", ["invoice_id", "line_id", "label", "amount"], lineRows),
  ])

  await notify(c.db, units.map((u) => u.owner_uid), { kind: "invoice", title: "New charge call", body: `${title} - due ${due}`, link: link(rid, "invoices") })
  return { call: { id: callId, seq, total, invoices: invoiceRows.length } }
}, 201)

// Lines of an existing call, so the manager can duplicate it (calls themselves are never edited).
add("GET", "/residences/:rid/calls/:cid", async (c) => {
  const { rid } = await need(c, true)
  const cid = reqId(c.p.cid, "call")
  const call = await c.db.prepare("SELECT id, seq, title, period_label, due_date, total, status FROM charge_calls WHERE id = ? AND residence_id = ?").bind(cid, rid).first<Row>()
  if (!call) throw new HttpError(404, "Charge call not found")
  const lines = await c.db.prepare("SELECT category, label, amount, basis FROM charge_lines WHERE call_id = ? ORDER BY rowid").bind(cid).all<Row>()
  return { call, lines: lines.results ?? [] }
})

add("POST", "/residences/:rid/calls/:cid/cancel", async (c) => {
  const { rid } = await need(c, true)
  const cid = reqId(c.p.cid, "call")
  const call = await c.db.prepare("SELECT status FROM charge_calls WHERE id = ? AND residence_id = ?").bind(cid, rid).first<{ status: string }>()
  if (!call) throw new HttpError(404, "Charge call not found")
  if (call.status === "cancelled") return { ok: true }
  const paid = await c.db.prepare("SELECT COALESCE(SUM(paid), 0) AS p FROM invoices WHERE call_id = ?").bind(cid).first<{ p: number }>()
  if ((paid?.p ?? 0) > 0) throw new HttpError(409, "Payments exist: void them before cancelling this call")
  await c.db.batch([
    c.db.prepare("UPDATE charge_calls SET status = 'cancelled' WHERE id = ?").bind(cid),
    c.db.prepare("UPDATE invoices SET status = 'cancelled' WHERE call_id = ?").bind(cid),
  ])
  return { ok: true }
})

// ── invoices & payments ────────────────────────────────────────────────────

const INVOICE_PAGE = 300
add("GET", "/residences/:rid/invoices", async (c) => {
  const { rid, m } = await need(c)
  const status = c.q.get("status")
  const unit = c.q.get("unit")
  const where: string[] = ["i.residence_id = ?"]
  const vals: unknown[] = [rid]
  const bq = c.q.get("building")
  if (bq === "none") where.push("u.building_id IS NULL")
  else if (bq) { where.push("u.building_id = ?"); vals.push(reqId(bq, "building")) }
  const search = (c.q.get("q") ?? "").trim().slice(0, 60)
  if (search) {
    const like = `%${search.replace(/[\\%_]/g, (ch) => "\\" + ch)}%`
    where.push("(i.number LIKE ? ESCAPE '\\' OR u.number LIKE ? ESCAPE '\\' OR mm.full_name LIKE ? ESCAPE '\\')")
    vals.push(like, like, like)
  }
  const offset = optInt(c.q.get("offset") ? Number(c.q.get("offset")) : undefined, "offset", 0, 1_000_000, 0)
  if (m.role !== "manager") { where.push("(i.member_id = ? OR u.owner_member_id = ?)"); vals.push(m.id, m.id) }
  if (status === "active") where.push("i.status <> 'cancelled'")
  else if (status) { where.push("i.status = ?"); vals.push(reqEnum(status, "status", ["unpaid", "partial", "paid", "cancelled"] as const)) }
  if (unit) { where.push("i.unit_id = ?"); vals.push(reqId(unit, "unit")) }
  const rows = await c.db
    .prepare(
      `SELECT i.id, i.number, i.amount, i.paid, i.status, i.due_date, i.call_id, i.unit_id, u.number AS unit_number, mm.full_name AS owner_name, k.title AS call_title
       FROM invoices i JOIN units u ON u.id = i.unit_id JOIN charge_calls k ON k.id = i.call_id LEFT JOIN syndic_members mm ON mm.id = u.owner_member_id
       WHERE ${where.join(" AND ")} ORDER BY k.seq DESC, u.number LIMIT ${INVOICE_PAGE + 1} OFFSET ${offset}`,
    )
    .bind(...vals)
    .all<Row>()
  const list = rows.results ?? []
  return { invoices: list.slice(0, INVOICE_PAGE), more: list.length > INVOICE_PAGE, next: offset + INVOICE_PAGE }
})

add("GET", "/residences/:rid/invoices/:iid", async (c) => {
  const { rid, m } = await need(c)
  const iid = reqId(c.p.iid, "invoice")
  const inv = await c.db
    .prepare(
      `SELECT i.id, i.number, i.amount, i.paid, i.status, i.due_date, i.member_id, u.number AS unit_number, u.owner_member_id, mm.full_name AS owner_name, k.title AS call_title, k.period_label
       FROM invoices i JOIN units u ON u.id = i.unit_id JOIN charge_calls k ON k.id = i.call_id LEFT JOIN syndic_members mm ON mm.id = u.owner_member_id
       WHERE i.id = ? AND i.residence_id = ?`,
    )
    .bind(iid, rid)
    .first<Row>()
  if (!inv || (m.role !== "manager" && inv.member_id !== m.id && inv.owner_member_id !== m.id)) throw new HttpError(404, "Invoice not found")
  const lines = await c.db.prepare("SELECT label, amount FROM invoice_lines WHERE invoice_id = ?").bind(iid).all<Row>()
  const pays = await c.db.prepare("SELECT id, amount, method, reference, paid_at, receipt_number FROM syndic_payments WHERE invoice_id = ? ORDER BY paid_at, created_at").bind(iid).all<Row>()
  return { invoice: inv, lines: lines.results ?? [], payments: pays.results ?? [] }
})

add("POST", "/residences/:rid/invoices/:iid/payments", async (c) => {
  const { rid } = await need(c, true)
  const iid = reqId(c.p.iid, "invoice")
  const amount = reqMoney(c.body.amount, "amount")
  const method = reqEnum(c.body.method, "method", METHODS)
  const reference = optStr(c.body.reference, "reference", 80)
  const paidAt = optDate(c.body.paid_at, "paid_at") ?? today()

  const inv = await c.db
    .prepare("SELECT i.amount, i.paid, i.status, i.number, m.uid AS owner_uid FROM invoices i JOIN units u ON u.id = i.unit_id LEFT JOIN syndic_members m ON m.id = COALESCE(i.member_id, u.owner_member_id) WHERE i.id = ? AND i.residence_id = ?")
    .bind(iid, rid)
    .first<{ amount: number; paid: number; status: string; number: string; owner_uid: string | null }>()
  if (!inv) throw new HttpError(404, "Invoice not found")
  if (inv.status === "cancelled" || inv.status === "paid") throw new HttpError(409, "This invoice is already settled or cancelled")
  if (amount > inv.amount - inv.paid) throw new HttpError(400, "Amount exceeds the remaining balance")

  const cnt = await c.db.prepare("SELECT COUNT(*) AS n FROM syndic_payments WHERE residence_id = ?").bind(rid).first<{ n: number }>()
  const receipt = `REC-${new Date().getUTCFullYear()}-${String((cnt?.n ?? 0) + 1).padStart(5, "0")}`
  const pid = crypto.randomUUID()

  // Both statements are guarded by the remaining balance, so concurrent requests cannot overpay.
  await c.db.batch([
    c.db
      .prepare(
        `INSERT INTO syndic_payments (id, residence_id, invoice_id, amount, method, reference, paid_at, receipt_number, recorded_by)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM invoices WHERE id = ? AND residence_id = ? AND status IN ('unpaid','partial') AND paid + ? <= amount)`,
      )
      .bind(pid, rid, iid, amount, method, reference, paidAt, receipt, c.user.uid, iid, rid, amount),
    c.db
      .prepare(
        `UPDATE invoices SET paid = paid + ?, status = CASE WHEN paid + ? >= amount THEN 'paid' ELSE 'partial' END
         WHERE id = ? AND status IN ('unpaid','partial') AND paid + ? <= amount AND EXISTS (SELECT 1 FROM syndic_payments WHERE id = ?)`,
      )
      .bind(amount, amount, iid, amount, pid),
  ])
  const saved = await c.db.prepare("SELECT 1 AS ok FROM syndic_payments WHERE id = ?").bind(pid).first()
  if (!saved) throw new HttpError(409, "Payment was not recorded (balance changed). Refresh and retry.")

  await notify(c.db, [inv.owner_uid], { kind: "payment", title: "Payment recorded", body: `${inv.number} - receipt ${receipt}`, link: link(rid, "invoices") })
  return { payment: { id: pid, receipt_number: receipt } }
}, 201)

add("DELETE", "/residences/:rid/payments/:pid", async (c) => {
  const { rid } = await need(c, true)
  const pid = reqId(c.p.pid, "payment")
  const pay = await c.db.prepare("SELECT invoice_id FROM syndic_payments WHERE id = ? AND residence_id = ?").bind(pid, rid).first<{ invoice_id: string }>()
  if (!pay) throw new HttpError(404, "Payment not found")
  await c.db.batch([
    c.db
      .prepare(
        `UPDATE invoices SET paid = paid - (SELECT amount FROM syndic_payments WHERE id = ?1),
           status = CASE WHEN paid - (SELECT amount FROM syndic_payments WHERE id = ?1) <= 0 THEN 'unpaid' ELSE 'partial' END
         WHERE id = ?2 AND status <> 'cancelled'`,
      )
      .bind(pid, pay.invoice_id),
    c.db.prepare("DELETE FROM syndic_payments WHERE id = ?").bind(pid),
  ])
  return { ok: true }
})

// ── expenses ───────────────────────────────────────────────────────────────

add("GET", "/residences/:rid/expenses", async (c) => {
  const { rid } = await need(c)
  const rows = await c.db.prepare("SELECT id, category, label, amount, spent_at, supplier, file_id FROM expenses WHERE residence_id = ? ORDER BY spent_at DESC, created_at DESC LIMIT 500").bind(rid).all<Row>()
  return { expenses: rows.results ?? [] }
})

add("POST", "/residences/:rid/expenses", async (c) => {
  const { rid } = await need(c, true)
  await capCount(c, "expenses", rid, LIMITS.expenses)
  const fileId = optId(c.body.file_id, "file_id")
  if (fileId) await assertOwnFile(c, fileId)
  const id = crypto.randomUUID()
  await c.db
    .prepare("INSERT INTO expenses (id, residence_id, category, label, amount, spent_at, supplier, file_id, recorded_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, rid, reqEnum(c.body.category, "category", EXPENSE_CATS), reqStr(c.body.label, "label", 120), reqMoney(c.body.amount, "amount"), reqDate(c.body.spent_at ?? today(), "spent_at"), optStr(c.body.supplier, "supplier", 120), fileId, c.user.uid)
    .run()
  return { expense: { id } }
}, 201)

add("DELETE", "/residences/:rid/expenses/:eid", async (c) => {
  const { rid } = await need(c, true)
  await c.db.prepare("DELETE FROM expenses WHERE id = ? AND residence_id = ?").bind(reqId(c.p.eid, "expense"), rid).run()
  return { ok: true }
})

// ── documents ──────────────────────────────────────────────────────────────

add("GET", "/residences/:rid/documents", async (c) => {
  const { rid } = await need(c)
  const rows = await c.db.prepare("SELECT d.id, d.kind, d.title, d.file_id, d.created_at, f.name AS file_name, f.mime, f.size FROM syndic_documents d JOIN files f ON f.id = d.file_id WHERE d.residence_id = ? ORDER BY d.created_at DESC").bind(rid).all<Row>()
  return { documents: rows.results ?? [] }
})

add("POST", "/residences/:rid/documents", async (c) => {
  const { rid } = await need(c, true)
  await capCount(c, "syndic_documents", rid, LIMITS.documents)
  const fileId = reqId(c.body.file_id, "file_id")
  await assertOwnFile(c, fileId)
  const id = crypto.randomUUID()
  const title = reqStr(c.body.title, "title", 120)
  await c.db.prepare("INSERT INTO syndic_documents (id, residence_id, kind, title, file_id, created_by) VALUES (?, ?, ?, ?, ?, ?)").bind(id, rid, reqEnum(c.body.kind, "kind", DOC_KINDS), title, fileId, c.user.uid).run()
  await notify(c.db, await memberUids(c.db, rid, c.user.uid), { kind: "document", title: "New document", body: title, link: link(rid, "documents") })
  return { document: { id } }
}, 201)

add("DELETE", "/residences/:rid/documents/:did", async (c) => {
  const { rid } = await need(c, true)
  await c.db.prepare("DELETE FROM syndic_documents WHERE id = ? AND residence_id = ?").bind(reqId(c.p.did, "document"), rid).run()
  return { ok: true }
})

// ── incidents ──────────────────────────────────────────────────────────────

add("GET", "/residences/:rid/incidents", async (c) => {
  const { rid } = await need(c)
  const rows = await c.db
    .prepare(
      `SELECT i.id, i.title, i.description, i.priority, i.status, i.photo_file_id, i.resolution, i.created_at, i.updated_at, u.number AS unit_number, m.full_name AS reporter_name
       FROM incidents i LEFT JOIN units u ON u.id = i.unit_id LEFT JOIN syndic_members m ON m.residence_id = i.residence_id AND m.uid = i.reported_by
       WHERE i.residence_id = ? ORDER BY CASE i.status WHEN 'resolved' THEN 1 ELSE 0 END, i.created_at DESC LIMIT 300`,
    )
    .bind(rid)
    .all<Row>()
  return { incidents: rows.results ?? [] }
})

add("POST", "/residences/:rid/incidents", async (c) => {
  const { rid } = await need(c)
  await capCount(c, "incidents", rid, LIMITS.incidents)
  const unitId = optId(c.body.unit_id, "unit_id")
  if (unitId) {
    const ok = await c.db.prepare("SELECT 1 AS ok FROM units WHERE id = ? AND residence_id = ?").bind(unitId, rid).first()
    if (!ok) throw new HttpError(400, "Invalid unit")
  }
  const photo = optId(c.body.photo_file_id, "photo_file_id")
  if (photo) await assertOwnFile(c, photo)
  const id = crypto.randomUUID()
  const title = reqStr(c.body.title, "title", 120)
  await c.db
    .prepare("INSERT INTO incidents (id, residence_id, unit_id, reported_by, title, description, priority, photo_file_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, rid, unitId, c.user.uid, title, optStr(c.body.description, "description", 1000), optEnum(c.body.priority, "priority", PRIORITIES, "normal"), photo)
    .run()
  const mgr = await c.db.prepare("SELECT uid FROM syndic_members WHERE residence_id = ? AND role = 'manager' AND uid IS NOT NULL").bind(rid).all<{ uid: string }>()
  await notify(c.db, (mgr.results ?? []).map((r) => r.uid).filter((u) => u !== c.user.uid), { kind: "incident", title: "New incident reported", body: title, link: link(rid, "incidents") })
  return { incident: { id } }
}, 201)

add("PATCH", "/residences/:rid/incidents/:iid", async (c) => {
  const { rid } = await need(c, true)
  const iid = reqId(c.p.iid, "incident")
  const cur = await c.db.prepare("SELECT reported_by, title FROM incidents WHERE id = ? AND residence_id = ?").bind(iid, rid).first<{ reported_by: string; title: string }>()
  if (!cur) throw new HttpError(404, "Incident not found")
  const sets: string[] = ["updated_at = datetime('now')"]
  const vals: unknown[] = []
  if (c.body.status !== undefined) { sets.push("status = ?"); vals.push(reqEnum(c.body.status, "status", INCIDENT_STATUS)) }
  if (c.body.priority !== undefined) { sets.push("priority = ?"); vals.push(reqEnum(c.body.priority, "priority", PRIORITIES)) }
  if (c.body.resolution !== undefined) { sets.push("resolution = ?"); vals.push(optStr(c.body.resolution, "resolution", 1000)) }
  if (sets.length === 1) throw new HttpError(400, "Nothing to update")
  await c.db.prepare(`UPDATE incidents SET ${sets.join(", ")} WHERE id = ? AND residence_id = ?`).bind(...vals, iid, rid).run()
  await notify(c.db, [cur.reported_by].filter((u) => u !== c.user.uid), { kind: "incident", title: "Incident updated", body: cur.title, link: link(rid, "incidents") })
  return { ok: true }
})

// ── announcements & meetings ───────────────────────────────────────────────

add("GET", "/residences/:rid/announcements", async (c) => {
  const { rid } = await need(c)
  const rows = await c.db.prepare("SELECT id, title, body, created_at FROM announcements WHERE residence_id = ? ORDER BY created_at DESC LIMIT 100").bind(rid).all<Row>()
  return { announcements: rows.results ?? [] }
})

add("POST", "/residences/:rid/announcements", async (c) => {
  const { rid } = await need(c, true)
  await capCount(c, "announcements", rid, LIMITS.announcements)
  const title = reqStr(c.body.title, "title", 120)
  const body = reqStr(c.body.body, "body", 2000)
  const id = crypto.randomUUID()
  await c.db.prepare("INSERT INTO announcements (id, residence_id, title, body, created_by) VALUES (?, ?, ?, ?, ?)").bind(id, rid, title, body, c.user.uid).run()
  await notify(c.db, await memberUids(c.db, rid, c.user.uid), { kind: "announcement", title, body: body.slice(0, 140), link: link(rid, "news") })
  return { announcement: { id } }
}, 201)

add("DELETE", "/residences/:rid/announcements/:aid", async (c) => {
  const { rid } = await need(c, true)
  await c.db.prepare("DELETE FROM announcements WHERE id = ? AND residence_id = ?").bind(reqId(c.p.aid, "announcement"), rid).run()
  return { ok: true }
})

add("GET", "/residences/:rid/meetings", async (c) => {
  const { rid } = await need(c)
  const rows = await c.db.prepare("SELECT id, title, held_at, location, agenda, minutes_file_id, minutes, convoked_at FROM meetings WHERE residence_id = ? ORDER BY held_at DESC LIMIT 100").bind(rid).all<Row>()
  return { meetings: rows.results ?? [] }
})

add("POST", "/residences/:rid/meetings", async (c) => {
  const { rid } = await need(c, true)
  await capCount(c, "meetings", rid, LIMITS.meetings)
  const title = reqStr(c.body.title, "title", 120)
  const heldAt = reqDateTime(c.body.held_at, "held_at")
  const minutes = optId(c.body.minutes_file_id, "minutes_file_id")
  if (minutes) await assertOwnFile(c, minutes)
  const id = crypto.randomUUID()
  await c.db
    .prepare("INSERT INTO meetings (id, residence_id, title, held_at, location, agenda, minutes_file_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, rid, title, heldAt, optStr(c.body.location, "location", 160), optStr(c.body.agenda, "agenda", 2000), minutes, c.user.uid)
    .run()
  await notify(c.db, await memberUids(c.db, rid, c.user.uid), { kind: "meeting", title: "Meeting scheduled", body: `${title} - ${heldAt.replace("T", " ")}`, link: link(rid, "news") })
  return { meeting: { id } }
}, 201)

// Formal notice: notifies every linked member again (the creation notice is easy to miss). Once per 12 hours per meeting.
add("POST", "/residences/:rid/meetings/:mid/convoke", async (c) => {
  const { rid } = await need(c, true)
  const mid = reqId(c.p.mid, "meeting")
  const m = await c.db.prepare("SELECT title, held_at, convoked_at FROM meetings WHERE id = ? AND residence_id = ?").bind(mid, rid).first<{ title: string; held_at: string; convoked_at: string | null }>()
  if (!m) throw new HttpError(404, "Meeting not found")
  const recent = await c.db.prepare("SELECT 1 AS ok FROM meetings WHERE id = ? AND convoked_at IS NOT NULL AND convoked_at > datetime('now', '-12 hours')").bind(mid).first()
  if (recent) throw new HttpError(429, "Notice already sent in the last 12 hours")
  const uids = await memberUids(c.db, rid, c.user.uid)
  await notify(c.db, uids, { kind: "meeting", title: "General meeting notice", body: `${m.title} - ${m.held_at.replace("T", " ")}`, link: link(rid, "news") })
  await c.db.prepare("UPDATE meetings SET convoked_at = datetime('now') WHERE id = ?").bind(mid).run()
  return { sent: uids.length }
})

// Minutes (procès-verbal) typed in by the bureau: attendance, one decision per agenda point with the votes, free notes.
const MINUTES_MAX = 12000
function cleanMinutes(body: Record<string, unknown>): string {
  const n = (v: unknown, f: string) => optInt(v, f, 0, 100000, 0)
  const pts = Array.isArray(body.points) ? body.points : []
  if (pts.length > 40) throw new HttpError(400, "Too many agenda points")
  const out = {
    present: n(body.present, "present"),
    represented: n(body.represented, "represented"),
    total: n(body.total, "total"),
    chair: optStr(body.chair, "chair", 120) ?? "",
    secretary: optStr(body.secretary, "secretary", 120) ?? "",
    notes: optStr(body.notes, "notes", 3000) ?? "",
    points: pts.map((p: any) => ({
      title: reqStr(p?.title, "title", 200),
      decision: optStr(p?.decision, "decision", 600) ?? "",
      for: n(p?.for, "for"),
      against: n(p?.against, "against"),
      abstain: n(p?.abstain, "abstain"),
    })),
  }
  const json = JSON.stringify(out)
  if (json.length > MINUTES_MAX) throw new HttpError(400, "Minutes are too long")
  return json
}
add("POST", "/residences/:rid/meetings/:mid/minutes", async (c) => {
  const { rid } = await need(c, true)
  const mid = reqId(c.p.mid, "meeting")
  const json = cleanMinutes(c.body)
  const ok = await c.db.prepare("SELECT 1 AS ok FROM meetings WHERE id = ? AND residence_id = ?").bind(mid, rid).first()
  if (!ok) throw new HttpError(404, "Meeting not found")
  await c.db.prepare("UPDATE meetings SET minutes = ? WHERE id = ? AND residence_id = ?").bind(json, mid, rid).run()
  return { ok: true }
})

add("DELETE", "/residences/:rid/meetings/:mid", async (c) => {
  const { rid } = await need(c, true)
  await c.db.prepare("DELETE FROM meetings WHERE id = ? AND residence_id = ?").bind(reqId(c.p.mid, "meeting"), rid).run()
  return { ok: true }
})

// ── arrears, reminders, exports, monthly report (large residences) ─────────

const MAX_ARREARS_ROWS = 1000

interface ArrearsFilter { building: string | null; minDays: number }
function arrearsFilter(src: { get(k: string): string | null } | Record<string, unknown>): ArrearsFilter {
  const get = (k: string): unknown => (src instanceof URLSearchParams ? src.get(k) : (src as Record<string, unknown>)[k])
  const b = get("building")
  const building = b === "none" ? "none" : b ? reqId(b, "building") : null
  const raw = get("min_days")
  const minDays = optInt(raw === null || raw === undefined || raw === "" ? undefined : Number(raw), "min_days", 0, 3650, 0)
  return { building, minDays }
}

// One row per lot with overdue invoices (due date before today), oldest debt first.
async function loadArrears(c: Ctx, rid: string, f: ArrearsFilter, upcoming = false) {
  const where = ["i.residence_id = ?1", "i.status IN ('unpaid','partial')", upcoming ? "i.due_date >= ?2" : "i.due_date < ?2"]
  const vals: unknown[] = [rid, today()]
  if (f.building === "none") where.push("u.building_id IS NULL")
  else if (f.building) { where.push(`u.building_id = ?${vals.length + 1}`); vals.push(f.building) }
  const rows = await c.db
    .prepare(
      `SELECT u.id AS unit_id, u.number, u.floor, b.name AS building_name, u.building_id,
              mm.id AS member_id, mm.full_name AS owner_name, mm.phone, (mm.uid IS NOT NULL) AS linked,
              SUM(i.amount - i.paid) AS due, COUNT(*) AS invoices, MIN(i.due_date) AS oldest_due,
              CAST(julianday(?2) - julianday(MIN(i.due_date)) AS INTEGER) AS days_late
       FROM invoices i JOIN units u ON u.id = i.unit_id LEFT JOIN buildings b ON b.id = u.building_id
       LEFT JOIN syndic_members mm ON mm.id = COALESCE(i.member_id, u.owner_member_id)
       WHERE ${where.join(" AND ")} GROUP BY u.id HAVING due > 0${upcoming ? "" : ` AND days_late >= ${f.minDays}`}
       ORDER BY days_late DESC, due DESC LIMIT ${MAX_ARREARS_ROWS}`,
    )
    .bind(...vals)
    .all<Row>()
  return rows.results ?? []
}

add("GET", "/residences/:rid/arrears", async (c) => {
  const { rid } = await need(c, true)
  const f = arrearsFilter(c.q)
  const upcoming = c.q.get("scope") === "upcoming"
  const list = await loadArrears(c, rid, f, upcoming)
  // Not yet due: shown separately so "overdue" stays a true overdue figure.
  const up = await c.db
    .prepare(
      `SELECT COALESCE(SUM(i.amount - i.paid), 0) AS total, COUNT(DISTINCT i.unit_id) AS lots, MIN(i.due_date) AS next_due
       FROM invoices i JOIN units u ON u.id = i.unit_id
       WHERE i.residence_id = ?1 AND i.status IN ('unpaid','partial') AND i.due_date >= ?2${f.building === "none" ? " AND u.building_id IS NULL" : f.building ? " AND u.building_id = ?3" : ""}`,
    )
    .bind(...(f.building && f.building !== "none" ? [rid, today(), f.building] : [rid, today()]))
    .first<{ total: number; lots: number; next_due: string | null }>()
  const anyInv = await c.db.prepare("SELECT COUNT(*) AS n FROM invoices WHERE residence_id = ? AND status <> 'cancelled'").bind(rid).first<{ n: number }>()
  const byB = new Map<string, { building: string; building_id: string | null; lots: number; due: number }>()
  for (const r of list) {
    const key = String(r.building_id ?? "none")
    const e = byB.get(key) ?? { building: String(r.building_name ?? ""), building_id: (r.building_id as string | null) ?? null, lots: 0, due: 0 }
    e.lots += 1
    e.due += Number(r.due)
    byB.set(key, e)
  }
  const total = list.reduce((a, r) => a + Number(r.due), 0)
  return {
    arrears: list, by_building: Array.from(byB.values()).sort((a, b) => b.due - a.due), total, lots: list.length, truncated: list.length >= MAX_ARREARS_ROWS,
    scope: upcoming ? "upcoming" : "overdue", upcoming: { total: up?.total ?? 0, lots: up?.lots ?? 0, next_due: up?.next_due ?? null }, has_invoices: (anyInv?.n ?? 0) > 0,
  }
})

// In-app reminder to the owners (with a linked account) of the lots in arrears. At most one per owner per 7 days.
add("POST", "/residences/:rid/arrears/remind", async (c) => {
  const { rid } = await need(c, true)
  const list = await loadArrears(c, rid, arrearsFilter(c.body))
  const only = Array.isArray(c.body.unit_ids) ? new Set((c.body.unit_ids as unknown[]).map((x) => reqId(x, "unit"))) : null
  if (only && only.size > 1000) throw new HttpError(400, "Too many lots selected")
  const perMember = new Map<string, { due: number; invoices: number }>()
  let noAccount = 0
  for (const r of list) {
    if (only && !only.has(String(r.unit_id))) continue
    if (!r.member_id || !r.linked) { noAccount += 1; continue }
    const e = perMember.get(String(r.member_id)) ?? { due: 0, invoices: 0 }
    e.due += Number(r.due)
    e.invoices += Number(r.invoices)
    perMember.set(String(r.member_id), e)
  }
  if (!perMember.size) return { sent: 0, skipped_recent: 0, no_account: noAccount }
  const ids = Array.from(perMember.keys())
  const uidOf = new Map<string, string>()
  for (let i = 0; i < ids.length; i += 80) {
    const part = ids.slice(i, i + 80)
    const q = await c.db.prepare(`SELECT id, uid FROM syndic_members WHERE residence_id = ? AND uid IS NOT NULL AND id IN (${part.map(() => "?").join(",")})`).bind(rid, ...part).all<{ id: string; uid: string }>()
    for (const m of q.results ?? []) uidOf.set(m.id, m.uid)
  }
  const recent = new Set<string>()
  const uids = Array.from(new Set(uidOf.values()))
  for (let i = 0; i < uids.length; i += 80) {
    const part = uids.slice(i, i + 80)
    const q = await c.db
      .prepare(`SELECT DISTINCT uid FROM notifications WHERE kind = 'syndic_reminder' AND link = ? AND created_at > datetime('now', '-7 days') AND uid IN (${part.map(() => "?").join(",")})`)
      .bind(link(rid, "invoices"), ...part)
      .all<{ uid: string }>()
    for (const r of q.results ?? []) recent.add(r.uid)
  }
  const cur = (await c.db.prepare("SELECT currency FROM residences WHERE id = ?").bind(rid).first<{ currency: string | null }>())?.currency ?? "MAD"
  const stmts: D1StatementLike[] = []
  let skipped = 0
  for (const [mid, v] of perMember) {
    const uid = uidOf.get(mid)
    if (!uid) { noAccount += 1; continue }
    if (recent.has(uid)) { skipped += 1; continue }
    stmts.push(...notifyStatements(c.db, [uid], { kind: "syndic_reminder", title: "Payment reminder", body: `${v.invoices} overdue invoice(s): ${(v.due / 100).toFixed(2)} ${cur}`, link: link(rid, "invoices") }))
  }
  for (let i = 0; i < stmts.length; i += 50) await c.db.batch(stmts.slice(i, i + 50))
  return { sent: stmts.length, skipped_recent: skipped, no_account: noAccount }
})

const EXPORT_PAGE = 1000
const EXPORT_KINDS = ["lots", "invoices", "payments", "expenses", "incomes"] as const
// Plain rows for a spreadsheet (CSV built in the browser). Paged so a 1000-lot residence never hits the DB row limit.
add("GET", "/residences/:rid/export", async (c) => {
  const { rid } = await need(c, true)
  const kind = reqEnum(c.q.get("kind"), "kind", EXPORT_KINDS)
  const offset = optInt(c.q.get("offset") ? Number(c.q.get("offset")) : undefined, "offset", 0, 1_000_000, 0)
  const sql: Record<(typeof EXPORT_KINDS)[number], string> = {
    lots: `SELECT COALESCE(b.name, '') AS building, u.number AS lot, u.floor, u.kind, u.surface_m2 AS surface, u.tantiemes, u.common AS own_by_residence, u.rent, COALESCE(mm.full_name, '') AS owner, COALESCE(mm.phone, '') AS phone, COALESCE(u.occupant_name, '') AS occupant
           FROM units u LEFT JOIN buildings b ON b.id = u.building_id LEFT JOIN syndic_members mm ON mm.id = u.owner_member_id WHERE u.residence_id = ? ORDER BY b.name, u.floor, u.number`,
    invoices: `SELECT i.number AS invoice, k.title AS call, COALESCE(b.name, '') AS building, u.number AS lot, COALESCE(mm.full_name, '') AS owner, i.amount, i.paid, i.amount - i.paid AS balance, i.status, i.due_date
           FROM invoices i JOIN units u ON u.id = i.unit_id JOIN charge_calls k ON k.id = i.call_id LEFT JOIN buildings b ON b.id = u.building_id LEFT JOIN syndic_members mm ON mm.id = COALESCE(i.member_id, u.owner_member_id)
           WHERE i.residence_id = ? ORDER BY k.seq, b.name, u.number`,
    payments: `SELECT p.receipt_number AS receipt, p.paid_at, i.number AS invoice, COALESCE(b.name, '') AS building, u.number AS lot, p.amount, p.method, COALESCE(p.reference, '') AS reference
           FROM syndic_payments p JOIN invoices i ON i.id = p.invoice_id JOIN units u ON u.id = i.unit_id LEFT JOIN buildings b ON b.id = u.building_id WHERE p.residence_id = ? ORDER BY p.paid_at, p.receipt_number`,
    expenses: `SELECT spent_at, category, label, COALESCE(supplier, '') AS supplier, amount FROM expenses WHERE residence_id = ? ORDER BY spent_at, created_at`,
    incomes: `SELECT received_at, label, COALESCE(period, '') AS period, amount FROM syndic_incomes WHERE residence_id = ? ORDER BY received_at, created_at`,
  }
  const rows = await c.db.prepare(`${sql[kind]} LIMIT ${EXPORT_PAGE + 1} OFFSET ${offset}`).bind(rid).all<Row>()
  const list = rows.results ?? []
  const more = list.length > EXPORT_PAGE
  return { kind, rows: more ? list.slice(0, EXPORT_PAGE) : list, next: more ? offset + EXPORT_PAGE : null }
})

// Figures of one month for the monthly PDF report, with a per-building breakdown.
add("GET", "/residences/:rid/report", async (c) => {
  const { rid } = await need(c, true)
  const month = optPeriod(c.q.get("month")) ?? today().slice(0, 7)
  const from = `${month}-01`
  const to = `${month}-31`
  const res = await c.db.prepare("SELECT name, currency FROM residences WHERE id = ?").bind(rid).first<{ name: string; currency: string | null }>()
  const one = async (sql: string, ...v: unknown[]) => (await c.db.prepare(sql).bind(...v).first<{ n: number }>())?.n ?? 0
  const invoiced = await one("SELECT COALESCE(SUM(amount),0) AS n FROM invoices WHERE residence_id = ? AND status <> 'cancelled' AND substr(created_at,1,7) = ?", rid, month)
  const collected = await one("SELECT COALESCE(SUM(amount),0) AS n FROM syndic_payments WHERE residence_id = ? AND paid_at BETWEEN ? AND ?", rid, from, to)
  const expenses = await one("SELECT COALESCE(SUM(amount),0) AS n FROM expenses WHERE residence_id = ? AND spent_at BETWEEN ? AND ?", rid, from, to)
  const otherIncome = await one("SELECT COALESCE(SUM(amount),0) AS n FROM syndic_incomes WHERE residence_id = ? AND received_at BETWEEN ? AND ?", rid, from, to)
  const cats = await c.db.prepare("SELECT category, SUM(amount) AS amount FROM expenses WHERE residence_id = ? AND spent_at BETWEEN ? AND ? GROUP BY category ORDER BY amount DESC").bind(rid, from, to).all<Row>()
  const lots = await one("SELECT COUNT(*) AS n FROM units WHERE residence_id = ? AND common = 0", rid)
  const endDay = to < today() ? to : today()
  const byB = await c.db
    .prepare(
      `SELECT COALESCE(b.name, '') AS building, COUNT(DISTINCT u.id) AS lots,
              COALESCE(SUM(CASE WHEN substr(i.created_at,1,7) = ?2 THEN i.amount ELSE 0 END), 0) AS invoiced,
              COALESCE(SUM(CASE WHEN i.status IN ('unpaid','partial') AND i.due_date < ?3 THEN i.amount - i.paid ELSE 0 END), 0) AS overdue
       FROM units u LEFT JOIN buildings b ON b.id = u.building_id LEFT JOIN invoices i ON i.unit_id = u.id AND i.status <> 'cancelled'
       WHERE u.residence_id = ?1 AND u.common = 0 GROUP BY b.id ORDER BY b.name LIMIT 200`,
    )
    .bind(rid, month, endDay)
    .all<Row>()
  const paidByB = await c.db
    .prepare(
      `SELECT COALESCE(b.name, '') AS building, COALESCE(SUM(p.amount), 0) AS collected
       FROM syndic_payments p JOIN invoices i ON i.id = p.invoice_id JOIN units u ON u.id = i.unit_id LEFT JOIN buildings b ON b.id = u.building_id
       WHERE p.residence_id = ? AND p.paid_at BETWEEN ? AND ? GROUP BY b.id`,
    )
    .bind(rid, from, to)
    .all<{ building: string; collected: number }>()
  const paidMap = new Map((paidByB.results ?? []).map((r) => [r.building, r.collected]))
  const buildings = (byB.results ?? []).map((r) => ({ ...r, collected: paidMap.get(String(r.building)) ?? 0 }))
  const overdueTotal = buildings.reduce((a, r) => a + Number(r.overdue), 0)
  const top = await loadArrears(c, rid, { building: null, minDays: 0 })
  return {
    residence: res?.name ?? "", currency: res?.currency ?? "MAD", month, lots,
    invoiced, collected, expenses, other_income: otherIncome, net: collected + otherIncome - expenses,
    overdue_total: overdueTotal, categories: cats.results ?? [], buildings,
    top_debtors: top.slice(0, 10).map((r) => ({ number: r.number, building: r.building_name ?? "", owner: r.owner_name ?? "", due: r.due, days_late: r.days_late })),
  }
})

// Who did what: visible to the whole bureau (read-only for everybody).
add("GET", "/residences/:rid/audit", async (c) => {
  const { rid } = await need(c, true)
  const offset = optInt(c.q.get("offset") ? Number(c.q.get("offset")) : undefined, "offset", 0, 1_000_000, 0)
  const rows = await c.db
    .prepare("SELECT id, actor_name, action, detail, created_at FROM syndic_audit WHERE residence_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 101 OFFSET ?")
    .bind(rid, offset)
    .all<Row>()
  const list = rows.results ?? []
  return { entries: list.slice(0, 100), more: list.length > 100, next: offset + 100 }
})

// ── suppliers (private list of the residence's service providers) ─────────

const TRADES = ["plumber", "electrician", "elevator", "cleaning", "gardening", "security", "locksmith", "painter", "lawyer", "insurance", "other"] as const

add("GET", "/residences/:rid/suppliers", async (c) => {
  const { rid } = await need(c, true)
  const rows = await c.db
    .prepare("SELECT id, name, trade, phone, whatsapp, email, notes, created_at FROM syndic_suppliers WHERE residence_id = ? ORDER BY lower(name) LIMIT 300")
    .bind(rid)
    .all<Row>()
  return { suppliers: rows.results ?? [] }
})
add("POST", "/residences/:rid/suppliers", async (c) => {
  const { rid } = await need(c, true)
  await capCount(c, "syndic_suppliers", rid, LIMITS.suppliers)
  const id = crypto.randomUUID()
  await c.db
    .prepare("INSERT INTO syndic_suppliers (id, residence_id, name, trade, phone, whatsapp, email, notes, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, rid, reqStr(c.body.name, "name", 120), optEnum(c.body.trade, "trade", TRADES, "other"), optStr(c.body.phone, "phone", 40), optStr(c.body.whatsapp, "whatsapp", 40), optStr(c.body.email, "email", 120), optStr(c.body.notes, "notes", 500), c.user.uid)
    .run()
  return { supplier: { id } }
}, 201)
add("PATCH", "/residences/:rid/suppliers/:sid", async (c) => {
  const { rid } = await need(c, true)
  const sid = reqId(c.p.sid, "supplier")
  const sets: string[] = []
  const vals: unknown[] = []
  if (c.body.name !== undefined) { sets.push("name = ?"); vals.push(reqStr(c.body.name, "name", 120)) }
  if (c.body.trade !== undefined) { sets.push("trade = ?"); vals.push(reqEnum(c.body.trade, "trade", TRADES)) }
  for (const k of ["phone", "whatsapp"] as const) if (c.body[k] !== undefined) { sets.push(`${k} = ?`); vals.push(optStr(c.body[k], k, 40)) }
  if (c.body.email !== undefined) { sets.push("email = ?"); vals.push(optStr(c.body.email, "email", 120)) }
  if (c.body.notes !== undefined) { sets.push("notes = ?"); vals.push(optStr(c.body.notes, "notes", 500)) }
  if (!sets.length) throw new HttpError(400, "Nothing to update")
  const own = await c.db.prepare("SELECT 1 AS ok FROM syndic_suppliers WHERE id = ? AND residence_id = ?").bind(sid, rid).first()
  if (!own) throw new HttpError(404, "Supplier not found")
  await c.db.prepare(`UPDATE syndic_suppliers SET ${sets.join(", ")} WHERE id = ? AND residence_id = ?`).bind(...vals, sid, rid).run()
  return { ok: true }
})
add("DELETE", "/residences/:rid/suppliers/:sid", async (c) => {
  const { rid } = await need(c, true)
  await c.db.prepare("DELETE FROM syndic_suppliers WHERE id = ? AND residence_id = ?").bind(reqId(c.p.sid, "supplier"), rid).run()
  return { ok: true }
})

// ── summary ────────────────────────────────────────────────────────────────

add("GET", "/residences/:rid/summary", async (c) => {
  const { rid, m } = await need(c)
  const mine = m.role !== "manager"
  const filter = mine ? "AND (i.member_id = ?3 OR u.owner_member_id = ?3)" : ""
  const agg = await c.db
    .prepare(
      `SELECT COALESCE(SUM(i.amount), 0) AS invoiced, COALESCE(SUM(i.paid), 0) AS collected,
              COALESCE(SUM(CASE WHEN i.due_date < ?2 AND i.status IN ('unpaid','partial') THEN i.amount - i.paid ELSE 0 END), 0) AS overdue,
              COUNT(CASE WHEN i.status IN ('unpaid','partial') THEN 1 END) AS open_count
       FROM invoices i JOIN units u ON u.id = i.unit_id WHERE i.residence_id = ?1 AND i.status <> 'cancelled' ${filter}`,
    )
    .bind(...(mine ? [rid, today(), m.id] : [rid, today()]))
    .first<Row>()
  const exp = await c.db.prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM expenses WHERE residence_id = ?").bind(rid).first<{ total: number }>()
  const tant = await c.db.prepare("SELECT COALESCE(SUM(tantiemes), 0) AS total FROM units WHERE residence_id = ? AND common = 0").bind(rid).first<{ total: number }>()
  const inc = await c.db.prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM syndic_incomes WHERE residence_id = ?").bind(rid).first<{ total: number }>()
  const arrears = mine
    ? []
    : ((
        await c.db
          .prepare(
            `SELECT u.number, mm.full_name AS owner_name, SUM(i.amount - i.paid) AS due FROM invoices i JOIN units u ON u.id = i.unit_id LEFT JOIN syndic_members mm ON mm.id = u.owner_member_id
             WHERE i.residence_id = ? AND i.status IN ('unpaid','partial') GROUP BY u.id HAVING due > 0 ORDER BY due DESC LIMIT 10`,
          )
          .bind(rid)
          .all<Row>()
      ).results ?? [])
  const invoiced = Number(agg?.invoiced ?? 0)
  const collected = Number(agg?.collected ?? 0)
  return {
    role: m.role,
    invoiced,
    collected,
    outstanding: invoiced - collected,
    overdue: Number(agg?.overdue ?? 0),
    open_count: Number(agg?.open_count ?? 0),
    expenses_total: exp?.total ?? 0,
    other_income_total: mine ? 0 : inc?.total ?? 0,
    balance: collected + (mine ? 0 : inc?.total ?? 0) - (exp?.total ?? 0),
    tantiemes_total: tant?.total ?? 0,
    arrears,
  }
})

// ── dispatcher ─────────────────────────────────────────────────────────────

export async function handleSyndic(request: Request): Promise<Response> {
  try {
    const url = new URL(request.url)
    const path = (url.pathname.replace(/^\/api\/syndic/, "").replace(/\/+$/, "") || "/")
    const method = request.method.toUpperCase()
    const found = routes.find((r) => r.method === method && r.re.test(path))
    if (!found) throw new HttpError(404, "Not found")
    const match = found.re.exec(path)!
    const p: Record<string, string> = {}
    found.keys.forEach((k, i) => (p[k] = decodeURIComponent(match[i + 1])))

    const user = await requireUser(request)
    const body = method === "POST" || method === "PATCH" ? await readJson(request) : {}
    const ctx: Ctx = { db: getDb(), user, body, p, q: url.searchParams }
    // Writes inside a residence need an active subscription (trial or paid). Reads, renewal and deletion stay open.
    const isWrite = method !== "GET"
    const exempt = /\/subscription$/.test(path) || (method === "DELETE" && /^\/residences\/[^/]+$/.test(path))
    let auditRule: AuditRule | undefined
    let before = ""
    if (isWrite && p.rid) {
      const m = await membership(ctx, p.rid)
      if (m) {
        ctx.title = m.title
        ctx.actor = m.name
        checkBureauWrite(m.role, m.title, method, path)
        if (!exempt) await requireActive(ctx, p.rid)
        if (m.role === "manager") {
          auditRule = AUDIT_RULES.find((r) => r.m === method && r.re.test(path))
          if (auditRule?.pre) before = await auditRule.pre(ctx).catch(() => "")
        }
      }
    }
    const data = await found.h(ctx)
    if (auditRule && p.rid) {
      const extra = auditRule.detail ? auditRule.detail(ctx, data) : ""
      if (extra !== null) await writeAudit(ctx, p.rid, auditRule.action, [before, extra].filter(Boolean).join(" · "))
    }
    return NextResponse.json({ success: true, ...data }, { status: found.status, headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    return errorResponse(error)
  }
}

export { notifyStatements }
