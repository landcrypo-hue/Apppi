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
import { Empty, ErrorNote, Field, Loading, UNIT_KINDS, inputCls, num, useBusy, useLoad, type Row, type TabProps } from "./common"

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

export function UnitsTab({ rid, role }: TabProps) {
  const { t } = useI18n()
  const ask = useConfirm()
  const mgr = role === "manager"
  const units = useLoad(() => api<{ units: Row[] }>(`/api/syndic/residences/${rid}/units`), [rid])
  const members = useLoad(() => (mgr ? api<{ members: Row[] }>(`/api/syndic/residences/${rid}/members`) : Promise.resolve({ members: [] as Row[] })), [rid, mgr])
  const { busy, err, run } = useBusy()
  const [f, setF] = useState({ number: "", floor: "0", kind: "apartment", surface: "", tant: "", owner: "" })
  const owners = (members.data?.members ?? []).filter((m) => m.role !== "tenant")

  const add = () =>
    run(
      () => api(`/api/syndic/residences/${rid}/units`, { method: "POST", body: { number: f.number, floor: f.floor, kind: f.kind, surface_m2: num(f.surface), tantiemes: f.tant || 0, owner_member_id: f.owner || undefined } }),
      () => { setF({ ...f, number: "", surface: "", tant: "" }); units.reload() },
    )
  const setOwner = (uid: string, owner: string) =>
    run(() => api(`/api/syndic/residences/${rid}/units/${uid}`, { method: "PATCH", body: { owner_member_id: owner || null } }), units.reload)
  const del = (uid: string) => ask({ message: t("common.confirmDelete"), danger: true }).then((ok) => ok && run(() => api(`/api/syndic/residences/${rid}/units/${uid}`, { method: "DELETE" }), units.reload))

  const list = units.data?.units ?? []
  const total = list.reduce((a, u) => a + Number(u.tantiemes), 0)
  return (
    <div className="space-y-4">
      {mgr && (
        <Card>
          <CardContent className="space-y-3 p-4">
            <h3 className="font-semibold">{t("syn.addUnit")}</h3>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("syn.unitNumber")}><input className={inputCls} value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} placeholder="A12" /></Field>
              <Field label={t("syn.floor")}><input className={inputCls} inputMode="numeric" value={f.floor} onChange={(e) => setF({ ...f, floor: e.target.value })} /></Field>
              <Field label={t("syn.kind")}>
                <select className={inputCls} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{UNIT_KINDS.map((k) => <option key={k} value={k}>{t("kind." + k)}</option>)}</select>
              </Field>
              <Field label={t("syn.surface")}><input className={inputCls} inputMode="decimal" value={f.surface} onChange={(e) => setF({ ...f, surface: e.target.value })} /></Field>
              <Field label={t("syn.tantiemes")} hint={t("syn.tantiemesHint")}><input className={inputCls} inputMode="numeric" value={f.tant} onChange={(e) => setF({ ...f, tant: e.target.value })} /></Field>
              <Field label={t("syn.owner")}>
                <select className={inputCls} value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })}>
                  <option value="">—</option>
                  {owners.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
                </select>
              </Field>
            </div>
            <ErrorNote message={err} />
            <Button className="w-full" disabled={busy || !f.number.trim()} onClick={add}>{t("common.add")}</Button>
          </CardContent>
        </Card>
      )}
      {units.loading ? <Loading /> : list.length === 0 ? <Empty text={t("syn.noUnits")} /> : (
        <>
          <p className="text-xs text-muted-foreground">{t("syn.unitsCount", { n: list.length })} · {t("syn.tantiemesTotal", { n: total })}</p>
          {list.map((u) => (
            <Card key={u.id}>
              <CardContent className="space-y-2 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{t("syn.unit")} {u.number} <span className="text-xs font-normal text-muted-foreground">· {t("kind." + u.kind)} · {t("syn.floorN", { n: u.floor })}</span></p>
                    <p className="text-xs text-muted-foreground">{u.surface_m2 ? `${u.surface_m2} m² · ` : ""}{u.tantiemes} {t("syn.tantiemesShort")}</p>
                  </div>
                  {mgr && <Button variant="ghost" size="icon" onClick={() => del(u.id)} aria-label={t("common.delete")}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
                </div>
                {mgr ? (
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
        </>
      )}
      {!mgr && <ErrorNote message={err} />}
      {mgr && members.data && members.data.members.length === 0 && null}
    </div>
  )
}

export function MembersTab({ rid, role }: TabProps) {
  const { t } = useI18n()
  const ask = useConfirm()
  const mgr = role === "manager"
  const members = useLoad(() => api<{ members: Row[] }>(`/api/syndic/residences/${rid}/members`), [rid])
  const { busy, err, run } = useBusy()
  const [f, setF] = useState({ full_name: "", pi_username: "", phone: "", email: "", role: "owner" })
  const [portal, setPortal] = useState<string | null>(null)

  const add = () =>
    run(
      () => api(`/api/syndic/residences/${rid}/members`, { method: "POST", body: { ...f, pi_username: f.pi_username || undefined, phone: f.phone || undefined, email: f.email || undefined } }),
      () => { setF({ full_name: "", pi_username: "", phone: "", email: "", role: "owner" }); members.reload() },
    )
  const del = (id: string) => ask({ message: t("common.confirmDelete"), danger: true }).then((ok) => ok && run(() => api(`/api/syndic/residences/${rid}/members/${id}`, { method: "DELETE" }), members.reload))

  return (
    <div className="space-y-4">
      {mgr && (
        <Card>
          <CardContent className="space-y-3 p-4">
            <h3 className="font-semibold">{t("syn.addMember")}</h3>
            <Field label={t("syn.fullName")}><input className={inputCls} value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field>
            <Field label={t("syn.piUsername")} hint={t("syn.piUsernameHint")}><input className={inputCls} value={f.pi_username} onChange={(e) => setF({ ...f, pi_username: e.target.value })} placeholder="@username" autoCapitalize="none" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("syn.phone")}><input className={inputCls} inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
              <Field label={t("syn.role")}>
                <select className={inputCls} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{["owner", "tenant", "manager"].map((r) => <option key={r} value={r}>{t("role." + r)}</option>)}</select>
              </Field>
            </div>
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
                <p className="font-semibold">{m.full_name} <Badge variant="secondary" className="ms-1">{t("role." + m.role)}</Badge></p>
                {mgr && <p className="text-xs text-muted-foreground">{[m.pi_username ? "@" + m.pi_username : null, m.phone, m.email].filter(Boolean).join(" · ")}</p>}
                {mgr && m.pi_username && <p className="text-xs">{m.linked ? "✓ " + t("syn.linked") : t("syn.waitingLogin")}</p>}
              </div>
              {mgr && (
                <div className="flex shrink-0">
                  <Button variant="ghost" size="icon" onClick={() => setPortal(portal === m.id ? null : m.id)} aria-label={t("portal.titleMember")}><Link2 className="h-4 w-4 text-primary" /></Button>
                  <Button variant="ghost" size="icon" onClick={() => del(m.id)} aria-label={t("common.delete")}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                </div>
              )}
            </CardContent>
          </Card>
          {mgr && portal === m.id && <PortalCard base={`/api/syndic/residences/${rid}/members/${m.id}/portal`} name={m.full_name} phone={m.phone} kind="member" />}
          </div>
        ))
      )}
      {!mgr && <ErrorNote message={err} />}
    </div>
  )
}
