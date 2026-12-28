"use client"

import { useState } from "react"
import { ShieldCheck } from "lucide-react"
import { ErrorNote, inputCls, useBusy, type Row } from "@/components/syndic/common"
import { piPrice } from "@/components/pros/common"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/contexts/i18n-context"
import { api } from "@/lib/api-client"
import { createPiPayment } from "@/lib/pi-sdk"

export interface JobsCfg {
  enabled: boolean
  commission_rate: number
  commission_min_cents: number
  min_cents: number
  auto_release_days: number
  refusal_refund_days: number
  no_delivery_refund_days: number
}

const box = "space-y-2 rounded-xl border border-[#d7ddf0] bg-[#f6f8fe] p-3 text-sm dark:border-slate-700 dark:bg-slate-800"

function commissionFor(cents: number, cfg: JobsCfg) {
  return Math.min(cents - 1, Math.max(cfg.commission_min_cents, Math.round(cents * cfg.commission_rate)))
}

// Everything about the paid service of one request. Renders nothing while payments are switched off.
export function ProJobPanel({ r, role, cfg, onDone }: { r: Row; role: "pro" | "client"; cfg?: JobsCfg; onDone: () => void }) {
  const { t, date } = useI18n()
  const { busy, err, run } = useBusy()
  const [amount, setAmount] = useState("")
  const [title, setTitle] = useState("")
  const [reason, setReason] = useState("")
  const [refusing, setRefusing] = useState(false)
  if (!cfg?.enabled || r.status !== "accepted") return null
  const j: Row | undefined = r.job
  const post = (path: string, body?: unknown) => run(() => api(path, { method: "POST", body }), onDone)
  const when = j?.auto_at ? date(j.auto_at) : ""

  // ── No price proposed yet
  if (!j) {
    if (role === "client") return null
    const cents = Math.round(Number(amount.replace(",", ".")) * 100)
    const valid = Number.isFinite(cents) && cents >= cfg.min_cents
    return (
      <div className={box}>
        <p className="flex items-center gap-1.5 font-semibold"><ShieldCheck className="h-4 w-4 text-[#1e3a8a]" aria-hidden="true" /> {t("job.proposeTitle")}</p>
        <input className={inputCls} inputMode="decimal" placeholder={t("job.amountPh")} value={amount} onChange={(e) => setAmount(e.target.value)} />
        <input className={inputCls} maxLength={60} placeholder={r.offer_title || t("job.titlePh")} value={title} onChange={(e) => setTitle(e.target.value)} />
        {valid && <p className="text-xs text-muted-foreground">{t("job.youReceive", { net: piPrice(cents - commissionFor(cents, cfg)), fee: piPrice(commissionFor(cents, cfg)) })}</p>}
        <ErrorNote message={err} />
        <Button size="sm" disabled={busy || !valid} onClick={() => post(`/api/pros/requests/${r.id}/job`, { amount, title: title || undefined })}>{t("job.propose")}</Button>
        <p className="text-[11px] text-muted-foreground">{t("job.holdNote")}</p>
      </div>
    )
  }

  const price = piPrice(j.amount_cents)
  const net = piPrice(j.payout_cents)
  const Info = ({ children }: { children: React.ReactNode }) => <p className="text-muted-foreground">{children}</p>

  if (j.status === "proposed") {
    return (
      <div className={box}>
        <p className="font-semibold">{t("job.proposed", { title: j.title, price })}</p>
        {role === "pro" ? <Info>{t("job.waitingPayment")}</Info> : <Info>{t("job.holdNote")}</Info>}
        <ErrorNote message={err} />
        <div className="flex flex-wrap gap-2">
          {role === "client" && (
            <Button
              size="sm"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const res = await createPiPayment("pro-job", j.amount_cents / 100, { serviceId: "pro-job", jobId: j.id })
                  if (res.status !== "completed") throw new Error(t("job.payNotDone"))
                }, onDone)
              }
            >
              {t("job.pay", { price })}
            </Button>
          )}
          <Button size="sm" variant="outline" disabled={busy} onClick={() => post(`/api/pros/jobs/${j.id}/cancel`)}>{role === "pro" ? t("job.withdraw") : t("job.decline")}</Button>
        </div>
      </div>
    )
  }

  if (j.status === "paid" || j.status === "delivered") {
    return (
      <div className={box}>
        <p className="font-semibold">{role === "pro" ? t("job.paidPro", { price, net }) : t("job.paidClient", { price })}</p>
        {j.status === "delivered" && <Info>{role === "pro" ? t("job.deliveredPro", { date: when }) : t("job.deliveredClient", { date: when })}</Info>}
        {j.status === "paid" && role === "pro" && <Info>{t("job.noDeliveryRule", { date: when })}</Info>}
        <ErrorNote message={err} />
        {role === "pro" ? (
          <div className="flex flex-wrap gap-2">
            {j.status === "paid" && <Button size="sm" disabled={busy} onClick={() => post(`/api/pros/jobs/${j.id}/deliver`)}>{t("job.markDone")}</Button>}
            <Button size="sm" variant="outline" disabled={busy} onClick={() => post(`/api/pros/jobs/${j.id}/refund`)}>{t("job.refundClient")}</Button>
          </div>
        ) : refusing ? (
          <div className="space-y-2">
            <textarea className={inputCls} rows={2} maxLength={200} placeholder={t("job.reasonPh")} value={reason} onChange={(e) => setReason(e.target.value)} />
            <p className="text-[11px] text-muted-foreground">{t("job.refuseNote", { days: cfg.refusal_refund_days })}</p>
            <div className="flex gap-2">
              <Button size="sm" disabled={busy} onClick={() => post(`/api/pros/jobs/${j.id}/refuse`, { reason: reason || undefined })}>{t("job.refuseSend")}</Button>
              <Button size="sm" variant="ghost" onClick={() => setRefusing(false)}>{t("job.back")}</Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy} onClick={() => post(`/api/pros/jobs/${j.id}/confirm`)}>{t("job.confirm")}</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => setRefusing(true)}>{t("job.problem")}</Button>
          </div>
        )}
      </div>
    )
  }

  if (j.status === "refused") {
    return (
      <div className={box}>
        <p className="font-semibold">{role === "pro" ? t("job.refusedPro") : t("job.refusedClient")}</p>
        {j.refuse_reason && <Info>« {j.refuse_reason} »</Info>}
        <Info>{t("job.refusedRule", { date: when })}</Info>
        <ErrorNote message={err} />
        {role === "pro" && <Button size="sm" disabled={busy} onClick={() => post(`/api/pros/jobs/${j.id}/refund`)}>{t("job.refundClient")}</Button>}
      </div>
    )
  }

  const line =
    j.status === "confirmed" ? (role === "pro" ? t("job.confirmedPro", { net }) : t("job.confirmedClient"))
    : j.status === "released" ? (role === "pro" ? t("job.releasedPro", { net }) : t("job.releasedClient"))
    : j.status === "refunding" ? (role === "pro" ? t("job.refundingPro") : t("job.refundingClient", { price }))
    : j.status === "refunded" ? t("job.refunded", { price })
    : t("job.cancelled")
  return (
    <div className={box}>
      <p className="font-semibold">{line}</p>
    </div>
  )
}
