"use client"

import { useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { ArrowLeft, Flag, MapPin, Phone, MessageCircle, Send, ShieldAlert } from "lucide-react"
import { Header } from "@/components/header"
import { BottomNav } from "@/components/bottom-nav"
import { RequireAuth } from "@/components/require-auth"
import { PiBadge, ProAvatar, QualityBadge, RatingLine, Stars, cardCls, piPrice, StatusPill, callBtnCls, waBtnCls } from "@/components/pros/common"
import { ErrorNote, Field, Loading, inputCls, useBusy, useLoad, type Row } from "@/components/syndic/common"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/contexts/i18n-context"
import { api } from "@/lib/api-client"

const REASONS = ["spam", "inappropriate", "scam", "fake", "other"] as const
const LANG_NAMES: Record<string, string> = { fr: "Français", en: "English", ar: "العربية" }

function ReportBox({ pid, kind, onDone }: { pid: string; kind: "profile" | "photo"; onDone: () => void }) {
  const { t } = useI18n()
  const { busy, err, run } = useBusy()
  const [reason, setReason] = useState<string>("inappropriate")
  return (
    <div className="space-y-2 rounded-xl border border-dashed p-3">
      <Field label={t("pro.reportWhy")}>
        <select className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)}>
          {REASONS.map((r) => (
            <option key={r} value={r}>{t("pro.reason." + r)}</option>
          ))}
        </select>
      </Field>
      <ErrorNote message={err} />
      <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => api(`/api/pros/${pid}/report`, { method: "POST", body: { kind, reason } }), onDone)}>
        {t("pro.reportSend")}
      </Button>
    </div>
  )
}

function Detail({ pid }: { pid: string }) {
  const router = useRouter()
  const { t, date } = useI18n()
  const d = useLoad(() => api<{ pro: Row; rating: { avg: number; count: number }; badges: string[]; reviews: Row[]; reviews_more: boolean; offers: Row[]; mine: boolean; request: Row | null; contact: { phone: string | null; whatsapp: string | null } | null; reported: string[] }>(`/api/pros/${pid}`), [pid])
  const { busy, err, run } = useBusy()
  const [msg, setMsg] = useState("")
  const [offer, setOffer] = useState("")
  const [sent, setSent] = useState(false)
  const [rep, setRep] = useState<"" | "profile" | "photo">("")
  const [thanks, setThanks] = useState(false)
  const [extra, setExtra] = useState<Row[]>([])
  const [moreLeft, setMoreLeft] = useState<boolean | null>(null)
  const [moreBusy, setMoreBusy] = useState(false)

  if (d.loading && !d.data) return <Loading />
  if (!d.data) return <ErrorNote message={d.error} />
  const { pro, rating, badges, reviews, offers, mine, request, contact, reported } = d.data
  const allReviews = [...reviews, ...extra]
  const hasMore = moreLeft === null ? d.data.reviews_more : moreLeft
  const loadMore = () => {
    setMoreBusy(true)
    api<{ reviews: Row[]; more: boolean }>(`/api/pros/${pid}/reviews?offset=${allReviews.length}`)
      .then((r) => { setExtra((x) => [...x, ...r.reviews]); setMoreLeft(r.more) })
      .catch(() => setMoreLeft(false))
      .finally(() => setMoreBusy(false))
  }
  const open = request?.status === "pending"
  const wa = contact?.whatsapp ? contact.whatsapp.replace(/\D/g, "") : ""

  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" className="gap-1 px-0" onClick={() => router.push("/services/pros")}>
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" /> {t("pro.back")}
      </Button>

      <div className={`${cardCls} space-y-3 p-4`}>
        <div className="flex items-center gap-3">
          <ProAvatar src={pro.photo} name={pro.display_name} size={72} />
          <div className="min-w-0">
            <h1 className="truncate text-xl font-bold">{pro.display_name}</h1>
            <p className="text-sm text-muted-foreground">{t("pro.cat." + pro.category)}</p>
            {(pro.city || pro.country) && (
              <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3 w-3" aria-hidden="true" /> {[pro.city, pro.country].filter(Boolean).join(", ")}</p>
            )}
          </div>
        </div>
        <RatingLine rating={rating} />
        <div className="flex flex-wrap items-center gap-2">
          <PiBadge />
          {badges.map((b) => <QualityBadge key={b} kind={b} />)}
          {pro.languages?.length ? <span className="text-xs text-muted-foreground">{pro.languages.map((l: string) => LANG_NAMES[l] ?? l).join(" · ")}</span> : null}
        </div>
      </div>

      {pro.bio && (
        <section className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#3b4f8f] dark:text-blue-300">{t("pro.about")}</h2>
          <div className={`${cardCls} whitespace-pre-wrap p-4 text-sm leading-relaxed`}>{pro.bio}</div>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[#3b4f8f] dark:text-blue-300">{t("pro.services")}</h2>
        <div className={`${cardCls} px-4 py-1`}>
          {offers.length === 0 ? (
            <p className="py-3 text-sm text-muted-foreground">{t("pro.noServices")}</p>
          ) : (
            offers.map((o, i) => (
              <div key={o.id} className={`flex items-center justify-between gap-3 py-2.5 text-sm ${i ? "border-t border-[#e3e7f3] dark:border-slate-700" : ""}`}>
                <span className="min-w-0 flex-1">{o.title}</span>
                <b className="shrink-0 text-[#1e3a8a] dark:text-blue-200">{piPrice(o.price_cents)}</b>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[#3b4f8f] dark:text-blue-300">{t("pro.reviews")}</h2>
        <div className={`${cardCls} px-4 py-1`}>
          {allReviews.length === 0 ? (
            <p className="py-3 text-sm text-muted-foreground">{t("pro.reviews.none")}</p>
          ) : (
            allReviews.map((rv, i) => (
              <div key={rv.id} className={`space-y-1 py-3 text-sm ${i ? "border-t border-[#e3e7f3] dark:border-slate-700" : ""}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2"><Stars value={rv.rating} /><b className="truncate">{rv.client_username || "—"}</b></span>
                  <span className="shrink-0 text-[11px] text-muted-foreground">{date(rv.created_at)}</span>
                </div>
                {rv.comment && <p className="whitespace-pre-wrap text-muted-foreground">{rv.comment}</p>}
              </div>
            ))
          )}
        </div>
        {hasMore && (
          <Button variant="outline" className="w-full" disabled={moreBusy} onClick={loadMore}>{t("pro.reviews.more")}</Button>
        )}
      </section>

      {contact && (contact.phone || contact.whatsapp) && (
        <section className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#3b4f8f] dark:text-blue-300">{t("pro.contactTitle")}</h2>
          <div className={`${cardCls} space-y-2 p-4`}>
            <div className="grid grid-cols-2 gap-2">
              {contact.phone && (
                <Button asChild className={callBtnCls}><a href={`tel:${contact.phone.replace(/\s/g, "")}`}><Phone className="h-4 w-4" /> {t("pro.call")}</a></Button>
              )}
              {wa && (
                <Button asChild className={waBtnCls}><a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-4 w-4" /> WhatsApp</a></Button>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">{t("pro.contactNote")}</p>
          </div>
        </section>
      )}

      {mine ? (
        <Button className="w-full" onClick={() => router.push("/services/pros/me")}>{t("pro.editMine")}</Button>
      ) : request && request.status !== "cancelled" && request.status !== "declined" ? (
        <div className={`${cardCls} space-y-1 p-4 text-sm`}>
          <StatusPill status={request.status} label={t("pro.st." + request.status)} />
          {sent && request.status === "pending" && <p className="text-green-700 dark:text-green-400">{t("pro.requestSent")}</p>}
          {request.reply && <p className="text-muted-foreground">{t("pro.replyOf")} : {request.reply}</p>}
        </div>
      ) : (
        <div className={`${cardCls} space-y-3 p-4`}>
          {request?.status === "declined" && <p className="text-sm text-muted-foreground">{t("pro.st.declined")}{request.reply ? ` : ${request.reply}` : ""}</p>}
          <h2 className="font-semibold">{t("pro.requestTitle")}</h2>
          {offers.length > 0 && (
            <Field label={t("pro.requestService")}>
              <select className={inputCls} value={offer} onChange={(e) => setOffer(e.target.value)}>
                <option value="">{t("pro.requestOther")}</option>
                {offers.map((o) => (
                  <option key={o.id} value={o.id}>{o.title} · {piPrice(o.price_cents)}</option>
                ))}
              </select>
            </Field>
          )}
          <textarea className={inputCls} rows={4} maxLength={500} placeholder={t("pro.requestPh")} value={msg} onChange={(e) => setMsg(e.target.value)} aria-label={t("pro.requestTitle")} />
          <p className="text-[11px] text-muted-foreground">{t("pro.requestHint")}</p>
          <ErrorNote message={err} />
          {sent && <p className="rounded-md bg-green-600/10 p-2 text-sm text-green-700 dark:text-green-400">{t("pro.requestSent")}</p>}
          <Button className="w-full gap-2" disabled={busy || !msg.trim() || open} onClick={() => run(() => api(`/api/pros/${pid}/requests`, { method: "POST", body: { message: msg, offer_id: offer || undefined } }), () => (setMsg(""), setSent(true), d.reload()))}>
            <Send className="h-4 w-4" /> {t("pro.requestSend")}
          </Button>
        </div>
      )}

      {!mine && (
        <div className="space-y-2">
          {thanks ? (
            <p className="rounded-md bg-muted p-2 text-center text-sm">{t("pro.reportSent")}</p>
          ) : rep ? (
            <ReportBox pid={pid} kind={rep} onDone={() => (setRep(""), setThanks(true), d.reload())} />
          ) : (
            <div className="flex flex-wrap justify-center gap-x-4 gap-y-1">
              {!reported.includes("profile") && (
                <button type="button" className="inline-flex items-center gap-1 text-xs text-muted-foreground underline" onClick={() => setRep("profile")}><Flag className="h-3 w-3" /> {t("pro.reportProfile")}</button>
              )}
              {pro.photo && !reported.includes("photo") && (
                <button type="button" className="inline-flex items-center gap-1 text-xs text-muted-foreground underline" onClick={() => setRep("photo")}><Flag className="h-3 w-3" /> {t("pro.reportPhoto")}</button>
              )}
            </div>
          )}
          <p className="flex items-start gap-1.5 rounded-lg bg-[#fff7e0] p-3 text-[11px] leading-relaxed text-[#6b4e00] dark:bg-amber-950/40 dark:text-amber-200">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {t("pro.safety")}
          </p>
        </div>
      )}
    </div>
  )
}

export default function ProDetailPage() {
  const params = useParams<{ pid: string }>()
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container px-4 pb-24 pt-6">
        <RequireAuth>
          <Detail pid={String(params?.pid ?? "")} />
        </RequireAuth>
      </main>
      <BottomNav />
    </div>
  )
}
