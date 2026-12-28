"use client"

import { useState } from "react"
import { FileClock, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useConfirm } from "@/components/confirm-dialog"
import { ErrorNote, Field, inputCls, useBusy, useLoad, type Row } from "@/components/syndic/common"
import { useI18n } from "@/contexts/i18n-context"
import { api } from "@/lib/api-client"

const today = () => new Date().toISOString().slice(0, 10)

export function ExpiriesManager({ onChange }: { onChange?: () => void }) {
  const { t, date } = useI18n()
  const ask = useConfirm()
  const d = useLoad(() => api<{ items: Row[] }>("/api/reminders/expiries"), [])
  const { busy, err, run } = useBusy()
  const [open, setOpen] = useState(false)
  const [label, setLabel] = useState("")
  const [on, setOn] = useState("")
  const [remind, setRemind] = useState("30")
  const done = () => { d.reload(); onChange?.() }
  const add = () => run(() => api("/api/reminders/expiries", { method: "POST", body: { label, expires_on: on, remind_days: Number(remind) } }), () => { setLabel(""); setOn(""); setOpen(false); done() })
  const del = async (x: Row) => {
    if (await ask({ title: t("dialog.deleteTitle"), message: t("exp.deleteMsg", { name: x.label }), danger: true })) run(() => api(`/api/reminders/expiries/${x.id}`, { method: "DELETE" }), done)
  }
  const items = d.data?.items ?? []
  return (
    <section className="space-y-3" id="expiries">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold"><FileClock className="h-5 w-5 text-primary" />{t("exp.title")}</h2>
        <Button size="sm" variant="outline" className="gap-1" onClick={() => setOpen(!open)}><Plus className="h-4 w-4" />{t("common.add")}</Button>
      </div>
      <p className="text-xs leading-snug text-muted-foreground">{t("exp.help")}</p>
      <ErrorNote message={err || d.error} />
      {open && (
        <Card className="gap-0 py-0"><CardContent className="space-y-3 p-4">
          <Field label={t("exp.label")}><input className={inputCls} maxLength={80} value={label} onChange={(e) => setLabel(e.target.value)} placeholder={t("exp.placeholder")} /></Field>
          <Field label={t("exp.date")}><input type="date" className={inputCls} min="2000-01-01" value={on} onChange={(e) => setOn(e.target.value)} /></Field>
          <Field label={t("exp.remind")}>
            <select className={inputCls} value={remind} onChange={(e) => setRemind(e.target.value)}>
              {["7", "14", "30", "60", "90"].map((n) => <option key={n} value={n}>{t("exp.daysBefore", { n })}</option>)}
            </select>
          </Field>
          <Button className="w-full" disabled={busy || !label.trim() || !on} onClick={add}>{t("exp.save")}</Button>
        </CardContent></Card>
      )}
      {items.length === 0 && !open && <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">{t("exp.empty")}</p>}
      {items.map((x) => {
        const past = x.expires_on < today()
        return (
          <Card key={x.id} className="gap-0 py-0"><CardContent className="flex items-center justify-between gap-3 p-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{x.label}</p>
              <p className={`text-xs ${past ? "font-semibold text-destructive" : "text-muted-foreground"}`}>{past ? t("exp.expiredOn", { date: date(x.expires_on) }) : t("exp.expiresOn", { date: date(x.expires_on) })}</p>
            </div>
            <Button variant="ghost" size="icon" aria-label={t("common.delete")} onClick={() => del(x)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
          </CardContent></Card>
        )
      })}
    </section>
  )
}
