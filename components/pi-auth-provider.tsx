"use client"

// Compatibility layer: several pages import usePiAuth from here, but the real provider
// is the one mounted in components/app-wrapper.tsx (contexts/pi-auth-context.tsx).
// This file now reads that single source of truth, so every page sees the same login state.

import type { ReactNode } from "react"
import { usePiAuth as useGlobalPiAuth } from "@/contexts/pi-auth-context"
import type { PiUser } from "@/lib/pi-sdk"

export function PiAuthProvider({ children }: { children: ReactNode }) {
  return <>{children}</>
}

export function usePiAuth() {
  const ctx = useGlobalPiAuth()

  const user: PiUser | null = ctx.userData
    ? {
        uid: ctx.userData.id,
        username: ctx.userData.username,
        accessToken: ctx.piAccessToken ?? "",
        scopes: ["username", "payments"],
      }
    : null

  return {
    user,
    isAuthenticated: ctx.isAuthenticated,
    isLoading: ctx.isLoading,
    sdkAvailable: typeof window !== "undefined" && !!(window as any).Pi,
    error: ctx.error,
    login: ctx.login,
    logout: ctx.logout,
    clearError: ctx.clearError,
  }
}
