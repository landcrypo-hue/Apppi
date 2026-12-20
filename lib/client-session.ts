// Browser-side session storage + helpers to call our own API with the Pi access token.

export type StoredSession = {
  id: string
  username: string
  credits_balance: number
  terms_accepted: boolean
  accessToken?: string
}

const KEY = "eservices_pi_user_data"
const LEGACY_KEY = "pi_user"
const NAME_PREFIX = "ESERVICES_AUTH:"

function normalize(raw: unknown): StoredSession | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  const id = typeof r.id === "string" ? r.id : typeof r.uid === "string" ? r.uid : ""
  const accessToken = typeof r.accessToken === "string" ? r.accessToken : undefined
  if (!id || !accessToken) return null
  return {
    id,
    username: typeof r.username === "string" ? r.username : "",
    credits_balance: typeof r.credits_balance === "number" ? r.credits_balance : 0,
    terms_accepted: r.terms_accepted !== false,
    accessToken,
  }
}

export function saveSession(session: StoredSession): void {
  const raw = JSON.stringify(session)
  try {
    localStorage.setItem(KEY, raw)
    localStorage.setItem(LEGACY_KEY, raw)
  } catch {}
  try {
    sessionStorage.setItem(KEY, raw)
  } catch {}
  try {
    window.name = NAME_PREFIX + encodeURIComponent(raw)
  } catch {}
}

export function clearSession(): void {
  try {
    localStorage.removeItem(KEY)
    localStorage.removeItem(LEGACY_KEY)
  } catch {}
  try {
    sessionStorage.removeItem(KEY)
  } catch {}
  try {
    window.name = ""
  } catch {}
}

export function loadSession(): StoredSession | null {
  if (typeof window === "undefined") return null
  const readers: Array<() => string | null> = [
    () => localStorage.getItem(KEY) || localStorage.getItem(LEGACY_KEY),
    () => sessionStorage.getItem(KEY),
    () =>
      window.name && window.name.startsWith(NAME_PREFIX)
        ? decodeURIComponent(window.name.slice(NAME_PREFIX.length))
        : null,
  ]
  for (const read of readers) {
    try {
      const raw = read()
      if (!raw) continue
      const session = normalize(JSON.parse(raw))
      if (session) return session
    } catch {}
  }
  return null
}

export function getAccessToken(): string | null {
  return loadSession()?.accessToken ?? null
}

export function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = getAccessToken()
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  }
}

export async function readErrorMessage(response: Response): Promise<string> {
  try {
    const data = await response.json()
    if (data && typeof data.error === "string") return data.error
  } catch {}
  return response.statusText || `HTTP ${response.status}`
}
