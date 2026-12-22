import { HttpError } from "@/lib/server/errors"

const bad = (field: string, why: string) => new HttpError(400, `Invalid ${field}: ${why}`)

export function reqStr(v: unknown, field: string, max = 200): string {
  if (typeof v !== "string") throw bad(field, "required")
  const s = v.trim()
  if (!s) throw bad(field, "required")
  if (s.length > max) throw bad(field, `max ${max} characters`)
  return s
}

export function optStr(v: unknown, field: string, max = 500): string | null {
  if (v === undefined || v === null || v === "") return null
  if (typeof v !== "string") throw bad(field, "must be text")
  const s = v.trim()
  if (!s) return null
  if (s.length > max) throw bad(field, `max ${max} characters`)
  return s
}

export function reqInt(v: unknown, field: string, min: number, max: number): number {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v
  if (typeof n !== "number" || !Number.isInteger(n) || n < min || n > max) throw bad(field, `integer ${min}..${max}`)
  return n
}

export function optInt(v: unknown, field: string, min: number, max: number, dflt: number): number {
  if (v === undefined || v === null || v === "") return dflt
  return reqInt(v, field, min, max)
}

export function optNum(v: unknown, field: string, min: number, max: number, dflt: number): number {
  if (v === undefined || v === null || v === "") return dflt
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : v
  if (typeof n !== "number" || !Number.isFinite(n) || n < min || n > max) throw bad(field, `number ${min}..${max}`)
  return n
}

// Money: accepts 12.5 / "12,50"; returns integer cents (> 0 unless allowZero).
export function reqMoney(v: unknown, field: string, allowZero = false): number {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : v
  if (typeof n !== "number" || !Number.isFinite(n)) throw bad(field, "amount required")
  const cents = Math.round(n * 100)
  if (cents < (allowZero ? 0 : 1) || cents > 100_000_000_000) throw bad(field, "amount out of range")
  return cents
}

export function reqEnum<T extends string>(v: unknown, field: string, list: readonly T[]): T {
  if (typeof v !== "string" || !(list as readonly string[]).includes(v)) throw bad(field, `one of ${list.join(", ")}`)
  return v as T
}

export function optEnum<T extends string>(v: unknown, field: string, list: readonly T[], dflt: T): T {
  if (v === undefined || v === null || v === "") return dflt
  return reqEnum(v, field, list)
}

export function reqDate(v: unknown, field: string): string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw bad(field, "YYYY-MM-DD")
  const d = new Date(v + "T00:00:00Z")
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) throw bad(field, "not a real date")
  return v
}

export function optDate(v: unknown, field: string): string | null {
  if (v === undefined || v === null || v === "") return null
  return reqDate(v, field)
}

// Meeting date-time: "YYYY-MM-DDTHH:MM" (local, as typed)
export function reqDateTime(v: unknown, field: string): string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) throw bad(field, "YYYY-MM-DDTHH:MM")
  reqDate(v.slice(0, 10), field)
  return v
}

export function reqId(v: unknown, field: string): string {
  if (typeof v !== "string" || !/^[A-Za-z0-9-]{8,64}$/.test(v)) throw bad(field, "invalid id")
  return v
}

export function optId(v: unknown, field: string): string | null {
  if (v === undefined || v === null || v === "") return null
  return reqId(v, field)
}

export function today(): string {
  return new Date().toISOString().slice(0, 10)
}
