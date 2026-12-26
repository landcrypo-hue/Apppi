"use client"

import { useState } from "react"
import { Loader2, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useI18n } from "@/contexts/i18n-context"
import { api } from "@/lib/api-client"
import { ErrorNote, Field, UNIT_KINDS, inputCls, useBusy } from "./common"

interface RowF { from: string; to: string; per: string; kind: string; surface: string; common: boolean; template: string }
const newRow = (o: Partial<RowF> = {}): RowF => ({ from: "1", to: "4", per: "2", kind: "apartment", surface: "70", common: false, template: "", ...o })

const PRESETS = [
  { id: "bfn", tpl: "{b}-{f}{n2}", ex: "A-101, A-102, A-201…" },
  { id: "fn", tpl: "{f}{n2}", ex: "101, 102, 201…" },
  { id: "bs", tpl: "{b}{s}", ex: "A1, A2, A3…" },
  { id: "S", tpl: "{S}", ex: "1, 2, 3…" },
  { id: "bfL", tpl: "{b}{f}{L}", ex: "A1A, A1B, A2A…" },
]
const letters = (n: number) => { let s = ""; for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s; return s }

export function LotsGenerator({ rid, onDone, onCancel }: { rid: string; onDone: () => void; onCancel: () => void }) {
  const { t } = useI18n()
  const [mode, setMode] = useState<"many" | "none">("many")
  const [count, setCount] = useState("1")
  const [naming, setNaming] = useState<"letters" | "numbers" | "list">("letters")
  const [prefix, setPrefix] = useState("")
  const [list, setList] = useState("")
  const [target, setTarget] = useState("")
  const [preset, setPreset] = useState("bfn")
  const [custom, setCustom] = useState("{b}-{f}{n2}")
  const [rows, setRows] = useState<RowF[]>([newRow()])
  const [preview, setPreview] = useState<{ count: number; apartments: number; by_building: Array<{ name: string; count: number }>; sample: string[]; last: string } | null>(null)
  const { busy, err, run } = useBusy()

  const template = preset === "custom" ? custom : PRESETS.find((p) => p.id === preset)!.tpl
  const names = (): string[] => {
    if (mode === "none") return [""]
    if (naming === "list") return list.split(/[,\n;]+/).map((x) => x.trim()).filter(Boolean)
    const n = Math.max(1, Math.min(100, Number(count) || 1))
    return Array.from({ length: n }, (_, i) => prefix + (naming === "letters" ? letters(i + 1) : String(i + 1)))
  }
  const payload = (dry: boolean) => {
    const rws = rows.map((r) => ({ floor_from: Number(r.from), floor_to: Number(r.to), per_floor: Number(r.per), kind: r.kind, surface_m2: Number(String(r.surface).replace(",", ".")) || 0, common: r.common, template: r.template.trim() || undefined }))
    return { template, dry_run: dry, target_apartments: target ? Number(target) : undefined, buildings: names().map((name) => ({ name, rows: rws })) }
  }
  const [applied, setApplied] = useState("")
  const resetBuildings = () => {
    setMode("many"); setNaming("letters"); setCount("3"); setPrefix(""); setList(""); setTarget(""); setPreset("bfn"); setCustom("{b}-{f}{n2}")
    setRows([newRow()]); setPreview(null); setApplied("lot.applied.blocks")
  }
  const applyMall = (owned: boolean) => {
    setMode("many"); setNaming("list"); setList("Centre commercial"); setTarget(""); setPreset("custom"); setCustom("{f}{n2}"); setPreview(null)
    setRows([
      newRow({ from: "-1", to: "-1", per: "100", kind: "parking", surface: "12", common: true, template: "P{s3}" }),
      newRow({ from: "0", to: "3", per: "12", kind: "shop", surface: "45", common: owned, template: "L{f}{n2}" }),
    ])
    setApplied(owned ? "lot.applied.mallOwned" : "lot.applied.mallSold")
  }
  const setRow = (i: number, p: Partial<RowF>) => { setPreview(null); setRows(rows.map((r, k) => (k === i ? { ...r, ...p } : r))) }
  const check = () =>
    run(async () => {
      const r = await api<NonNullable<typeof preview>>(`/api/syndic/residences/${rid}/units/generate`, { method: "POST", body: payload(true) })
      setPreview(r)
    })
  const create = () => run(() => api(`/api/syndic/residences/${rid}/units/generate`, { method: "POST", body: payload(false) }), onDone)

  return (
    <Card>
      <CardContent className="space-y-4 p-4">
        <div>
          <h3 className="font-semibold">{t("lot.genTitle")}</h3>
          <p className="text-xs text-muted-foreground">{t("lot.genHint")}</p>
        </div>

        <div className="rounded-md bg-muted/50 p-3 text-xs leading-relaxed text-muted-foreground">
          <p className="mb-1 font-semibold text-foreground">{t("lot.guideTitle")}</p>
          <ol className="list-decimal space-y-0.5 ps-4">
            <li>{t("lot.guide1")}</li>
            <li>{t("lot.guide2")}</li>
            <li>{t("lot.guide3")}</li>
            <li>{t("lot.guide4")}</li>
          </ol>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">{t("lot.modelsTitle")}</p>
          <div className="grid grid-cols-1 gap-2">
            {[
              { k: "blocks", icon: "🏢", on: resetBuildings },
              { k: "mallOwned", icon: "🏬", on: () => applyMall(true) },
              { k: "mallSold", icon: "🛍️", on: () => applyMall(false) },
            ].map((m) => (
              <button key={m.k} type="button" onClick={m.on} className={`w-full rounded-md border p-3 text-start text-sm transition active:scale-[0.98] ${applied === "lot.applied." + m.k ? "border-green-600 bg-green-600/10" : "border-dashed border-[#c8962c] bg-[#c8962c]/10"}`}>
                <span className="font-semibold">{m.icon} {t("lot.model." + m.k)}</span>
                <span className="block text-xs text-muted-foreground">{t("lot.model." + m.k + ".hint")}</span>
              </button>
            ))}
          </div>
          {applied && <p className="rounded-md bg-green-600/10 p-2 text-xs text-green-800 dark:text-green-300">✓ {t(applied)}</p>}
        </div>
        <div className="space-y-2 rounded-md border p-3">
          <p className="text-sm font-medium">1. {t("lot.step1")}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" size="sm" className="h-auto min-w-0 whitespace-normal py-2 text-center leading-tight" variant={mode === "many" ? "default" : "outline"} onClick={() => { setMode("many"); setPreview(null) }}>{t("lot.withBuildings")}</Button>
            <Button type="button" size="sm" className="h-auto min-w-0 whitespace-normal py-2 text-center leading-tight" variant={mode === "none" ? "default" : "outline"} onClick={() => { setMode("none"); setPreview(null) }}>{t("lot.noBuilding")}</Button>
          </div>
          {mode === "many" && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Field label={t("lot.naming")}>
                  <select className={inputCls} value={naming} onChange={(e) => { setNaming(e.target.value as typeof naming); setPreview(null) }}>
                    <option value="letters">{t("lot.nameLetters")}</option>
                    <option value="numbers">{t("lot.nameNumbers")}</option>
                    <option value="list">{t("lot.nameList")}</option>
                  </select>
                </Field>
                {naming !== "list" ? (
                  <Field label={t("lot.buildingCount")}><input className={inputCls} inputMode="numeric" value={count} onChange={(e) => { setCount(e.target.value); setPreview(null) }} /></Field>
                ) : <span />}
              </div>
              {naming !== "list" ? (
                <Field label={t("lot.prefix")} hint={t("lot.prefixHint")}><input className={inputCls} maxLength={10} value={prefix} onChange={(e) => { setPrefix(e.target.value); setPreview(null) }} /></Field>
              ) : (
                <Field label={t("lot.listLabel")} hint={t("lot.listHint")}><textarea className={inputCls + " min-h-16"} value={list} onChange={(e) => { setList(e.target.value); setPreview(null) }} placeholder="Atlas, Jasmin, Olivier" /></Field>
              )}
              <Field label={t("lot.target")} hint={t("lot.targetHint")}><input className={inputCls} inputMode="numeric" value={target} onChange={(e) => { setTarget(e.target.value); setPreview(null) }} placeholder="412" /></Field>
            </>
          )}
        </div>

        <div className="space-y-2 rounded-md border p-3">
          <p className="text-sm font-medium">2. {t("lot.step2")}</p>
          <p className="text-xs text-muted-foreground">{t("lot.rowsHint")}</p>
          {rows.map((r, i) => (
            <div key={i} className="space-y-2 rounded-md bg-muted/40 p-2">
              <div className="grid grid-cols-3 gap-2">
                <Field label={t("lot.floorFrom")}><input className={inputCls} inputMode="numeric" value={r.from} onChange={(e) => setRow(i, { from: e.target.value })} /></Field>
                <Field label={t("lot.floorTo")}><input className={inputCls} inputMode="numeric" value={r.to} onChange={(e) => setRow(i, { to: e.target.value })} /></Field>
                <Field label={t("lot.perFloor")}><input className={inputCls} inputMode="numeric" value={r.per} onChange={(e) => setRow(i, { per: e.target.value })} /></Field>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label={t("syn.kind")}><select className={inputCls} value={r.kind} onChange={(e) => setRow(i, { kind: e.target.value })}>{UNIT_KINDS.map((k) => <option key={k} value={k}>{t("kind." + k)}</option>)}</select></Field>
                <Field label={t("lot.surfaceEach")}><input className={inputCls} inputMode="decimal" value={r.surface} onChange={(e) => setRow(i, { surface: e.target.value })} /></Field>
              </div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={r.common} onChange={(e) => setRow(i, { common: e.target.checked })} />{t("lot.common")}</label>
              <p className="text-[11px] leading-snug text-muted-foreground">{r.common ? t("lot.commonOnHint") : t("lot.commonOffHint")}</p>
              <Field label={t("lot.rowTemplate")} hint={t("lot.rowTemplateHint")}><input className={inputCls} maxLength={40} value={r.template} onChange={(e) => setRow(i, { template: e.target.value })} placeholder="P{s2}" /></Field>
              {rows.length > 1 && <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => { setPreview(null); setRows(rows.filter((_, k) => k !== i)) }}><Trash2 className="me-1 h-4 w-4" />{t("common.delete")}</Button>}
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" onClick={() => { setPreview(null); setRows([...rows, newRow({ from: "0", to: "0", per: "2", kind: "shop", surface: "40" })]) }}><Plus className="me-1 h-4 w-4" />{t("lot.addRow")}</Button>
        </div>

        <div className="space-y-2 rounded-md border p-3">
          <p className="text-sm font-medium">3. {t("lot.step3")}</p>
          <select className={inputCls} value={preset} onChange={(e) => { setPreset(e.target.value); setPreview(null) }}>
            {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.ex}</option>)}
            <option value="custom">{t("lot.customTemplate")}</option>
          </select>
          {preset === "custom" && (
            <Field label={t("lot.template")} hint={t("lot.templateHint")}><input className={inputCls} dir="ltr" maxLength={40} value={custom} onChange={(e) => { setCustom(e.target.value); setPreview(null) }} /></Field>
          )}
        </div>

        <ErrorNote message={err} />
        {preview && (
          <div className="space-y-1 rounded-md border border-green-600/40 bg-green-600/10 p-3 text-sm">
            <p className="font-semibold">{t("lot.previewCount", { n: preview.count, b: preview.by_building.length })}</p>
            <p className="text-xs text-muted-foreground" dir="ltr">{preview.sample.join(", ")}{preview.count > preview.sample.length ? " … " + preview.last : ""}</p>
            {preview.by_building.length > 0 && preview.by_building[0].name && (
              <p className="text-xs text-muted-foreground">{t("lot.previewLast", { name: preview.by_building[preview.by_building.length - 1].name, n: preview.by_building[preview.by_building.length - 1].count })}</p>
            )}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy} onClick={check}>{busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{t("lot.preview")}</Button>
          <Button disabled={busy || !preview} onClick={create}>{t("lot.create", { n: preview?.count ?? 0 })}</Button>
          <Button variant="ghost" onClick={onCancel}>{t("common.cancel")}</Button>
        </div>
      </CardContent>
    </Card>
  )
}
