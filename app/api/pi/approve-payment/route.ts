import type { NextRequest } from "next/server"
import { amountMatches, resolveService } from "@/lib/server/catalog"
import { getDb } from "@/lib/server/cloudflare"
import { savePayment, upsertUser } from "@/lib/server/db"
import { HttpError } from "@/lib/server/errors"
import { errorResponse, jsonOk, readJson } from "@/lib/server/http"
import { approvePiPayment, getPiPayment, parsePaymentId, requireUser } from "@/lib/server/pi-api"
import { assertProJobPayable, isProJobPayment } from "@/lib/server/pro-jobs"

// Called from onReadyForServerApproval. Checks the payment BEFORE approving it.
export async function POST(request: NextRequest) {
  try {
    const user = await requireUser(request)
    const body = await readJson(request)
    const paymentId = parsePaymentId(body.paymentId)

    const payment = await getPiPayment(paymentId)

    if (payment.user_uid !== user.uid) throw new HttpError(403, "This payment does not belong to you")
    if (payment.status.cancelled || payment.status.user_cancelled) throw new HttpError(400, "Payment was cancelled")

    // Paid service between a client and a professional (separate branch; off unless the master switch is on).
    if (isProJobPayment(payment.metadata)) {
      const db = getDb()
      await upsertUser(db, user)
      await assertProJobPayable(db, payment, paymentId, user.uid)
      await savePayment(db, { paymentId, uid: user.uid, serviceId: "pro-job", amount: payment.amount, memo: payment.memo ?? null, metadata: payment.metadata ?? null, status: "approved", txid: null })
      if (!payment.status.developer_approved) await approvePiPayment(paymentId)
      return jsonOk({ paymentId, status: "approved" })
    }

    const service = resolveService(payment.metadata)
    if (!service) throw new HttpError(400, "Unknown service")
    if (!amountMatches(payment.amount, service.price)) throw new HttpError(400, "Invalid amount for this service")

    const db = getDb()
    await upsertUser(db, user)
    await savePayment(db, {
      paymentId,
      uid: user.uid,
      serviceId: service.serviceId,
      amount: payment.amount,
      memo: payment.memo ?? null,
      metadata: payment.metadata ?? null,
      status: "approved",
      txid: null,
    })

    if (!payment.status.developer_approved) {
      await approvePiPayment(paymentId)
    }

    return jsonOk({ paymentId, status: "approved" })
  } catch (error) {
    return errorResponse(error)
  }
}
