import { getDb, type D1DatabaseLike } from "@/lib/server/cloudflare"
import { notify } from "@/lib/server/notify"
import { buildSchedule, paidMap } from "@/lib/server/rentals"
import type { Row } from "@/lib/server/phase4"

// Public, read-only portal for a tenant or a syndic member: server-rendered HTML opened from a private link (/p/<token>).
// No login, nothing can be changed except sending a short request. Never shows other people's data.

type Lang = "fr" | "en" | "ar"
const LANGS: Lang[] = ["fr", "en", "ar"]
const MAX_REQ_PER_DAY = 5

const T: Record<Lang, Record<string, string>> = {
  fr: {
    dir: "ltr", lease: "Espace locataire", member: "Espace adhérent", hello: "Bonjour {name}", rent: "Loyer mensuel", due: "Échéance le {d} de chaque mois", upToDate: "Vous êtes à jour. Merci !", late: "{n} mois en retard, {amount} à régulariser", schedule: "Vos échéances", paid: "Payé", partial: "Partiel", overdue: "En retard", upcoming: "À venir", receipt: "Quittance n° {n}", noReceipt: "Paiement enregistré",
    charges: "Vos appels de charges", unit: "Lot {n}", unpaid: "Impayé", remaining: "Reste à payer", news: "Annonces", meetings: "Prochaines réunions", none: "Rien à afficher pour le moment.",
    report: "Signaler un problème", reportHelp: "Panne, fuite, question… Votre message est envoyé à votre bailleur ou à votre syndic.", subject: "Sujet", details: "Détails (facultatif)", send: "Envoyer", sent: "Message envoyé. Merci !", fail: "Envoi impossible. Réessayez plus tard.", limit: "Trop de messages aujourd'hui. Réessayez demain.", mine: "Vos messages", open: "En cours", done: "Traité",
    footer: "Page privée en lecture seule, fournie par votre bailleur ou votre syndic via Eservices. Ce n'est pas un document officiel. Ne partagez pas ce lien.", invalid: "Ce lien n'est pas valide ou a été désactivé. Demandez-en un nouveau à votre bailleur ou à votre syndic.", period: "Échéance",
  },
  en: {
    dir: "ltr", lease: "Tenant space", member: "Member space", hello: "Hello {name}", rent: "Monthly rent", due: "Due on day {d} of each month", upToDate: "You are up to date. Thank you!", late: "{n} month(s) late, {amount} to settle", schedule: "Your due dates", paid: "Paid", partial: "Partial", overdue: "Late", upcoming: "Upcoming", receipt: "Receipt no. {n}", noReceipt: "Payment recorded",
    charges: "Your charge calls", unit: "Unit {n}", unpaid: "Unpaid", remaining: "Left to pay", news: "Announcements", meetings: "Upcoming meetings", none: "Nothing to show yet.",
    report: "Report a problem", reportHelp: "Breakdown, leak, question… Your message is sent to your landlord or your syndic.", subject: "Subject", details: "Details (optional)", send: "Send", sent: "Message sent. Thank you!", fail: "Could not send. Try again later.", limit: "Too many messages today. Try again tomorrow.", mine: "Your messages", open: "In progress", done: "Done",
    footer: "Private read-only page provided by your landlord or syndic through Eservices. It is not an official document. Do not share this link.", invalid: "This link is not valid or has been disabled. Ask your landlord or syndic for a new one.", period: "Due",
  },
  ar: {
    dir: "rtl", lease: "فضاء المستأجر", member: "فضاء المنخرط", hello: "مرحبًا {name}", rent: "الكراء الشهري", due: "الاستحقاق في اليوم {d} من كل شهر", upToDate: "وضعيتك سليمة. شكرًا!", late: "{n} أشهر متأخرة، {amount} للتسوية", schedule: "مواعيد الأداء", paid: "مؤدى", partial: "جزئي", overdue: "متأخر", upcoming: "قادم", receipt: "وصل رقم {n}", noReceipt: "تم تسجيل الدفعة",
    charges: "نداءات الأعباء الخاصة بك", unit: "الوحدة {n}", unpaid: "غير مؤدى", remaining: "المتبقي للأداء", news: "إعلانات", meetings: "الاجتماعات القادمة", none: "لا شيء للعرض حاليًا.",
    report: "التبليغ عن مشكل", reportHelp: "عطل، تسرب، سؤال… تُرسل رسالتك إلى المؤجر أو النقابة.", subject: "الموضوع", details: "التفاصيل (اختياري)", send: "إرسال", sent: "تم إرسال الرسالة. شكرًا!", fail: "تعذر الإرسال. حاول لاحقًا.", limit: "رسائل كثيرة اليوم. حاول غدًا.", mine: "رسائلك", open: "قيد المعالجة", done: "تمت المعالجة",
    footer: "صفحة خاصة للقراءة فقط يوفرها المؤجر أو النقابة عبر Eservices. ليست وثيقة رسمية. لا تشارك هذا الرابط.", invalid: "هذا الرابط غير صالح أو تم تعطيله. اطلب رابطًا جديدًا من المؤجر أو النقابة.", period: "الاستحقاق",
  },
}
const LOCALE: Record<Lang, string> = { fr: "fr-MA", en: "en-GB", ar: "ar-MA" }

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!)
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_m, k) => String(v[k] ?? ""))
const fdate = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "")

function pickLang(url: URL, request: Request): Lang {
  const q = url.searchParams.get("lang")
  if (q && (LANGS as string[]).includes(q)) return q as Lang
  const a = (request.headers.get("accept-language") ?? "").slice(0, 2).toLowerCase()
  return (LANGS as string[]).includes(a) ? (a as Lang) : "fr"
}
const money = (cents: number, cur: string, lang: Lang) => {
  try { return new Intl.NumberFormat(LOCALE[lang], { style: "currency", currency: cur }).format(cents / 100) } catch { return `${(cents / 100).toFixed(2)} ${cur}` }
}

const CSS = `*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:#f4f5f9;color:#14213d;line-height:1.45}
main{max-width:560px;margin:0 auto;padding:16px 14px 40px}header{background:linear-gradient(135deg,#1e3a8a,#2f55c4);color:#fff;border-radius:20px;padding:18px}
header small{opacity:.85}h1{font-size:20px;margin:4px 0}h2{font-size:15px;margin:22px 0 8px;color:#3b4f8f;text-transform:uppercase;letter-spacing:.04em}
.card{background:#fffdf8;border:1px solid #d7ddf0;border-radius:16px;padding:12px 14px;margin:8px 0}.row{display:flex;justify-content:space-between;gap:10px;align-items:center}
.muted{color:#5a6785;font-size:13px}.big{font-size:22px;font-weight:700}.ok{color:#14803c}.bad{color:#b3261e}.warn{color:#a15c00}
.pill{font-size:12px;font-weight:600;border-radius:99px;padding:2px 10px;border:1px solid #d7ddf0;white-space:nowrap}.pill.paid{background:#e6f4ea;color:#14803c;border-color:#b7dfc4}.pill.overdue,.pill.unpaid{background:#fdecea;color:#b3261e;border-color:#f3b8b3}.pill.partial{background:#fff4e0;color:#a15c00;border-color:#f0d19a}
input,textarea,button{font:inherit;width:100%;padding:12px;border-radius:12px;border:1px solid #c5cde6;background:#fff;color:inherit}textarea{min-height:90px}button{background:#1e3a8a;color:#fff;border:0;font-weight:600;margin-top:8px}button:disabled{opacity:.5}
label{display:block;font-size:13px;margin:8px 0 4px}nav{display:flex;gap:8px;justify-content:center;margin:14px 0}nav a{padding:4px 12px;border-radius:99px;border:1px solid #c5cde6;color:#1e3a8a;text-decoration:none;font-size:13px}nav a.on{background:#1e3a8a;color:#fff}
footer{margin-top:24px;font-size:12px;color:#5a6785;text-align:center}#msg{margin-top:8px;font-size:14px}`

function page(lang: Lang, title: string, body: string, tok?: string, script = ""): Response {
  const t = T[lang]
  const nav = tok ? `<nav>${LANGS.map((l) => `<a href="?lang=${l}" class="${l === lang ? "on" : ""}">${l === "fr" ? "Français" : l === "en" ? "English" : "العربية"}</a>`).join("")}</nav>` : ""
  const html = `<!doctype html><html lang="${lang}" dir="${t.dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>${esc(title)}</title><style>${CSS}</style></head><body><main>${body}${nav}<footer>${esc(t.footer)}</footer></main>${script}</body></html>`
  return new Response(html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex, nofollow",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    },
  })
}
function invalid(lang: Lang): Response {
  const r = page(lang, "Eservices", `<header><h1>Eservices</h1></header><div class="card">${esc(T[lang].invalid)}</div>`)
  return new Response(r.body, { status: 404, headers: r.headers })
}

const reportForm = (lang: Lang, mine: Row[]) => {
  const t = T[lang]
  const list = mine.length
    ? `<h2>${esc(t.mine)}</h2>` + mine.map((r) => `<div class="card row"><span>${esc(r.title)}<br><span class="muted">${fdate(r.created_at)}</span></span><span class="pill ${r.status === "done" ? "paid" : "partial"}">${esc(r.status === "done" ? t.done : t.open)}</span></div>`).join("")
    : ""
  return `<h2>${esc(t.report)}</h2><div class="card"><p class="muted">${esc(t.reportHelp)}</p>
<label for="rt">${esc(t.subject)}</label><input id="rt" maxlength="100"><label for="rb">${esc(t.details)}</label><textarea id="rb" maxlength="800"></textarea>
<button id="rs" type="button">${esc(t.send)}</button><div id="msg" role="status"></div></div>${list}`
}
const reportScript = (lang: Lang) => {
  const t = T[lang]
  const j = (s: string) => JSON.stringify(s).replace(/</g, "\\u003c")
  return `<script>(function(){var b=document.getElementById('rs'),m=document.getElementById('msg');b.onclick=function(){var ti=document.getElementById('rt').value.trim(),bo=document.getElementById('rb').value.trim();if(ti.length<3)return;b.disabled=true;m.textContent='';
fetch(location.pathname,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({title:ti,body:bo})}).then(function(r){m.className=r.ok?'ok':'bad';m.textContent=r.ok?${j(t.sent)}:(r.status===429?${j(t.limit)}:${j(t.fail)});if(r.ok){document.getElementById('rt').value='';document.getElementById('rb').value=''}else b.disabled=false}).catch(function(){m.className='bad';m.textContent=${j(t.fail)};b.disabled=false})}})()</script>`
}

const statusPill = (lang: Lang, s: string) => `<span class="pill ${esc(s)}">${esc(T[lang][s] ?? s)}</span>`

async function leasePage(db: D1DatabaseLike, ref: string, tok: string, lang: Lang): Promise<Response> {
  const t = T[lang]
  const lease = await db.prepare("SELECT * FROM rental_leases WHERE id = ?").bind(ref).first<Row>()
  if (!lease) return invalid(lang)
  const prop = await db.prepare("SELECT name, city FROM rental_properties WHERE id = ?").bind(lease.property_id).first<Row>()
  const pm = await paidMap(db, [lease.id])
  const sched = buildSchedule(lease, pm.get(lease.id) ?? new Map()).slice().reverse().slice(0, 12)
  const over = sched.filter((s) => s.status === "overdue")
  const pays = (await db.prepare("SELECT p.period, p.amount_cents, p.paid_at, r.number FROM rental_payments p LEFT JOIN rental_receipts r ON r.payment_id = p.id WHERE p.lease_id = ? ORDER BY p.paid_at DESC, p.rowid DESC LIMIT 24").bind(lease.id).all<Row>()).results ?? []
  const mine = (await db.prepare("SELECT title, status, created_at FROM portal_requests WHERE kind = 'lease' AND ref_id = ? ORDER BY created_at DESC LIMIT 5").bind(lease.id).all<Row>()).results ?? []
  const cur = lease.currency as string
  const status = over.length && lease.status === "active"
    ? `<div class="big bad">${esc(fill(t.late, { n: over.length, amount: money(over.reduce((a, s) => a + (s.due_cents - s.paid_cents), 0), cur, lang) }))}</div>`
    : `<div class="big ok">${esc(t.upToDate)}</div>`
  const rows = sched
    .map((s) => `<div class="card"><div class="row"><b>${esc(s.period)}</b>${statusPill(lang, s.status)}</div><div class="muted">${esc(t.period)} · ${fdate(s.due_date)} · ${esc(money(s.paid_cents, cur, lang))} / ${esc(money(s.due_cents, cur, lang))}</div>${pays
      .filter((p) => p.period === s.period)
      .map((p) => `<div class="muted">• ${esc(money(p.amount_cents, cur, lang))} · ${fdate(p.paid_at)} · ${esc(p.number ? fill(t.receipt, { n: p.number }) : t.noReceipt)}</div>`)
      .join("")}</div>`)
    .join("")
  const body = `<header><small>${esc(t.lease)}</small><h1>${esc(fill(t.hello, { name: lease.tenant_name }))}</h1><small>${esc([prop?.name, prop?.city].filter(Boolean).join(" · "))}</small></header>
<div class="card"><div class="muted">${esc(t.rent)}</div><div class="big">${esc(money(lease.rent_cents + lease.charges_cents, cur, lang))}</div><div class="muted">${esc(fill(t.due, { d: lease.due_day }))}</div></div><div class="card">${status}</div>
<h2>${esc(t.schedule)}</h2>${rows || `<div class="card muted">${esc(t.none)}</div>`}${reportForm(lang, mine)}`
  return page(lang, t.lease, body, tok, reportScript(lang))
}

async function memberPage(db: D1DatabaseLike, ref: string, tok: string, lang: Lang): Promise<Response> {
  const t = T[lang]
  const m = await db.prepare("SELECT m.id, m.full_name, m.residence_id, r.name AS rname, r.currency AS cur FROM syndic_members m JOIN residences r ON r.id = m.residence_id WHERE m.id = ?").bind(ref).first<Row>()
  if (!m) return invalid(lang)
  const invs = (await db.prepare("SELECT i.id, i.number, i.amount, i.paid, i.status, i.due_date, u.number AS unit, c.title FROM invoices i JOIN units u ON u.id = i.unit_id JOIN charge_calls c ON c.id = i.call_id WHERE i.member_id = ? AND i.status != 'cancelled' ORDER BY i.due_date DESC LIMIT 24").bind(m.id).all<Row>()).results ?? []
  const ids = invs.map((i) => i.id)
  const pays = ids.length ? (await db.prepare(`SELECT invoice_id, amount, paid_at, receipt_number FROM syndic_payments WHERE invoice_id IN (${ids.map(() => "?").join(",")}) ORDER BY paid_at DESC`).bind(...ids).all<Row>()).results ?? [] : []
  const news = (await db.prepare("SELECT title, body, created_at FROM announcements WHERE residence_id = ? ORDER BY created_at DESC LIMIT 5").bind(m.residence_id).all<Row>()).results ?? []
  const meets = (await db.prepare("SELECT title, held_at, location FROM meetings WHERE residence_id = ? AND substr(held_at, 1, 10) >= date('now') ORDER BY held_at LIMIT 3").bind(m.residence_id).all<Row>()).results ?? []
  const mine = (await db.prepare("SELECT title, status, created_at FROM portal_requests WHERE kind = 'member' AND ref_id = ? ORDER BY created_at DESC LIMIT 5").bind(m.id).all<Row>()).results ?? []
  const cur = m.cur as string
  const left = invs.filter((i) => i.status === "unpaid" || i.status === "partial").reduce((a, i) => a + (i.amount - i.paid), 0)
  const rows = invs
    .map((i) => `<div class="card"><div class="row"><b>${esc(i.title)}</b>${statusPill(lang, i.status === "paid" ? "paid" : i.status === "partial" ? "partial" : "unpaid")}</div><div class="muted">${esc(fill(t.unit, { n: i.unit }))} · ${esc(i.number)} · ${fdate(i.due_date)}</div><div>${esc(money(i.paid, cur, lang))} / ${esc(money(i.amount, cur, lang))}</div>${pays
      .filter((p) => p.invoice_id === i.id)
      .map((p) => `<div class="muted">• ${esc(money(p.amount, cur, lang))} · ${fdate(p.paid_at)} · ${esc(fill(t.receipt, { n: p.receipt_number }))}</div>`)
      .join("")}</div>`)
    .join("")
  const newsHtml = news.length ? `<h2>${esc(t.news)}</h2>` + news.map((n) => `<div class="card"><b>${esc(n.title)}</b><div class="muted">${fdate(n.created_at)}</div><div>${esc(String(n.body).slice(0, 400))}</div></div>`).join("") : ""
  const meetHtml = meets.length ? `<h2>${esc(t.meetings)}</h2>` + meets.map((x) => `<div class="card"><b>${esc(x.title)}</b><div class="muted">${esc(String(x.held_at).replace("T", " ").slice(0, 16))}${x.location ? " · " + esc(x.location) : ""}</div></div>`).join("") : ""
  const body = `<header><small>${esc(t.member)} · ${esc(m.rname)}</small><h1>${esc(fill(t.hello, { name: m.full_name }))}</h1></header>
<div class="card"><div class="muted">${esc(t.remaining)}</div><div class="big ${left > 0 ? "bad" : "ok"}">${esc(money(left, cur, lang))}</div></div>
<h2>${esc(t.charges)}</h2>${rows || `<div class="card muted">${esc(t.none)}</div>`}${meetHtml}${newsHtml}${reportForm(lang, mine)}`
  return page(lang, t.member, body, tok, reportScript(lang))
}

async function submit(db: D1DatabaseLike, kind: "lease" | "member", ref: string, ownerUid: string, request: Request): Promise<Response> {
  const json = (status: number, data: Record<string, unknown>) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } })
  let b: Record<string, unknown> = {}
  try { b = (await request.json()) as Record<string, unknown> } catch { return json(400, { success: false, error: "Invalid JSON" }) }
  const title = typeof b.title === "string" ? b.title.trim() : ""
  const body = typeof b.body === "string" ? b.body.trim() : ""
  if (title.length < 3 || title.length > 100 || body.length > 800) return json(400, { success: false, error: "Invalid request" })
  const n = await db.prepare("SELECT COUNT(*) AS n FROM portal_requests WHERE kind = ? AND ref_id = ? AND created_at > datetime('now', '-1 day')").bind(kind, ref).first<{ n: number }>()
  if ((n?.n ?? 0) >= MAX_REQ_PER_DAY) return json(429, { success: false, error: "Too many requests today" })
  await db.prepare("INSERT INTO portal_requests (id, kind, ref_id, title, body) VALUES (?, ?, ?, ?, ?)").bind(crypto.randomUUID(), kind, ref, title, body || null).run()
  if (kind === "lease") {
    const l = await db.prepare("SELECT tenant_name FROM rental_leases WHERE id = ?").bind(ref).first<Row>()
    await notify(db, [ownerUid], { kind: "portal", title: "New message from your tenant", body: `${l?.tenant_name ?? ""}: ${title}`.slice(0, 200), link: `/services/rentals?lease=${ref}` })
  } else {
    const m = await db.prepare("SELECT full_name, residence_id, uid FROM syndic_members WHERE id = ?").bind(ref).first<Row>()
    if (m) {
      const mgr = (await db.prepare("SELECT uid FROM syndic_members WHERE residence_id = ? AND role = 'manager' AND uid IS NOT NULL").bind(m.residence_id).all<{ uid: string }>()).results ?? []
      const by = m.uid ?? mgr[0]?.uid ?? ownerUid
      await db.prepare("INSERT INTO incidents (id, residence_id, reported_by, title, description, priority) VALUES (?, ?, ?, ?, ?, 'normal')").bind(crypto.randomUUID(), m.residence_id, by, title, `[Portail] ${m.full_name}: ${body}`.slice(0, 1000)).run()
      await notify(db, mgr.map((x) => x.uid), { kind: "incident", title: "New incident reported", body: title, link: `/services/syndic/${m.residence_id}?tab=incidents` })
    }
  }
  return json(201, { success: true })
}

export async function handlePortal(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const lang = pickLang(url, request)
  const tok = url.pathname.split("/").filter(Boolean).pop() ?? ""
  if (!/^[0-9a-f]{48}$/.test(tok)) return invalid(lang)
  try {
    const db = getDb()
    const link = await db.prepare("SELECT kind, ref_id, owner_uid FROM portal_links WHERE token = ?").bind(tok).first<{ kind: "lease" | "member"; ref_id: string; owner_uid: string }>()
    if (!link) return invalid(lang)
    if (request.method === "POST") return await submit(db, link.kind, link.ref_id, link.owner_uid, request)
    return link.kind === "lease" ? await leasePage(db, link.ref_id, tok, lang) : await memberPage(db, link.ref_id, tok, lang)
  } catch (e) {
    console.error("[portal]", e)
    return new Response("Error", { status: 500 })
  }
}
