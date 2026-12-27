"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useI18n } from "@/contexts/i18n-context"
import { api } from "@/lib/api-client"
import { ErrorNote, inputCls, useBusy, useLoad, type Row } from "./common"

const thisMonth = () => new Date().toISOString().slice(0, 7)

// Tenant + monthly rent of a lot owned by the residence (a shop of the shopping centre, a parking…).
export function RentEditor({ rid, u, onSaved }: { rid: string; u: Row; onSaved: () => void }) {
  const { t, money } = useI18n()
  const [tenant, setTenant] = useState<string>(u.occupant_name ?? "")
  const [rent, setRent] = useState<string>(u.rent ? String(Number(u.rent) / 100) : "")
  const { busy, err, run } = useBusy()
  const dirty = tenant !== (u.occupant_name ?? "") || rent !== (u.rent ? String(Number(u.rent) / 100) : "")
  const save = () => run(() => api(`/api/syndic/residences/${rid}/units/${u.id}`, { method: "PATCH", body: { occupant_name: tenant, rent: rent || 0 } }), onSaved)
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <input className={inputCls + " h-9"} placeholder={t("lot.tenant")} maxLength={120} value={tenant} onChange={(e) => setTenant(e.target.value)} />
        <input className={inputCls + " h-9"} placeholder={t("lot.rent")} inputMode="decimal" value={rent} onChange={(e) => setRent(e.target.value)} />
      </div>
      {u.rent > 0 && !dirty && <p className="text-xs text-muted-foreground">{t("lot.rentPerMonth", { amount: money(u.rent, "MAD").replace(/\s?MAD$/, "") })}</p>}
      <ErrorNote message={err} />
      {dirty && <Button size="sm" disabled={busy} onClick={save}>{busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{t("common.save")}</Button>}
    </div>
  )
}

// Month view: which tenants paid their rent, one tap to record "received".
export function RentsSection({ rid, currency, onChanged, ro = false }: { rid: string; currency: string; onChanged: () => void; ro?: boolean }) {
  const { t, money, date } = useI18n()
  const [period, setPeriod] = useState(thisMonth())
  const d = useLoad(() => api<{ rents: Row[]; expected: number; collected: number }>(`/api/syndic/residences/${rid}/rents?period=${period}`), [rid, period])
  const { busy, err, run } = useBusy()
  const rents = d.data?.rents ?? []
  const unpaid = rents.filter((r) => !r.paid_at)
  const collect = (ids: string[]) =>
    run(() => api(`/api/syndic/residences/${rid}/rents/collect`, { method: "POST", body: { period, unit_ids: ids } }), () => { d.reload(); onChanged() })
  if (d.loading && !d.data) return null
  if (rents.length === 0 && period === thisMonth()) {
    return <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">{t("lot.rentsEmpty")}</p>
  }
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold">{t("lot.rentsTitle")}</h3>
          <input type="month" className={inputCls + " h-9 max-w-40"} value={period} onChange={(e) => e.target.value && setPeriod(e.target.value)} />
        </div>
        {d.data && <p className="text-sm">{t("lot.rentsSummary", { got: money(d.data.collected, currency), all: money(d.data.expected, currency) })}</p>}
        {rents.map((r) => (
          <div key={r.id} className="flex items-center justify-between gap-2 border-t pt-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium"><span dir="ltr">{r.number}</span> {r.occupant_name ? `· ${r.occupant_name}` : ""}</p>
              <p className="text-xs text-muted-foreground">{money(r.rent, currency)}{r.paid_at ? ` · ${t("lot.paidOn", { d: date(r.paid_at) })}` : ""}</p>
            </div>
            {r.paid_at ? <span className="text-xs font-semibold text-green-700">✓ {t("lot.paid")}</span> : ro ? null : <Button size="sm" disabled={busy} onClick={() => collect([r.id])}>{t("lot.markPaid")}</Button>}
          </div>
        ))}
        {!ro && unpaid.length > 1 && <Button variant="outline" className="w-full" disabled={busy} onClick={() => collect(unpaid.slice(0, 200).map((r) => r.id))}>{t("lot.markAllPaid", { n: unpaid.length })}</Button>}
        <ErrorNote message={err} />
      </CardContent>
    </Card>
  )
}
