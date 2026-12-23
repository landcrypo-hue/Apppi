"use client"

import { useCallback, useEffect, useState, type ReactNode } from "react"
import { Loader2, Lock, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useI18n } from "@/contexts/i18n-context"
import { usePiAuth } from "@/contexts/pi-auth-context"
import { getVault, lockVault, notifyVaultChanged, subscribeVault, touchVault, type Vault } from "@/lib/vault/vault"
import { inputCls } from "@/components/syndic/common"

// Hook: tracks the shared vault and keeps the auto-lock timer alive while the user interacts.
export function useVault() {
  const { userData } = usePiAuth()
  const uid = userData?.id ?? ""
  const [, setTick] = useState(0)
  useEffect(() => subscribeVault(() => setTick((n) => n + 1)), [])
  useEffect(() => {
    const bump = () => {
      if (uid && getVault(uid).unlocked) touchVault()
    }
    window.addEventListener("pointerdown", bump)
    window.addEventListener("keydown", bump)
    return () => {
      window.removeEventListener("pointerdown", bump)
      window.removeEventListener("keydown", bump)
    }
  }, [uid])
  return uid ? getVault(uid) : null
}

export function VaultGate({ children }: { children: (vault: Vault) => ReactNode }) {
  const { t } = useI18n()
  const vault = useVault()
  const [state, setState] = useState<"loading" | "create" | "locked" | "error">("loading")
  const [pin, setPin] = useState("")
  const [pin2, setPin2] = useState("")
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState("")
  const [confirmErase, setConfirmErase] = useState(false)

  const refresh = useCallback(async () => {
    if (!vault) return
    try {
      setState((await vault.exists()) ? "locked" : "create")
    } catch {
      setState("error")
    }
  }, [vault])
  useEffect(() => {
    refresh()
  }, [refresh])
  useEffect(() => {
    if (state === "locked") setPin("")
  }, [state])

  if (!vault) return null
  if (vault.unlocked) return <>{children(vault)}</>
  if (state === "loading") return <Loader2 className="mx-auto mt-10 h-6 w-6 animate-spin" />
  if (state === "error")
    return (
      <Card>
        <CardContent className="p-6 text-center text-sm text-destructive">{t("vault.unavailable")}</CardContent>
      </Card>
    )

  const explain = (e: unknown) => {
    const m = e instanceof Error ? e.message : ""
    if (m.startsWith("LOCKED:")) return t("vault.tryLater", { s: m.slice(7) })
    if (m === "PIN_FORMAT") return t("vault.pinFormat")
    return t("vault.unavailable")
  }

  const submit = async () => {
    setMsg("")
    setBusy(true)
    try {
      if (state === "create") {
        if (pin !== pin2) {
          setMsg(t("vault.mismatch"))
          return
        }
        await vault.create(pin)
      } else if (!(await vault.unlock(pin))) {
        setMsg(t("vault.wrongPin"))
        return
      }
      touchVault()
      setState("locked")
      setPin("")
      setPin2("")
      notifyVaultChanged()
    } catch (e) {
      setMsg(explain(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardContent className="space-y-4 p-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary">{state === "create" ? <ShieldCheck className="h-7 w-7" /> : <Lock className="h-7 w-7" />}</div>
          <h2 className="text-lg font-semibold">{state === "create" ? t("vault.createTitle") : t("vault.unlockTitle")}</h2>
          <p className="text-sm text-muted-foreground">{state === "create" ? t("vault.createHint") : t("vault.unlockHint")}</p>
        </div>
        <input type="password" inputMode="numeric" autoComplete="off" className={inputCls} placeholder={t("vault.pin")} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 12))} onKeyDown={(e) => e.key === "Enter" && state === "locked" && submit()} />
        {state === "create" && <input type="password" inputMode="numeric" autoComplete="off" className={inputCls} placeholder={t("vault.pinConfirm")} value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, "").slice(0, 12))} />}
        {msg && <p className="text-sm text-destructive">{msg}</p>}
        <Button className="w-full" disabled={busy || pin.length < 6} onClick={submit}>
          {busy && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
          {state === "create" ? t("vault.create") : t("vault.unlock")}
        </Button>
        <p className="text-xs text-muted-foreground">{t("vault.privacy")}</p>
        {state === "locked" && (
          <div className="border-t pt-3 text-center">
            {!confirmErase ? (
              <button className="text-xs text-muted-foreground underline" onClick={() => setConfirmErase(true)}>
                {t("vault.forgot")}
              </button>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-destructive">{t("vault.eraseWarn")}</p>
                <div className="flex gap-2">
                  <Button variant="outline" className="flex-1" onClick={() => setConfirmErase(false)}>
                    {t("common.cancel")}
                  </Button>
                  <Button
                    variant="destructive"
                    className="flex-1"
                    onClick={async () => {
                      await vault.eraseAll()
                      setConfirmErase(false)
                      setMsg("")
                      setState("create")
                      notifyVaultChanged()
                    }}
                  >
                    {t("vault.erase")}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export { lockVault }
