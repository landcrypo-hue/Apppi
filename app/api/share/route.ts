import type { NextRequest } from "next/server"
import { getDb } from "@/lib/server/cloudflare"
import { errorResponse, jsonOk, readJson } from "@/lib/server/http"
import { requireUser } from "@/lib/server/pi-api"
import { createShare } from "@/lib/server/share"

// Body: { name, mime, data: <base64> } -> { url, expiresInMinutes }
export async function POST(request: NextRequest) {
  try {
    const user = await requireUser(request)
    const body = await readJson(request)
    const { token, expiresInMinutes } = await createShare(getDb(), user, body)
    return jsonOk({ url: `${new URL(request.url).origin}/api/share/${token}`, expiresInMinutes }, 201)
  } catch (error) {
    return errorResponse(error)
  }
}
