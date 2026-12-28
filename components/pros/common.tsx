"use client"

import { useState } from "react"
import { BadgeCheck, User } from "lucide-react"
import { useI18n } from "@/contexts/i18n-context"

export const PRO_CATS = ["construction", "plumbing", "electricity", "painting", "cleaning", "moving", "repair", "translation", "paperwork", "tutoring", "digital", "transport", "other"] as const
export const PRO_LANG_LIST = [
  { code: "fr", label: "Français" },
  { code: "en", label: "English" },
  { code: "ar", label: "العربية" },
] as const

export interface ProListItem {
  pid: string
  display_name: string
  category: string
  city: string | null
  country: string | null
  languages: string[]
  from_price_cents: number | null
  thumb: string | null
}

// 1500 -> "15 Pi", 1250 -> "12.5 Pi"
export function piPrice(cents: number): string {
  const v = cents / 100
  return `${Number.isInteger(v) ? v : v.toFixed(2).replace(/0+$/, "")} Pi`
}

export function ProAvatar({ src, name, size = 52 }: { src?: string | null; name: string; size?: number }) {
  const [broken, setBroken] = useState(false)
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("")
  const style = { width: size, height: size, fontSize: Math.round(size * 0.34) }
  if (src && !broken) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" width={size} height={size} style={style} className="shrink-0 rounded-full object-cover" onError={() => setBroken(true)} />
  }
  return (
    <span style={style} className="flex shrink-0 items-center justify-center rounded-full bg-[#dfe6fa] font-semibold text-[#1e3a8a] dark:bg-slate-700 dark:text-blue-200">
      {initials || <User className="h-1/2 w-1/2" aria-hidden="true" />}
    </span>
  )
}

export function PiBadge() {
  const { t } = useI18n()
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#d7ddf0] bg-[#eef1fb] px-2 py-0.5 text-[11px] font-semibold text-[#1e3a8a] dark:border-slate-600 dark:bg-slate-800 dark:text-blue-200">
      <BadgeCheck className="h-3 w-3" aria-hidden="true" /> {t("pro.badge.pi")}
    </span>
  )
}

export const cardCls = "relative overflow-hidden rounded-[20px] border border-[#d7ddf0] bg-[#fffdf8] dark:border-slate-700 dark:bg-slate-900"
