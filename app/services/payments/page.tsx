"use client"

import { ServiceHeader } from "@/components/service-header"
import { Coins } from "lucide-react"
import { Header } from "@/components/header"
import { BottomNav } from "@/components/bottom-nav"
import { RequireAuth } from "@/components/require-auth"
import { Empty, ErrorNote, Loading, useLoad, type Row } from "@/components/syndic/common"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { useI18n } from "@/contexts/i18n-context"
import { api } from "@/lib/api-client"

function Payments() {
  const { t, date } = useI18n()
  const d = useLoad(() => api<{ payments: Row[]; totalCompleted: number }>("/api/payments"), [])
  return (
    <div className="space-y-4">
      <ServiceHeader art="paiements" title={t("pay.title")} subtitle={t("pay.subtitle")} />
      <Card>
        <CardContent className="flex items-center gap-3 p-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Coins className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t("pay.total")}</p>
            <p className="text-2xl font-bold">{(d.data?.totalCompleted ?? 0).toFixed(2)} π</p>
          </div>
        </CardContent>
      </Card>
      {d.loading && !d.data ? (
        <Loading />
      ) : d.error ? (
        <ErrorNote message={d.error} />
      ) : (d.data?.payments.length ?? 0) === 0 ? (
        <Empty text={t("pay.empty")} />
      ) : (
        d.data!.payments.map((p) => (
          <Card key={p.payment_id}>
            <CardContent className="flex items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{serviceLabel(p.service_id, t) || p.memo || p.service_id}</p>
                <p className="text-xs text-muted-foreground">
                  {date(p.created_at)}
                  {p.txid ? ` · ${t("pay.txid", { id: String(p.txid).slice(0, 10) })}` : ""}
                </p>
              </div>
              <div className="text-end">
                <p className="font-semibold">{Number(p.amount).toFixed(2)} π</p>
                <Badge variant={p.status === "completed" ? "default" : "secondary"}>{t("pay.status." + p.status)}</Badge>
              </div>
            </CardContent>
          </Card>
        ))
      )}
      <Card>
        <CardContent className="space-y-1 p-4">
          <p className="font-medium">{t("pay.soonTitle")}</p>
          <p className="text-sm text-muted-foreground">{t("pay.soonBody")}</p>
          <p className="text-sm text-muted-foreground">{t("pay.syndicHint")}</p>
        </CardContent>
      </Card>
    </div>
  )
}

function serviceLabel(id: string, t: (k: string) => string): string {
  const m = /^plan-(rentals|procedures|storage)-t\d+-(1|12)m$/.exec(id) ?? /^syndic-t\d+-(1|12)m$/.exec(id)
  if (m) return t(id.startsWith("syndic") ? "pay.svc.syndic" : "pay.svc." + m[1])
  if (id === "syndic-1m" || id === "syndic-12m") return t("pay.svc.syndic")
  if (id === "letter") return t("pay.svc.letter")
  if (id === "rent-receipt") return t("pay.svc.receipt")
  return ""
}

export default function PaymentsPage() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container px-4 pb-24 pt-6">
        <RequireAuth>
          <Payments />
        </RequireAuth>
      </main>
      <BottomNav />
    </div>
  )
}
