"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeft, MessageCircle, Phone } from "lucide-react"
import { Header } from "@/components/header"
import { BottomNav } from "@/components/bottom-nav"
import { RequireAuth } from "@/components/require-auth"
import { cardCls } from "@/components/pros/common"
import { Empty, ErrorNote, Loading, inputCls, useBusy, useLoad, type Row } from "@/components/syndic/common"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/contexts/i18n-context"
import { api } from "@/lib/api-client"

function Incoming({ r, onDone }: { r: Row; onDone: () => void }) {
  const { t, date } = useI18n()
  const { busy, err, run } = useBusy()
  const [reply, setReply] = useState("")
  const answer = (action: "accept" | "decline") => run(() => api(`/api/pros/requests/${r.id}/respond`, { method: "POST", body: { action, reply: reply || undefined } }), onDone)
  return (
    <div className={`${cardCls} space-y-2 p-4`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">{t("pro.req.from", { name: r.client_username || "—" })}</p>
          <p className="text-xs text-muted-foreground">{date(r.created_at)}{r.offer_title ? ` · ${r.offer_title}` : ""}</p>
        </div>
        <Badge variant={r.status === "pending" ? "default" : "secondary"}>{t("pro.st." + r.status)}</Badge>
      </div>
      <p className="whitespace-pre-wrap text-sm">{r.message}</p>
      {r.status !== "pending" && r.reply && <p className="text-xs text-muted-foreground">{t("pro.replyOf")} : {r.reply}</p>}
      {r.status === "pending" && (
        <>
          <textarea className={inputCls} rows={2} maxLength={300} placeholder={t("pro.req.replyPh")} value={reply} onChange={(e) => setReply(e.target.value)} />
          <ErrorNote message={err} />
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" disabled={busy} onClick={() => answer("decline")}>{t("pro.req.decline")}</Button>
            <Button disabled={busy} onClick={() => answer("accept")}>{t("pro.req.accept")}</Button>
          </div>
          <p className="text-[11px] text-muted-foreground">{t("pro.req.acceptHint")}</p>
        </>
      )}
    </div>
  )
}

function Outgoing({ r, onDone }: { r: Row; onDone: () => void }) {
  const router = useRouter()
  const { t, date } = useI18n()
  const { busy, err, run } = useBusy()
  const wa = r.whatsapp ? String(r.whatsapp).replace(/\D/g, "") : ""
  return (
    <div className={`${cardCls} space-y-2 p-4`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-medium">{r.display_name || "—"}</p>
          <p className="text-xs text-muted-foreground">{date(r.created_at)}{r.offer_title ? ` · ${r.offer_title}` : ""}</p>
        </div>
        <Badge variant={r.status === "pending" || r.status === "accepted" ? "default" : "secondary"}>{t("pro.st." + r.status)}</Badge>
      </div>
      <p className="whitespace-pre-wrap text-sm">{r.message}</p>
      {r.reply && <p className="text-xs text-muted-foreground">{t("pro.replyOf")} : {r.reply}</p>}
      {r.status === "accepted" && (r.phone || wa) && (
        <div className="grid grid-cols-2 gap-2">
          {r.phone && <Button asChild variant="outline" className="gap-2"><a href={`tel:${String(r.phone).replace(/\s/g, "")}`}><Phone className="h-4 w-4" /> {t("pro.call")}</a></Button>}
          {wa && <Button asChild variant="outline" className="gap-2"><a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-4 w-4" /> WhatsApp</a></Button>}
        </div>
      )}
      <ErrorNote message={err} />
      <div className="flex flex-wrap gap-2">
        {r.pid && <Button size="sm" variant="ghost" onClick={() => router.push(`/services/pros/${r.pid}`)}>{t("pro.req.view")}</Button>}
        {r.status === "pending" && <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => api(`/api/pros/requests/${r.id}/cancel`, { method: "POST" }), onDone)}>{t("pro.req.cancel")}</Button>}
      </div>
    </div>
  )
}

function Requests() {
  const router = useRouter()
  const { t } = useI18n()
  const [box, setBox] = useState<"in" | "out">("in")
  useEffect(() => {
    try {
      if (new URLSearchParams(window.location.search).get("box") === "out") setBox("out")
    } catch {}
  }, [])
  const d = useLoad(() => api<{ requests: Row[] }>(`/api/pros/requests?box=${box}`), [box])
  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" className="gap-1 px-0" onClick={() => router.push("/services/pros")}>
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" /> {t("pro.back")}
      </Button>
      <h1 className="text-xl font-bold">{t("pro.requests")}</h1>
      <div className="grid grid-cols-2 gap-2">
        <Button variant={box === "in" ? "default" : "outline"} onClick={() => setBox("in")}>{t("pro.req.in")}</Button>
        <Button variant={box === "out" ? "default" : "outline"} onClick={() => setBox("out")}>{t("pro.req.out")}</Button>
      </div>
      <ErrorNote message={d.error} />
      {d.loading && !d.data ? (
        <Loading />
      ) : !d.data || d.data.requests.length === 0 ? (
        <Empty text={box === "in" ? t("pro.req.emptyIn") : t("pro.req.emptyOut")} />
      ) : (
        d.data.requests.map((r) => (box === "in" ? <Incoming key={r.id} r={r} onDone={d.reload} /> : <Outgoing key={r.id} r={r} onDone={d.reload} />))
      )}
    </div>
  )
}

export default function ProRequestsPage() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container px-4 pb-24 pt-6">
        <RequireAuth>
          <Requests />
        </RequireAuth>
      </main>
      <BottomNav />
    </div>
  )
}
