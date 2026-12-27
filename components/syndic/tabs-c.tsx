"use client"

import { useState } from "react"
import { Trash2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { useI18n } from "@/contexts/i18n-context"
import { useConfirm } from "@/components/confirm-dialog"
import { api } from "@/lib/api-client"
import { StoredFileButton } from "@/components/stored-file"
import { RentsSection } from "./rents"
import { DOC_KINDS, EXPENSE_CATS, Empty, ErrorNote, Field, FilePicker, Loading, StatusBadge, inputCls, perms, useBusy, useLoad, type Row, type TabProps } from "./common"

const today = () => new Date().toISOString().slice(0, 10)

function FileLink({ id, name }: { id: string; name: string }) {
  return <StoredFileButton id={id} name={name} />
}


function OtherIncomes({ rid, currency, reloadKey, ro = false }: { rid: string; currency: string; reloadKey?: number; ro?: boolean }) {
  const { t, money, date } = useI18n()
  const ask = useConfirm()
  const inc = useLoad(() => api<{ incomes: Row[] }>(`/api/syndic/residences/${rid}/incomes`), [rid, reloadKey])
  const { busy, err, run } = useBusy()
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ label: "", amount: "", received_at: today() })
  const list = inc.data?.incomes ?? []
  const total = list.reduce((a, e) => a + Number(e.amount), 0)
  const add = () =>
    run(
      () => api(`/api/syndic/residences/${rid}/incomes`, { method: "POST", body: { label: f.label, amount: f.amount, received_at: f.received_at } }),
      () => { setF({ ...f, label: "", amount: "" }); inc.reload() },
    )
  const del = (id: string) => ask({ message: t("common.confirmDelete"), danger: true }).then((ok) => ok && run(() => api(`/api/syndic/residences/${rid}/incomes/${id}`, { method: "DELETE" }), inc.reload))
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <button type="button" className="flex w-full items-center justify-between text-start" onClick={() => setOpen(!open)}>
          <span className="font-semibold">{t("lot.otherIncome")}{list.length > 0 ? ` · ${money(total, currency)}` : ""}</span>
          <span className="text-muted-foreground">{open ? "−" : "+"}</span>
        </button>
        {open && (
          <>
            {!ro && (
              <>
            <p className="text-xs text-muted-foreground">{t("inc.hint")}</p>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("syn.description")}><input className={inputCls} value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder={t("inc.example")} /></Field>
              <Field label={t("syn.amount")}><input className={inputCls} inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
            </div>
            <Field label={t("common.date")}><input className={inputCls} type="date" value={f.received_at} onChange={(e) => setF({ ...f, received_at: e.target.value })} /></Field>
            <ErrorNote message={err} />
            <Button className="w-full" disabled={busy || !f.label.trim() || !f.amount} onClick={add}>{t("common.add")}</Button>
              </>
            )}
            {list.map((e) => (
              <div key={e.id} className="flex items-center justify-between gap-2 border-t pt-2">
                <div className="min-w-0"><p className="truncate text-sm font-medium">{e.label}</p><p className="text-xs text-muted-foreground">{date(e.received_at)}</p></div>
                <div className="flex items-center gap-1"><span className="font-semibold text-green-700">+{money(e.amount, currency)}</span>{!ro && <Button variant="ghost" size="icon" onClick={() => del(e.id)} aria-label={t("common.delete")}><Trash2 className="h-4 w-4 text-destructive" /></Button>}</div>
              </div>
            ))}
          </>
        )}
      </CardContent>
    </Card>
  )
}

export function ExpensesTab({ rid, role, title, currency }: TabProps) {
  const { t, money, date } = useI18n()
  const ask = useConfirm()
  const mgr = role === "manager"
  const pay = perms(role, title).money
  const ex = useLoad(() => api<{ expenses: Row[] }>(`/api/syndic/residences/${rid}/expenses`), [rid])
  const sup = useLoad(() => (mgr ? api<{ suppliers: Row[] }>(`/api/syndic/residences/${rid}/suppliers`) : Promise.resolve({ suppliers: [] as Row[] })), [rid, mgr])
  const { busy, err, run } = useBusy()
  const [f, setF] = useState({ category: "water", label: "", amount: "", spent_at: today(), supplier: "" })
  const [file, setFile] = useState<{ id: string } | null>(null)
  const [incKey, setIncKey] = useState(0)
  const list = ex.data?.expenses ?? []
  const total = list.reduce((a, e) => a + Number(e.amount), 0)
  const add = () =>
    run(
      () => api(`/api/syndic/residences/${rid}/expenses`, { method: "POST", body: { ...f, supplier: f.supplier || undefined, file_id: file?.id } }),
      () => { setF({ ...f, label: "", amount: "", supplier: "" }); setFile(null); ex.reload() },
    )
  const del = (id: string) => ask({ message: t("common.confirmDelete"), danger: true }).then((ok) => ok && run(() => api(`/api/syndic/residences/${rid}/expenses/${id}`, { method: "DELETE" }), ex.reload))
  return (
    <div className="space-y-4">
      {mgr && <RentsSection rid={rid} currency={currency} ro={!pay} onChanged={() => setIncKey((k) => k + 1)} />}
      {mgr && <OtherIncomes rid={rid} currency={currency} reloadKey={incKey} ro={!pay} />}
      {pay && (
        <Card>
          <CardContent className="space-y-3 p-4">
            <h3 className="font-semibold">{t("syn.addExpense")}</h3>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("syn.category")}><select className={inputCls} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{EXPENSE_CATS.map((c) => <option key={c} value={c}>{t("cat." + c)}</option>)}</select></Field>
              <Field label={t("syn.amount")}><input className={inputCls} inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
              <Field label={t("syn.description")}><input className={inputCls} value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></Field>
              <Field label={t("common.date")}><input className={inputCls} type="date" value={f.spent_at} onChange={(e) => setF({ ...f, spent_at: e.target.value })} /></Field>
            </div>
            <Field label={t("syn.supplier")}><input className={inputCls} list="supplier-names" value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })} /><datalist id="supplier-names">{(sup.data?.suppliers ?? []).map((x) => <option key={x.id} value={x.name} />)}</datalist></Field>
            <FilePicker label={t("syn.attachReceipt")} onUploaded={setFile} />
            <ErrorNote message={err} />
            <Button className="w-full" disabled={busy || !f.label.trim() || !f.amount} onClick={add}>{t("common.add")}</Button>
          </CardContent>
        </Card>
      )}
      {ex.loading ? <Loading /> : list.length === 0 ? <Empty text={t("syn.noExpenses")} /> : (
        <>
          <p className="text-sm font-semibold">{t("syn.expenses")}: {money(total, currency)}</p>
          {list.map((e) => (
            <Card key={e.id}>
              <CardContent className="flex items-start justify-between gap-2 p-3">
                <div className="min-w-0">
                  <p className="font-semibold">{e.label} <Badge variant="secondary" className="ms-1">{t("cat." + e.category)}</Badge></p>
                  <p className="text-xs text-muted-foreground">{[date(e.spent_at), e.supplier].filter(Boolean).join(" · ")}</p>
                  {e.file_id && <FileLink id={e.file_id} name={e.label} />}
                </div>
                <div className="flex items-center gap-1">
                  <span className="font-semibold">{money(e.amount, currency)}</span>
                  {pay && <Button variant="ghost" size="icon" onClick={() => del(e.id)} aria-label={t("common.delete")}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
                </div>
              </CardContent>
            </Card>
          ))}
        </>
      )}
      {!pay && <ErrorNote message={err} />}
    </div>
  )
}

export function DocumentsTab({ rid, role, title: bt }: TabProps) {
  const { t, date } = useI18n()
  const ask = useConfirm()
  const mgr = perms(role, bt).write
  const docs = useLoad(() => api<{ documents: Row[] }>(`/api/syndic/residences/${rid}/documents`), [rid])
  const { busy, err, run } = useBusy()
  const [kind, setKind] = useState("regulation")
  const [title, setTitle] = useState("")
  const [file, setFile] = useState<{ id: string } | null>(null)
  const [pickerKey, setPickerKey] = useState(0)
  const add = () =>
    run(
      () => api(`/api/syndic/residences/${rid}/documents`, { method: "POST", body: { kind, title, file_id: file?.id } }),
      () => { setTitle(""); setFile(null); setPickerKey(pickerKey + 1); docs.reload() },
    )
  const del = (id: string) => ask({ message: t("common.confirmDelete"), danger: true }).then((ok) => ok && run(() => api(`/api/syndic/residences/${rid}/documents/${id}`, { method: "DELETE" }), docs.reload))
  return (
    <div className="space-y-4">
      {mgr && (
        <Card>
          <CardContent className="space-y-3 p-4">
            <h3 className="font-semibold">{t("syn.addDocument")}</h3>
            <p className="text-xs text-muted-foreground">{t("syn.docHint")}</p>
            <Field label={t("syn.docType")}><select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value)}>{DOC_KINDS.map((k) => <option key={k} value={k}>{t("doc." + k)}</option>)}</select></Field>
            <Field label={t("syn.docTitle")}><input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
            <FilePicker key={pickerKey} onUploaded={setFile} />
            <ErrorNote message={err} />
            <Button className="w-full" disabled={busy || !title.trim() || !file} onClick={add}>{t("common.add")}</Button>
          </CardContent>
        </Card>
      )}
      {docs.loading ? <Loading /> : (docs.data?.documents ?? []).length === 0 ? <Empty text={t("syn.noDocuments")} /> : (
        (docs.data?.documents ?? []).map((d) => (
          <Card key={d.id}>
            <CardContent className="flex items-center justify-between gap-2 p-3">
              <div className="min-w-0">
                <p className="truncate font-semibold">{d.title}</p>
                <p className="text-xs text-muted-foreground">{t("doc." + d.kind)} · {date(String(d.created_at).slice(0, 10))} · {(d.size / 1024).toFixed(0)} KB</p>
              </div>
              <div className="flex items-center">
                <FileLink id={d.file_id} name={d.file_name} />
                {mgr && <Button variant="ghost" size="icon" onClick={() => del(d.id)} aria-label={t("common.delete")}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
              </div>
            </CardContent>
          </Card>
        ))
      )}
      {!mgr && <ErrorNote message={err} />}
    </div>
  )
}

export function IncidentsTab({ rid, role, title: bt }: TabProps) {
  const { t, date } = useI18n()
  const mgr = perms(role, bt).write
  const list = useLoad(() => api<{ incidents: Row[] }>(`/api/syndic/residences/${rid}/incidents`), [rid])
  const units = useLoad(() => api<{ units: Row[] }>(`/api/syndic/residences/${rid}/units`), [rid])
  const { busy, err, run } = useBusy()
  const [f, setF] = useState({ title: "", description: "", priority: "normal", unit_id: "" })
  const [photo, setPhoto] = useState<{ id: string } | null>(null)
  const [pickerKey, setPickerKey] = useState(0)
  const [note, setNote] = useState<Record<string, string>>({})
  const report = () =>
    run(
      () => api(`/api/syndic/residences/${rid}/incidents`, { method: "POST", body: { ...f, description: f.description || undefined, unit_id: f.unit_id || undefined, photo_file_id: photo?.id } }),
      () => { setF({ title: "", description: "", priority: "normal", unit_id: "" }); setPhoto(null); setPickerKey(pickerKey + 1); list.reload() },
    )
  const update = (id: string, body: Row) => run(() => api(`/api/syndic/residences/${rid}/incidents/${id}`, { method: "PATCH", body }), list.reload)
  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="space-y-3 p-4">
          <h3 className="font-semibold">{t("syn.reportIncident")}</h3>
          <Field label={t("syn.incidentTitle")}><input className={inputCls} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={t("syn.incidentEx")} /></Field>
          <Field label={t("syn.description")}><textarea className={inputCls} rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("syn.priority")}><select className={inputCls} value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}>{["low", "normal", "urgent"].map((p) => <option key={p} value={p}>{t("prio." + p)}</option>)}</select></Field>
            <Field label={t("syn.unit")}><select className={inputCls} value={f.unit_id} onChange={(e) => setF({ ...f, unit_id: e.target.value })}><option value="">{t("syn.commonAreas")}</option>{(units.data?.units ?? []).map((u) => <option key={u.id} value={u.id}>{u.number}</option>)}</select></Field>
          </div>
          <FilePicker key={pickerKey} label={t("syn.addPhoto")} accept="image/*" onUploaded={setPhoto} />
          <ErrorNote message={err} />
          <Button className="w-full" disabled={busy || !f.title.trim()} onClick={report}>{t("syn.report")}</Button>
        </CardContent>
      </Card>
      {list.loading ? <Loading /> : (list.data?.incidents ?? []).length === 0 ? <Empty text={t("syn.noIncidents")} /> : (
        (list.data?.incidents ?? []).map((i) => (
          <Card key={i.id}>
            <CardContent className="space-y-2 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold">{i.title}</p>
                  <p className="text-xs text-muted-foreground">{[i.unit_number ? `${t("syn.unit")} ${i.unit_number}` : t("syn.commonAreas"), i.reporter_name, date(String(i.created_at).slice(0, 10))].filter(Boolean).join(" · ")}</p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <StatusBadge status={i.status} />
                  {i.priority === "urgent" && <Badge variant="destructive">{t("prio.urgent")}</Badge>}
                </div>
              </div>
              {i.description && <p className="text-sm">{i.description}</p>}
              {i.photo_file_id && <FileLink id={i.photo_file_id} name={i.title} />}
              {i.resolution && <p className="rounded-md bg-muted/50 p-2 text-sm">{i.resolution}</p>}
              {mgr && (
                <div className="space-y-2 border-t pt-2">
                  <select className={inputCls} value={i.status} onChange={(e) => update(i.id, { status: e.target.value })}>{["open", "in_progress", "resolved"].map((s) => <option key={s} value={s}>{t("inc." + s)}</option>)}</select>
                  <div className="flex gap-2">
                    <input className={inputCls} placeholder={t("syn.resolutionNote")} value={note[i.id] ?? ""} onChange={(e) => setNote({ ...note, [i.id]: e.target.value })} />
                    <Button variant="outline" size="sm" disabled={busy || !(note[i.id] ?? "").trim()} onClick={() => update(i.id, { resolution: note[i.id] })}>{t("common.save")}</Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        ))
      )}
    </div>
  )
}

export function NewsTab({ rid, role, title: bt }: TabProps) {
  const { t, date } = useI18n()
  const ask = useConfirm()
  const mgr = perms(role, bt).write
  const news = useLoad(() => api<{ announcements: Row[] }>(`/api/syndic/residences/${rid}/announcements`), [rid])
  const meet = useLoad(() => api<{ meetings: Row[] }>(`/api/syndic/residences/${rid}/meetings`), [rid])
  const a = useBusy()
  const m = useBusy()
  const [an, setAn] = useState({ title: "", body: "" })
  const [mt, setMt] = useState({ title: "", held_at: "", location: "", agenda: "" })
  const post = () => a.run(() => api(`/api/syndic/residences/${rid}/announcements`, { method: "POST", body: an }), () => { setAn({ title: "", body: "" }); news.reload() })
  const schedule = () => m.run(() => api(`/api/syndic/residences/${rid}/meetings`, { method: "POST", body: { ...mt, location: mt.location || undefined, agenda: mt.agenda || undefined } }), () => { setMt({ title: "", held_at: "", location: "", agenda: "" }); meet.reload() })
  const delA = (id: string) => ask({ message: t("common.confirmDelete"), danger: true }).then((ok) => ok && a.run(() => api(`/api/syndic/residences/${rid}/announcements/${id}`, { method: "DELETE" }), news.reload))
  const delM = (id: string) => ask({ message: t("common.confirmDelete"), danger: true }).then((ok) => ok && m.run(() => api(`/api/syndic/residences/${rid}/meetings/${id}`, { method: "DELETE" }), meet.reload))
  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h3 className="font-semibold">{t("syn.meetings")}</h3>
        {mgr && (
          <Card><CardContent className="space-y-3 p-4">
            <Field label={t("syn.meetingTitle")}><input className={inputCls} value={mt.title} onChange={(e) => setMt({ ...mt, title: e.target.value })} placeholder={t("syn.meetingEx")} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("common.date")}><input className={inputCls} type="datetime-local" value={mt.held_at} onChange={(e) => setMt({ ...mt, held_at: e.target.value })} /></Field>
              <Field label={t("syn.location")}><input className={inputCls} value={mt.location} onChange={(e) => setMt({ ...mt, location: e.target.value })} /></Field>
            </div>
            <Field label={t("syn.agenda")}><textarea className={inputCls} rows={2} value={mt.agenda} onChange={(e) => setMt({ ...mt, agenda: e.target.value })} /></Field>
            <ErrorNote message={m.err} />
            <Button className="w-full" disabled={m.busy || !mt.title.trim() || !mt.held_at} onClick={schedule}>{t("syn.schedule")}</Button>
          </CardContent></Card>
        )}
        {meet.loading ? <Loading /> : (meet.data?.meetings ?? []).length === 0 ? <Empty text={t("syn.noMeetings")} /> : (meet.data?.meetings ?? []).map((x) => (
          <Card key={x.id}><CardContent className="flex items-start justify-between gap-2 p-3">
            <div>
              <p className="font-semibold">{x.title}</p>
              <p className="text-xs text-muted-foreground">{[date(x.held_at), x.location].filter(Boolean).join(" · ")}</p>
              {x.agenda && <p className="mt-1 whitespace-pre-line text-sm">{x.agenda}</p>}
            </div>
            {mgr && <Button variant="ghost" size="icon" onClick={() => delM(x.id)} aria-label={t("common.delete")}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
          </CardContent></Card>
        ))}
      </section>
      <section className="space-y-3">
        <h3 className="font-semibold">{t("syn.announcements")}</h3>
        {mgr && (
          <Card><CardContent className="space-y-3 p-4">
            <Field label={t("syn.docTitle")}><input className={inputCls} value={an.title} onChange={(e) => setAn({ ...an, title: e.target.value })} /></Field>
            <Field label={t("syn.message")}><textarea className={inputCls} rows={3} value={an.body} onChange={(e) => setAn({ ...an, body: e.target.value })} /></Field>
            <ErrorNote message={a.err} />
            <Button className="w-full" disabled={a.busy || !an.title.trim() || !an.body.trim()} onClick={post}>{t("syn.publish")}</Button>
          </CardContent></Card>
        )}
        {news.loading ? <Loading /> : (news.data?.announcements ?? []).length === 0 ? <Empty text={t("syn.noAnnouncements")} /> : (news.data?.announcements ?? []).map((x) => (
          <Card key={x.id}><CardContent className="flex items-start justify-between gap-2 p-3">
            <div>
              <p className="font-semibold">{x.title}</p>
              <p className="whitespace-pre-line text-sm">{x.body}</p>
              <p className="mt-1 text-xs text-muted-foreground">{date(String(x.created_at).slice(0, 10))}</p>
            </div>
            {mgr && <Button variant="ghost" size="icon" onClick={() => delA(x.id)} aria-label={t("common.delete")}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
          </CardContent></Card>
        ))}
      </section>
    </div>
  )
}

export function SettingsTab({ rid, role, title, reloadResidence }: TabProps) {
  const pm = perms(role, title)
  const { t } = useI18n()
  const router = useRouter()
  const r = useLoad(() => api<{ residence: Row }>(`/api/syndic/residences/${rid}`), [rid])
  const { busy, err, run } = useBusy()
  const [f, setF] = useState<Row | null>(null)
  const [confirmName, setConfirmName] = useState("")
  const cur = f ?? r.data?.residence
  if (r.loading) return <Loading />
  if (!cur) return <ErrorNote message={r.error} />
  const save = () => run(() => api(`/api/syndic/residences/${rid}`, { method: "PATCH", body: { name: cur.name, address: cur.address ?? "", city: cur.city ?? "", floors: cur.floors, notes: cur.notes ?? "", currency: cur.currency } }), () => { r.reload(); reloadResidence?.() })
  const remove = () => run(() => api(`/api/syndic/residences/${rid}?confirm=${encodeURIComponent(confirmName)}`, { method: "DELETE" }), () => router.push("/services/syndic"))
  return (
    <div className="space-y-6">
      <Card><CardContent className="space-y-3 p-4">
        <Field label={t("syn.name")}><input className={inputCls} value={cur.name} onChange={(e) => setF({ ...cur, name: e.target.value })} /></Field>
        <Field label={t("syn.address")}><input className={inputCls} value={cur.address ?? ""} onChange={(e) => setF({ ...cur, address: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("syn.city")}><input className={inputCls} value={cur.city ?? ""} onChange={(e) => setF({ ...cur, city: e.target.value })} /></Field>
          <Field label={t("syn.floors")}><input className={inputCls} inputMode="numeric" value={cur.floors} onChange={(e) => setF({ ...cur, floors: e.target.value })} /></Field>
        </div>
        <Field label={t("syn.currency")} hint={t("syn.currencyHint")}><select className={inputCls} value={cur.currency} onChange={(e) => setF({ ...cur, currency: e.target.value })}>{["MAD", "EUR", "USD"].map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label={t("syn.notes")}><textarea className={inputCls} rows={3} value={cur.notes ?? ""} onChange={(e) => setF({ ...cur, notes: e.target.value })} /></Field>
        <ErrorNote message={err} />
        {pm.write && <Button className="w-full" disabled={busy} onClick={save}>{t("common.save")}</Button>}
      </CardContent></Card>
      {pm.president ? (<Card className="border-destructive/50"><CardContent className="space-y-3 p-4">
        <h3 className="font-semibold text-destructive">{t("syn.dangerZone")}</h3>
        <p className="text-sm text-muted-foreground">{t("syn.deleteHint", { name: cur.name })}</p>
        <input className={inputCls} value={confirmName} onChange={(e) => setConfirmName(e.target.value)} placeholder={cur.name} />
        <Button variant="destructive" className="w-full" disabled={busy || confirmName !== cur.name} onClick={remove}>{t("syn.deleteResidence")}</Button>
      </CardContent></Card>) : (<p className="rounded-md bg-muted p-3 text-xs">{t("bur.deleteOnlyPresident")}</p>)}
    </div>
  )
}
