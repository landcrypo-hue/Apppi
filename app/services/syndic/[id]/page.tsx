"use client"

import { useEffect, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { Header } from "@/components/header"
import { BottomNav } from "@/components/bottom-nav"
import { RequireAuth } from "@/components/require-auth"
import { ErrorNote, Loading, useLoad, type Row } from "@/components/syndic/common"
import { SubscriptionCard } from "@/components/syndic/subscription"
import { OverviewTab, UnitsTab, MembersTab } from "@/components/syndic/tabs-a"
import { ChargesTab, InvoicesTab } from "@/components/syndic/tabs-b"
import { ArrearsTab } from "@/components/syndic/arrears"
import { SuppliersTab } from "@/components/syndic/suppliers"
import { AuditTab } from "@/components/syndic/audit"
import { DocumentsTab, ExpensesTab, IncidentsTab, NewsTab, SettingsTab } from "@/components/syndic/tabs-c"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/contexts/i18n-context"
import { api } from "@/lib/api-client"

const MANAGER_TABS = ["overview", "units", "members", "charges", "invoices", "arrears", "expenses", "suppliers", "documents", "incidents", "news", "audit", "settings"]
const MEMBER_TABS = ["overview", "invoices", "units", "expenses", "documents", "incidents", "news"]

function Residence({ rid }: { rid: string }) {
  const { t } = useI18n()
  const router = useRouter()
  const r = useLoad(() => api<Row>(`/api/syndic/residences/${rid}`), [rid])
  const [tab, setTab] = useState("overview")

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("tab")
    if (q) setTab(q)
  }, [])

  if (r.loading) return <Loading />
  if (!r.data) return <ErrorNote message={r.error} />
  const role = r.data.role as string
  const residence = r.data.residence as Row
  const tabs = role === "manager" ? MANAGER_TABS : MEMBER_TABS
  const active = tabs.includes(tab) ? tab : "overview"
  const title = (r.data.title as string | null | undefined) ?? (role === "manager" ? "treasurer" : null)
  const props = { rid, role, title, currency: residence.currency as string, reloadResidence: r.reload }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" onClick={() => router.push("/services/syndic")} aria-label={t("common.back")}><ArrowLeft className="h-5 w-5 rtl:rotate-180" /></Button>
        <div className="min-w-0">
          <h1 className="truncate text-xl font-bold">{residence.name}</h1>
          <p className="truncate text-xs text-muted-foreground">{[residence.address, residence.city].filter(Boolean).join(", ")} · {role === "manager" ? t("title." + title) : t("role." + role)}</p>
        </div>
      </div>
      {r.data.subscription && <SubscriptionCard rid={rid} role={role} sub={r.data.subscription as Row} onChanged={r.reload} />}
      <div className="-mx-4 overflow-x-auto px-4">
        <div className="flex w-max gap-2 pb-1">
          {tabs.map((k) => (
            <Button key={k} size="sm" variant={active === k ? "default" : "outline"} onClick={() => setTab(k)}>
              {t("tab." + k)}
            </Button>
          ))}
        </div>
      </div>
      <div key={active}>
        {active === "overview" && <OverviewTab {...props} />}
        {active === "units" && <UnitsTab {...props} />}
        {active === "members" && <MembersTab {...props} />}
        {active === "charges" && <ChargesTab {...props} />}
        {active === "invoices" && <InvoicesTab {...props} />}
        {active === "arrears" && <ArrearsTab {...props} />}
        {active === "expenses" && <ExpensesTab {...props} />}
        {active === "suppliers" && <SuppliersTab {...props} />}
        {active === "documents" && <DocumentsTab {...props} />}
        {active === "incidents" && <IncidentsTab {...props} />}
        {active === "news" && <NewsTab {...props} />}
        {active === "audit" && <AuditTab {...props} />}
        {active === "settings" && <SettingsTab {...props} />}
      </div>
    </div>
  )
}

export default function ResidencePage() {
  const params = useParams<{ id: string }>()
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container px-4 pb-24 pt-6">
        <RequireAuth>
          <Residence rid={params.id} />
        </RequireAuth>
      </main>
      <BottomNav />
    </div>
  )
}
