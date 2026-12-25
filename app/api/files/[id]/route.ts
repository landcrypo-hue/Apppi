import type { NextRequest } from "next/server"
import { getDb } from "@/lib/server/cloudflare"
import { HttpError } from "@/lib/server/errors"
import { canReadFile, readFile } from "@/lib/server/files"
import { errorResponse, jsonOk } from "@/lib/server/http"
import { requireUser } from "@/lib/server/pi-api"
import { signFileLink } from "@/lib/server/signed-url"
import { reqId } from "@/lib/server/validate"

export async function GET(request: NextRequest) {
  try {
    const user = await requireUser(request)
    const id = reqId(new URL(request.url).pathname.split("/").pop(), "file")
    const db = getDb()
    if (!(await canReadFile(db, user, id))) throw new HttpError(404, "File not found")
    const file = await readFile(db, id)
    if (!file) throw new HttpError(404, "File not found")
    return new Response(file.bytes as unknown as BodyInit, {
      headers: {
        "Content-Type": file.mime,
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox",
      },
    })
  } catch (error) {
    return errorResponse(error)
  }
}

// Returns a signed streaming URL (10 minutes) for a file the user may read.
export async function POST(request: NextRequest) {
  try {
    const user = await requireUser(request)
    const id = reqId(new URL(request.url).pathname.split("/").pop(), "file")
    if (!(await canReadFile(getDb(), user, id))) throw new HttpError(404, "File not found")
    const { exp, sig } = await signFileLink(id)
    return jsonOk({ url: `${new URL(request.url).origin}/api/files/${id}/stream?exp=${exp}&sig=${sig}`, expiresInMinutes: 10 })
  } catch (error) {
    return errorResponse(error)
  }
}
