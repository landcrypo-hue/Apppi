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

export function renderPage(img: HTMLImageElement, rotation: number, mode: ScanMode, maxSide = 1800): HTMLCanvasElement {
  const rot = ((rotation % 360) + 360) % 360
  const swap = rot === 90 || rot === 270
  const sw = img.naturalWidth || img.width
  const sh = img.naturalHeight || img.height
  const scale = Math.min(1, maxSide / Math.max(sw, sh))
  const dw = Math.max(1, Math.round(sw * scale))
  const dh = Math.max(1, Math.round(sh * scale))
  const c = document.createElement("canvas")
  c.width = swap ? dh : dw
  c.height = swap ? dw : dh
  const ctx = c.getContext("2d")!
  ctx.fillStyle = "#fff"
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.translate(c.width / 2, c.height / 2)
  ctx.rotate((rot * Math.PI) / 180)
  ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh)
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  if (mode === "original") return c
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
