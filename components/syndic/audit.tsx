"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useI18n } from "@/contexts/i18n-context"
import { api } from "@/lib/api-client"
import { Empty, ErrorNote, Loading, useLoad, type Row, type TabProps } from "./common"

// Who did what in the residence (visible to the whole bureau).
export function AuditTab({ rid }: TabProps) {
  const { t, date } = useI18n()
  const first = useLoad(() => api<{ entries: Row[]; more: boolean; next: number }>(`/api/syndic/residences/${rid}/audit`), [rid])
  const [extra, setExtra] = useState<Row[]>([])
  const [more, setMore] = useState<boolean | null>(null)
  const [next, setNext] = useState(0)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  if (first.loading) return <Loading />
  if (first.error) return <ErrorNote message={first.error} />
  const list = [...(first.data?.entries ?? []), ...extra]
  const hasMore = more ?? first.data?.more ?? false
  const off = more === null ? first.data?.next ?? 0 : next
  const loadMore = async () => {
    setBusy(true); setErr("")
    try {
      const r = await api<{ entries: Row[]; more: boolean; next: number }>(`/api/syndic/residences/${rid}/audit?offset=${off}`)
      setExtra((x) => [...x, ...r.entries]); setMore(r.more); setNext(r.next)
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">{t("aud.hint")}</p>
      {list.length === 0 ? <Empty text={t("aud.empty")} /> : list.map((e) => (
        <Card key={e.id}>
          <CardContent className="space-y-0.5 p-3">
            <p className="text-sm font-medium">{t("aud." + e.action)}</p>
            {e.detail && <p className="break-words text-xs text-muted-foreground">{e.detail}</p>}
            <p className="text-xs text-muted-foreground">{e.actor_name} · {date(e.created_at)}</p>
          </CardContent>
        </Card>
      ))}
      <ErrorNote message={err} />
      {hasMore && <Button variant="outline" className="w-full" disabled={busy} onClick={loadMore}>{t("aud.more")}</Button>}
    </div>
  )
}
