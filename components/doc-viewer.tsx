"use client"

import { useEffect, useState, type ReactNode } from "react"
import { Download, ExternalLink, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/contexts/i18n-context"
import { extractJpegs } from "@/lib/pdf"
import { safeName, saveFile } from "@/lib/file-out"
import { api } from "@/lib/api-client"
import { useConfirm } from "@/components/confirm-dialog"

// In-app viewer: shows images (and the pages of PDFs made by our scanner) directly, because
// downloads are unreliable inside some webviews. Share/Open remain available for any file.
export function DocViewer({ title, mime, bytes, onClose, actions }: { title: string; mime: string; bytes: Uint8Array; onClose: () => void; actions?: ReactNode }) {
  const { t } = useI18n()
  const [urls, setUrls] = useState<string[]>([])
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const ask = useConfirm()
  const isPdf = mime === "application/pdf"
  const fname = safeName(title, isPdf ? "pdf" : "jpg")

  useEffect(() => {
    const parts = isPdf ? extractJpegs(bytes) : [bytes]
    const u = parts.map((p) => URL.createObjectURL(new Blob([p.slice().buffer as ArrayBuffer], { type: "image/jpeg" })))
    setUrls(u)
    return () => u.forEach((x) => URL.revokeObjectURL(x))
  }, [bytes, isPdf])

  const save = async () => {
    const r = await saveFile(bytes, fname, mime)
    setNote(r === "downloaded" ? t("doc.downloadStarted") : r === "shared" ? t("doc.shared") : "")
  }

  // The phone's own browser can save/share any file, but webviews cannot reach in-memory files:
  // we publish a private, 10-minute link, open it outside the app, and the server deletes it.
  const openInBrowser = async () => {
    setNote("")
    if (bytes.length > 4_400_000) return setNote(t("doc.linkTooBig"))
    if (!(await ask({ title: t("doc.linkTitle"), message: t("doc.linkMsg", { n: 10 }), confirmLabel: t("doc.linkConfirm") }))) return
    setBusy(true)
    try {
      let bin = ""
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      const r = await api<{ url: string; expiresInMinutes: number }>("/api/share", { method: "POST", body: { name: fname, mime, data: btoa(bin) } })
      const pi = (window as any).Pi
      if (pi && typeof pi.openUrlInSystemBrowser === "function") pi.openUrlInSystemBrowser(r.url)
      else if (!window.open(r.url, "_blank")) window.location.href = r.url
      setNote(t("doc.linkOpened", { n: r.expiresInMinutes }))
    } catch (e) {
      setNote((e as Error).message || t("doc.linkFail"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-background" role="dialog" aria-modal="true">
      <div className="flex items-center gap-2 border-b p-3">
        <p className="min-w-0 flex-1 truncate font-medium">{title}</p>
        <Button size="icon" variant="outline" aria-label={t("doc.close")} onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </div>
      <div className="flex-1 space-y-3 overflow-auto bg-muted/30 p-3">
        {urls.length > 0 && <p className="text-center text-xs text-muted-foreground">{t("doc.longPress")}</p>}
        {urls.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">{t("doc.noPreview")}</p>
        ) : (
          urls.map((u, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={u} src={u} alt={`${title} ${i + 1}`} className="mx-auto w-full max-w-xl rounded border bg-white" />
          ))
        )}
      </div>
      <div className="space-y-2 border-t p-3">
        {note && <p className="text-center text-xs text-muted-foreground">{note}</p>}
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={save}>
            <Download className="me-2 h-4 w-4" />
            {t("doc.share")}
          </Button>
          <Button variant="outline" disabled={busy} onClick={openInBrowser}>
            <ExternalLink className="me-2 h-4 w-4" />
            {t("doc.openBrowser")}
          </Button>
        </div>
        {actions}
      </div>
    </div>
  )
}
