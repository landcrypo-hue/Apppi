"use client"

import { useState } from "react"
import { MessageCircle, Pencil, Phone, Trash2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useConfirm } from "@/components/confirm-dialog"
import { useI18n } from "@/contexts/i18n-context"
import { api } from "@/lib/api-client"
import { openExternal } from "@/lib/open-external"
import { whatsappUrl } from "@/lib/reminder-message"
import { Empty, ErrorNote, Field, Loading, inputCls, perms, useBusy, useLoad, type Row, type TabProps } from "./common"

export const TRADES = ["plumber", "electrician", "elevator", "cleaning", "gardening", "security", "locksmith", "painter", "lawyer", "insurance", "other"]
const blank = { name: "", trade: "plumber", phone: "", whatsapp: "", email: "", notes: "" }

// The residence's own address book of service providers (private to the bureau).
export function SuppliersTab({ rid, role, title, currency }: TabProps) {
  const { t } = useI18n()
  const ask = useConfirm()
  const edit = perms(role, title).write
  const list = useLoad(() => api<{ suppliers: Row[] }>(`/api/syndic/residences/${rid}/suppliers`), [rid])
  const { busy, err, run } = useBusy()
  const [f, setF] = useState(blank)
  const [editing, setEditing] = useState<string | null>(null)
  const [open, setOpen] = useState(false)

  const reset = () => { setF(blank); setEditing(null); setOpen(false); list.reload() }
  const save = () =>
    run(
      () => api(`/api/syndic/residences/${rid}/suppliers${editing ? "/" + editing : ""}`, { method: editing ? "PATCH" : "POST", body: { name: f.name, trade: f.trade, phone: f.phone, whatsapp: f.whatsapp, email: f.email, notes: f.notes } }),
      reset,
    )
  const del = (id: string) => ask({ message: t("common.confirmDelete"), danger: true }).then((ok) => ok && run(() => api(`/api/syndic/residences/${rid}/suppliers/${id}`, { method: "DELETE" }), list.reload))
  const start = (s: Row) => { setF({ name: s.name, trade: s.trade, phone: s.phone ?? "", whatsapp: s.whatsapp ?? "", email: s.email ?? "", notes: s.notes ?? "" }); setEditing(s.id); setOpen(true) }

  if (list.loading) return <Loading />
  const items = list.data?.suppliers ?? []
  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">{t("prov.hint")}</p>
      {edit && !open && <Button className="w-full" onClick={() => setOpen(true)}>{t("prov.add")}</Button>}
      {edit && open && (
        <Card>
          <CardContent className="space-y-3 p-4">
            <h3 className="font-semibold">{editing ? t("prov.edit") : t("prov.add")}</h3>
            <Field label={t("prov.name")}><input className={inputCls} value={f.name} maxLength={120} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label={t("prov.trade")}>
              <select className={inputCls} value={f.trade} onChange={(e) => setF({ ...f, trade: e.target.value })}>{TRADES.map((x) => <option key={x} value={x}>{t("trade." + x)}</option>)}</select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("syn.phone")}><input className={inputCls} inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
              <Field label="WhatsApp"><input className={inputCls} inputMode="tel" value={f.whatsapp} onChange={(e) => setF({ ...f, whatsapp: e.target.value })} /></Field>
            </div>
            <Field label={t("syn.email")}><input className={inputCls} type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
            <Field label={t("syn.notes")}><textarea className={inputCls} rows={2} maxLength={500} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
            <ErrorNote message={err} />
            <div className="space-y-2">
              <Button className="h-auto w-full whitespace-normal" disabled={busy || !f.name.trim()} onClick={save}>{t("common.save")}</Button>
              <Button variant="outline" className="w-full" onClick={() => { setF(blank); setEditing(null); setOpen(false) }}>{t("common.cancel")}</Button>
            </div>
          </CardContent>
        </Card>
      )}
      {items.length === 0 ? <Empty text={t("prov.empty")} /> : items.map((s) => (
        <Card key={s.id}>
          <CardContent className="space-y-2 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold">{s.name} <Badge variant="secondary" className="ms-1">{t("trade." + s.trade)}</Badge></p>
                {s.phone && <p className="text-xs text-muted-foreground" dir="ltr">{s.phone}</p>}
                {s.email && <p className="truncate text-xs text-muted-foreground">{s.email}</p>}
                {s.notes && <p className="text-xs">{s.notes}</p>}
              </div>
              {edit && (
                <div className="flex shrink-0">
                  <Button variant="ghost" size="icon" onClick={() => start(s)} aria-label={t("common.edit")}><Pencil className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" onClick={() => del(s.id)} aria-label={t("common.delete")}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                </div>
              )}
            </div>
            {(s.phone || s.whatsapp) && (
              <div className="flex gap-2">
                {s.phone && <Button asChild size="sm" variant="outline" className="gap-1"><a href={`tel:${String(s.phone).replace(/[^0-9+]/g, "")}`}><Phone className="h-4 w-4" />{t("prov.call")}</a></Button>}
                {(s.whatsapp || s.phone) && <Button size="sm" variant="outline" className="gap-1" onClick={() => openExternal(whatsappUrl(s.whatsapp || s.phone, "", currency))}><MessageCircle className="h-4 w-4 text-green-600" />WhatsApp</Button>}
              </div>
            )}
          </CardContent>
        </Card>
      ))}
      {!edit && <ErrorNote message={err} />}
    </div>
  )
}
