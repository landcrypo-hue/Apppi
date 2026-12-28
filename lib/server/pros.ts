import { HttpError } from "@/lib/server/errors"
import { notify } from "@/lib/server/notify"
import { dispatch, route, type Ctx, type Route, type Row } from "@/lib/server/phase4"
import { jobRoutes, jobsConfig, proPaymentsEnabled, settleDue, autoAt } from "@/lib/server/pro-jobs"
import { assertCleanText } from "@/lib/server/pro-text"
import { optStr, reqEnum, reqId, reqMoney, reqStr } from "@/lib/server/validate"

// Switch: when false, phone and WhatsApp are neither collected nor shown (use if Pi asks to remove external contact).
export const EXTERNAL_CONTACT_ENABLED = true

export const PRO_CATEGORIES = ["construction", "plumbing", "electricity", "painting", "cleaning", "moving", "repair", "translation", "paperwork", "tutoring", "digital", "transport", "other"] as const
export const PRO_LANGS = ["fr", "en", "ar"] as const
const REPORT_REASONS = ["spam", "inappropriate", "scam", "fake", "other"] as const

const MAX_OFFERS = 10
const MAX_REQUESTS_PER_DAY = 10
const MAX_REPORTS_PER_DAY = 10
const MAX_PENDING_PER_PRO = 50
const HIDE_AFTER_PROFILE_REPORTS = 3
const HIDE_PHOTO_AFTER_REPORTS = 2
const PAGE = 20
const REVIEWS_PAGE = 10
const REVIEW_COOLDOWN_DAYS = 90 // one review per client and professional every 90 days
const BADGE_RECOMMENDED = { min: 5, avg: 4.0 }
const BADGE_TOP = { min: 15, avg: 4.6 }
const BADGE_FAST = { minAnswered: 5, share: 0.8 } // 80% of requests answered within 24 h
const SUSPEND_MIN_REVIEWS = 8
const SUSPEND_BELOW_AVG = 2.5
const MAX_PRICE_CENTS = 1_000_000 // 10,000 Pi
const PHONE_RE = /^\+?[0-9][0-9 ]{6,17}$/

const newPid = () => crypto.randomUUID().replace(/-/g, "").slice(0, 12)
const like = (s: string) => "%" + s.replace(/[\\%_]/g, (m) => "\\" + m) + "%"

function phoneOrNull(v: unknown, field: string): string | null {
  if (!EXTERNAL_CONTACT_ENABLED) return null
  const s = optStr(v, field, 24)
  if (!s) return null
  if (!PHONE_RE.test(s)) throw new HttpError(400, `Invalid ${field}: phone number`)
  return s.replace(/\s+/g, " ")
}

function langsOf(v: unknown): string {
  const arr = Array.isArray(v) ? v : []
  const out = Array.from(new Set(arr.filter((x): x is string => typeof x === "string" && (PRO_LANGS as readonly string[]).includes(x))))
  if (!out.length) throw new HttpError(400, "Invalid languages: choose at least one")
  return out.join(",")
}

function jpegDataUrl(v: unknown, field: string, maxChars: number): string {
  if (typeof v !== "string" || !v.startsWith("data:image/jpeg;base64,")) throw new HttpError(400, `Invalid ${field}`)
  const b64 = v.slice("data:image/jpeg;base64,".length)
  if (!b64 || b64.length > maxChars || b64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) throw new HttpError(400, `Invalid ${field}`)
  let head: string
  try {
    head = atob(b64.slice(0, 8))
  } catch {
    throw new HttpError(400, `Invalid ${field}`)
  }
  if (head.charCodeAt(0) !== 0xff || head.charCodeAt(1) !== 0xd8 || head.charCodeAt(2) !== 0xff) throw new HttpError(400, `Invalid ${field}`)
  return v
}

interface OfferIn { title: string; price_cents: number }
function parseOffers(v: unknown): OfferIn[] {
  if (v === undefined || v === null) return []
  if (!Array.isArray(v)) throw new HttpError(400, "Invalid offers")
  if (v.length > MAX_OFFERS) throw new HttpError(400, "Too many services")
  return v.map((o, i) => {
    const r = (o ?? {}) as Record<string, unknown>
    const title = reqStr(r.title, `service ${i + 1}`, 80)
    assertCleanText(title)
    const price_cents = reqMoney(r.price, `price ${i + 1}`)
    if (price_cents > MAX_PRICE_CENTS) throw new HttpError(400, "Price too high")
    return { title, price_cents }
  })
}

async function offersOf(c: Ctx, uid: string) {
  const r = await c.db.prepare("SELECT id, title, price_cents FROM pro_offers WHERE uid = ? ORDER BY position, rowid").bind(uid).all<Row>()
  return r.results ?? []
}

function publicProfile(p: Row, photo: string | null) {
  return {
    pid: p.pid,
    display_name: p.display_name,
    category: p.category,
    city: p.city,
    country: p.country,
    languages: String(p.languages || "").split(",").filter(Boolean),
    bio: p.bio,
    photo,
    created_at: p.created_at,
  }
}

async function visibleByPid(c: Ctx, pid: string): Promise<Row> {
  const p = await c.db.prepare("SELECT * FROM pro_profiles WHERE pid = ?").bind(pid).first<Row>()
  if (!p) throw new HttpError(404, "Professional not found")
  if (p.uid !== c.user.uid && (p.status !== "active" || !p.listed)) throw new HttpError(404, "Professional not found")
  return p
}


interface Rating { avg: number; count: number }

async function ratingOf(c: Ctx, uid: string): Promise<Rating> {
  const r = await c.db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(rating),0) AS s FROM pro_reviews WHERE pro_uid = ?").bind(uid).first<Row>()
  const count = Number(r?.n ?? 0)
  return { count, avg: count ? Math.round((Number(r?.s ?? 0) / count) * 10) / 10 : 0 }
}

// Badges are computed from the data, never set by hand.
async function badgesOf(c: Ctx, uid: string, rating: Rating): Promise<string[]> {
  const out: string[] = []
  if (rating.count >= BADGE_TOP.min && rating.avg >= BADGE_TOP.avg) out.push("top")
  else if (rating.count >= BADGE_RECOMMENDED.min && rating.avg >= BADGE_RECOMMENDED.avg) out.push("recommended")
  const f = await c.db
    .prepare(
      `SELECT COUNT(*) AS n, COALESCE(SUM(CASE WHEN (julianday(responded_at) - julianday(created_at)) <= 1 THEN 1 ELSE 0 END),0) AS fast
       FROM pro_requests WHERE pro_uid = ? AND status IN ('accepted','declined') AND responded_at IS NOT NULL AND created_at > datetime('now','-90 days')`,
    )
    .bind(uid)
    .first<Row>()
  const n = Number(f?.n ?? 0)
  if (n >= BADGE_FAST.minAnswered && Number(f?.fast ?? 0) / n >= BADGE_FAST.share) out.push("fast")
  return out
}

async function reviewsOf(c: Ctx, uid: string, offset: number) {
  const r = await c.db
    .prepare("SELECT id, client_username, rating, comment, created_at FROM pro_reviews WHERE pro_uid = ? ORDER BY created_at DESC LIMIT ? OFFSET ?")
    .bind(uid, REVIEWS_PAGE + 1, offset)
    .all<Row>()
  const rows = r.results ?? []
  return { reviews: rows.slice(0, REVIEWS_PAGE), more: rows.length > REVIEWS_PAGE }
}

// Automatic protection: a profile with many low ratings is taken off the directory.
async function suspendIfLow(c: Ctx, uid: string) {
  const r = await ratingOf(c, uid)
  if (r.count >= SUSPEND_MIN_REVIEWS && r.avg < SUSPEND_BELOW_AVG) {
    const cur = await c.db.prepare("SELECT status FROM pro_profiles WHERE uid = ?").bind(uid).first<Row>()
    if (cur?.status === "active") {
      await c.db.prepare("UPDATE pro_profiles SET status = 'suspended' WHERE uid = ?").bind(uid).run()
      await notify(c.db, [uid], { kind: "pro_suspended", title: "Your profile was removed from the directory after low ratings", body: "Contact support if you think this is a mistake.", link: "/services/pros/me" })
    }
  }
}

// Attaches the paid-service state (if any) to each request. Empty while payments are off.
async function withJobs(c: Ctx, rows: Row[]): Promise<Row[]> {
  if (!proPaymentsEnabled() || rows.length === 0) return rows
  await settleDue(c.db, c.user.uid)
  const ids = rows.map((x) => x.id)
  const r = await c.db.prepare(`SELECT * FROM pro_jobs WHERE request_id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all<Row>()
  const by = new Map((r.results ?? []).map((j) => [j.request_id as string, j]))
  return rows.map((x) => {
    const j = by.get(x.id)
    return j
      ? { ...x, job: { id: j.id, title: j.title, status: j.status, amount_cents: j.amount_cents, commission_cents: j.commission_cents, payout_cents: j.amount_cents - j.commission_cents, refuse_reason: j.refuse_reason, auto_at: autoAt(j) } }
      : x
  })
}

// ── Routes ─────────────────────────────────────────────────────────────────
const routes: Route[] = [
  route("GET", "/", 200, async (c) => {
    const q = (c.q.get("q") || "").trim().slice(0, 60)
    const cat = c.q.get("cat") || ""
    const offset = Math.max(0, Math.min(2000, Number(c.q.get("offset")) || 0))
    const where = ["p.status = 'active'", "p.listed = 1"]
    const args: unknown[] = []
    if (cat && (PRO_CATEGORIES as readonly string[]).includes(cat)) (where.push("p.category = ?"), args.push(cat))
    if (q) {
      where.push(`(p.display_name LIKE ? ESCAPE '\\' OR p.bio LIKE ? ESCAPE '\\' OR p.city LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM pro_offers o WHERE o.uid = p.uid AND o.title LIKE ? ESCAPE '\\'))`)
      const l = like(q)
      args.push(l, l, l, l)
    }
    const r = await c.db
      .prepare(
        `SELECT p.pid, p.display_name, p.category, p.city, p.country, p.languages, p.photo_hidden,
          (SELECT MIN(price_cents) FROM pro_offers o WHERE o.uid = p.uid) AS from_price_cents,
          (SELECT thumb FROM pro_photos ph WHERE ph.uid = p.uid) AS thumb,
          (SELECT COUNT(*) FROM pro_reviews rv WHERE rv.pro_uid = p.uid) AS review_count,
          (SELECT COALESCE(SUM(rating),0) FROM pro_reviews rv WHERE rv.pro_uid = p.uid) AS review_sum
         FROM pro_profiles p WHERE ${where.join(" AND ")}
         ORDER BY ((SELECT COALESCE(SUM(rating),0) FROM pro_reviews rv WHERE rv.pro_uid = p.uid) + 17.5) / ((SELECT COUNT(*) FROM pro_reviews rv WHERE rv.pro_uid = p.uid) + 5.0) DESC, p.updated_at DESC
         LIMIT ${PAGE + 1} OFFSET ${offset}`,
      )
      .bind(...args)
      .all<Row>()
    const rows = r.results ?? []
    return {
      pros: rows.slice(0, PAGE).map((x) => {
        const count = Number(x.review_count ?? 0)
        const avg = count ? Math.round((Number(x.review_sum ?? 0) / count) * 10) / 10 : 0
        return {
          pid: x.pid, display_name: x.display_name, category: x.category, city: x.city, country: x.country,
          languages: String(x.languages || "").split(",").filter(Boolean),
          from_price_cents: x.from_price_cents, thumb: x.photo_hidden ? null : x.thumb,
          rating: { avg, count },
          badge: count >= BADGE_TOP.min && avg >= BADGE_TOP.avg ? "top" : count >= BADGE_RECOMMENDED.min && avg >= BADGE_RECOMMENDED.avg ? "recommended" : null,
        }
      }),
      more: rows.length > PAGE,
    }
  }),

  route("GET", "/me", 200, async (c) => {
    const p = await c.db.prepare("SELECT * FROM pro_profiles WHERE uid = ?").bind(c.user.uid).first<Row>()
    if (!p) return { profile: null, contactEnabled: EXTERNAL_CONTACT_ENABLED }
    const ph = await c.db.prepare("SELECT photo FROM pro_photos WHERE uid = ?").bind(c.user.uid).first<Row>()
    const pending = await c.db.prepare("SELECT COUNT(*) AS n FROM pro_requests WHERE pro_uid = ? AND status = 'pending'").bind(c.user.uid).first<Row>()
    return {
      profile: { ...publicProfile(p, ph?.photo ?? null), phone: p.phone, whatsapp: p.whatsapp, listed: !!p.listed, status: p.status, photo_hidden: !!p.photo_hidden },
      offers: await offersOf(c, c.user.uid),
      pending: pending?.n ?? 0,
      contactEnabled: EXTERNAL_CONTACT_ENABLED,
    }
  }),

  route("POST", "/me", 200, async (c) => {
    const display_name = reqStr(c.body.display_name, "name", 60)
    const category = reqEnum(c.body.category, "category", PRO_CATEGORIES)
    const city = optStr(c.body.city, "city", 60)
    const country = optStr(c.body.country, "country", 60)
    const bio = optStr(c.body.bio, "description", 600)
    const languages = langsOf(c.body.languages)
    const phone = phoneOrNull(c.body.phone, "phone")
    const whatsapp = phoneOrNull(c.body.whatsapp, "whatsapp")
    const listed = c.body.listed === false ? 0 : 1
    for (const t of [display_name, city, country, bio]) assertCleanText(t)
    const offers = parseOffers(c.body.offers)
    const existing = await c.db.prepare("SELECT uid FROM pro_profiles WHERE uid = ?").bind(c.user.uid).first()
    const stmts = [
      existing
        ? c.db.prepare("UPDATE pro_profiles SET display_name=?, category=?, city=?, country=?, languages=?, bio=?, phone=?, whatsapp=?, listed=?, updated_at=datetime('now') WHERE uid=?").bind(display_name, category, city, country, languages, bio, phone, whatsapp, listed, c.user.uid)
        : c.db.prepare("INSERT INTO pro_profiles (uid, pid, display_name, category, city, country, languages, bio, phone, whatsapp, listed) VALUES (?,?,?,?,?,?,?,?,?,?,?)").bind(c.user.uid, newPid(), display_name, category, city, country, languages, bio, phone, whatsapp, listed),
      c.db.prepare("DELETE FROM pro_offers WHERE uid = ?").bind(c.user.uid),
      ...offers.map((o, i) => c.db.prepare("INSERT INTO pro_offers (id, uid, title, price_cents, position) VALUES (?,?,?,?,?)").bind(crypto.randomUUID(), c.user.uid, o.title, o.price_cents, i)),
    ]
    await c.db.batch(stmts)
    const p = await c.db.prepare("SELECT pid FROM pro_profiles WHERE uid = ?").bind(c.user.uid).first<Row>()
    return { pid: p?.pid }
  }),

  route("DELETE", "/me", 200, async (c) => {
    await c.db.batch([
      c.db.prepare("DELETE FROM pro_offers WHERE uid = ?").bind(c.user.uid),
      c.db.prepare("DELETE FROM pro_photos WHERE uid = ?").bind(c.user.uid),
      c.db.prepare("DELETE FROM pro_profiles WHERE uid = ?").bind(c.user.uid),
      c.db.prepare("UPDATE pro_requests SET status = 'cancelled' WHERE pro_uid = ? AND status = 'pending'").bind(c.user.uid),
    ])
    return { deleted: true }
  }),

  route("POST", "/me/photo", 200, async (c) => {
    const p = await c.db.prepare("SELECT uid FROM pro_profiles WHERE uid = ?").bind(c.user.uid).first()
    if (!p) throw new HttpError(400, "Create your profile first")
    const thumb = jpegDataUrl(c.body.thumb, "thumbnail", 16_000)
    const photo = jpegDataUrl(c.body.photo, "photo", 120_000)
    await c.db.batch([
      c.db.prepare("INSERT INTO pro_photos (uid, thumb, photo) VALUES (?,?,?) ON CONFLICT(uid) DO UPDATE SET thumb=excluded.thumb, photo=excluded.photo, updated_at=datetime('now')").bind(c.user.uid, thumb, photo),
      // a new photo starts clean: earlier photo reports belong to the old picture
      c.db.prepare("DELETE FROM pro_reports WHERE pro_uid = ? AND kind = 'photo'").bind(c.user.uid),
      c.db.prepare("UPDATE pro_profiles SET photo_hidden = 0, updated_at = datetime('now') WHERE uid = ?").bind(c.user.uid),
    ])
    return { saved: true }
  }),

  route("DELETE", "/me/photo", 200, async (c) => {
    await c.db.batch([
      c.db.prepare("DELETE FROM pro_photos WHERE uid = ?").bind(c.user.uid),
      c.db.prepare("DELETE FROM pro_reports WHERE pro_uid = ? AND kind = 'photo'").bind(c.user.uid),
      c.db.prepare("UPDATE pro_profiles SET photo_hidden = 0 WHERE uid = ?").bind(c.user.uid),
    ])
    return { deleted: true }
  }),

  route("GET", "/requests", 200, async (c) => {
    const box = c.q.get("box") === "out" ? "out" : "in"
    if (box === "in") {
      const r = await c.db
        .prepare(
          `SELECT q.id, q.client_username, q.offer_title, q.message, q.status, q.reply, q.created_at, q.responded_at, rv.rating AS review_rating, rv.comment AS review_comment
           FROM pro_requests q LEFT JOIN pro_reviews rv ON rv.request_id = q.id WHERE q.pro_uid = ? ORDER BY (q.status = 'pending') DESC, q.created_at DESC LIMIT 100`,
        )
        .bind(c.user.uid)
        .all<Row>()
      return { requests: await withJobs(c, r.results ?? []), payments_enabled: proPaymentsEnabled(), payments_config: jobsConfig() }
    }
    const r = await c.db
      .prepare(
        `SELECT r.id, r.offer_title, r.message, r.status, r.reply, r.created_at, r.responded_at, p.pid, p.display_name, p.phone, p.whatsapp, rv.rating AS review_rating, rv.comment AS review_comment
         FROM pro_requests r LEFT JOIN pro_profiles p ON p.uid = r.pro_uid LEFT JOIN pro_reviews rv ON rv.request_id = r.id WHERE r.client_uid = ? ORDER BY r.created_at DESC LIMIT 100`,
      )
      .bind(c.user.uid)
      .all<Row>()
    return {
      requests: await withJobs(
        c,
        (r.results ?? []).map((x) => {
          const open = x.status === "accepted" && EXTERNAL_CONTACT_ENABLED
          const { phone, whatsapp, ...rest } = x
          return { ...rest, phone: open ? phone : null, whatsapp: open ? whatsapp : null }
        }),
      ),
      payments_enabled: proPaymentsEnabled(),
      payments_config: jobsConfig(),
    }
  }),

  route("POST", "/requests/:id/respond", 200, async (c) => {
    const id = reqId(c.p.id, "request")
    const action = reqEnum(c.body.action, "action", ["accept", "decline"] as const)
    const reply = optStr(c.body.reply, "reply", 300)
    assertCleanText(reply)
    const r = await c.db.prepare("SELECT * FROM pro_requests WHERE id = ? AND pro_uid = ?").bind(id, c.user.uid).first<Row>()
    if (!r) throw new HttpError(404, "Request not found")
    if (r.status !== "pending") throw new HttpError(409, "This request was already answered")
    const status = action === "accept" ? "accepted" : "declined"
    await c.db.prepare("UPDATE pro_requests SET status = ?, reply = ?, responded_at = datetime('now') WHERE id = ?").bind(status, reply, id).run()
    await notify(c.db, [r.client_uid], { kind: "pro_request", title: action === "accept" ? "Your request was accepted" : "Your request was declined", body: reply, link: "/services/pros/requests?box=out" })
    return { status }
  }),

  route("POST", "/requests/:id/cancel", 200, async (c) => {
    const id = reqId(c.p.id, "request")
    const r = await c.db.prepare("SELECT status FROM pro_requests WHERE id = ? AND client_uid = ?").bind(id, c.user.uid).first<Row>()
    if (!r) throw new HttpError(404, "Request not found")
    if (r.status !== "pending") throw new HttpError(409, "This request was already answered")
    await c.db.prepare("UPDATE pro_requests SET status = 'cancelled' WHERE id = ?").bind(id).run()
    return { status: "cancelled" }
  }),

  ...jobRoutes,

  route("POST", "/requests/:id/review", 201, async (c) => {
    const id = reqId(c.p.id, "request")
    const rating = Math.round(Number(c.body.rating))
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) throw new HttpError(400, "Rating must be between 1 and 5")
    const comment = optStr(c.body.comment, "comment", 300)
    assertCleanText(comment)
    const r = await c.db.prepare("SELECT * FROM pro_requests WHERE id = ? AND client_uid = ?").bind(id, c.user.uid).first<Row>()
    if (!r) throw new HttpError(404, "Request not found")
    if (r.status !== "accepted") throw new HttpError(409, "You can rate a professional only after your request was accepted")
    if (await c.db.prepare("SELECT 1 AS ok FROM pro_reviews WHERE request_id = ?").bind(id).first()) throw new HttpError(409, "You already rated this request")
    const recent = await c.db
      .prepare(`SELECT 1 AS ok FROM pro_reviews WHERE pro_uid = ? AND client_uid = ? AND created_at > datetime('now','-${REVIEW_COOLDOWN_DAYS} days')`)
      .bind(r.pro_uid, c.user.uid)
      .first()
    if (recent) throw new HttpError(409, "You already rated this professional recently")
    await c.db
      .prepare("INSERT INTO pro_reviews (id, request_id, pro_uid, client_uid, client_username, rating, comment) VALUES (?,?,?,?,?,?,?)")
      .bind(crypto.randomUUID(), id, r.pro_uid, c.user.uid, c.user.username || "", rating, comment)
      .run()
    await notify(c.db, [r.pro_uid], { kind: "pro_review", title: "New review received", body: `${rating}/5`, link: "/services/pros/requests?box=in" })
    await suspendIfLow(c, r.pro_uid)
    return { rating }
  }),

  route("DELETE", "/requests/:id/review", 200, async (c) => {
    const id = reqId(c.p.id, "request")
    const r = await c.db.prepare("SELECT pro_uid FROM pro_reviews WHERE request_id = ? AND client_uid = ?").bind(id, c.user.uid).first<Row>()
    if (!r) throw new HttpError(404, "Review not found")
    await c.db.prepare("DELETE FROM pro_reviews WHERE request_id = ? AND client_uid = ?").bind(id, c.user.uid).run()
    return { deleted: true }
  }),

  route("GET", "/:pid/reviews", 200, async (c) => {
    const p = await visibleByPid(c, reqId(c.p.pid, "professional"))
    const offset = Math.max(0, Math.min(2000, Number(c.q.get("offset")) || 0))
    return reviewsOf(c, p.uid, offset)
  }),

  route("GET", "/:pid", 200, async (c) => {
    const p = await visibleByPid(c, reqId(c.p.pid, "professional"))
    const mine = p.uid === c.user.uid
    const ph = p.photo_hidden && !mine ? null : (await c.db.prepare("SELECT photo FROM pro_photos WHERE uid = ?").bind(p.uid).first<Row>())?.photo ?? null
    const myReq = mine ? null : await c.db.prepare("SELECT id, status, reply, created_at FROM pro_requests WHERE pro_uid = ? AND client_uid = ? ORDER BY created_at DESC LIMIT 1").bind(p.uid, c.user.uid).first<Row>()
    const accepted = !!myReq && myReq.status === "accepted"
    const reported = mine ? [] : ((await c.db.prepare("SELECT kind FROM pro_reports WHERE pro_uid = ? AND reporter_uid = ?").bind(p.uid, c.user.uid).all<Row>()).results ?? []).map((x) => x.kind)
    const rating = await ratingOf(c, p.uid)
    const { reviews, more } = await reviewsOf(c, p.uid, 0)
    return {
      pro: publicProfile(p, ph),
      rating,
      badges: await badgesOf(c, p.uid, rating),
      reviews,
      reviews_more: more,
      offers: await offersOf(c, p.uid),
      mine,
      request: myReq ? { id: myReq.id, status: myReq.status, reply: myReq.reply, created_at: myReq.created_at } : null,
      contact: EXTERNAL_CONTACT_ENABLED && accepted ? { phone: p.phone, whatsapp: p.whatsapp } : null,
      reported,
    }
  }),

  route("POST", "/:pid/requests", 201, async (c) => {
    const p = await visibleByPid(c, reqId(c.p.pid, "professional"))
    if (p.uid === c.user.uid) throw new HttpError(400, "You cannot send a request to yourself")
    const message = reqStr(c.body.message, "message", 500)
    assertCleanText(message)
    let offerId: string | null = null
    let offerTitle: string | null = null
    if (c.body.offer_id) {
      const o = await c.db.prepare("SELECT id, title FROM pro_offers WHERE id = ? AND uid = ?").bind(reqId(c.body.offer_id, "service"), p.uid).first<Row>()
      if (!o) throw new HttpError(400, "Invalid service")
      offerId = o.id
      offerTitle = o.title
    }
    const open = await c.db.prepare("SELECT 1 AS ok FROM pro_requests WHERE pro_uid = ? AND client_uid = ? AND status = 'pending'").bind(p.uid, c.user.uid).first()
    if (open) throw new HttpError(409, "You already have a pending request with this professional")
    const today = await c.db.prepare("SELECT COUNT(*) AS n FROM pro_requests WHERE client_uid = ? AND created_at > datetime('now','-1 day')").bind(c.user.uid).first<Row>()
    if ((today?.n ?? 0) >= MAX_REQUESTS_PER_DAY) throw new HttpError(429, "Daily limit of requests reached")
    const backlog = await c.db.prepare("SELECT COUNT(*) AS n FROM pro_requests WHERE pro_uid = ? AND status = 'pending'").bind(p.uid).first<Row>()
    if ((backlog?.n ?? 0) >= MAX_PENDING_PER_PRO) throw new HttpError(429, "This professional has too many pending requests")
    const id = crypto.randomUUID()
    await c.db.prepare("INSERT INTO pro_requests (id, pro_uid, client_uid, client_username, offer_id, offer_title, message) VALUES (?,?,?,?,?,?,?)").bind(id, p.uid, c.user.uid, c.user.username || "", offerId, offerTitle, message).run()
    await notify(c.db, [p.uid], { kind: "pro_request", title: "New request received", body: offerTitle ?? message.slice(0, 120), link: "/services/pros/requests?box=in" })
    return { id }
  }),

  route("POST", "/:pid/report", 200, async (c) => {
    const p = await visibleByPid(c, reqId(c.p.pid, "professional"))
    if (p.uid === c.user.uid) throw new HttpError(400, "You cannot report yourself")
    const kind = reqEnum(c.body.kind ?? "profile", "kind", ["profile", "photo"] as const)
    const reason = reqEnum(c.body.reason ?? "other", "reason", REPORT_REASONS)
    if (kind === "photo" && !(await c.db.prepare("SELECT 1 AS ok FROM pro_photos WHERE uid = ?").bind(p.uid).first())) throw new HttpError(400, "No photo to report")
    const today = await c.db.prepare("SELECT COUNT(*) AS n FROM pro_reports WHERE reporter_uid = ? AND created_at > datetime('now','-1 day')").bind(c.user.uid).first<Row>()
    if ((today?.n ?? 0) >= MAX_REPORTS_PER_DAY) throw new HttpError(429, "Daily limit of reports reached")
    await c.db.prepare("INSERT OR IGNORE INTO pro_reports (id, pro_uid, reporter_uid, kind, reason) VALUES (?,?,?,?,?)").bind(crypto.randomUUID(), p.uid, c.user.uid, kind, reason).run()
    const n = (await c.db.prepare("SELECT COUNT(DISTINCT reporter_uid) AS n FROM pro_reports WHERE pro_uid = ? AND kind = ?").bind(p.uid, kind).first<Row>())?.n ?? 0
    if (kind === "profile" && n >= HIDE_AFTER_PROFILE_REPORTS && p.status === "active") {
      await c.db.prepare("UPDATE pro_profiles SET status = 'hidden' WHERE uid = ?").bind(p.uid).run()
      await notify(c.db, [p.uid], { kind: "pro_hidden", title: "Your profile was hidden after several reports", body: "Contact support if you think this is a mistake.", link: "/services/pros/me" })
    }
    if (kind === "photo" && n >= HIDE_PHOTO_AFTER_REPORTS && !p.photo_hidden) {
      await c.db.prepare("UPDATE pro_profiles SET photo_hidden = 1 WHERE uid = ?").bind(p.uid).run()
      await notify(c.db, [p.uid], { kind: "pro_photo_hidden", title: "Your photo was hidden after several reports", body: "Upload another photo to show it again.", link: "/services/pros/me" })
    }
    return { reported: true }
  }),
]

export const handlePros = (request: Request) => dispatch(request, /^\/api\/pros/, routes)
