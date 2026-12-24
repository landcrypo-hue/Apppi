import type { NextRequest } from "next/server"
import { getDb } from "@/lib/server/cloudflare"
import { errorResponse, jsonOk } from "@/lib/server/http"
import { requireUser } from "@/lib/server/pi-api"

// The signed-in user's own Pi payments, as recorded after server-side verification.
export async function GET(request: NextRequest) {
  try {
    const user = await requireUser(request)
    const rows = await getDb()
      .prepare("SELECT payment_id, service_id, amount, memo, status, txid, created_at FROM payments WHERE uid = ? ORDER BY created_at DESC LIMIT 100")
      .bind(user.uid)
      .all<Record<string, unknown>>()
    const payments = rows.results ?? []
    const total = payments.filter((p) => p.status === "completed").reduce((s, p) => s + Number(p.amount), 0)
    return jsonOk({ payments, totalCompleted: Math.round(total * 1e7) / 1e7 })
  } catch (error) {
    return errorResponse(error)
  }
}
