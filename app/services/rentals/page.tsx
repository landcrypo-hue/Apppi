"use client"

import { ServiceHeader } from "@/components/service-header"
import { PortalCard } from "@/components/portal/portal-card"
import { whatsappUrl } from "@/lib/reminder-message"
import { RentReminderPanel } from "@/components/reminders/rent-reminder"
import { InspectionsView } from "@/components/rentals/inspection"
import { ExpensesSection } from "@/components/rentals/expenses"
import { StatsView } from "@/components/rentals/stats-view"
import { PlanCard } from "@/components/plan-card"
import { useEffect, useRef, useState } from "react"
import { ArrowLeft, BarChart3, Bell, Camera, ChevronRight, ClipboardCheck, FileText, Film, Home, Loader2, MessageCircle, Pencil, Phone, Plus, Receipt, Trash2 } from "lucide-react"
import { Header } from "@/components/header"
import { BottomNav } from "@/components/bottom-nav"
import { RequireAuth } from "@/components/require-auth"
import { DocViewer } from "@/components/doc-viewer"
import { useConfirm } from "@/components/confirm-dialog"
import { Empty, ErrorNote, Field, Loading, inputCls, num, useBusy, useLoad, type Row } from "@/components/syndic/common"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useI18n } from "@/contexts/i18n-context"
import { compressVideo } from "@/lib/video-compress"
import { MAX_VIDEO_BYTES, api, fetchStoredFile, uploadFile, uploadVideo } from "@/lib/api-client"
import { buildReceiptPdf } from "@/lib/receipt-pdf"
import { buildStatementPdf } from "@/lib/report-pdf"

const KINDS = ["apartment", "house", "shop", "office", "land", "parking", "other"]
const CURRENCIES = ["MAD", "EUR", "USD"]
const METHODS = ["cash", "bank", "cheque", "pi", "other"]
const today = () => new Date().toISOString().slice(0, 10)

type View = { v: "home" } | { v: "prop"; id: string } | { v: "lease"; id: string; propId: string } | { v: "insp"; id: string; propId: string } | { v: "stats" }

export default function RentalsPage() {
  const [view, setView] = useState<View>({ v: "home" })
  return (
    <RequireAuth>
      <div className="min-h-screen bg-background">
        <Header />
        <main className="container space-y-4 px-4 pb-24 pt-6">
          {view.v === "home" && <Home_ go={setView} />}
          {view.v === "stats" && <StatsView onBack={() => setView({ v: "home" })} />}
          {view.v === "prop" && <PropertyView id={view.id} go={setView} />}
          {view.v === "lease" && <LeaseView id={view.id} propId={view.propId} go={setView} />}
          {view.v === "insp" && <InspectionsView leaseId={view.id} onBack={() => setView({ v: "lease", id: view.id, propId: view.propId })} />}
        </main>
        <BottomNav />
      </div>
    </RequireAuth>
  )
}

function BackBtn({ onClick }: { onClick: () => void }) {
  const { t } = useI18n()
  return (
    <Button variant="ghost" size="sm" onClick={onClick}>
      <ArrowLeft className="me-1 h-4 w-4 rtl:rotate-180" />
      {t("common.back")}
    </Button>
  )
}

function Home_({ go }: { go: (v: View) => void }) {
  const { t, money } = useI18n()
  const [adding, setAdding] = useState(false)
  const { data, error, loading, reload } = useLoad(() => api("/api/rentals/overview"), [])
  const props: Row[] = data?.properties ?? []
  const totals: Record<string, Row> = data?.totals ?? {}
  return (
    <>
      <ServiceHeader art="locations" title={t("rent.title")} subtitle={t("rent.subtitle")} />
      <ErrorNote message={error} />
      {loading && !data ? <Loading /> : (
        <>
          {Object.entries(totals).map(([cur, x]) => (
            <Card key={cur}>
              <CardContent className="space-y-2 p-4">
                <p className="text-xs font-medium text-muted-foreground">{t("rent.thisMonth")} · {cur}</p>
                <div className="divide-y text-sm">
                  <div className="flex items-center justify-between gap-3 py-2"><span className="text-muted-foreground">{t("rent.expected")}</span><span className="font-semibold tabular-nums">{money(x.due, cur)}</span></div>
                  <div className="flex items-center justify-between gap-3 py-2"><span className="text-muted-foreground">{t("rent.collected")}</span><span className="font-semibold tabular-nums text-green-600">{money(x.paid, cur)}</span></div>
                  <div className="flex items-center justify-between gap-3 py-2"><span className="text-muted-foreground">{t("rent.late")}</span><span className="font-semibold tabular-nums text-destructive">{money(x.overdue, cur)}</span></div>
                </div>
              </CardContent>
            </Card>
          ))}
          {props.length > 0 && (
            <Button variant="outline" className="h-auto w-full justify-between whitespace-normal py-3 text-start" onClick={() => go({ v: "stats" })}>
              <span className="flex items-center gap-2"><BarChart3 className="h-5 w-5 shrink-0 text-primary" /><span><span className="block font-medium">{t("fin.title")}</span><span className="block text-xs font-normal text-muted-foreground">{t("fin.subtitle")}</span></span></span>
              <ChevronRight className="h-5 w-5 shrink-0 rtl:rotate-180" />
            </Button>
          )}
          <PlanCard plan="rentals" always onChanged={reload} />
          {props.length === 0 && !loading && <Empty text={t("rent.noProps")} />}
          {props.map((p) => (
            <Card key={p.id} className="cursor-pointer hover:bg-accent/10" onClick={() => go({ v: "prop", id: p.id })}>
              <CardContent className="flex items-center gap-3 p-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Home className="h-5 w-5" /></div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{p.name}</p>
                  <p className="text-xs text-muted-foreground">{t("rent.kind." + p.kind)}{p.city ? ` · ${p.city}` : ""}</p>
                  {p.overdue_count > 0 && <p className="text-xs text-destructive">{t("rent.overdueMonths", { n: p.overdue_count, amount: money(p.overdue_cents, p.currency) })}</p>}
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground rtl:rotate-180" />
              </CardContent>
            </Card>
          ))}
          {adding ? <PropertyForm onDone={() => { setAdding(false); reload() }} onCancel={() => setAdding(false)} /> : (
            <Button className="w-full" onClick={() => setAdding(true)}><Plus className="me-1 h-4 w-4" />{t("rent.addProperty")}</Button>
          )}
        </>
      )}
    </>
  )
}

function PropertyForm({ onDone, onCancel, edit }: { onDone: () => void; onCancel: () => void; edit?: Row }) {
  const { t } = useI18n()
  const [name, setName] = useState(edit?.name ?? "")
  const [kind, setKind] = useState(edit?.kind ?? "apartment")
  const [address, setAddress] = useState(edit?.address ?? "")
  const [city, setCity] = useState(edit?.city ?? "")
  const { busy, err, run } = useBusy()
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <Field label={t("rent.propName")}><input className={inputCls} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={t("rent.kind")}><select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map((k) => <option key={k} value={k}>{t("rent.kind." + k)}</option>)}</select></Field>
        <Field label={t("rent.address")}><input className={inputCls} value={address} onChange={(e) => setAddress(e.target.value)} /></Field>
        <Field label={t("rent.city")}><input className={inputCls} value={city} onChange={(e) => setCity(e.target.value)} /></Field>
        <ErrorNote message={err} />
        <div className="flex gap-2">
          <Button disabled={busy || !name.trim()} onClick={() => run(() => (edit ? api(`/api/rentals/properties/${edit.id}`, { method: "PATCH", body: { name, kind, address, city } }) : api("/api/rentals/properties", { method: "POST", body: { name, kind, address, city } })), onDone)}>
            {busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{edit ? t("common.save") : t("common.create")}
          </Button>
          <Button variant="outline" onClick={onCancel}>{t("common.cancel")}</Button>
        </div>
      </CardContent>
    </Card>
  )
}

function PropertyView({ id, go }: { id: string; go: (v: View) => void }) {
  const { t, money } = useI18n()
  const ask = useConfirm()
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState(false)
  const { data, error, loading, reload } = useLoad(() => api(`/api/rentals/properties/${id}`), [id])
  const { err, run } = useBusy()
  const p: Row | undefined = data?.property
  const leases: Row[] = data?.leases ?? []
  return (
    <>
      <BackBtn onClick={() => go({ v: "home" })} />
      <ErrorNote message={error} />
      {loading && !data ? <Loading /> : p && (
        <>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h1 className="text-xl font-bold">{p.name}</h1>
              <p className="text-sm text-muted-foreground">{t("rent.kind." + p.kind)}{p.address ? ` · ${p.address}` : ""}{p.city ? ` · ${p.city}` : ""}</p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setEditing(!editing)}><Pencil className="me-1 h-4 w-4" />{t("rent.edit")}</Button>
          </div>
          {editing && <PropertyForm edit={p} onDone={() => { setEditing(false); reload() }} onCancel={() => setEditing(false)} />}
          <h2 className="font-semibold">{t("rent.leases")}</h2>
          {leases.length === 0 && <Empty text={t("rent.noLeases")} />}
          {leases.map((l) => (
            <Card key={l.id} className="cursor-pointer hover:bg-accent/10" onClick={() => go({ v: "lease", id: l.id, propId: id })}>
              <CardContent className="flex items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-medium">{l.tenant_name}</p>
                    <Badge variant={l.status === "active" ? "default" : "secondary"}>{t(l.status === "active" ? "rent.active" : "rent.ended")}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">{money(l.rent_cents + l.charges_cents, l.currency)}</p>
                  {l.overdue_count > 0 && <p className="text-xs text-destructive">{t("rent.overdueMonths", { n: l.overdue_count, amount: money(l.overdue_cents, l.currency) })}</p>}
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground rtl:rotate-180" />
              </CardContent>
            </Card>
          ))}
          {adding ? <LeaseForm propId={id} onDone={() => { setAdding(false); reload() }} onCancel={() => setAdding(false)} /> : (
            <Button className="w-full" onClick={() => setAdding(true)}><Plus className="me-1 h-4 w-4" />{t("rent.addLease")}</Button>
          )}
          <ExpensesSection propertyId={id} currency={leases[0]?.currency ?? "MAD"} />
          <MediaSection propertyId={id} media={data.media ?? []} onChanged={reload} />
          <ErrorNote message={err} />
          <Button variant="outline" className="w-full text-destructive" onClick={async () => {
            if (await ask({ title: t("rent.deleteProp"), message: t("rent.deleteMsg"), danger: true, confirmLabel: t("common.delete") }))
              run(() => api(`/api/rentals/properties/${id}`, { method: "DELETE" }), () => go({ v: "home" }))
          }}><Trash2 className="me-1 h-4 w-4" />{t("rent.deleteProp")}</Button>
        </>
      )}
    </>
  )
}

function LeaseForm({ propId, onDone, onCancel }: { propId: string; onDone: () => void; onCancel: () => void }) {
  const { t } = useI18n()
  const [f, setF] = useState({ tenant_name: "", tenant_phone: "", tenant_email: "", rent: "", charges: "", deposit: "", currency: "MAD", due_day: "1", start_date: today(), end_date: "", notes: "" })
  const set = (k: string) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const { busy, err, run } = useBusy()
  const submit = () => run(() => api(`/api/rentals/properties/${propId}/leases`, { method: "POST", body: {
    tenant_name: f.tenant_name, tenant_phone: f.tenant_phone, tenant_email: f.tenant_email,
    rent: num(f.rent), charges: num(f.charges), deposit: num(f.deposit), currency: f.currency,
    due_day: Number(f.due_day), start_date: f.start_date, end_date: f.end_date || undefined, notes: f.notes } }), onDone)
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <Field label={t("rent.tenant")}><input className={inputCls} value={f.tenant_name} onChange={set("tenant_name")} /></Field>
        <Field label={t("rent.phone")}><input className={inputCls} inputMode="tel" value={f.tenant_phone} onChange={set("tenant_phone")} /></Field>
        <Field label={t("rent.email")}><input className={inputCls} inputMode="email" value={f.tenant_email} onChange={set("tenant_email")} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t("rent.rent")}><input className={inputCls} inputMode="decimal" value={f.rent} onChange={set("rent")} /></Field>
          <Field label={t("rent.charges")}><input className={inputCls} inputMode="decimal" value={f.charges} onChange={set("charges")} /></Field>
          <Field label={t("rent.deposit")}><input className={inputCls} inputMode="decimal" value={f.deposit} onChange={set("deposit")} /></Field>
          <Field label={t("rent.currency")}><select className={inputCls} value={f.currency} onChange={set("currency")}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
        </div>
        <Field label={t("rent.dueDay")}><input className={inputCls} type="number" min={1} max={28} value={f.due_day} onChange={set("due_day")} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t("rent.start")}><input className={inputCls} type="date" value={f.start_date} onChange={set("start_date")} /></Field>
          <Field label={t("rent.end")}><input className={inputCls} type="date" value={f.end_date} onChange={set("end_date")} /></Field>
        </div>
        <Field label={t("rent.notes")}><textarea className={inputCls} rows={2} value={f.notes} onChange={set("notes")} /></Field>
        <ErrorNote message={err} />
        <div className="flex gap-2">
          <Button disabled={busy || !f.tenant_name.trim() || !f.rent.trim()} onClick={submit}>{busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{t("common.create")}</Button>
          <Button variant="outline" onClick={onCancel}>{t("common.cancel")}</Button>
        </div>
      </CardContent>
    </Card>
  )
}

function LeaseView({ id, propId, go }: { id: string; propId: string; go: (v: View) => void }) {
  const { t, money, date, uiLang, dir } = useI18n()
  const ask = useConfirm()
  const [remind, setRemind] = useState(false)
  const [payFor, setPayFor] = useState<Row | null>(null)
  const [editing, setEditing] = useState(false)
  const [doc, setDoc] = useState<{ title: string; bytes: Uint8Array } | null>(null)
  const [msg, setMsg] = useState("")
  const [working, setWorking] = useState("")
  const { data, error, loading, reload } = useLoad(() => api(`/api/rentals/leases/${id}`), [id])
  const { err, run, setErr } = useBusy()
  const l: Row | undefined = data?.lease
  const cur = l?.currency ?? "MAD"
  const methodLabel = (m: string) => (m === "cheque" ? t("rent.cheque") : t("pay." + m))

  const showReceipt = async (paymentId: string) => {
    const r = (await api(`/api/rentals/payments/${paymentId}/receipt`)).receipt
    const L = {
      title: t("rent.r.title"), number: t("rent.r.number"), issued: t("rent.r.issued"), landlord: t("rent.r.landlord"), tenant: t("rent.tenant"),
      property: t("rent.r.property"), period: t("rent.r.period"), rent: t("rent.rent"), charges: t("rent.charges"), total: t("rent.r.total"),
      received: t("rent.r.received"), method: t("rent.method"), paidOn: t("rent.paidOn"), balance: t("rent.r.balance"),
      settledText: t("rent.r.settled"), partialText: t("rent.r.partial"), footer: t("rent.r.footer"), signature: t("rent.r.signature"),
    }
    const [y, m] = r.period.split("-").map(Number)
    const period = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(uiLang === "ar" ? "ar" : uiLang, { month: "long", year: "numeric", timeZone: "UTC" })
    const bytes = await buildReceiptPdf({
      number: r.number, issuedAt: date(r.issued_at), landlord: r.landlord, tenant: r.tenant,
      property: r.property.name, address: [r.property.address, r.property.city].filter(Boolean).join(", "),
      period, rent: money(r.rent_cents, r.currency), charges: money(r.charges_cents, r.currency), due: money(r.due_cents, r.currency),
      amount: money(r.amount_cents, r.currency), method: methodLabel(r.method), paidAt: date(r.paid_at), settled: r.settled, balance: money(r.balance_cents, r.currency),
    }, L, dir === "rtl")
    setDoc({ title: `${t("rent.r.title")} ${r.number}`, bytes })
  }

  const [stmtYear, setStmtYear] = useState(String(new Date().getUTCFullYear()))
  const startYear = Number(String(data?.lease?.start_date ?? today()).slice(0, 4))
  const years: number[] = []
  for (let y = new Date().getUTCFullYear(); y >= Math.min(startYear, new Date().getUTCFullYear()); y--) years.push(y)
  const showStatement = async () => {
    setErr("")
    setWorking("stm")
    try {
      const r = await api(`/api/rentals/leases/${id}/statement?year=${stmtYear}`)
      const mlabel = (p: string) => { const [yy, mm] = p.split("-").map(Number); return new Date(Date.UTC(yy, mm - 1, 1)).toLocaleDateString(uiLang === "ar" ? "ar" : uiLang, { month: "long", timeZone: "UTC" }) }
      const st = (s: string) => t("stm.st." + s)
      const bal = (m: Row) => Math.max(0, m.due_cents - m.paid_cents)
      const bytes = await buildStatementPdf({
        year: r.year, landlord: r.landlord, tenant: r.tenant, property: r.property.name, address: [r.property.address, r.property.city].filter(Boolean).join(", "), generatedOn: date(new Date().toISOString().slice(0, 10)),
        rows: (r.months as Row[]).map((m) => ({ month: mlabel(m.period), due: money(m.due_cents, r.currency), paid: money(m.paid_cents, r.currency), balance: money(bal(m), r.currency), status: st(m.status), ok: m.paid_cents >= m.due_cents })),
        totalDue: money(r.totals.due_cents, r.currency), totalPaid: money(r.totals.paid_cents, r.currency),
        totalBalance: money(Math.max(0, (r.months as Row[]).reduce((a, m) => a + bal(m), 0)), r.currency),
      }, {
        title: t("stm.title"), year: t("stm.year"), landlord: t("rent.r.landlord"), tenant: t("rent.tenant"), property: t("rent.r.property"),
        month: t("stm.month"), due: t("stm.due"), received: t("stm.received"), balance: t("stm.balance"), status: t("stm.status"), total: t("stm.total"),
        footer: t("stm.footer"), signature: t("rent.r.signature"), generated: t("stm.generated"),
      }, dir === "rtl")
      setDoc({ title: `${t("stm.title")} ${r.year} · ${r.tenant}`, bytes })
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setWorking("")
    }
  }

  const issue = async (pay: Row) => {
    setErr("")
    setWorking(pay.id)
    try {
      if (pay.receipt_number) return await showReceipt(pay.id)
      await api(`/api/rentals/payments/${pay.id}/receipt`, { method: "POST", body: {} })
      await showReceipt(pay.id)
      reload()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setWorking("")
    }
  }

  const copyReminder = async (s: Row) => {
    const [y, m] = s.period.split("-").map(Number)
    const period = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(uiLang === "ar" ? "ar" : uiLang, { month: "long", year: "numeric", timeZone: "UTC" })
    const text = t("rent.remindText", { name: l!.tenant_name, period, amount: money(s.due_cents - s.paid_cents, cur) })
    try { await navigator.clipboard.writeText(text); setMsg(t("rent.copied")) } catch { setMsg(text) }
  }

  return (
    <>
      <BackBtn onClick={() => go({ v: "prop", id: propId })} />
      <ErrorNote message={error || err} />
      {msg && <p className="rounded-md bg-muted p-2 text-sm">{msg}</p>}
      {loading && !data ? <Loading /> : l && (
        <>
          <div>
            <div className="flex items-center gap-2"><h1 className="text-xl font-bold">{l.tenant_name}</h1><Badge variant={l.status === "active" ? "default" : "secondary"}>{t(l.status === "active" ? "rent.active" : "rent.ended")}</Badge></div>
            <p className="text-sm text-muted-foreground">{data.property.name} · {money(l.rent_cents, cur)} + {money(l.charges_cents, cur)}</p>
            <p className="text-xs text-muted-foreground">{date(l.start_date)}{l.end_date ? ` → ${date(l.end_date)}` : ""}{l.tenant_phone ? ` · ${l.tenant_phone}` : ""}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setEditing(!editing)}><Pencil className="me-1 h-4 w-4" />{t("rent.edit")}</Button>
            {l.tenant_phone && (
              <>
                <Button size="sm" variant="outline" asChild><a href={`tel:${String(l.tenant_phone).replace(/[^+0-9]/g, "")}`}><Phone className="me-1 h-4 w-4" />{t("rent.call")}</a></Button>
                <Button size="sm" variant="outline" onClick={() => openExternal(whatsappUrl(l.tenant_phone, "", l.currency))}><MessageCircle className="me-1 h-4 w-4" />{t("rent.whatsapp")}</Button>
              </>
            )}
          </div>
          {editing && <LeaseEdit lease={l} locked={(data.schedule as Row[]).some((s: Row) => s.payments.length > 0)} onDone={() => { setEditing(false); reload() }} onCancel={() => setEditing(false)} />}
          {data.summary.overdue_count > 0 && <p className="text-sm text-destructive">{t("rent.overdueMonths", { n: data.summary.overdue_count, amount: money(data.summary.overdue_cents, cur) })}</p>}
          {data.summary.overdue_count > 0 && l.status === "active" && (
            <>
              <Button size="sm" variant="outline" onClick={() => setRemind(!remind)}><MessageCircle className="me-1 h-4 w-4" />{t("rem.remind")}</Button>
              {remind && <RentReminderPanel tenant={l.tenant_name} phone={l.tenant_phone} n={data.summary.overdue_count} cents={data.summary.overdue_cents} cur={cur} onClose={() => setRemind(false)} />}
            </>
          )}
          <PortalCard base={`/api/rentals/leases/${id}/portal`} name={l.tenant_name} phone={l.tenant_phone} cur={l.currency} kind="lease" />
          <h2 className="font-semibold">{t("rent.schedule")}</h2>
          {(data.schedule as Row[]).map((s) => (
            <Card key={s.period}>
              <CardContent className="space-y-2 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-medium">{s.period}</p>
                    <p className="text-xs text-muted-foreground">{t("rent.due")} {date(s.due_date)} · {money(s.paid_cents, cur)} / {money(s.due_cents, cur)}</p>
                  </div>
                  <Badge variant={s.status === "paid" ? "default" : s.status === "overdue" ? "destructive" : "outline"}>{t("rent.st." + s.status)}</Badge>
                </div>
                {(s.payments as Row[]).map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/50 p-2 text-sm">
                    <span>{money(p.amount_cents, cur)} · {methodLabel(p.method)} · {date(p.paid_at)}</span>
                    <span className="flex gap-1">
                      <Button size="sm" variant="outline" disabled={!!working} onClick={() => issue(p)}>
                        {working === p.id ? <Loader2 className="me-1 h-4 w-4 animate-spin" /> : <Receipt className="me-1 h-4 w-4" />}
                        {p.receipt_number ? t("rent.viewReceipt") : t("rent.makeReceipt")}
                      </Button>
                      {!p.receipt_number && (
                        <Button size="sm" variant="ghost" aria-label={t("rent.deletePay")} onClick={async () => {
                          if (await ask({ title: t("rent.deletePay"), message: t("rent.deleteMsg"), danger: true, confirmLabel: t("common.delete") }))
                            run(() => api(`/api/rentals/payments/${p.id}`, { method: "DELETE" }), reload)
                        }}><Trash2 className="h-4 w-4" /></Button>
                      )}
                    </span>
                  </div>
                ))}
                <div className="flex flex-wrap gap-2">
                  {l.status === "active" && s.paid_cents < s.due_cents && (
                    <Button size="sm" onClick={() => setPayFor(s)}><Plus className="me-1 h-4 w-4" />{t("rent.recordPayment")}</Button>
                  )}
                  {s.status === "overdue" && l.status === "active" && (
                    <Button size="sm" variant="outline" onClick={() => copyReminder(s)}><Bell className="me-1 h-4 w-4" />{t("rent.remind")}</Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
          {payFor && <PaymentForm lease={l} row={payFor} onDone={() => { setPayFor(null); reload() }} onCancel={() => setPayFor(null)} />}
          <div className="flex flex-col gap-2">
            <Button variant="outline" onClick={() => go({ v: "insp", id, propId })}><ClipboardCheck className="me-1 h-4 w-4" />{t("insp.title")}</Button>
            <div className="flex gap-2">
              <select className={inputCls} value={stmtYear} onChange={(e) => setStmtYear(e.target.value)} aria-label={t("stm.year")}>
                {years.map((y) => <option key={y}>{y}</option>)}
              </select>
              <Button variant="outline" className="shrink-0" disabled={working === "stm"} onClick={showStatement}>{working === "stm" ? <Loader2 className="me-1 h-4 w-4 animate-spin" /> : <FileText className="me-1 h-4 w-4" />}{t("stm.button")}</Button>
            </div>
            {l.status === "active" && (
              <Button variant="outline" onClick={async () => {
                if (await ask({ title: t("rent.endLease"), message: t("rent.endLeaseMsg"), confirmLabel: t("rent.endLease") })) run(() => api(`/api/rentals/leases/${id}/end`, { method: "POST", body: {} }), reload)
              }}>{t("rent.endLease")}</Button>
            )}
            <Button variant="outline" className="text-destructive" onClick={async () => {
              if (await ask({ title: t("rent.deleteLease"), message: t("rent.deleteMsg"), danger: true, confirmLabel: t("common.delete") }))
                run(() => api(`/api/rentals/leases/${id}`, { method: "DELETE" }), () => go({ v: "prop", id: propId }))
            }}><Trash2 className="me-1 h-4 w-4" />{t("rent.deleteLease")}</Button>
          </div>
        </>
      )}
      {doc && <DocViewer title={doc.title} mime="application/pdf" bytes={doc.bytes} onClose={() => setDoc(null)} />}
    </>
  )
}

function LeaseEdit({ lease, locked, onDone, onCancel }: { lease: Row; locked: boolean; onDone: () => void; onCancel: () => void }) {
  const { t } = useI18n()
  const [f, setF] = useState({ tenant_name: lease.tenant_name, tenant_phone: lease.tenant_phone ?? "", tenant_email: lease.tenant_email ?? "", rent: (lease.rent_cents / 100).toFixed(2), charges: (lease.charges_cents / 100).toFixed(2), due_day: String(lease.due_day), notes: lease.notes ?? "" })
  const set = (k: string) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const { busy, err, run } = useBusy()
  const body: Record<string, unknown> = { tenant_name: f.tenant_name, tenant_phone: f.tenant_phone, tenant_email: f.tenant_email, notes: f.notes }
  if (!locked) Object.assign(body, { rent: num(f.rent), charges: num(f.charges), due_day: Number(f.due_day) })
  return (
    <Card className="border-primary">
      <CardContent className="space-y-3 p-4">
        <Field label={t("rent.tenant")}><input className={inputCls} value={f.tenant_name} onChange={set("tenant_name")} /></Field>
        <Field label={t("rent.phone")}><input className={inputCls} inputMode="tel" value={f.tenant_phone} onChange={set("tenant_phone")} /></Field>
        <Field label={t("rent.email")}><input className={inputCls} inputMode="email" value={f.tenant_email} onChange={set("tenant_email")} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t("rent.rent")}><input className={inputCls} inputMode="decimal" disabled={locked} value={f.rent} onChange={set("rent")} /></Field>
          <Field label={t("rent.charges")}><input className={inputCls} inputMode="decimal" disabled={locked} value={f.charges} onChange={set("charges")} /></Field>
        </div>
        <Field label={t("rent.dueDay")}><input className={inputCls} type="number" min={1} max={28} disabled={locked} value={f.due_day} onChange={set("due_day")} /></Field>
        {locked && <p className="text-xs text-muted-foreground">{t("rent.rentLocked")}</p>}
        <Field label={t("rent.notes")}><textarea className={inputCls} rows={2} value={f.notes} onChange={set("notes")} /></Field>
        <ErrorNote message={err} />
        <div className="flex gap-2">
          <Button disabled={busy || !f.tenant_name.trim()} onClick={() => run(() => api(`/api/rentals/leases/${lease.id}`, { method: "PATCH", body }), onDone)}>{busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{t("common.save")}</Button>
          <Button variant="outline" onClick={onCancel}>{t("common.cancel")}</Button>
        </div>
      </CardContent>
    </Card>
  )
}

function openExternal(url: string) {
  const pi = (window as any).Pi
  if (pi && typeof pi.openUrlInSystemBrowser === "function") pi.openUrlInSystemBrowser(url)
  else window.open(url, "_blank")
}

function PaymentForm({ lease, row, onDone, onCancel }: { lease: Row; row: Row; onDone: () => void; onCancel: () => void }) {
  const { t, money } = useI18n()
  const remaining = row.due_cents - row.paid_cents
  const [amount, setAmount] = useState((remaining / 100).toFixed(2))
  const [method, setMethod] = useState("cash")
  const [paidAt, setPaidAt] = useState(today())
  const [note, setNote] = useState("")
  const { busy, err, run } = useBusy()
  return (
    <Card className="border-primary">
      <CardContent className="space-y-3 p-4">
        <p className="font-medium">{t("rent.recordPayment")} · {row.period} · {money(remaining, lease.currency)}</p>
        <Field label={t("rent.amount")}><input className={inputCls} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label={t("rent.method")}><select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value)}>{METHODS.map((m) => <option key={m} value={m}>{m === "cheque" ? t("rent.cheque") : t("pay." + m)}</option>)}</select></Field>
        <Field label={t("rent.paidOn")}><input className={inputCls} type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} /></Field>
        <Field label={t("rent.note")}><input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <ErrorNote message={err} />
        <div className="flex gap-2">
          <Button disabled={busy || !amount.trim()} onClick={() => run(() => api(`/api/rentals/leases/${lease.id}/payments`, { method: "POST", body: { period: row.period, amount: num(amount), method, paid_at: paidAt, note } }), onDone)}>
            {busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{t("common.save")}
          </Button>
          <Button variant="outline" onClick={onCancel}>{t("common.cancel")}</Button>
        </div>
      </CardContent>
    </Card>
  )
}

const MAX_RAW_VIDEO = 80 * 1024 * 1024
const MEDIA_CATS = ["general", "entry", "exit", "damage"]

function Thumb({ m, onOpen }: { m: Row; onOpen: () => void }) {
  const [src, setSrc] = useState("")
  useEffect(() => {
    if (m.kind !== "photo") return
    let url = ""
    let dead = false
    fetchStoredFile(m.file_id)
      .then((f) => {
        if (dead) return
        url = URL.createObjectURL(new Blob([f.bytes.slice().buffer as ArrayBuffer], { type: f.mime }))
        setSrc(url)
      })
      .catch(() => {})
    return () => {
      dead = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [m.file_id, m.kind])
  return (
    <button type="button" onClick={onOpen} className="relative aspect-square overflow-hidden rounded-lg border bg-muted">
      {m.kind === "video" ? (
        <span className="flex h-full w-full items-center justify-center text-muted-foreground"><Film className="h-8 w-8" /></span>
      ) : src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={m.caption || m.name} className="h-full w-full object-cover" />
      ) : (
        <span className="flex h-full w-full items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></span>
      )}
    </button>
  )
}

function MediaSection({ propertyId, media, onChanged }: { propertyId: string; media: Row[]; onChanged: () => void }) {
  const { t } = useI18n()
  const ask = useConfirm()
  const photoRef = useRef<HTMLInputElement>(null)
  const videoRef = useRef<HTMLInputElement>(null)
  const [category, setCategory] = useState("general")
  const [caption, setCaption] = useState("")
  const [progress, setProgress] = useState<number | null>(null)
  const [phase, setPhase] = useState("")
  const [err, setErr] = useState("")
  const [view, setView] = useState<{ m: Row; bytes?: Uint8Array; mime: string } | null>(null)
  const [filter, setFilter] = useState("all")
  const shown = filter === "all" ? media : media.filter((m) => m.category === filter)

  const attach = async (fileId: string) => {
    await api(`/api/rentals/properties/${propertyId}/media`, { method: "POST", body: { file_id: fileId, category, caption: caption || undefined } })
    setCaption("")
    onChanged()
  }
  const onPhoto = async (f: File | undefined) => {
    if (!f) return
    setErr("")
    setProgress(0)
    try {
      await attach((await uploadFile(f)).id)
    } catch (e) {
      setErr((e as Error).message === "FILE_TOO_LARGE" ? t("file.tooLarge") : (e as Error).message)
    } finally {
      setProgress(null)
      if (photoRef.current) photoRef.current.value = ""
    }
  }
  const onVideo = async (f: File | undefined) => {
    if (!f) return
    setErr("")
    if (f.size > MAX_RAW_VIDEO) return setErr(t("rent.videoTooLarge"))
    setProgress(0)
    try {
      let toSend = f
      if (f.size > 2_500_000) {
        setPhase("compress")
        const small = await compressVideo(f, setProgress)
        if (small) toSend = small
      }
      if (toSend.size > MAX_VIDEO_BYTES) return setErr(t("rent.videoTooLarge"))
      setPhase("upload")
      setProgress(0)
      await attach((await uploadVideo(toSend, setProgress)).id)
    } catch (e) {
      setErr((e as Error).message === "FILE_TOO_LARGE" ? t("rent.videoTooLarge") : (e as Error).message)
    } finally {
      setProgress(null)
      setPhase("")
      if (videoRef.current) videoRef.current.value = ""
    }
  }
  const open = async (m: Row) => {
    setErr("")
    if (m.kind === "video") return setView({ m, bytes: undefined, mime: m.mime })
    try {
      const f = await fetchStoredFile(m.file_id)
      setView({ m, bytes: f.bytes, mime: f.mime })
    } catch (e) {
      setErr((e as Error).message)
    }
  }
  const remove = async (m: Row) => {
    if (!(await ask({ title: t("rent.deleteMedia"), message: t("rent.deleteMsg"), danger: true, confirmLabel: t("common.delete") }))) return
    setView(null)
    try {
      await api(`/api/rentals/media/${m.id}`, { method: "DELETE" })
      onChanged()
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  return (
    <div className="space-y-3">
      <h2 className="font-semibold">{t("rent.media")}</h2>
      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="grid grid-cols-2 gap-2">
            <Field label={t("rent.mediaCat")}><select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)}>{MEDIA_CATS.map((c) => <option key={c} value={c}>{t("rent.mediaCat." + c)}</option>)}</select></Field>
            <Field label={t("rent.mediaCaption")}><input className={inputCls} maxLength={120} value={caption} onChange={(e) => setCaption(e.target.value)} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="h-auto whitespace-normal py-3" disabled={progress !== null} onClick={() => photoRef.current?.click()}><Camera className="me-2 h-4 w-4 shrink-0" />{t("rent.addPhoto")}</Button>
            <Button variant="outline" className="h-auto whitespace-normal py-3" disabled={progress !== null} onClick={() => videoRef.current?.click()}><Film className="me-2 h-4 w-4 shrink-0" />{t("rent.addVideo")}</Button>
          </div>
          <input ref={photoRef} type="file" accept="image/*" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
          <input ref={videoRef} type="file" accept="video/*" hidden onChange={(e) => onVideo(e.target.files?.[0])} />
          <p className="text-xs text-muted-foreground">{t("rent.videoLimit")}</p>
          {progress !== null && <p className="text-sm">{phase === "compress" ? t("rent.compressing", { n: progress }) : t("rent.uploading", { n: progress })}</p>}
          <ErrorNote message={err} />
        </CardContent>
      </Card>
      {media.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {["all", ...MEDIA_CATS].map((c) => (
            <Button key={c} size="sm" variant={filter === c ? "default" : "outline"} onClick={() => setFilter(c)}>{c === "all" ? t("rent.filterAll") : t("rent.mediaCat." + c)}</Button>
          ))}
        </div>
      )}
      {media.length === 0 ? <Empty text={t("rent.mediaNone")} /> : (
        <div className="grid grid-cols-3 gap-2">
          {shown.map((m) => <Thumb key={m.id} m={m} onOpen={() => open(m)} />)}
        </div>
      )}
      {view && (
        <DocViewer
          title={view.m.caption || `${t("rent.mediaCat." + view.m.category)} · ${view.m.name}`}
          mime={view.mime}
          bytes={view.bytes}
          fileId={view.m.file_id}
          onClose={() => setView(null)}
          onDelete={() => remove(view.m)}
          deleteLabel={t("rent.deleteMedia")}
          actions={<Button variant="outline" className="h-auto w-full whitespace-normal py-3 text-destructive" onClick={() => remove(view.m)}><Trash2 className="me-2 h-4 w-4 shrink-0" />{t("rent.deleteMedia")}</Button>}
        />
      )}
    </div>
  )
}
