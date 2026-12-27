import { buildPdf, type PdfPage } from "@/lib/pdf"
import { canvasToJpeg } from "@/lib/image-tools"

const FONT = '"Segoe UI", Arial, sans-serif'

function wrapLine(g: CanvasRenderingContext2D, text: string, px: number, maxW: number, bold = false): string {
  g.font = `${bold ? "700 " : ""}${px}px ${FONT}`
  if (g.measureText(text).width <= maxW) return text
  let s = text
  while (s.length > 1 && g.measureText(s + "…").width > maxW) s = s.slice(0, -1)
  return s + "…"
}

function wrapText(g: CanvasRenderingContext2D, text: string, px: number, maxW: number): string[] {
  g.font = `${px}px ${FONT}`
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

// ───────────── Generic table (landscape A4, many pages) ─────────────
export interface TableColumn { label: string; key: string; w: number; end?: boolean }
export interface TableView { title: string; subtitle: string; columns: TableColumn[]; rows: Array<Record<string, string>>; footer: string; page: string; totalLine?: string }

export async function buildTablePdf(v: TableView, rtl: boolean): Promise<Uint8Array> {
  const W = 1754, H = 1240, M = 70, ROW = 44
  const start: CanvasTextAlign = rtl ? "right" : "left", end: CanvasTextAlign = rtl ? "left" : "right"
  const X = (x: number) => (rtl ? W - x : x)
  const sumW = v.columns.reduce((a, c) => a + c.w, 0)
  const inner = W - 2 * M
  const xs: number[] = []
  const ws = v.columns.map((c) => (c.w / sumW) * inner)
  ws.reduce((acc, w, i) => { xs[i] = M + acc; return acc + w }, 0)
  const perPage = Math.floor((H - 330) / ROW)
  const pages = Math.max(1, Math.ceil(v.rows.length / perPage))
  const out: PdfPage[] = []
  for (let p = 0; p < pages; p++) {
    const c = document.createElement("canvas"); c.width = W; c.height = H
    const g = c.getContext("2d")!
    g.fillStyle = "#fff"; g.fillRect(0, 0, W, H)
    g.direction = rtl ? "rtl" : "ltr"
    g.fillStyle = "#4b2e83"; g.fillRect(0, 0, W, 12)
    g.textAlign = start; g.fillStyle = "#111"; g.font = `700 44px ${FONT}`
    g.fillText(wrapLine(g, v.title, 44, inner, true), X(M), 90)
    g.font = `24px ${FONT}`; g.fillStyle = "#666"; g.fillText(wrapLine(g, v.subtitle, 24, inner), X(M), 130)
    let y = 200
    g.fillStyle = "#f1eefa"; g.fillRect(M - 8, y - 32, inner + 16, 48)
    g.fillStyle = "#4b2e83"
    v.columns.forEach((col, i) => {
      g.textAlign = col.end ? end : start
      g.fillText(wrapLine(g, col.label, 20, ws[i] - 14, true), X(col.end ? xs[i] + ws[i] - 10 : xs[i] + 4), y)
    })
    y += ROW + 8
    for (const r of v.rows.slice(p * perPage, (p + 1) * perPage)) {
      g.fillStyle = "#111"
      v.columns.forEach((col, i) => {
        g.textAlign = col.end ? end : start
        g.fillText(wrapLine(g, r[col.key] ?? "", 22, ws[i] - 20), X(col.end ? xs[i] + ws[i] - 10 : xs[i] + 4), y)
      })
      g.strokeStyle = "#e4e1ee"; g.lineWidth = 1; g.beginPath(); g.moveTo(M - 8, y + 14); g.lineTo(W - M + 8, y + 14); g.stroke()
      y += ROW
    }
    if (p === pages - 1 && v.totalLine) {
      g.fillStyle = "#4b2e83"; g.fillRect(M - 8, y - 14, inner + 16, 54)
      g.fillStyle = "#fff"; g.textAlign = start; g.font = `700 26px ${FONT}`; g.fillText(wrapLine(g, v.totalLine, 26, inner - 20, true), X(M + 6), y + 22)
    }
    g.font = `18px ${FONT}`; g.fillStyle = "#999"; g.textAlign = start
    g.fillText(wrapLine(g, v.footer, 18, inner - 220), X(M), H - 40)
    g.textAlign = end; g.fillText(`${v.page} ${p + 1}/${pages}`, X(W - M), H - 40)
    out.push({ jpeg: await canvasToJpeg(c, 0.82), width: W, height: H })
  }
  return buildPdf(out)
}

// ───────────── Monthly residence report (portrait, one or two pages) ─────────────
export interface MonthlyLabels {
  title: string; invoiced: string; collected: string; expenses: string; otherIncome: string; net: string; overdue: string
  byBuilding: string; building: string; lots: string; categories: string; debtors: string; lot: string; owner: string; late: string
  none: string; footer: string; generated: string; days: string; total: string
}
export interface MonthlyView {
  residence: string; monthLabel: string; generatedOn: string; lots: number
  invoiced: string; collected: string; expenses: string; otherIncome: string; net: string; netNeg: boolean; overdue: string
  buildings: Array<{ name: string; lots: string; invoiced: string; collected: string; overdue: string }>
  categories: Array<{ label: string; amount: string }>
  debtors: Array<{ lot: string; owner: string; due: string; days: string }>
}

export async function buildMonthlyReportPdf(v: MonthlyView, L: MonthlyLabels, rtl: boolean): Promise<Uint8Array> {
  const W = 1240, H = 1754, M = 90
  const start: CanvasTextAlign = rtl ? "right" : "left", end: CanvasTextAlign = rtl ? "left" : "right"
  const X = (x: number) => (rtl ? W - x : x)
  const inner = W - 2 * M
  const pages: HTMLCanvasElement[] = []
  let g!: CanvasRenderingContext2D
  let y = 0
  const font = (px: number, bold = false) => (g.font = `${bold ? "700 " : ""}${px}px ${FONT}`)
  const fresh = () => {
    const c = document.createElement("canvas"); c.width = W; c.height = H
    g = c.getContext("2d")!
    g.fillStyle = "#fff"; g.fillRect(0, 0, W, H)
    g.direction = rtl ? "rtl" : "ltr"
    g.fillStyle = "#4b2e83"; g.fillRect(0, 0, W, 14)
    pages.push(c); y = 120
  }
  const ensure = (h: number) => { if (y + h > H - 150) fresh() }
  fresh()
  g.textAlign = start; g.fillStyle = "#111"; font(50, true); g.fillText(wrapLine(g, `${L.title} · ${v.monthLabel}`, 50, inner, true), X(M), y)
  y += 52; font(30, true); g.fillStyle = "#4b2e83"; g.fillText(wrapLine(g, v.residence, 30, inner, true), X(M), y)
  y += 40; font(24); g.fillStyle = "#666"; g.fillText(`${L.generated}: ${v.generatedOn} · ${v.lots} ${L.lots}`, X(M), y)
  y += 60
  const kpis: Array<[string, string, string]> = [
    [L.invoiced, v.invoiced, "#111"], [L.collected, v.collected, "#1a7f37"], [L.expenses, v.expenses, "#b42318"],
    [L.otherIncome, v.otherIncome, "#111"], [L.net, v.net, v.netNeg ? "#b42318" : "#1a7f37"], [L.overdue, v.overdue, "#b42318"],
  ]
  const bw = (inner - 40) / 3
  kpis.forEach(([label, val, color], i) => {
    const bx = M + (i % 3) * (bw + 20), by = y + Math.floor(i / 3) * 140
    g.fillStyle = "#f6f4fb"; g.fillRect(rtl ? W - bx - bw : bx, by, bw, 120)
    const tx = rtl ? W - bx - 16 : bx + 16
    g.textAlign = start; font(22); g.fillStyle = "#777"; g.fillText(wrapLine(g, label, 22, bw - 32), tx, by + 38)
    font(36, true); g.fillStyle = color; g.fillText(wrapLine(g, val, 36, bw - 32, true), tx, by + 90)
  })
  y += 300
  const heading = (txt: string) => { ensure(110); g.textAlign = start; font(30, true); g.fillStyle = "#4b2e83"; g.fillText(txt, X(M), y); y += 20 }
  if (v.categories.length) {
    heading(L.categories); y += 34
    for (const k of v.categories.slice(0, 12)) {
      ensure(46); g.textAlign = start; font(26); g.fillStyle = "#111"; g.fillText(wrapLine(g, k.label, 26, 600), X(M), y)
      g.textAlign = end; g.fillText(k.amount, X(M + 900), y); y += 44
    }
    y += 30
  }
  heading(L.byBuilding); y += 24
  // column right edges (the first column is left-aligned text)
  const ends = [0, M + 350, M + 580, M + 810, M + 1060]
  const cw = [250, 100, 230, 230, 250]
  const head = (cells: string[]) => {
    ensure(70); g.fillStyle = "#f1eefa"; g.fillRect(M - 10, y - 30, inner + 20, 48)
    g.fillStyle = "#4b2e83"; font(22, true)
    cells.forEach((t, i) => {
      g.textAlign = i === 0 ? start : end
      g.fillText(wrapLine(g, t, 22, cw[i] - 16, true), X(i === 0 ? M : ends[i]), y)
    })
    y += 50
  }
  head([L.building, L.lots, L.invoiced, L.collected, L.overdue])
  const rowsB = v.buildings.slice(0, 40)
  for (const b of rowsB) {
    ensure(46); font(24)
    ;[b.name || "—", b.lots, b.invoiced, b.collected, b.overdue].forEach((t, i) => {
      g.fillStyle = i === 4 ? "#b42318" : "#111"
      g.textAlign = i === 0 ? start : end
      g.fillText(wrapLine(g, t, 24, cw[i] - 16), X(i === 0 ? M : ends[i]), y)
    })
    g.strokeStyle = "#e4e1ee"; g.lineWidth = 1; g.beginPath(); g.moveTo(M - 10, y + 14); g.lineTo(W - M + 10, y + 14); g.stroke()
    y += 42
  }
  if (v.buildings.length > rowsB.length) { g.textAlign = start; font(22); g.fillStyle = "#777"; g.fillText(`+ ${v.buildings.length - rowsB.length}`, X(M), y); y += 40 }
  y += 36
  heading(L.debtors); y += 24
  if (!v.debtors.length) { g.textAlign = start; font(26); g.fillStyle = "#1a7f37"; g.fillText(L.none, X(M), y); y += 44 }
  for (const d of v.debtors) {
    ensure(46); font(25); g.fillStyle = "#111"; g.textAlign = start
    g.fillText(wrapLine(g, d.lot, 25, 180, true), X(M), y)
    g.fillText(wrapLine(g, d.owner || "—", 25, 420), X(M + 190), y)
    g.textAlign = end; g.fillStyle = "#b42318"; g.fillText(d.due, X(M + 820), y)
    g.fillStyle = "#777"; g.fillText(`${d.days} ${L.days}`, X(W - M), y)
    y += 42
  }
  const out: PdfPage[] = []
  for (let i = 0; i < pages.length; i++) {
    const gg = pages[i].getContext("2d")!
    gg.direction = rtl ? "rtl" : "ltr"; gg.textAlign = start; gg.font = `20px ${FONT}`; gg.fillStyle = "#999"
    let fy = H - 60 - (wrapText(gg, L.footer, 20, inner - 120).length - 1) * 28
    for (const s of wrapText(gg, L.footer, 20, inner - 120)) { gg.fillText(s, X(M), fy); fy += 28 }
    gg.textAlign = end; gg.fillText(`${i + 1}/${pages.length}`, X(W - M), H - 60)
    out.push({ jpeg: await canvasToJpeg(pages[i], 0.88), width: W, height: H })
  }
  return buildPdf(out)
}
