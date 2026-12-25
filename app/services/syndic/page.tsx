"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Building2, ChevronRight, Plus } from "lucide-react"
import { Header } from "@/components/header"
import { BottomNav } from "@/components/bottom-nav"
import { RequireAuth } from "@/components/require-auth"
import { Empty, ErrorNote, Field, Loading, inputCls, useBusy, useLoad, type Row } from "@/components/syndic/common"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useI18n } from "@/contexts/i18n-context"
import { api } from "@/lib/api-client"

function ResidenceList() {
  const { t } = useI18n()
  const router = useRouter()
  const list = useLoad(() => api<{ residences: Row[] }>("/api/syndic/residences"), [])
  const { busy, err, run } = useBusy()
  const [show, setShow] = useState(false)
  const [f, setF] = useState({ name: "", address: "", city: "", floors: "0", currency: "MAD" })
  const create = () =>
    run(async () => {
      const r = await api<{ residence: { id: string } }>("/api/syndic/residences", { method: "POST", body: { ...f, address: f.address || undefined, city: f.city || undefined } })
      router.push(`/services/syndic/${r.residence.id}`)
    })
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">{t("svc.syndic")}</h1>
        <p className="text-sm text-muted-foreground">{t("syn.intro")}</p>
      </div>
      {!show ? (
        <Button className="w-full gap-2" onClick={() => setShow(true)}><Plus className="h-4 w-4" /> {t("syn.create")}</Button>
      ) : (
        <Card><CardContent className="space-y-3 p-4">
          <h3 className="font-semibold">{t("syn.create")}</h3>
          <Field label={t("syn.name")}><input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={t("syn.nameEx")} /></Field>
          <Field label={t("syn.address")}><input className={inputCls} value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("syn.city")}><input className={inputCls} value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Field>
            <Field label={t("syn.floors")}><input className={inputCls} inputMode="numeric" value={f.floors} onChange={(e) => setF({ ...f, floors: e.target.value })} /></Field>
          </div>
          <Field label={t("syn.currency")}><select className={inputCls} value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}>{["MAD", "EUR", "USD"].map((c) => <option key={c}>{c}</option>)}</select></Field>
          <ErrorNote message={err} />
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => setShow(false)}>{t("common.cancel")}</Button>
            <Button disabled={busy || !f.name.trim()} onClick={create}>{t("common.create")}</Button>
          </div>
        </CardContent></Card>
      )}
      {list.loading ? <Loading /> : list.error ? <ErrorNote message={list.error} /> : (list.data?.residences ?? []).length === 0 ? <Empty text={t("syn.noResidences")} /> : (
        (list.data?.residences ?? []).map((r) => (
          <Card key={r.id} className="cursor-pointer transition-colors hover:bg-accent/10" onClick={() => router.push(`/services/syndic/${r.id}`)}>
            <CardContent className="flex items-center gap-3 p-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Building2 className="h-5 w-5" /></div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{r.name}</p>
                <p className="truncate text-xs text-muted-foreground">{[r.city, t("syn.unitsCount", { n: r.unit_count })].filter(Boolean).join(" · ")}</p>
              </div>
              <Badge variant={r.role === "manager" ? "default" : "secondary"}>{t("role." + r.role)}</Badge>
              <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground rtl:rotate-180" />
            </CardContent>
          </Card>
        ))
      )}
    </div>
  )
}

export default function SyndicPage() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container px-4 pb-24 pt-6">
        <RequireAuth>
          <ResidenceList />
        </RequireAuth>
      </main>
      <BottomNav />
    </div>
  )
}
