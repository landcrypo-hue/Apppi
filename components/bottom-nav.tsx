"use client"

import { Bell, Building2, Home, LayoutGrid, User } from "lucide-react"
import { usePathname, useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/contexts/i18n-context"

export function BottomNav() {
  const router = useRouter()
  const pathname = usePathname() ?? ""
  const { t } = useI18n()
  const items = [
    { href: "/", icon: Home, label: t("nav.home"), match: (p: string) => p === "/" },
    { href: "/services/syndic", icon: Building2, label: t("nav.syndic"), match: (p: string) => p.startsWith("/services/syndic") },
    { href: "/notifications", icon: Bell, label: t("nav.notifications"), match: (p: string) => p.startsWith("/notifications") },
    { href: "/profile", icon: User, label: t("nav.profile"), match: (p: string) => p.startsWith("/profile") },
    { href: "/services", icon: LayoutGrid, label: t("nav.services"), match: (p: string) => p.startsWith("/services") && !p.startsWith("/services/syndic") },
  ]
  return (
    <nav aria-label="Main" className="fixed bottom-0 left-0 right-0 z-30 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur supports-[backdrop-filter]:bg-card/80">
      <div className="mx-auto flex h-16 max-w-lg items-center justify-around px-2">
        {items.map((i) => (
          <Button
            key={i.href}
            variant="ghost"
            size="sm"
            className={`h-auto flex-col gap-1 py-2 ${i.match(pathname) ? "text-primary" : "text-muted-foreground"}`}
            aria-current={i.match(pathname) ? "page" : undefined}
            onClick={() => router.push(i.href)}
          >
            <i.icon className="h-5 w-5" />
            <span className="text-xs">{i.label}</span>
          </Button>
        ))}
      </div>
    </nav>
  )
}
