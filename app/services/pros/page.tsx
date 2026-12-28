"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Search, UserCog, Inbox } from "lucide-react"
import { Header } from "@/components/header"
import { BottomNav } from "@/components/bottom-nav"
import { RequireAuth } from "@/components/require-auth"
import { ServiceHeader } from "@/components/service-header"
import { PRO_CATS, PiBadge, ProAvatar, QualityBadge, RatingLine, cardCls, piPrice, type ProListItem } from "@/components/pros/common"
import { Empty, ErrorNote, Loading, inputCls } from "@/components/syndic/common"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/contexts/i18n-context"
import { api } from "@/lib/api-client"

function Directory() {
  const router = useRouter()
  const { t } = useI18n()
  const [q, setQ] = useState("")
  const [dq, setDq] = useState("")
  const [cat, setCat] = useState("")
  const [rows, setRows] = useState<ProListItem[] | null>(null)
  const [more, setMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const seq = useRef(0)

  useEffect(() => {
    const h = setTimeout(() => setDq(q.trim()), 350)
    return () => clearTimeout(h)
  }, [q])

  const load = (offset: number) => {
    const my = ++seq.current
    setBusy(true)
    setErr("")
    const qs = new URLSearchParams()
    if (dq) qs.set("q", dq)
    if (cat) qs.set("cat", cat)
    if (offset) qs.set("offset", String(offset))
    api<{ pros: ProListItem[]; more: boolean }>(`/api/pros?${qs}`)
      .then((d) => {
        if (my !== seq.current) return
        setRows((prev) => (offset && prev ? [...prev, ...d.pros] : d.pros))
        setMore(d.more)
      })
      .catch((e: Error) => my === seq.current && setErr(e.message))
      .finally(() => my === seq.current && setBusy(false))
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => load(0), [dq, cat])

  return (
    <div className="space-y-4">
      <ServiceHeader art="pros" title={t("svc.pros")} subtitle={t("pro.subtitle")} />
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" className="gap-2" onClick={() => router.push("/services/pros/me")}>
          <UserCog className="h-4 w-4" /> {t("pro.mine")}
        </Button>
        <Button variant="outline" className="gap-2" onClick={() => router.push("/services/pros/requests")}>
          <Inbox className="h-4 w-4" /> {t("pro.requests")}
        </Button>
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <input className={`${inputCls} ps-9`} maxLength={60} placeholder={t("pro.search")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("pro.search")} />
      </div>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {["", ...PRO_CATS].map((c) => (
          <button
            key={c || "all"}
            type="button"
            aria-pressed={cat === c}
            onClick={() => setCat(c)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium ${cat === c ? "border-[#1e3a8a] bg-[#1e3a8a] text-white" : "border-[#d7ddf0] bg-[#fffdf8] text-foreground dark:border-slate-700 dark:bg-slate-900"}`}
          >
            {c ? t("pro.cat." + c) : t("pro.cat.all")}
          </button>
        ))}
      </div>
      <ErrorNote message={err} />
      {rows === null ? (
        <Loading />
      ) : rows.length === 0 ? (
        <Empty text={dq || cat ? t("pro.emptySearch") : t("pro.empty")} />
      ) : (
        <div className="space-y-3">
          {rows.map((p) => (
            <button key={p.pid} type="button" onClick={() => router.push(`/services/pros/${p.pid}`)} className={`${cardCls} flex w-full items-center gap-3 p-3.5 ps-5 text-start transition active:scale-[0.99]`}>
              <span className="absolute inset-y-0 start-0 w-1.5 bg-gradient-to-b from-[#1e3a8a] to-[#2f55c4]" />
              <ProAvatar src={p.thumb} name={p.display_name} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{p.display_name}</span>
                <span className="block truncate text-xs text-muted-foreground">{[t("pro.cat." + p.category), p.city].filter(Boolean).join(" · ")}</span>
                <span className="mt-1 block"><RatingLine rating={p.rating} /></span>
                <span className="mt-1 flex flex-wrap items-center gap-1"><PiBadge />{p.badge ? <QualityBadge kind={p.badge} /> : null}</span>
              </span>
              {p.from_price_cents ? (
                <span className="shrink-0 text-end">
                  <span className="block text-[11px] text-muted-foreground">{t("pro.fromShort")}</span>
                  <span className="block font-semibold text-[#1e3a8a] dark:text-blue-200">{piPrice(p.from_price_cents)}</span>
                </span>
              ) : null}
            </button>
          ))}
          {more && (
            <Button variant="outline" className="w-full" disabled={busy} onClick={() => load(rows.length)}>
              {t("pro.more")}
            </Button>
          )}
        </div>
      )}
      <p className="text-center text-[11px] leading-relaxed text-muted-foreground">{t("pro.disclaimer")}</p>
    </div>
  )
}

export default function ProsPage() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container px-4 pb-24 pt-6">
        <RequireAuth>
          <Directory />
        </RequireAuth>
      </main>
      <BottomNav />
    </div>
  )
}
