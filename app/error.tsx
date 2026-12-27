"use client"

import Link from "next/link"
import { TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/contexts/i18n-context"

// Shown when a screen crashes. Nothing the user entered is lost on the server; reloading the screen is safe.
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useI18n()
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-destructive/10 text-destructive"><TriangleAlert className="h-7 w-7" /></div>
      <h1 className="text-xl font-bold">{t("err.crashTitle")}</h1>
      <p className="text-sm text-muted-foreground">{t("err.crashBody")}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={reset}>{t("err.retry")}</Button>
        <Button asChild variant="outline"><Link href="/">{t("err.goHome")}</Link></Button>
      </div>
    </main>
  )
}
