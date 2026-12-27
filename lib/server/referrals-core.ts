import type { D1DatabaseLike, D1StatementLike } from "@/lib/server/cloudflare"
import { notify } from "@/lib/server/notify"

// Referral rules: the referrer earns 1 free month each time an invited friend pays their first subscription
// (a real Pi payment). At most MAX_REWARDS free months in total. Free months are added to the referrer's next subscription payment.
export const MAX_REWARDS = 6
export const CLAIM_WINDOW_DAYS = 14
export const MAX_INVITEES = 200

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // no 0/O/1/I

function randomCode(): string {
  const a = new Uint8Array(8)
  crypto.getRandomValues(a)
  return Array.from(a, (b) => ALPHABET[b % ALPHABET.length]).join("")
}

export async function codeFor(db: D1DatabaseLike, uid: string): Promise<string> {
  const cur = await db.prepare("SELECT code FROM referral_codes WHERE uid = ?").bind(uid).first<{ code: string }>()
  if (cur) return cur.code
  for (let i = 0; i < 6; i++) {
    const code = randomCode()
    try {
      await db.prepare("INSERT INTO referral_codes (uid, code) VALUES (?, ?)").bind(uid, code).run()
      return code
    } catch {
      const again = await db.prepare("SELECT code FROM referral_codes WHERE uid = ?").bind(uid).first<{ code: string }>()
      if (again) return again.code
    }
  }
  throw new Error("Could not create a referral code")
}

// A "subscriber" has a paid plan that is still running (Locations, Dossiers, Stockage) or a paid Syndic residence that they manage.
// Only subscribers get a referral code, so that a free month is never given to somebody who has never paid.
export async function isSubscriber(db: D1DatabaseLike, uid: string): Promise<boolean> {
  const plan = await db.prepare("SELECT 1 AS ok FROM plan_subscriptions WHERE uid = ? AND ends_at > datetime('now') LIMIT 1").bind(uid).first()
  if (plan) return true
  const syn = await db
    .prepare("SELECT 1 AS ok FROM syndic_members m JOIN syndic_subscriptions s ON s.residence_id = m.residence_id WHERE m.uid = ? AND m.role = 'manager' AND COALESCE(m.title, 'president') = 'president' AND s.active_until > datetime('now') LIMIT 1")
    .bind(uid)
    .first()
  return !!syn
}

export interface ReferralStats { invited: number; subscribed: number; earned: number; used: number; available: number; cap: number }

export async function statsFor(db: D1DatabaseLike, uid: string): Promise<ReferralStats> {
  const r = await db.prepare("SELECT COUNT(*) AS invited, COALESCE(SUM(CASE WHEN rewarded_at IS NOT NULL THEN 1 ELSE 0 END), 0) AS subscribed FROM referrals WHERE referrer_uid = ?").bind(uid).first<{ invited: number; subscribed: number }>()
  const u = await db.prepare("SELECT used FROM referral_credits WHERE uid = ?").bind(uid).first<{ used: number }>()
  const subscribed = r?.subscribed ?? 0
  const earned = Math.min(MAX_REWARDS, subscribed)
  const used = u?.used ?? 0
  return { invited: r?.invited ?? 0, subscribed, earned, used, available: Math.max(0, earned - used), cap: MAX_REWARDS }
}

export async function peekCredits(db: D1DatabaseLike, uid: string): Promise<number> {
  try {
    return (await statsFor(db, uid)).available
  } catch {
    return 0
  }
}

export function useCreditsStatement(db: D1DatabaseLike, uid: string, n: number): D1StatementLike {
  return db.prepare("INSERT INTO referral_credits (uid, used) VALUES (?1, ?2) ON CONFLICT(uid) DO UPDATE SET used = used + ?2").bind(uid, n)
}

// Called after a subscription payment was applied. Best-effort: never breaks the payment.
export async function rewardReferrer(db: D1DatabaseLike, inviteeUid: string): Promise<void> {
  try {
    const ref = await db.prepare("SELECT referrer_uid FROM referrals WHERE invitee_uid = ? AND rewarded_at IS NULL").bind(inviteeUid).first<{ referrer_uid: string }>()
    if (!ref) return
    // The referrer must be a subscriber; otherwise the reward waits (it is retried at the invitee's next payment).
    if (!(await isSubscriber(db, ref.referrer_uid))) return
    await db.prepare("UPDATE referrals SET rewarded_at = datetime('now') WHERE invitee_uid = ? AND rewarded_at IS NULL").bind(inviteeUid).run()
    const st = await statsFor(db, ref.referrer_uid)
    if (st.subscribed <= MAX_REWARDS) await notify(db, [ref.referrer_uid], { kind: "referral", title: "Your referral subscribed: 1 free month", link: "/profile" })
  } catch (e) {
    console.error("[referral]", e)
  }
}
