import { buildPdf } from "@/lib/pdf"
import { canvasToJpeg } from "@/lib/image-tools"

export interface ReceiptLabels {
  title: string; number: string; issued: string; landlord: string; tenant: string; property: string
  period: string; rent: string; charges: string; total: string; received: string; method: string; paidOn: string
  balance: string; settledText: string; partialText: string; footer: string; signature: string
}
export interface ReceiptView {
  number: string; issuedAt: string; landlord: string; tenant: string; property: string; address: string
  period: string; rent: string; charges: string; due: string; amount: string; method: string; paidAt: string
  settled: boolean; balance: string
}

const W = 1240
const H = 1754

// Draws an A4 rent receipt (RTL-aware) on a canvas and wraps it as a one-page PDF.
export async function buildReceiptPdf(v: ReceiptView, L: ReceiptLabels, rtl: boolean): Promise<Uint8Array> {
  const c = document.createElement("canvas")
  c.width = W
  c.height = H
  const g = c.getContext("2d")!
  g.fillStyle = "#fff"
  g.fillRect(0, 0, W, H)
  g.direction = rtl ? "rtl" : "ltr"
  const M = 90
  const left = rtl ? W - M : M
  const right = rtl ? M : W - M
  const startAlign: CanvasTextAlign = rtl ? "right" : "left"
  const endAlign: CanvasTextAlign = rtl ? "left" : "right"
  const font = (px: number, bold = false) => (g.font = `${bold ? "700 " : ""}${px}px "Segoe UI", Arial, sans-serif`)

  g.fillStyle = "#4b2e83"
  g.fillRect(0, 0, W, 14)
  g.fillStyle = "#111"
  g.textAlign = startAlign
  font(54, true)
  g.fillText(L.title.toUpperCase(), left, 130)
  font(28)
  g.fillStyle = "#555"
  g.fillText(`${L.number}: ${v.number}`, left, 180)
  g.fillText(`${L.issued}: ${v.issuedAt}`, left, 218)

  let y = 290
  const block = (label: string, value: string, sub?: string) => {
    g.textAlign = startAlign
    font(24)
    g.fillStyle = "#777"
    g.fillText(label, left, y)
    font(34, true)
    g.fillStyle = "#111"
    g.fillText(value, left, y + 44)
    if (sub) {
      font(26)
      g.fillStyle = "#555"
      g.fillText(sub, left, y + 82)
    }
    y += sub ? 130 : 100
  }
  block(L.landlord, v.landlord)
  block(L.tenant, v.tenant)
  block(L.property, v.property, v.address || undefined)
  block(L.period, v.period)

  y += 10
  g.strokeStyle = "#ccc"
  g.lineWidth = 2
  g.beginPath(); g.moveTo(M, y); g.lineTo(W - M, y); g.stroke()
  y += 30
  const line = (label: string, value: string, strong = false) => {
    font(strong ? 34 : 30, strong)
    g.fillStyle = "#111"
    g.textAlign = startAlign
    g.fillText(label, left, y + 40)
    g.textAlign = endAlign
    g.fillText(value, right, y + 40)
    y += 66
  }
  line(L.rent, v.rent)
  line(L.charges, v.charges)
  line(L.total, v.due, true)
  g.beginPath(); g.moveTo(M, y); g.lineTo(W - M, y); g.stroke()
  y += 20
  g.fillStyle = "#4b2e83"
  line(L.received, v.amount, true)
  g.fillStyle = "#111"
  line(L.method, v.method)
  line(L.paidOn, v.paidAt)
  if (!v.settled) line(L.balance, v.balance, true)

  y += 40
  g.textAlign = startAlign
  font(30, true)
  g.fillStyle = v.settled ? "#1b7a3d" : "#b45309"
  const msg = v.settled ? L.settledText : L.partialText
  wrap(g, msg, left, y, W - 2 * M, 42, rtl)

  g.textAlign = endAlign
  font(24)
  g.fillStyle = "#777"
  g.fillText(L.signature, right, H - 330)
  g.strokeStyle = "#999"
  g.beginPath(); g.moveTo(rtl ? M : W - M - 380, H - 200); g.lineTo(rtl ? M + 380 : W - M, H - 200); g.stroke()

  g.textAlign = startAlign
  font(22)
  g.fillStyle = "#888"
  wrap(g, L.footer, left, H - 120, W - 2 * M, 30, rtl)

  const jpeg = await canvasToJpeg(c, 0.9)
  return buildPdf([{ jpeg, width: W, height: H }])
}

function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number, rtl: boolean) {
  const words = text.split(/\s+/)
  let cur = ""
  let yy = y
  for (const w of words) {
    const test = cur ? cur + " " + w : w
    if (g.measureText(test).width > maxW && cur) {
      g.fillText(cur, x, yy)
      yy += lh
      cur = w
    } else cur = test
  }
  if (cur) g.fillText(cur, x, yy)
  void rtl
}
