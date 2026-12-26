import { HttpError } from "@/lib/server/errors"
import { requireRentals } from "@/lib/server/plans"
import { route, type Ctx, type Route, type Row } from "@/lib/server/phase4"
import { optStr, reqDate, reqEnum, reqId, reqInt, reqMoney } from "@/lib/server/validate"

export const EXPENSE_CATEGORIES = ["maintenance", "works", "taxes", "insurance", "utilities", "fees", "other"] as const
const CURRENCIES = ["MAD", "EUR", "USD"] as const
const MAX_EXPENSES_PER_PROPERTY = 500

async function ownProperty(c: Ctx, id: string): Promise<Row> {
  const p = await c.db.prepare("SELECT * FROM rental_properties WHERE id = ? AND owner_uid = ?").bind(id, c.user.uid).first<Row>()
  if (!p) throw new HttpError(404, "Property not found")
  return p
}
const yearArg = (c: Ctx) => reqInt(c.q.get("year") ?? String(new Date().getUTCFullYear()), "year", 2000, 2100)

// Called when a property is deleted.
export async function removeExpenses(db: Ctx["db"], propertyId: string) {
  await db.prepare("DELETE FROM rental_expenses WHERE property_id = ?").bind(propertyId).run()
}

interface Bucket { income: number; expenses: number }
const emptyMonths = () => Array.from({ length: 12 }, () => ({ income: 0, expenses: 0 }) as Bucket)

export const statsRoutes: Route[] = [
  route("GET", "/properties/:id/expenses", 200, async (c) => {
    const p = await ownProperty(c, reqId(c.p.id, "id"))
    const year = yearArg(c)
    const items = (await c.db.prepare("SELECT id, amount_cents, currency, category, spent_at, note FROM rental_expenses WHERE property_id = ? AND spent_at LIKE ? ORDER BY spent_at DESC, created_at DESC").bind(p.id, `${year}-%`).all<Row>()).results ?? []
    const totals: Record<string, number> = {}
    for (const e of items) totals[e.currency] = (totals[e.currency] ?? 0) + e.amount_cents
    return { year, items, totals }
  }),

  route("POST", "/properties/:id/expenses", 201, async (c) => {
    await requireRentals(c)
    const p = await ownProperty(c, reqId(c.p.id, "id"))
    const amount = reqMoney(c.body.amount, "amount")
    const currency = reqEnum(c.body.currency ?? "MAD", "currency", CURRENCIES)
    const category = reqEnum(c.body.category, "category", EXPENSE_CATEGORIES)
    const spent = reqDate(c.body.spent_at, "spent_at")
    const n = await c.db.prepare("SELECT COUNT(*) AS n FROM rental_expenses WHERE property_id = ?").bind(p.id).first<{ n: number }>()
    if ((n?.n ?? 0) >= MAX_EXPENSES_PER_PROPERTY) throw new HttpError(429, `Limit of ${MAX_EXPENSES_PER_PROPERTY} expenses reached`)
    const id = crypto.randomUUID()
    await c.db.prepare("INSERT INTO rental_expenses (id, owner_uid, property_id, amount_cents, currency, category, spent_at, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(id, c.user.uid, p.id, amount, currency, category, spent, optStr(c.body.note, "note", 200)).run()
    return { id }
  }),

  route("DELETE", "/expenses/:id", 200, async (c) => {
    const id = reqId(c.p.id, "id")
    const e = await c.db.prepare("SELECT id FROM rental_expenses WHERE id = ? AND owner_uid = ?").bind(id, c.user.uid).first<Row>()
    if (!e) throw new HttpError(404, "Expense not found")
    await c.db.prepare("DELETE FROM rental_expenses WHERE id = ?").bind(id).run()
    return { ok: true }
  }),

  // Owner statistics for one calendar year. Money is never converted between currencies: one block per currency.
  route("GET", "/stats", 200, async (c) => {
    const year = yearArg(c)
    const props = (await c.db.prepare("SELECT id, name, kind FROM rental_properties WHERE owner_uid = ? ORDER BY created_at").bind(c.user.uid).all<Row>()).results ?? []
    const leases = (await c.db.prepare("SELECT id, property_id, currency, status FROM rental_leases WHERE owner_uid = ?").bind(c.user.uid).all<Row>()).results ?? []
    const pays = (await c.db.prepare("SELECT p.lease_id, p.amount_cents, p.paid_at FROM rental_payments p WHERE p.owner_uid = ? AND p.paid_at LIKE ?").bind(c.user.uid, `${year}-%`).all<Row>()).results ?? []
    const exps = (await c.db.prepare("SELECT property_id, amount_cents, currency, category, spent_at FROM rental_expenses WHERE owner_uid = ? AND spent_at LIKE ?").bind(c.user.uid, `${year}-%`).all<Row>()).results ?? []
    const leaseMap = new Map(leases.map((l) => [l.id as string, l]))
    type Cur = { months: Bucket[]; props: Map<string, Bucket>; cats: Map<string, number>; income: number; expenses: number }
    const cur = new Map<string, Cur>()
    const get = (k: string): Cur => { let x = cur.get(k); if (!x) { x = { months: emptyMonths(), props: new Map(), cats: new Map(), income: 0, expenses: 0 }; cur.set(k, x) } return x }
    const pb = (x: Cur, id: string) => { let b = x.props.get(id); if (!b) { b = { income: 0, expenses: 0 }; x.props.set(id, b) } return b }
    for (const p of pays) {
      const l = leaseMap.get(p.lease_id); if (!l) continue
      const x = get(l.currency), m = Number(String(p.paid_at).slice(5, 7)) - 1
      x.months[m].income += p.amount_cents; x.income += p.amount_cents; pb(x, l.property_id).income += p.amount_cents
    }
    for (const e of exps) {
      const x = get(e.currency), m = Number(String(e.spent_at).slice(5, 7)) - 1
      x.months[m].expenses += e.amount_cents; x.expenses += e.amount_cents; pb(x, e.property_id).expenses += e.amount_cents
      x.cats.set(e.category, (x.cats.get(e.category) ?? 0) + e.amount_cents)
    }
    const names = new Map(props.map((p) => [p.id as string, p.name as string]))
    const currencies = [...cur.entries()].map(([currency, x]) => ({
      currency, income_cents: x.income, expenses_cents: x.expenses, net_cents: x.income - x.expenses,
      months: x.months.map((b, i) => ({ month: i + 1, income_cents: b.income, expenses_cents: b.expenses, net_cents: b.income - b.expenses })),
      categories: [...x.cats.entries()].map(([category, cents]) => ({ category, cents })).sort((a, b) => b.cents - a.cents),
      properties: [...x.props.entries()].map(([id, b]) => ({ id, name: names.get(id) ?? "—", income_cents: b.income, expenses_cents: b.expenses, net_cents: b.income - b.expenses })).sort((a, b) => b.net_cents - a.net_cents),
    }))
    const occupied = new Set(leases.filter((l) => l.status === "active").map((l) => l.property_id as string))
    return {
      year, landlord: c.user.username, currencies,
      occupancy: { total: props.length, occupied: props.filter((p) => occupied.has(p.id)).length, vacant: props.filter((p) => !occupied.has(p.id)).map((p) => ({ id: p.id, name: p.name })) },
    }
  }),
]
