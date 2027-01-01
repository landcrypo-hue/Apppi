"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { LANGS, PACK_LOADERS, docLang, translate, type Lang, type Pack, type UiLang } from "@/lib/i18n"

const STORAGE_KEY = "eservices_lang"

interface I18nValue {
  /** Language of documents, letters and server messages (en, fr or ar). */
  lang: Lang
  /** Language chosen for the interface (includes the extra languages). */
  uiLang: UiLang
  dir: "ltr" | "rtl"
  setLang: (l: UiLang) => void
  t: (key: string, vars?: Record<string, string | number>) => string
  money: (cents: number, currency?: string) => string
  date: (value: string | null | undefined) => string
}

const I18nContext = createContext<I18nValue | undefined>(undefined)

const CODES = LANGS.map((l) => l.code as string)

function detect(): UiLang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved && CODES.includes(saved)) return saved as UiLang
  } catch {}
  const nav = (typeof navigator !== "undefined" ? navigator.language : "en").toLowerCase().slice(0, 2)
  return CODES.includes(nav) ? (nav as UiLang) : "en"
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [uiLang, setLangState] = useState<UiLang>("en")
  const [loaded, setLoaded] = useState<{ lang: UiLang; pack: Pack } | null>(null)
  const meta = LANGS.find((l) => l.code === uiLang) ?? LANGS[0]

  useEffect(() => {
    setLangState(detect())
  }, [])

  useEffect(() => {
    document.documentElement.lang = uiLang
    document.documentElement.dir = meta.dir
  }, [uiLang, meta.dir])

  // Extra languages are downloaded on demand; until then the English text is shown.
  useEffect(() => {
    const loader = PACK_LOADERS[uiLang]
    if (!loader) return
    let alive = true
    loader()
      .then((m) => {
        if (alive) setLoaded({ lang: uiLang, pack: m.default })
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [uiLang])

  const setLang = useCallback((l: UiLang) => {
    setLangState(l)
    try {
      localStorage.setItem(STORAGE_KEY, l)
    } catch {}
  }, [])

  const pack = loaded && loaded.lang === uiLang ? loaded.pack : null

  const value = useMemo<I18nValue>(
    () => ({
      lang: docLang(uiLang),
      uiLang,
      dir: meta.dir,
      setLang,
      t: (key, vars) => translate(uiLang, key, vars, pack),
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
    [uiLang, pack, meta.dir, meta.locale, setLang],
  )

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error("useI18n must be used within I18nProvider")
  return ctx
}
