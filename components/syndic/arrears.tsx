"use client"

import { useState } from "react"
import { BellRing, Download, FileSpreadsheet, FileText, Loader2, MessageCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { DocViewer } from "@/components/doc-viewer"
import { ErrorNote, Empty, Loading, inputCls, perms, useBusy, useLoad, type Row, type TabProps } from "@/components/syndic/common"
import { useI18n } from "@/contexts/i18n-context"
import { api } from "@/lib/api-client"
import { toCsv, type CsvColumn } from "@/lib/csv"
import { saveFile, safeName } from "@/lib/file-out"
import { openExternal } from "@/lib/open-external"
import { syndicReminderText, whatsappUrl, type MsgLang } from "@/lib/reminder-message"
import { buildMonthlyReportPdf, buildTablePdf, type TableColumn } from "@/lib/syndic-pdf"

const isPiBrowser = () => typeof window !== "undefined" && (typeof (window as any).Pi !== "undefined" || /PiBrowser/i.test(navigator.userAgent))
const PDF_ROWS_MAX = 400
type Kind = "arrears" | "lots" | "invoices" | "payments" | "expenses" | "incomes"

export function ArrearsTab({ rid, role, title, currency }: TabProps) {
  const canRemind = perms(role, title).write
  const { t, money, lang, uiLang, dir, date } = useI18n()
  const [building, setBuilding] = useState("")
  const [minDays, setMinDays] = useState(0)
  const [scope, setScope] = useState<"overdue" | "upcoming">("overdue")
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7))
  const [msg, setMsg] = useState("")
  const [doc, setDoc] = useState<{ title: string; mime: string; bytes: Uint8Array } | null>(null)
  const [working, setWorking] = useState("")
  const { busy, err, run, setErr } = useBusy()
  const buildings = useLoad(() => api<{ buildings: Row[] }>(`/api/syndic/residences/${rid}/buildings`), [rid])
  const qs = `building=${building || ""}&min_days=${minDays}&scope=${scope}`
  const list = useLoad(() => api<Row>(`/api/syndic/residences/${rid}/arrears?${qs}`), [rid, building, minDays, scope])
  const info = useLoad(() => api<Row>(`/api/syndic/residences/${rid}`), [rid])
  const resName = String(info.data?.residence?.name ?? "")
  const arrears: Row[] = list.data?.arrears ?? []
  const up = (list.data?.upcoming ?? { total: 0, lots: 0, next_due: null }) as Row
  const isUp = scope === "upcoming"
  const mlang = (lang === "fr" || lang === "ar" ? lang : "en") as MsgLang
  const pi = isPiBrowser()

  const remind = () =>
    run(async () => {
      const r = await api<Row>(`/api/syndic/residences/${rid}/arrears/remind`, { method: "POST", body: { building: building || undefined, min_days: minDays } })
      setMsg(t("arr.remindDone", { sent: r.sent, skipped: r.skipped_recent, noacc: r.no_account }))
    })

  const wa = (r: Row) => {
    const text = syndicReminderText(mlang, { owner: r.owner_name || "", lot: r.number, residence: resName, amount: money(r.due, currency), days: r.days_late })
    openExternal(whatsappUrl(r.phone, text, currency))
  }

  const fetchAll = async (kind: Exclude<Kind, "arrears">): Promise<Row[]> => {
    const all: Row[] = []
    let off: number | null = 0
    while (off !== null && all.length < 50000) {
      const r: Row = await api<Row>(`/api/syndic/residences/${rid}/export?kind=${kind}&offset=${off}`)
      all.push(...(r.rows as Row[]))
      off = r.next
    }
    return all
  }

  const colsFor = (kind: Kind): Array<CsvColumn & { w: number }> => {
    const c = (key: string, w: number, money = false): CsvColumn & { w: number } => ({ key, label: t("col." + key), w, money })
    switch (kind) {
      case "lots": return [c("building", 2.6), c("lot", 2), c("floor", 1.6), c("kind", 2.8), c("surface", 2.4), c("tantiemes", 2.6), c("own_by_residence", 2.8), c("rent", 2.6, true), c("owner", 3.6), c("phone", 2.6), c("occupant", 2.6)]
      case "invoices": return [c("invoice", 2.5), c("call", 3), c("building", 2), c("lot", 1.5), c("owner", 3), c("amount", 2, true), c("paid", 2, true), c("balance", 2, true), c("status", 1.5), c("due_date", 2)]
      case "payments": return [c("receipt", 2.5), c("paid_at", 2), c("invoice", 2.5), c("building", 2), c("lot", 1.5), c("amount", 2, true), c("method", 1.5), c("reference", 3)]
      case "expenses": return [c("spent_at", 2), c("category", 2.5), c("label", 5), c("supplier", 3), c("amount", 2, true)]
      case "incomes": return [c("received_at", 2), c("label", 5), c("period", 1.5), c("amount", 2, true)]
      default: return [c("building", 2), c("number", 1.5), c("owner_name", 4), c("phone", 2.5), c("invoices", 2), c("due", 2.4, true), c("oldest_due", 2.6), c("days_late", 2.2)]
    }
  }

  const prep = async (kind: Kind): Promise<Row[]> => {
    const rows = kind === "arrears" ? ((await api<Row>(`/api/syndic/residences/${rid}/arrears?building=${building || ""}&min_days=${minDays}&scope=overdue`)).arrears as Row[]) : await fetchAll(kind)
    return rows.map((r) => {
      const o: Row = { ...r }
      if (kind === "lots") { o.kind = t("kind." + r.kind); o.own_by_residence = r.own_by_residence ? t("arr.yes") : "" }
      if (kind === "invoices" || kind === "payments") { if (r.status) o.status = t("st." + r.status); if (r.method) o.method = t("pay." + r.method) }
      if (kind === "expenses") o.category = t("cat." + r.category)
      return o
    })
  }

  const exportFile = (kind: Kind, format: "csv" | "pdf") =>
    run(async () => {
      setWorking(kind + format); setMsg("")
      try {
        const cols = colsFor(kind)
        const rows = await prep(kind)
        const slug = (resName || "residence").normalize("NFD").replace(/[^\x20-\x7E]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "residence"
        const name = `${slug}-${kind}`
        if (format === "csv") {
          const r = await saveFile(toCsv(rows, cols), safeName(name, "csv"), "text/csv")
          setMsg(r === "shared" ? t("doc.shared") : r === "downloaded" ? t("doc.downloadStarted") : "")
          return
        }
        const capped = rows.slice(0, PDF_ROWS_MAX)
        const money2 = (v: unknown) => (typeof v === "number" ? money(v, currency) : String(v ?? ""))
        const tcols: TableColumn[] = cols.map((c) => ({ label: c.label, key: c.key, w: c.w, end: !!c.money }))
        const view = capped.map((r) => Object.fromEntries(cols.map((c) => [c.key, c.money ? money2(r[c.key]) : String(r[c.key] ?? "")])))
        const total = kind === "arrears" ? `${t("arr.total")}: ${money(rows.reduce((a, r) => a + Number(r.due), 0), currency)}` : undefined
        const bytes = await buildTablePdf({ title: `${t("arr.f." + kind)} · ${resName}`, subtitle: `${date(new Date().toISOString().slice(0, 10))} · ${rows.length}${rows.length > capped.length ? " — " + t("arr.pdfCap", { n: PDF_ROWS_MAX }) : ""}`, columns: tcols, rows: view, footer: t("arr.footer"), page: t("rep.page"), totalLine: total }, dir === "rtl")
        setDoc({ title: `${t("arr.f." + kind)} · ${resName}`, mime: "application/pdf", bytes })
      } finally { setWorking("") }
    })

  const makeReport = () =>
    run(async () => {
      setWorking("report"); setMsg("")
      try {
        const r = await api<Row>(`/api/syndic/residences/${rid}/report?month=${month}`)
        const m = (n: number) => money(n, currency)
        const monthLabel = new Date(`${month}-01T00:00:00Z`).toLocaleDateString(uiLang === "ar" ? "ar" : uiLang, { month: "long", year: "numeric", timeZone: "UTC" })
        const bytes = await buildMonthlyReportPdf(
          {
            residence: r.residence, monthLabel, generatedOn: date(new Date().toISOString().slice(0, 10)), lots: r.lots,
            invoiced: m(r.invoiced), collected: m(r.collected), expenses: m(r.expenses), otherIncome: m(r.other_income), net: m(r.net), netNeg: r.net < 0, overdue: m(r.overdue_total),
            buildings: (r.buildings as Row[]).map((b) => ({ name: b.building, lots: String(b.lots), invoiced: m(b.invoiced), collected: m(b.collected), overdue: m(b.overdue) })),
            categories: (r.categories as Row[]).map((k) => ({ label: t("cat." + k.category), amount: m(k.amount) })),
            debtors: (r.top_debtors as Row[]).map((d) => ({ lot: [d.building, d.number].filter(Boolean).join(" · "), owner: d.owner, due: m(d.due), days: String(d.days_late) })),
          },
          { title: t("rep.title"), invoiced: t("rep.invoiced"), collected: t("rep.collected"), expenses: t("rep.expenses"), otherIncome: t("rep.otherIncome"), net: t("rep.net"), overdue: t("rep.overdue"), byBuilding: t("rep.byBuilding"), building: t("col.building"), lots: t("rep.lots"), categories: t("rep.categories"), debtors: t("rep.debtors"), lot: t("col.lot"), owner: t("col.owner"), late: t("rep.late"), none: t("rep.none"), footer: t("rep.footer"), generated: t("stm.generated"), days: t("rep.days"), total: t("arr.total") },
          dir === "rtl",
        )
        setDoc({ title: `${t("rep.title")} ${month} ${resName}`, mime: "application/pdf", bytes })
      } finally { setWorking("") }
    })

  const exportBtn = (kind: Kind) => (
    <div key={kind} className="flex items-center justify-between gap-2 rounded-md border p-2">
      <span className="min-w-0 truncate text-sm">{t("arr.f." + kind)}</span>
      <div className="flex shrink-0 gap-1">
        <Button size="sm" variant="outline" className="gap-1" disabled={busy} onClick={() => exportFile(kind, "pdf")}>
          {working === kind + "pdf" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}PDF
        </Button>
        {!pi && (
          <Button size="sm" variant="outline" className="gap-1" disabled={busy} onClick={() => exportFile(kind, "csv")}>
            {working === kind + "csv" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}Excel
          </Button>
        )}
      </div>
    </div>
  )

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold">{t("arr.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("arr.sub")}</p>
      </div>
      <ErrorNote message={err || list.error} />

      <div className="grid grid-cols-2 gap-2">
        <select className={inputCls} value={building} onChange={(e) => setBuilding(e.target.value)} aria-label={t("arr.building")}>
          <option value="">{t("arr.allBuildings")}</option>
          <option value="none">{t("lot.noBuilding")}</option>
          {(buildings.data?.buildings ?? []).map((b: Row) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <select className={inputCls} disabled={isUp} value={minDays} onChange={(e) => setMinDays(Number(e.target.value))} aria-label={t("arr.minDays")}>
          <option value={0}>{t("arr.anyLate")}</option>
          {[30, 60, 90].map((n) => <option key={n} value={n}>{t("arr.daysPlus", { n })}</option>)}
        </select>
      </div>

      {list.loading && !list.data ? <Loading /> : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setScope("overdue")} className={`rounded-xl border p-3 text-start ${!isUp ? "ring-2 ring-destructive" : ""}`} aria-pressed={!isUp}>
              <p className="text-xs text-muted-foreground">{t("arr.total")}</p>
              <p className="text-xl font-bold tabular-nums text-destructive">{money(isUp ? 0 : list.data?.total ?? 0, currency)}</p>
              <p className="text-xs text-muted-foreground">{isUp ? t("arr.tapSee") : t("arr.lotsLate", { n: list.data?.lots ?? 0 })}</p>
            </button>
            <button type="button" onClick={() => setScope("upcoming")} className={`rounded-xl border p-3 text-start ${isUp ? "ring-2 ring-primary" : ""}`} aria-pressed={isUp}>
              <p className="text-xs text-muted-foreground">{t("arr.upcoming")}</p>
              <p className="text-xl font-bold tabular-nums">{money(up.total, currency)}</p>
              <p className="text-xs text-muted-foreground">{up.lots > 0 ? t("arr.upcomingSub", { n: up.lots, d: date(up.next_due) }) : t("arr.upcomingNone")}</p>
            </button>
          </div>
          {isUp && <p className="rounded-md bg-muted p-2 text-xs">{t("arr.upcomingHelp")}</p>}

          {!isUp && (list.data?.by_building as Row[] | undefined)?.length ? (
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">{t("arr.byBuilding")}</p>
              {(list.data!.by_building as Row[]).slice(0, 30).map((b) => (
                <button key={b.building_id ?? "none"} type="button" className="flex w-full items-center justify-between gap-2 rounded-md border p-2 text-start text-sm" onClick={() => setBuilding(b.building_id ?? "none")}>
                  <span className="min-w-0 truncate font-medium">{b.building || t("lot.noBuilding")} <span className="text-xs text-muted-foreground">· {t("arr.lotsLate", { n: b.lots })}</span></span>
                  <span className="shrink-0 font-semibold tabular-nums text-destructive">{money(b.due, currency)}</span>
                </button>
              ))}
            </div>
          ) : null}

          {canRemind && arrears.length > 0 && !isUp && (
            <div className="space-y-2">
              <Button className="h-auto w-full gap-2 whitespace-normal py-2" disabled={busy} onClick={remind}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellRing className="h-4 w-4" />}{t("arr.remindAll")}
              </Button>
              <p className="text-[11px] text-muted-foreground">{t("arr.remindHint")}</p>
              {msg && <p className="rounded-md bg-muted p-2 text-sm">{msg}</p>}
            </div>
          )}

          {arrears.length === 0 ? (
            <div className="space-y-2 rounded-md border border-dashed p-5 text-center text-sm text-muted-foreground">
              <p className="font-medium text-foreground">{!list.data?.has_invoices ? t("arr.noInvoicesTitle") : isUp ? t("arr.upcomingNone") : t("arr.none")}</p>
              {!list.data?.has_invoices ? <p>{t("arr.noInvoicesHelp")}</p> : !isUp && up.lots > 0 ? <p>{t("arr.noneButUpcoming", { n: up.lots, d: date(up.next_due) })}</p> : null}
            </div>
          ) : (
            <div className="divide-y rounded-md border">
              {arrears.slice(0, 200).map((r) => (
                <div key={r.unit_id} className="flex items-center justify-between gap-2 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{[r.building_name, r.number].filter(Boolean).join(" · ")}</p>
                    <p className="truncate text-xs text-muted-foreground">{r.owner_name || t("arr.noOwner")} · {isUp ? (r.days_late >= 0 ? t("arr.dueToday") : t("arr.dueIn", { n: -r.days_late })) : t("arr.late", { n: r.days_late })} · {t("arr.invoices", { n: r.invoices })}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className={`text-sm font-semibold tabular-nums ${isUp ? "" : "text-destructive"}`}>{money(r.due, currency)}</span>
                    {r.phone && !isUp && <Button size="icon" variant="ghost" aria-label="WhatsApp" onClick={() => wa(r)}><MessageCircle className="h-4 w-4 text-green-600" /></Button>}
                  </div>
                </div>
              ))}
              {arrears.length > 200 && <p className="p-2 text-center text-xs text-muted-foreground">{t("arr.more", { n: arrears.length - 200 })}</p>}
            </div>
          )}
          {list.data?.truncated && <p className="text-xs text-muted-foreground">{t("arr.truncated")}</p>}
        </>
      )}

      <Card><CardContent className="space-y-3 p-4">
        <p className="font-semibold">{t("rep.cardTitle")}</p>
        <p className="text-xs text-muted-foreground">{t("rep.cardHint")}</p>
        <div className="flex gap-2">
          <input type="month" className={inputCls} value={month} max={new Date().toISOString().slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label={t("rep.month")} />
          <Button className="shrink-0 gap-1" disabled={busy} onClick={makeReport}>
            {working === "report" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}PDF
          </Button>
        </div>
      </CardContent></Card>

      <Card><CardContent className="space-y-2 p-4">
        <p className="font-semibold">{t("arr.exportTitle")}</p>
        <p className="text-xs text-muted-foreground">{t("arr.exportHint", { n: PDF_ROWS_MAX })}</p>
        {pi && <p className="rounded-md bg-muted p-2 text-xs">{t("arr.excelPi")}</p>}
        {(["arrears", "lots", "invoices", "payments", "expenses", "incomes"] as Kind[]).map(exportBtn)}
      </CardContent></Card>

      {doc && <DocViewer title={doc.title} mime={doc.mime} bytes={doc.bytes} onClose={() => setDoc(null)} />}
    </div>
  )
}
