import { type NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/server/cloudflare"
import { saveWalletAddress, upsertUser } from "@/lib/server/db"
import { errorResponse } from "@/lib/server/http"
import { requireUser } from "@/lib/server/pi-api"

// Verifies the Pi access token with Pi Network, then records the user.
export async function POST(request: NextRequest) {
  try {
    const user = await requireUser(request)
    const db = getDb()
    await upsertUser(db, user)
    await saveWalletAddress(db, user)
    if (user.username) {
      try {
        await db
          .prepare("UPDATE syndic_members SET uid = ? WHERE uid IS NULL AND pi_username IS NOT NULL AND lower(pi_username) = lower(?)")
          .bind(user.uid, user.username)
          .run()
      } catch (e) {
        console.error("[login] membership binding skipped:", e)
      }
    }
    return NextResponse.json(
      { id: user.uid, username: user.username, credits_balance: 0, terms_accepted: true },
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch (error) {
    return errorResponse(error)
  }
}
