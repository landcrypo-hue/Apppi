// Pure logic for generating the lots (units) of a large residence. No database access here.
export const LOT_KINDS = ["apartment", "shop", "parking", "cellar", "other"] as const
export type LotKind = (typeof LOT_KINDS)[number]

export const MAX_BUILDINGS_PER_REQUEST = 100
export const MAX_LOTS_PER_REQUEST = 1000
export const FLOOR_MIN = -5
export const FLOOR_MAX = 100

export interface LotRowSpec {
  floor_from: number
  floor_to: number
  per_floor: number
  kind: LotKind
  surface_m2: number
  tantiemes: number
  common: boolean // owned by the residence itself (e.g. a shopping centre): never billed
  template?: string // overrides the default numbering template for this row
}
export interface BuildingSpec { name: string; rows: LotRowSpec[] }
export interface PlannedLot { building: string; number: string; floor: number; kind: LotKind; surface_m2: number; tantiemes: number; common: boolean }

const letter = (n: number) => {
  let s = ""
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s
  return s
}

// Tokens: {b} building name, {f} floor, {n} rank on the floor (1,2,3), {L} rank as a letter (A,B,C),
// {s} sequence inside the building, {S} sequence in the whole generation. A digit after f/n/s/S pads with zeros: {n2} -> 01.
export function applyTemplate(tpl: string, v: { b: string; f: number; n: number; s: number; S: number }): string {
  return tpl.replace(/\{([bfnsSL])(\d)?\}/g, (_m, k: string, pad?: string) => {
    if (k === "b") return v.b
    if (k === "L") return letter(v.n)
    const num = k === "f" ? v.f : k === "n" ? v.n : k === "s" ? v.s : v.S
    const sign = num < 0 ? "-" : ""
    return sign + String(Math.abs(num)).padStart(Number(pad ?? 0), "0")
  })
}

export function planLots(input: {
  template: string
  buildings: BuildingSpec[]
  targetApartments?: number | null
}): { lots: PlannedLot[]; byBuilding: Array<{ name: string; count: number }>; apartments: number } {
  const lots: PlannedLot[] = []
  const byBuilding: Array<{ name: string; count: number }> = []
  let S = 0
  let apartments = 0
  const target = input.targetApartments && input.targetApartments > 0 ? input.targetApartments : null
  outer: for (const b of input.buildings) {
    let s = 0
    let count = 0
    for (const row of b.rows) {
      for (let f = row.floor_from; f <= row.floor_to; f++) {
        for (let n = 1; n <= row.per_floor; n++) {
          const billedApt = row.kind === "apartment" && !row.common
          if (target !== null && billedApt && apartments >= target) continue
          s++; S++
          if (billedApt) apartments++
          lots.push({
            building: b.name,
            number: applyTemplate(row.template || input.template, { b: b.name, f, n, s, S }),
            floor: f, kind: row.kind, surface_m2: row.surface_m2, tantiemes: row.tantiemes, common: row.common,
          })
          count++
          if (lots.length > MAX_LOTS_PLAN_GUARD) break outer
        }
      }
    }
    if (count > 0) byBuilding.push({ name: b.name, count })
  }
  return { lots, byBuilding, apartments }
}
const MAX_LOTS_PLAN_GUARD = MAX_LOTS_PER_REQUEST + 1

// Spread `total` tantiemes over weights (largest remainder method, never loses a unit).
export function spread(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0)
  if (sum <= 0) return weights.map(() => 0)
  const raw = weights.map((w) => (w / sum) * total)
  const out = raw.map(Math.floor)
  let rest = total - out.reduce((a, b) => a + b, 0)
  const order = raw.map((r, i) => ({ i, frac: r - Math.floor(r) })).sort((a, b) => b.frac - a.frac)
  for (let k = 0; rest > 0 && k < order.length; k++, rest--) out[order[k].i]++
  return out
}
