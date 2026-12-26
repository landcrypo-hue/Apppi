import { HttpError } from "@/lib/server/errors"
import type { D1DatabaseLike } from "@/lib/server/cloudflare"
import type { Ctx, Row } from "@/lib/server/phase4"
import { peekCredits, rewardReferrer, useCreditsStatement } from "@/lib/server/referrals-core"
import { EXTRA_STORAGE_BYTES, FREE_PROCEDURES, FREE_STORAGE_BYTES, PLAN_DEFS, tierFor, planServiceId, type PlanKey } from "@/lib/server/plans-config"

export interface PlanState {
  plan: PlanKey
  active: boolean // a paid period is running
  tier: number
  endsAt: string | null
  graceEndsAt: string | null // existing accounts only
  grace: boolean // grace is running
  capacity: number // max items covered by the paid tier (0 if none)
  bonusMonths?: number // free referral months added by the last payment
}

export async function planState(db: D1DatabaseLike, uid: string, plan: PlanKey): Promise<PlanState> {
  const s = await db
    .prepare("SELECT tier, ends_at, ends_at > datetime('now') AS live FROM plan_subscriptions WHERE uid = ? AND plan = ?")
    .bind(uid, plan)
    .first<{ tier: number; ends_at: string; live: number }>()
  const g = await db
    .prepare("SELECT ends_at, ends_at > datetime('now') AS live FROM plan_grace WHERE uid = ? AND plan = ?")
    .bind(uid, plan)
    .first<{ ends_at: string; live: number }>()
  const active = !!s && !!s.live
  return {
    plan,
    active,
    tier: s?.tier ?? 0,
    endsAt: s?.ends_at ?? null,
    graceEndsAt: g?.ends_at ?? null,
    grace: !!g && !!g.live,
    capacity: active ? PLAN_DEFS[plan].caps[(s?.tier ?? 1) - 1] ?? 0 : 0,
  }
}

const need = (msg: string) => new HttpError(402, msg)

// Rentals: no free tier. Grace (existing accounts) or a paid period whose tier covers the number of properties.
export async function requireRentals(c: Ctx, opts: { newProperty?: boolean } = {}): Promise<void> {
  const st = await planState(c.db, c.user.uid, "rentals")
  if (st.grace) return
  if (!st.active) throw need("Subscription required: subscribe to Rentals to make changes")
  if (opts.newProperty) {
    const n = await c.db.prepare("SELECT COUNT(*) AS n FROM rental_properties WHERE owner_uid = ?").bind(c.user.uid).first<{ n: number }>()
    if ((n?.n ?? 0) + 1 > st.capacity) throw need("Plan limit reached: upgrade your Rentals plan to add more properties")
  }
}

export async function activeProcedures(db: D1DatabaseLike, uid: string): Promise<number> {
  const r = await db.prepare("SELECT COUNT(*) AS n FROM procedures WHERE uid = ? AND status != 'done'").bind(uid).first<{ n: number }>()
  return r?.n ?? 0
}

// Dossiers: FREE_PROCEDURES active files free; beyond that a paid period (up to the tier capacity) or grace.
export async function requireProcedureSlot(c: Ctx): Promise<void> {
  const n = await activeProcedures(c.db, c.user.uid)
  if (n < FREE_PROCEDURES) return
  const st = await planState(c.db, c.user.uid, "procedures")
  if (st.grace) return
  if (!st.active) throw need(`Free limit reached (${FREE_PROCEDURES} active files): subscribe to add more`)
  if (n + 1 > st.capacity) throw need("Plan limit reached: finish a file before adding another")
}

export async function storageQuota(db: D1DatabaseLike, uid: string): Promise<{ limit: number; used: number; paid: boolean; grace: boolean }> {
  const st = await planState(db, uid, "storage")
  const used = (await db.prepare("SELECT COALESCE(SUM(size), 0) AS total FROM files WHERE owner_uid = ?").bind(uid).first<{ total: number }>())?.total ?? 0
  const paid = st.active || st.grace
  return { limit: paid ? FREE_STORAGE_BYTES + EXTRA_STORAGE_BYTES : FREE_STORAGE_BYTES, used, paid: st.active, grace: st.grace }
}

export async function assertStorage(db: D1DatabaseLike, uid: string, add: number): Promise<void> {
  const q = await storageQuota(db, uid)
  if (q.used + add > q.limit) {
    const mb = Math.round(q.limit / 1048576)
    throw new HttpError(q.paid || q.grace ? 413 : 402, `Storage quota reached (${mb} MB)${q.paid || q.grace ? "" : ": subscribe to Extra storage for more"}`)
  }
}

export interface PlanOffer { id: string; tier: number; months: 1 | 12; price: number; capacity: number }
export function offersFor(plan: PlanKey, price: (id: string) => number, minTier: number): PlanOffer[] {
  const out: PlanOffer[] = []
  PLAN_DEFS[plan].caps.forEach((cap, i) => {
    if (i + 1 < minTier) return
    for (const m of [1, 12] as const) {
      const id = planServiceId(plan, i + 1, m)
      out.push({ id, tier: i + 1, months: m, price: price(id), capacity: cap })
    }
  })
  return out
}

export async function applyPlanPayment(c: Ctx, plan: PlanKey, pid: string, minTier: number): Promise<PlanState> {
  if (!pid) throw new HttpError(402, "Payment required")
  const pay = await c.db
    .prepare("SELECT service_id FROM payments WHERE payment_id = ? AND uid = ? AND status = 'completed'")
    .bind(pid, c.user.uid)
    .first<{ service_id: string }>()
  const m = pay && new RegExp(`^plan-${plan}-t(\\d+)-(1|12)m$`).exec(pay.service_id)
  if (!m) throw new HttpError(402, "No completed Pi payment found for this plan")
  const tier = Number(m[1])
  const months = Number(m[2])
  if (tier < minTier || tier > PLAN_DEFS[plan].caps.length) throw new HttpError(402, "This payment does not cover your current usage: choose a higher plan")
  const used = await c.db.prepare("SELECT 1 AS ok FROM plan_payments WHERE pi_payment_id = ?").bind(pid).first()
  if (used) throw new HttpError(409, "This payment was already applied")
  const cur = await planState(c.db, c.user.uid, plan)
  const base = cur.active && cur.endsAt ? cur.endsAt : (await c.db.prepare("SELECT datetime('now') AS n").first<{ n: string }>())!.n
  const bonus = await peekCredits(c.db, c.user.uid)
  const until = (await c.db.prepare(`SELECT datetime(?, '+${months + bonus} months') AS u`).bind(base).first<{ u: string }>())!.u
  await c.db.batch([
    ...(bonus > 0 ? [useCreditsStatement(c.db, c.user.uid, bonus)] : []),
    c.db.prepare("INSERT INTO plan_payments (pi_payment_id, uid, plan, tier, months) VALUES (?, ?, ?, ?, ?)").bind(pid, c.user.uid, plan, tier, months),
    c.db
      .prepare("INSERT INTO plan_subscriptions (uid, plan, tier, ends_at) VALUES (?, ?, ?, ?) ON CONFLICT(uid, plan) DO UPDATE SET tier = MAX(excluded.tier, CASE WHEN plan_subscriptions.ends_at > datetime('now') THEN plan_subscriptions.tier ELSE 0 END), ends_at = excluded.ends_at, updated_at = datetime('now')")
      .bind(c.user.uid, plan, tier, until),
  ])
  await rewardReferrer(c.db, c.user.uid)
  return { ...(await planState(c.db, c.user.uid, plan)), bonusMonths: bonus }
}

export async function minTierFor(c: Ctx, plan: PlanKey): Promise<number> {
  if (plan === "rentals") {
    const n = (await c.db.prepare("SELECT COUNT(*) AS n FROM rental_properties WHERE owner_uid = ?").bind(c.user.uid).first<{ n: number }>())?.n ?? 0
    return Math.max(1, tierFor("rentals", n))
  }
  if (plan === "procedures") return 1
  return 1
}

export type { Row }

export const PLAN_KEYS: PlanKey[] = ["rentals", "procedures", "storage"]
