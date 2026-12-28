import type { NextRequest } from "next/server"
import { amountMatches, resolveService } from "@/lib/server/catalog"
import { getDb } from "@/lib/server/cloudflare"
import { savePayment, upsertUser } from "@/lib/server/db"
import { HttpError } from "@/lib/server/errors"
import { errorResponse, jsonOk, readJson } from "@/lib/server/http"
import { completePiPayment, getPiPayment, parsePaymentId, parseTxid, requireUser } from "@/lib/server/pi-api"
import { isProJobPayment, markProJobPaid } from "@/lib/server/pro-jobs"

// Called from onReadyForServerCompletion. Pi verifies the transaction on the blockchain.
export async function POST(request: NextRequest) {
  try {
    const user = await requireUser(request)
    const body = await readJson(request)
    const paymentId = parsePaymentId(body.paymentId)
    const txid = parseTxid(body.txid)

    const payment = await getPiPayment(paymentId)

    if (payment.user_uid !== user.uid) throw new HttpError(403, "This payment does not belong to you")
    if (payment.status.cancelled || payment.status.user_cancelled) throw new HttpError(400, "Payment was cancelled")
    if (!payment.status.developer_approved) throw new HttpError(400, "Payment was not approved")
    if (payment.transaction?.txid && payment.transaction.txid !== txid) {
      throw new HttpError(400, "Transaction id does not match")
    }

    // Paid service between a client and a professional: the money is now held by the app.
    if (isProJobPayment(payment.metadata)) {
      const db = getDb()
      await upsertUser(db, user)
      if (!payment.status.developer_completed) await completePiPayment(paymentId, txid)
      await savePayment(db, { paymentId, uid: user.uid, serviceId: "pro-job", amount: payment.amount, memo: payment.memo ?? null, metadata: payment.metadata ?? null, status: "completed", txid })
      await markProJobPaid(db, payment, paymentId, user.uid)
      return jsonOk({ paymentId, txid, status: "completed" })
    }

    const service = resolveService(payment.metadata)
    if (!service) throw new HttpError(400, "Unknown service")
    if (!amountMatches(payment.amount, service.price)) throw new HttpError(400, "Invalid amount for this service")

    if (!payment.status.developer_completed) {
      await completePiPayment(paymentId, txid)
    }

    const db = getDb()
    await upsertUser(db, user)
    await savePayment(db, {
      paymentId,
      uid: user.uid,
      serviceId: service.serviceId,
      amount: payment.amount,
      memo: payment.memo ?? null,
      metadata: payment.metadata ?? null,
      status: "completed",
      txid,
    })

    return jsonOk({ paymentId, txid, status: "completed" })
  } catch (error) {
    return errorResponse(error)
  }
}
