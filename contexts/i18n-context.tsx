"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { LANGS, translate, type Lang } from "@/lib/i18n"

const STORAGE_KEY = "eservices_lang"

interface I18nValue {
  lang: Lang
  dir: "ltr" | "rtl"
  setLang: (l: Lang) => void
  t: (key: string, vars?: Record<string, string | number>) => string
  money: (cents: number, currency?: string) => string
  date: (value: string | null | undefined) => string
}

const I18nContext = createContext<I18nValue | undefined>(undefined)

function detect(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === "en" || saved === "fr" || saved === "ar") return saved
  } catch {}
  const nav = (typeof navigator !== "undefined" ? navigator.language : "en").toLowerCase()
  return nav.startsWith("fr") ? "fr" : nav.startsWith("ar") ? "ar" : "en"
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en")
  const meta = LANGS.find((l) => l.code === lang) ?? LANGS[0]

  useEffect(() => {
    setLangState(detect())
  }, [])

  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dir = meta.dir
  }, [lang, meta.dir])

  const setLang = useCallback((l: Lang) => {
    setLangState(l)
    try {
      localStorage.setItem(STORAGE_KEY, l)
    } catch {}
  }, [])

  const value = useMemo<I18nValue>(
    () => ({
      lang,
      dir: meta.dir,
      setLang,
      t: (key, vars) => translate(lang, key, vars),
      money: (cents, currency = "MAD") => {
        try {
          return new Intl.NumberFormat(meta.locale, { style: "currency", currency }).format(cents / 100)
        } catch {
          return `${(cents / 100).toFixed(2)} ${currency}`
        }
      },
      date: (v) => {
        if (!v) return ""
        const d = new Date(v.length === 10 ? v + "T00:00:00" : v)
        if (Number.isNaN(d.getTime())) return v
        return v.length === 10 ? d.toLocaleDateString(meta.locale) : d.toLocaleString(meta.locale, { dateStyle: "medium", timeStyle: "short" })
      },
    }),
    [lang, meta.dir, meta.locale, setLang],
  )

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error("useI18n must be used within I18nProvider")
  return ctx
}
