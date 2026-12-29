"use client"

import { ServiceHeader } from "@/components/service-header"
import { useEffect, useState } from "react"
import { ArrowLeft, FileText, Loader2 } from "lucide-react"
import { Header } from "@/components/header"
import { BottomNav } from "@/components/bottom-nav"
import { RequireAuth } from "@/components/require-auth"
import { DocViewer } from "@/components/doc-viewer"
import { useConfirm } from "@/components/confirm-dialog"
import { ErrorNote, Field, Loading, inputCls, useLoad } from "@/components/syndic/common"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useI18n } from "@/contexts/i18n-context"
import { api } from "@/lib/api-client"
import { createPiPayment } from "@/lib/pi-sdk"
import { KIND_FIELDS, LETTER_KINDS, composeLetter, formatLetterDate, requiredMissing, type LetterKind } from "@/lib/letters"
import { buildLetterPdf } from "@/lib/letter-pdf"

const MEMO = "eservices_letter_sender"
const todayStr = () => new Date().toISOString().slice(0, 10)

export default function LettersPage() {
  const { t, lang, dir } = useI18n()
  const ask = useConfirm()
  const { data, error, loading, reload } = useLoad<{ letters: Array<{ number: string; kind: string; created_at: string }>; freeLeft: number; price: number }>(() => api("/api/letters"), [])
  const [kind, setKind] = useState<LetterKind | null>(null)
  const [f, setF] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [doc, setDoc] = useState<{ title: string; bytes: Uint8Array } | null>(null)

  useEffect(() => {
    try {
      const m = JSON.parse(localStorage.getItem(MEMO) || "{}")
      setF((x) => ({ date: todayStr(), ...m, ...x }))
    } catch {
      setF((x) => ({ date: todayStr(), ...x }))
    }
  }, [])
  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v }))

  const choose = (k: LetterKind) => { setKind(k); setErr("") }

  const generate = async () => {
    if (!kind) return
    setErr("")
    const missing = requiredMissing(kind, f)
    if (missing.length) return setErr(t("let.missing", { fields: missing.map((m) => t("let.f." + m)).join(", ") }))
    setBusy(true)
    try {
      let piId: string | undefined
      let nonce: string | undefined
      if ((data?.freeLeft ?? 0) <= 0) {
        const price = data?.price ?? 0.25
        if (!(await ask({ title: t("let.payTitle"), message: t("let.payMsg", { price }), confirmLabel: t("let.payGo", { price }) }))) return
        nonce = crypto.randomUUID()
        const res = await createPiPayment("letter", price, { serviceId: "letter", letterNonce: nonce })
        if (res.status !== "completed") return setErr(t("let.payCancelled"))
        piId = res.identifier
      }
      const r = await api<{ letter: { number: string } }>("/api/letters", { method: "POST", body: { kind, pi_payment_id: piId, nonce } })
      const text = composeLetter(kind, lang, { ...f, date: f.date })
      const view = {
        sender: f.sender, senderAddress: f.senderAddress || "", recipient: kind === "residence_cert" ? "" : f.recipient, recipientAddress: f.recipientAddress || "",
        place: f.city, dateText: formatLetterDate(f.date, lang), subject: text.subject, subjectLabel: t("let.subjectLabel"),
        paragraphs: text.paragraphs, closing: text.closing, signature: t("let.signature"), footer: t("let.footer", { n: r.letter.number }),
      }
      const bytes = await buildLetterPdf(view, dir === "rtl")
      try { localStorage.setItem(MEMO, JSON.stringify({ sender: f.sender, senderAddress: f.senderAddress, city: f.city })) } catch {}
      setDoc({ title: `${t("let.k." + kind)} ${r.letter.number}`, bytes })
      reload()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <RequireAuth>
      <div className="min-h-screen bg-background">
        <Header />
        <main className="container space-y-4 px-4 pb-24 pt-6">
          {kind && <Button variant="ghost" size="sm" onClick={() => setKind(null)}><ArrowLeft className="me-1 h-4 w-4 rtl:rotate-180" />{t("common.back")}</Button>}
          <ServiceHeader art="lettres" title={t("let.title")} subtitle={t("let.desc")} />
          <ErrorNote message={error} />
          {loading && !data ? <Loading /> : !kind ? (
            <>
              {data && (
                <p className="rounded-md bg-muted p-2 text-sm">
                  {data.freeLeft > 0 ? t("let.freeLeft", { n: data.freeLeft }) : t("let.paidInfo", { price: data.price })}
                </p>
              )}
              {LETTER_KINDS.map((k) => (
                <Card key={k} className="gap-0 py-0 cursor-pointer transition-colors hover:bg-accent/10" onClick={() => choose(k)}>
                  <CardContent className="flex items-center gap-3 p-4">
                    <FileText className="h-6 w-6 shrink-0 text-primary" />
                    <div className="min-w-0">
                      <p className="font-semibold">{t("let.k." + k)}</p>
                      <p className="text-xs text-muted-foreground">{t("let.k." + k + ".d")}</p>
                    </div>
                  </CardContent>
                </Card>
              ))}
              {data && data.letters.length > 0 && (
                <section className="space-y-1">
                  <h2 className="text-sm font-semibold">{t("let.history")}</h2>
                  {data.letters.slice(0, 8).map((x) => (
                    <p key={x.number} className="flex justify-between text-xs text-muted-foreground"><span>{x.number} · {t("let.k." + x.kind)}</span><span>{x.created_at.slice(0, 10)}</span></p>
                  ))}
                </section>
              )}
              <p className="text-xs text-muted-foreground">{t("let.disclaimer")}</p>
            </>
          ) : (
            <Card className="gap-0 py-0">
              <CardContent className="space-y-3 p-4">
                <h2 className="font-semibold">{t("let.k." + kind)}</h2>
                <Field label={t("let.f.sender")}><input className={inputCls} maxLength={100} value={f.sender ?? ""} onChange={(e) => set("sender", e.target.value)} /></Field>
                <Field label={t("let.f.senderAddress")}><input className={inputCls} maxLength={200} value={f.senderAddress ?? ""} onChange={(e) => set("senderAddress", e.target.value)} /></Field>
                {kind !== "residence_cert" && (
                  <>
                    <Field label={t("let.f.recipient")}><input className={inputCls} maxLength={100} value={f.recipient ?? ""} onChange={(e) => set("recipient", e.target.value)} /></Field>
                    <Field label={t("let.f.recipientAddress")}><input className={inputCls} maxLength={200} value={f.recipientAddress ?? ""} onChange={(e) => set("recipientAddress", e.target.value)} /></Field>
                  </>
                )}
                {KIND_FIELDS[kind].map((x) => (
                  <Field key={x.key} label={t("let.f." + x.key) + (x.optional ? ` (${t("common.optional")})` : "")}>
                    {x.type === "area" ? (
                      <textarea className={inputCls} rows={5} maxLength={1200} value={f[x.key] ?? ""} onChange={(e) => set(x.key, e.target.value)} />
                    ) : (
                      <input className={inputCls} type={x.type === "date" ? "date" : "text"} maxLength={200} value={f[x.key] ?? ""} onChange={(e) => set(x.key, e.target.value)} />
                    )}
                  </Field>
                ))}
                <Field label={t("let.f.city")}><input className={inputCls} maxLength={80} value={f.city ?? ""} onChange={(e) => set("city", e.target.value)} /></Field>
                <Field label={t("let.f.date")}><input className={inputCls} type="date" value={f.date ?? ""} onChange={(e) => set("date", e.target.value)} /></Field>
                <ErrorNote message={err} />
                <Button className="w-full" disabled={busy} onClick={generate}>{busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{t("let.make")}</Button>
              </CardContent>
            </Card>
          )}
        </main>
        <BottomNav />
        {doc && <DocViewer title={doc.title} mime="application/pdf" bytes={doc.bytes} onClose={() => setDoc(null)} />}
      </div>
    </RequireAuth>
  )
}
