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


const STATUS_CLS: Record<string, string> = {
  pending: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200",
  accepted: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200",
  declined: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200",
  cancelled: "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200",
}

export function StatusPill({ status, label }: { status: string; label: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-3 py-1 text-xs font-semibold ${STATUS_CLS[status] || STATUS_CLS.cancelled}`}>
      {label}
    </span>
  )
}

export const callBtnCls = "gap-2 bg-[#1e3a8a] text-white hover:bg-[#2f55c4] hover:text-white"
export const waBtnCls = "gap-2 bg-[#128c4a] text-white hover:bg-[#0f7a40] hover:text-white"
