// Single source of truth for prices, tiers and free thresholds. Amounts are always decided here, never by the browser.
export type PlanKey = "rentals" | "procedures" | "storage"

export const GRACE_DAYS = 30
export const FREE_PROCEDURES = 5
export const FREE_STORAGE_BYTES = 50 * 1024 * 1024
export const EXTRA_STORAGE_BYTES = 500 * 1024 * 1024

// caps[i] = capacity of tier i+1 (rentals: properties, procedures: active files, storage: unused).
export const PLAN_DEFS: Record<PlanKey, { caps: number[]; m1: number[]; m12: number[] }> = {
  rentals: { caps: [3, 10, 30], m1: [1, 2, 4], m12: [10, 20, 40] },
  procedures: { caps: [30], m1: [1], m12: [10] },
  storage: { caps: [1], m1: [1], m12: [10] },
}

// Syndic: tier by number of billed lots (lots owned by the residence itself never count) of the residence.
export const SYNDIC_TIERS = [
  { max: 10, m1: 1, m12: 10 },
  { max: 30, m1: 2, m12: 20 },
  { max: 60, m1: 3, m12: 30 },
  { max: 120, m1: 5, m12: 50 },
  { max: 250, m1: 8, m12: 80 },
  { max: 500, m1: 12, m12: 120 },
  { max: 1000, m1: 18, m12: 180 },
]

export const planServiceId = (plan: PlanKey, tier: number, months: 1 | 12) => `plan-${plan}-t${tier}-${months}m`
export const syndicServiceId = (tier: number, months: 1 | 12) => `syndic-t${tier}-${months}m`

export function tierFor(plan: PlanKey, count: number): number {
  const caps = PLAN_DEFS[plan].caps
  const i = caps.findIndex((c) => count <= c)
  return i === -1 ? caps.length : i + 1
}
export function syndicTierFor(units: number): number {
  const i = SYNDIC_TIERS.findIndex((t) => units <= t.max)
  return i === -1 ? SYNDIC_TIERS.length : i + 1
}

export function allPlanPrices(): Record<string, number> {
  const out: Record<string, number> = {}
  for (const plan of Object.keys(PLAN_DEFS) as PlanKey[]) {
    const d = PLAN_DEFS[plan]
    d.caps.forEach((_c, i) => {
      out[planServiceId(plan, i + 1, 1)] = d.m1[i]
      out[planServiceId(plan, i + 1, 12)] = d.m12[i]
    })
  }
  SYNDIC_TIERS.forEach((t, i) => {
    out[syndicServiceId(i + 1, 1)] = t.m1
    out[syndicServiceId(i + 1, 12)] = t.m12
  })
  return out
}
