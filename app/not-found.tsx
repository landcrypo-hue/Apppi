"use client"

import Link from "next/link"
import { SearchX } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/contexts/i18n-context"

export default function NotFound() {
  const { t } = useI18n()
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary"><SearchX className="h-7 w-7" /></div>
      <h1 className="text-xl font-bold">{t("err.notFoundTitle")}</h1>
      <p className="text-sm text-muted-foreground">{t("err.notFoundBody")}</p>
      <Button asChild><Link href="/">{t("err.goHome")}</Link></Button>
    </main>
  )
}
