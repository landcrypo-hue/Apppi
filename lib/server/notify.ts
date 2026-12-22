import type { D1DatabaseLike, D1StatementLike } from "@/lib/server/cloudflare"

export interface NotificationInput {
  kind: string
  title: string
  body?: string | null
  link?: string | null
}

export function notifyStatements(db: D1DatabaseLike, uids: Array<string | null | undefined>, n: NotificationInput): D1StatementLike[] {
  const unique = Array.from(new Set(uids.filter((u): u is string => typeof u === "string" && u.length > 0)))
  return unique.map((uid) =>
    db
      .prepare("INSERT INTO notifications (uid, kind, title, body, link) VALUES (?, ?, ?, ?, ?)")
      .bind(uid, n.kind, n.title.slice(0, 160), n.body ? n.body.slice(0, 500) : null, n.link ?? null),
  )
}

// Best-effort: a notification failure must never break the main action.
export async function notify(db: D1DatabaseLike, uids: Array<string | null | undefined>, n: NotificationInput): Promise<void> {
  try {
    const stmts = notifyStatements(db, uids, n)
    if (stmts.length) await db.batch(stmts)
  } catch (e) {
    console.error("[notify]", e)
  }
}
