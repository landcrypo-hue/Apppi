"use client"

import { useState } from "react"
import { FileText, Send, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { DocViewer } from "@/components/doc-viewer"
import { useConfirm } from "@/components/confirm-dialog"
import { useI18n } from "@/contexts/i18n-context"
import { api } from "@/lib/api-client"
import { buildDocPdf, type DocBlock } from "@/lib/meeting-pdf"
import { ErrorNote, Field, inputCls, useBusy, type Row } from "./common"

interface Point { title: string; decision: string; for: string; against: string; abstain: string }
const blankMinutes = { present: "", represented: "", total: "", chair: "", secretary: "", notes: "" }
const agendaLines = (a: string | null) => String(a ?? "").split("\n").map((l) => l.replace(/^\s*(\d+[.)-]|[-•*])\s*/, "").trim()).filter(Boolean)

export function MeetingCard({ rid, m, resName, edit, onChanged, onDelete }: { rid: string; m: Row; resName: string; edit: boolean; onChanged: () => void; onDelete: () => void }) {
  const { t, date, dir } = useI18n()
  const ask = useConfirm()
  const { busy, err, run } = useBusy()
  const [doc, setDoc] = useState<{ title: string; bytes: Uint8Array } | null>(null)
  const [note, setNote] = useState("")
  const [open, setOpen] = useState(false)
  const minutes = m.minutes ? (JSON.parse(m.minutes) as Row) : null
  const [f, setF] = useState(() => ({ ...blankMinutes, ...(minutes ? { present: String(minutes.present), represented: String(minutes.represented), total: String(minutes.total), chair: minutes.chair, secretary: minutes.secretary, notes: minutes.notes } : {}) }))
  const [pts, setPts] = useState<Point[]>(() =>
    minutes ? (minutes.points as Row[]).map((p) => ({ title: p.title, decision: p.decision, for: String(p.for), against: String(p.against), abstain: String(p.abstain) })) : agendaLines(m.agenda).map((x) => ({ title: x, decision: "", for: "", against: "", abstain: "" })),
  )
  const when = `${date(String(m.held_at).slice(0, 10))} · ${String(m.held_at).slice(11, 16)}`
  const footer = t("mt.footer")

  const convocationPdf = () =>
    run(async () => {
      const items = agendaLines(m.agenda)
      const blocks: DocBlock[] = [
        { t: "title", text: t("mt.convTitle") },
        { t: "sub", text: resName },
        { t: "space", h: 20 },
        { t: "p", text: t("mt.convIntro", { res: resName, title: m.title }) },
        { t: "kv", k: t("common.date"), v: date(String(m.held_at).slice(0, 10)) },
        { t: "kv", k: t("mt.time"), v: String(m.held_at).slice(11, 16) },
        ...(m.location ? ([{ t: "kv", k: t("syn.location"), v: m.location }] as DocBlock[]) : []),
        { t: "h", text: t("syn.agenda") },
        ...(items.length ? items.map((x, i): DocBlock => ({ t: "item", n: `${i + 1}.`, text: x })) : ([{ t: "p", text: t("mt.noAgenda") }] as DocBlock[])),
        { t: "space", h: 10 },
        { t: "p", text: t("mt.proxy") },
        { t: "p", text: t("mt.legalNote") },
        { t: "space", h: 20 },
        { t: "sign", left: t("mt.signSyndic"), right: t("mt.stamp") },
      ]
      setDoc({ title: `${t("mt.convTitle")} · ${m.title}`, bytes: await buildDocPdf(blocks, footer, t("rep.page"), dir === "rtl") })
    })

  const send = async () => {
    if (!(await ask({ message: t("mt.sendConfirm") }))) return
    setNote("")
    run(async () => { const r = await api<{ sent: number }>(`/api/syndic/residences/${rid}/meetings/${m.id}/convoke`, { method: "POST", body: {} }); setNote(t("mt.sent", { n: r.sent })); onChanged() })
  }

  const saveMinutes = () =>
    run(
      () => api(`/api/syndic/residences/${rid}/meetings/${m.id}/minutes`, { method: "POST", body: { ...f, points: pts.filter((p) => p.title.trim()) } }),
      () => { setOpen(false); onChanged() },
    )

  const minutesPdf = () =>
    run(async () => {
      const mm = minutes!
      const blocks: DocBlock[] = [
        { t: "title", text: t("mt.pvTitle") },
        { t: "sub", text: `${resName} · ${m.title}` },
        { t: "kv", k: t("common.date"), v: when },
        ...(m.location ? ([{ t: "kv", k: t("syn.location"), v: m.location }] as DocBlock[]) : []),
        { t: "h", text: t("mt.attendance") },
        { t: "kv", k: t("mt.present"), v: String(mm.present) },
        { t: "kv", k: t("mt.represented"), v: String(mm.represented) },
        { t: "kv", k: t("mt.total"), v: String(mm.total) },
        ...(mm.chair ? ([{ t: "kv", k: t("mt.chair"), v: mm.chair }] as DocBlock[]) : []),
        ...(mm.secretary ? ([{ t: "kv", k: t("mt.secretary"), v: mm.secretary }] as DocBlock[]) : []),
        { t: "h", text: t("mt.decisions") },
        ...(mm.points as Row[]).map((p, i): DocBlock => ({ t: "item", n: `${i + 1}.`, text: p.title, note: [p.decision, p.for + p.against + p.abstain > 0 ? t("mt.votes", { f: p.for, a: p.against, b: p.abstain }) : ""].filter(Boolean).join("\n") })),
        ...(mm.notes ? ([{ t: "h", text: t("syn.notes") }, { t: "p", text: mm.notes }] as DocBlock[]) : []),
        { t: "space", h: 30 },
        { t: "sign", left: t("mt.signChair"), right: t("mt.signSecretary") },
      ]
      setDoc({ title: `${t("mt.pvTitle")} · ${m.title}`, bytes: await buildDocPdf(blocks, t("mt.pvFooter"), t("rep.page"), dir === "rtl") })
    })

  const num = (k: keyof typeof blankMinutes) => <input className={inputCls + " h-9"} inputMode="numeric" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value.replace(/[^0-9]/g, "") })} />
  const setPt = (i: number, patch: Partial<Point>) => setPts(pts.map((p, j) => (j === i ? { ...p, ...patch } : p)))

  return (
    <Card>
      <CardContent className="space-y-3 p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-semibold">{m.title}</p>
            <p className="text-xs text-muted-foreground">{[when, m.location].filter(Boolean).join(" · ")}</p>
            {m.agenda && <p className="mt-1 whitespace-pre-line text-sm">{m.agenda}</p>}
            {m.convoked_at && <p className="mt-1 text-xs text-muted-foreground">{t("mt.noticeSent", { d: date(String(m.convoked_at).slice(0, 10)) })}</p>}
          </div>
          {edit && <Button variant="ghost" size="icon" onClick={onDelete} aria-label={t("common.delete")}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" className="gap-1" disabled={busy} onClick={convocationPdf}><FileText className="h-4 w-4" />{t("mt.convPdf")}</Button>
          {edit && <Button size="sm" variant="outline" className="gap-1" disabled={busy} onClick={send}><Send className="h-4 w-4" />{t("mt.send")}</Button>}
          {edit && <Button size="sm" variant="outline" disabled={busy} onClick={() => setOpen(!open)}>{minutes ? t("mt.editPv") : t("mt.writePv")}</Button>}
          {minutes && <Button size="sm" variant="outline" className="gap-1" disabled={busy} onClick={minutesPdf}><FileText className="h-4 w-4" />{t("mt.pvPdf")}</Button>}
        </div>
        {note && <p className="text-xs text-green-700">{note}</p>}
        <ErrorNote message={err} />
        {edit && open && (
          <div className="space-y-3 rounded-md border p-3">
            <p className="text-xs text-muted-foreground">{t("mt.pvHint")}</p>
            <div className="grid grid-cols-3 gap-2">
              <Field label={t("mt.present")}>{num("present")}</Field>
              <Field label={t("mt.represented")}>{num("represented")}</Field>
              <Field label={t("mt.total")}>{num("total")}</Field>
            </div>
            {(() => {
              const pr = (Number(f.present) || 0) + (Number(f.represented) || 0)
              const tot = Number(f.total) || 0
              return tot > 0 && pr > tot ? <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">{t("mt.warnTotal", { p: pr, t: tot })}</p> : null
            })()}
            <Field label={t("mt.chair")}><input className={inputCls + " h-9"} value={f.chair} maxLength={120} onChange={(e) => setF({ ...f, chair: e.target.value })} /></Field>
            <Field label={t("mt.secretary")}><input className={inputCls + " h-9"} value={f.secretary} maxLength={120} onChange={(e) => setF({ ...f, secretary: e.target.value })} /></Field>
            <h4 className="text-sm font-semibold">{t("mt.decisions")}</h4>
            {pts.map((p, i) => (
              <div key={i} className="space-y-2 rounded-md bg-muted/40 p-2">
                <input className={inputCls + " h-9"} placeholder={t("mt.pointTitle")} value={p.title} maxLength={200} onChange={(e) => setPt(i, { title: e.target.value })} />
                <input className={inputCls + " h-9"} placeholder={t("mt.decision")} value={p.decision} maxLength={600} onChange={(e) => setPt(i, { decision: e.target.value })} />
                <div className="grid grid-cols-3 gap-2">
                  {(["for", "against", "abstain"] as const).map((k) => (
                    <input key={k} className={inputCls + " h-9"} inputMode="numeric" placeholder={t("mt." + k)} value={p[k]} onChange={(e) => setPt(i, { [k]: e.target.value.replace(/[^0-9]/g, "") } as Partial<Point>)} />
                  ))}
                </div>
                {(() => {
                  const pr = (Number(f.present) || 0) + (Number(f.represented) || 0)
                  const v = (Number(p.for) || 0) + (Number(p.against) || 0) + (Number(p.abstain) || 0)
                  return pr > 0 && v > pr ? <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">{t("mt.warnVotes", { v, p: pr })}</p> : null
                })()}
                <Button size="sm" variant="ghost" onClick={() => setPts(pts.filter((_, j) => j !== i))}>{t("common.delete")}</Button>
              </div>
            ))}
            {pts.length < 40 && <Button size="sm" variant="outline" onClick={() => setPts([...pts, { title: "", decision: "", for: "", against: "", abstain: "" }])}>{t("mt.addPoint")}</Button>}
            <Field label={t("syn.notes")}><textarea className={inputCls} rows={3} maxLength={3000} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
            <Button className="w-full" disabled={busy} onClick={saveMinutes}>{t("common.save")}</Button>
          </div>
        )}
      </CardContent>
      {doc && <DocViewer title={doc.title} mime="application/pdf" bytes={doc.bytes} onClose={() => setDoc(null)} />}
    </Card>
  )
}
