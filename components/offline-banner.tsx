"use client"

import { useEffect, useState } from "react"
import { WifiOff } from "lucide-react"
import { useI18n } from "@/contexts/i18n-context"

// Small notice above the bottom bar when the phone loses its connection. It never blocks the screen.
export function OfflineBanner() {
  const { t } = useI18n()
  const [off, setOff] = useState(false)
  useEffect(() => {
    const update = () => setOff(!navigator.onLine)
    update()
    window.addEventListener("online", update)
    window.addEventListener("offline", update)
    return () => {
      window.removeEventListener("online", update)
      window.removeEventListener("offline", update)
    }
  }, [])
  if (!off) return null
  return (
    <div role="status" className="fixed inset-x-3 bottom-[4.75rem] z-40 mx-auto flex max-w-lg items-center justify-center gap-2 rounded-full bg-amber-500 px-4 py-2 text-xs font-medium text-white shadow-lg">
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>{t("net.offline")}</span>
    </div>
  )
}
