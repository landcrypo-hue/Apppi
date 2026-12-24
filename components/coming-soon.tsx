"use client"

import Link from "next/link"
import { Clock } from "lucide-react"
import { Header } from "@/components/header"
import { BottomNav } from "@/components/bottom-nav"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useI18n } from "@/contexts/i18n-context"

// Honest placeholder for services that need an official partner or data source.
export function ComingSoon({ svc }: { svc: string }) {
  const { t } = useI18n()
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container px-4 pb-24 pt-6">
        <Card>
          <CardContent className="space-y-4 p-8 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Clock className="h-7 w-7" />
            </div>
            <h1 className="text-xl font-bold">{t("svc." + svc)}</h1>
            <p className="font-medium">{t("soon.title")}</p>
            <p className="text-sm text-muted-foreground">{t("soon.body")}</p>
            <Button asChild variant="outline">
              <Link href="/services">{t("soon.back")}</Link>
            </Button>
          </CardContent>
        </Card>
      </main>
      <BottomNav />
    </div>
  )
}
