"use client"

import { useState } from "react"
import { Loader2, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useConfirm } from "@/components/confirm-dialog"
import { Empty, ErrorNote, Field, Loading, inputCls, useBusy, useLoad, type Row } from "@/components/syndic/common"
import { useI18n } from "@/contexts/i18n-context"
import { api } from "@/lib/api-client"

export const EXPENSE_CATS = ["maintenance", "works", "taxes", "insurance", "utilities", "fees", "other"]
const CURRENCIES = ["MAD", "EUR", "USD"]
const today = () => new Date().toISOString().slice(0, 10)

export function ExpensesSection({ propertyId, currency }: { propertyId: string; currency: string }) {
  const { t, money, date } = useI18n()
  const ask = useConfirm()
  const [year, setYear] = useState(new Date().getUTCFullYear())
  const [adding, setAdding] = useState(false)
  const { data, error, loading, reload } = useLoad(() => api(`/api/rentals/properties/${propertyId}/expenses?year=${year}`), [propertyId, year])
  const items: Row[] = data?.items ?? []
  const totals: Record<string, number> = data?.totals ?? {}
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">{t("fin.expenses")}</h2>
        <div className="flex items-center gap-1">
          <Button size="sm" variant="outline" onClick={() => setYear(year - 1)}>‹</Button>
          <span className="w-12 text-center text-sm font-medium tabular-nums">{year}</span>
          <Button size="sm" variant="outline" disabled={year >= new Date().getUTCFullYear()} onClick={() => setYear(year + 1)}>›</Button>
        </div>
      </div>
      <ErrorNote message={error} />
      {loading && !data ? <Loading /> : (
        <>
          {Object.entries(totals).map(([cur, v]) => (
            <p key={cur} className="text-sm text-muted-foreground">{t("fin.totalYear", { year })} · {cur}: <span className="font-semibold text-destructive tabular-nums">{money(v, cur)}</span></p>
          ))}
          {items.length === 0 && <Empty text={t("fin.noExpenses")} />}
          {items.map((e) => (
            <Card key={e.id}>
              <CardContent className="flex items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{t("fin.cat." + e.category)} · <span className="tabular-nums">{money(e.amount_cents, e.currency)}</span></p>
                  <p className="truncate text-xs text-muted-foreground">{date(e.spent_at)}{e.note ? ` · ${e.note}` : ""}</p>
                </div>
                <Button size="icon" variant="ghost" aria-label={t("common.delete")} onClick={async () => {
                  if (await ask({ title: t("fin.deleteExpense"), message: t("fin.deleteExpenseMsg"), danger: true, confirmLabel: t("common.delete") })) { await api(`/api/rentals/expenses/${e.id}`, { method: "DELETE" }).catch(() => {}); reload() }
                }}><Trash2 className="h-4 w-4 text-destructive" /></Button>
              </CardContent>
            </Card>
          ))}
        </>
      )}
      {adding ? <ExpenseForm propertyId={propertyId} currency={currency} onDone={() => { setAdding(false); reload() }} onCancel={() => setAdding(false)} /> : (
        <Button variant="outline" className="w-full" onClick={() => setAdding(true)}><Plus className="me-1 h-4 w-4" />{t("fin.addExpense")}</Button>
      )}
    </div>
  )
}

function ExpenseForm({ propertyId, currency, onDone, onCancel }: { propertyId: string; currency: string; onDone: () => void; onCancel: () => void }) {
  const { t } = useI18n()
  const [amount, setAmount] = useState("")
  const [cur, setCur] = useState(currency)
  const [category, setCategory] = useState("maintenance")
  const [spent, setSpent] = useState(today())
  const [note, setNote] = useState("")
  const { busy, err, run } = useBusy()
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="grid grid-cols-2 gap-2">
          <Field label={t("fin.amount")}><input className={inputCls} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
          <Field label={t("rent.currency")}><select className={inputCls} value={cur} onChange={(e) => setCur(e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
        </div>
        <Field label={t("fin.category")}><select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)}>{EXPENSE_CATS.map((c) => <option key={c} value={c}>{t("fin.cat." + c)}</option>)}</select></Field>
        <Field label={t("fin.date")}><input className={inputCls} type="date" value={spent} onChange={(e) => setSpent(e.target.value)} /></Field>
        <Field label={t("fin.note")}><input className={inputCls} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <ErrorNote message={err} />
        <div className="flex gap-2">
          <Button disabled={busy || !amount.trim() || !spent} onClick={() => run(() => api(`/api/rentals/properties/${propertyId}/expenses`, { method: "POST", body: { amount, currency: cur, category, spent_at: spent, note } }), onDone)}>
            {busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{t("common.save")}
          </Button>
          <Button variant="outline" onClick={onCancel}>{t("common.cancel")}</Button>
        </div>
      </CardContent>
    </Card>
  )
}
