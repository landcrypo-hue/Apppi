"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { AlarmClock, AlertTriangle, CalendarClock, CheckCircle2, ChevronRight, MessageCircle, BellOff } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useI18n } from "@/contexts/i18n-context"
import { usePiAuth } from "@/contexts/pi-auth-context"
import { api } from "@/lib/api-client"
import { RentReminderPanel } from "@/components/reminders/rent-reminder"

export interface Reminder {
  key: string
  code: string
  severity: "urgent" | "soon" | "info"
  date: string | null
  params: Record<string, string | number>
  link: string
}

export function useReminders() {
  const { isAuthenticated } = usePiAuth()
  const [items, setItems] = useState<Reminder[] | null>(null)
  const [error, setError] = useState("")
  const load = useCallback(() => {
    api<{ items: Reminder[] }>("/api/reminders").then((d) => { setItems(d.items); setError("") }).catch((e) => setError(e.message))
  }, [])
  useEffect(() => { if (isAuthenticated) load() }, [isAuthenticated, load])
  return { items, error, reload: load }
}

// Turns a reminder into a sentence in the user's language.
export function useReminderText() {
  const { t, money } = useI18n()
  const when = (days: number) => (days === 0 ? t("rem.in.today") : t("rem.in.days", { n: days }))
  return (r: Reminder): string => {
    const p = r.params
    const v: Record<string, string | number> = { ...p }
    if (typeof p.cents === "number") v.amount = money(p.cents, String(p.cur ?? "MAD"))
    if (typeof p.days === "number") v.when = r.code.endsWith("overdue") || r.code === "doc_expired" ? t("rem.ago.days", { n: p.days }) : when(p.days)
    if (typeof p.plan === "string") v.plan = t("rem.plan." + p.plan)
    if (r.code === "lease_ended" || r.code === "syndic_expired" || r.code === "plan_expired" || r.code === "meeting_soon") {
      /* no relative date needed */
    }
    return t("rem." + r.code, v)
  }
}

const TONE = {
  urgent: { icon: AlertTriangle, cls: "border-destructive/40 bg-destructive/5", ic: "text-destructive" },
  soon: { icon: AlarmClock, cls: "border-[#c8962c]/50 bg-[#c8962c]/5", ic: "text-[#c8962c]" },
  info: { icon: CalendarClock, cls: "", ic: "text-muted-foreground" },
} as const

function Row({ r, text, onSnooze, onRemind, compact }: { r: Reminder; text: string; onSnooze?: () => void; onRemind?: () => void; compact?: boolean }) {
  const { t } = useI18n()
  const router = useRouter()
  const tone = TONE[r.severity]
  const Icon = tone.icon
  return (
    <Card className={`gap-0 py-0 ${tone.cls}`}>
      <CardContent className="space-y-2 p-3">
        <button type="button" className="flex w-full items-start gap-3 text-start" onClick={() => router.push(r.link)}>
          <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${tone.ic}`} />
          <span className="flex-1 text-sm leading-snug">{text}</span>
          <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground rtl:rotate-180" />
        </button>
        {!compact && (onRemind || onSnooze) && (
          <div className="flex flex-wrap gap-2 ps-8">
            {onRemind && <Button size="sm" className="h-8 animate-pulse gap-1.5 bg-[#25D366] text-xs font-semibold text-white shadow-sm hover:bg-[#1ebe5b] hover:animate-none" onClick={onRemind}><MessageCircle className="h-3.5 w-3.5" /> {t("rem.remind")}</Button>}
            {onSnooze && <Button size="sm" variant="outline" className="h-8 gap-1.5 border-[#c8962c] text-xs font-medium text-[#8a6416] dark:text-[#e0b04f]" onClick={onSnooze}><BellOff className="h-3.5 w-3.5" /> {t("rem.snooze")}</Button>}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export function TodoList() {
  const { t } = useI18n()
  const { items, error, reload } = useReminders()
  const text = useReminderText()
  const [panel, setPanel] = useState<string | null>(null)
  const snooze = async (key: string) => {
    await api("/api/reminders/snooze", { method: "POST", body: { key, days: 7 } }).catch(() => {})
    reload()
  }
  return (
    <section className="space-y-3" aria-label={t("rem.title")}>
      <h2 className="text-lg font-bold">{t("rem.title")}</h2>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {items === null && !error && <p className="text-sm text-muted-foreground">{t("common.loading")}</p>}
      {items && items.length === 0 && (
        <Card className="gap-0 py-0"><CardContent className="flex items-center gap-3 p-4 text-sm text-muted-foreground"><CheckCircle2 className="h-5 w-5 text-green-600" />{t("rem.empty")}</CardContent></Card>
      )}
      {items?.map((r) => (
        <div key={r.key} className="space-y-2">
          <Row r={r} text={text(r)} onSnooze={() => snooze(r.key)} onRemind={r.code === "rent_late" ? () => setPanel(panel === r.key ? null : r.key) : undefined} />
          {panel === r.key && (
            <RentReminderPanel tenant={String(r.params.tenant)} phone={String(r.params.phone || "") || null} n={Number(r.params.n)} cents={Number(r.params.cents)} cur={String(r.params.cur)} onClose={() => setPanel(null)} />
          )}
        </div>
      ))}
    </section>
  )
}

// Compact version for the home page: only what needs attention, max 3 lines.
export function TodoCard() {
  const { t } = useI18n()
  const router = useRouter()
  const { items } = useReminders()
  const text = useReminderText()
  const todo = (items ?? []).filter((i) => i.severity !== "info")
  if (!todo.length) return null
  return (
    <section className="space-y-2" aria-label={t("rem.title")}>
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[#3b4f8f] dark:text-blue-300">{t("rem.title")} · {todo.length}</h2>
        {todo.length > 3 && <button type="button" className="text-xs font-medium text-primary" onClick={() => router.push("/notifications")}>{t("rem.seeAll")}</button>}
      </div>
      {todo.slice(0, 3).map((r) => <Row key={r.key} r={r} text={text(r)} compact />)}
    </section>
  )
}
