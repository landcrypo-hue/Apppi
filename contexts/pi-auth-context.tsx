"use client"

import React, { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react"
import { PI_NETWORK_CONFIG, BACKEND_URLS } from "@/lib/system-config"
import { setApiAuthToken } from "@/lib/api"
import { clearSession, loadSession, saveSession } from "@/lib/client-session"

export type LoginDTO = {
  id: string
  username: string
  credits_balance: number
  terms_accepted: boolean
  accessToken?: string
}

const COMMUNICATION_REQUEST_TYPE = "@pi:app:sdk:communication_information_request"
const DEFAULT_ERROR_MESSAGE = "Failed to authenticate or login. Please refresh and try again."
const PI_SCOPES = ["username", "payments", "wallet_address"]
const PI_SCOPES_BASE = ["username", "payments"]

// Asks for the wallet address too. If this Pi version refuses the extra permission (not a cancel by the user),
// fall back to the previous permissions so nobody gets locked out.
async function authenticateWithFallback(Pi: any, onIncomplete: (p: any) => void) {
  try {
    return await Pi.authenticate(PI_SCOPES, onIncomplete)
  } catch (err: any) {
    const msg = String(err?.message ?? err ?? "").toLowerCase()
    if (msg.includes("cancel") || msg.includes("denied") || msg.includes("reject")) throw err
    return await Pi.authenticate(PI_SCOPES_BASE, onIncomplete)
  }
}

interface PiAuthContextType {
  isAuthenticated: boolean
  isLoading: boolean
  authMessage: string
  hasError: boolean
  piAccessToken: string | null
  userData: LoginDTO | null
  error: string | null
  reinitialize: () => Promise<void>
  login: () => Promise<void>
  logout: () => void
  clearError: () => void
}

const PiAuthContext = createContext<PiAuthContextType | undefined>(undefined)

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

async function ensurePiSdk(): Promise<void> {
  const w = window as any
  if (w.Pi) return
  if (!document.querySelector(`script[src="${PI_NETWORK_CONFIG.SDK_URL}"]`)) {
    const script = document.createElement("script")
    script.src = PI_NETWORK_CONFIG.SDK_URL
    script.async = true
    document.head.appendChild(script)
  }
  const start = Date.now()
  while (!w.Pi && Date.now() - start < 15000) {
    await sleep(100)
  }
  if (!w.Pi) {
    throw new Error("SDK failed to load: Pi object not available after script load")
  }
}

function isInIframe(): boolean {
  try {
    return window.self !== window.top
  } catch {
    return true
  }
}

function parseJsonSafely(value: unknown): any {
  if (typeof value === "string") {
    try {
      return JSON.parse(value)
    } catch {
      return null
    }
  }
  return typeof value === "object" && value !== null ? value : null
}

// When embedded in a parent page that already holds a Pi session, ask it for the token.
function requestParentCredentials(): Promise<{ accessToken: string } | null> {
  if (!isInIframe()) return Promise.resolve(null)

  const requestId = `${Date.now()}-${Math.random().toString(16).slice(2)}`

  return new Promise((resolve) => {
    let timeoutId: ReturnType<typeof setTimeout> | null = null

    const listener = (event: MessageEvent) => {
      if (event.source !== window.parent) return
      const data = parseJsonSafely(event.data)
      if (!data || data.type !== COMMUNICATION_REQUEST_TYPE || data.id !== requestId) return
      cleanup()
      const payload = typeof data.payload === "object" && data.payload !== null ? data.payload : {}
      const accessToken = typeof payload.accessToken === "string" ? payload.accessToken : null
      resolve(accessToken ? { accessToken } : null)
    }

    const cleanup = () => {
      window.removeEventListener("message", listener)
      if (timeoutId !== null) clearTimeout(timeoutId)
    }

    timeoutId = setTimeout(() => {
      cleanup()
      resolve(null)
    }, 1500)

    window.addEventListener("message", listener)
    window.parent.postMessage(JSON.stringify({ type: COMMUNICATION_REQUEST_TYPE, id: requestId }), "*")
  })
}

// Pi calls this for a payment left unfinished. Our server decides what to do using Pi's own data.
async function handleIncompletePayment(payment: any): Promise<void> {
  try {
    const paymentId = payment?.identifier
    if (typeof paymentId !== "string") return
    await fetch(BACKEND_URLS.INCOMPLETE_PAYMENT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paymentId }),
    })
  } catch (e) {
    console.warn("Could not resolve incomplete payment:", e)
  }
}

function getErrorMessage(err: unknown): string {
  if (!(err instanceof Error)) return "An unexpected error occurred. Please try again."
  const msg = err.message
  if (msg.includes("SDK failed to load")) {
    return "Failed to load Pi Network SDK. Please check your internet connection."
  }
  if (msg.includes("authenticate")) {
    return "Pi Network authentication failed. Please try again."
  }
  return `Authentication error: ${msg}`
}

export function PiAuthProvider({ children }: { children: ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [authMessage, setAuthMessage] = useState("")
  const [hasError, setHasError] = useState(false)
  const [piAccessToken, setPiAccessToken] = useState<string | null>(null)
  const [userData, setUserData] = useState<LoginDTO | null>(null)
  const [error, setError] = useState<string | null>(null)

  const applySession = (session: LoginDTO) => {
    if (session.accessToken) {
      setApiAuthToken(session.accessToken)
      setPiAccessToken(session.accessToken)
    }
    setUserData(session)
    saveSession(session)
  }

  // The server verifies the token with Pi Network. No fallback: if it fails, the user is NOT logged in.
  const authenticateAndLogin = async (accessToken: string): Promise<void> => {
    setAuthMessage("Logging in...")
    const res = await fetch(BACKEND_URLS.LOGIN, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
      body: "{}",
    })
    if (!res.ok) {
      let message = `Login failed (${res.status})`
      try {
        const data = await res.json()
        if (data && typeof data.error === "string") message = data.error
      } catch {}
      throw new Error(message)
    }
    const data = (await res.json()) as LoginDTO
    applySession({ ...data, accessToken })
  }

  const login = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    setHasError(false)
    try {
      const parent = await requestParentCredentials()
      if (parent) {
        await authenticateAndLogin(parent.accessToken)
      } else {
        setAuthMessage("Loading Pi Network SDK...")
        await ensurePiSdk()
        const Pi = (window as any).Pi

        setAuthMessage("Initializing Pi Network...")
        await Pi.init({ version: "2.0", sandbox: PI_NETWORK_CONFIG.SANDBOX })

        setAuthMessage("Authenticating with Pi Network...")
        const result = await authenticateWithFallback(Pi, handleIncompletePayment)
        if (!result?.accessToken) throw new Error(DEFAULT_ERROR_MESSAGE)

        await authenticateAndLogin(result.accessToken)
      }
      setIsAuthenticated(true)
      setAuthMessage("")
    } catch (err) {
      console.error("Pi Network login failed:", err)
      const message = getErrorMessage(err)
      setHasError(true)
      setAuthMessage(message)
      setError(message)
    } finally {
      setIsLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const logout = () => {
    clearSession()
    setIsAuthenticated(false)
    setUserData(null)
    setPiAccessToken(null)
    setError(null)
    setHasError(false)
    setAuthMessage("")
  }

  const clearError = () => {
    setError(null)
    setHasError(false)
    setAuthMessage("")
  }

  // On page load, a stored session is only trusted after the server confirms the token.
  useEffect(() => {
    let cancelled = false

    const restore = async () => {
      const stored = loadSession()
      if (!stored?.accessToken) return
      try {
        const res = await fetch(BACKEND_URLS.ME, { headers: { Authorization: `Bearer ${stored.accessToken}` } })
        if (res.status === 401 || res.status === 403) {
          clearSession()
          return
        }
        if (!res.ok || cancelled) return
        const data = (await res.json()) as LoginDTO
        if (cancelled) return
        applySession({ ...data, accessToken: stored.accessToken })
        setIsAuthenticated(true)
      } catch {
        // Network problem: stay logged out, the user can sign in again.
      }
    }

    restore()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const value: PiAuthContextType = {
    isAuthenticated,
    isLoading,
    authMessage,
    hasError,
    piAccessToken,
    userData,
    error,
    reinitialize: login,
    login,
    logout,
    clearError,
  }

  return <PiAuthContext.Provider value={value}>{children}</PiAuthContext.Provider>
}

export function usePiAuth() {
  const context = useContext(PiAuthContext)
  if (context === undefined) {
    throw new Error("usePiAuth must be used within a PiAuthProvider")
  }
  return context
}
