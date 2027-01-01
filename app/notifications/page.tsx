"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { AlertTriangle, Bell, Briefcase, Building2, CheckCheck, CreditCard, DoorOpen, FileText, Gift, Inbox, LifeBuoy, MapPin, Megaphone, Receipt, ShieldAlert, Star, Users, type LucideIcon } from "lucide-react"
import { Header } from "@/components/header"
import { BottomNav } from "@/components/bottom-nav"
import { RequireAuth } from "@/components/require-auth"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/contexts/i18n-context"
import { usePiAuth } from "@/contexts/pi-auth-context"
import { api } from "@/lib/api-client"
import { localizeNotification } from "@/lib/error-i18n"
import { TodoList } from "@/components/reminders/todo-list"
import { ExpiriesManager } from "@/components/reminders/expiries"

const KIND_ICON: Record<string, LucideIcon> = {
  announcement: Megaphone, document: FileText, incident: AlertTriangle, invoice: Receipt, meeting: Users,
  payment: CreditCard, places: MapPin, portal: DoorOpen, pro_request: Inbox, pro_review: Star, pro_job: Briefcase,
  pro_hidden: ShieldAlert, pro_suspended: ShieldAlert, pro_photo_hidden: ShieldAlert, referral: Gift, support: LifeBuoy, syndic: Building2,
}
const KIND_TONE: Record<string, string> = {
  pro_review: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200",
  incident: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200",
  pro_hidden: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200",
  pro_suspended: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200",
  pro_photo_hidden: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200",
  invoice: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200",
  payment: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200",
}

interface Item { id: number; kind: string; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string }

function NotificationsList() {
  const { t, uiLang: lang } = useI18n()
  const { isAuthenticated } = usePiAuth()
  const router = useRouter()
  const [items, setItems] = useState<Item[] | null>(null)
  const [err, setErr] = useState("")
  const [onlyUnread, setOnlyUnread] = useState(false)

  const load = useCallback(() => {
    api<{ items: Item[] }>("/api/notifications").then((d) => setItems(d.items)).catch((e) => setErr(e.message))
  }, [])
  useEffect(() => { if (isAuthenticated) load() }, [isAuthenticated, load])

  const open = async (n: Item) => {
    if (!n.read_at) await api("/api/notifications", { method: "POST", body: { ids: [n.id] } }).catch(() => {})
    if (n.link) router.push(n.link)
    else load()
  }
  const readAll = async () => {
    await api("/api/notifications", { method: "POST", body: { all: true } }).catch(() => {})
    load()
  }

  const [todoKey, setTodoKey] = useState(0)
  const unreadCount = items ? items.filter((i) => !i.read_at).length : 0
  const when = (raw: string) => new Date(raw.replace(" ", "T") + "Z")
  const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  const now = new Date()
  const shown = (items ?? []).filter((i) => !onlyUnread || !i.read_at)
  const today = shown.filter((i) => sameDay(when(i.created_at), now))
  const earlier = shown.filter((i) => !sameDay(when(i.created_at), now))

  const renderItem = (raw: Item) => {
    const n = { ...raw, ...localizeNotification(raw.title, raw.body) }
    const d = when(n.created_at)
    const label = sameDay(d, now)
      ? d.toLocaleTimeString(lang, { hour: "numeric", minute: "2-digit" })
      : d.toLocaleDateString(lang, { month: "short", day: "numeric" })
    const Icon = KIND_ICON[n.kind] ?? Bell
    const unread = !n.read_at
    return (
      <button key={n.id} type="button" onClick={() => open(n)}
        className={`flex w-full items-center gap-3 border-b px-3 py-3 text-start last:border-b-0 ${unread ? "bg-primary/5" : ""}`}>
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${KIND_TONE[n.kind] ?? "bg-primary/10 text-primary"}`}><Icon className="h-4 w-4" /></span>
        <span className="min-w-0 flex-1">
          <span className={`block text-sm ${unread ? "font-semibold" : "font-medium text-muted-foreground"}`}>{n.title}</span>
          {n.body && <span className="block truncate text-xs text-muted-foreground">{n.body}</span>}
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1.5">
          <span className="text-[11px] text-muted-foreground">{label}</span>
          {unread && <span className="h-2 w-2 rounded-full bg-primary" />}
        </span>
      </button>
    )
  }
  const group = (title: string, list: Item[]) => list.length === 0 ? null : (
    <section className="space-y-1.5">
      <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h2>
      <div className="overflow-hidden rounded-xl border bg-card">{list.map(renderItem)}</div>
    </section>
  )

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{t("nav.notifications")}</h1>
        {unreadCount > 0 && (
          <Button variant="outline" size="sm" className="gap-2" onClick={readAll}>
            <CheckCheck className="h-4 w-4" /> {t("notif.readAll")}
          </Button>
        )}
      </div>
      {items && items.length > 0 && (
        <div className="flex gap-2">
          <button type="button" aria-pressed={!onlyUnread} onClick={() => setOnlyUnread(false)}
            className={`rounded-full border px-4 py-1.5 text-sm ${!onlyUnread ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}>{t("notif.all")}</button>
          <button type="button" aria-pressed={onlyUnread} onClick={() => setOnlyUnread(true)}
            className={`rounded-full border px-4 py-1.5 text-sm ${onlyUnread ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}>{t("notif.unreadN", { n: unreadCount })}</button>
        </div>
      )}
      {err && <p className="text-sm text-destructive">{err}</p>}
      {items === null && !err && <p className="text-sm text-muted-foreground">{t("common.loading")}</p>}
      {items && items.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-xl border bg-card p-8 text-muted-foreground"><Bell className="h-8 w-8" />{t("notif.empty")}</div>
      )}
      {items && items.length > 0 && shown.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{t("notif.allRead")}</p>}
      {group(t("notif.today"), today)}
      {group(t("notif.earlier"), earlier)}
      <TodoList key={todoKey} />
      <ExpiriesManager onChange={() => setTodoKey((k) => k + 1)} />
    </div>
  )
}

export default function NotificationsPage() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container px-4 pb-24 pt-6">
        <RequireAuth>
          <NotificationsList />
        </RequireAuth>
      </main>
      <BottomNav />
    </div>
  )
}
