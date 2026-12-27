import { buildPdf, type PdfPage } from "@/lib/pdf"
import { canvasToJpeg } from "@/lib/image-tools"

const FONT = '"Segoe UI", Arial, sans-serif'

export type DocBlock =
  | { t: "title"; text: string }
  | { t: "sub"; text: string }
  | { t: "h"; text: string }
  | { t: "p"; text: string }
  | { t: "kv"; k: string; v: string }
  | { t: "item"; n: string; text: string; note?: string }
  | { t: "space"; h: number }
  | { t: "sign"; left: string; right: string }

function wrap(g: CanvasRenderingContext2D, text: string, px: number, maxW: number, bold = false): string[] {
  g.font = `${bold ? "700 " : ""}${px}px ${FONT}`
  const out: string[] = []
  for (const para of String(text).split("\n")) {
    let cur = ""
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const t = cur ? cur + " " + w : w
      if (g.measureText(t).width > maxW && cur) { out.push(cur); cur = w } else cur = t
    }
    out.push(cur)
  }
  return out
}

// Simple portrait A4 text document (convocation, minutes): headings, paragraphs, numbered items, signature boxes.
export async function buildDocPdf(blocks: DocBlock[], footer: string, pageLabel: string, rtl: boolean): Promise<Uint8Array> {
  const W = 1240, H = 1754, M = 100
  const inner = W - 2 * M
  const start: CanvasTextAlign = rtl ? "right" : "left", end: CanvasTextAlign = rtl ? "left" : "right"
  const X = (x: number) => (rtl ? W - x : x)
  const pages: HTMLCanvasElement[] = []
  let g!: CanvasRenderingContext2D
  let y = 0
  const fresh = () => {
    const c = document.createElement("canvas"); c.width = W; c.height = H
    g = c.getContext("2d")!
    g.fillStyle = "#fff"; g.fillRect(0, 0, W, H)
    g.direction = rtl ? "rtl" : "ltr"
    g.fillStyle = "#4b2e83"; g.fillRect(0, 0, W, 14)
    pages.push(c); y = 130
  }
  const ensure = (h: number) => { if (y + h > H - 130) fresh() }
  const lines = (text: string, px: number, color: string, bold = false, indent = 0, gap = 1.45) => {
    const ls = wrap(g, text, px, inner - indent, bold)
    for (const l of ls) {
      ensure(px * gap)
      g.font = `${bold ? "700 " : ""}${px}px ${FONT}`; g.fillStyle = color; g.textAlign = start
      g.fillText(l, X(M + indent), y)
      y += px * gap
    }
  }
  fresh()
  for (const b of blocks) {
    if (b.t === "title") { y += 10; lines(b.text, 54, "#111", true, 0, 1.25); y += 10 }
    else if (b.t === "sub") { lines(b.text, 28, "#4b2e83", true); y += 8 }
    else if (b.t === "h") { y += 18; ensure(80); lines(b.text, 30, "#4b2e83", true); g.strokeStyle = "#d9d3ec"; g.lineWidth = 2; g.beginPath(); g.moveTo(M, y - 20); g.lineTo(W - M, y - 20); g.stroke(); y += 6 }
    else if (b.t === "p") { lines(b.text, 27, "#222"); y += 10 }
    else if (b.t === "kv") {
      ensure(50)
      g.font = `700 27px ${FONT}`; g.fillStyle = "#666"; g.textAlign = start; g.fillText(b.k, X(M), y)
      const kw = Math.min(330, g.measureText(b.k).width + 30)
      const ls = wrap(g, b.v, 27, inner - kw)
      ls.forEach((l, i) => { if (i > 0) ensure(40); g.font = `27px ${FONT}`; g.fillStyle = "#111"; g.fillText(l, X(M + kw), y); y += 40 })
    }
    else if (b.t === "item") {
      ensure(90)
      g.font = `700 27px ${FONT}`; g.fillStyle = "#4b2e83"; g.textAlign = start; g.fillText(b.n, X(M), y)
      const save = y
      lines(b.text, 27, "#111", true, 56)
      if (b.note) lines(b.note, 24, "#444", false, 56, 1.4)
      if (y === save) y += 40
      y += 12
    }
    else if (b.t === "space") y += b.h
    else if (b.t === "sign") {
      ensure(220)
      const bw = (inner - 60) / 2
      g.strokeStyle = "#999"; g.lineWidth = 2
      for (const [i, label] of [b.left, b.right].entries()) {
        const bx = M + i * (bw + 60)
        g.strokeRect(X(bx) - (rtl ? bw : 0), y, bw, 170)
        g.font = `600 24px ${FONT}`; g.fillStyle = "#444"; g.textAlign = start
        g.fillText(label, X(bx + (rtl ? 0 : 0)) + (rtl ? -16 : 16), y + 36)
      }
      y += 200
    }
  }
  const out: PdfPage[] = []
  for (let i = 0; i < pages.length; i++) {
    const c = pages[i]; const gg = c.getContext("2d")!
    gg.direction = rtl ? "rtl" : "ltr"
    gg.font = `17px ${FONT}`; gg.fillStyle = "#888"; gg.textAlign = start
    wrap(gg, footer, 17, inner - 220).slice(0, 2).forEach((l, k) => gg.fillText(l, X(M), H - 76 + k * 24))
    gg.textAlign = end; gg.fillText(`${pageLabel} ${i + 1}/${pages.length}`, X(W - M), H - 60)
    out.push({ jpeg: await canvasToJpeg(c, 0.85), width: W, height: H })
  }
  return buildPdf(out)
}
