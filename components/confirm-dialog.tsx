"use client"

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/contexts/i18n-context"

export interface ConfirmOptions {
  title?: string
  message: string
  confirmLabel?: string
  danger?: boolean
}
type Ask = (o: ConfirmOptions | string) => Promise<boolean>

const Ctx = createContext<Ask>(async (o) => (typeof window !== "undefined" ? window.confirm(typeof o === "string" ? o : o.message) : false))
export const useConfirm = () => useContext(Ctx)

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const [st, setSt] = useState<{ o: ConfirmOptions; res: (v: boolean) => void } | null>(null)
  const ask = useCallback<Ask>((o) => new Promise<boolean>((res) => setSt({ o: typeof o === "string" ? { message: o } : o, res })), [])
  const close = useCallback(
    (v: boolean) => {
      st?.res(v)
      setSt(null)
    },
    [st],
  )
  useEffect(() => {
    if (!st) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close(false)
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [st, close])

  return (
    <Ctx.Provider value={ask}>
      {children}
      {st && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-4 sm:items-center" onClick={() => close(false)}>
          <div role="alertdialog" aria-modal="true" aria-labelledby="cf-title" className="w-full max-w-sm space-y-4 rounded-2xl border bg-card p-5 text-card-foreground shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="space-y-1">
              <h2 id="cf-title" className="text-lg font-semibold">
                {st.o.title ?? (st.o.danger ? t("dialog.deleteTitle") : t("dialog.title"))}
              </h2>
              <p className="text-sm text-muted-foreground">{st.o.message}</p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => close(false)}>
                {t("common.cancel")}
              </Button>
              <Button variant={st.o.danger ? "destructive" : "default"} className="flex-1" onClick={() => close(true)}>
                {st.o.confirmLabel ?? (st.o.danger ? t("common.delete") : t("dialog.yes"))}
              </Button>
            </div>
          </div>
        </div>
      )}
    </Ctx.Provider>
  )
}
