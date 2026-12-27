"use client"

import { useState } from "react"
import { Copy, CopyPlus, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { useI18n } from "@/contexts/i18n-context"
import { useConfirm } from "@/components/confirm-dialog"
import { api } from "@/lib/api-client"
import { BASES, EXPENSE_CATS, Empty, ErrorNote, Field, Loading, METHODS, StatusBadge, inputCls, perms, useBusy, useLoad, type Row, type TabProps } from "./common"

const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)
const toNum = (s: string) => Number(String(s).replace(",", ".")) || 0

export function ChargesTab({ rid, role, title: bt, currency }: TabProps) {
  const pay = perms(role, bt).money
  const { t, money, date } = useI18n()
  const ask = useConfirm()
  const calls = useLoad(() => api<{ calls: Row[] }>(`/api/syndic/residences/${rid}/calls`), [rid])
  const { busy, err, run } = useBusy()
  const [title, setTitle] = useState("")
  const [period, setPeriod] = useState("")
  const [due, setDue] = useState(inDays(30))
  const [lines, setLines] = useState([{ category: "water", label: "", amount: "", basis: "tantiemes" }])
  const [pct, setPct] = useState("")
  const [show, setShow] = useState(false)
  const [building, setBuilding] = useState("")
  const [hideCancelled, setHideCancelled] = useState(true)
  const blds = useLoad(() => api<{ buildings: Row[] }>(`/api/syndic/residences/${rid}/buildings`), [rid])

  const total = lines.reduce((a, l) => a + toNum(l.amount), 0)
  const setLine = (i: number, patch: Partial<(typeof lines)[number]>) => setLines(lines.map((l, k) => (k === i ? { ...l, ...patch } : l)))
  const addReserve = () => {
    const p = toNum(pct)
    if (p > 0 && total > 0) setLines([...lines, { category: "reserve", label: t("cat.reserve"), amount: ((total * p) / 100).toFixed(2), basis: "tantiemes" }])
    setPct("")
  }
  const issue = () =>
    run(
      () => api(`/api/syndic/residences/${rid}/calls`, { method: "POST", body: { title, period_label: period || undefined, due_date: due, building_id: building || undefined, lines: lines.map((l) => ({ ...l, label: l.label || t("cat." + l.category) })) } }),
      () => { setTitle(""); setPeriod(""); setLines([{ category: "water", label: "", amount: "", basis: "tantiemes" }]); setShow(false); calls.reload() },
    )
  const duplicate = (id: string) =>
    run(async () => {
      const d = await api<{ call: Row; lines: Row[] }>(`/api/syndic/residences/${rid}/calls/${id}`)
      setTitle(String(d.call.title)); setPeriod(String(d.call.period_label ?? "")); setDue(inDays(30)); setBuilding("")
      setLines(d.lines.map((l) => ({ category: String(l.category), label: String(l.label), amount: (Number(l.amount) / 100).toFixed(2), basis: String(l.basis) })))
      setShow(true)
      window.scrollTo({ top: 0, behavior: "smooth" })
    })
  const cancel = (id: string) => ask({ message: t("syn.confirmCancelCall"), danger: true }).then((ok) => ok && run(() => api(`/api/syndic/residences/${rid}/calls/${id}/cancel`, { method: "POST" }), calls.reload))

  return (
    <div className="space-y-4">
      {!pay ? <p className="rounded-md bg-muted p-2 text-xs">{t("bur.noMoney")}</p> : !show ? (
        <Button className="w-full gap-2" onClick={() => setShow(true)}><Plus className="h-4 w-4" /> {t("syn.newCall")}</Button>
      ) : (
        <Card>
          <CardContent className="space-y-3 p-4">
            <h3 className="font-semibold">{t("syn.newCall")}</h3>
            <p className="text-xs text-muted-foreground">{t("syn.callHint")}</p>
            <Field label={t("syn.callTitle")}><input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("syn.callTitleEx")} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("syn.period")}><input className={inputCls} value={period} onChange={(e) => setPeriod(e.target.value)} placeholder="2027-T1" /></Field>
              <Field label={t("syn.dueDate")}><input className={inputCls} type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
            </div>
            {(blds.data?.buildings.length ?? 0) > 0 && (
              <Field label={t("lot.callScope")} hint={t("lot.callScopeHint")}>
                <select className={inputCls} value={building} onChange={(e) => setBuilding(e.target.value)}>
                  <option value="">{t("lot.allBuildings")}</option>
                  {(blds.data?.buildings ?? []).map((b) => <option key={b.id} value={b.id}>{b.name} ({b.units})</option>)}
                </select>
              </Field>
            )}
            {lines.map((l, i) => (
              <div key={i} className="space-y-2 rounded-md border p-3">
                <div className="grid grid-cols-2 gap-2">
                  <select className={inputCls} value={l.category} onChange={(e) => setLine(i, { category: e.target.value })}>{EXPENSE_CATS.map((c) => <option key={c} value={c}>{t("cat." + c)}</option>)}</select>
                  <select className={inputCls} value={l.basis} onChange={(e) => setLine(i, { basis: e.target.value })}>{BASES.map((b) => <option key={b} value={b}>{t("basis." + b)}</option>)}</select>
                </div>
                <div className="flex gap-2">
                  <input className={inputCls} value={l.label} onChange={(e) => setLine(i, { label: e.target.value })} placeholder={t("syn.lineLabel")} />
                  <input className={inputCls + " max-w-32"} inputMode="decimal" value={l.amount} onChange={(e) => setLine(i, { amount: e.target.value })} placeholder={currency} />
                  {lines.length > 1 && <Button type="button" variant="ghost" size="icon" onClick={() => setLines(lines.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
                </div>
              </div>
            ))}
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setLines([...lines, { category: "other", label: "", amount: "", basis: "tantiemes" }])}>{t("syn.addLine")}</Button>
              <input className={inputCls + " max-w-20"} inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} placeholder="%" />
              <Button type="button" variant="outline" size="sm" onClick={addReserve} disabled={!pct || total <= 0}>{t("syn.addReserve")}</Button>
            </div>
            <p className="text-sm font-semibold">{t("syn.total")}: {money(Math.round(total * 100), currency)}</p>
            <ErrorNote message={err} />
            <div className="space-y-2">
              <Button className="h-auto w-full whitespace-normal py-3 text-center leading-tight" disabled={busy || !title.trim() || total <= 0} onClick={issue}>{t("syn.issue")}</Button>
              <Button variant="outline" className="w-full" onClick={() => setShow(false)}>{t("common.cancel")}</Button>
            </div>
          </CardContent>
        </Card>
      )}

      <p className="rounded-md bg-muted p-2 text-xs">{t("syn.callRule")}</p>
      {(calls.data?.calls ?? []).some((c) => c.status === "cancelled") && (
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={hideCancelled} onChange={(e) => setHideCancelled(e.target.checked)} />{t("syn.hideCancelled")}</label>
      )}
      <ErrorNote message={err} />
      {calls.loading ? <Loading /> : (calls.data?.calls ?? []).length === 0 ? <Empty text={t("syn.noCalls")} /> : (
        (calls.data?.calls ?? []).filter((c) => !(hideCancelled && c.status === "cancelled")).map((c) => (
          <Card key={c.id} className={c.status === "cancelled" ? "opacity-60" : ""}>
            <CardContent className="space-y-1 p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">#{c.seq} · {c.title}</p>
                  <p className="text-xs text-muted-foreground">{[c.period_label, t("syn.dueOn", { d: date(c.due_date) })].filter(Boolean).join(" · ")}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {pay && <Button variant="ghost" size="sm" className="gap-1" disabled={busy} onClick={() => duplicate(c.id)}><CopyPlus className="h-4 w-4" />{t("syn.duplicate")}</Button>}
                  {c.status === "cancelled" ? <Badge variant="secondary">{t("st.cancelled")}</Badge> : pay ? <Button variant="ghost" size="sm" onClick={() => cancel(c.id)}>{t("common.cancel")}</Button> : null}
                </div>
              </div>
              <p className="text-sm">{money(c.total, currency)} · {t("syn.collected")}: {money(c.collected, currency)} · {t("syn.invoicesN", { n: c.invoice_count })}</p>
            </CardContent>
          </Card>
        ))
      )}
    </div>
  )
}

function InvoiceDetail({ rid, id, mgr, currency, onChanged }: { rid: string; id: string; mgr: boolean; currency: string; onChanged: () => void }) {
  const { t, money, date } = useI18n()
  const ask = useConfirm()
  const d = useLoad(() => api<Row>(`/api/syndic/residences/${rid}/invoices/${id}`), [rid, id])
  const { busy, err, run } = useBusy()
  const [amount, setAmount] = useState("")
  const [method, setMethod] = useState("cash")
  const [ref, setRef] = useState("")
  const [paidAt, setPaidAt] = useState(new Date().toISOString().slice(0, 10))
  if (d.loading) return <Loading />
  if (!d.data) return <ErrorNote message={d.error} />
  const inv = d.data.invoice as Row
  const remaining = inv.amount - inv.paid
  const refresh = () => { d.reload(); onChanged() }
  const pay = () => run(() => api(`/api/syndic/residences/${rid}/invoices/${id}/payments`, { method: "POST", body: { amount: amount || remaining / 100, method, reference: ref || undefined, paid_at: paidAt } }), () => { setAmount(""); setRef(""); refresh() })
  const voidPay = (pid: string) => ask({ message: t("syn.confirmVoid"), danger: true }).then((ok) => ok && run(() => api(`/api/syndic/residences/${rid}/payments/${pid}`, { method: "DELETE" }), refresh))
  const copyReceipt = (p: Row) => {
    const text = [`${t("syn.receipt")} ${p.receipt_number}`, `${t("syn.invoice")}: ${inv.number}`, `${t("syn.unit")}: ${inv.unit_number}`, `${t("syn.amount")}: ${money(p.amount, currency)}`, `${t("syn.method")}: ${t("pay." + p.method)}`, `${t("common.date")}: ${date(p.paid_at)}`].join("\n")
    navigator.clipboard?.writeText(text).catch(() => {})
  }
  return (
    <div className="space-y-3 border-t pt-3 text-sm">
      <div className="space-y-1">
        {(d.data.lines as Row[]).map((l, i) => <div key={i} className="flex justify-between"><span>{l.label}</span><span>{money(l.amount, currency)}</span></div>)}
        <div className="flex justify-between border-t pt-1 font-semibold"><span>{t("syn.total")}</span><span>{money(inv.amount, currency)}</span></div>
        <div className="flex justify-between"><span>{t("syn.paid")}</span><span>{money(inv.paid, currency)}</span></div>
        <div className="flex justify-between font-semibold"><span>{t("syn.remaining")}</span><span>{money(remaining, currency)}</span></div>
      </div>
      {(d.data.payments as Row[]).length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">{t("syn.payments")}</p>
          {(d.data.payments as Row[]).map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-2 rounded-md bg-muted/50 p-2">
              <div>
                <p className="font-medium">{money(p.amount, currency)} · {t("pay." + p.method)}</p>
                <p className="text-xs text-muted-foreground">{p.receipt_number} · {date(p.paid_at)}{p.reference ? ` · ${p.reference}` : ""}</p>
              </div>
              <div className="flex">
                <Button variant="ghost" size="icon" aria-label={t("syn.copyReceipt")} onClick={() => copyReceipt(p)}><Copy className="h-4 w-4" /></Button>
                {mgr && <Button variant="ghost" size="icon" aria-label={t("syn.voidPayment")} onClick={() => voidPay(p.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
              </div>
            </div>
          ))}
        </div>
      )}
      {mgr && (inv.status === "unpaid" || inv.status === "partial") && (
        <div className="space-y-2 rounded-md border p-3">
          <p className="font-medium">{t("syn.recordPayment")}</p>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t("syn.amount")}><input className={inputCls} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={(remaining / 100).toFixed(2)} /></Field>
            <Field label={t("syn.method")}><select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value)}>{METHODS.map((m) => <option key={m} value={m}>{t("pay." + m)}</option>)}</select></Field>
            <Field label={t("syn.reference")}><input className={inputCls} value={ref} onChange={(e) => setRef(e.target.value)} /></Field>
            <Field label={t("common.date")}><input className={inputCls} type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} /></Field>
          </div>
          <ErrorNote message={err} />
          <Button className="w-full" disabled={busy} onClick={pay}>{t("syn.record")}</Button>
        </div>
      )}
      {!mgr && <ErrorNote message={err} />}
    </div>
  )
}

export function InvoicesTab({ rid, role, title, currency }: TabProps) {
  const { t, money, date } = useI18n()
  const mgr = role === "manager"
  const pay = perms(role, title).money
  const [status, setStatus] = useState("active")
  const [building, setBuilding] = useState("")
  const [q, setQ] = useState("")
  const [term, setTerm] = useState("")
  const [open, setOpen] = useState<string | null>(null)
  const [extra, setExtra] = useState<Row[]>([])
  const [more, setMore] = useState<{ next: number } | null>(null)
  const { busy, err, run } = useBusy()
  const blds = useLoad(() => api<{ buildings: Row[] }>(`/api/syndic/residences/${rid}/buildings`), [rid])
  const base = `status=${status}&building=${building}&q=${encodeURIComponent(term)}`
  const inv = useLoad(() => api<{ invoices: Row[]; more: boolean; next: number }>(`/api/syndic/residences/${rid}/invoices?${base}`).then((d) => { setExtra([]); setMore(d.more ? { next: d.next } : null); return d }), [rid, status, building, term])
  const list = [...(inv.data?.invoices ?? []), ...extra]
  const loadMore = () => run(async () => {
    const d = await api<{ invoices: Row[]; more: boolean; next: number }>(`/api/syndic/residences/${rid}/invoices?${base}&offset=${more!.next}`)
    setExtra((e) => [...e, ...d.invoices]); setMore(d.more ? { next: d.next } : null)
  })
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value)} aria-label={t("syn.allStatuses")}>
          <option value="active">{t("syn.statusActive")}</option>
          <option value="">{t("syn.allStatuses")}</option>
          {["unpaid", "partial", "paid", "cancelled"].map((s) => <option key={s} value={s}>{t("st." + s)}</option>)}
        </select>
        {mgr && (blds.data?.buildings.length ?? 0) > 0 && (
          <select className={inputCls} value={building} onChange={(e) => setBuilding(e.target.value)} aria-label={t("lot.allBuildings")}>
            <option value="">{t("lot.allBuildings")}</option>
            <option value="none">{t("lot.noBuilding")}</option>
            {(blds.data?.buildings ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}
      </div>
      {mgr && (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setTerm(q.trim()) }}>
          <input className={inputCls} value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value) setTerm("") }} placeholder={t("syn.searchInvoice")} aria-label={t("syn.searchInvoice")} />
          <Button type="submit" variant="outline" className="shrink-0">{t("syn.search")}</Button>
        </form>
      )}
      {inv.loading && list.length === 0 ? <Loading /> : inv.error ? <ErrorNote message={inv.error} /> : list.length === 0 ? <Empty text={term || building || (status && status !== "active") ? t("syn.noInvoiceMatch") : t("syn.noInvoices")} /> : (
        <>
          {list.map((i) => (
            <Card key={i.id}>
              <CardContent className="p-3">
                <button type="button" className="flex w-full items-center justify-between gap-2 text-start" onClick={() => setOpen(open === i.id ? null : i.id)}>
                  <div className="min-w-0">
                    <p className="font-semibold">{i.number}</p>
                    <p className="truncate text-xs text-muted-foreground">{t("syn.unit")} {i.unit_number}{mgr && i.owner_name ? ` · ${i.owner_name}` : ""} · {i.call_title} · {t("syn.dueOn", { d: date(i.due_date) })}</p>
                  </div>
                  <div className="shrink-0 text-end">
                    <p className="font-semibold">{money(i.amount - i.paid, currency)}</p>
                    <StatusBadge status={i.status} />
                  </div>
                </button>
                {open === i.id && <div className="mt-3"><InvoiceDetail rid={rid} id={i.id} mgr={pay} currency={currency} onChanged={inv.reload} /></div>}
              </CardContent>
            </Card>
          ))}
          <ErrorNote message={err} />
          {more && <Button variant="outline" className="w-full" disabled={busy} onClick={loadMore}>{t("syn.loadMore")}</Button>}
        </>
      )}
    </div>
  )
}
