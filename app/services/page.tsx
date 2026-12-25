"use client"

import { useRouter } from "next/navigation"
import { Bell, Building2, ChevronRight, FileText, IdCard, LifeBuoy, ScanLine, Search, ShieldCheck, Wallet, KeyRound } from "lucide-react"
import { Header } from "@/components/header"
import { BottomNav } from "@/components/bottom-nav"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { useI18n } from "@/contexts/i18n-context"

// status "live" = fully working end to end. Switch a line to "live" only when its real implementation ships.
const SERVICES = [
  { key: "syndic", href: "/services/syndic", icon: Building2, status: "live" },
  { key: "notifications", href: "/notifications", icon: Bell, status: "live" },
  { key: "rentals", href: "/services/rentals", icon: KeyRound, status: "live" },
  { key: "letters", href: "/services/letters", icon: FileText, status: "live" },
  { key: "documents", href: "/services/documents", icon: FileText, status: "live" },
  { key: "scanner", href: "/services/scanner", icon: ScanLine, status: "live" },
  { key: "identity", href: "/services/identity", icon: IdCard, status: "live" },
  { key: "company", href: "/services/company-lookup", icon: Search, status: "soon" },
  { key: "verification", href: "/services/verification", icon: ShieldCheck, status: "soon" },
    { key: "payments", href: "/services/payments", icon: Wallet, status: "live" },
  { key: "support", href: "/services/support", icon: LifeBuoy, status: "live" },
] as const

export default function ServicesPage() {
  const router = useRouter()
  const { t } = useI18n()
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container space-y-4 px-4 pb-24 pt-6">
        <div>
          <h1 className="text-2xl font-bold">{t("nav.services")}</h1>
          <p className="text-sm text-muted-foreground">{t("services.subtitle")}</p>
        </div>
        {SERVICES.map((s) => {
          const live = s.status === "live"
          return (
            <Card key={s.key} className={live ? "cursor-pointer transition-colors hover:bg-accent/10" : "opacity-60"} onClick={() => live && router.push(s.href)}>
              <CardContent className="flex items-center gap-4 p-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <s.icon className="h-6 w-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="font-semibold">{t("svc." + s.key)}</p>
                    {!live && <Badge variant="secondary">{t("common.soon")}</Badge>}
                  </div>
                  <p className="text-sm text-muted-foreground">{t("svc." + s.key + ".desc")}</p>
                </div>
                {live && <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground rtl:rotate-180" />}
              </CardContent>
            </Card>
          )
        })}
      </main>
      <BottomNav />
    </div>
  )
}
