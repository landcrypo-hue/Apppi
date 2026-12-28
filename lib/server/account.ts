import type { D1DatabaseLike, D1StatementLike } from "@/lib/server/cloudflare"
import { HttpError } from "@/lib/server/errors"
import { dispatch, route, type Ctx, type Route } from "@/lib/server/phase4"

// "My data": export and account deletion. Both only ever touch the caller's own rows.

const EXPORT_LIMIT = 5000

type Row = Record<string, unknown>

const ME_MEMBER = "(m.uid = ?1 OR (m.uid IS NULL AND m.pi_username IS NOT NULL AND lower(m.pi_username) = lower(?2)))"

async function all(db: D1DatabaseLike, sql: string, ...v: unknown[]): Promise<Row[]> {
  return ((await db.prepare(`${sql} LIMIT ${EXPORT_LIMIT}`).bind(...v).all<Row>()).results ?? []) as Row[]
}

export async function exportMyData(c: Ctx) {
  const uid = c.user.uid
  const u = c.user.username
  const db = c.db
  const sections: Record<string, Row[]> = {
    residences: await all(db, `SELECT r.name AS residence, r.city, m.role, m.title, m.full_name, m.phone, m.email FROM syndic_members m JOIN residences r ON r.id = m.residence_id WHERE ${ME_MEMBER}`, uid, u),
    rental_properties: await all(db, "SELECT id, name, kind, address, city, created_at FROM rental_properties WHERE owner_uid = ?", uid),
    rental_leases: await all(db, "SELECT id, property_id, tenant_name, tenant_phone, tenant_email, rent_cents, charges_cents, currency, due_day, start_date FROM rental_leases WHERE owner_uid = ?", uid),
    rental_payments: await all(db, "SELECT id, lease_id, period, amount_cents, method, paid_at, note FROM rental_payments WHERE owner_uid = ?", uid),
    rental_expenses: await all(db, "SELECT id, property_id, amount_cents, currency, category, spent_at, note FROM rental_expenses WHERE owner_uid = ?", uid),
    rental_receipts: await all(db, "SELECT number, payment_id, created_at FROM rental_receipts WHERE owner_uid = ?", uid),
    letters: await all(db, "SELECT number, kind, created_at FROM letters WHERE owner_uid = ?", uid),
    procedures: await all(db, "SELECT id, kind, title, notes, due_date, status, created_at FROM procedures WHERE uid = ?", uid),
    documents_expiry: await all(db, "SELECT label, expires_on, remind_days FROM doc_expiries WHERE uid = ?", uid),
    files: await all(db, "SELECT id, name, mime, size, created_at FROM files WHERE owner_uid = ?", uid),
    places: await all(db, "SELECT name, category, address, city, phone, notes, status FROM pi_places WHERE owner_uid = ?", uid),
    tickets: await all(db, "SELECT id, subject, category, status, created_at FROM tickets WHERE uid = ?", uid),
    notifications: await all(db, "SELECT kind, title, body, created_at FROM notifications WHERE uid = ? ORDER BY created_at DESC", uid),
    payments: await all(db, "SELECT * FROM payments WHERE uid = ?", uid),
    plans: await all(db, "SELECT plan, tier, ends_at FROM plan_subscriptions WHERE uid = ?", uid),
    professional_profile: await all(db, "SELECT display_name, category, city, country, languages, bio, phone, whatsapp, listed, status, created_at FROM pro_profiles WHERE uid = ?", uid),
    professional_services: await all(db, "SELECT title, price_cents FROM pro_offers WHERE uid = ?", uid),
    professional_requests_received: await all(db, "SELECT client_username, offer_title, message, status, reply, created_at FROM pro_requests WHERE pro_uid = ?", uid),
    professional_requests_sent: await all(db, "SELECT offer_title, message, status, reply, created_at FROM pro_requests WHERE client_uid = ?", uid),
    professional_reviews_received: await all(db, "SELECT client_username, rating, comment, created_at FROM pro_reviews WHERE pro_uid = ?", uid),
    professional_reviews_given: await all(db, "SELECT rating, comment, created_at FROM pro_reviews WHERE client_uid = ?", uid),
    professional_jobs: await all(db, "SELECT title, amount_cents, commission_cents, status, created_at, paid_at, delivered_at, confirmed_at, refused_at, closed_at FROM pro_jobs WHERE pro_uid = ? OR client_uid = ?", uid, uid),
    professional_reports_sent: await all(db, "SELECT kind, reason, created_at FROM pro_reports WHERE reporter_uid = ?", uid),
  }
  let profile = await db.prepare("SELECT uid, username, wallet_address, created_at, last_login_at FROM users WHERE uid = ?").bind(uid).first<Row>().catch(() => null)
  if (!profile) profile = await db.prepare("SELECT uid, username, created_at, last_login_at FROM users WHERE uid = ?").bind(uid).first<Row>()
  return {
    export: {
      generated_at: new Date().toISOString(),
      note: "Your data in Eservices. Files themselves (photos, scans) are not included, only their list.",
      profile: profile ?? { uid, username: u },
      sections,
    },
  }
}

interface Blocker { id: string; name: string; reason: "others" | "president" }

// A residence we cannot just walk away from: the last manager of a residence that has other people,
// or the president of a bureau with other managers (the presidency must be handed over first).
async function residenceStatus(c: Ctx) {
  const mine = await c.db
    .prepare(`SELECT m.id AS mid, m.role, m.title, r.id AS rid, r.name FROM syndic_members m JOIN residences r ON r.id = m.residence_id WHERE ${ME_MEMBER}`)
    .bind(c.user.uid, c.user.username)
    .all<{ mid: string; role: string; title: string | null; rid: string; name: string }>()
  const blockers: Blocker[] = []
  const purge: string[] = []
  const leave: Array<{ mid: string; manager: boolean }> = []
  for (const m of mine.results ?? []) {
    if (m.role !== "manager") { leave.push({ mid: m.mid, manager: false }); continue }
    const others = await c.db
      .prepare("SELECT COUNT(*) AS n, SUM(CASE WHEN role = 'manager' THEN 1 ELSE 0 END) AS mgr FROM syndic_members WHERE residence_id = ? AND id <> ?")
      .bind(m.rid, m.mid)
      .first<{ n: number; mgr: number | null }>()
    const n = others?.n ?? 0
    const mgr = others?.mgr ?? 0
    if (n === 0) purge.push(m.rid)
    else if (mgr === 0) blockers.push({ id: m.rid, name: m.name, reason: "others" })
    else if ((m.title ?? "treasurer") === "president") blockers.push({ id: m.rid, name: m.name, reason: "president" })
    else leave.push({ mid: m.mid, manager: true })
  }
  return { blockers, purge, leave }
}

function purgeResidence(db: D1DatabaseLike, rid: string): D1StatementLike[] {
  const by = (sql: string) => db.prepare(sql).bind(rid)
  return [
    by("DELETE FROM portal_links WHERE kind = 'member' AND ref_id IN (SELECT id FROM syndic_members WHERE residence_id = ?)"),
    by("DELETE FROM portal_requests WHERE kind = 'member' AND ref_id IN (SELECT id FROM syndic_members WHERE residence_id = ?)"),
    by("DELETE FROM invoice_lines WHERE invoice_id IN (SELECT id FROM invoices WHERE residence_id = ?)"),
    by("DELETE FROM charge_lines WHERE call_id IN (SELECT id FROM charge_calls WHERE residence_id = ?)"),
    by("DELETE FROM syndic_payments WHERE residence_id = ?"),
    by("DELETE FROM invoices WHERE residence_id = ?"),
    by("DELETE FROM charge_calls WHERE residence_id = ?"),
    by("DELETE FROM expenses WHERE residence_id = ?"),
    by("DELETE FROM syndic_documents WHERE residence_id = ?"),
    by("DELETE FROM incidents WHERE residence_id = ?"),
    by("DELETE FROM announcements WHERE residence_id = ?"),
    by("DELETE FROM meetings WHERE residence_id = ?"),
    by("DELETE FROM units WHERE residence_id = ?"),
    by("DELETE FROM buildings WHERE residence_id = ?"),
    by("DELETE FROM syndic_audit WHERE residence_id = ?"),
    by("DELETE FROM syndic_incomes WHERE residence_id = ?"),
    by("DELETE FROM syndic_suppliers WHERE residence_id = ?"),
    by("DELETE FROM syndic_members WHERE residence_id = ?"),
    by("DELETE FROM syndic_subscriptions WHERE residence_id = ?"),
    by("DELETE FROM residences WHERE id = ?"),
  ]
}

// Files still used by a residence that outlives the account must stay (the residence's documents are not mine alone).
const KEEP_FILES = "id NOT IN (SELECT file_id FROM syndic_documents UNION SELECT file_id FROM expenses WHERE file_id IS NOT NULL UNION SELECT photo_file_id FROM incidents WHERE photo_file_id IS NOT NULL UNION SELECT minutes_file_id FROM meetings WHERE minutes_file_id IS NOT NULL)"

const routes: Route[] = [
  route("GET", "/export", 200, async (c) => exportMyData(c)),

  route("GET", "/delete-check", 200, async (c) => {
    const s = await residenceStatus(c)
    return { blockers: s.blockers, will_delete_residences: s.purge.length, will_leave: s.leave.length }
  }),

  route("POST", "/delete", 200, async (c) => {
    if (String(c.body.confirm ?? "").trim().toLowerCase() !== c.user.username.trim().toLowerCase() || !c.user.username) throw new HttpError(400, "Type your username to confirm deletion")
    const admin = await c.db.prepare("SELECT 1 AS ok FROM admins WHERE uid = ?").bind(c.user.uid).first()
    if (admin) throw new HttpError(403, "Administrator accounts cannot be deleted here")
    const s = await residenceStatus(c)
    if (s.blockers.length) throw new HttpError(409, "Hand over or delete your residences first")
    const money = await c.db.prepare("SELECT COUNT(*) AS n FROM pro_jobs WHERE (pro_uid = ? OR client_uid = ?) AND status IN ('proposed','paid','delivered','confirmed','refused','refunding')").bind(c.user.uid, c.user.uid).first<{ n: number }>()
    if (Number(money?.n ?? 0) > 0) throw new HttpError(409, "Finish or cancel your paid services before deleting your account")
    const uid = c.user.uid
    const d = (sql: string, ...v: unknown[]) => c.db.prepare(sql).bind(...v)
    const mineProps = "(SELECT id FROM rental_properties WHERE owner_uid = ?)"
    const mineLeases = "(SELECT id FROM rental_leases WHERE owner_uid = ?)"
    const stmts: D1StatementLike[] = []
    for (const rid of s.purge) stmts.push(...purgeResidence(c.db, rid))
    for (const l of s.leave) {
      stmts.push(
        l.manager
          ? d("DELETE FROM syndic_members WHERE id = ?", l.mid)
          : d("UPDATE syndic_members SET uid = NULL, pi_username = NULL WHERE id = ?", l.mid),
      )
    }
    stmts.push(
      d(`DELETE FROM portal_requests WHERE kind = 'lease' AND ref_id IN ${mineLeases}`, uid),
      d("DELETE FROM portal_links WHERE owner_uid = ?", uid),
      d("DELETE FROM rental_inspection_items WHERE owner_uid = ?", uid),
      d("DELETE FROM rental_inspections WHERE owner_uid = ?", uid),
      d("DELETE FROM rental_expenses WHERE owner_uid = ?", uid),
      d("DELETE FROM rental_receipts WHERE owner_uid = ?", uid),
      d("DELETE FROM rental_payments WHERE owner_uid = ?", uid),
      d("DELETE FROM rental_media WHERE owner_uid = ?", uid),
      d("DELETE FROM rental_leases WHERE owner_uid = ?", uid),
      d(`DELETE FROM rental_properties WHERE id IN ${mineProps}`, uid),
      d("DELETE FROM letters WHERE owner_uid = ?", uid),
      d("DELETE FROM procedure_items WHERE procedure_id IN (SELECT id FROM procedures WHERE uid = ?)", uid),
      d("DELETE FROM procedures WHERE uid = ?", uid),
      d("DELETE FROM doc_expiries WHERE uid = ?", uid),
      d("DELETE FROM reminder_snoozes WHERE uid = ?", uid),
      d("DELETE FROM notifications WHERE uid = ?", uid),
      d("DELETE FROM ticket_messages WHERE ticket_id IN (SELECT id FROM tickets WHERE uid = ?)", uid),
      d("DELETE FROM tickets WHERE uid = ?", uid),
      d("DELETE FROM pi_place_votes WHERE uid = ?", uid),
      d("DELETE FROM pi_places WHERE owner_uid = ?", uid),
      d("DELETE FROM upload_parts WHERE owner_uid = ?", uid),
      d(`DELETE FROM file_shares WHERE file_id IN (SELECT id FROM files WHERE owner_uid = ?)`, uid),
      d(`DELETE FROM file_chunks WHERE file_id IN (SELECT id FROM files WHERE owner_uid = ? AND ${KEEP_FILES})`, uid),
      d(`DELETE FROM files WHERE owner_uid = ? AND ${KEEP_FILES}`, uid),
      d("DELETE FROM plan_grace WHERE uid = ?", uid),
      d("DELETE FROM plan_subscriptions WHERE uid = ?", uid),
      d("DELETE FROM referral_credits WHERE uid = ?", uid),
      d("DELETE FROM referral_codes WHERE uid = ?", uid),
      d("DELETE FROM referrals WHERE invitee_uid = ? OR referrer_uid = ?", uid, uid),
      d("DELETE FROM pro_offers WHERE uid = ?", uid),
      d("DELETE FROM pro_photos WHERE uid = ?", uid),
      d("DELETE FROM pro_profiles WHERE uid = ?", uid),
      d("DELETE FROM pro_requests WHERE pro_uid = ? OR client_uid = ?", uid, uid),
      d("DELETE FROM pro_reports WHERE pro_uid = ? OR reporter_uid = ?", uid, uid),
      d("DELETE FROM pro_reviews WHERE pro_uid = ? OR client_uid = ?", uid, uid),
      d("DELETE FROM users WHERE uid = ?", uid),
    )
    await c.db.batch(stmts)
    return { deleted: true, residences_deleted: s.purge.length }
  }),
]

export const handleAccount = (request: Request) => dispatch(request, /^\/api\/account/, routes)
