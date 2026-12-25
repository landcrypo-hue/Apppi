import type { NextRequest } from "next/server"
import { getDb } from "@/lib/server/cloudflare"
import { finishUpload, uploadPart } from "@/lib/server/files"
import { HttpError } from "@/lib/server/errors"
import { errorResponse, jsonOk, readJson } from "@/lib/server/http"
import { requireUser } from "@/lib/server/pi-api"

// Multipart upload for videos. Body: { action: "part", upload_id, idx, data } or { action: "finish", upload_id, name, mime, size }
export async function POST(request: NextRequest) {
  try {
    const user = await requireUser(request)
    const body = await readJson(request)
    if (body.action === "part") return jsonOk(await uploadPart(getDb(), user, body), 201)
    if (body.action === "finish") return jsonOk({ file: await finishUpload(getDb(), user, body) }, 201)
    throw new HttpError(400, "Invalid action")
  } catch (error) {
    return errorResponse(error)
  }
}
