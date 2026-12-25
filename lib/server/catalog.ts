// Server-side price list. The server never trusts an amount sent by the browser.
// Only services that truly need payment are listed. Add a service here before selling it.
import { allPlanPrices } from "@/lib/server/plans-config"

export const SERVICE_PRICES: Record<string, number> = {
  ...allPlanPrices(),
  // Rental receipts: the first FREE_RECEIPTS per account are free, then this price per receipt.
  "rent-receipt": 0.25,
  // Letter templates: the first FREE_LETTERS per account are free, then this price per letter.
  letter: 0.25,
  // Syndic subscription per residence (after the free trial). 12 months = 2 months free.
  "syndic-1m": 1,
  "syndic-12m": 10,
}

export interface ResolvedService {
  serviceId: string
  price: number
}

export function resolveService(metadata: unknown): ResolvedService | null {
  if (!metadata || typeof metadata !== "object") return null
  const m = metadata as Record<string, unknown>
  const id = typeof m.serviceId === "string" ? m.serviceId : typeof m.serviceType === "string" ? m.serviceType : ""
  if (!id || !Object.prototype.hasOwnProperty.call(SERVICE_PRICES, id)) return null
  return { serviceId: id, price: SERVICE_PRICES[id] }
}

export function amountMatches(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-7
}
