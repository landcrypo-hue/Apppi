// Minimal dependency-free PDF writer: one JPEG per A4 page (portrait or landscape), image fitted with margins.
export interface PdfPage {
  jpeg: Uint8Array
  width: number
  height: number
}

export function buildPdf(pages: PdfPage[]): Uint8Array {
  if (!pages.length) throw new Error("No pages")
  const chunks: Uint8Array[] = []
  const offsets: number[] = []
  let len = 0
  const te = new TextEncoder()
  const push = (d: string | Uint8Array) => {
    const b = typeof d === "string" ? te.encode(d) : d
    chunks.push(b)
    len += b.length
  }
  const obj = (n: number, body: () => void) => {
    offsets[n] = len
    push(`${n} 0 obj\n`)
    body()
    push("\nendobj\n")
  }
  // objects: 1 catalog, 2 pages, then per page: page, content, image
  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n")
  obj(1, () => push("<< /Type /Catalog /Pages 2 0 R >>"))
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ")
  obj(2, () => push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`))
  pages.forEach((p, i) => {
    const base = 3 + i * 3
    const land = p.width > p.height
    const W = land ? 841.89 : 595.28
    const H = land ? 595.28 : 841.89
    const m = 20
    const s = Math.min((W - 2 * m) / p.width, (H - 2 * m) / p.height)
    const w = p.width * s
    const h = p.height * s
    const x = (W - w) / 2
    const y = (H - h) / 2
    const content = `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im0 Do Q`
    obj(base, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${base + 2} 0 R >> >> /Contents ${base + 1} 0 R >>`))
    obj(base + 1, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`))
    obj(base + 2, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`)
      push(p.jpeg)
      push("\nendstream")
    })
  })
  const count = 3 + pages.length * 3
  const xref = len
  let x = `xref\n0 ${count}\n0000000000 65535 f \n`
  for (let i = 1; i < count; i++) x += String(offsets[i]).padStart(10, "0") + " 00000 n \n"
  push(x)
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  const out = new Uint8Array(len)
  let o = 0
  for (const c of chunks) {
    out.set(c, o)
    o += c.length
  }
  return out
}

// Reads back the page images of a PDF produced by buildPdf (our own simple layout). Other PDFs return [].
export function extractJpegs(pdf: Uint8Array): Uint8Array[] {
  let text = ""
  const CH = 1 << 15
  for (let i = 0; i < pdf.length; i += CH) text += String.fromCharCode.apply(null, Array.from(pdf.subarray(i, i + CH)))
  const out: Uint8Array[] = []
  const re = /\/Subtype \/Image[^>]*?\/Filter \/DCTDecode \/Length (\d+) >>\nstream\n/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    const start = m.index + m[0].length
    const slice = pdf.slice(start, start + Number(m[1]))
    if (slice.length > 4 && slice[0] === 0xff && slice[1] === 0xd8) out.push(slice)
  }
  return out
}
