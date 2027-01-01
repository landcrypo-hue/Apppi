"use client"

import { ServiceHeader } from "@/components/service-header"
import { useState } from "react"
import { ArrowLeft, Building2, ChevronDown, ChevronRight, CreditCard, FileText, HelpCircle, Send, Ticket, User, Wrench, type LucideIcon } from "lucide-react"
import { Header } from "@/components/header"
import { BottomNav } from "@/components/bottom-nav"
import { RequireAuth } from "@/components/require-auth"
import { ErrorNote, Field, Loading, inputCls, useBusy, useLoad, type Row } from "@/components/syndic/common"
import { ACCENT, Chip, toneOf } from "@/components/status-chip"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useI18n } from "@/contexts/i18n-context"
import { api } from "@/lib/api-client"

const CATS = ["account", "payment", "syndic", "documents", "technical", "other"]
const CAT_ICON: Record<string, LucideIcon> = { account: User, payment: CreditCard, syndic: Building2, documents: FileText, technical: Wrench, other: HelpCircle }

function StatusChip({ status }: { status: string }) {
  const { t } = useI18n()
  return <Chip tone={toneOf(status)}>{t("sup.status." + status)}</Chip>
}

function Thread({ id, onBack }: { id: string; onBack: () => void }) {
  const { t, date } = useI18n()
  const d = useLoad(() => api<{ ticket: Row; messages: Row[]; staff: boolean; mine: boolean }>(`/api/support/tickets/${id}`), [id])
  const { busy, err, run } = useBusy()
  const [text, setText] = useState("")
  if (d.loading && !d.data) return <Loading />
  if (!d.data) return <ErrorNote message={d.error} />
  const { ticket, messages } = d.data
  const closed = ticket.status === "closed"
  const send = () => run(() => api(`/api/support/tickets/${id}/messages`, { method: "POST", body: { body: text } }), () => (setText(""), d.reload()))
  const act = (what: "close" | "reopen") => run(() => api(`/api/support/tickets/${id}/${what}`, { method: "POST" }), d.reload)
  return (
    <div className="space-y-3">
      <Button variant="ghost" size="sm" onClick={onBack} className="gap-1 px-0">
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" /> {t("sup.back")}
      </Button>
      <Card className={`gap-0 border-s-4 py-0 ${ACCENT[toneOf(ticket.status)]}`}>
        <CardContent className="space-y-1.5 p-3.5">
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-base font-semibold leading-snug">{ticket.subject}</h2>
            <StatusChip status={ticket.status} />
          </div>
          <p className="text-xs text-muted-foreground">
            {t("sup.cat." + ticket.category)} · {date(ticket.created_at)}
            {d.data.staff && ticket.username ? ` · @${ticket.username}` : ""}
          </p>
        </CardContent>
      </Card>
      {messages.map((m) => (
        <div key={m.id} className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 ${m.is_staff ? "me-auto rounded-ss-sm bg-primary/10" : "ms-auto rounded-se-sm border bg-card"}`}>
          <p className="text-[11px] font-medium text-muted-foreground">
            {m.is_staff ? t("sup.staff") : m.author_uid === ticket.uid ? t("sup.you") : ticket.username || t("sup.you")} · {date(m.created_at)}
          </p>
          <p className="mt-0.5 whitespace-pre-wrap text-sm">{m.body}</p>
        </div>
      ))}
      <ErrorNote message={err} />
      {closed ? (
        <div className="space-y-2">
          <p className="text-center text-sm text-muted-foreground">{t("sup.closedNote")}</p>
          {d.data.mine ? (
            <Button variant="outline" className="w-full" disabled={busy} onClick={() => act("reopen")}>
              {t("sup.reopen")}
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-2">
          <textarea className={inputCls} rows={3} maxLength={2000} placeholder={t("sup.reply")} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="grid grid-cols-2 gap-2">
            <Button disabled={busy || !text.trim()} onClick={send}>
              <Send className="me-2 h-4 w-4" />
              {t("sup.send")}
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => act("close")}>
              {t("sup.close")}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

function NewTicket({ onDone, onCancel }: { onDone: (id: string) => void; onCancel: () => void }) {
  const { t } = useI18n()
  const { busy, err, run } = useBusy()
  const [f, setF] = useState({ subject: "", category: "other", message: "" })
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <Field label={t("sup.subject")}>
          <input className={inputCls} maxLength={120} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} />
        </Field>
        <Field label={t("sup.category")}>
          <select className={inputCls} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
            {CATS.map((c) => (
              <option key={c} value={c}>
                {t("sup.cat." + c)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("sup.message")}>
          <textarea className={inputCls} rows={4} maxLength={2000} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} />
        </Field>
        <ErrorNote message={err} />
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={onCancel}>
            {t("common.cancel")}
          </Button>
          <Button disabled={busy || !f.subject.trim() || !f.message.trim()} onClick={() => run(async () => onDone((await api<{ id: string }>("/api/support/tickets", { method: "POST", body: f })).id))}>
            {t("sup.send")}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function Support() {
  const { t, date } = useI18n()
  const me = useLoad(() => api<{ isAdmin: boolean }>("/api/support/me"), [])
  const [all, setAll] = useState(false)
  const list = useLoad(() => api<{ tickets: Row[] }>(`/api/support/tickets${all ? "?all=1" : ""}`), [all])
  const [open, setOpen] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)

  if (open) return <Thread id={open} onBack={() => (setOpen(null), list.reload())} />
  const isAdmin = !!me.data?.isAdmin
  return (
    <div className="space-y-4">
      <ServiceHeader art="support" title={t("svc.support")} subtitle={t("sup.subtitle")} />
      {creating ? (
        <NewTicket onCancel={() => setCreating(false)} onDone={(id) => (setCreating(false), setOpen(id))} />
      ) : (
        <Button className="w-full gap-2" onClick={() => setCreating(true)}>
          <Ticket className="h-4 w-4" /> {t("sup.new")}
        </Button>
      )}
      {isAdmin && (
        <div className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1">
          <button type="button" className={`rounded-full px-3 py-2 text-sm font-medium ${all ? "text-muted-foreground" : "bg-background shadow-sm"}`} onClick={() => setAll(false)}>
            {t("sup.mine")}
          </button>
          <button type="button" className={`rounded-full px-3 py-2 text-sm font-medium ${all ? "bg-background shadow-sm" : "text-muted-foreground"}`} onClick={() => setAll(true)}>
            {t("sup.all")}
          </button>
        </div>
      )}
      {list.loading && !list.data ? (
        <Loading />
      ) : list.error ? (
        <ErrorNote message={list.error} />
      ) : (list.data?.tickets.length ?? 0) === 0 ? (
        <Card className="gap-0 py-0">
          <CardContent className="flex flex-col items-center gap-2 p-6 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Ticket className="h-6 w-6" />
            </span>
            <p className="text-sm font-medium">{t("sup.empty")}</p>
            <p className="text-xs text-muted-foreground">{t("sup.emptyHint")}</p>
          </CardContent>
        </Card>
      ) : (
        <Card className="gap-0 overflow-hidden py-0">
          {list.data!.tickets.map((k) => {
            const Icon = CAT_ICON[k.category] ?? HelpCircle
            return (
              <button key={k.id} type="button" onClick={() => setOpen(k.id)} className="flex w-full items-center gap-3 border-b px-3 py-3 text-start last:border-b-0 hover:bg-accent/10">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{k.subject}</span>
                  <span className="block text-xs text-muted-foreground">
                    {t("sup.cat." + k.category)} · {date(k.updated_at)}
                    {all && k.username ? ` · @${k.username}` : ""}
                  </span>
                </span>
                <StatusChip status={k.status} />
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:rotate-180" />
              </button>
            )
          })}
        </Card>
      )}
      <div className="space-y-2 pt-1">
        <h2 className="px-1 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{t("sup.faq")}</h2>
        <Card className="gap-0 overflow-hidden py-0">
          {[1, 2, 3, 4].map((n) => (
            <details key={n} className="group border-b last:border-b-0">
              <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <HelpCircle className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">{t(`sup.faq${n}.q`)}</span>
                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
              </summary>
              <p className="px-3 pb-3 ps-14 text-sm text-muted-foreground">{t(`sup.faq${n}.a`)}</p>
            </details>
          ))}
        </Card>
      </div>
    </div>
  )
}

export default function SupportPage() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container px-4 pb-24 pt-6">
        <RequireAuth>
          <Support />
        </RequireAuth>
      </main>
      <BottomNav />
    </div>
  )
}
