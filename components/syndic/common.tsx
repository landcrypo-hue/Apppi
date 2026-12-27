"use client"

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { Loader2, Paperclip } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { useI18n } from "@/contexts/i18n-context"
import { uploadFile } from "@/lib/api-client"

export type Row = Record<string, any>
export interface TabProps { rid: string; role: string; title?: string | null; currency: string; reloadKey?: number; reloadResidence?: () => void }

// What a bureau title may change (the server enforces the same rules). Owners and tenants never edit.
export function perms(role: string, title?: string | null) {
  const mgr = role === "manager"
  const t = mgr ? title ?? "treasurer" : ""
  return { mgr, write: mgr && t !== "board", money: mgr && (t === "president" || t === "treasurer"), president: mgr && t === "president", readOnly: mgr && t === "board" }
}

export const inputCls =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"

export const EXPENSE_CATS = ["water", "electricity", "elevator", "cleaning", "guard", "insurance", "repairs", "garden", "admin", "reserve", "other"]
export const UNIT_KINDS = ["apartment", "shop", "parking", "cellar", "other"]
export const DOC_KINDS = ["regulation", "minutes", "insurance", "contract", "invoice", "plan", "notice", "other"]
export const METHODS = ["cash", "bank", "pi", "other"]
export const BASES = ["tantiemes", "equal", "surface"]

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}
    </label>
  )
}

export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)
  const fnRef = useRef(fn)
  fnRef.current = fn
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(() => {
    setLoading(true)
    fnRef.current()
      .then((d) => { setData(d); setError("") })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false))
  }, deps)
  useEffect(() => { reload() }, [reload])
  return { data, error, loading, reload }
}

export function useBusy() {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const run = async (fn: () => Promise<unknown>, onDone?: () => void) => {
    setBusy(true)
    setErr("")
    try {
      await fn()
      onDone?.()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return { busy, err, run, setErr }
}

export function ErrorNote({ message }: { message: string }) {
  return message ? <p className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">{message}</p> : null
}

export function Empty({ text }: { text: string }) {
  return <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">{text}</p>
}

export function Loading() {
  return <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
}

export function StatusBadge({ status }: { status: string }) {
  const { t } = useI18n()
  const variant = status === "paid" || status === "resolved" ? "default" : status === "cancelled" ? "secondary" : status === "partial" || status === "in_progress" ? "outline" : "destructive"
  return <Badge variant={variant as any}>{t("st." + status)}</Badge>
}

// Picks a file, uploads it (images are compressed), and reports the stored file id.
export function FilePicker({ onUploaded, label, accept = "image/*,application/pdf" }: { onUploaded: (f: { id: string; name: string } | null) => void; label?: string; accept?: string }) {
  const { t } = useI18n()
  const ref = useRef<HTMLInputElement>(null)
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const pick = async (file?: File) => {
    if (!file) return
    setBusy(true)
    setErr("")
    try {
      const f = await uploadFile(file)
      setName(f.name)
      onUploaded({ id: f.id, name: f.name })
    } catch (e) {
      const m = (e as Error).message
      setErr(m === "FILE_TOO_LARGE" ? t("file.tooLarge") : m)
      setName("")
      onUploaded(null)
    } finally {
      setBusy(false)
      if (ref.current) ref.current.value = ""
    }
  }
  return (
    <div className="space-y-1">
      <input ref={ref} type="file" accept={accept} className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      <Button type="button" variant="outline" size="sm" className="gap-2" disabled={busy} onClick={() => ref.current?.click()}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
        {name || label || t("file.attach")}
      </Button>
      <ErrorNote message={err} />
    </div>
  )
}

export const num = (v: string) => (v.trim() === "" ? undefined : v.replace(",", "."))
