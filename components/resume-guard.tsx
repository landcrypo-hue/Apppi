"use client"

import { useEffect } from "react"

// Some mobile browsers (Pi Browser included) drop a page's memory while the app is in the background.
// On return the page can come back blank. This reloads the page once if that happens.
// A loop guard prevents repeated reloads. Nothing is lost: all data lives on the server.
const GUARD = "eservices_resume_reload"
const MIN_HIDDEN_MS = 30_000

function looksBlank(): boolean {
  try {
    const text = (document.body?.innerText ?? "").trim()
    return text.length < 15
  } catch {
    return false
  }
}

function reloadOnce() {
  try {
    const last = Number(sessionStorage.getItem(GUARD) || "0")
    if (Date.now() - last < 15_000) return
    sessionStorage.setItem(GUARD, String(Date.now()))
  } catch {}
  window.location.reload()
}

export function ResumeGuard() {
  useEffect(() => {
    let hiddenAt = 0
    const onVisibility = () => {
      if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return }
      const away = hiddenAt ? Date.now() - hiddenAt : 0
      hiddenAt = 0
      if (away >= MIN_HIDDEN_MS) setTimeout(() => { if (looksBlank()) reloadOnce() }, 600)
    }
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) setTimeout(() => { if (looksBlank()) reloadOnce() }, 600)
    }
    // After a new version is published, an old open page can fail to load a script file: reload to get the new version.
    const onError = (e: ErrorEvent | PromiseRejectionEvent) => {
      const msg = String((e as any)?.message ?? (e as any)?.reason?.message ?? (e as any)?.reason ?? "")
      if (/ChunkLoadError|Loading chunk|Loading CSS chunk|Failed to fetch dynamically imported module/i.test(msg)) reloadOnce()
    }
    document.addEventListener("visibilitychange", onVisibility)
    window.addEventListener("pageshow", onPageShow)
    window.addEventListener("error", onError)
    window.addEventListener("unhandledrejection", onError)
    return () => {
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("pageshow", onPageShow)
      window.removeEventListener("error", onError)
      window.removeEventListener("unhandledrejection", onError)
    }
  }, [])
  return null
}
