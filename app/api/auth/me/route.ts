import { type NextRequest, NextResponse } from "next/server"
import { errorResponse } from "@/lib/server/http"
import { requireUser } from "@/lib/server/pi-api"

// Used on page load to check that a stored session is still valid.
export async function GET(request: NextRequest) {
  try {
    const user = await requireUser(request)
    return NextResponse.json(
      { id: user.uid, username: user.username, credits_balance: 0, terms_accepted: true },
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch (error) {
    return errorResponse(error)
  }
}
