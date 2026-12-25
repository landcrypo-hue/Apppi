"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useConfirm } from "@/components/confirm-dialog"
import { useI18n } from "@/contexts/i18n-context"
import { api } from "@/lib/api-client"
import { createPiPayment } from "@/lib/pi-sdk"
import { ErrorNote, type Row } from "./common"

const ms = (s: string) => Date.parse(s.replace(" ", "T") + "Z")

// Subscription status of a residence + Pi payment to subscribe/renew. The server enforces it; this only shows it.
export function SubscriptionCard({ rid, role, sub, onChanged }: { rid: string; role: string; sub: Row; onChanged: () => void }) {
  const { t, date } = useI18n()
  const ask = useConfirm()
  const [open, setOpen] = useState(false)
  const [plans, setPlans] = useState<Row[] | null>(null)
  const [units, setUnits] = useState<number | null>(null)
  const [all, setAll] = useState(false)
  const [busy, setBusy] = useState("")
  const [err, setErr] = useState("")
  const [msg, setMsg] = useState("")
  const days = Math.max(0, Math.ceil((ms(sub.until) - Date.now()) / 86_400_000))
  const manager = role === "manager"
  const warn = !sub.active || days <= 7

  const show = async () => {
    setOpen(true)
    if (!plans) {
      try {
        const r = await api(`/api/syndic/residences/${rid}/subscription`)
        setPlans(r.plans)
        setUnits(r.units)
      } catch (e) {
        setErr((e as Error).message)
      }
    }
  }

  const pay = async (plan: Row) => {
    setErr("")
    setMsg("")
    if (!(await ask({ title: t("sub.payTitle"), message: t("sub.payMsg", { price: plan.price, months: plan.months }), confirmLabel: t("rent.payGo", { price: plan.price }) }))) return
    setBusy(plan.id)
    try {
      const res = await createPiPayment(plan.id, plan.price, { serviceId: plan.id, residenceId: rid })
      if (res.status !== "completed") return setMsg(t("sub.cancelled"))
      const r = await api(`/api/syndic/residences/${rid}/subscription`, { method: "POST", body: { pi_payment_id: res.identifier } })
      setMsg(t("sub.paid", { date: date(r.subscription.until.slice(0, 10)) }))
      setOpen(false)
      onChanged()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy("")
    }
  }

  return (
    <Card className={warn ? "border-destructive/60" : ""}>
      <CardContent className="space-y-2 p-3">
        <p className={`text-sm font-medium ${warn ? "text-destructive" : ""}`}>
          {!sub.active ? t("sub.expired") : sub.trial ? t("sub.trialLeft", { n: days }) : t("sub.active", { date: date(sub.until.slice(0, 10)) })}
        </p>
        {msg && <p className="text-sm text-green-600">{msg}</p>}
        <ErrorNote message={err} />
        {manager ? (
          open ? (
            <div className="space-y-2">
              {(plans ?? []).filter((p) => all || p.tier === plans![0].tier).map((p) => (
                <Button key={p.id} className="h-auto w-full whitespace-normal py-3" variant={p.months === 12 ? "default" : "outline"} disabled={!!busy} onClick={() => pay(p)}>
                  {busy === p.id && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
                  {p.maxUnits >= 100000 ? t(p.months === 12 ? "sub.planMore12" : "sub.planMore1", { price: p.price }) : t(p.months === 12 ? "sub.planLots12" : "sub.planLots1", { price: p.price, lots: p.maxUnits })}
                </Button>
              ))}
              {plans && plans.some((p) => p.tier !== plans[0].tier) && (
                <Button size="sm" variant="ghost" onClick={() => setAll(!all)}>{all ? t("sub.fewerTiers") : t("sub.moreTiers")}</Button>
              )}
              {units !== null && <p className="text-xs text-muted-foreground">{t("sub.lotsInfo", { n: units })}</p>}
              <p className="text-xs text-muted-foreground">{t("sub.hint")}</p>
            </div>
          ) : (
            <Button size="sm" variant={sub.active ? "outline" : "default"} onClick={show}>{t("sub.renew")}</Button>
          )
        ) : (
          !sub.active && <p className="text-xs text-muted-foreground">{t("sub.onlyManager")}</p>
        )}
      </CardContent>
    </Card>
  )
}
