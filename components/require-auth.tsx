"use client"

import type { ReactNode } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { usePiAuth } from "@/contexts/pi-auth-context"
import { useI18n } from "@/contexts/i18n-context"

export function RequireAuth({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading, login, error } = usePiAuth()
  const { t } = useI18n()
  if (isAuthenticated) return <>{children}</>
  return (
    <Card className="mx-auto mt-8 max-w-md">
      <CardContent className="space-y-4 p-6 text-center">
        <p className="text-lg font-semibold">{t("auth.required")}</p>
        <p className="text-sm text-muted-foreground">{t("auth.requiredHint")}</p>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button onClick={() => login()} disabled={isLoading} className="w-full">
          {isLoading && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
          {t("auth.signin")}
        </Button>
      </CardContent>
    </Card>
  )
}
