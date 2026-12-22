"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Bell, Building2, ChevronRight, LayoutGrid, User } from "lucide-react"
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
    { href: "/notifications", icon: Bell, label: t("nav.notifications"), hint: unread ? t("home.unread", { n: unread }) : t("home.allRead") },
    { href: "/services", icon: LayoutGrid, label: t("nav.services"), hint: t("home.servicesHint") },
    { href: "/profile", icon: User, label: t("nav.profile"), hint: t("home.profileHint") },
  ]
  return (
    <div className="grid grid-cols-2 gap-3">
      {tiles.map((x) => (
        <Card key={x.href} className="cursor-pointer transition-colors hover:bg-accent/10" onClick={() => router.push(x.href)}>
          <CardContent className="space-y-2 p-4">
            <x.icon className="h-6 w-6 text-primary" />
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

export function HomeDashboard() {
  const { t } = useI18n()
  const { userData } = usePiAuth()
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{userData ? t("home.hello", { name: userData.username }) : "Eservices"}</h1>
        <p className="text-sm text-muted-foreground">{t("home.tagline")}</p>
      </div>
      <RequireAuth>
        <Tiles />
        <MyResidences />
      </RequireAuth>
    </div>
  )
}
