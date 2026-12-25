import type { D1DatabaseLike } from "@/lib/server/cloudflare"
import { HttpError } from "@/lib/server/errors"
import { route, type Route, type Row } from "@/lib/server/phase4"
import { requireRentals } from "@/lib/server/plans"
import { reqEnum, reqId } from "@/lib/server/validate"

// Owner side of the tenant / member portal: create, read and revoke the private link.
// The link is a 192-bit random token; anyone holding it can read (never change) that one lease / member's data.

export function newPortalToken(): string {
  const a = new Uint8Array(24)
  crypto.getRandomValues(a)
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("")
}

export async function setPortalLink(db: D1DatabaseLike, kind: "lease" | "member", refId: string, ownerUid: string): Promise<string> {
  const token = newPortalToken()
  await db.batch([
    db.prepare("DELETE FROM portal_links WHERE kind = ? AND ref_id = ?").bind(kind, refId),
    db.prepare("INSERT INTO portal_links (token, kind, ref_id, owner_uid) VALUES (?, ?, ?, ?)").bind(token, kind, refId, ownerUid),
  ])
  return token
}

export async function getPortalToken(db: D1DatabaseLike, kind: "lease" | "member", refId: string): Promise<string | null> {
  const r = await db.prepare("SELECT token FROM portal_links WHERE kind = ? AND ref_id = ?").bind(kind, refId).first<{ token: string }>()
  return r?.token ?? null
}

export async function revokePortalLink(db: D1DatabaseLike, kind: "lease" | "member", refId: string): Promise<void> {
  await db.prepare("DELETE FROM portal_links WHERE kind = ? AND ref_id = ?").bind(kind, refId).run()
}

export async function removePortal(db: D1DatabaseLike, kind: "lease" | "member", refId: string): Promise<void> {
  await db.batch([
    db.prepare("DELETE FROM portal_links WHERE kind = ? AND ref_id = ?").bind(kind, refId),
    db.prepare("DELETE FROM portal_requests WHERE kind = ? AND ref_id = ?").bind(kind, refId),
  ])
}

async function ownLeaseId(db: D1DatabaseLike, uid: string, id: string): Promise<string> {
  const l = await db.prepare("SELECT id FROM rental_leases WHERE id = ? AND owner_uid = ?").bind(id, uid).first<{ id: string }>()
  if (!l) throw new HttpError(404, "Lease not found")
  return l.id
}

export const portalOwnerRoutes: Route[] = [
  route("GET", "/leases/:id/portal", 200, async (c) => {
    const id = await ownLeaseId(c.db, c.user.uid, reqId(c.p.id, "id"))
    const requests = (await c.db.prepare("SELECT id, title, body, status, created_at FROM portal_requests WHERE kind = 'lease' AND ref_id = ? ORDER BY created_at DESC LIMIT 30").bind(id).all<Row>()).results ?? []
    return { token: await getPortalToken(c.db, "lease", id), requests }
  }),
  route("POST", "/leases/:id/portal", 201, async (c) => {
    await requireRentals(c)
    const id = await ownLeaseId(c.db, c.user.uid, reqId(c.p.id, "id"))
    return { token: await setPortalLink(c.db, "lease", id, c.user.uid) }
  }),
  route("DELETE", "/leases/:id/portal", 200, async (c) => {
    const id = await ownLeaseId(c.db, c.user.uid, reqId(c.p.id, "id"))
    await revokePortalLink(c.db, "lease", id)
    return { ok: true }
  }),
  route("PATCH", "/portal-requests/:id", 200, async (c) => {
    const id = reqId(c.p.id, "id")
    const status = reqEnum(c.body.status, "status", ["open", "done"] as const)
    const r = await c.db
      .prepare("SELECT q.id FROM portal_requests q JOIN rental_leases l ON l.id = q.ref_id WHERE q.id = ? AND q.kind = 'lease' AND l.owner_uid = ?")
      .bind(id, c.user.uid)
      .first()
    if (!r) throw new HttpError(404, "Request not found")
    await c.db.prepare("UPDATE portal_requests SET status = ? WHERE id = ?").bind(status, id).run()
    return { ok: true }
  }),
]
