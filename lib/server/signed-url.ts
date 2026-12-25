import { getPiApiKey } from "@/lib/server/cloudflare"

// Short-lived signed links for streaming a stored file (video playback needs a real URL, not a blob).
// The signature binds the file id and the expiry; the key never leaves the server.
const enc = new TextEncoder()

async function hmac(data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode("file-stream:" + getPiApiKey()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)))
  return Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("")
}

export async function signFileLink(fileId: string, ttlSeconds = 600): Promise<{ exp: number; sig: string }> {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds
  return { exp, sig: await hmac(`${fileId}.${exp}`) }
}

export async function verifyFileLink(fileId: string, exp: string | null, sig: string | null): Promise<boolean> {
  const e = Number(exp)
  if (!sig || !/^[0-9a-f]{64}$/.test(sig) || !Number.isInteger(e) || e < Math.floor(Date.now() / 1000)) return false
  const good = await hmac(`${fileId}.${e}`)
  let diff = 0
  for (let i = 0; i < 64; i++) diff |= good.charCodeAt(i) ^ sig.charCodeAt(i)
  return diff === 0
}

// Parses a single "bytes=a-b" range. Returns null for no/invalid range.
export function parseRange(header: string | null, size: number): { start: number; end: number } | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? "")
  if (!m || (m[1] === "" && m[2] === "")) return null
  let start: number
  let end: number
  if (m[1] === "") {
    const n = Number(m[2])
    start = Math.max(0, size - n)
    end = size - 1
  } else {
    start = Number(m[1])
    end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1)
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) return null
  return { start, end }
}
