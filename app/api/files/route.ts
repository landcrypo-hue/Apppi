import type { NextRequest } from "next/server"
import { getDb } from "@/lib/server/cloudflare"
import { saveFile } from "@/lib/server/files"
import { errorResponse, jsonOk, readJson } from "@/lib/server/http"
import { requireUser } from "@/lib/server/pi-api"

// Body: { name, mime, data: <base64 without prefix> }
export async function POST(request: NextRequest) {
  try {
    const user = await requireUser(request)
    const body = await readJson(request)
    const file = await saveFile(getDb(), user, body)
    return jsonOk({ file }, 201)
  } catch (error) {
    return errorResponse(error)
  }
}
