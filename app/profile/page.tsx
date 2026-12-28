"use client"

import { PlanCard } from "@/components/plan-card"
import { ReferralCard } from "@/components/referral/referral-card"
import { MyDataCard } from "@/components/account/my-data-card"
import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useTheme } from "next-themes"
import { Bell, Building2, ChevronRight, Database, FileText, LogOut, ShieldCheck, UserCog, type LucideIcon } from "lucide-react"
import { Header } from "@/components/header"
import { BottomNav } from "@/components/bottom-nav"
import { RequireAuth } from "@/components/require-auth"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/contexts/i18n-context"
import { usePiAuth } from "@/contexts/pi-auth-context"
import { LANGS } from "@/lib/i18n"
import { api } from "@/lib/api-client"

function ProfileBody() {
  const { t, lang, setLang } = useI18n()
  const { userData, logout } = usePiAuth()
  const { theme, setTheme } = useTheme()
  const router = useRouter()
  const [unread, setUnread] = useState(0)
  useEffect(() => {
    api<{ unread: number }>("/api/notifications").then((d) => setUnread(d.unread)).catch(() => {})
  }, [])

  const Row = ({ icon: Icon, label, onClick, badge }: { icon: LucideIcon; label: string; onClick: () => void; badge?: number }) => (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 border-b px-4 py-3 text-start text-sm last:border-b-0 active:bg-muted">
      <Icon className="h-5 w-5 text-muted-foreground" />
      <span className="flex-1">{label}</span>
      {!!badge && badge > 0 && <span className="rounded-full bg-destructive px-2 text-xs text-white">{badge}</span>}
      <ChevronRight className="h-4 w-4 text-muted-foreground rtl:rotate-180" />
    </button>
  )
  const seg = (on: boolean) => `rounded-lg px-2 py-2 text-sm ${on ? "bg-primary text-primary-foreground" : "bg-muted"}`
  const goData = () => document.getElementById("my-data")?.scrollIntoView({ behavior: "smooth", block: "start" })

  return (
    <div className="space-y-4">
      <ReferralCard />
      <div className="flex items-center gap-4 rounded-xl border bg-card p-4">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xl font-bold text-primary">
          {(userData?.username ?? "?").slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold">@{userData?.username}</p>
          <p className="text-xs text-muted-foreground">{t("profile.piAccount")}</p>
        </div>
      </div>

      <div className="space-y-3 rounded-xl border bg-card p-4">
        <p className="text-sm font-medium">{t("menu.language")}</p>
        <div className="grid grid-cols-3 gap-2">
          {LANGS.map((l) => (
            <button key={l.code} type="button" aria-pressed={lang === l.code} className={seg(lang === l.code)} onClick={() => setLang(l.code)}>{l.label}</button>
          ))}
        </div>
        <p className="border-t pt-3 text-sm font-medium">{t("menu.appearance")}</p>
        <div className="grid grid-cols-3 gap-2">
          {[
            { v: "light", label: t("theme.light") },
            { v: "dark", label: t("theme.dark") },
            { v: "system", label: t("theme.system") },
          ].map((o) => (
            <button key={o.v} type="button" aria-pressed={theme === o.v} className={seg(theme === o.v)} onClick={() => setTheme(o.v)}>{o.label}</button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <Row icon={Bell} label={t("nav.notifications")} badge={unread} onClick={() => router.push("/notifications")} />
        <Row icon={Building2} label={t("home.myResidences")} onClick={() => router.push("/services/syndic")} />
        <Row icon={UserCog} label={t("svc.prosme")} onClick={() => router.push("/services/pros/me")} />
        <Row icon={Database} label={t("acc.title")} onClick={goData} />
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <Row icon={ShieldCheck} label={t("legal.privacy")} onClick={() => router.push("/privacy-policy")} />
        <Row icon={FileText} label={t("legal.terms")} onClick={() => router.push("/terms-of-service")} />
      </div>

      <PlanCard plan="storage" always />
      <div id="my-data"><MyDataCard /></div>

      <Button variant="outline" className="w-full gap-2 border-destructive/40 text-destructive hover:text-destructive" onClick={() => { logout(); router.push("/") }}>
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
        <h1 className="text-2xl font-bold">{t("nav.profile")}</h1>
        <RequireAuth>
          <ProfileBody />
        </RequireAuth>
      </main>
      <BottomNav />
    </div>
  )
}
