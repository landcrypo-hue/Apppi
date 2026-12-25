"use client"

import { ServiceHeader } from "@/components/service-header"
import { PlanCard } from "@/components/plan-card"
import { useState } from "react"
import { ArrowLeft, Plus, Trash2 } from "lucide-react"
import { Header } from "@/components/header"
import { BottomNav } from "@/components/bottom-nav"
import { RequireAuth } from "@/components/require-auth"
import { useConfirm } from "@/components/confirm-dialog"
import { Empty, ErrorNote, Field, Loading, inputCls, useBusy, useLoad, type Row } from "@/components/syndic/common"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useI18n } from "@/contexts/i18n-context"
import { api } from "@/lib/api-client"

const KINDS = ["identity", "civil", "residence", "tax", "business", "property", "other"]
const today = () => new Date().toISOString().slice(0, 10)

function Bar({ done, total }: { done: number; total: number }) {
  const pct = total ? Math.round((done / total) * 100) : 0
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
    </div>
  )
}

function Detail({ id, onBack }: { id: string; onBack: () => void }) {
  const { t, date } = useI18n()
  const ask = useConfirm()
  const d = useLoad(() => api<{ procedure: Row; items: Row[] }>(`/api/procedures/${id}`), [id])
  const { busy, err, run } = useBusy()
  const [label, setLabel] = useState("")
  if (d.loading && !d.data) return <Loading />
  if (!d.data) return <ErrorNote message={d.error} />
  const { procedure: p, items } = d.data
  const done = items.filter((i) => i.done).length
  const overdue = p.due_date && p.status !== "done" && p.due_date < today()
  const toggle = (i: Row) => run(() => api(`/api/procedures/${id}/items/${i.id}`, { method: "PATCH", body: { done: !i.done } }), d.reload)
  const addItem = () => run(() => api(`/api/procedures/${id}/items`, { method: "POST", body: { label } }), () => (setLabel(""), d.reload()))
  const delItem = (i: Row) => run(() => api(`/api/procedures/${id}/items/${i.id}`, { method: "DELETE" }), d.reload)
  const del = async () => {
    if (await ask({ title: t("dialog.deleteTitle"), message: t("prc.deleteMsg", { name: p.title }), danger: true })) run(() => api(`/api/procedures/${id}`, { method: "DELETE" }), onBack)
  }
  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" onClick={onBack} className="gap-1 px-0">
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" /> {t("svc.documents")}
      </Button>
      <div className="space-y-1">
        <h1 className="text-xl font-bold">{p.title}</h1>
        <p className="text-xs text-muted-foreground">
          {t("prc.kind." + p.kind)} · {t("prc.status." + p.status)}
          {p.due_date ? ` · ${t("prc.dueOn", { date: date(p.due_date) })}` : ""}
        </p>
        {overdue && <Badge variant="destructive">{t("prc.overdue")}</Badge>}
        {p.notes && <p className="whitespace-pre-wrap pt-1 text-sm">{p.notes}</p>}
      </div>
      <div className="space-y-1">
        <Bar done={done} total={items.length} />
        <p className="text-xs text-muted-foreground">{t("prc.progress", { done, total: items.length })}</p>
      </div>
      <Card>
        <CardContent className="space-y-2 p-4">
          <h2 className="font-semibold">{t("prc.items")}</h2>
          {items.map((i) => (
            <div key={i.id} className="flex items-center gap-3 py-1">
              <input type="checkbox" className="h-5 w-5 shrink-0" checked={!!i.done} disabled={busy} onChange={() => toggle(i)} aria-label={i.label} />
              <span className={`min-w-0 flex-1 text-sm ${i.done ? "text-muted-foreground line-through" : ""}`}>{i.label}</span>
              <Button size="icon" variant="ghost" aria-label={t("common.delete")} onClick={() => delItem(i)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          <div className="flex gap-2 pt-2">
            <input className={inputCls} maxLength={120} placeholder={t("prc.addItem")} value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => e.key === "Enter" && label.trim() && addItem()} />
            <Button disabled={busy || !label.trim()} onClick={addItem}>
              {t("common.add")}
            </Button>
          </div>
        </CardContent>
      </Card>
      <ErrorNote message={err} />
      <Button variant="outline" className="w-full text-destructive" onClick={del}>
        <Trash2 className="me-2 h-4 w-4" />
        {t("common.delete")}
      </Button>
      <p className="text-xs text-muted-foreground">{t("prc.disclaimer")}</p>
    </div>
  )
}

function Create({ onDone, onCancel }: { onDone: (id: string) => void; onCancel: () => void }) {
  const { t } = useI18n()
  const { busy, err, run } = useBusy()
  const [kind, setKind] = useState("identity")
  const [title, setTitle] = useState("")
  const [due, setDue] = useState("")
  const [notes, setNotes] = useState("")
  const tpl = (k: string) => (k === "other" ? [] : [1, 2, 3, 4, 5].map((n) => t(`prc.tpl.${k}.${n}`)))
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <Field label={t("prc.type")}>
          <select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value)}>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {t("prc.kind." + k)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("prc.name")}>
          <input className={inputCls} maxLength={120} value={title} placeholder={t("prc.kind." + kind)} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label={t("prc.due")}>
          <input type="date" className={inputCls} value={due} onChange={(e) => setDue(e.target.value)} />
        </Field>
        <Field label={t("prc.notes")}>
          <textarea className={inputCls} rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        {kind !== "other" && (
          <ul className="list-disc space-y-1 ps-5 text-sm text-muted-foreground">
            {tpl(kind).map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">{t("prc.disclaimer")}</p>
        <ErrorNote message={err} />
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={onCancel}>
            {t("common.cancel")}
          </Button>
          <Button disabled={busy} onClick={() => run(async () => onDone((await api<{ id: string }>("/api/procedures", { method: "POST", body: { kind, title: title.trim() || t("prc.kind." + kind), notes: notes || undefined, due_date: due || undefined, items: tpl(kind) } })).id))}>
            {t("prc.create")}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function Files() {
  const { t, date } = useI18n()
  const list = useLoad(() => api<{ procedures: Row[] }>("/api/procedures"), [])
  const [open, setOpen] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  if (open) return <Detail id={open} onBack={() => (setOpen(null), list.reload())} />
  return (
    <div className="space-y-4">
      <ServiceHeader art="dossiers" title={t("svc.documents")} subtitle={t("prc.subtitle")} />
      <PlanCard plan="procedures" onChanged={list.reload} />
      {creating ? (
        <Create onCancel={() => setCreating(false)} onDone={(id) => (setCreating(false), setOpen(id))} />
      ) : (
        <Button className="w-full gap-2" onClick={() => setCreating(true)}>
          <Plus className="h-4 w-4" /> {t("prc.new")}
        </Button>
      )}
      {list.loading && !list.data ? (
        <Loading />
      ) : list.error ? (
        <ErrorNote message={list.error} />
      ) : (list.data?.procedures.length ?? 0) === 0 ? (
        <Empty text={t("prc.empty")} />
      ) : (
        list.data!.procedures.map((p) => (
          <Card key={p.id} className="cursor-pointer hover:bg-accent/10" onClick={() => setOpen(p.id)}>
            <CardContent className="space-y-2 p-4">
              <div className="flex items-center gap-2">
                <p className="min-w-0 flex-1 truncate font-medium">{p.title}</p>
                <Badge variant={p.status === "done" ? "secondary" : "default"}>{t("prc.status." + p.status)}</Badge>
              </div>
              <Bar done={p.done} total={p.total} />
              <p className="text-xs text-muted-foreground">
                {t("prc.progress", { done: p.done, total: p.total })}
                {p.due_date ? ` · ${t("prc.dueOn", { date: date(p.due_date) })}` : ""}
              </p>
            </CardContent>
          </Card>
        ))
      )}
    </div>
  )
}

export default function DocumentsPage() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container px-4 pb-24 pt-6">
        <RequireAuth>
          <Files />
        </RequireAuth>
      </main>
      <BottomNav />
    </div>
  )
}
