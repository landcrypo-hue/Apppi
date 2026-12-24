// Getting a file out of the app. Webviews (Pi Browser) handle this inconsistently, so we offer
// several routes and never claim success when we cannot know.
function toFile(bytes: Uint8Array | ArrayBuffer, name: string, mime: string): File {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  return new File([u8.slice().buffer as ArrayBuffer], name, { type: mime })
}

export function safeName(name: string, ext: string): string {
  const base = name.replace(/[^\p{L}\p{N}._-]+/gu, "_").replace(/^_+|_+$/g, "").slice(0, 60) || "document"
  return base.toLowerCase().endsWith("." + ext) ? base : base + "." + ext
}

// Share sheet when the device supports sharing files (lets the user save to Files/Drive, send on WhatsApp...).
export async function shareFile(bytes: Uint8Array | ArrayBuffer, name: string, mime: string): Promise<"shared" | "unsupported" | "cancelled"> {
  const file = toFile(bytes, name, mime)
  const nav = navigator as any
  if (!nav.share || !nav.canShare || !nav.canShare({ files: [file] })) return "unsupported"
  try {
    await nav.share({ files: [file], title: name })
    return "shared"
  } catch (e) {
    return (e as Error)?.name === "AbortError" ? "cancelled" : "unsupported"
  }
}

export function downloadFile(bytes: Uint8Array | ArrayBuffer, name: string, mime: string) {
  const url = URL.createObjectURL(toFile(bytes, name, mime))
  const a = document.createElement("a")
  a.href = url
  a.download = name
  a.rel = "noopener"
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 120_000)
}

export function openFile(bytes: Uint8Array | ArrayBuffer, name: string, mime: string) {
  const url = URL.createObjectURL(toFile(bytes, name, mime))
  const w = window.open(url, "_blank")
  if (!w) window.location.href = url
  setTimeout(() => URL.revokeObjectURL(url), 300_000)
}

// Best effort: share sheet first, plain download as fallback. Returns how it went.
export async function saveFile(bytes: Uint8Array | ArrayBuffer, name: string, mime: string): Promise<"shared" | "downloaded" | "cancelled"> {
  const r = await shareFile(bytes, name, mime)
  if (r === "shared") return "shared"
  if (r === "cancelled") return "cancelled"
  downloadFile(bytes, name, mime)
  return "downloaded"
}
