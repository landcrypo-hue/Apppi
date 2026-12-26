import { buildPdf, type PdfPage } from "@/lib/pdf"
import { canvasToJpeg } from "@/lib/image-tools"

const W = 1240, H = 1754, M = 90
const FONT = '"Segoe UI", Arial, sans-serif'

function page(rtl: boolean) {
  const c = document.createElement("canvas")
  c.width = W; c.height = H
  const g = c.getContext("2d")!
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H)
  g.direction = rtl ? "rtl" : "ltr"
  g.fillStyle = "#4b2e83"; g.fillRect(0, 0, W, 14)
  return { c, g }
}
const toPage = async (c: HTMLCanvasElement): Promise<PdfPage> => ({ jpeg: await canvasToJpeg(c, 0.88), width: W, height: H })

function wrap(g: CanvasRenderingContext2D, text: string, px: number, maxW: number, bold = false): string[] {
  g.font = `${bold ? "700 " : ""}${px}px ${FONT}`
  const out: string[] = []
  for (const para of text.split("\n")) {
    let cur = ""
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const t = cur ? cur + " " + w : w
      if (g.measureText(t).width > maxW && cur) { out.push(cur); cur = w } else cur = t
    }
    out.push(cur)
  }
  return out
}

// ───────────────────────── Annual rent statement ─────────────────────────
export interface StatementLabels {
  title: string; year: string; landlord: string; tenant: string; property: string
  month: string; due: string; received: string; balance: string; status: string
  total: string; footer: string; signature: string; generated: string
}
export interface StatementView {
  year: number; landlord: string; tenant: string; property: string; address: string; generatedOn: string
  rows: Array<{ month: string; due: string; paid: string; balance: string; status: string; ok: boolean }>
  totalDue: string; totalPaid: string; totalBalance: string
}

export async function buildStatementPdf(v: StatementView, L: StatementLabels, rtl: boolean): Promise<Uint8Array> {
  const { c, g } = page(rtl)
  const start: CanvasTextAlign = rtl ? "right" : "left", end: CanvasTextAlign = rtl ? "left" : "right"
  const X = (x: number) => (rtl ? W - x : x)
  const font = (px: number, bold = false) => (g.font = `${bold ? "700 " : ""}${px}px ${FONT}`)
  g.textAlign = start; g.fillStyle = "#111"; font(52, true)
  g.fillText(`${L.title} ${v.year}`, X(M), 130)
  font(26); g.fillStyle = "#666"; g.fillText(`${L.generated}: ${v.generatedOn}`, X(M), 176)
  let y = 250
  for (const [k, val] of [[L.landlord, v.landlord], [L.tenant, v.tenant], [L.property, [v.property, v.address].filter(Boolean).join(" — ")]] as const) {
    g.textAlign = start; font(24); g.fillStyle = "#777"; g.fillText(k, X(M), y)
    font(30, true); g.fillStyle = "#111"
    const lines = wrap(g, val, 30, W - 2 * M - 260, true)
    g.fillText(lines[0] ?? "", X(M + 260), y)
    y += 56
  }
  y += 30
  // columns: month | due | received | balance | status
  const cols = [M, M + 170, M + 430, M + 690, M + 940]
  const widths = [160, 270, 270, 260, W - 2 * M - 940]
  const cell = (i: number, text: string, yy: number, align: "s" | "e") => {
    g.textAlign = align === "s" ? start : end
    const x = align === "s" ? cols[i] : cols[i] + widths[i] - 34
    g.fillText(text, X(x), yy)
  }
  g.fillStyle = "#f1eefa"; g.fillRect(M - 10, y - 40, W - 2 * M + 20, 62)
  font(24, true); g.fillStyle = "#4b2e83"
  cell(0, L.month, y, "s"); cell(1, L.due, y, "e"); cell(2, L.received, y, "e"); cell(3, L.balance, y, "e"); cell(4, L.status, y, "s")
  y += 64
  for (const r of v.rows) {
    font(27); g.fillStyle = "#111"
    cell(0, r.month, y, "s"); cell(1, r.due, y, "e"); cell(2, r.paid, y, "e")
    g.fillStyle = r.ok ? "#111" : "#b42318"; cell(3, r.balance, y, "e")
    font(24, true); g.fillStyle = r.ok ? "#1a7f37" : "#b42318"; cell(4, r.status, y, "s")
    g.strokeStyle = "#e4e1ee"; g.lineWidth = 1; g.beginPath(); g.moveTo(M - 10, y + 22); g.lineTo(W - M + 10, y + 22); g.stroke()
    y += 62
  }
  y += 10
  g.fillStyle = "#4b2e83"; g.fillRect(M - 10, y - 38, W - 2 * M + 20, 70)
  font(26, true); g.fillStyle = "#fff"
  cell(0, L.total, y, "s"); cell(1, v.totalDue, y, "e"); cell(2, v.totalPaid, y, "e"); cell(3, v.totalBalance, y, "e")
  y += 110
  g.textAlign = end; font(26); g.fillStyle = "#777"; g.fillText(L.signature, X(W - M), Math.max(y, H - 330))
  g.strokeStyle = "#999"; g.lineWidth = 2
  const sy = Math.max(y, H - 330) + 100
  g.beginPath(); g.moveTo(X(W - M - 380), sy); g.lineTo(X(W - M), sy); g.stroke()
  g.textAlign = start; font(20); g.fillStyle = "#999"
  let fy = H - 90
  for (const s of wrap(g, L.footer, 20, W - 2 * M).reverse()) { g.fillText(s, X(M), fy); fy -= 28 }
  return buildPdf([await toPage(c)])
}

// ───────────────────────── Property inspection (état des lieux) ─────────────────────────
export interface InspectionLabels {
  entry: string; exit: string; property: string; landlord: string; tenant: string; date: string; notes: string
  good: string; fair: string; poor: string; signLandlord: string; signTenant: string; footer: string; page: string; photos: string
}
export interface InspectionView {
  kind: "entry" | "exit"; date: string; landlord: string; tenant: string; property: string; address: string; notes: string
  items: Array<{ room: string; label: string; condition: "good" | "fair" | "poor"; comment: string; photos: string[] }>
}
const COND_COLOR = { good: "#1a7f37", fair: "#b7791f", poor: "#b42318" } as const

// `loadPhoto` returns a decoded image for a stored file id (or null if it cannot be read, so one bad photo never blocks the PDF).
export async function buildInspectionPdf(v: InspectionView, L: InspectionLabels, rtl: boolean, loadPhoto: (id: string) => Promise<HTMLImageElement | null>): Promise<Uint8Array> {
  const start: CanvasTextAlign = rtl ? "right" : "left", end: CanvasTextAlign = rtl ? "left" : "right"
  const X = (x: number) => (rtl ? W - x : x)
  const pages: HTMLCanvasElement[] = []
  let cur = page(rtl)
  pages.push(cur.c)
  let g = cur.g
  const font = (px: number, bold = false) => (g.font = `${bold ? "700 " : ""}${px}px ${FONT}`)
  const newPage = () => { cur = page(rtl); pages.push(cur.c); g = cur.g; y = 110 }
  let y = 0

  g.textAlign = start; g.fillStyle = "#111"; font(50, true)
  g.fillText(v.kind === "entry" ? L.entry : L.exit, X(M), 130)
  y = 200
  for (const [k, val] of [[L.property, [v.property, v.address].filter(Boolean).join(" — ")], [L.landlord, v.landlord], [L.tenant, v.tenant], [L.date, v.date]] as const) {
    g.textAlign = start; font(24); g.fillStyle = "#777"; g.fillText(k, X(M), y)
    font(28, true); g.fillStyle = "#111"
    g.fillText(wrap(g, val, 28, W - 2 * M - 260, true)[0] ?? "", X(M + 240), y)
    y += 50
  }
  if (v.notes) {
    y += 10; g.textAlign = start; font(24); g.fillStyle = "#777"; g.fillText(L.notes, X(M), y); y += 38
    font(26); g.fillStyle = "#111"
    for (const s of wrap(g, v.notes, 26, W - 2 * M)) { g.fillText(s, X(M), y); y += 36 }
  }
  y += 30

  let room = ""
  for (const it of v.items) {
    const commentLines = it.comment ? wrap(g, it.comment, 24, W - 2 * M - 40) : []
    const imgs: HTMLImageElement[] = []
    for (const id of it.photos) { const im = await loadPhoto(id); if (im) imgs.push(im) }
    const photoH = imgs.length ? 190 : 0
    const need = 64 + commentLines.length * 32 + (photoH ? photoH + 20 : 0) + (it.room !== room ? 60 : 0)
    if (y + need > H - 160) { newPage(); room = "" }
    if (it.room !== room) {
      room = it.room
      g.fillStyle = "#f1eefa"; g.fillRect(M - 10, y - 34, W - 2 * M + 20, 52)
      g.textAlign = start; font(28, true); g.fillStyle = "#4b2e83"; g.fillText(room, X(M), y + 4)
      y += 60
    }
    g.textAlign = start; font(27, true); g.fillStyle = "#111"; g.fillText(it.label, X(M + 20), y)
    g.textAlign = end; font(24, true); g.fillStyle = COND_COLOR[it.condition]; g.fillText(L[it.condition], X(W - M), y)
    y += 14
    g.textAlign = start; font(24); g.fillStyle = "#444"
    for (const s of commentLines) { y += 32; g.fillText(s, X(M + 20), y) }
    y += 18
    if (imgs.length) {
      const pw = 240, ph = 180, gap = 14
      imgs.forEach((im, i) => {
        const x0 = M + 20 + i * (pw + gap)
        const sc = Math.max(pw / im.naturalWidth, ph / im.naturalHeight)
        const sw = pw / sc, sh = ph / sc
        const px = rtl ? W - x0 - pw : x0
        g.save(); g.beginPath(); g.rect(px, y, pw, ph); g.clip()
        g.drawImage(im, (im.naturalWidth - sw) / 2, (im.naturalHeight - sh) / 2, sw, sh, px, y, pw, ph)
        g.restore(); g.strokeStyle = "#ccc"; g.lineWidth = 1; g.strokeRect(px, y, pw, ph)
      })
      y += ph + 20
    }
    g.strokeStyle = "#ece9f4"; g.lineWidth = 1; g.beginPath(); g.moveTo(M, y - 8); g.lineTo(W - M, y - 8); g.stroke()
    y += 24
  }
  // signatures on the last page
  if (y > H - 340) newPage()
  const sy = Math.max(y + 60, H - 330)
  g.strokeStyle = "#999"; g.lineWidth = 2
  const half = (W - 2 * M - 60) / 2
  for (const [i, label] of [L.signLandlord, L.signTenant].entries()) {
    const x0 = M + i * (half + 60)
    g.textAlign = start; font(24); g.fillStyle = "#777"
    g.fillText(label, X(x0), sy)
    g.beginPath(); g.moveTo(X(x0), sy + 110); g.lineTo(X(x0 + half), sy + 110); g.stroke()
  }
  const out: PdfPage[] = []
  for (let i = 0; i < pages.length; i++) {
    const gg = pages[i].getContext("2d")!
    gg.direction = rtl ? "rtl" : "ltr"
    gg.textAlign = start; gg.font = `20px ${FONT}`; gg.fillStyle = "#999"
    const foot = wrap(gg, L.footer, 20, W - 2 * M - 220)
    let fy = H - 60 - (foot.length - 1) * 28
    for (const s of foot) { gg.fillText(s, X(M), fy); fy += 28 }
    gg.textAlign = end; gg.fillText(`${L.page} ${i + 1}/${pages.length}`, X(W - M), H - 60)
    out.push(await toPage(pages[i]))
  }
  return buildPdf(out)
}

// ───────────────────────── Owner annual balance (income, expenses, net) ─────────────────────
export interface NetLabels {
  title: string; landlord: string; currency: string; property: string; income: string; expenses: string; net: string
  total: string; categories: string; footer: string; generated: string
}
export interface NetView {
  year: number; landlord: string; currency: string; generatedOn: string
  rows: Array<{ name: string; income: string; expenses: string; net: string; neg: boolean }>
  totalIncome: string; totalExpenses: string; totalNet: string; totalNeg: boolean
  categories: Array<{ label: string; amount: string }>
}

export async function buildNetReportPdf(v: NetView, L: NetLabels, rtl: boolean): Promise<Uint8Array> {
  const { c, g } = page(rtl)
  const start: CanvasTextAlign = rtl ? "right" : "left", end: CanvasTextAlign = rtl ? "left" : "right"
  const X = (x: number) => (rtl ? W - x : x)
  const font = (px: number, bold = false) => (g.font = `${bold ? "700 " : ""}${px}px ${FONT}`)
  g.textAlign = start; g.fillStyle = "#111"; font(52, true)
  g.fillText(`${L.title} ${v.year}`, X(M), 130)
  font(26); g.fillStyle = "#666"; g.fillText(`${L.generated}: ${v.generatedOn}`, X(M), 176)
  let y = 250
  for (const [k, val] of [[L.landlord, v.landlord], [L.currency, v.currency]] as const) {
    g.textAlign = start; font(24); g.fillStyle = "#777"; g.fillText(k, X(M), y)
    font(30, true); g.fillStyle = "#111"; g.fillText(val, X(M + 260), y)
    y += 56
  }
  y += 30
  const cols = [M, M + 330, M + 575, M + 820]
  const widths = [320, 245, 245, W - 2 * M - 820]
  const cell = (i: number, text: string, yy: number, align: "s" | "e") => {
    g.textAlign = align === "s" ? start : end
    const x = align === "s" ? cols[i] : cols[i] + widths[i] - 12
    // shrink long amounts so columns never overlap
    const m = /(\d+)px/.exec(g.font); let px = m ? Number(m[1]) : 26
    const bold = /^(bold|700)/.test(g.font)
    while (px > 14 && g.measureText(text).width > widths[i] - 24) { px -= 1; g.font = `${bold ? "700 " : ""}${px}px ${FONT}` }
    g.fillText(text, X(x), yy)
    g.font = `${bold ? "700 " : ""}${m ? m[1] : 26}px ${FONT}`
  }
  g.fillStyle = "#f1eefa"; g.fillRect(M - 10, y - 40, W - 2 * M + 20, 62)
  font(24, true); g.fillStyle = "#4b2e83"
  cell(0, L.property, y, "s"); cell(1, L.income, y, "e"); cell(2, L.expenses, y, "e"); cell(3, L.net, y, "e")
  y += 64
  for (const r of v.rows.slice(0, 18)) {
    font(27); g.fillStyle = "#111"
    const nm = wrap(g, r.name, 27, widths[0] - 20)[0] ?? ""
    cell(0, nm, y, "s"); cell(1, r.income, y, "e"); cell(2, r.expenses, y, "e")
    font(27, true); g.fillStyle = r.neg ? "#b42318" : "#1a7f37"; cell(3, r.net, y, "e")
    g.strokeStyle = "#e4e1ee"; g.lineWidth = 1; g.beginPath(); g.moveTo(M - 10, y + 22); g.lineTo(W - M + 10, y + 22); g.stroke()
    y += 62
  }
  y += 10
  g.fillStyle = "#4b2e83"; g.fillRect(M - 10, y - 38, W - 2 * M + 20, 70)
  font(26, true); g.fillStyle = "#fff"
  cell(0, L.total, y, "s"); cell(1, v.totalIncome, y, "e"); cell(2, v.totalExpenses, y, "e"); cell(3, v.totalNet, y, "e")
  y += 110
  if (v.categories.length) {
    g.textAlign = start; font(28, true); g.fillStyle = "#4b2e83"; g.fillText(L.categories, X(M), y)
    y += 52
    for (const k of v.categories) {
      font(26); g.fillStyle = "#111"; g.textAlign = start; g.fillText(k.label, X(M), y)
      g.textAlign = end; g.fillText(k.amount, X(M + 700), y)
      y += 46
    }
  }
  g.textAlign = start; font(20); g.fillStyle = "#999"
  let fy = H - 90
  for (const s of wrap(g, L.footer, 20, W - 2 * M).reverse()) { g.fillText(s, X(M), fy); fy -= 28 }
  return buildPdf([await toPage(c)])
}
