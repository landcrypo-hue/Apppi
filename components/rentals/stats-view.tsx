"use client"

import { useState } from "react"
import { ArrowLeft, FileText, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { DocViewer } from "@/components/doc-viewer"
import { Empty, ErrorNote, Loading, useLoad, type Row } from "@/components/syndic/common"
import { useI18n } from "@/contexts/i18n-context"
import { api } from "@/lib/api-client"
import { buildNetReportPdf } from "@/lib/report-pdf"


export function StatsView({ onBack }: { onBack: () => void }) {
  const { t, money, uiLang, dir, date } = useI18n()
  const [year, setYear] = useState(new Date().getUTCFullYear())
  const [doc, setDoc] = useState<{ title: string; bytes: Uint8Array } | null>(null)
  const [working, setWorking] = useState("")
  const [err, setErr] = useState("")
  const { data, error, loading } = useLoad(() => api(`/api/rentals/stats?year=${year}`), [year])
  const blocks: Row[] = data?.currencies ?? []
  const occ: Row | undefined = data?.occupancy
  const monthName = (m: number) => new Date(Date.UTC(2000, m - 1, 1)).toLocaleDateString(uiLang === "ar" ? "ar" : uiLang, { month: "short", timeZone: "UTC" })

  const pdf = async (b: Row) => {
    setErr(""); setWorking(b.currency)
    try {
      const m = (n: number) => money(n, b.currency)
      const bytes = await buildNetReportPdf({
        year, landlord: data?.landlord ?? "", currency: b.currency, generatedOn: date(new Date().toISOString().slice(0, 10)),
        rows: (b.properties as Row[]).map((p) => ({ name: p.name, income: m(p.income_cents), expenses: m(p.expenses_cents), net: m(p.net_cents), neg: p.net_cents < 0 })),
        totalIncome: m(b.income_cents), totalExpenses: m(b.expenses_cents), totalNet: m(b.net_cents), totalNeg: b.net_cents < 0,
        categories: (b.categories as Row[]).map((k) => ({ label: t("fin.cat." + k.category), amount: m(k.cents) })),
      }, {
        title: t("fin.pdf.title"), landlord: t("rent.r.landlord"), currency: t("rent.currency"), property: t("rent.r.property"), income: t("fin.income"), expenses: t("fin.expenses"),
        net: t("fin.net"), total: t("stm.total"), categories: t("fin.byCat"), footer: t("fin.disclaimer"), generated: t("stm.generated"),
      }, dir === "rtl")
      setDoc({ title: `${t("fin.pdf.title")} ${year} · ${b.currency}`, bytes })
    } catch (e) { setErr((e as Error).message) } finally { setWorking("") }
  }

  return (
    <>
      <Button variant="ghost" size="sm" className="-ms-2 gap-1" onClick={onBack}><ArrowLeft className="h-4 w-4 rtl:rotate-180" />{t("common.back")}</Button>
      <div className="flex items-center justify-between gap-2">
        <div><h1 className="text-xl font-bold">{t("fin.title")}</h1><p className="text-sm text-muted-foreground">{t("fin.subtitle")}</p></div>
        <div className="flex items-center gap-1">
          <Button size="sm" variant="outline" onClick={() => setYear(year - 1)}>‹</Button>
          <span className="w-12 text-center text-sm font-medium tabular-nums">{year}</span>
          <Button size="sm" variant="outline" disabled={year >= new Date().getUTCFullYear()} onClick={() => setYear(year + 1)}>›</Button>
        </div>
      </div>
      <ErrorNote message={error || err} />
      {loading && !data ? <Loading /> : (
        <>
          {occ && occ.total > 0 && (
            <Card><CardContent className="space-y-1 p-4">
              <p className="text-sm font-medium">{t("fin.occupancy", { n: occ.occupied, total: occ.total })}</p>
              <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${Math.round((occ.occupied / occ.total) * 100)}%` }} /></div>
              {occ.vacant.length > 0 && <p className="text-xs text-muted-foreground">{t("fin.vacant")}: {(occ.vacant as Row[]).map((v) => v.name).join(", ")}</p>}
            </CardContent></Card>
          )}
          {blocks.length === 0 && <Empty text={t("fin.noData")} />}
          {blocks.map((b) => {
            const max = Math.max(1, ...(b.months as Row[]).flatMap((x) => [x.income_cents, x.expenses_cents]))
            return (
              <Card key={b.currency}><CardContent className="space-y-4 p-4">
                <p className="text-xs font-medium text-muted-foreground">{b.currency} · {year}</p>
                <div className="divide-y text-sm">
                  <div className="flex items-center justify-between gap-3 py-2"><span className="text-muted-foreground">{t("fin.income")}</span><span className="font-semibold tabular-nums text-green-600">{money(b.income_cents, b.currency)}</span></div>
                  <div className="flex items-center justify-between gap-3 py-2"><span className="text-muted-foreground">{t("fin.expenses")}</span><span className="font-semibold tabular-nums text-destructive">{money(b.expenses_cents, b.currency)}</span></div>
                  <div className="flex items-center justify-between gap-3 py-2"><span className="font-medium">{t("fin.net")}</span><span className={`text-lg font-bold tabular-nums ${b.net_cents < 0 ? "text-destructive" : ""}`}>{money(b.net_cents, b.currency)}</span></div>
                </div>
                <div>
                  <p className="mb-1 text-xs font-medium text-muted-foreground">{t("fin.byMonth")}</p>
                  <div className="flex h-28 items-end gap-1" dir="ltr">
                    {(b.months as Row[]).map((x) => (
                      <div key={x.month} className="flex flex-1 flex-col items-center gap-1" title={`${monthName(x.month)} · ${money(x.income_cents, b.currency)} / ${money(x.expenses_cents, b.currency)}`}>
                        <div className="flex h-24 w-full items-end gap-px">
                          <div className="w-1/2 rounded-t bg-green-500" style={{ height: `${(x.income_cents / max) * 100}%` }} />
                          <div className="w-1/2 rounded-t bg-red-400" style={{ height: `${(x.expenses_cents / max) * 100}%` }} />
                        </div>
                        <span className="text-[9px] text-muted-foreground">{monthName(x.month).replace(".", "").slice(0, 4)}</span>
                      </div>
                    ))}
                  </div>
                  <p className="mt-1 flex gap-3 text-[11px] text-muted-foreground"><span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm bg-green-500" />{t("fin.income")}</span><span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm bg-red-400" />{t("fin.expenses")}</span></p>
                </div>
                {(b.properties as Row[]).length > 0 && (
                  <div>
                    <p className="mb-1 text-xs font-medium text-muted-foreground">{t("fin.byProp")}</p>
                    <div className="divide-y text-sm">
                      {(b.properties as Row[]).map((p) => (
                        <div key={p.id} className="py-2">
                          <div className="flex items-center justify-between gap-3"><span className="truncate font-medium">{p.name}</span><span className={`tabular-nums font-semibold ${p.net_cents < 0 ? "text-destructive" : ""}`}>{money(p.net_cents, b.currency)}</span></div>
                          <p className="text-xs text-muted-foreground tabular-nums">+{money(p.income_cents, b.currency)} · −{money(p.expenses_cents, b.currency)}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {(b.categories as Row[]).length > 0 && (
                  <div>
                    <p className="mb-1 text-xs font-medium text-muted-foreground">{t("fin.byCat")}</p>
                    <div className="space-y-1 text-sm">
                      {(b.categories as Row[]).map((k) => (
                        <div key={k.category} className="flex items-center justify-between gap-3"><span>{t("fin.cat." + k.category)}</span><span className="tabular-nums">{money(k.cents, b.currency)}</span></div>
                      ))}
                    </div>
                  </div>
                )}
                <Button variant="outline" className="w-full" disabled={!!working} onClick={() => pdf(b)}>
                  {working === b.currency ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : <FileText className="me-2 h-4 w-4" />}{t("fin.pdf")}
                </Button>
              </CardContent></Card>
            )
          })}
          <p className="text-xs text-muted-foreground">{t("fin.disclaimer")}</p>
        </>
      )}
      {doc && <DocViewer title={doc.title} mime="application/pdf" bytes={doc.bytes} onClose={() => setDoc(null)} />}
    </>
  )
}
