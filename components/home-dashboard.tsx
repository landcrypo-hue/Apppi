"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Bell, Building2, CheckCircle2, ChevronRight, Circle, FileText, KeyRound, LayoutGrid, ScanLine, Sparkles, User } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { RequireAuth } from "@/components/require-auth"
import { useI18n } from "@/contexts/i18n-context"
import { usePiAuth } from "@/contexts/pi-auth-context"
import { api } from "@/lib/api-client"

interface Residence { id: string; name: string; city: string | null; role: string; currency: string; unit_count: number }
interface Summary { outstanding: number; overdue: number; open_count: number }

function Tiles() {
  const router = useRouter()
  const { t } = useI18n()
  const [unread, setUnread] = useState(0)
  useEffect(() => {
    api<{ unread: number }>("/api/notifications").then((d) => setUnread(d.unread)).catch(() => {})
  }, [])
  const tiles = [
    { href: "/services/syndic", icon: Building2, label: t("nav.syndic"), hint: t("home.syndicHint") },
    { href: "/services/rentals", icon: KeyRound, label: t("svc.rentals"), hint: t("svc.rentals.desc") },
    { href: "/services/letters", icon: FileText, label: t("svc.letters"), hint: t("home.lettersHint") },
    { href: "/services/scanner", icon: ScanLine, label: t("svc.scanner"), hint: t("svc.scanner.desc") },
    { href: "/notifications", icon: Bell, label: t("nav.notifications"), hint: unread ? t("home.unread", { n: unread }) : t("home.allRead") },
    { href: "/services", icon: LayoutGrid, label: t("nav.services"), hint: t("home.servicesHint") },
    { href: "/profile", icon: User, label: t("nav.profile"), hint: t("home.profileHint") },
  ]
  return (
    <div className="grid grid-cols-2 gap-3">
      {tiles.map((x) => (
        <Card key={x.href} className="cursor-pointer transition-all hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98]" onClick={() => router.push(x.href)}>
          <CardContent className="space-y-2 p-4">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10"><x.icon className="h-5 w-5 text-primary" /></span>
            <p className="font-semibold">{x.label}</p>
            <p className="text-xs text-muted-foreground">{x.hint}</p>
          </CardContent>
        </Card>
      ))}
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
        <Card>
          <CardContent className="space-y-3 p-4 text-sm text-muted-foreground">
            <p>{t("home.noResidence")}</p>
            <Button size="sm" onClick={() => router.push("/services/syndic")}>{t("syn.create")}</Button>
          </CardContent>
        </Card>
      ) : (
        rows.map((r) => (
          <Card key={r.id} className="cursor-pointer" onClick={() => router.push(`/services/syndic/${r.id}`)}>
            <CardContent className="flex items-center justify-between gap-3 p-4">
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
        <Card key={cur} className="cursor-pointer" onClick={() => router.push("/services/rentals")}>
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
  const [done, setDone] = useState<{ syndic: boolean; rental: boolean; letter: boolean }>({ syndic: false, rental: false, letter: false })
  useEffect(() => {
    try { setHidden(localStorage.getItem(START_KEY) === "1") } catch { setHidden(false) }
    Promise.all([
      api<{ residences: unknown[] }>("/api/syndic/residences").then((d) => d.residences.length > 0).catch(() => false),
      api<{ properties: unknown[] }>("/api/rentals/overview").then((d) => d.properties.length > 0).catch(() => false),
      api<{ letters: unknown[] }>("/api/letters").then((d) => d.letters.length > 0).catch(() => false),
    ]).then(([syndic, rental, letter]) => setDone({ syndic, rental, letter }))
  }, [])
  if (hidden) return null
  const steps = [
    { key: "syndic", href: "/services/syndic", ok: done.syndic },
    { key: "rental", href: "/services/rentals", ok: done.rental },
    { key: "letter", href: "/services/letters", ok: done.letter },
  ] as const
  const left = steps.filter((x) => !x.ok).length
  if (left === 0) return null
  return (
    <Card className="border-primary/30 bg-gradient-to-br from-primary/10 to-transparent">
      <CardContent className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2"><Sparkles className="h-5 w-5 text-primary" /><p className="font-semibold">{t("home.start")}</p></div>
          <button type="button" className="text-xs text-muted-foreground underline" onClick={() => { try { localStorage.setItem(START_KEY, "1") } catch {} setHidden(true) }}>{t("home.dismiss")}</button>
        </div>
        <p className="text-xs text-muted-foreground">{t("home.start.d")}</p>
        {steps.map((x) => (
          <button key={x.key} type="button" onClick={() => router.push(x.href)} className="flex w-full items-center gap-3 rounded-lg border bg-background p-3 text-start">
            {x.ok ? <CheckCircle2 className="h-5 w-5 shrink-0 text-green-600" /> : <Circle className="h-5 w-5 shrink-0 text-muted-foreground" />}
            <span className={x.ok ? "text-sm text-muted-foreground line-through" : "text-sm font-medium"}>{t("home.step." + x.key)}</span>
            <ChevronRight className="ms-auto h-4 w-4 text-muted-foreground rtl:rotate-180" />
          </button>
        ))}
      </CardContent>
    </Card>
  )
}

export function HomeDashboard() {
  const { t } = useI18n()
  const { userData } = usePiAuth()
  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-gradient-to-br from-primary to-primary/70 p-5 text-primary-foreground shadow-sm">
        <h1 className="text-2xl font-bold">{userData ? t("home.hello", { name: userData.username }) : "Eservices"}</h1>
        <p className="mt-1 text-sm opacity-90">{t("home.tagline")}</p>
      </div>
      <RequireAuth>
        <GettingStarted />
        <Tiles />
        <MyResidences />
        <MyRentals />
      </RequireAuth>
    </div>
  )
}
