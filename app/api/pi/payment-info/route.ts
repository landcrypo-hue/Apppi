import type { NextRequest } from "next/server"
import { getDb } from "@/lib/server/cloudflare"
import { HttpError } from "@/lib/server/errors"
import { errorResponse, jsonOk } from "@/lib/server/http"
import { parsePaymentId, requireUser } from "@/lib/server/pi-api"

// Returns a payment recorded for the signed-in user only.
export async function GET(request: NextRequest) {
  try {
    const user = await requireUser(request)
    const paymentId = parsePaymentId(new URL(request.url).searchParams.get("paymentId"))

    const row = await getDb()
      .prepare(
        "SELECT payment_id, service_id, amount, status, txid, created_at, updated_at FROM payments WHERE payment_id = ? AND uid = ?",
      )
      .bind(paymentId, user.uid)
      .first()

    if (!row) throw new HttpError(404, "Payment not found")
    return jsonOk({ payment: row })
  } catch (error) {
    return errorResponse(error)
  }
}
