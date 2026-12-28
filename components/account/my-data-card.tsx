"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Download, ShieldAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { DocViewer } from "@/components/doc-viewer"
import { useI18n } from "@/contexts/i18n-context"
import { usePiAuth } from "@/contexts/pi-auth-context"
import { api } from "@/lib/api-client"
import { saveFile, safeName } from "@/lib/file-out"
import { localizeNotification } from "@/lib/error-i18n"
import { buildTablePdf } from "@/lib/syndic-pdf"

type Row = Record<string, any>
const isPiBrowser = () => typeof window !== "undefined" && (typeof (window as any).Pi !== "undefined" || /PiBrowser/i.test(navigator.userAgent))
const PDF_ROWS_MAX = 400
const inputCls = "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"

const day = (v: unknown) => String(v ?? "").slice(0, 10)
const join = (...a: unknown[]) => a.filter((v) => v !== null && v !== undefined && v !== "").map(String).join(" · ").slice(0, 170)

export function MyDataCard() {
  const { t, dir, date, money } = useI18n()
  const { userData, logout } = usePiAuth()
  const router = useRouter()
  const [busy, setBusy] = useState("")
  const [msg, setMsg] = useState("")
  const [err, setErr] = useState("")
  const [doc, setDoc] = useState<{ title: string; mime: string; bytes: Uint8Array } | null>(null)
  const [check, setCheck] = useState<{ blockers: Array<{ id: string; name: string; reason: string }>; will_delete_residences: number } | null>(null)
  const [confirm, setConfirm] = useState("")
  const username = userData?.username ?? ""

  const load = async () => {
    const r = await api<{ export: Row }>("/api/account/export")
    return r.export
  }
  const exportJson = async () => {
    setBusy("json"); setErr(""); setMsg("")
    try {
      const data = await load()
      const r = await saveFile(new TextEncoder().encode(JSON.stringify(data, null, 2)), safeName("eservices-mes-donnees", "json"), "application/json")
      setMsg(r === "shared" ? t("doc.shared") : r === "downloaded" ? t("doc.downloadStarted") : "")
    } catch (e) { setErr((e as Error).message) } finally { setBusy("") }
  }
  const exportPdf = async () => {
    setBusy("pdf"); setErr(""); setMsg("")
    try {
      const data = await load()
      const rows: Array<Record<string, string>> = []
      let total = 0
      // One readable line per record: no technical ids, amounts formatted, values in the user's language.
      const st = (v: unknown) => (v ? t("acc.v." + v) : "")
      const fmt: Record<string, (r: Row) => string> = {
        residences: (r) => join(r.residence, r.city, r.role === "manager" ? t("title." + (r.title ?? "treasurer")) : t("role." + r.role)),
        rental_properties: (r) => join(r.name, r.city, date(day(r.created_at))),
        rental_leases: (r) => join(r.tenant_name, money(Number(r.rent_cents), r.currency), r.tenant_phone, date(day(r.start_date))),
        rental_payments: (r) => join(r.period, (Number(r.amount_cents) / 100).toFixed(2), date(day(r.paid_at))),
        rental_expenses: (r) => join(date(day(r.spent_at)), money(Number(r.amount_cents), r.currency), r.note),
        rental_receipts: (r) => join(r.number, date(day(r.created_at))),
        letters: (r) => join(r.number, date(day(r.created_at))),
        procedures: (r) => join(r.title, st(r.status), r.due_date ? date(day(r.due_date)) : ""),
        documents_expiry: (r) => join(r.label, date(day(r.expires_on))),
        files: (r) => join(r.name, Math.max(1, Math.round(Number(r.size) / 1024)) + " Ko", date(day(r.created_at))),
        places: (r) => join(r.name, r.city, st(r.status)),
        tickets: (r) => join(r.subject, st(r.status), date(day(r.created_at))),
        notifications: (r) => { const n = localizeNotification(String(r.title), (r.body as string | null) ?? null); return join(n.title, n.body, date(day(r.created_at))) },
        payments: (r) => join(r.service_id, r.amount !== undefined ? Number(r.amount).toFixed(2) + " Pi" : "", r.status, date(day(r.created_at))),
        plans: (r) => join(r.plan, date(day(r.ends_at))),
      }
      for (const [k, list] of Object.entries<Row[]>(data.sections)) {
        total += list.length
        for (const r of list) if (rows.length < PDF_ROWS_MAX) rows.push({ cat: t("acc.s." + k), detail: (fmt[k] ?? ((x: Row) => join(...Object.values(x))))(r) })
      }
      const bytes = await buildTablePdf(
        {
          title: t("acc.pdfTitle"),
          subtitle: `${userData?.username ?? ""} · ${date(new Date().toISOString().slice(0, 10))} · ${total}${total > rows.length ? " — " + t("arr.pdfCap", { n: PDF_ROWS_MAX }) : ""}`,
          columns: [{ label: t("acc.cat"), key: "cat", w: 28 }, { label: t("acc.detail"), key: "detail", w: 72 }],
          rows,
          footer: t("acc.pdfFooter"),
          page: t("rep.page"),
        },
        dir === "rtl",
      )
      setDoc({ title: t("acc.pdfTitle"), mime: "application/pdf", bytes })
    } catch (e) { setErr((e as Error).message) } finally { setBusy("") }
  }
  const startDelete = async () => {
    setBusy("check"); setErr("")
    try { setCheck(await api("/api/account/delete-check")) } catch (e) { setErr((e as Error).message) } finally { setBusy("") }
  }
  const doDelete = async () => {
    setBusy("del"); setErr("")
    try {
      await api("/api/account/delete", { method: "POST", body: { confirm } })
      logout()
      router.push("/")
    } catch (e) { setErr((e as Error).message); setBusy("") }
  }

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="px-4 pb-2 pt-4"><CardTitle className="flex items-center gap-3 text-base"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary"><ShieldAlert className="h-[18px] w-[18px]" /></span>{t("acc.title")}</CardTitle></CardHeader>
      <CardContent className="space-y-3 px-4 pb-4">
        <p className="text-xs text-muted-foreground">{t("acc.exportHint")}</p>
        <Button variant="outline" className="w-full justify-center gap-2" disabled={!!busy} onClick={exportPdf}><Download className="h-4 w-4" />{t("acc.exportPdf")}</Button>
        {!isPiBrowser() && <Button variant="outline" className="w-full justify-center gap-2" disabled={!!busy} onClick={exportJson}><Download className="h-4 w-4" />{t("acc.exportJson")}</Button>}
        {isPiBrowser() && <p className="text-[11px] text-muted-foreground">{t("acc.noJsonPi")}</p>}
        {msg && <p className="text-xs text-muted-foreground">{msg}</p>}
        {err && <p className="text-sm text-destructive" role="alert">{err}</p>}
        <div className="space-y-2 border-t pt-3">
          {!check ? (
            <Button variant="ghost" className="w-full text-destructive" disabled={!!busy} onClick={startDelete}>{t("acc.delete")}</Button>
          ) : check.blockers.length > 0 ? (
            <div className="space-y-2 rounded-md border border-destructive/40 p-3">
              <p className="text-sm font-semibold">{t("acc.blocked")}</p>
              {check.blockers.map((b) => (
                <div key={b.id} className="space-y-1">
                  <p className="text-sm">{b.name} — <span className="text-xs text-muted-foreground">{t("acc.reason." + b.reason)}</span></p>
                  <Button size="sm" variant="outline" onClick={() => router.push(`/services/syndic/${b.id}`)}>{t("acc.openResidence")}</Button>
                </div>
              ))}
              <Button size="sm" variant="ghost" onClick={() => setCheck(null)}>{t("common.cancel")}</Button>
            </div>
          ) : (
            <div className="space-y-3 rounded-md border border-destructive/40 p-3">
              <p className="text-sm font-semibold text-destructive">{t("acc.deleteTitle")}</p>
              <p className="text-xs">{t("acc.deletes")}</p>
              <p className="text-xs text-muted-foreground">{t("acc.keeps")}</p>
              {check.will_delete_residences > 0 && <p className="text-xs font-medium">{t("acc.alsoResidences", { n: check.will_delete_residences })}</p>}
              <p className="text-xs">{t("acc.typeName", { name: username })}</p>
              <input className={inputCls} value={confirm} autoCapitalize="none" onChange={(e) => setConfirm(e.target.value)} placeholder={username} />
              <Button variant="destructive" className="h-auto w-full whitespace-normal" disabled={!!busy || confirm.trim().toLowerCase() !== username.toLowerCase() || !username} onClick={doDelete}>{t("acc.deleteConfirm")}</Button>
              <Button variant="outline" className="w-full" onClick={() => { setCheck(null); setConfirm("") }}>{t("common.cancel")}</Button>
            </div>
          )}
        </div>
      </CardContent>
      {doc && <DocViewer title={doc.title} mime={doc.mime} bytes={doc.bytes} onClose={() => setDoc(null)} />}
    </Card>
  )
}
