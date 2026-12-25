import type { NextRequest } from "next/server"
import { getDb } from "@/lib/server/cloudflare"
import { HttpError } from "@/lib/server/errors"
import { readFile } from "@/lib/server/files"
import { errorResponse } from "@/lib/server/http"
import { parseRange, verifyFileLink } from "@/lib/server/signed-url"
import { reqId } from "@/lib/server/validate"

// Streams a stored file through a signed, short-lived link (no login header needed, so <video src> works).
// Supports byte ranges: Android media players require them to start and to seek.
export async function GET(request: NextRequest) {
  try {
    const url = new URL(request.url)
    const id = reqId(url.pathname.split("/").slice(-2, -1)[0], "file")
    if (!(await verifyFileLink(id, url.searchParams.get("exp"), url.searchParams.get("sig")))) throw new HttpError(403, "Link not found or expired")
    const file = await readFile(getDb(), id)
    if (!file) throw new HttpError(404, "File not found")
    const size = file.bytes.length
    const headers: Record<string, string> = {
      "Content-Type": file.mime,
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
      "Referrer-Policy": "no-referrer",
    }
    const range = parseRange(request.headers.get("range"), size)
    if (request.headers.get("range") && !range) return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${size}` } })
    if (range) {
      const part = file.bytes.subarray(range.start, range.end + 1)
      return new Response(part as unknown as BodyInit, { status: 206, headers: { ...headers, "Content-Range": `bytes ${range.start}-${range.end}/${size}`, "Content-Length": String(part.length) } })
    }
    return new Response(file.bytes as unknown as BodyInit, { headers: { ...headers, "Content-Length": String(size) } })
  } catch (error) {
    return errorResponse(error)
  }
}
