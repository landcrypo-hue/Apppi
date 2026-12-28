"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Bell, Building2, FileText, FolderOpen, Globe, HelpCircle, Home, LockKeyhole, LogOut, Mail, Menu, ScanLine, ShieldCheck, Users, UserCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { usePiAuth } from "@/contexts/pi-auth-context"
import { useI18n } from "@/contexts/i18n-context"
import { LANGS } from "@/lib/i18n"
import { api } from "@/lib/api-client"

export function Header() {
  const { isAuthenticated, userData, reinitialize, logout } = usePiAuth()
  const { t, lang, setLang, dir } = useI18n()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [unread, setUnread] = useState(0)

  useEffect(() => {
    if (!isAuthenticated) {
      setUnread(0)
      return
    }
    let stop = false
    const load = () =>
      Promise.all([
        api<{ unread: number }>("/api/notifications").then((d) => d.unread).catch(() => 0),
        api<{ todo: number }>("/api/reminders").then((d) => d.todo).catch(() => 0),
      ]).then(([n, todo]) => !stop && setUnread(n + todo))
    load()
    const timer = setInterval(load, 60_000)
    return () => {
      stop = true
      clearInterval(timer)
    }
  }, [isAuthenticated])

  const go = (href: string) => {
    setOpen(false)
    router.push(href)
  }

  const doLogout = () => {
    setOpen(false)
    logout()
    router.push("/")
  }

  const tools = [
    { href: "/services/documents", icon: FolderOpen, label: t("svc.documents") },
    { href: "/services/letters", icon: Mail, label: t("svc.letters") },
    { href: "/services/scanner", icon: ScanLine, label: t("svc.scanner") },
    { href: "/services/identity", icon: LockKeyhole, label: t("svc.identity") },
    { href: "/services/rentals", icon: Home, label: t("svc.rentals") },
    { href: "/services/syndic", icon: Building2, label: t("nav.syndic") },
    { href: "/services/pros", icon: Users, label: t("svc.pros") },
  ]
  const about = [
    { href: "/privacy-policy", icon: ShieldCheck, label: t("legal.privacy") },
    { href: "/terms-of-service", icon: FileText, label: t("legal.terms") },
    { href: "/services/support", icon: HelpCircle, label: t("svc.support") },
  ]
  const rowCls = "flex w-full items-center gap-3 border-b px-4 py-3 text-start text-sm last:border-b-0 active:bg-muted"

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/60">
      <div className="container flex h-16 items-center justify-between px-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" aria-label={t("menu.open")} onClick={() => setOpen(true)}>
            <Menu className="h-5 w-5" />
          </Button>
          <button type="button" className="flex items-center gap-2" onClick={() => go("/")}>
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-primary to-accent text-primary-foreground">
              <span className="text-lg font-bold">E</span>
            </div>
            <div className="flex flex-col text-start">
              <span className="text-lg font-bold leading-none">Eservices</span>
              <span className="text-xs text-muted-foreground">Pi Powered</span>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="group data-[state=open]:bg-primary/15 data-[state=open]:text-primary" aria-label={t("menu.language")}>
                <Globe className="h-5 w-5 transition-transform duration-300 group-data-[state=open]:rotate-180" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>{t("menu.language")}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {LANGS.map((l) => (
                <DropdownMenuItem key={l.code} onClick={() => setLang(l.code)}>
                  {l.label} {lang === l.code ? "✓" : ""}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {isAuthenticated && (
            <Button variant="ghost" size="icon" className="relative hover:bg-primary/10" aria-label={t("nav.notifications")} onClick={() => go("/notifications")}>
              <Bell className={`h-5 w-5 origin-top ${unread > 0 ? "bell-ring text-primary" : ""}`} />
              {unread > 0 && (
                <span className="absolute -top-0.5 -end-0.5 flex h-4 min-w-4 animate-[badge-pop_0.35s_ease-out] items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-white">
                  {unread > 9 ? "9+" : unread}
                </span>
              )}
            </Button>
          )}

          {isAuthenticated && userData ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-2 bg-transparent data-[state=open]:border-primary data-[state=open]:bg-primary/10 data-[state=open]:ring-2 data-[state=open]:ring-primary/25">
                  <UserCircle className="h-4 w-4 text-primary" />
                  <span className="max-w-24 truncate">@{userData.username}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>{t("menu.account")}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => go("/profile")}>{t("nav.profile")}</DropdownMenuItem>
                <DropdownMenuItem onClick={doLogout}>{t("menu.logout")}</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Button size="sm" onClick={() => reinitialize()}>
              {t("auth.signin")}
            </Button>
          )}
        </div>
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side={dir === "rtl" ? "right" : "left"} className="w-72 gap-0 overflow-y-auto p-0">
          <SheetHeader className="border-b p-4 text-start">
            <SheetTitle>Eservices</SheetTitle>
            {isAuthenticated && userData && <p className="text-sm text-muted-foreground">@{userData.username}</p>}
          </SheetHeader>
          <p className="px-4 pb-1.5 pt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("menu.tools")}</p>
          <nav className="mx-3 overflow-hidden rounded-xl border bg-card">
            {tools.map((n) => (
              <button key={n.href} type="button" className={rowCls} onClick={() => go(n.href)}>
                <n.icon className="h-5 w-5 text-muted-foreground" />
                {n.label}
              </button>
            ))}
          </nav>
          <p className="px-4 pb-1.5 pt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("menu.about")}</p>
          <nav className="mx-3 overflow-hidden rounded-xl border bg-card">
            {about.map((n) => (
              <button key={n.href} type="button" className={rowCls} onClick={() => go(n.href)}>
                <n.icon className="h-5 w-5 text-muted-foreground" />
                {n.label}
              </button>
            ))}
          </nav>
          <div className="p-3 pt-4">
            {isAuthenticated ? (
              <Button variant="outline" className="w-full gap-2" onClick={doLogout}>
                <LogOut className="h-4 w-4" />
                {t("menu.logout")}
              </Button>
            ) : (
              <Button className="w-full" onClick={() => { setOpen(false); reinitialize() }}>
                {t("auth.signin")}
              </Button>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </header>
  )
}
