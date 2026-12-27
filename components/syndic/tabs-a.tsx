"use client"

import { useState } from "react"
import { Link2, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { useI18n } from "@/contexts/i18n-context"
import { useConfirm } from "@/components/confirm-dialog"
import { PortalCard } from "@/components/portal/portal-card"
import { api } from "@/lib/api-client"
import { AutoTantiemes, BuildingsManager, QuickEntry } from "./lots-tools"
import { LotsGenerator } from "./lots-generator"
import { RentEditor } from "./rents"
import { Empty, ErrorNote, Field, Loading, UNIT_KINDS, inputCls, perms, num, useBusy, useLoad, type Row, type TabProps } from "./common"

export function OverviewTab({ rid, role, currency }: TabProps) {
  const { t, money } = useI18n()
  const { data, error, loading } = useLoad(() => api<Row>(`/api/syndic/residences/${rid}/summary`), [rid])
  if (loading) return <Loading />
  if (error || !data) return <ErrorNote message={error} />
  const cards = [
    { k: "syn.invoiced", v: data.invoiced },
    { k: "syn.collected", v: data.collected },
    { k: "syn.outstanding", v: data.outstanding, warn: data.outstanding > 0 },
    { k: "syn.overdue", v: data.overdue, warn: data.overdue > 0 },
    ...(data.other_income_total > 0 ? [{ k: "lot.otherIncome", v: data.other_income_total, warn: false }] : []),
    { k: "syn.expenses", v: data.expenses_total },
    { k: "syn.balance", v: data.balance, warn: data.balance < 0 },
  ]
  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">{role === "manager" ? t("syn.overviewManager") : t("syn.overviewMember")}</p>
      <div className="grid grid-cols-2 gap-3">
        {cards.map((c) => (
          <Card key={c.k}>
            <CardContent className="p-3">
              <p className="text-xs text-muted-foreground">{t(c.k)}</p>
              <p className={`text-lg font-bold ${c.warn ? "text-destructive" : ""}`}>{money(c.v, currency)}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <p className="text-sm">{t("syn.openInvoices", { n: data.open_count })} · {t("syn.tantiemesTotal", { n: data.tantiemes_total })}</p>
      {role === "manager" && (
        <section className="space-y-2">
          <h3 className="font-semibold">{t("syn.topArrears")}</h3>
          {data.arrears.length === 0 ? (
            <Empty text={t("syn.noArrears")} />
          ) : (
            data.arrears.map((a: Row, i: number) => (
              <Card key={i}>
                <CardContent className="flex items-center justify-between p-3 text-sm">
                  <span>{t("syn.unit")} {a.number}{a.owner_name ? ` · ${a.owner_name}` : ""}</span>
                  <span className="font-semibold text-destructive">{money(a.due, currency)}</span>
                </CardContent>
              </Card>
            ))
          )}
        </section>
      )}
    </div>
  )
}

function NextSteps({ steps, title, doneText, go }: { steps: Array<{ ok: boolean; label: string; act?: () => void }>; title: string; doneText: string; go: string }) {
  const left = steps.filter((x) => !x.ok).length
  return (
    <Card className="border-[#c8962c]/50 bg-[#c8962c]/5">
      <CardContent className="space-y-2 p-4">
        <p className="font-semibold">{title}</p>
        {steps.map((x, i) => (
          <div key={i} className="flex items-center justify-between gap-2 text-sm">
            <span className={x.ok ? "text-muted-foreground" : "font-medium"}>{x.ok ? "✅" : "⬜"} {x.label}</span>
            {!x.ok && x.act && <Button size="sm" variant="outline" onClick={x.act}>{go}</Button>}
          </div>
        ))}
        {left === 0 && <p className="text-xs text-green-700 dark:text-green-400">{doneText}</p>}
      </CardContent>
    </Card>
  )
}

export function UnitsTab({ rid, role, title }: TabProps) {
  const { t } = useI18n()
  const ask = useConfirm()
  const mgr = role === "manager"
  const edit = perms(role, title).write
  const units = useLoad(() => api<{ units: Row[] }>(`/api/syndic/residences/${rid}/units`), [rid])
  const blds = useLoad(() => api<{ buildings: Row[] }>(`/api/syndic/residences/${rid}/buildings`), [rid])
  const members = useLoad(() => (mgr ? api<{ members: Row[] }>(`/api/syndic/residences/${rid}/members`) : Promise.resolve({ members: [] as Row[] })), [rid, mgr])
  const { busy, err, run } = useBusy()
  const [f, setF] = useState({ number: "", floor: "0", kind: "apartment", surface: "", tant: "", owner: "", building: "", common: false, tenant: "", rent: "" })
  const [panel, setPanel] = useState<"" | "add" | "gen" | "quick" | "auto" | "blds">("")
  const [q, setQ] = useState("")
  const [fb, setFb] = useState("")
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const owners = (members.data?.members ?? []).filter((m) => m.role !== "tenant")
  const buildings = blds.data?.buildings ?? []
  const reloadAll = () => { units.reload(); blds.reload() }

  const add = () =>
    run(
      () => api(`/api/syndic/residences/${rid}/units`, { method: "POST", body: { number: f.number, floor: f.floor, kind: f.kind, surface_m2: num(f.surface), tantiemes: f.tant || 0, owner_member_id: f.owner || undefined, building_id: f.building || undefined, common: f.common, occupant_name: f.common && f.tenant ? f.tenant : undefined, rent: f.common ? f.rent : undefined } }),
      () => { setF({ ...f, number: "", surface: "", tant: "" }); reloadAll() },
    )
  const setOwner = (uid: string, owner: string) =>
    run(() => api(`/api/syndic/residences/${rid}/units/${uid}`, { method: "PATCH", body: { owner_member_id: owner || null } }), units.reload)
  const del = (uid: string) => ask({ message: t("common.confirmDelete"), danger: true }).then((ok) => ok && run(() => api(`/api/syndic/residences/${rid}/units/${uid}`, { method: "DELETE" }), reloadAll))

  const all = units.data?.units ?? []
  const billed = all.filter((u) => !u.common)
  const total = billed.reduce((a, u) => a + Number(u.tantiemes), 0)
  const needle = q.trim().toLowerCase()
  const list = all.filter((u) => (!fb || (fb === "none" ? !u.building_id : u.building_id === fb)) && (!needle || String(u.number).toLowerCase().includes(needle) || String(u.owner_name ?? "").toLowerCase().includes(needle)))
  const groups = new Map<string, { name: string; items: Row[] }>()
  for (const u of list) {
    const key = u.building_id ?? "none"
    if (!groups.has(key)) groups.set(key, { name: u.building_name ?? t("lot.noBuildingGroup"), items: [] })
    groups.get(key)!.items.push(u)
  }
  const many = all.length > 40
  const tools: Array<[typeof panel, string]> = [["gen", "lot.tGen"], ["quick", "lot.tQuick"], ["auto", "lot.tAuto"], ["blds", "lot.tBuildings"], ["add", "syn.addUnit"]]
  return (
    <div className="space-y-4">
      {edit && (
        <div className="grid grid-cols-2 gap-2">
          {tools.map(([k, label]) => (
            <Button key={k} variant={panel === k ? "default" : "outline"} size="sm" className="h-auto whitespace-normal py-2" onClick={() => setPanel(panel === k ? "" : k)}>{t(label)}</Button>
          ))}
        </div>
      )}
      {edit && panel === "" && all.length > 0 && (
        <NextSteps
          steps={[
            { ok: true, label: t("lot.step.created", { n: all.length }) },
            { ok: billed.length > 0 && billed.every((u) => Number(u.surface_m2) > 0), label: t("lot.step.surfaces"), act: () => setPanel("quick") },
            { ok: total > 0, label: t("lot.step.tantiemes"), act: () => setPanel("auto") },
            { ok: billed.length > 0 && billed.every((u) => u.owner_member_id), label: t("lot.step.owners", { n: billed.filter((u) => u.owner_member_id).length, t: billed.length }) },
            ...(all.some((u) => u.common) ? [{ ok: all.filter((u) => u.common && u.kind !== "parking").every((u) => Number(u.rent) > 0), label: t("lot.step.rents") }] : []),
          ]}
          doneText={t("lot.step.done")}
          title={t("lot.step.title")}
          go={t("lot.step.go")}
        />
      )}
      {edit && panel === "gen" && <LotsGenerator rid={rid} onCancel={() => setPanel("")} onDone={() => { setPanel(""); reloadAll() }} />}
      {edit && panel === "quick" && <QuickEntry rid={rid} units={all} buildings={buildings} onDone={reloadAll} onClose={() => setPanel("")} />}
      {edit && panel === "auto" && <AutoTantiemes rid={rid} onDone={() => { setPanel(""); reloadAll() }} onClose={() => setPanel("")} />}
      {edit && panel === "blds" && <BuildingsManager rid={rid} buildings={buildings} onChanged={reloadAll} onClose={() => setPanel("")} />}
      {edit && panel === "add" && (
        <Card>
          <CardContent className="space-y-3 p-4">
            <h3 className="font-semibold">{t("syn.addUnit")}</h3>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("syn.unitNumber")}><input className={inputCls} value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} placeholder="A12" /></Field>
              <Field label={t("syn.floor")}><input className={inputCls} inputMode="numeric" value={f.floor} onChange={(e) => setF({ ...f, floor: e.target.value })} /></Field>
              <Field label={t("syn.kind")}>
                <select className={inputCls} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{UNIT_KINDS.map((k) => <option key={k} value={k}>{t("kind." + k)}</option>)}</select>
              </Field>
              <Field label={t("lot.building")}>
                <select className={inputCls} value={f.building} onChange={(e) => setF({ ...f, building: e.target.value })}>
                  <option value="">—</option>
                  {buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </Field>
              <Field label={t("syn.surface")}><input className={inputCls} inputMode="decimal" value={f.surface} onChange={(e) => setF({ ...f, surface: e.target.value })} /></Field>
              <Field label={t("syn.tantiemes")} hint={t("syn.tantiemesHint")}><input className={inputCls} inputMode="numeric" value={f.tant} onChange={(e) => setF({ ...f, tant: e.target.value })} /></Field>
            </div>
            <Field label={t("syn.owner")}>
              <select className={inputCls} value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })}>
                <option value="">—</option>
                {owners.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
              </select>
            </Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.common} onChange={(e) => setF({ ...f, common: e.target.checked })} />{t("lot.common")}</label>
            {f.common && (
              <div className="grid grid-cols-2 gap-3">
                <Field label={t("lot.tenant")}><input className={inputCls} value={f.tenant} onChange={(e) => setF({ ...f, tenant: e.target.value })} /></Field>
                <Field label={t("lot.rent")}><input className={inputCls} inputMode="decimal" value={f.rent} onChange={(e) => setF({ ...f, rent: e.target.value })} /></Field>
              </div>
            )}
            <ErrorNote message={err} />
            <Button className="w-full" disabled={busy || !f.number.trim()} onClick={add}>{t("common.add")}</Button>
          </CardContent>
        </Card>
      )}
      {units.loading ? <Loading /> : all.length === 0 ? (
        <div className="space-y-3 rounded-md border border-dashed p-5 text-center">
          <p className="font-semibold">{t("lot.emptyTitle")}</p>
          <p className="text-sm text-muted-foreground">{t("syn.noUnits")}</p>
          {edit && <><p className="text-xs text-muted-foreground">{t("lot.emptyHint")}</p><Button className="w-full" onClick={() => setPanel("gen")}>{t("lot.tGen")}</Button></>}
        </div>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">{t("syn.unitsCount", { n: all.length })} · {t("syn.tantiemesTotal", { n: total })}{all.length !== billed.length ? ` · ${t("lot.commonCount", { n: all.length - billed.length })}` : ""}</p>
          {(many || buildings.length > 0) && (
            <div className="grid grid-cols-2 gap-2">
              <input className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("lot.search")} />
              <select className={inputCls} value={fb} onChange={(e) => setFb(e.target.value)}>
                <option value="">{t("lot.allBuildings")}</option>
                <option value="none">{t("lot.noBuildingFilter")}</option>
                {buildings.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.units})</option>)}
              </select>
            </div>
          )}
          {[...groups.entries()].map(([key, g]) => {
            const expanded = !many || !!needle || !!fb || open[key]
            return (
              <div key={key} className="space-y-2">
                {(groups.size > 1 || many) && (
                  <button type="button" className="flex w-full items-center justify-between rounded-md bg-muted px-3 py-2 text-start text-sm font-semibold" onClick={() => setOpen({ ...open, [key]: !open[key] })}>
                    <span>{g.name} <span className="font-normal text-muted-foreground">· {t("syn.unitsCount", { n: g.items.length })}</span></span>
                    <span className="text-muted-foreground">{expanded ? "−" : "+"}</span>
                  </button>
                )}
                {expanded && g.items.slice(0, 150).map((u) => (
                  <Card key={u.id} className={u.common ? "border-amber-500/50 bg-amber-500/5" : ""}>
                    <CardContent className="space-y-2 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold">{t("syn.unit")} {u.number} <span className="text-xs font-normal text-muted-foreground">· {t("kind." + u.kind)} · {t("syn.floorN", { n: u.floor })}</span></p>
                          <p className="text-xs text-muted-foreground">{u.surface_m2 ? `${u.surface_m2} m² · ` : ""}{u.common ? t("lot.commonBadge") : `${u.tantiemes} ${t("syn.tantiemesShort")}`}</p>
                        </div>
                        {edit && <Button variant="ghost" size="icon" onClick={() => del(u.id)} aria-label={t("common.delete")}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
                      </div>
                      {u.common ? (edit ? <RentEditor rid={rid} u={u} onSaved={units.reload} /> : null) : edit ? (
                        <select className={inputCls} value={u.owner_member_id ?? ""} onChange={(e) => setOwner(u.id, e.target.value)}>
                          <option value="">{t("syn.noOwner")}</option>
                          {owners.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
                        </select>
                      ) : (
                        <p className="text-sm">{u.owner_name ?? t("syn.noOwner")}</p>
                      )}
                    </CardContent>
                  </Card>
                ))}
                {expanded && g.items.length > 150 && <p className="text-center text-xs text-muted-foreground">{t("lot.refine")}</p>}
              </div>
            )
          })}
          {list.length === 0 && <Empty text={t("lot.noMatch")} />}
        </>
      )}
      {(!mgr || panel !== "add") && <ErrorNote message={err} />}
    </div>
  )
}

export function MembersTab({ rid, role, title }: TabProps) {
  const { t } = useI18n()
  const ask = useConfirm()
  const pm = perms(role, title)
  const mgr = pm.mgr
  const edit = pm.write
  const members = useLoad(() => api<{ members: Row[] }>(`/api/syndic/residences/${rid}/members`), [rid])
  const { busy, err, run } = useBusy()
  const [f, setF] = useState({ full_name: "", pi_username: "", phone: "", email: "", role: "owner", title: "board" })
  const [portal, setPortal] = useState<string | null>(null)

  const add = () =>
    run(
      () => api(`/api/syndic/residences/${rid}/members`, { method: "POST", body: { ...f, title: f.role === "manager" ? f.title : undefined, pi_username: f.pi_username || undefined, phone: f.phone || undefined, email: f.email || undefined } }),
      () => { setF({ full_name: "", pi_username: "", phone: "", email: "", role: "owner", title: "board" }); members.reload() },
    )
  const presidents = (members.data?.members ?? []).filter((x) => x.role === "manager" && x.title === "president").length
  const setTitle = (id: string, v: string) => run(() => api(`/api/syndic/residences/${rid}/members/${id}`, { method: "PATCH", body: { role: "manager", title: v } }), members.reload)
  const del = (id: string) => ask({ message: t("common.confirmDelete"), danger: true }).then((ok) => ok && run(() => api(`/api/syndic/residences/${rid}/members/${id}`, { method: "DELETE" }), members.reload))

  return (
    <div className="space-y-4">
      {mgr && <p className="rounded-md bg-muted/60 p-3 text-xs text-muted-foreground">{t("bur.explain")}</p>}
      {edit && (
        <Card>
          <CardContent className="space-y-3 p-4">
            <h3 className="font-semibold">{t("syn.addMember")}</h3>
            <Field label={t("syn.fullName")}><input className={inputCls} value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field>
            <Field label={t("syn.piUsername")} hint={t("syn.piUsernameHint")}><input className={inputCls} value={f.pi_username} onChange={(e) => setF({ ...f, pi_username: e.target.value })} placeholder="@username" autoCapitalize="none" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("syn.phone")}><input className={inputCls} inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
              <Field label={t("syn.role")}>
                <select className={inputCls} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{(pm.president ? ["owner", "tenant", "manager"] : ["owner", "tenant"]).map((r) => <option key={r} value={r}>{t("role." + r)}</option>)}</select>
              </Field>
            </div>
            {f.role === "manager" && (
              <Field label={t("bur.titleLabel")} hint={t("bur.titleHint")}>
                <select className={inputCls} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })}>{["president", "treasurer", "secretary", "board"].map((x) => <option key={x} value={x}>{t("title." + x)}</option>)}</select>
              </Field>
            )}
            {f.role === "manager" && <p className="text-xs text-muted-foreground">{t("bur.afterAdd")}</p>}
            <Field label={t("syn.email")}><input className={inputCls} type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
            <ErrorNote message={err} />
            <Button className="w-full" disabled={busy || !f.full_name.trim()} onClick={add}>{t("common.add")}</Button>
          </CardContent>
        </Card>
      )}
      {members.loading ? <Loading /> : (members.data?.members ?? []).length === 0 ? <Empty text={t("syn.noMembers")} /> : (
        (members.data?.members ?? []).map((m) => (
          <div key={m.id} className="space-y-2">
          <Card>
            <CardContent className="flex items-start justify-between gap-2 p-3">
              <div className="min-w-0">
                <p className="font-semibold">{m.full_name} <Badge variant="secondary" className="ms-1">{m.role === "manager" ? t("title." + (m.title ?? "treasurer")) : t("role." + m.role)}</Badge></p>
                {mgr && <p className="text-xs text-muted-foreground">{[m.pi_username ? "@" + m.pi_username : null, m.phone, m.email].filter(Boolean).join(" · ")}</p>}
                {mgr && m.pi_username && <p className="text-xs">{m.linked ? "✓ " + t("syn.linked") : t("syn.waitingLogin")}</p>}
              </div>
              {edit && (m.role !== "manager" || pm.president) && (
                <div className="flex shrink-0">
                  <Button variant="ghost" size="icon" onClick={() => setPortal(portal === m.id ? null : m.id)} aria-label={t("portal.titleMember")}><Link2 className="h-4 w-4 text-primary" /></Button>
                  {!(m.role === "manager" && m.title === "president" && presidents <= 1) && <Button variant="ghost" size="icon" onClick={() => del(m.id)} aria-label={t("common.delete")}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
                </div>
              )}
            </CardContent>
          </Card>
          {pm.president && m.role === "manager" && (
            <select className={inputCls + " h-9"} value={m.title ?? "treasurer"} onChange={(e) => setTitle(m.id, e.target.value)} aria-label={t("bur.titleLabel")}>{["president", "treasurer", "secretary", "board"].map((x) => <option key={x} value={x}>{t("title." + x)}</option>)}</select>
          )}
          {edit && portal === m.id && <PortalCard base={`/api/syndic/residences/${rid}/members/${m.id}/portal`} name={m.full_name} phone={m.phone} kind="member" />}
          </div>
        ))
      )}
      {!mgr && <ErrorNote message={err} />}
    </div>
  )
}
