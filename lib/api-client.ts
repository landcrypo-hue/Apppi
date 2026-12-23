import { authHeaders } from "@/lib/client-session"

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
    throw new Error((data && data.error) || `Request failed (${res.status})`)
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

// Downloads a protected file (needs the Authorization header, so a plain link cannot be used).
export async function openFile(id: string, name = "file"): Promise<void> {
  const res = await fetch(`/api/files/${encodeURIComponent(id)}`, { headers: authHeaders() })
  if (!res.ok) throw new Error(`Download failed (${res.status})`)
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = name
  a.target = "_blank"
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
