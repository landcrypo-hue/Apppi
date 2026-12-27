"use client"

import { PlanCard } from "@/components/plan-card"
import { ReferralCard } from "@/components/referral/referral-card"
import { MyDataCard } from "@/components/account/my-data-card"
import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useTheme } from "next-themes"
import { Bell, Building2, LogOut, Monitor, Moon, Sun } from "lucide-react"
import { Header } from "@/components/header"
import { BottomNav } from "@/components/bottom-nav"
import { RequireAuth } from "@/components/require-auth"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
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

  return (
    <div className="space-y-4">
      <ReferralCard />
      <PlanCard plan="storage" always />
      <Card>
        <CardContent className="flex items-center gap-4 p-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-xl font-bold text-primary">
            {(userData?.username ?? "?").slice(0, 1).toUpperCase()}
          </div>
          <div>
            <p className="text-lg font-semibold">@{userData?.username}</p>
            <p className="text-xs text-muted-foreground">{t("profile.piAccount")}</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">{t("menu.language")}</CardTitle></CardHeader>
        <CardContent className="grid grid-cols-3 gap-2">
          {LANGS.map((l) => (
            <Button key={l.code} variant={lang === l.code ? "default" : "outline"} onClick={() => setLang(l.code)}>{l.label}</Button>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">{t("menu.theme")}</CardTitle></CardHeader>
        <CardContent className="grid grid-cols-3 gap-2">
          {[
            { v: "light", icon: Sun, label: t("theme.light") },
            { v: "dark", icon: Moon, label: t("theme.dark") },
            { v: "system", icon: Monitor, label: t("theme.system") },
          ].map((o) => (
            <Button key={o.v} variant={theme === o.v ? "default" : "outline"} className="gap-2" onClick={() => setTheme(o.v)}>
              <o.icon className="h-4 w-4" /> {o.label}
            </Button>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-2 p-4">
          <Button variant="outline" className="w-full justify-start gap-3" onClick={() => router.push("/notifications")}>
            <Bell className="h-4 w-4" /> {t("nav.notifications")} {unread > 0 && <span className="ms-auto rounded-full bg-destructive px-2 text-xs text-white">{unread}</span>}
          </Button>
          <Button variant="outline" className="w-full justify-start gap-3" onClick={() => router.push("/services/syndic")}>
            <Building2 className="h-4 w-4" /> {t("home.myResidences")}
          </Button>
        </CardContent>
      </Card>

      <MyDataCard />

      <Button variant="destructive" className="w-full gap-2" onClick={() => { logout(); router.push("/") }}>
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
