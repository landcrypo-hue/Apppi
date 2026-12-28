import type { NextRequest } from "next/server"
import { getDb } from "@/lib/server/cloudflare"
import { savePayment } from "@/lib/server/db"
import { errorResponse, jsonOk, readJson } from "@/lib/server/http"
import { cancelPiPayment, completePiPayment, getPiPayment, parsePaymentId } from "@/lib/server/pi-api"
import { resolveService } from "@/lib/server/catalog"
import { isProJobPayment, markProJobPaid } from "@/lib/server/pro-jobs"

// Called from onIncompletePaymentFound, which can fire BEFORE the user token exists,
// so this route does not need a user session. It only acts on data read from Pi itself:
// - already paid on the blockchain (txid) -> complete it
// - never paid -> cancel it, so the user can start a new payment
export async function POST(request: NextRequest) {
  try {
    const body = await readJson(request)
    const paymentId = parsePaymentId(body.paymentId)

    const payment = await getPiPayment(paymentId)
    const { status } = payment

    if (status.developer_completed || status.cancelled || status.user_cancelled) {
      return jsonOk({ paymentId, action: "none" })
    }

    const proJob = isProJobPayment(payment.metadata)
    const serviceId = proJob ? "pro-job" : (resolveService(payment.metadata)?.serviceId ?? "unknown")
    const db = getDb()
    const txid = payment.transaction?.txid

    if (txid) {
      await completePiPayment(paymentId, txid)
      await savePayment(db, {
        paymentId,
        uid: payment.user_uid,
        serviceId,
        amount: payment.amount,
        memo: payment.memo ?? null,
        metadata: payment.metadata ?? null,
        status: "completed",
        txid,
      })
      if (proJob) await markProJobPaid(db, payment, paymentId, payment.user_uid)
      return jsonOk({ paymentId, action: "completed" })
    }

    await cancelPiPayment(paymentId)
    await savePayment(db, {
      paymentId,
      uid: payment.user_uid,
      serviceId,
      amount: payment.amount,
      memo: payment.memo ?? null,
      metadata: payment.metadata ?? null,
      status: "cancelled",
      txid: null,
    })
    return jsonOk({ paymentId, action: "cancelled" })
  } catch (error) {
    return errorResponse(error)
  }
}
