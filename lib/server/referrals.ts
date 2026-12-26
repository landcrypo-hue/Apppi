import { HttpError } from "@/lib/server/errors"
import { notify } from "@/lib/server/notify"
import { dispatch, route, type Route } from "@/lib/server/phase4"
import { CLAIM_WINDOW_DAYS, MAX_INVITEES, codeFor, isSubscriber, statsFor } from "@/lib/server/referrals-core"

const routes: Route[] = [
  route("GET", "/", 200, async (c) => {
    const eligible = await isSubscriber(c.db, c.user.uid)
    const code = eligible ? await codeFor(c.db, c.user.uid) : null
    const by = await c.db.prepare("SELECT 1 AS ok FROM referrals WHERE invitee_uid = ?").bind(c.user.uid).first()
    return { code, eligible, stats: await statsFor(c.db, c.user.uid), referredBy: !!by }
  }),
  route("POST", "/claim", 200, async (c) => {
    const code = typeof c.body.code === "string" ? c.body.code.trim().toUpperCase() : ""
    if (!/^[A-Z0-9]{8}$/.test(code)) throw new HttpError(400, "Invalid referral code")
    const owner = await c.db.prepare("SELECT uid FROM referral_codes WHERE code = ?").bind(code).first<{ uid: string }>()
    if (!owner) throw new HttpError(400, "Invalid referral code")
    if (!(await isSubscriber(c.db, owner.uid))) throw new HttpError(400, "Invalid referral code")
    if (owner.uid === c.user.uid) throw new HttpError(400, "You cannot use your own referral code")
    const already = await c.db.prepare("SELECT 1 AS ok FROM referrals WHERE invitee_uid = ?").bind(c.user.uid).first()
    if (already) throw new HttpError(409, "You already used a referral code")
    const me = await c.db.prepare(`SELECT datetime(created_at, '+${CLAIM_WINDOW_DAYS} days') > datetime('now') AS fresh FROM users WHERE uid = ?`).bind(c.user.uid).first<{ fresh: number }>()
    if (me && !me.fresh) throw new HttpError(403, "Referral codes are only for new accounts")
    const paid = await c.db.prepare("SELECT 1 AS ok FROM payments WHERE uid = ? AND status = 'completed' AND (service_id LIKE 'plan-%' OR service_id LIKE 'syndic-%') LIMIT 1").bind(c.user.uid).first()
    if (paid) throw new HttpError(403, "Referral codes are only for new accounts")
    const n = await c.db.prepare("SELECT COUNT(*) AS n FROM referrals WHERE referrer_uid = ?").bind(owner.uid).first<{ n: number }>()
    if ((n?.n ?? 0) >= MAX_INVITEES) throw new HttpError(400, "Invalid referral code")
    await c.db.prepare("INSERT INTO referrals (invitee_uid, referrer_uid) VALUES (?, ?)").bind(c.user.uid, owner.uid).run()
    await notify(c.db, [owner.uid], { kind: "referral", title: "A friend joined with your referral code", body: c.user.username, link: "/profile" })
    return { ok: true }
  }),
]

export const handleReferrals = (request: Request) => dispatch(request, /^\/api\/referrals/, routes)
