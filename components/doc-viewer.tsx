"use client"

import { useEffect, useState, type ReactNode } from "react"
import { Download, ExternalLink, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/contexts/i18n-context"
import { extractJpegs } from "@/lib/pdf"
import { openFile, safeName, saveFile } from "@/lib/file-out"

// In-app viewer: shows images (and the pages of PDFs made by our scanner) directly, because
// downloads are unreliable inside some webviews. Share/Open remain available for any file.
export function DocViewer({ title, mime, bytes, onClose, actions }: { title: string; mime: string; bytes: Uint8Array; onClose: () => void; actions?: ReactNode }) {
  const { t } = useI18n()
  const [urls, setUrls] = useState<string[]>([])
  const [note, setNote] = useState("")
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

  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-background" role="dialog" aria-modal="true">
      <div className="flex items-center gap-2 border-b p-3">
        <p className="min-w-0 flex-1 truncate font-medium">{title}</p>
        <Button size="icon" variant="outline" aria-label={t("doc.close")} onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </div>
      <div className="flex-1 space-y-3 overflow-auto bg-muted/30 p-3">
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
          <Button variant="outline" onClick={() => openFile(bytes, fname, mime)}>
            <ExternalLink className="me-2 h-4 w-4" />
            {t("doc.open")}
          </Button>
        </div>
        {actions}
      </div>
    </div>
  )
}
