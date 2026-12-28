"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { BarChart3, Building2, CheckCircle2, ChevronRight, Circle, DoorOpen, FileText, Home, Receipt, Share2, ShieldCheck, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { TodoCard } from "@/components/reminders/todo-list"
import { Badge } from "@/components/ui/badge"
import { RequireAuth } from "@/components/require-auth"
import { useI18n } from "@/contexts/i18n-context"
import { usePiAuth } from "@/contexts/pi-auth-context"
import { api } from "@/lib/api-client"
import { ServiceArt, type ArtKey } from "@/components/service-art"

interface Residence { id: string; name: string; city: string | null; role: string; currency: string; unit_count: number }
interface Summary { outstanding: number; overdue: number; open_count: number }

type Item = { href: string; art: ArtKey; label: string; hint: string; tag: string; paid?: boolean }

function ServiceCard({ x }: { x: Item }) {
  const router = useRouter()
  return (
    <button
      type="button"
      onClick={() => router.push(x.href)}
      className="relative flex min-h-[170px] flex-col gap-1 overflow-hidden rounded-[20px] border border-[#d7ddf0] bg-[#fffdf8] p-3.5 pt-5 text-start shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98] dark:border-slate-700 dark:bg-slate-900"
    >
      <span className={`absolute inset-y-0 start-0 w-1.5 ${x.paid ? "bg-gradient-to-b from-[#c8962c] to-[#e0b24f]" : "bg-gradient-to-b from-[#1e3a8a] to-[#2f55c4]"}`} />
      <span
        className={`absolute end-3 top-3 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
          x.paid ? "border-[#c8962c] bg-[#c8962c] text-white" : "border-[#d7ddf0] bg-[#eef1fb] text-[#1e3a8a] dark:border-slate-600 dark:bg-slate-800 dark:text-blue-200"
        }`}
      >
        {x.tag}
      </span>
      <span className="mt-1 flex h-[84px] w-[84px] items-center justify-center rounded-[20px] bg-[#eef1fb] dark:bg-slate-800">
        <ServiceArt name={x.art} size={68} />
      </span>
      <span className="mt-1 text-[15px] font-bold leading-tight">{x.label}</span>
      <span className="text-xs leading-snug text-muted-foreground">{x.hint}</span>
    </button>
  )
}

function Section({ title, items }: { title: string; items: Item[] }) {
  return (
    <section className="space-y-3">
      <h2 className="text-xs font-bold uppercase tracking-wider text-[#3b4f8f] dark:text-blue-300">{title}</h2>
      <div className="grid grid-cols-2 gap-3">
        {items.map((x) => <ServiceCard key={x.href} x={x} />)}
      </div>
    </section>
  )
}

function Services() {
  const { t } = useI18n()
  return (
    <div className="space-y-6">
      <Section
        title={t("home.sec.papers")}
        items={[
          { href: "/services/documents", art: "dossiers", label: t("svc.documents"), hint: t("svc.documents.desc"), tag: t("home.tag.free5") },
          { href: "/services/letters", art: "lettres", label: t("svc.letters"), hint: t("svc.letters.desc"), tag: t("home.tag.free2") },
          { href: "/services/scanner", art: "scanner", label: t("svc.scanner"), hint: t("svc.scanner.desc"), tag: t("home.tag.free50") },
          { href: "/services/identity", art: "coffre", label: t("svc.identity"), hint: t("svc.identity.desc"), tag: t("home.tag.unlimited") },
        ]}
      />
      <Section
        title={t("home.sec.housing")}
        items={[
          { href: "/services/syndic", art: "syndic", label: t("nav.syndic"), hint: t("svc.syndic.desc"), tag: t("home.tag.trial30") },
          { href: "/services/rentals", art: "locations", label: t("svc.rentals"), hint: t("svc.rentals.desc"), tag: t("home.tag.from1"), paid: true },
        ]}
      />
      <Section
        title={t("home.sec.pros")}
        items={[
          { href: "/services/pros", art: "pros", label: t("svc.pros"), hint: t("svc.pros.desc"), tag: t("home.tag.free") },
          { href: "/services/pros/me", art: "pros", label: t("svc.prosme"), hint: t("svc.prosme.desc"), tag: t("home.tag.free") },
        ]}
      />
      <Section
        title={t("home.sec.money")}
        items={[
          { href: "/services/payments", art: "paiements", label: t("svc.payments"), hint: t("svc.payments.desc"), tag: t("home.tag.free") },
          { href: "/services/support", art: "support", label: t("svc.support"), hint: t("home.supportHint"), tag: t("home.tag.free") },
        ]}
      />
    </div>
  )
}

function MyResidences() {
  const router = useRouter()
  const { t, money } = useI18n()
  const [rows, setRows] = useState<Array<Residence & { sum?: Summary }> | null>(null)
  useEffect(() => {
    let stop = false
    api<{ residences: Residence[] }>("/api/syndic/residences")
      .then(async (d) => {
        const top = d.residences.slice(0, 3)
        const withSum = await Promise.all(
          top.map(async (r) => {
            try {
              const s = await api<Summary>(`/api/syndic/residences/${r.id}/summary`)
              return { ...r, sum: s }
            } catch {
              return r
            }
          }),
        )
        if (!stop) setRows(withSum)
      })
      .catch(() => !stop && setRows([]))
    return () => { stop = true }
  }, [])

  if (rows === null) return null
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">{t("home.myResidences")}</h2>
        <Button variant="ghost" size="sm" onClick={() => router.push("/services/syndic")}>{t("common.seeAll")}</Button>
      </div>
      {rows.length === 0 ? (
        <Card className="gap-0 py-0">
          <CardContent className="space-y-3 p-4 text-sm text-muted-foreground">
            <p>{t("home.noResidence")}</p>
            <Button size="sm" onClick={() => router.push("/services/syndic")}>{t("syn.create")}</Button>
          </CardContent>
        </Card>
      ) : (
        rows.map((r) => (
          <Card key={r.id} className="cursor-pointer gap-0 py-0" onClick={() => router.push(`/services/syndic/${r.id}`)}>
            <CardContent className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-semibold">{r.name}</p>
                <p className="text-xs text-muted-foreground">{[r.city, t("role." + r.role)].filter(Boolean).join(" · ")}</p>
                {r.sum && (
                  <p className="mt-1 text-sm">
                    {t("syn.outstanding")}: <span className={r.sum.overdue > 0 ? "font-semibold text-destructive" : "font-semibold"}>{money(r.sum.outstanding, r.currency)}</span>
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                {r.sum && r.sum.overdue > 0 && <Badge variant="destructive">{t("syn.overdue")}</Badge>}
                <ChevronRight className="h-5 w-5 text-muted-foreground rtl:rotate-180" />
              </div>
            </CardContent>
          </Card>
        ))
      )}
    </section>
  )
}

function MyRentals() {
  const router = useRouter()
  const { t, money } = useI18n()
  const [data, setData] = useState<{ properties: Array<{ id: string; overdue_count: number }>; totals: Record<string, { due: number; paid: number; overdue: number }> } | null>(null)
  useEffect(() => {
    api("/api/rentals/overview").then(setData).catch(() => {})
  }, [])
  if (!data || data.properties.length === 0) return null
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">{t("rent.title")}</h2>
        <Button variant="ghost" size="sm" onClick={() => router.push("/services/rentals")}>{t("common.seeAll")}</Button>
      </div>
      {Object.entries(data.totals).map(([cur, x]) => (
        <Card key={cur} className="cursor-pointer gap-0 py-0" onClick={() => router.push("/services/rentals")}>
          <CardContent className="space-y-1 p-4 text-sm">
            <div className="flex justify-between gap-3"><span className="text-muted-foreground">{t("rent.thisMonth")} · {t("rent.collected")}</span><span className="font-semibold tabular-nums">{money(x.paid, cur)} / {money(x.due, cur)}</span></div>
            {x.overdue > 0 && <div className="flex justify-between gap-3"><span className="text-destructive">{t("rent.late")}</span><span className="font-semibold tabular-nums text-destructive">{money(x.overdue, cur)}</span></div>}
          </CardContent>
        </Card>
      ))}
    </section>
  )
}

const START_KEY = "eservices_start_hidden"

function GettingStarted() {
  const router = useRouter()
  const { t } = useI18n()
  const [hidden, setHidden] = useState(true)
  const [done, setDone] = useState<{ procedure: boolean; letter: boolean; housing: boolean }>({ procedure: false, letter: false, housing: false })
  useEffect(() => {
    try { setHidden(localStorage.getItem(START_KEY) === "1") } catch { setHidden(false) }
    Promise.all([
      api<{ procedures: unknown[] }>("/api/procedures").then((d) => d.procedures.length > 0).catch(() => false),
      api<{ letters: unknown[] }>("/api/letters").then((d) => d.letters.length > 0).catch(() => false),
      Promise.all([
        api<{ residences: unknown[] }>("/api/syndic/residences").then((d) => d.residences.length > 0).catch(() => false),
        api<{ properties: unknown[] }>("/api/rentals/overview").then((d) => d.properties.length > 0).catch(() => false),
      ]).then(([a, b]) => a || b),
    ]).then(([procedure, letter, housing]) => setDone({ procedure, letter, housing }))
  }, [])
  if (hidden) return null
  const steps = [
    { key: "procedure", href: "/services/documents", ok: done.procedure },
    { key: "letter", href: "/services/letters", ok: done.letter },
    { key: "syndic", href: "/services/rentals", ok: done.housing },
  ] as const
  const left = steps.filter((x) => !x.ok).length
  if (left === 0) return null
  return (
    <Card className="gap-0 py-0 border-primary/30 bg-gradient-to-br from-primary/10 to-transparent">
      <CardContent className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2"><Sparkles className="h-5 w-5 text-primary" /><p className="font-semibold">{t("home.start")}</p></div>
          <button type="button" className="text-xs text-muted-foreground underline" onClick={() => { try { localStorage.setItem(START_KEY, "1") } catch {} setHidden(true) }}>{t("home.dismiss")}</button>
        </div>
        <p className="text-xs text-muted-foreground">{t("home.start.d")}</p>
        {steps.map((x) => (
          <button key={x.key} type="button" onClick={() => router.push(x.href)} className="flex w-full items-center gap-3 rounded-lg border bg-background p-3 text-start">
            {x.ok ? <CheckCircle2 className="h-5 w-5 shrink-0 text-green-600" /> : <Circle className="h-5 w-5 shrink-0 text-muted-foreground" />}
            <span className={x.ok ? "text-sm text-muted-foreground" : "text-sm font-medium"}>{t("home.step." + x.key)}</span>
            <ChevronRight className="ms-auto h-4 w-4 text-muted-foreground rtl:rotate-180" />
          </button>
        ))}
      </CardContent>
    </Card>
  )
}

function InviteButton() {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  const invite = async () => {
    let url = window.location.origin
    try {
      const r = await api<{ code: string | null }>("/api/referrals")
      if (r?.code) url = `${url}/?ref=${r.code}`
    } catch {}
    const text = `${t("invite.text")} ${t("invite.pi")}`
    try {
      if (navigator.share) return await navigator.share({ title: "Eservices", text, url })
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {}
  }
  return (
    <button type="button" onClick={invite} className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white ring-1 ring-white/30 transition hover:bg-white/25 active:scale-95">
      <Share2 className="h-3.5 w-3.5" />
      {copied ? t("invite.copied") : t("invite.btn")}
    </button>
  )
}

function LegalLinks() {
  const { t } = useI18n()
  return (
    <p className="pb-2 pt-1 text-center text-xs text-muted-foreground">
      <Link href="/privacy-policy" className="underline underline-offset-2">{t("legal.privacy")}</Link>
      <span className="mx-2" aria-hidden="true">·</span>
      <Link href="/terms-of-service" className="underline underline-offset-2">{t("legal.terms")}</Link>
    </p>
  )
}

function Trust() {
  const { t } = useI18n()
  return (
    <Card className="gap-0 py-0 border-[#d7ddf0] bg-[#fffdf8] dark:border-slate-700 dark:bg-slate-900">
      <CardContent className="space-y-2 p-4">
        <div className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-[#1e3a8a] dark:text-blue-300" /><p className="font-semibold">{t("home.trust.title")}</p></div>
        <ul className="space-y-1.5 text-sm text-muted-foreground">
          {[1, 2, 3, 4].map((n) => (
            <li key={n} className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#c8962c]" />{t("home.trust." + n)}</li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}

type Stats = { residences: number; units: number; invoices: number; rentals: number; documents: number }
const STATS_KEY = "eservices_stats_v1"
const STAT_ROWS: Array<[keyof Stats, typeof Building2]> = [
  ["residences", Building2],
  ["units", DoorOpen],
  ["invoices", FileText],
  ["rentals", Home],
  ["documents", Receipt],
]

function Numbers() {
  const { t } = useI18n()
  const [st, setSt] = useState<Stats | null>(null)
  useEffect(() => {
    let stop = false
    // Show the last known numbers at once (no jump), then refresh quietly.
    try {
      const c = sessionStorage.getItem(STATS_KEY)
      if (c) setSt(JSON.parse(c))
    } catch {}
    fetch("/api/stats")
      .then((r) => r.json())
      .then((d) => {
        if (stop || !d) return
        if (d.visible && d.stats) {
          setSt(d.stats)
          try { sessionStorage.setItem(STATS_KEY, JSON.stringify(d.stats)) } catch {}
        } else {
          setSt(null)
          try { sessionStorage.removeItem(STATS_KEY) } catch {}
        }
      })
      .catch(() => {})
    return () => { stop = true }
  }, [])
  if (!st) return null
  const rows = STAT_ROWS.filter(([k]) => st[k] > 0)
  return (
    <Card className="gap-0 py-0 border-[#d7ddf0] bg-[#fffdf8] dark:border-slate-700 dark:bg-slate-900">
      <CardContent className="p-4">
        <div className="mb-1 flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-[#c8962c]" aria-hidden="true" />
          <p className="font-semibold">{t("stats.title")}</p>
        </div>
        <ul>
          {rows.map(([k, Icon]) => (
            <li key={k} className="flex items-center gap-3 border-t border-[#e3e7f3] py-2 first:mt-2 dark:border-slate-700">
              <Icon className="h-[18px] w-[18px] shrink-0 text-[#1e3a8a] dark:text-blue-300" aria-hidden="true" />
              <span className="flex-1 text-[13px] text-muted-foreground">{t("stats." + k)}</span>
              <span className="text-base font-bold tabular-nums text-[#1e3a8a] dark:text-blue-200">{st[k].toLocaleString()}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[11px] text-muted-foreground">{t("stats.note")}</p>
      </CardContent>
    </Card>
  )
}

export function HomeDashboard() {
  const { t } = useI18n()
  const { userData } = usePiAuth()
  return (
    <div className="space-y-6">
      <div className="rounded-3xl bg-gradient-to-br from-[#1e3a8a] to-[#2f55c4] p-5 text-white shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <p className="text-sm opacity-90">{t("home.back")} 👋</p>
          <InviteButton />
        </div>
        <h1 className="mt-1 text-2xl font-bold">{userData ? t("home.hello", { name: userData.username }) : "Eservices"}</h1>
        <p className="mt-1.5 text-sm leading-relaxed opacity-90">{t("home.tagline")}</p>
      </div>
      <Numbers />
      <RequireAuth>
        <TodoCard />
        <GettingStarted />
        <Services />
        <MyResidences />
        <MyRentals />
        <Trust />
      </RequireAuth>
      <LegalLinks />
    </div>
  )
}
