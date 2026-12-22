import type { NextRequest } from "next/server"
import { getDb } from "@/lib/server/cloudflare"
import { errorResponse, jsonOk, readJson } from "@/lib/server/http"
import { requireUser } from "@/lib/server/pi-api"

export async function GET(request: NextRequest) {
  try {
    const user = await requireUser(request)
    const db = getDb()
    const rows = await db.prepare("SELECT id, kind, title, body, link, read_at, created_at FROM notifications WHERE uid = ? ORDER BY id DESC LIMIT 50").bind(user.uid).all()
    const unread = await db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE uid = ? AND read_at IS NULL").bind(user.uid).first<{ n: number }>()
    return jsonOk({ items: rows.results ?? [], unread: unread?.n ?? 0 })
  } catch (error) {
    return errorResponse(error)
  }
}

// Body: { all: true } or { ids: [1,2,3] }
export async function POST(request: NextRequest) {
  try {
    const user = await requireUser(request)
    const body = await readJson(request)
    const db = getDb()
    if (body.all === true) {
      await db.prepare("UPDATE notifications SET read_at = datetime('now') WHERE uid = ? AND read_at IS NULL").bind(user.uid).run()
    } else if (Array.isArray(body.ids)) {
      const ids = body.ids.filter((n): n is number => Number.isInteger(n)).slice(0, 50)
      for (const id of ids) {
        await db.prepare("UPDATE notifications SET read_at = datetime('now') WHERE id = ? AND uid = ? AND read_at IS NULL").bind(id, user.uid).run()
      }
    }
    return jsonOk({ ok: true })
  } catch (error) {
    return errorResponse(error)
  }
}
