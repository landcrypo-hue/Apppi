"use client"

import { useEffect, useRef, useState } from "react"
import { ArrowLeft, Camera, ClipboardCheck, FileText, Loader2, Pencil, Plus, Trash2, X } from "lucide-react"
import { DocViewer } from "@/components/doc-viewer"
import { useConfirm } from "@/components/confirm-dialog"
import { Empty, ErrorNote, Field, Loading, inputCls, useBusy, useLoad, type Row } from "@/components/syndic/common"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { PlanCard } from "@/components/plan-card"
import { useI18n } from "@/contexts/i18n-context"
import { api, fetchStoredFile, uploadFile } from "@/lib/api-client"
import { loadImage } from "@/lib/image-tools"
import { buildInspectionPdf } from "@/lib/report-pdf"

const today = () => new Date().toISOString().slice(0, 10)
const CONDS = ["good", "fair", "poor"] as const
const MAX_PHOTOS = 4

interface Item { room: string; label: string; condition: (typeof CONDS)[number]; comment: string; photos: string[] }

// Standard checklist (rooms and elements). Text is taken from the current language when the model is inserted.
const TEMPLATE: Array<[string, string[]]> = [
  ["insp.room.entrance", ["insp.el.door", "insp.el.walls", "insp.el.floor"]],
  ["insp.room.living", ["insp.el.walls", "insp.el.floor", "insp.el.windows", "insp.el.electric"]],
  ["insp.room.kitchen", ["insp.el.sink", "insp.el.counter", "insp.el.walls"]],
  ["insp.room.bedroom", ["insp.el.walls", "insp.el.floor", "insp.el.windows"]],
  ["insp.room.bath", ["insp.el.sanitary", "insp.el.taps", "insp.el.walls"]],
]

function Photo({ id, onRemove }: { id: string; onRemove: () => void }) {
  const [src, setSrc] = useState("")
  useEffect(() => {
    let url = ""
    let dead = false
    fetchStoredFile(id).then((f) => {
      if (dead) return
      url = URL.createObjectURL(new Blob([f.bytes.slice().buffer as ArrayBuffer], { type: f.mime }))
      setSrc(url)
    }).catch(() => {})
    return () => { dead = true; if (url) URL.revokeObjectURL(url) }
  }, [id])
  return (
    <div className="relative h-16 w-16 overflow-hidden rounded-md border bg-muted">
      {src && /* eslint-disable-next-line @next/next/no-img-element */ <img src={src} alt="" className="h-full w-full object-cover" />}
      <button type="button" onClick={onRemove} className="absolute right-0 top-0 rounded-bl bg-black/60 p-0.5 text-white" aria-label="remove"><X className="h-3 w-3" /></button>
    </div>
  )
}

function ItemEditor({ it, onChange, onRemove, onPhotoGone }: { it: Item; onChange: (n: Item) => void; onRemove: () => void; onPhotoGone: (id: string) => void }) {
  const { t } = useI18n()
  const ref = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const add = async (f?: File) => {
    if (!f) return
    setBusy(true); setErr("")
    try {
      const up = await uploadFile(f)
      onChange({ ...it, photos: [...it.photos, up.id] })
    } catch (e) {
      setErr((e as Error).message === "FILE_TOO_LARGE" ? t("file.tooLarge") : (e as Error).message)
    } finally {
      setBusy(false)
      if (ref.current) ref.current.value = ""
    }
  }
  return (
    <Card>
      <CardContent className="space-y-2 p-3">
        <div className="grid grid-cols-2 gap-2">
          <input className={inputCls} placeholder={t("insp.room")} value={it.room} maxLength={60} onChange={(e) => onChange({ ...it, room: e.target.value })} />
          <input className={inputCls} placeholder={t("insp.element")} value={it.label} maxLength={80} onChange={(e) => onChange({ ...it, label: e.target.value })} />
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {CONDS.map((c) => (
            <button key={c} type="button" onClick={() => onChange({ ...it, condition: c })}
              className={`rounded-md border px-2 py-1.5 text-xs font-semibold ${it.condition === c ? (c === "good" ? "border-green-600 bg-green-600 text-white" : c === "fair" ? "border-amber-500 bg-amber-500 text-white" : "border-red-600 bg-red-600 text-white") : "bg-background"}`}>
              {t("insp.cond." + c)}
            </button>
          ))}
        </div>
        <input className={inputCls} placeholder={t("insp.comment")} value={it.comment} maxLength={300} onChange={(e) => onChange({ ...it, comment: e.target.value })} />
        <div className="flex flex-wrap items-center gap-2">
          {it.photos.map((id) => <Photo key={id} id={id} onRemove={() => { onChange({ ...it, photos: it.photos.filter((x) => x !== id) }); onPhotoGone(id) }} />)}
          {it.photos.length < MAX_PHOTOS && (
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => ref.current?.click()}>
              {busy ? <Loader2 className="me-1 h-4 w-4 animate-spin" /> : <Camera className="me-1 h-4 w-4" />}{t("insp.addPhoto")}
            </Button>
          )}
          <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => add(e.target.files?.[0])} />
          <Button type="button" size="sm" variant="ghost" className="ms-auto text-destructive" onClick={onRemove}><Trash2 className="h-4 w-4" /></Button>
        </div>
        <ErrorNote message={err} />
      </CardContent>
    </Card>
  )
}

function InspectionForm({ leaseId, edit, kind: kind0, onDone, onCancel }: { leaseId: string; edit?: Row; kind?: "entry" | "exit"; onDone: () => void; onCancel: () => void }) {
  const { t } = useI18n()
  const [kind, setKind] = useState<"entry" | "exit">(edit?.inspection.kind ?? kind0 ?? "entry")
  const [date, setDate] = useState<string>(edit?.inspection.inspected_on ?? today())
  const [notes, setNotes] = useState<string>(edit?.inspection.notes ?? "")
  const [items, setItems] = useState<Item[]>(edit ? edit.items.map((x: Row) => ({ room: x.room, label: x.label, condition: x.condition, comment: x.comment ?? "", photos: x.photos })) : [])
  const [fresh, setFresh] = useState<string[]>([]) // photos uploaded in this form (discarded if the form is cancelled)
  const { busy, err, run } = useBusy()
  const set = (i: number, n: Item) => {
    const added = n.photos.filter((p) => !items[i].photos.includes(p))
    if (added.length) setFresh((f) => [...f, ...added])
    setItems(items.map((x, k) => (k === i ? n : x)))
  }
  const template = () => setItems([...items, ...TEMPLATE.flatMap(([room, els]) => els.map((e): Item => ({ room: t(room), label: t(e), condition: "good", comment: "", photos: [] })))].slice(0, 60))
  const discard = (id: string) => { if (fresh.includes(id)) { setFresh((f) => f.filter((x) => x !== id)); api(`/api/rentals/inspection-photo/${id}`, { method: "DELETE" }).catch(() => {}) } }
  const cancel = () => { fresh.forEach((id) => api(`/api/rentals/inspection-photo/${id}`, { method: "DELETE" }).catch(() => {})); onCancel() }
  const valid = items.length > 0 && items.every((x) => x.room.trim() && x.label.trim())
  const save = () => run(
    () => api(edit ? `/api/rentals/inspections/${edit.inspection.id}` : `/api/rentals/leases/${leaseId}/inspections`, {
      method: edit ? "PATCH" : "POST",
      body: { kind, inspected_on: date, notes, items: items.map((x) => ({ ...x, comment: x.comment || undefined })) },
    }),
    onDone,
  )
  return (
    <div className="space-y-3">
      <h2 className="font-semibold">{edit ? t("insp.edit") : t("insp.new")}</h2>
      <Card>
        <CardContent className="space-y-3 p-4">
          {!edit && (
            <div className="grid grid-cols-2 gap-2">
              {(["entry", "exit"] as const).map((k) => <Button key={k} type="button" variant={kind === k ? "default" : "outline"} onClick={() => setKind(k)}>{t("insp.kind." + k)}</Button>)}
            </div>
          )}
          <Field label={t("insp.date")}><input className={inputCls} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label={t("insp.notes")}><textarea className={inputCls} rows={2} maxLength={500} placeholder={t("insp.notesHint")} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        </CardContent>
      </Card>
      {items.map((it, i) => <ItemEditor key={i} it={it} onChange={(n) => set(i, n)} onRemove={() => { it.photos.forEach(discard); setItems(items.filter((_, k) => k !== i)) }} onPhotoGone={discard} />)}
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" onClick={() => setItems([...items, { room: items[items.length - 1]?.room ?? "", label: "", condition: "good", comment: "", photos: [] }])} disabled={items.length >= 60}><Plus className="me-1 h-4 w-4" />{t("insp.addItem")}</Button>
        <Button type="button" variant="outline" onClick={template} disabled={items.length >= 40}><ClipboardCheck className="me-1 h-4 w-4" />{t("insp.template")}</Button>
      </div>
      <ErrorNote message={err} />
      <div className="flex gap-2">
        <Button disabled={busy || !valid} onClick={save}>{busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{t("common.save")}</Button>
        <Button variant="outline" onClick={cancel}>{t("common.cancel")}</Button>
      </div>
    </div>
  )
}

export function InspectionsView({ leaseId, onBack }: { leaseId: string; onBack: () => void }) {
  const { t, dir, date, lang } = useI18n()
  const ask = useConfirm()
  const list = useLoad(() => api(`/api/rentals/leases/${leaseId}/inspections`), [leaseId])
  const [form, setForm] = useState<null | { edit?: Row; kind?: "entry" | "exit" }>(null)
  const [doc, setDoc] = useState<null | { title: string; bytes: Uint8Array }>(null)
  const [working, setWorking] = useState("")
  const { err, run } = useBusy()
  const [err2, setErr2] = useState("")

  const pdf = async (id: string) => {
    setErr2(""); setWorking(id)
    try {
      const d = await api(`/api/rentals/inspections/${id}`)
      const bytes = await buildInspectionPdf({
        kind: d.inspection.kind, date: date(d.inspection.inspected_on), landlord: d.landlord, tenant: d.lease.tenant_name,
        property: d.property.name, address: [d.property.address, d.property.city].filter(Boolean).join(", "), notes: d.inspection.notes ?? "",
        items: d.items.map((x: Row) => ({ room: x.room, label: x.label, condition: x.condition, comment: x.comment ?? "", photos: x.photos })),
      }, {
        entry: t("insp.title.entry"), exit: t("insp.title.exit"), property: t("insp.pdf.property"), landlord: t("rent.r.landlord"), tenant: t("rent.tenant"),
        date: t("insp.date"), notes: t("insp.notes"), good: t("insp.cond.good"), fair: t("insp.cond.fair"), poor: t("insp.cond.poor"),
        signLandlord: t("insp.sign.landlord"), signTenant: t("insp.sign.tenant"), footer: t("insp.pdf.footer"), page: t("insp.pdf.page"), photos: t("insp.photos"),
      }, dir === "rtl", async (fid) => {
        try {
          const f = await fetchStoredFile(fid)
          return await loadImage(new Blob([f.bytes.slice().buffer as ArrayBuffer], { type: f.mime }))
        } catch { return null }
      })
      setDoc({ title: `${t("insp.title." + d.inspection.kind)} · ${d.property.name}`, bytes })
    } catch (e) {
      setErr2((e as Error).message)
    } finally {
      setWorking("")
    }
  }
  const openEdit = async (id: string) => { try { setForm({ edit: await api(`/api/rentals/inspections/${id}`) }) } catch (e) { setErr2((e as Error).message) } }
  void lang

  if (form) return <InspectionForm leaseId={leaseId} edit={form.edit} kind={form.kind} onCancel={() => setForm(null)} onDone={() => { setForm(null); list.reload() }} />
  const rows: Row[] = list.data?.inspections ?? []
  return (
    <>
      <Button variant="ghost" size="sm" onClick={onBack}><ArrowLeft className="me-1 h-4 w-4 rtl:rotate-180" />{t("common.back")}</Button>
      <h1 className="text-xl font-bold">{t("insp.title")}</h1>
      <p className="text-sm text-muted-foreground">{t("insp.subtitle")}</p>
      <ErrorNote message={list.error || err || err2} />
      <div className="grid grid-cols-2 gap-2">
        <Button onClick={() => setForm({ kind: "entry" })}><Plus className="me-1 h-4 w-4" />{t("insp.kind.entry")}</Button>
        <Button variant="outline" onClick={() => setForm({ kind: "exit" })}><Plus className="me-1 h-4 w-4" />{t("insp.kind.exit")}</Button>
      </div>
      <PlanCard plan="rentals" />
      {list.loading && !list.data ? <Loading /> : rows.length === 0 ? <Empty text={t("insp.none")} /> : rows.map((r) => (
        <Card key={r.id}>
          <CardContent className="space-y-2 p-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-medium">{t("insp.title." + r.kind)}</p>
                <p className="text-xs text-muted-foreground">{date(r.inspected_on)} · {t("insp.items", { n: r.item_count })}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={working === r.id} onClick={() => pdf(r.id)}>{working === r.id ? <Loader2 className="me-1 h-4 w-4 animate-spin" /> : <FileText className="me-1 h-4 w-4" />}{t("insp.pdf")}</Button>
              <Button size="sm" variant="outline" onClick={() => openEdit(r.id)}><Pencil className="me-1 h-4 w-4" />{t("rent.edit")}</Button>
              <Button size="sm" variant="outline" className="text-destructive" onClick={async () => {
                if (await ask({ title: t("insp.delete"), message: t("insp.deleteMsg"), danger: true, confirmLabel: t("common.delete") }))
                  run(() => api(`/api/rentals/inspections/${r.id}`, { method: "DELETE" }), list.reload)
              }}><Trash2 className="h-4 w-4" /></Button>
            </div>
          </CardContent>
        </Card>
      ))}
      <p className="text-xs text-muted-foreground">{t("insp.disclaimer")}</p>
      {doc && <DocViewer title={doc.title} mime="application/pdf" bytes={doc.bytes} onClose={() => setDoc(null)} />}
    </>
  )
}
