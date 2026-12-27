import { getDb } from "@/lib/server/cloudflare"

// Public, read-only counters for the home page ("Eservices en chiffres").
// Only totals, never names, amounts or any personal data. Hidden until the app has enough residences.

export const MIN_RESIDENCES = 5

export async function handleStats(): Promise<Response> {
  const headers = { "content-type": "application/json", "cache-control": "public, max-age=300, stale-while-revalidate=600" }
  try {
    const db = getDb()
    // One round trip to D1 instead of several.
    const r = await db
      .prepare(
        "SELECT (SELECT COUNT(*) FROM residences) AS residences, (SELECT COUNT(*) FROM units) AS units, (SELECT COUNT(*) FROM invoices WHERE status <> 'cancelled') AS invoices, (SELECT COUNT(*) FROM rental_properties) AS rentals, (SELECT COUNT(*) FROM rental_receipts) + (SELECT COUNT(*) FROM letters) AS documents",
      )
      .first<{ residences: number; units: number; invoices: number; rentals: number; documents: number }>()
    if (!r || r.residences < MIN_RESIDENCES) return new Response(JSON.stringify({ success: true, visible: false }), { status: 200, headers })
    const stats = { residences: r.residences, units: r.units, invoices: r.invoices, rentals: r.rentals, documents: r.documents }
    return new Response(JSON.stringify({ success: true, visible: true, stats }), { status: 200, headers })
  } catch {
    // Never break the home page for a decorative banner.
    return new Response(JSON.stringify({ success: true, visible: false }), { status: 200, headers: { "content-type": "application/json", "cache-control": "no-store" } })
  }
}
