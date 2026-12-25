"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Bell, CheckCheck } from "lucide-react"
import { Header } from "@/components/header"
import { BottomNav } from "@/components/bottom-nav"
import { RequireAuth } from "@/components/require-auth"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useI18n } from "@/contexts/i18n-context"
import { usePiAuth } from "@/contexts/pi-auth-context"
import { api } from "@/lib/api-client"
import { localizeNotification } from "@/lib/error-i18n"
import { TodoList } from "@/components/reminders/todo-list"
import { ExpiriesManager } from "@/components/reminders/expiries"

interface Item { id: number; kind: string; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string }

function NotificationsList() {
  const { t, date } = useI18n()
  const { isAuthenticated } = usePiAuth()
  const router = useRouter()
  const [items, setItems] = useState<Item[] | null>(null)
  const [err, setErr] = useState("")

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
  return (
    <div className="space-y-6">
      <TodoList key={todoKey} />
      <ExpiriesManager onChange={() => setTodoKey((k) => k + 1)} />
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{t("nav.notifications")}</h1>
        {items && items.some((i) => !i.read_at) && (
          <Button variant="outline" size="sm" className="gap-2" onClick={readAll}>
            <CheckCheck className="h-4 w-4" /> {t("notif.readAll")}
          </Button>
        )}
      </div>
      {err && <p className="text-sm text-destructive">{err}</p>}
      {items === null && !err && <p className="text-sm text-muted-foreground">{t("common.loading")}</p>}
      {items && items.length === 0 && (
        <Card><CardContent className="flex flex-col items-center gap-2 p-8 text-muted-foreground"><Bell className="h-8 w-8" />{t("notif.empty")}</CardContent></Card>
      )}
      {items?.map((raw) => {
        const n = { ...raw, ...localizeNotification(raw.title, raw.body) }
        return (
        <Card key={n.id} className={n.read_at ? "opacity-70" : "border-primary/40"}>
          <CardContent className="p-0">
            <button type="button" className="w-full p-4 text-start" onClick={() => open(n)}>
              <div className="flex items-start justify-between gap-2">
                <p className="font-medium">{n.title}</p>
                {!n.read_at && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />}
              </div>
              {n.body && <p className="mt-1 text-sm text-muted-foreground">{n.body}</p>}
              <p className="mt-2 text-xs text-muted-foreground">{date(n.created_at.replace(" ", "T") + "Z")}</p>
            </button>
          </CardContent>
        </Card>
        )
      })}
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
