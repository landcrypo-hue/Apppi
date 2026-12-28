"use client"

import { PlanCard } from "@/components/plan-card"
import { ReferralCard } from "@/components/referral/referral-card"
import { MyDataCard } from "@/components/account/my-data-card"
import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useTheme } from "next-themes"
import { Bell, Building2, ChevronRight, FileText, LogOut, Monitor, Moon, ShieldCheck, Sun, UserCog, type LucideIcon } from "lucide-react"
import { Header } from "@/components/header"
import { BottomNav } from "@/components/bottom-nav"
import { RequireAuth } from "@/components/require-auth"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/contexts/i18n-context"
import { usePiAuth } from "@/contexts/pi-auth-context"
import { api } from "@/lib/api-client"

function ThemeButton() {
  const { t } = useI18n()
  const { theme, setTheme } = useTheme()
  const order = ["light", "dark", "system"]
  const next = order[(order.indexOf(theme ?? "system") + 1) % order.length]
  const Icon = theme === "dark" ? Moon : theme === "light" ? Sun : Monitor
  const label = `${t("menu.theme")}: ${t("theme." + (theme === "dark" ? "dark" : theme === "light" ? "light" : "system"))}`
  return (
    <button type="button" aria-label={label} title={label} onClick={() => setTheme(next)}
      className="flex h-10 w-10 items-center justify-center rounded-full border bg-card text-primary active:bg-muted">
      <Icon className="h-5 w-5" />
    </button>
  )
}

function ProfileBody() {
  const { t } = useI18n()
  const { userData, logout } = usePiAuth()
  const router = useRouter()
  const [unread, setUnread] = useState(0)
  useEffect(() => {
    api<{ unread: number }>("/api/notifications").then((d) => setUnread(d.unread)).catch(() => {})
  }, [])

  const Row = ({ icon: Icon, label, onClick, badge }: { icon: LucideIcon; label: string; onClick: () => void; badge?: number }) => (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 border-b px-4 py-3 text-start text-sm last:border-b-0 active:bg-muted">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Icon className="h-[18px] w-[18px]" /></span>
      <span className="flex-1">{label}</span>
      {!!badge && badge > 0 && <span className="rounded-full bg-destructive px-2 text-xs text-white">{badge}</span>}
      <ChevronRight className="h-4 w-4 text-muted-foreground rtl:rotate-180" />
    </button>
  )

  return (
    <div className="space-y-4">
      <ReferralCard />
      <div className="flex items-center gap-3 rounded-xl border bg-card p-3">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/10 text-lg font-bold text-primary">
          {(userData?.username ?? "?").slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold">@{userData?.username}</p>
          <p className="text-xs text-muted-foreground">{t("profile.piAccount")}</p>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <Row icon={Bell} label={t("nav.notifications")} badge={unread} onClick={() => router.push("/notifications")} />
        <Row icon={Building2} label={t("home.myResidences")} onClick={() => router.push("/services/syndic")} />
        <Row icon={UserCog} label={t("svc.prosme")} onClick={() => router.push("/services/pros/me")} />
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <Row icon={ShieldCheck} label={t("legal.privacy")} onClick={() => router.push("/privacy-policy")} />
        <Row icon={FileText} label={t("legal.terms")} onClick={() => router.push("/terms-of-service")} />
      </div>

      <PlanCard plan="storage" always />
      <MyDataCard />

      <Button variant="outline" className="w-full gap-2 border-destructive/40 bg-destructive/10 font-medium text-destructive hover:bg-destructive/15 hover:text-destructive" onClick={() => { logout(); router.push("/") }}>
        <LogOut className="h-4 w-4" /> {t("menu.logout")}
      </Button>
    </div>
  )
}

export default function ProfilePage() {
  const { t } = useI18n()
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container space-y-4 px-4 pb-24 pt-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">{t("nav.profile")}</h1>
          <ThemeButton />
        </div>
        <RequireAuth>
          <ProfileBody />
        </RequireAuth>
      </main>
      <BottomNav />
    </div>
  )
}
