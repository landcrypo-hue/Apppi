import { buildPdf } from "@/lib/pdf"
import { canvasToJpeg } from "@/lib/image-tools"

export interface LetterView {
  sender: string; senderAddress: string; recipient: string; recipientAddress: string
  place: string; dateText: string; subject: string; subjectLabel: string
  paragraphs: string[]; closing: string; signature: string; footer: string
}
const W = 1240, H = 1754, M = 110

// Draws an A4 letter (RTL aware). Text is wrapped; too-long bodies shrink the font so everything stays on one page.
export async function buildLetterPdf(l: LetterView, rtl: boolean): Promise<Uint8Array> {
  const c = document.createElement("canvas")
  c.width = W; c.height = H
  const g = c.getContext("2d")!
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H)
  g.direction = rtl ? "rtl" : "ltr"
  const left = rtl ? W - M : M, right = rtl ? M : W - M
  const start: CanvasTextAlign = rtl ? "right" : "left", end: CanvasTextAlign = rtl ? "left" : "right"
  const font = (px: number, bold = false) => (g.font = `${bold ? "700 " : ""}${px}px "Segoe UI", Arial, sans-serif`)
  const lines = (text: string, px: number, bold = false): string[] => {
    font(px, bold)
    const out: string[] = []
    for (const para of text.split("\n")) {
      let cur = ""
      for (const w of para.split(/\s+/).filter(Boolean)) {
        const t = cur ? cur + " " + w : w
        if (g.measureText(t).width > W - 2 * M && cur) { out.push(cur); cur = w } else cur = t
      }
      out.push(cur)
    }
    return out
  }
  const bodyBottom = H - 260
  let px = 32
  let plan: { head: number; body: string[][]; total: number } | null = null
  for (; px >= 20; px -= 2) {
    const lh = px * 1.55
    const body = l.paragraphs.map((p) => lines(p, px))
    const n = body.reduce((a, b) => a + b.length, 0) + (body.length - 1) * 0.6 + (l.closing ? lines(l.closing, px).length + 0.8 : 0)
    const headH = 520
    if (headH + n * lh + 220 < bodyBottom) { plan = { head: headH, body, total: n }; break }
  }
  if (!plan) { px = 20; plan = { head: 520, body: l.paragraphs.map((p) => lines(p, 20)), total: 0 } }
  const lh = px * 1.55

  g.fillStyle = "#4b2e83"; g.fillRect(0, 0, W, 10)
  // sender (start) / place+date (end)
  g.fillStyle = "#111"; g.textAlign = start; font(30, true); g.fillText(l.sender, left, 100)
  font(26); g.fillStyle = "#555"
  let y = 140
  for (const s of lines(l.senderAddress, 26).slice(0, 3)) { g.fillText(s, left, y); y += 36 }
  g.textAlign = end; g.fillStyle = "#111"; font(28)
  g.fillText(`${l.place}, ${l.dateText}`, right, 100)
  // recipient
  if (l.recipient) {
    g.textAlign = end; font(30, true)
    const ry = 260
    g.fillText(l.recipient, right, ry)
    font(26); g.fillStyle = "#555"
    let yy = ry + 40
    const ra = lines(l.recipientAddress, 26).slice(0, 3)
    for (const s of ra) { g.fillText(s, right, yy); yy += 36 }
  }
  // subject
  g.textAlign = start; g.fillStyle = "#111"; font(32, true)
  const subj = lines(`${l.subjectLabel}: ${l.subject}`, 32, true)
  let sy = 470
  for (const s of subj.slice(0, 2)) { g.fillText(s, left, sy); sy += 44 }
  // body
  g.fillStyle = "#111"; font(px)
  let by = Math.max(plan.head, sy + 40)
  for (const para of plan.body) {
    for (const s of para) { g.fillText(s, left, by); by += lh }
    by += lh * 0.6
  }
  if (l.closing) { by += lh * 0.2; for (const s of lines(l.closing, px)) { g.fillText(s, left, by); by += lh } }
  // signature
  g.textAlign = end; font(26); g.fillStyle = "#777"
  const sigY = Math.min(Math.max(by + 80, H - 420), H - 330)
  g.fillText(l.signature, right, sigY)
  g.strokeStyle = "#999"; g.lineWidth = 2
  g.beginPath(); g.moveTo(rtl ? M : W - M - 380, sigY + 110); g.lineTo(rtl ? M + 380 : W - M, sigY + 110); g.stroke()
  g.textAlign = start; font(20); g.fillStyle = "#999"
  let fy = H - 90
  for (const s of lines(l.footer, 20).reverse()) { g.fillText(s, left, fy); fy -= 28 }
  const jpeg = await canvasToJpeg(c, 0.9)
  return buildPdf([{ jpeg, width: W, height: H }])
}
