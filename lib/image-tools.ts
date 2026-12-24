// Browser image helpers for the scanner: load, rotate, filters (original / grayscale / document).
export type ScanMode = "original" | "gray" | "document"

export function loadImage(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob)
  return new Promise((resolve, reject) => {
    const i = new Image()
    i.onload = () => {
      URL.revokeObjectURL(url)
      resolve(i)
    }
    i.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error("IMAGE_READ"))
    }
    i.src = url
  })
}

// Bradley adaptive threshold using an integral image: robust to shadows and uneven phone lighting.
export function adaptiveThreshold(gray: Uint8ClampedArray, w: number, h: number, win = Math.max(15, Math.round(w / 8)), t = 0.12): Uint8ClampedArray {
  const integral = new Float64Array((w + 1) * (h + 1))
  for (let y = 0; y < h; y++) {
    let row = 0
    for (let x = 0; x < w; x++) {
      row += gray[y * w + x]
      integral[(y + 1) * (w + 1) + x + 1] = integral[y * (w + 1) + x + 1] + row
    }
  }
  const out = new Uint8ClampedArray(w * h)
  const r = win >> 1
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r)
    const y1 = Math.min(h - 1, y + r)
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r)
      const x1 = Math.min(w - 1, x + r)
      const n = (x1 - x0 + 1) * (y1 - y0 + 1)
      const sum = integral[(y1 + 1) * (w + 1) + x1 + 1] - integral[y0 * (w + 1) + x1 + 1] - integral[(y1 + 1) * (w + 1) + x0] + integral[y0 * (w + 1) + x0]
      out[y * w + x] = gray[y * w + x] * n < sum * (1 - t) ? 0 : 255
    }
  }
  return out
}

export interface Pt {
  x: number
  y: number
}
// Corners in order: top-left, top-right, bottom-right, bottom-left, each in 0..1 of the image.
export type Quad = [Pt, Pt, Pt, Pt]
export const FULL_QUAD: Quad = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
]
export const isFullQuad = (q: Quad) => q.every((p, i) => Math.abs(p.x - FULL_QUAD[i].x) < 0.002 && Math.abs(p.y - FULL_QUAD[i].y) < 0.002)

function otsu(gray: Uint8ClampedArray): number {
  const hist = new Array(256).fill(0)
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++
  let sum = 0
  for (let i = 0; i < 256; i++) sum += i * hist[i]
  let wB = 0
  let sB = 0
  let best = 0
  let thr = 127
  for (let t = 0; t < 256; t++) {
    wB += hist[t]
    if (!wB) continue
    const wF = gray.length - wB
    if (!wF) break
    sB += t * hist[t]
    const d = sB / wB - (sum - sB) / wF
    const v = wB * wF * d * d
    if (v > best) {
      best = v
      thr = t
    }
  }
  return thr
}

function boxBlur(src: Uint8ClampedArray, w: number, h: number, r: number): Uint8ClampedArray {
  const tmp = new Float32Array(w * h)
  const out = new Uint8ClampedArray(w * h)
  for (let y = 0; y < h; y++) {
    let acc = 0
    for (let x = -r; x <= r; x++) acc += src[y * w + Math.min(w - 1, Math.max(0, x))]
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = acc / (2 * r + 1)
      acc += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)]
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0
    for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x]
    for (let y = 0; y < h; y++) {
      out[y * w + x] = acc / (2 * r + 1)
      acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]
    }
  }
  return out
}

// Pure function (testable): finds the biggest paper-like quadrilateral in a grayscale image.
export function findDocumentQuad(gray: Uint8ClampedArray, w: number, h: number): Quad | null {
  const blur = boxBlur(boxBlur(gray, w, h, 2), w, h, 2)
  const base = otsu(blur)
  let best: { quad: Quad; area: number } | null = null
  // Several thresholds: shadows or a low-contrast table can defeat a single global one.
  for (const [bright, thr] of [[true, base], [false, base], [true, base - 22], [true, base + 22], [false, base - 22], [false, base + 22]] as Array<[boolean, number]>) {
    const seen = new Uint8Array(w * h)
    const stack = new Int32Array(w * h)
    for (let s0 = 0; s0 < w * h; s0++) {
      if (seen[s0]) continue
      const on0 = bright ? blur[s0] > thr : blur[s0] <= thr
      if (!on0) {
        seen[s0] = 1
        continue
      }
      let sp = 0
      stack[sp++] = s0
      seen[s0] = 1
      let count = 0
      let minX = w, maxX = 0, minY = h, maxY = 0
      let tl = Infinity, br = -Infinity, tr = -Infinity, bl = Infinity
      let pTL = 0, pBR = 0, pTR = 0, pBL = 0
      while (sp) {
        const p = stack[--sp]
        const x = p % w
        const y = (p - x) / w
        count++
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
        const a = x + y
        const d = x - y
        if (a < tl) { tl = a; pTL = p }
        if (a > br) { br = a; pBR = p }
        if (d > tr) { tr = d; pTR = p }
        if (d < bl) { bl = d; pBL = p }
        const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]
        for (const q of nb) {
          if (q < 0 || seen[q]) continue
          const on = bright ? blur[q] > thr : blur[q] <= thr
          seen[q] = 1
          if (on) stack[sp++] = q
        }
      }
      if (count < w * h * 0.15 || count > w * h * 0.95) continue
      const borders = (minX === 0 ? 1 : 0) + (maxX === w - 1 ? 1 : 0) + (minY === 0 ? 1 : 0) + (maxY === h - 1 ? 1 : 0)
      if (borders >= 3) continue
      const pt = (p: number): Pt => ({ x: ((p % w) + 0.5) / w, y: (Math.floor(p / w) + 0.5) / h })
      const quad: Quad = [pt(pTL), pt(pTR), pt(pBR), pt(pBL)]
      let area = 0
      for (let i = 0; i < 4; i++) {
        const a = quad[i]
        const b = quad[(i + 1) % 4]
        area += a.x * w * (b.y * h) - b.x * w * (a.y * h)
      }
      area = Math.abs(area) / 2
      if (area < w * h * 0.2 || count / area < 0.7) continue
      if (!best || area > best.area) best = { quad, area }
    }
  }
  return best ? best.quad : null
}

export function detectDocumentQuad(img: HTMLImageElement): Quad | null {
  const sw = img.naturalWidth || img.width
  const sh = img.naturalHeight || img.height
  const scale = Math.min(1, 320 / Math.max(sw, sh))
  const w = Math.max(8, Math.round(sw * scale))
  const h = Math.max(8, Math.round(sh * scale))
  const c = document.createElement("canvas")
  c.width = w
  c.height = h
  const ctx = c.getContext("2d")!
  ctx.drawImage(img, 0, 0, w, h)
  const px = ctx.getImageData(0, 0, w, h).data
  const gray = new Uint8ClampedArray(w * h)
  for (let i = 0; i < w * h; i++) gray[i] = (px[i * 4] * 299 + px[i * 4 + 1] * 587 + px[i * 4 + 2] * 114) / 1000
  return findDocumentQuad(gray, w, h)
}

// Projective mapping from the unit square to a quad (Heckbert).
export function squareToQuad(q: Array<[number, number]>) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q
  const sx = x0 - x1 + x2 - x3
  const sy = y0 - y1 + y2 - y3
  if (Math.abs(sx) < 1e-9 && Math.abs(sy) < 1e-9) return { a: x1 - x0, b: x3 - x0, c: x0, d: y1 - y0, e: y3 - y0, f: y0, g: 0, h: 0 }
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2
  const den = dx1 * dy2 - dx2 * dy1
  const g = (sx * dy2 - dx2 * sy) / den
  const h = (dx1 * sy - sx * dy1) / den
  return { a: x1 - x0 + g * x1, b: x3 - x0 + h * x3, c: x0, d: y1 - y0 + g * y1, e: y3 - y0 + h * y3, f: y0, g, h }
}

const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

// Zhang & He, "Whiteboard scanning": width/height of a rectangle seen in perspective, principal point = image center.
// P is TL, TR, BR, BL in pixels. Returns null when the view is (nearly) frontal or the maths degenerates.
export function estimateAspect(P: Array<[number, number]>, w: number, h: number): number | null {
  const u0 = w / 2
  const v0 = h / 2
  const m1 = [P[0][0], P[0][1], 1]
  const m2 = [P[1][0], P[1][1], 1]
  const m3 = [P[3][0], P[3][1], 1]
  const m4 = [P[2][0], P[2][1], 1]
  const k2 = dot(cross(m1, m4), m3) / dot(cross(m2, m4), m3)
  const k3 = dot(cross(m1, m4), m2) / dot(cross(m3, m4), m2)
  if (!isFinite(k2) || !isFinite(k3)) return null
  const n2 = [k2 * m2[0] - m1[0], k2 * m2[1] - m1[1], k2 - 1]
  const n3 = [k3 * m3[0] - m1[0], k3 * m3[1] - m1[1], k3 - 1]
  if (Math.abs(n2[2] * n3[2]) < 1e-6) return null // parallel edges: no perspective, keep edge lengths
  const f2 = -(1 / (n2[2] * n3[2])) * (n2[0] * n3[0] - (n2[0] * n3[2] + n2[2] * n3[0]) * u0 + n2[2] * n3[2] * u0 * u0 + (n2[1] * n3[1] - (n2[1] * n3[2] + n2[2] * n3[1]) * v0 + n2[2] * n3[2] * v0 * v0))
  if (!(f2 > 0) || !isFinite(f2)) return null
  const nrm = (n: number[]) => ((n[0] - u0 * n[2]) ** 2 + (n[1] - v0 * n[2]) ** 2) / f2 + n[2] * n[2]
  const r = Math.sqrt(nrm(n2) / nrm(n3))
  return isFinite(r) && r > 0.25 && r < 4 ? r : null
}

// Straightens the quad into a flat rectangle (perspective correction) with bilinear sampling.
export function warpQuad(img: HTMLImageElement, quad: Quad, maxSide: number): HTMLCanvasElement {
  const nw = img.naturalWidth || img.width
  const nh = img.naturalHeight || img.height
  const k = Math.min(1, 2600 / Math.max(nw, nh))
  const sw = Math.max(1, Math.round(nw * k))
  const sh = Math.max(1, Math.round(nh * k))
  const src = document.createElement("canvas")
  src.width = sw
  src.height = sh
  const sctx = src.getContext("2d")!
  sctx.drawImage(img, 0, 0, sw, sh)
  const sd = sctx.getImageData(0, 0, sw, sh).data
  const P = quad.map((p) => [p.x * sw, p.y * sh] as [number, number])
  const len = (a: number, b: number) => Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1])
  let area = 0
  for (let i = 0; i < 4; i++) area += P[i][0] * P[(i + 1) % 4][1] - P[(i + 1) % 4][0] * P[i][1]
  area = Math.abs(area) / 2
  // Real width/height ratio of the sheet, recovered from perspective (not from the distorted edge lengths).
  const ratio = estimateAspect(P, sw, sh) ?? (len(0, 1) + len(3, 2)) / (len(0, 3) + len(1, 2))
  let H = Math.sqrt(area / ratio)
  let W = H * ratio
  const sc = Math.min(1, maxSide / Math.max(W, H))
  W = Math.max(8, Math.round(W * sc))
  H = Math.max(8, Math.round(H * sc))
  const m = squareToQuad(P)
  const out = document.createElement("canvas")
  out.width = W
  out.height = H
  const octx = out.getContext("2d")!
  const od = octx.createImageData(W, H)
  const o = od.data
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W
      const den = m.g * u + m.h * v + 1
      const fx = (m.a * u + m.b * v + m.c) / den - 0.5
      const fy = (m.d * u + m.e * v + m.f) / den - 0.5
      const x0 = Math.max(0, Math.min(sw - 2, Math.floor(fx)))
      const y0 = Math.max(0, Math.min(sh - 2, Math.floor(fy)))
      const tx = Math.max(0, Math.min(1, fx - x0))
      const ty = Math.max(0, Math.min(1, fy - y0))
      const i00 = (y0 * sw + x0) * 4
      const i10 = i00 + 4
      const i01 = i00 + sw * 4
      const i11 = i01 + 4
      const oi = (y * W + x) * 4
      for (let c = 0; c < 3; c++) {
        const top = sd[i00 + c] * (1 - tx) + sd[i10 + c] * tx
        const bot = sd[i01 + c] * (1 - tx) + sd[i11 + c] * tx
        o[oi + c] = top * (1 - ty) + bot * ty
      }
      o[oi + 3] = 255
    }
  }
  octx.putImageData(od, 0, 0)
  return out
}

// quad = the crop (default: whole image). Order of operations: crop/straighten, rotate, filter.
export function renderPage(img: HTMLImageElement, rotation: number, mode: ScanMode, maxSide = 1800, quad?: Quad): HTMLCanvasElement {
  const sw = img.naturalWidth || img.width
  const sh = img.naturalHeight || img.height
  let base: HTMLCanvasElement
  if (quad && !isFullQuad(quad)) base = warpQuad(img, quad, maxSide)
  else {
    const scale = Math.min(1, maxSide / Math.max(sw, sh))
    base = document.createElement("canvas")
    base.width = Math.max(1, Math.round(sw * scale))
    base.height = Math.max(1, Math.round(sh * scale))
    const bctx = base.getContext("2d")!
    bctx.fillStyle = "#fff"
    bctx.fillRect(0, 0, base.width, base.height)
    bctx.drawImage(img, 0, 0, base.width, base.height)
  }
  const rot = ((rotation % 360) + 360) % 360
  let c = base
  if (rot) {
    const swap = rot === 90 || rot === 270
    c = document.createElement("canvas")
    c.width = swap ? base.height : base.width
    c.height = swap ? base.width : base.height
    const rctx = c.getContext("2d")!
    rctx.translate(c.width / 2, c.height / 2)
    rctx.rotate((rot * Math.PI) / 180)
    rctx.drawImage(base, -base.width / 2, -base.height / 2)
  }
  if (mode === "original") return c
  const ctx = c.getContext("2d")!
  const data = ctx.getImageData(0, 0, c.width, c.height)
  const px = data.data
  const n = c.width * c.height
  const gray = new Uint8ClampedArray(n)
  for (let i = 0; i < n; i++) gray[i] = (px[i * 4] * 299 + px[i * 4 + 1] * 587 + px[i * 4 + 2] * 114) / 1000
  const res = mode === "document" ? adaptiveThreshold(gray, c.width, c.height) : gray
  for (let i = 0; i < n; i++) {
    px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = res[i]
    px[i * 4 + 3] = 255
  }
  ctx.putImageData(data, 0, 0)
  return c
}

export function canvasToJpeg(c: HTMLCanvasElement, quality = 0.85): Promise<Uint8Array> {
  return new Promise((resolve, reject) =>
    c.toBlob(
      async (b) => (b ? resolve(new Uint8Array(await b.arrayBuffer())) : reject(new Error("JPEG_FAIL"))),
      "image/jpeg",
      quality,
    ),
  )
}
