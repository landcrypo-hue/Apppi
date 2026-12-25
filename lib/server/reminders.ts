import type { D1DatabaseLike } from "@/lib/server/cloudflare"
import { HttpError } from "@/lib/server/errors"
import { buildSchedule, paidMap } from "@/lib/server/rentals"
import { dispatch, route, type Route, type Row } from "@/lib/server/phase4"
import { reqDate, reqEnum, reqId, reqInt, reqStr } from "@/lib/server/validate"

// Reminders are computed on the fly from the user's own data (no cron needed).
// Each reminder has a stable `key` so the user can snooze it.

export type Severity = "urgent" | "soon" | "info"
export interface Reminder {
  key: string
  code: string
  severity: Severity
  date: string | null
  params: Record<string, string | number>
  link: string
}

const MAX_ITEMS = 40
const MAX_EXPIRIES = 50
const DAY = 86_400_000
const isoDay = (d: Date) => d.toISOString().slice(0, 10)
const addDays = (s: string, n: number) => isoDay(new Date(Date.parse(s + "T00:00:00Z") + n * DAY))
const diffDays = (a: string, b: string) => Math.round((Date.parse(a.slice(0, 10) + "T00:00:00Z") - Date.parse(b.slice(0, 10) + "T00:00:00Z")) / DAY)
const RANK: Record<Severity, number> = { urgent: 0, soon: 1, info: 2 }
const ME = (a: number, b: number) => `(m.uid = ?${a} OR (m.uid IS NULL AND m.pi_username IS NOT NULL AND lower(m.pi_username) = lower(?${b})))`

export async function computeReminders(db: D1DatabaseLike, uid: string, username: string, today = isoDay(new Date())): Promise<Reminder[]> {
  const out: Reminder[] = []
  const push = (r: Reminder) => out.push(r)

  // ── Locations: late rent, rent due soon, lease end ──
  const leases = (await db.prepare("SELECT * FROM rental_leases WHERE owner_uid = ? AND status = 'active'").bind(uid).all<Row>()).results ?? []
  if (leases.length) {
    const pm = await paidMap(db, leases.map((l) => l.id))
    for (const l of leases) {
      const link = `/services/rentals?lease=${l.id}`
      const sched = buildSchedule(l, pm.get(l.id) ?? new Map(), today)
      const over = sched.filter((s) => s.status === "overdue")
      if (over.length) {
        const cents = over.reduce((a, s) => a + (s.due_cents - s.paid_cents), 0)
        push({ key: `rent_late:${l.id}`, code: "rent_late", severity: "urgent", date: over[0].due_date, link, params: { tenant: l.tenant_name, n: over.length, cents, cur: l.currency, phone: l.tenant_phone ?? "" } })
      }
      const next = sched.find((s) => (s.status === "upcoming" || s.status === "partial") && s.due_date >= today && diffDays(s.due_date, today) <= 3)
      if (next && next.due_cents > next.paid_cents) {
        push({ key: `rent_due:${l.id}:${next.period}`, code: "rent_due", severity: "soon", date: next.due_date, link, params: { tenant: l.tenant_name, days: diffDays(next.due_date, today), cents: next.due_cents - next.paid_cents, cur: l.currency } })
      }
      if (l.end_date) {
        const d = diffDays(l.end_date, today)
        if (d < 0) push({ key: `lease_ended:${l.id}`, code: "lease_ended", severity: "soon", date: l.end_date, link, params: { tenant: l.tenant_name } })
        else if (d <= 60) push({ key: `lease_end:${l.id}`, code: "lease_end", severity: d <= 15 ? "soon" : "info", date: l.end_date, link, params: { tenant: l.tenant_name, days: d } })
      }
    }
  }

  // ── Dossiers ──
  const procs = (await db.prepare("SELECT id, title, due_date FROM procedures WHERE uid = ? AND status != 'done' AND due_date IS NOT NULL AND due_date <= ? ORDER BY due_date LIMIT 20").bind(uid, addDays(today, 7)).all<Row>()).results ?? []
  for (const p of procs) {
    const d = diffDays(p.due_date, today)
    if (d < 0) push({ key: `proc:${p.id}`, code: "proc_overdue", severity: "urgent", date: p.due_date, link: "/services/documents", params: { title: p.title, days: -d } })
    else push({ key: `proc:${p.id}`, code: "proc_due", severity: d <= 2 ? "urgent" : "soon", date: p.due_date, link: "/services/documents", params: { title: p.title, days: d } })
  }

  // ── Syndic: my unpaid charges (as owner), overdue charges (as manager), meetings, subscription ──
  const mine = (
    await db
      .prepare(
        `SELECT r.id AS rid, r.name, r.currency AS cur, COUNT(*) AS n, SUM(i.amount - i.paid) AS cents, MIN(i.due_date) AS first_due
         FROM invoices i JOIN syndic_members m ON m.id = i.member_id JOIN residences r ON r.id = i.residence_id
         WHERE ${ME(1, 2)} AND i.status IN ('unpaid','partial') AND i.due_date <= ?3
         GROUP BY r.id ORDER BY first_due LIMIT 10`,
      )
      .bind(uid, username, addDays(today, 5))
      .all<Row>()
  ).results ?? []
  for (const r of mine) {
    const late = r.first_due < today
    push({ key: `inv_mine:${r.rid}`, code: late ? "syndic_due_late" : "syndic_due", severity: late ? "urgent" : "soon", date: r.first_due, link: `/services/syndic/${r.rid}?tab=invoices`, params: { name: r.name, n: r.n, cents: r.cents, cur: r.cur } })
  }
  const mgr = (
    await db
      .prepare(
        `SELECT r.id AS rid, r.name, r.currency AS cur, COUNT(*) AS n, SUM(i.amount - i.paid) AS cents, MIN(i.due_date) AS first_due
         FROM invoices i JOIN residences r ON r.id = i.residence_id
         WHERE i.status IN ('unpaid','partial') AND i.due_date < ?3
           AND EXISTS (SELECT 1 FROM syndic_members m WHERE m.residence_id = r.id AND m.role = 'manager' AND ${ME(1, 2)})
         GROUP BY r.id ORDER BY first_due LIMIT 10`,
      )
      .bind(uid, username, today)
      .all<Row>()
  ).results ?? []
  for (const r of mgr) push({ key: `inv_mgr:${r.rid}`, code: "syndic_unpaid_mgr", severity: "soon", date: r.first_due, link: `/services/syndic/${r.rid}?tab=invoices`, params: { name: r.name, n: r.n, cents: r.cents, cur: r.cur } })

  const meets = (
    await db
      .prepare(
        `SELECT mt.id, mt.title, mt.held_at, r.id AS rid, r.name FROM meetings mt JOIN residences r ON r.id = mt.residence_id
         WHERE substr(mt.held_at, 1, 10) BETWEEN ?3 AND ?4
           AND EXISTS (SELECT 1 FROM syndic_members m WHERE m.residence_id = r.id AND ${ME(1, 2)})
         ORDER BY mt.held_at LIMIT 5`,
      )
      .bind(uid, username, today, addDays(today, 3))
      .all<Row>()
  ).results ?? []
  for (const m of meets) push({ key: `meet:${m.id}`, code: "meeting_soon", severity: "soon", date: m.held_at.slice(0, 10), link: `/services/syndic/${m.rid}?tab=news`, params: { title: m.title, name: m.name, when: String(m.held_at).replace("T", " ").slice(0, 16) } })

  const subs = (
    await db
      .prepare(
        `SELECT r.id AS rid, r.name, MAX(substr(datetime(r.created_at, '+30 days'), 1, 10), COALESCE(substr(s.active_until, 1, 10), '')) AS until
         FROM residences r LEFT JOIN syndic_subscriptions s ON s.residence_id = r.id
         WHERE EXISTS (SELECT 1 FROM syndic_members m WHERE m.residence_id = r.id AND m.role = 'manager' AND ${ME(1, 2)}) LIMIT 20`,
      )
      .bind(uid, username)
      .all<Row>()
  ).results ?? []
  for (const r of subs) {
    const d = diffDays(r.until, today)
    const link = `/services/syndic/${r.rid}`
    if (d < 0 && d >= -30) push({ key: `syn_exp:${r.rid}`, code: "syndic_expired", severity: "urgent", date: r.until, link, params: { name: r.name } })
    else if (d >= 0 && d <= 7) push({ key: `syn_end:${r.rid}`, code: "syndic_ending", severity: "soon", date: r.until, link, params: { name: r.name, days: d } })
  }

  // ── Plans (abonnements) ──
  const PLAN_LINK: Record<string, string> = { rentals: "/services/rentals", procedures: "/services/documents", storage: "/profile" }
  const plans = (await db.prepare("SELECT plan, substr(ends_at, 1, 10) AS ends FROM plan_subscriptions WHERE uid = ?").bind(uid).all<Row>()).results ?? []
  const active = new Set<string>()
  for (const p of plans) {
    const d = diffDays(p.ends, today)
    if (d >= 0) active.add(p.plan)
    if (d >= 0 && d <= 7) push({ key: `plan_end:${p.plan}`, code: "plan_ending", severity: "soon", date: p.ends, link: PLAN_LINK[p.plan] ?? "/", params: { plan: p.plan, days: d } })
    else if (d < 0 && d >= -14) push({ key: `plan_exp:${p.plan}`, code: "plan_expired", severity: "soon", date: p.ends, link: PLAN_LINK[p.plan] ?? "/", params: { plan: p.plan } })
  }
  const graces = (await db.prepare("SELECT plan, substr(ends_at, 1, 10) AS ends FROM plan_grace WHERE uid = ?").bind(uid).all<Row>()).results ?? []
  for (const g of graces) {
    const d = diffDays(g.ends, today)
    if (!active.has(g.plan) && d >= 0 && d <= 7) push({ key: `grace_end:${g.plan}`, code: "grace_ending", severity: "soon", date: g.ends, link: PLAN_LINK[g.plan] ?? "/", params: { plan: g.plan, days: d } })
  }

  // ── Echeances de documents (saisies par l'utilisateur) ──
  const exp = (await db.prepare("SELECT id, label, expires_on, remind_days FROM doc_expiries WHERE uid = ? ORDER BY expires_on LIMIT ?").bind(uid, MAX_EXPIRIES).all<Row>()).results ?? []
  for (const e of exp) {
    const d = diffDays(e.expires_on, today)
    if (d < 0) push({ key: `doc:${e.id}`, code: "doc_expired", severity: "urgent", date: e.expires_on, link: "/notifications", params: { label: e.label, days: -d } })
    else if (d <= e.remind_days) push({ key: `doc:${e.id}`, code: "doc_expiring", severity: d <= 7 ? "urgent" : "soon", date: e.expires_on, link: "/notifications", params: { label: e.label, days: d } })
  }

  // ── Snoozes ──
  await db.prepare("DELETE FROM reminder_snoozes WHERE uid = ? AND until < ?").bind(uid, today).run()
  const sn = (await db.prepare("SELECT key FROM reminder_snoozes WHERE uid = ? AND until >= ?").bind(uid, today).all<{ key: string }>()).results ?? []
  const hidden = new Set(sn.map((x) => x.key))
  return out
    .filter((r) => !hidden.has(r.key))
    .sort((a, b) => RANK[a.severity] - RANK[b.severity] || String(a.date).localeCompare(String(b.date)))
    .slice(0, MAX_ITEMS)
}

const routes: Route[] = [
  route("GET", "/", 200, async (c) => {
    const items = await computeReminders(c.db, c.user.uid, c.user.username)
    return { items, todo: items.filter((i) => i.severity !== "info").length }
  }),
  route("POST", "/snooze", 200, async (c) => {
    const key = reqStr(c.body.key, "key", 120)
    const days = c.body.days === undefined ? 7 : reqInt(c.body.days, "days", 1, 30)
    const until = addDays(isoDay(new Date()), days)
    await c.db.prepare("INSERT INTO reminder_snoozes (uid, key, until) VALUES (?, ?, ?) ON CONFLICT(uid, key) DO UPDATE SET until = excluded.until").bind(c.user.uid, key, until).run()
    return { until }
  }),
  route("GET", "/expiries", 200, async (c) => {
    const r = await c.db.prepare("SELECT id, label, expires_on, remind_days FROM doc_expiries WHERE uid = ? ORDER BY expires_on").bind(c.user.uid).all<Row>()
    return { items: r.results ?? [] }
  }),
  route("POST", "/expiries", 201, async (c) => {
    const label = reqStr(c.body.label, "label", 80)
    const expires_on = reqDate(c.body.expires_on, "expires_on")
    const remind = c.body.remind_days === undefined ? 30 : reqEnum(String(c.body.remind_days), "remind_days", ["7", "14", "30", "60", "90"])
    const n = await c.db.prepare("SELECT COUNT(*) AS n FROM doc_expiries WHERE uid = ?").bind(c.user.uid).first<{ n: number }>()
    if ((n?.n ?? 0) >= MAX_EXPIRIES) throw new HttpError(429, `Limit of ${MAX_EXPIRIES} expiry dates reached`)
    const id = crypto.randomUUID()
    await c.db.prepare("INSERT INTO doc_expiries (id, uid, label, expires_on, remind_days) VALUES (?, ?, ?, ?, ?)").bind(id, c.user.uid, label, expires_on, Number(remind)).run()
    return { id }
  }),
  route("PATCH", "/expiries/:id", 200, async (c) => {
    const id = reqId(c.p.id, "id")
    const cur = await c.db.prepare("SELECT * FROM doc_expiries WHERE id = ? AND uid = ?").bind(id, c.user.uid).first<Row>()
    if (!cur) throw new HttpError(404, "Expiry not found")
    const label = c.body.label === undefined ? cur.label : reqStr(c.body.label, "label", 80)
    const expires_on = c.body.expires_on === undefined ? cur.expires_on : reqDate(c.body.expires_on, "expires_on")
    await c.db.prepare("UPDATE doc_expiries SET label = ?, expires_on = ? WHERE id = ?").bind(label, expires_on, id).run()
    await c.db.prepare("DELETE FROM reminder_snoozes WHERE uid = ? AND key = ?").bind(c.user.uid, `doc:${id}`).run()
    return { ok: true }
  }),
  route("DELETE", "/expiries/:id", 200, async (c) => {
    const id = reqId(c.p.id, "id")
    const cur = await c.db.prepare("SELECT 1 AS ok FROM doc_expiries WHERE id = ? AND uid = ?").bind(id, c.user.uid).first()
    if (!cur) throw new HttpError(404, "Expiry not found")
    await c.db.prepare("DELETE FROM doc_expiries WHERE id = ? AND uid = ?").bind(id, c.user.uid).run()
    await c.db.prepare("DELETE FROM reminder_snoozes WHERE uid = ? AND key = ?").bind(c.user.uid, `doc:${id}`).run()
    return { ok: true }
  }),
]

export const handleReminders = (request: Request) => dispatch(request, /^\/api\/reminders/, routes)
