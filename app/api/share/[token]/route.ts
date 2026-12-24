import type { NextRequest } from "next/server"
import { getDb } from "@/lib/server/cloudflare"
import { errorResponse } from "@/lib/server/http"
import { readShare } from "@/lib/server/share"

export async function GET(request: NextRequest) {
  try {
    const tok = new URL(request.url).pathname.split("/").pop() || ""
    const file = await readShare(getDb(), tok)
    const headers: Record<string, string> = {
      "Content-Type": file.mime,
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
    }
    return new Response(file.bytes as unknown as BodyInit, { headers })
  } catch (error) {
    return errorResponse(error)
  }
}
