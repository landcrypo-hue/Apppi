import type { D1DatabaseLike } from "@/lib/server/cloudflare"
import type { PiUserInfo } from "@/lib/server/pi-api"

export async function upsertUser(db: D1DatabaseLike, user: PiUserInfo): Promise<void> {
  await db
    .prepare(
      `INSERT INTO users (uid, username) VALUES (?, ?)
       ON CONFLICT(uid) DO UPDATE SET
         username = CASE WHEN excluded.username <> '' THEN excluded.username ELSE users.username END,
         last_login_at = datetime('now')`,
    )
    .bind(user.uid, user.username)
    .run()
}

// Stores the wallet address Pi returned for this user. Kept apart from upsertUser so that login keeps working
// even if the column has not been added yet.
export async function saveWalletAddress(db: D1DatabaseLike, user: PiUserInfo): Promise<void> {
  if (!user.walletAddress) return
  try {
    await db.prepare("UPDATE users SET wallet_address = ? WHERE uid = ?").bind(user.walletAddress, user.uid).run()
  } catch (e) {
    console.error("[login] wallet address not saved:", e)
  }
}

export interface PaymentRecord {
  paymentId: string
  uid: string
  serviceId: string
  amount: number
  memo: string | null
  metadata: unknown
  status: "approved" | "completed" | "cancelled"
  txid: string | null
}

// A completed payment is never downgraded back to approved/cancelled.
export async function savePayment(db: D1DatabaseLike, p: PaymentRecord): Promise<void> {
  await db
    .prepare(
      `INSERT INTO payments (payment_id, uid, service_id, amount, memo, metadata, status, txid)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(payment_id) DO UPDATE SET
         status = excluded.status,
         txid = COALESCE(excluded.txid, payments.txid),
         updated_at = datetime('now')
       WHERE payments.status <> 'completed'`,
    )
    .bind(
      p.paymentId,
      p.uid,
      p.serviceId,
      p.amount,
      p.memo,
      p.metadata === undefined || p.metadata === null ? null : JSON.stringify(p.metadata),
      p.status,
      p.txid,
    )
    .run()
}
