import { authHeaders } from "@/lib/client-session"
import { localizeError } from "@/lib/error-i18n"

// Calls our own API with the Pi session token. Throws Error(message) with the server's message.
export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(path, {
    method: opts.method ?? "GET",
    headers: authHeaders(),
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  })
  let data: any = null
  try {
    data = await res.json()
  } catch {}
  if (!res.ok || !data || data.success === false) {
    throw new Error(localizeError((data && data.error) || `Request failed (${res.status})`))
  }
  return data as T
}

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024

function readAsBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "")
    r.onerror = () => reject(new Error("Could not read the file"))
    r.readAsDataURL(blob)
  })
}

// Phone photos are resized/compressed in the browser before upload.
export async function compressImage(file: File, maxSide = 1600, quality = 0.82): Promise<Blob> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = () => reject(new Error("Could not read the image"))
      i.src = url
    })
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(img.width * scale))
    canvas.height = Math.max(1, Math.round(img.height * scale))
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error("Image processing is not available")
    ctx.fillStyle = "#fff"
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Compression failed"))), "image/jpeg", quality))
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function uploadFile(file: File): Promise<{ id: string; name: string; mime: string; size: number }> {
  let blob: Blob = file
  let mime = file.type
  let name = file.name || "file"
  if (mime.startsWith("image/")) {
    blob = await compressImage(file)
    mime = "image/jpeg"
    name = name.replace(/\.[^.]+$/, "") + ".jpg"
  }
  if (blob.size > MAX_UPLOAD_BYTES) throw new Error("FILE_TOO_LARGE")
  const data = await readAsBase64(blob)
  const res = await api<{ file: { id: string; name: string; mime: string; size: number } }>("/api/files", { method: "POST", body: { name, mime, data } })
  return res.file
}

export const MAX_VIDEO_BYTES = 15 * 1024 * 1024
const PART_BYTES = 750_000 // multiple of 3 so each base64 part decodes on its own (<= 1,000,000 chars)
const PARALLEL = 3

function toBase64(bytes: Uint8Array): string {
  let bin = ""
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

// Uploads a video in small parts (one request each) so large files never hit request or row limits.
export async function uploadVideo(file: File, onProgress?: (pct: number) => void): Promise<{ id: string; name: string; mime: string; size: number }> {
  const mime = ["video/mp4", "video/webm", "video/quicktime"].includes(file.type) ? file.type : /\.webm$/i.test(file.name) ? "video/webm" : /\.mov$/i.test(file.name) ? "video/quicktime" : "video/mp4"
  if (file.size > MAX_VIDEO_BYTES) throw new Error("FILE_TOO_LARGE")
  const uploadId = crypto.randomUUID()
  const total = Math.ceil(file.size / PART_BYTES)
  let next = 0
  let done = 0
  // Several parts travel at once: far fewer waiting round trips on a mobile connection.
  const worker = async () => {
    while (true) {
      const i = next++
      if (i >= total) return
      const buf = new Uint8Array(await file.slice(i * PART_BYTES, (i + 1) * PART_BYTES).arrayBuffer())
      await api("/api/files/upload", { method: "POST", body: { action: "part", upload_id: uploadId, idx: i, data: toBase64(buf) } })
      onProgress?.(Math.round((++done / total) * 100))
    }
  }
  await Promise.all(Array.from({ length: Math.min(PARALLEL, total) }, worker))
  const res = await api<{ file: { id: string; name: string; mime: string; size: number } }>("/api/files/upload", {
    method: "POST",
    body: { action: "finish", upload_id: uploadId, name: file.name || "video.mp4", mime, size: file.size },
  })
  return res.file
}

// Fetches a protected stored file (needs the Authorization header, so a plain link cannot be used).
export async function fetchStoredFile(id: string): Promise<{ bytes: Uint8Array; mime: string }> {
  const res = await fetch(`/api/files/${encodeURIComponent(id)}`, { headers: authHeaders() })
  if (!res.ok) throw new Error(`Download failed (${res.status})`)
  return { bytes: new Uint8Array(await res.arrayBuffer()), mime: (res.headers.get("content-type") || "application/octet-stream").split(";")[0] }
}
