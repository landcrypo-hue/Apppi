import { getPiApiKey } from "@/lib/server/cloudflare"
import { HttpError } from "@/lib/server/errors"

const PI_API = "https://api.minepi.com/v2"

export interface PiUserInfo {
  uid: string
  username: string
  // Only present when the user granted the wallet_address scope. Read from Pi's own answer, never from the client.
  walletAddress?: string
}

const WALLET_RE = /^G[A-Z2-7]{55}$/

export interface PiPaymentDTO {
  identifier: string
  user_uid: string
  amount: number
  memo?: string
  metadata?: Record<string, unknown> | null
  status: {
    developer_approved: boolean
    transaction_verified: boolean
    developer_completed: boolean
    cancelled: boolean
    user_cancelled: boolean
  }
  transaction?: { txid: string; verified: boolean } | null
}

// ── Input validation ────────────────────────────────────────────────────────

export function parsePaymentId(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{6,128}$/.test(value)) {
    throw new HttpError(400, "Invalid payment id")
  }
  return value
}

export function parseTxid(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(value)) {
    throw new HttpError(400, "Invalid transaction id")
  }
  return value
}

// ── User authentication (server-side verification of the Pi access token) ───

// Accepts "Bearer <token>" and a raw "<token>" (the old client sent it raw).
function extractToken(request: Request): string | null {
  const header = request.headers.get("authorization") || ""
  const token = header.replace(/^Bearer\s+/i, "").trim()
  return token.length > 0 ? token : null
}

const userCache = new Map<string, { user: PiUserInfo; expires: number }>()

export async function requireUser(request: Request): Promise<PiUserInfo> {
  const token = extractToken(request)
  if (!token) throw new HttpError(401, "Missing access token")

  const now = Date.now()
  const cached = userCache.get(token)
  if (cached && cached.expires > now) return cached.user

  let res: Response
  try {
    res = await fetch(`${PI_API}/me`, { headers: { Authorization: `Bearer ${token}` } })
  } catch {
    throw new HttpError(502, "Could not reach Pi Network")
  }
  if (!res.ok) throw new HttpError(401, "Invalid or expired Pi session. Please sign in again.")

  const data = (await res.json().catch(() => null)) as { uid?: string; username?: string; wallet_address?: string } | null
  if (!data || typeof data.uid !== "string" || !data.uid) {
    throw new HttpError(401, "Invalid Pi session. Please sign in again.")
  }

  const user: PiUserInfo = { uid: data.uid, username: typeof data.username === "string" ? data.username : "" }
  if (typeof data.wallet_address === "string" && WALLET_RE.test(data.wallet_address)) user.walletAddress = data.wallet_address
  if (userCache.size > 500) userCache.clear()
  userCache.set(token, { user, expires: now + 60_000 })
  return user
}

// ── Pi Platform API (server key) ────────────────────────────────────────────

async function piServer(path: string, method: "GET" | "POST", body?: unknown): Promise<unknown> {
  const apiKey = getPiApiKey() // read first: a missing key must surface as a config error, not a network error
  let res: Response
  try {
    res = await fetch(`${PI_API}${path}`, {
      method,
      headers: { Authorization: `Key ${apiKey}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new HttpError(502, "Could not reach Pi Network")
  }

  const text = await res.text()
  let data: Record<string, unknown> | null = null
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : null
  } catch {
    data = null
  }

  if (!res.ok) {
    const detail = (data && (data.error_message || data.message || data.error)) || `HTTP ${res.status}`
    console.error("[pi-api]", method, path, res.status, detail)
    throw new HttpError(res.status === 404 ? 404 : 502, `Pi API error: ${String(detail)}`)
  }
  return data
}

export async function getPiPayment(paymentId: string): Promise<PiPaymentDTO> {
  const data = (await piServer(`/payments/${encodeURIComponent(paymentId)}`, "GET")) as PiPaymentDTO | null
  if (!data || !data.status || typeof data.user_uid !== "string") {
    throw new HttpError(502, "Unexpected response from Pi Network")
  }
  return data
}

export async function approvePiPayment(paymentId: string): Promise<void> {
  await piServer(`/payments/${encodeURIComponent(paymentId)}/approve`, "POST")
}

export async function completePiPayment(paymentId: string, txid: string): Promise<void> {
  await piServer(`/payments/${encodeURIComponent(paymentId)}/complete`, "POST", { txid })
}

export async function cancelPiPayment(paymentId: string): Promise<void> {
  await piServer(`/payments/${encodeURIComponent(paymentId)}/cancel`, "POST")
}
