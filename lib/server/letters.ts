import { SERVICE_PRICES } from "@/lib/server/catalog"
import { HttpError } from "@/lib/server/errors"
import { dispatch, route, type Route, type Row } from "@/lib/server/phase4"
import { reqEnum, reqId } from "@/lib/server/validate"

export const LETTER_KINDS = ["unpaid_rent", "leave_notice", "residence_cert", "syndic_complaint"] as const
export const FREE_LETTERS = 2

async function freeLeft(db: import("@/lib/server/cloudflare").D1DatabaseLike, uid: string): Promise<number> {
  const r = await db.prepare("SELECT COUNT(*) AS n FROM letters WHERE owner_uid = ? AND pi_payment_id IS NULL").bind(uid).first<{ n: number }>()
  return Math.max(0, FREE_LETTERS - (r?.n ?? 0))
}

const routes: Route[] = [
  route("GET", "/", 200, async (c) => {
    const letters = (await c.db.prepare("SELECT number, kind, created_at FROM letters WHERE owner_uid = ? ORDER BY seq DESC LIMIT 30").bind(c.user.uid).all<Row>()).results ?? []
    return { letters, freeLeft: await freeLeft(c.db, c.user.uid), price: SERVICE_PRICES.letter }
  }),

  // Registers a generated letter (numbering + quota). The text itself stays on the device.
  route("POST", "/", 201, async (c) => {
    const kind = reqEnum(c.body.kind, "kind", LETTER_KINDS)
    let piPaymentId: string | null = null
    if ((await freeLeft(c.db, c.user.uid)) <= 0) {
      const pid = typeof c.body.pi_payment_id === "string" ? c.body.pi_payment_id : ""
      if (!pid) throw new HttpError(402, "Payment required")
      const nonce = reqId(c.body.nonce, "nonce")
      const paid = await c.db
        .prepare("SELECT payment_id FROM payments WHERE payment_id = ? AND uid = ? AND service_id = 'letter' AND status = 'completed' AND json_extract(metadata, '$.letterNonce') = ?")
        .bind(pid, c.user.uid, nonce)
        .first()
      if (!paid) throw new HttpError(402, "No completed Pi payment found for this letter")
      const used = await c.db.prepare("SELECT 1 AS ok FROM letters WHERE pi_payment_id = ?").bind(pid).first()
      if (used) throw new HttpError(409, "This Pi payment was already used")
      piPaymentId = pid
    }
    const id = crypto.randomUUID()
    for (let attempt = 0; attempt < 3; attempt++) {
      const mx = await c.db.prepare("SELECT COALESCE(MAX(seq), 0) AS m FROM letters WHERE owner_uid = ?").bind(c.user.uid).first<{ m: number }>()
      const seq = (mx?.m ?? 0) + 1
      const number = `LT-${new Date().getUTCFullYear()}-${String(seq).padStart(5, "0")}`
      try {
        await c.db.prepare("INSERT INTO letters (id, owner_uid, seq, number, kind, pi_payment_id) VALUES (?, ?, ?, ?, ?, ?)").bind(id, c.user.uid, seq, number, kind, piPaymentId).run()
        return { letter: { number, kind }, freeLeft: await freeLeft(c.db, c.user.uid) }
      } catch (e) {
        if (attempt === 2 || !/UNIQUE/i.test(String((e as Error).message))) throw e
      }
    }
    throw new HttpError(500, "Could not register the letter")
  }),
]

export const handleLetters = (request: Request) => dispatch(request, /^\/api\/letters/, routes)
