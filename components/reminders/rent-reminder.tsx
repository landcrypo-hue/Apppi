"use client"

import { useState } from "react"
import { Copy, MessageCircle, Send, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useI18n } from "@/contexts/i18n-context"
import { openExternal } from "@/lib/open-external"
import { intlDigits, rentReminderText, smsUrl, whatsappUrl, type MsgLang } from "@/lib/reminder-message"

const LANGS: MsgLang[] = ["fr", "en", "ar"]

export function RentReminderPanel({ tenant, phone, n, cents, cur, onClose }: { tenant: string; phone?: string | null; n: number; cents: number; cur: string; onClose: () => void }) {
  const { t, lang, money } = useI18n()
  const [ml, setMl] = useState<MsgLang>(lang as MsgLang)
  const make = (l: MsgLang) => rentReminderText(l, { tenant, n, amount: money(cents, cur) })
  const [text, setText] = useState(make(ml))
  const [copied, setCopied] = useState(false)
  const pick = (l: MsgLang) => { setMl(l); setText(make(l)) }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const ta = document.createElement("textarea")
      ta.value = text
      document.body.appendChild(ta)
      ta.select()
      try { document.execCommand("copy") } catch {}
      ta.remove()
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  const local = !!phone && !intlDigits(phone, cur)
  return (
    <Card className="gap-0 py-0 border-primary/40">
      <CardContent className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <p className="font-semibold">{t("rem.msg.title")}</p>
          <button type="button" onClick={onClose} aria-label={t("common.close")} className="rounded p-1 text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button>
        </div>
        <div className="flex gap-2" role="group" aria-label={t("rem.msg.lang")}>
          {LANGS.map((l) => (
            <button key={l} type="button" onClick={() => pick(l)} className={`rounded-full border px-3 py-1 text-xs font-medium ${ml === l ? "border-primary bg-primary text-primary-foreground" : "border-input"}`}>
              {t("rem.msg.l." + l)}
            </button>
          ))}
        </div>
        <textarea value={text} onChange={(e) => setText(e.target.value)} dir={ml === "ar" ? "rtl" : "ltr"} rows={9} className="w-full rounded-md border border-input bg-background p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={t("rem.msg.title")} />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" className="gap-2" onClick={() => openExternal(whatsappUrl(phone, text, cur))}><MessageCircle className="h-4 w-4" /> WhatsApp</Button>
          <Button size="sm" variant="outline" className="gap-2" onClick={() => { window.location.href = smsUrl(phone, text) }}><Send className="h-4 w-4" /> SMS</Button>
          <Button size="sm" variant="outline" className="gap-2" onClick={copy}><Copy className="h-4 w-4" /> {copied ? t("rem.msg.copied") : t("rem.msg.copy")}</Button>
        </div>
        <p className="text-[11px] leading-snug text-muted-foreground">{t("rem.msg.note")}{local ? " " + t("rem.msg.local") : ""}{!phone ? " " + t("rem.msg.nophone") : ""}</p>
      </CardContent>
    </Card>
  )
}
