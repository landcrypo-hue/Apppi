"use client"

import { useState } from "react"
import { Copy, Gift, MessageCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { ErrorNote, Loading, inputCls, useBusy, useLoad } from "@/components/syndic/common"
import { useI18n } from "@/contexts/i18n-context"
import { api } from "@/lib/api-client"
import { openExternal } from "@/lib/open-external"

interface RefData { code: string | null; eligible: boolean; referredBy: boolean; stats: { invited: number; subscribed: number; earned: number; used: number; available: number; cap: number } }

export function ReferralCard() {
  const { t } = useI18n()
  const d = useLoad(() => api<RefData>("/api/referrals"), [])
  const { busy, err, run } = useBusy()
  const [copied, setCopied] = useState(false)
  const [code, setCode] = useState("")
  const [done, setDone] = useState(false)
  if (d.loading && !d.data) return <Loading />
  if (!d.data) return <ErrorNote message={d.error} />
  const { stats } = d.data
  const url = d.data.code ? `${window.location.origin}/?ref=${d.data.code}` : window.location.origin
  const text = d.data.code ? t("ref.shareText", { url }) : `${t("invite.text")} ${url}`
  const copy = async () => {
    try { await navigator.clipboard.writeText(text) } catch {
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
  const claim = () => run(() => api("/api/referrals/claim", { method: "POST", body: { code } }), () => { setDone(true); d.reload() })
  return (
    <Card className="gap-0 py-0 border-[#c8962c]/50 bg-gradient-to-br from-[#c8962c]/10 to-transparent">
      <CardContent className="space-y-3 p-4">
        <p className="flex items-center gap-2 font-semibold"><Gift className="h-5 w-5 text-[#c8962c]" />{t("ref.title")}</p>
        <p className="text-sm leading-snug">{d.data.eligible ? t("ref.pitch") : t("ref.lockedPitch")}</p>
        {d.data.code ? (
          <div className="rounded-xl border border-dashed border-[#c8962c] bg-background p-3 text-center">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{t("ref.yourCode")}</p>
            <p className="font-mono text-2xl font-bold tracking-[0.25em]" dir="ltr">{d.data.code}</p>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed bg-background p-3 text-center text-sm text-muted-foreground">🔒 {t("ref.lockedCode")}</div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" className="gap-1.5" onClick={copy}><Copy className="h-4 w-4" />{copied ? t("rem.msg.copied") : t("ref.copy")}</Button>
          <Button size="sm" className="gap-1.5 bg-[#1f9d46] text-white hover:bg-[#188a3a]" onClick={() => openExternal(`https://wa.me/?text=${encodeURIComponent(text)}`)}><MessageCircle className="h-4 w-4" />WhatsApp</Button>
        </div>
        {d.data.eligible && <div className="grid grid-cols-3 gap-2 text-center">
          {[["ref.invited", stats.invited], ["ref.subscribed", stats.subscribed], ["ref.available", stats.available]].map(([k, v]) => (
            <div key={String(k)} className="rounded-lg bg-muted/50 p-2"><p className="text-xl font-bold">{v}</p><p className="text-[11px] leading-tight text-muted-foreground">{t(String(k))}</p></div>
          ))}
        </div>}
        {stats.available > 0 && <p className="rounded-md bg-green-600/10 p-2 text-sm text-green-700 dark:text-green-400">{t("ref.willApply", { n: stats.available })}</p>}
        {d.data.eligible && <p className="text-[11px] leading-snug text-muted-foreground">{t("ref.rules", { cap: stats.cap })}</p>}
        {!d.data.referredBy && !done && (
          <div className="space-y-2 border-t pt-3">
            <p className="text-sm font-medium">{t("ref.haveCode")}</p>
            <div className="flex gap-2">
              <input className={inputCls} dir="ltr" maxLength={8} autoCapitalize="characters" value={code} onChange={(e: { target: { value: string } }) => setCode(e.target.value.toUpperCase())} placeholder="ABCD2345" />
              <Button disabled={busy || code.length !== 8} onClick={claim}>{t("ref.apply")}</Button>
            </div>
            <ErrorNote message={err} />
          </div>
        )}
        {(d.data.referredBy || done) && <p className="text-xs text-muted-foreground">✓ {t("ref.referred")}</p>}
      </CardContent>
    </Card>
  )
}
