// Server-side price list. The server never trusts an amount sent by the browser.
// Every current service costs 0.25 Pi. Add new services here before selling them.
export const SERVICE_PRICES: Record<string, number> = {
  // app/services/pi-payment
  "birth-certificate": 0.25,
  "residence-attestation": 0.25,
  "tax-statement": 0.25,
  "company-rc": 0.25,
  "electricity-bill": 0.25,
  "water-bill": 0.25,
  "telecom-bill": 0.25,
  "syndic-fees": 0.25,
  // PiPaymentDialog service types
  "document-request": 0.25,
  "bill-payment": 0.25,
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
