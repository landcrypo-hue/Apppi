"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Camera, Eye, FileText, Loader2, Lock, Trash2, Upload } from "lucide-react"
import { Header } from "@/components/header"
import { BottomNav } from "@/components/bottom-nav"
import { RequireAuth } from "@/components/require-auth"
import { VaultGate, lockVault } from "@/components/vault-gate"
import { inputCls, Field } from "@/components/syndic/common"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { useI18n } from "@/contexts/i18n-context"
import { useConfirm } from "@/components/confirm-dialog"
import { DocViewer } from "@/components/doc-viewer"
import { compressImage } from "@/lib/api-client"
import { DOC_KINDS, type DocItem, type DocKind, type Vault } from "@/lib/vault/vault"

const MAX_BYTES = 8 * 1024 * 1024

function isPdf(b: Uint8Array) {
  return b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46
}
function isJpeg(b: Uint8Array) {
  return b[0] === 0xff && b[1] === 0xd8
}
function isPng(b: Uint8Array) {
  return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
}

function Docs({ vault }: { vault: Vault }) {
  const { t, date } = useI18n()
  const [items, setItems] = useState<DocItem[] | null>(null)
  const [err, setErr] = useState("")
  const [busy, setBusy] = useState(false)
  const [kind, setKind] = useState<DocKind>("id")
  const [title, setTitle] = useState("")
  const ask = useConfirm()
  const [viewing, setViewing] = useState<{ d: DocItem; bytes: Uint8Array } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const camRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    try {
      setItems(await vault.list())
    } catch {
      setItems([])
    }
  }, [vault])
  useEffect(() => {
    load()
  }, [load])

  const onFile = async (f: File | undefined) => {
    if (!f) return
    setErr("")
    setBusy(true)
    try {
      if (f.size > MAX_BYTES * 3) throw new Error(t("vault.tooBig"))
      let bytes = new Uint8Array(await f.arrayBuffer())
      let mime = ""
      if (isPdf(bytes)) mime = "application/pdf"
      else if (isJpeg(bytes) || isPng(bytes)) {
        // Phone photos are shrunk before encryption to keep the vault light.
        const blob = await compressImage(f, 2000, 0.85)
        bytes = new Uint8Array(await blob.arrayBuffer())
        mime = "image/jpeg"
      } else throw new Error(t("vault.badType"))
      if (bytes.length > MAX_BYTES) throw new Error(t("vault.tooBig"))
      await vault.add({ title: title.trim() || t("vault.kind." + kind), kind, mime }, bytes.buffer as ArrayBuffer)
      setTitle("")
      await load()
    } catch (e) {
      setErr(e instanceof Error ? e.message : t("vault.unavailable"))
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ""
      if (camRef.current) camRef.current.value = ""
    }
  }

  const view = async (d: DocItem) => {
    try {
      setViewing({ d, bytes: new Uint8Array(await vault.read(d.id)) })
    } catch {
      setErr(t("vault.unavailable"))
    }
  }
  const del = async (d: DocItem) => {
    if (!(await ask({ title: t("vault.deleteTitle"), message: t("vault.deleteMsg", { name: d.title }), danger: true, confirmLabel: t("common.delete") }))) return
    await vault.remove(d.id)
    await load()
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="space-y-3 p-4">
          <Field label={t("vault.docType")}>
            <select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value as DocKind)}>
              {DOC_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t("vault.kind." + k)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("vault.docTitle")}>
            <input className={inputCls} value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" disabled={busy} onClick={() => camRef.current?.click()}>
              <Camera className="me-2 h-4 w-4" />
              {t("vault.takePhoto")}
            </Button>
            <Button disabled={busy} onClick={() => fileRef.current?.click()}>
              {busy ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : <Upload className="me-2 h-4 w-4" />}
              {t("vault.import")}
            </Button>
          </div>
          <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
          <input ref={fileRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
          {err && <p className="text-sm text-destructive">{err}</p>}
        </CardContent>
      </Card>

      {items === null ? (
        <Loader2 className="mx-auto h-6 w-6 animate-spin" />
      ) : items.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{t("vault.empty")}</p>
      ) : (
        items.map((d) => (
          <Card key={d.id}>
            <CardContent className="flex items-center gap-3 p-4">
              <FileText className="h-6 w-6 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{d.title}</p>
                <p className="text-xs text-muted-foreground">
                  {t("vault.kind." + d.kind)} · {date(d.createdAt)} · {Math.max(1, Math.round(d.size / 1024))} KB
                </p>
              </div>
              <Button size="icon" variant="outline" aria-label={t("vault.view")} onClick={() => view(d)}>
                <Eye className="h-4 w-4" />
              </Button>
              <Button size="icon" variant="outline" aria-label={t("common.delete")} onClick={() => del(d)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </CardContent>
          </Card>
        ))
      )}
      {viewing && <DocViewer title={viewing.d.title} mime={viewing.d.mime} bytes={viewing.bytes} onClose={() => setViewing(null)} />}
    </div>
  )
}

export default function IdentityPage() {
  const { t } = useI18n()
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container space-y-4 px-4 pb-24 pt-6">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold">{t("svc.identity")}</h1>
            <p className="text-sm text-muted-foreground">{t("vault.subtitle")}</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => lockVault()}>
            <Lock className="me-1 h-4 w-4" />
            {t("vault.lock")}
          </Button>
        </div>
        <RequireAuth>
          <VaultGate>{(vault) => <Docs vault={vault} />}</VaultGate>
          <p className="text-xs text-muted-foreground">{t("vault.noBiometric")}</p>
        </RequireAuth>
      </main>
      <BottomNav />
    </div>
  )
}
