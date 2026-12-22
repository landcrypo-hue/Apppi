import { DICT } from "@/lib/i18n-dict"

export type Lang = "en" | "fr" | "ar"

export const LANGS: Array<{ code: Lang; label: string; dir: "ltr" | "rtl"; locale: string }> = [
  { code: "en", label: "English", dir: "ltr", locale: "en-US" },
  { code: "fr", label: "Français", dir: "ltr", locale: "fr-MA" },
  { code: "ar", label: "العربية", dir: "rtl", locale: "ar-MA-u-nu-latn" },
]

export function translate(lang: Lang, key: string, vars?: Record<string, string | number>): string {
  const entry = DICT[key]
  const idx = lang === "fr" ? 1 : lang === "ar" ? 2 : 0
  let s = entry ? entry[idx] || entry[0] : key
  if (vars) s = s.replace(/\{(\w+)\}/g, (_m, k: string) => (k in vars ? String(vars[k]) : `{${k}}`))
  return s
}
