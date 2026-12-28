import { amountMatches } from "@/lib/server/catalog"
import type { D1DatabaseLike } from "@/lib/server/cloudflare"
import { HttpError } from "@/lib/server/errors"
import { notify } from "@/lib/server/notify"
import type { PiPaymentDTO } from "@/lib/server/pi-api"
import { route, type Ctx, type Route, type Row } from "@/lib/server/phase4"
import { assertCleanText } from "@/lib/server/pro-text"
import { optStr, reqId, reqMoney } from "@/lib/server/validate"

// ─────────────────────────────────────────────────────────────────────────────
// Paid services between a client and a professional.
//
// MASTER SWITCH. It stays false until (1) Pi has accepted the app on Mainnet and granted the
// outgoing wallet, and (2) the accountant has validated the commission and taxes.
// While it is false: nobody can propose a price, nobody can pay, the screens stay hidden.
// ─────────────────────────────────────────────────────────────────────────────
export const PRO_PAYMENTS = { enabled: false }

export const COMMISSION_RATE = 0.1
export const COMMISSION_MIN_CENTS = 50 // 0.5 Pi
export const JOB_MIN_CENTS = 100 // 1 Pi
export const JOB_CAP_NEW_CENTS = 2000 // 20 Pi for a professional with fewer than 3 finished jobs
export const JOB_CAP_TRUSTED_CENTS = 20000 // 200 Pi afterwards
export const TRUSTED_AFTER_JOBS = 3
export const PROPOSAL_EXPIRES_DAYS = 7
export const AUTO_RELEASE_DAYS = 7 // client silent after "work done" -> pro is paid
export const REFUSAL_REFUND_DAYS = 14 // refused and no agreement -> client refunded 100%
export const NO_DELIVERY_REFUND_DAYS = 14 // paid but never delivered -> client refunded 100%
const MAX_OPEN_PER_PRO = 30
const SWEEP_LIMIT = 25

export const proPaymentsEnabled = () => PRO_PAYMENTS.enabled

export function commissionFor(amountCents: number): number {
  return Math.min(amountCents - 1, Math.max(COMMISSION_MIN_CENTS, Math.round(amountCents * COMMISSION_RATE)))
}

function requireEnabled() {
  if (!proPaymentsEnabled()) throw new HttpError(403, "Payments for services are not available yet")
}

export async function jobCapCents(db: D1DatabaseLike, proUid: string): Promise<number> {
  const r = await db.prepare("SELECT COUNT(*) AS n FROM pro_jobs WHERE pro_uid = ? AND status = 'released'").bind(proUid).first<Row>()
  return Number(r?.n ?? 0) >= TRUSTED_AFTER_JOBS ? JOB_CAP_TRUSTED_CENTS : JOB_CAP_NEW_CENTS
}

// SQLite "YYYY-MM-DD HH:MM:SS" (UTC) plus days -> same format.
export function addDays(ts: string, days: number): string {
  const d = new Date(ts.replace(" ", "T") + "Z")
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 19).replace("T", " ")
}

// When the automatic rule will act on this job (null if none).
export function autoAt(j: Row): string | null {
  switch (j.status) {
    case "proposed": return addDays(j.created_at, PROPOSAL_EXPIRES_DAYS)
    case "paid": return addDays(j.paid_at, NO_DELIVERY_REFUND_DAYS)
    case "delivered": return addDays(j.delivered_at, AUTO_RELEASE_DAYS)
    case "refused": return addDays(j.refused_at, REFUSAL_REFUND_DAYS)
    default: return null
  }
}

// ── Payment hooks used by the Pi approve / complete / incomplete routes ─────
export function isProJobPayment(metadata: unknown): boolean {
  return !!metadata && typeof metadata === "object" && (metadata as Record<string, unknown>).serviceId === "pro-job"
}

async function jobFromPayment(db: D1DatabaseLike, payment: PiPaymentDTO, clientUid: string): Promise<Row> {
  requireEnabled()
  const jobId = (payment.metadata as Record<string, unknown> | null)?.jobId
  if (typeof jobId !== "string" || !/^[A-Za-z0-9-]{8,64}$/.test(jobId)) throw new HttpError(400, "Unknown service")
  const job = await db.prepare("SELECT * FROM pro_jobs WHERE id = ?").bind(jobId).first<Row>()
  if (!job) throw new HttpError(404, "Job not found")
  if (job.client_uid !== clientUid) throw new HttpError(403, "This payment does not belong to you")
  if (!amountMatches(payment.amount, job.amount_cents / 100)) throw new HttpError(400, "Invalid amount for this service")
  return job
}

// Before approving the Pi payment: the job must be waiting for this client's payment.
export async function assertProJobPayable(db: D1DatabaseLike, payment: PiPaymentDTO, paymentId: string, clientUid: string): Promise<Row> {
  const job = await jobFromPayment(db, payment, clientUid)
  if (job.status !== "proposed") throw new HttpError(409, "This price proposal is not open")
  if (job.pi_payment_id && job.pi_payment_id !== paymentId) {
    const prev = await db.prepare("SELECT status FROM payments WHERE payment_id = ?").bind(job.pi_payment_id).first<Row>()
    if (prev && prev.status !== "cancelled") throw new HttpError(409, "A payment is already in progress for this job")
  }
  await db.prepare("UPDATE pro_jobs SET pi_payment_id = ? WHERE id = ? AND status = 'proposed'").bind(paymentId, job.id).run()
  return job
}

// After Pi confirmed the money arrived: the funds are now held by the app.
export async function markProJobPaid(db: D1DatabaseLike, payment: PiPaymentDTO, paymentId: string, clientUid: string): Promise<void> {
  const job = await jobFromPayment(db, payment, clientUid)
  if (job.status !== "proposed") return // already handled (idempotent)
  if (job.pi_payment_id && job.pi_payment_id !== paymentId) throw new HttpError(409, "A payment is already in progress for this job")
  await db.prepare("UPDATE pro_jobs SET status = 'paid', pi_payment_id = ?, paid_at = datetime('now') WHERE id = ? AND status = 'proposed'").bind(paymentId, job.id).run()
  await notify(db, [job.pro_uid], { kind: "pro_job", title: "Payment received: you can start the work", body: job.title, link: "/services/pros/requests?box=in" })
}

// ── State changes (each one is a single guarded UPDATE) ─────────────────────
async function queuePayout(db: D1DatabaseLike, job: Row, kind: "payout" | "refund") {
  const to = kind === "payout" ? job.pro_uid : job.client_uid
  const amount = kind === "payout" ? job.amount_cents - job.commission_cents : job.amount_cents
  // UNIQUE(job_id): whatever happens, a job can never produce two transfers.
  await db.prepare("INSERT OR IGNORE INTO pro_payouts (id, job_id, kind, to_uid, amount_cents) VALUES (?,?,?,?,?)").bind(crypto.randomUUID(), job.id, kind, to, amount).run()
}

async function confirmJob(db: D1DatabaseLike, job: Row, auto: boolean) {
  await db.prepare("UPDATE pro_jobs SET status = 'confirmed', confirmed_at = datetime('now') WHERE id = ? AND status IN ('paid','delivered')").bind(job.id).run()
  const now = await db.prepare("SELECT status FROM pro_jobs WHERE id = ?").bind(job.id).first<Row>()
  if (now?.status !== "confirmed") return
  await queuePayout(db, job, "payout")
  await notify(db, [job.pro_uid], { kind: "pro_job", title: auto ? "The work was released automatically" : "The client confirmed the work", body: job.title, link: "/services/pros/requests?box=in" })
}

async function refundJob(db: D1DatabaseLike, job: Row, why: "pro" | "auto") {
  await db.prepare("UPDATE pro_jobs SET status = 'refunding', closed_at = datetime('now') WHERE id = ? AND status IN ('paid','delivered','refused')").bind(job.id).run()
  const now = await db.prepare("SELECT status FROM pro_jobs WHERE id = ?").bind(job.id).first<Row>()
  if (now?.status !== "refunding") return
  await queuePayout(db, job, "refund")
  await notify(db, [job.client_uid], { kind: "pro_job", title: "Your payment will be refunded", body: job.title, link: "/services/pros/requests?box=out" })
  if (why === "auto") await notify(db, [job.pro_uid], { kind: "pro_job", title: "The payment was refunded to the client", body: job.title, link: "/services/pros/requests?box=in" })
}

// Automatic rules. Called whenever a job list or a job is read, and on a small sweep: no cron needed.
export async function settleDue(db: D1DatabaseLike, uid?: string): Promise<void> {
  const own = uid ? "AND (pro_uid = ? OR client_uid = ?)" : ""
  const args = uid ? [uid, uid] : []
  const due = await db
    .prepare(
      `SELECT * FROM pro_jobs WHERE (
         (status = 'proposed'  AND created_at   <= datetime('now','-${PROPOSAL_EXPIRES_DAYS} days')) OR
         (status = 'paid'      AND paid_at      <= datetime('now','-${NO_DELIVERY_REFUND_DAYS} days')) OR
         (status = 'delivered' AND delivered_at <= datetime('now','-${AUTO_RELEASE_DAYS} days')) OR
         (status = 'refused'   AND refused_at   <= datetime('now','-${REFUSAL_REFUND_DAYS} days'))
       ) ${own} LIMIT ${SWEEP_LIMIT}`,
    )
    .bind(...args)
    .all<Row>()
  for (const j of due.results ?? []) {
    if (j.status === "proposed") {
      await db.prepare("UPDATE pro_jobs SET status = 'cancelled', closed_at = datetime('now') WHERE id = ? AND status = 'proposed' AND pi_payment_id IS NULL").bind(j.id).run()
    } else if (j.status === "delivered") await confirmJob(db, j, true)
    else await refundJob(db, j, "auto") // paid never delivered, or refused with no agreement
  }
}

// Called by the future transfer executor once Pi has sent the money.
export async function markPayoutSent(db: D1DatabaseLike, payoutId: string, piPaymentId: string, txid: string): Promise<void> {
  const p = await db.prepare("SELECT * FROM pro_payouts WHERE id = ? AND status = 'queued'").bind(payoutId).first<Row>()
  if (!p) throw new HttpError(404, "Payout not found")
  await db.prepare("UPDATE pro_payouts SET status = 'sent', pi_payment_id = ?, txid = ?, sent_at = datetime('now') WHERE id = ? AND status = 'queued'").bind(piPaymentId, txid, payoutId).run()
  await db.prepare("UPDATE pro_jobs SET status = ?, closed_at = datetime('now') WHERE id = ? AND status IN ('confirmed','refunding')").bind(p.kind === "payout" ? "released" : "refunded", p.job_id).run()
}

// ── Routes ──────────────────────────────────────────────────────────────────
async function myJob(c: Ctx, id: string, role: "pro" | "client"): Promise<Row> {
  const j = await c.db.prepare("SELECT * FROM pro_jobs WHERE id = ?").bind(id).first<Row>()
  if (!j || (role === "pro" ? j.pro_uid : j.client_uid) !== c.user.uid) throw new HttpError(404, "Job not found")
  return j
}

function publicJob(j: Row) {
  return {
    id: j.id, request_id: j.request_id, title: j.title, status: j.status,
    amount_cents: j.amount_cents, commission_cents: j.commission_cents, payout_cents: j.amount_cents - j.commission_cents,
    refuse_reason: j.refuse_reason, created_at: j.created_at, paid_at: j.paid_at, delivered_at: j.delivered_at, refused_at: j.refused_at, auto_at: autoAt(j),
  }
}

export function jobsConfig() {
  return {
    enabled: proPaymentsEnabled(),
    commission_rate: COMMISSION_RATE, commission_min_cents: COMMISSION_MIN_CENTS, min_cents: JOB_MIN_CENTS,
    auto_release_days: AUTO_RELEASE_DAYS, refusal_refund_days: REFUSAL_REFUND_DAYS, no_delivery_refund_days: NO_DELIVERY_REFUND_DAYS,
  }
}

export const jobRoutes: Route[] = [
  route("GET", "/jobs/config", 200, async () => jobsConfig()),

  route("GET", "/jobs", 200, async (c) => {
    if (!proPaymentsEnabled()) return { jobs: [] }
    await settleDue(c.db, c.user.uid)
    const role = c.q.get("role") === "pro" ? "pro" : "client"
    const r = await c.db.prepare(`SELECT * FROM pro_jobs WHERE ${role === "pro" ? "pro_uid" : "client_uid"} = ? ORDER BY created_at DESC LIMIT 100`).bind(c.user.uid).all<Row>()
    return { jobs: (r.results ?? []).map(publicJob) }
  }),

  // The professional proposes a price for an accepted request.
  route("POST", "/requests/:id/job", 201, async (c) => {
    requireEnabled()
    const reqId_ = reqId(c.p.id, "request")
    const r = await c.db.prepare("SELECT * FROM pro_requests WHERE id = ? AND pro_uid = ?").bind(reqId_, c.user.uid).first<Row>()
    if (!r) throw new HttpError(404, "Request not found")
    if (r.status !== "accepted") throw new HttpError(409, "This request is not accepted")
    if (await c.db.prepare("SELECT 1 AS ok FROM pro_jobs WHERE request_id = ?").bind(reqId_).first()) throw new HttpError(409, "A price was already proposed for this request")
    const amount = reqMoney(c.body.amount, "amount")
    const cap = await jobCapCents(c.db, c.user.uid)
    if (amount < JOB_MIN_CENTS || amount > cap) throw new HttpError(400, "Amount out of limits")
    const title = (optStr(c.body.title, "title", 60) || r.offer_title || "Service") as string
    assertCleanText(title)
    const open = await c.db.prepare("SELECT COUNT(*) AS n FROM pro_jobs WHERE pro_uid = ? AND status IN ('proposed','paid','delivered','refused')").bind(c.user.uid).first<Row>()
    if (Number(open?.n ?? 0) >= MAX_OPEN_PER_PRO) throw new HttpError(429, "Too many open jobs")
    const id = crypto.randomUUID()
    await c.db.prepare("INSERT INTO pro_jobs (id, request_id, pro_uid, client_uid, title, amount_cents, commission_cents) VALUES (?,?,?,?,?,?,?)").bind(id, reqId_, c.user.uid, r.client_uid, title, amount, commissionFor(amount)).run()
    await notify(c.db, [r.client_uid], { kind: "pro_job", title: "New price proposal", body: title, link: "/services/pros/requests?box=out" })
    return { id }
  }),

  // Proposal withdrawn (professional) or declined (client), before any payment.
  route("POST", "/jobs/:id/cancel", 200, async (c) => {
    requireEnabled()
    const id = reqId(c.p.id, "job")
    const j = await c.db.prepare("SELECT * FROM pro_jobs WHERE id = ? AND (pro_uid = ? OR client_uid = ?)").bind(id, c.user.uid, c.user.uid).first<Row>()
    if (!j) throw new HttpError(404, "Job not found")
    if (j.status !== "proposed" || j.pi_payment_id) throw new HttpError(409, "This price proposal is not open")
    await c.db.prepare("UPDATE pro_jobs SET status = 'cancelled', closed_at = datetime('now') WHERE id = ? AND status = 'proposed'").bind(id).run()
    await notify(c.db, [j.pro_uid === c.user.uid ? j.client_uid : j.pro_uid], { kind: "pro_job", title: "Price proposal cancelled", body: j.title, link: "/services/pros/requests" })
    return { status: "cancelled" }
  }),

  route("POST", "/jobs/:id/deliver", 200, async (c) => {
    requireEnabled()
    const j = await myJob(c, reqId(c.p.id, "job"), "pro")
    if (j.status !== "paid") throw new HttpError(409, "This action is not possible in the current state")
    await c.db.prepare("UPDATE pro_jobs SET status = 'delivered', delivered_at = datetime('now') WHERE id = ? AND status = 'paid'").bind(j.id).run()
    await notify(c.db, [j.client_uid], { kind: "pro_job", title: "The professional marked the work as done", body: j.title, link: "/services/pros/requests?box=out" })
    return { status: "delivered" }
  }),

  route("POST", "/jobs/:id/confirm", 200, async (c) => {
    requireEnabled()
    const j = await myJob(c, reqId(c.p.id, "job"), "client")
    if (j.status !== "paid" && j.status !== "delivered") throw new HttpError(409, "This action is not possible in the current state")
    await confirmJob(c.db, j, false)
    return { status: "confirmed" }
  }),

  route("POST", "/jobs/:id/refuse", 200, async (c) => {
    requireEnabled()
    const j = await myJob(c, reqId(c.p.id, "job"), "client")
    if (j.status !== "paid" && j.status !== "delivered") throw new HttpError(409, "This action is not possible in the current state")
    const reason = optStr(c.body.reason, "reason", 200)
    assertCleanText(reason)
    await c.db.prepare("UPDATE pro_jobs SET status = 'refused', refused_at = datetime('now'), refuse_reason = ? WHERE id = ? AND status IN ('paid','delivered')").bind(reason, j.id).run()
    await notify(c.db, [j.pro_uid], { kind: "pro_job", title: "The client refused the work", body: reason || j.title, link: "/services/pros/requests?box=in" })
    return { status: "refused" }
  }),

  // The professional agrees to give the money back (cancellation, or after a refusal).
  route("POST", "/jobs/:id/refund", 200, async (c) => {
    requireEnabled()
    const j = await myJob(c, reqId(c.p.id, "job"), "pro")
    if (!["paid", "delivered", "refused"].includes(j.status)) throw new HttpError(409, "This action is not possible in the current state")
    await refundJob(c.db, j, "pro")
    return { status: "refunding" }
  }),
]
