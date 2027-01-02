import { DICT } from "@/lib/i18n-dict"

// Core languages: complete (texts, letters, PDFs, server messages).
export type Lang = "en" | "fr" | "ar"
// Interface languages: core + extra languages loaded on demand (see PACK_LOADERS).
export type UiLang = Lang | "es" | "pt" | "de" | "it" | "tr" | "id" | "ru" | "zh"

export const LANGS: Array<{ code: UiLang; label: string; dir: "ltr" | "rtl"; locale: string }> = [
  { code: "en", label: "English", dir: "ltr", locale: "en-US" },
  { code: "fr", label: "Français", dir: "ltr", locale: "fr-MA" },
  { code: "ar", label: "العربية", dir: "rtl", locale: "ar-MA-u-nu-latn" },
  { code: "es", label: "Español", dir: "ltr", locale: "es" },
  { code: "pt", label: "Português", dir: "ltr", locale: "pt-BR" },
  { code: "de", label: "Deutsch", dir: "ltr", locale: "de" },
  { code: "it", label: "Italiano", dir: "ltr", locale: "it" },
  { code: "tr", label: "Türkçe", dir: "ltr", locale: "tr" },
  { code: "id", label: "Bahasa Indonesia", dir: "ltr", locale: "id" },
  { code: "ru", label: "Русский", dir: "ltr", locale: "ru" },
  { code: "zh", label: "中文", dir: "ltr", locale: "zh-CN" },
]

export type Pack = Record<string, string>

// Each extra language is its own file, downloaded only when selected.
export const PACK_LOADERS: Partial<Record<UiLang, () => Promise<{ default: Pack }>>> = {
  es: () => import("@/lib/i18n-packs/es"),
  pt: () => import("@/lib/i18n-packs/pt"),
  de: () => import("@/lib/i18n-packs/de"),
  it: () => import("@/lib/i18n-packs/it"),
  tr: () => import("@/lib/i18n-packs/tr"),
  id: () => import("@/lib/i18n-packs/id"),
  ru: () => import("@/lib/i18n-packs/ru"),
  zh: () => import("@/lib/i18n-packs/zh"),
}

// Letters, receipts, PDFs and server messages exist in en/fr/ar only: other languages fall back to English there.
export function docLang(l: UiLang): Lang {
  return l === "fr" || l === "ar" ? l : "en"
}

export function translate(lang: UiLang, key: string, vars?: Record<string, string | number>, pack?: Pack | null): string {
  const entry = DICT[key]
  let s: string
  if (lang === "fr") s = entry ? entry[1] || entry[0] : key
  else if (lang === "ar") s = entry ? entry[2] || entry[0] : key
  else if (lang !== "en" && pack && pack[key]) s = pack[key]
  else s = entry ? entry[0] : key
  if (vars) s = s.replace(/\{(\w+)\}/g, (_m, k: string) => (k in vars ? String(vars[k]) : `{${k}}`))
  return s
}
