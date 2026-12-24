"use client"

import { useState } from "react"
import { ArrowLeft, Plus, Send } from "lucide-react"
import { Header } from "@/components/header"
import { BottomNav } from "@/components/bottom-nav"
import { RequireAuth } from "@/components/require-auth"
import { Empty, ErrorNote, Field, Loading, inputCls, useBusy, useLoad, type Row } from "@/components/syndic/common"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useI18n } from "@/contexts/i18n-context"
import { api } from "@/lib/api-client"

const CATS = ["account", "payment", "syndic", "documents", "technical", "other"]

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
      <div>
        <h2 className="text-lg font-semibold">{ticket.subject}</h2>
        <p className="text-xs text-muted-foreground">
          {t("sup.cat." + ticket.category)} · {date(ticket.created_at)} · {t("sup.status." + ticket.status)}
          {d.data.staff && ticket.username ? ` · @${ticket.username}` : ""}
        </p>
      </div>
      {messages.map((m) => (
        <Card key={m.id} className={m.is_staff ? "border-primary/40" : ""}>
          <CardContent className="space-y-1 p-3">
            <p className="text-xs font-medium text-muted-foreground">
              {m.is_staff ? t("sup.staff") : m.author_uid === ticket.uid ? t("sup.you") : ticket.username || t("sup.you")} · {date(m.created_at)}
            </p>
            <p className="whitespace-pre-wrap text-sm">{m.body}</p>
          </CardContent>
        </Card>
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
      <div>
        <h1 className="text-2xl font-bold">{t("svc.support")}</h1>
        <p className="text-sm text-muted-foreground">{t("sup.subtitle")}</p>
      </div>
      {creating ? (
        <NewTicket onCancel={() => setCreating(false)} onDone={(id) => (setCreating(false), setOpen(id))} />
      ) : (
        <Button className="w-full gap-2" onClick={() => setCreating(true)}>
          <Plus className="h-4 w-4" /> {t("sup.new")}
        </Button>
      )}
      {isAdmin && (
        <div className="grid grid-cols-2 gap-2">
          <Button variant={all ? "outline" : "default"} onClick={() => setAll(false)}>
            {t("sup.mine")}
          </Button>
          <Button variant={all ? "default" : "outline"} onClick={() => setAll(true)}>
            {t("sup.all")}
          </Button>
        </div>
      )}
      {list.loading && !list.data ? (
        <Loading />
      ) : list.error ? (
        <ErrorNote message={list.error} />
      ) : (list.data?.tickets.length ?? 0) === 0 ? (
        <Empty text={t("sup.empty")} />
      ) : (
        list.data!.tickets.map((k) => (
          <Card key={k.id} className="cursor-pointer hover:bg-accent/10" onClick={() => setOpen(k.id)}>
            <CardContent className="flex items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{k.subject}</p>
                <p className="text-xs text-muted-foreground">
                  {t("sup.cat." + k.category)} · {date(k.updated_at)}
                  {all && k.username ? ` · @${k.username}` : ""}
                </p>
              </div>
              <Badge variant={k.status === "closed" ? "secondary" : "default"}>{t("sup.status." + k.status)}</Badge>
            </CardContent>
          </Card>
        ))
      )}
      <div className="space-y-3 pt-2">
        <h2 className="text-lg font-semibold">{t("sup.faq")}</h2>
        {[1, 2, 3, 4].map((n) => (
          <Card key={n}>
            <CardContent className="space-y-1 p-4">
              <p className="font-medium">{t(`sup.faq${n}.q`)}</p>
              <p className="text-sm text-muted-foreground">{t(`sup.faq${n}.a`)}</p>
            </CardContent>
          </Card>
        ))}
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
