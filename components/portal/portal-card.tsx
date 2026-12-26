"use client"

import { useState } from "react"
import { CheckCircle2, Copy, Link2, MessageCircle, RefreshCw, ShieldOff } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useConfirm } from "@/components/confirm-dialog"
import { ErrorNote, Loading, useBusy, useLoad, type Row } from "@/components/syndic/common"
import { useI18n } from "@/contexts/i18n-context"
import { api } from "@/lib/api-client"
import { openExternal } from "@/lib/open-external"
import { whatsappUrl } from "@/lib/reminder-message"

// Private read-only link for a tenant (lease) or a syndic member. `base` ends with /portal.
export function PortalCard({ base, name, phone, cur, kind }: { base: string; name: string; phone?: string | null; cur?: string | null; kind: "lease" | "member" }) {
  const { t, date } = useI18n()
  const ask = useConfirm()
  const d = useLoad(() => api<{ token: string | null; requests?: Row[] }>(base), [base])
  const { busy, err, run } = useBusy()
  const [copied, setCopied] = useState(false)
  if (d.loading && !d.data) return <Loading />
  const token = d.data?.token ?? null
  const url = token ? `${window.location.origin}/p/${token}` : ""
  const text = t("portal.shareText", { name, url })
  const create = () => run(() => api(base, { method: "POST" }), d.reload)
  const regen = async () => {
    if (await ask({ title: t("portal.regenTitle"), message: t("portal.regenMsg"), danger: true, confirmLabel: t("portal.regen") })) create()
  }
  const revoke = async () => {
    if (await ask({ title: t("portal.revokeTitle"), message: t("portal.revokeMsg"), danger: true, confirmLabel: t("portal.revoke") })) run(() => api(base, { method: "DELETE" }), d.reload)
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(url) } catch {
      const ta = document.createElement("textarea")
      ta.value = url
      document.body.appendChild(ta)
      ta.select()
      try { document.execCommand("copy") } catch {}
      ta.remove()
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  const mark = (r: Row) => run(() => api(`/api/rentals/portal-requests/${r.id}`, { method: "PATCH", body: { status: r.status === "done" ? "open" : "done" } }), d.reload)
  const reqs = d.data?.requests ?? []
  return (
    <Card className="border-primary/30">
      <CardContent className="space-y-3 p-4">
        <p className="flex items-center gap-2 font-semibold"><Link2 className="h-4 w-4 text-primary" />{t(kind === "lease" ? "portal.titleLease" : "portal.titleMember")}</p>
        <p className="text-xs leading-snug text-muted-foreground">{t(kind === "lease" ? "portal.helpLease" : "portal.helpMember")}</p>
        <ErrorNote message={err || d.error} />
        {!token ? (
          <Button className="w-full" disabled={busy} onClick={create}>{t("portal.create")}</Button>
        ) : (
          <>
            <input readOnly value={url} onFocus={(e: { currentTarget: HTMLInputElement }) => e.currentTarget.select()} aria-label={t("portal.link")} dir="ltr" className="w-full rounded-md border border-input bg-muted/40 px-3 py-2 text-xs" />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" className="gap-1.5" onClick={copy}><Copy className="h-4 w-4" />{copied ? t("rem.msg.copied") : t("rem.msg.copy")}</Button>
              <Button size="sm" className="gap-1.5" onClick={() => openExternal(whatsappUrl(phone, text, cur))}><MessageCircle className="h-4 w-4" />WhatsApp</Button>
              <Button size="sm" variant="ghost" className="gap-1.5" disabled={busy} onClick={regen}><RefreshCw className="h-4 w-4" />{t("portal.regen")}</Button>
              <Button size="sm" variant="ghost" className="gap-1.5 text-destructive" disabled={busy} onClick={revoke}><ShieldOff className="h-4 w-4" />{t("portal.revoke")}</Button>
            </div>
            <p className="text-[11px] leading-snug text-muted-foreground">{t("portal.warn")}</p>
          </>
        )}
        {kind === "lease" && reqs.length > 0 && (
          <div className="space-y-2 border-t pt-3">
            <p className="text-sm font-semibold">{t("portal.requests")}</p>
            {reqs.map((r: Row) => (
              <div key={r.id} className={`flex items-start justify-between gap-2 rounded-md border p-2 text-sm ${r.status === "done" ? "border-green-600/30 bg-green-600/10" : "border-amber-500/50 bg-amber-500/10"}`}>
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 font-medium">
                    {r.status === "done" ? <CheckCircle2 className="h-4 w-4 shrink-0 text-green-600" /> : <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-amber-500" />}
                    <span className="min-w-0 break-words">{r.title}</span>
                  </p>
                  {r.body && <p className="whitespace-pre-wrap text-xs text-muted-foreground">{r.body}</p>}
                  <p className="text-[11px] text-muted-foreground">
                    <span className={`me-1.5 font-semibold ${r.status === "done" ? "text-green-700 dark:text-green-400" : "text-amber-700 dark:text-amber-400"}`}>{r.status === "done" ? t("portal.handled") : t("portal.new")}</span>
                    {date(String(r.created_at).slice(0, 10))}
                  </p>
                </div>
                <Button size="sm" variant="outline" className="h-7 shrink-0 text-xs" disabled={busy} onClick={() => mark(r)}>{r.status === "done" ? t("portal.reopen") : t("portal.markDone")}</Button>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
