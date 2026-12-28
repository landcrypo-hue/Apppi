"use client"

import { useCallback, useEffect, useState } from "react"
import { Loader2, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useConfirm } from "@/components/confirm-dialog"
import { useI18n } from "@/contexts/i18n-context"
import { api } from "@/lib/api-client"
import { createPiPayment } from "@/lib/pi-sdk"

export type PlanKey = "rentals" | "procedures" | "storage"
type Row = Record<string, any>

const FREE_PROCEDURES = 5
const mb = (n: number) => Math.round((n / 1048576) * 10) / 10
const daysTo = (iso: string) => Math.max(0, Math.ceil((Date.parse(iso.replace(" ", "T") + "Z") - Date.now()) / 86_400_000))

// Shows the state of one paid plan (grace, active, expired, free threshold) and lets the user subscribe / upgrade with Pi.
// The server decides prices and limits; this card only displays them.
export function PlanCard({ plan, always = false, onChanged }: { plan: PlanKey; always?: boolean; onChanged?: () => void }) {
  const { t, date } = useI18n()
  const ask = useConfirm()
  const [data, setData] = useState<Row | null>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState("")
  const [msg, setMsg] = useState("")
  const [err, setErr] = useState("")

  const load = useCallback(async () => {
    try {
      setData(await api("/api/plans"))
    } catch (e) {
      setErr((e as Error).message)
    }
  }, [])
  useEffect(() => { void load() }, [load])

  if (!data) return err ? <p className="text-sm text-destructive">{err}</p> : null
  const p: Row = data.plans[plan]
  const free = data.free
  const expired = !p.active && !!p.endsAt
  const day = (iso: string) => date(iso.slice(0, 10))

  let line = ""
  let tone: "info" | "warn" | "bad" = "info"
  let needs = false
  if (plan === "rentals") {
    if (p.grace) { line = t("plan.grace", { n: daysTo(p.graceEndsAt), date: day(p.graceEndsAt) }); tone = "warn" }
    else if (p.active) line = t("plan.rentals.active", { date: day(p.endsAt), cap: p.capacity, used: p.usage })
    else if (expired) { line = t("plan.rentals.expired", { date: day(p.endsAt) }); tone = "bad"; needs = true }
    else { line = t("plan.rentals.none"); tone = "warn"; needs = true }
  } else if (plan === "procedures") {
    if (p.active) line = t("plan.proc.active", { date: day(p.endsAt), cap: p.capacity, used: p.usage })
    else {
      line = t("plan.proc.free", { used: p.usage, free: free.procedures ?? FREE_PROCEDURES })
      needs = p.usage >= (free.procedures ?? FREE_PROCEDURES)
      if (needs) tone = "warn"
      if (p.grace) line += " · " + t("plan.grace", { n: daysTo(p.graceEndsAt), date: day(p.graceEndsAt) })
    }
  } else {
    const limit = mb(data.storage.limit)
    if (p.active) line = t("plan.sto.active", { date: day(p.endsAt), used: mb(p.usage), limit })
    else {
      line = t("plan.sto.free", { used: mb(p.usage), limit })
      needs = p.usage >= data.storage.limit * 0.9
      if (needs) tone = "warn"
      if (p.grace) line += " · " + t("plan.grace", { n: daysTo(p.graceEndsAt), date: day(p.graceEndsAt) })
    }
  }

  // Compact mode: nothing to say while the free allowance is comfortable.
  if (!always && !needs && !p.grace && !p.active && !open) return null

  const pay = async (o: Row) => {
    setErr("")
    setMsg("")
    if (!(await ask({ title: t("plan.confirmTitle"), message: t("plan.confirmMsg", { price: o.price, months: o.months }), confirmLabel: t("plan.m" + o.months, { price: o.price }) }))) return
    setBusy(o.id)
    try {
      const res = await createPiPayment(o.id, o.price, { serviceId: o.id })
      if (res.status !== "completed") return setMsg(t("plan.cancelled"))
      const r = await api("/api/plans", { method: "POST", body: { plan, pi_payment_id: res.identifier } })
      setMsg(t("plan.paid", { date: day(r.plan.endsAt) }))
      setOpen(false)
      await load()
      onChanged?.()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy("")
    }
  }

  const border = tone === "bad" ? "border-destructive/60" : tone === "warn" ? "border-amber-400/70 bg-amber-50 dark:bg-amber-950/20" : ""
  return (
    <Card className={`gap-0 py-0 ${border}`} data-plan={plan}>
      <CardContent className="space-y-2 p-3">
        <div className="flex items-start gap-2">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{t(`plan.${plan}.title`)}</p>
            <p className={`text-sm ${tone === "bad" ? "text-destructive" : "text-muted-foreground"}`}>{line}</p>
            {plan === "procedures" && <p className="text-xs text-muted-foreground">{t("plan.proc.hint")}</p>}
            {plan === "storage" && <p className="text-xs text-muted-foreground">{t("plan.sto.hint")}</p>}
          </div>
        </div>
        {msg && <p className="text-sm text-green-600">{msg}</p>}
        {err && <p className="text-sm text-destructive">{err}</p>}
        {open ? (
          <div className="space-y-3">
            {(p.offers as Row[]).filter((o) => o.months === 1).map((m1) => {
              const m12 = (p.offers as Row[]).find((o) => o.tier === m1.tier && o.months === 12)!
              return (
                <div key={m1.tier} className="space-y-1 rounded-md border p-2">
                  <p className="text-sm font-medium">{t(`plan.upTo.${plan}`, { n: m1.capacity })}</p>
                  <div className="grid grid-cols-2 gap-2">
                    {[m1, m12].map((o) => (
                      <Button key={o.id} size="sm" variant={o.months === 12 ? "default" : "outline"} className="h-auto whitespace-normal py-2" disabled={!!busy} onClick={() => pay(o)}>
                        {busy === o.id && <Loader2 className="me-1 h-4 w-4 animate-spin" />}
                        {t("plan.m" + o.months, { price: o.price })}
                      </Button>
                    ))}
                  </div>
                </div>
              )
            })}
            <p className="text-xs text-muted-foreground">{t("plan.note")}</p>
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>{t("plan.close")}</Button>
          </div>
        ) : (
          <Button size="sm" variant={needs ? "default" : "outline"} onClick={() => setOpen(true)}>{p.active ? t("plan.renew") : t("plan.subscribe")}</Button>
        )}
      </CardContent>
    </Card>
  )
}
