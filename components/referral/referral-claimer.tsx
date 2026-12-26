"use client"

import { useEffect } from "react"
import { usePiAuth } from "@/contexts/pi-auth-context"
import { api } from "@/lib/api-client"

const KEY = "eservices_ref"

// Keeps the referral code of an invitation link (?ref=CODE) and attaches it to the account once the user is signed in.
export function ReferralClaimer() {
  const { isAuthenticated } = usePiAuth()
  useEffect(() => {
    try {
      const ref = new URLSearchParams(window.location.search).get("ref")
      if (ref && /^[A-Za-z0-9]{8}$/.test(ref)) localStorage.setItem(KEY, ref.toUpperCase())
    } catch {}
  }, [])
  useEffect(() => {
    if (!isAuthenticated) return
    let code: string | null = null
    try { code = localStorage.getItem(KEY) } catch {}
    if (!code) return
    const clear = () => { try { localStorage.removeItem(KEY) } catch {} }
    api("/api/referrals/claim", { method: "POST", body: { code } }).then(clear).catch(clear)
  }, [isAuthenticated])
  return null
}
