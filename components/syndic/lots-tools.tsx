"use client"

import { useMemo, useState } from "react"
import { Loader2, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useI18n } from "@/contexts/i18n-context"
import { useConfirm } from "@/components/confirm-dialog"
import { api } from "@/lib/api-client"
import { ErrorNote, Field, inputCls, useBusy, type Row } from "./common"

const CHUNK = 200

// Quick entry: edit surface, tantiemes and "owned by the residence" of many lots, then save everything at once.
export function QuickEntry({ rid, units, buildings, onDone, onClose }: { rid: string; units: Row[]; buildings: Row[]; onDone: () => void; onClose: () => void }) {
  const { t } = useI18n()
  const [bid, setBid] = useState("")
  const [q, setQ] = useState("")
  const [edits, setEdits] = useState<Record<string, { surface?: string; tant?: string; common?: boolean }>>({})
  const { busy, err, run } = useBusy()
  const shown = useMemo(() => units.filter((u) => (!bid || (bid === "none" ? !u.building_id : u.building_id === bid)) && (!q || String(u.number).toLowerCase().includes(q.toLowerCase()))).slice(0, 120), [units, bid, q])
  const dirty = Object.keys(edits).length
  const set = (id: string, p: Partial<(typeof edits)[string]>) => setEdits({ ...edits, [id]: { ...edits[id], ...p } })
  const save = () =>
    run(async () => {
      const updates = Object.entries(edits).map(([id, e]) => ({
        id,
        ...(e.surface !== undefined ? { surface_m2: Number(String(e.surface).replace(",", ".")) || 0 } : {}),
        ...(e.tant !== undefined ? { tantiemes: Math.max(0, Math.round(Number(e.tant) || 0)) } : {}),
        ...(e.common !== undefined ? { common: e.common } : {}),
      }))
      for (let i = 0; i < updates.length; i += CHUNK) await api(`/api/syndic/residences/${rid}/units/bulk`, { method: "POST", body: { updates: updates.slice(i, i + CHUNK) } })
    }, () => { setEdits({}); onDone() })
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <h3 className="font-semibold">{t("lot.quickTitle")}</h3>
        <p className="text-xs text-muted-foreground">{t("lot.quickHint")}</p>
        <div className="grid grid-cols-2 gap-2">
          <select className={inputCls} value={bid} onChange={(e) => setBid(e.target.value)}>
            <option value="">{t("lot.allBuildings")}</option>
            <option value="none">{t("lot.noBuildingFilter")}</option>
            {buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <input className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("lot.search")} />
        </div>
        <div className="max-h-96 space-y-1 overflow-y-auto pe-1">
          <div className="grid grid-cols-[3.5rem_1fr_1fr_2rem] gap-1 text-[11px] font-medium text-muted-foreground"><span>{t("syn.unitNumber")}</span><span>{t("syn.surface")}</span><span>{t("syn.tantiemesShort")}</span><span title={t("lot.common")}>🏢</span></div>
          {shown.map((u) => {
            const e = edits[u.id] ?? {}
            return (
              <div key={u.id} className="grid grid-cols-[3.5rem_1fr_1fr_2rem] items-center gap-1">
                <span className="truncate text-sm font-medium" dir="ltr">{u.number}</span>
                <input className={inputCls + " h-9 px-2"} inputMode="decimal" value={e.surface ?? (u.surface_m2 || "")} onChange={(ev) => set(u.id, { surface: ev.target.value })} />
                <input className={inputCls + " h-9 px-2"} inputMode="numeric" value={e.tant ?? (u.tantiemes || "")} onChange={(ev) => set(u.id, { tant: ev.target.value })} />
                <input type="checkbox" aria-label={t("lot.common")} checked={e.common ?? !!u.common} onChange={(ev) => set(u.id, { common: ev.target.checked })} />
              </div>
            )
          })}
          {shown.length === 0 && <p className="p-3 text-center text-sm text-muted-foreground">{t("syn.noUnits")}</p>}
          {units.length > 120 && shown.length === 120 && <p className="p-2 text-center text-xs text-muted-foreground">{t("lot.refine")}</p>}
        </div>
        <ErrorNote message={err} />
        <div className="flex gap-2">
          <Button disabled={busy || !dirty} onClick={save}>{busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{t("lot.saveN", { n: dirty })}</Button>
          <Button variant="ghost" onClick={onClose}>{t("common.close")}</Button>
        </div>
      </CardContent>
    </Card>
  )
}

export function AutoTantiemes({ rid, onDone, onClose }: { rid: string; onDone: () => void; onClose: () => void }) {
  const { t } = useI18n()
  const ask = useConfirm()
  const [total, setTotal] = useState("10000")
  const { busy, err, run } = useBusy()
  const go = async () => {
    if (!(await ask({ title: t("lot.autoTitle"), message: t("lot.autoMsg", { n: total }), confirmLabel: t("lot.autoConfirm") }))) return
    run(() => api(`/api/syndic/residences/${rid}/units/auto-tantiemes`, { method: "POST", body: { total: Number(total) } }), onDone)
  }
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <h3 className="font-semibold">{t("lot.autoTitle")}</h3>
        <p className="text-xs text-muted-foreground">{t("lot.autoHint")}</p>
        <Field label={t("lot.autoTotal")}><input className={inputCls} inputMode="numeric" value={total} onChange={(e) => setTotal(e.target.value)} /></Field>
        <ErrorNote message={err} />
        <div className="flex gap-2">
          <Button disabled={busy || !Number(total)} onClick={go}>{busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{t("lot.autoRun")}</Button>
          <Button variant="ghost" onClick={onClose}>{t("common.close")}</Button>
        </div>
      </CardContent>
    </Card>
  )
}

export function BuildingsManager({ rid, buildings, onChanged, onClose }: { rid: string; buildings: Row[]; onChanged: () => void; onClose: () => void }) {
  const { t } = useI18n()
  const ask = useConfirm()
  const [name, setName] = useState("")
  const [rename, setRename] = useState<Record<string, string>>({})
  const { busy, err, run } = useBusy()
  const add = () => run(() => api(`/api/syndic/residences/${rid}/buildings`, { method: "POST", body: { name } }), () => { setName(""); onChanged() })
  const save = (id: string) => run(() => api(`/api/syndic/residences/${rid}/buildings/${id}`, { method: "PATCH", body: { name: rename[id] } }), () => { setRename({ ...rename, [id]: undefined as unknown as string }); onChanged() })
  const del = async (b: Row) => {
    const withUnits = Number(b.units) > 0
    if (!(await ask({ title: t("lot.delBuilding"), message: withUnits ? t("lot.delBuildingMsg", { n: b.units }) : t("common.confirmDelete"), danger: true, confirmLabel: t("common.delete") }))) return
    run(() => api(`/api/syndic/residences/${rid}/buildings/${b.id}${withUnits ? "?with_units=1" : ""}`, { method: "DELETE" }), onChanged)
  }
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <h3 className="font-semibold">{t("lot.buildings")}</h3>
        <div className="flex gap-2">
          <input className={inputCls} maxLength={30} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("lot.newBuilding")} />
          <Button disabled={busy || !name.trim()} onClick={add}>{t("common.add")}</Button>
        </div>
        <div className="max-h-72 space-y-1 overflow-y-auto">
          {buildings.map((b) => (
            <div key={b.id} className="flex items-center gap-2">
              <input className={inputCls + " h-9"} maxLength={30} value={rename[b.id] ?? b.name} onChange={(e) => setRename({ ...rename, [b.id]: e.target.value })} />
              <span className="w-10 shrink-0 text-center text-xs text-muted-foreground">{b.units}</span>
              {rename[b.id] !== undefined && rename[b.id] !== b.name && <Button size="sm" disabled={busy} onClick={() => save(b.id)}>{t("common.save")}</Button>}
              <Button size="icon" variant="ghost" aria-label={t("common.delete")} onClick={() => del(b)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
            </div>
          ))}
        </div>
        <ErrorNote message={err} />
        <Button variant="ghost" onClick={onClose}>{t("common.close")}</Button>
      </CardContent>
    </Card>
  )
}
