"use client"

import { useEffect, useState, type ReactNode } from "react"
import { Download, ExternalLink, Loader2, Trash2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/contexts/i18n-context"
import { extractJpegs } from "@/lib/pdf"
import { openFile, safeName, saveFile } from "@/lib/file-out"
import { api, fetchStoredFile } from "@/lib/api-client"
import { useConfirm } from "@/components/confirm-dialog"

const LINK_MAX_BYTES = 4_400_000
const isPiBrowser = () => typeof window !== "undefined" && (typeof (window as any).Pi !== "undefined" || /PiBrowser/i.test(navigator.userAgent))
const EXT: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" }

// In-app viewer for images, videos and the pages of PDFs made by our scanner. Webviews (Pi Browser) cannot
// save or share in-memory files, so there the main button opens a private 10-minute link in the phone's own
// browser, from where the file can be saved or shared. When `fileId` is given the server copies that stored file.
export function DocViewer({ title, mime, bytes, onClose, actions, fileId, onDelete, deleteLabel }: { title: string; mime: string; bytes?: Uint8Array; onClose: () => void; actions?: ReactNode; fileId?: string; onDelete?: () => void; deleteLabel?: string }) {
  const { t, lang } = useI18n()
  const [urls, setUrls] = useState<string[]>([])
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const [videoMsg, setVideoMsg] = useState("")
  const [triedBlob, setTriedBlob] = useState(false)
  const ask = useConfirm()
  const pi = isPiBrowser()
  const isPdf = mime === "application/pdf"
  const isVideo = mime.startsWith("video/")
  const fname = safeName(title, EXT[mime] ?? "bin")

  useEffect(() => {
    // A stored video streams from a signed link (works with seeking on Android); local bytes use a blob.
    if (isVideo && fileId) {
      let dead = false
      api<{ url: string }>(`/api/files/${fileId}`, { method: "POST", body: {} })
        .then((r) => !dead && setUrls([r.url]))
        .catch(() => !dead && setVideoMsg(t("doc.videoFail")))
      return () => { dead = true }
    }
    if (!bytes) return
    if (isVideo) {
      const u = URL.createObjectURL(new Blob([bytes.slice().buffer as ArrayBuffer], { type: mime }))
      setUrls([u])
      return () => URL.revokeObjectURL(u)
    }
    const parts = isPdf ? extractJpegs(bytes) : [bytes]
    const u = parts.map((p) => URL.createObjectURL(new Blob([p.slice().buffer as ArrayBuffer], { type: isPdf ? "image/jpeg" : mime })))
    setUrls(u)
    return () => u.forEach((x) => URL.revokeObjectURL(x))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bytes, isPdf, isVideo, mime, fileId])

  // If the streamed video cannot start, try once with the file downloaded into memory.
  const onVideoError = async () => {
    if (triedBlob || !fileId) return setVideoMsg(t("doc.videoFail"))
    setTriedBlob(true)
    try {
      const f = await fetchStoredFile(fileId)
      setUrls([URL.createObjectURL(new Blob([f.bytes.slice().buffer as ArrayBuffer], { type: f.mime }))])
    } catch {
      setVideoMsg(t("doc.videoFail"))
    }
  }

  const openLink = async () => {
    setNote("")
    if (!fileId && bytes && bytes.length > LINK_MAX_BYTES) return setNote(t("doc.linkTooBig"))
    // A local file (scan, vault document, receipt) must be copied to the server for a few minutes: ask first.
    if (!fileId && !(await ask({ title: t("doc.linkTitle"), message: t("doc.linkMsg", { n: 10 }), confirmLabel: t("doc.linkConfirm") }))) return
    setBusy(true)
    try {
      let body: Record<string, unknown>
      if (fileId) body = { file_id: fileId }
      else {
        if (!bytes) return
        let bin = ""
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
        body = { name: fname, mime, data: btoa(bin) }
      }
      const r = await api<{ url: string; expiresInMinutes: number }>("/api/share", { method: "POST", body })
      const link = `${r.url}?l=${lang}`
      const sdk = (window as any).Pi
      if (sdk && typeof sdk.openUrlInSystemBrowser === "function") sdk.openUrlInSystemBrowser(link)
      else if (!window.open(link, "_blank")) window.location.href = link
      setNote(t("doc.linkOpened", { n: r.expiresInMinutes }))
    } catch (e) {
      setNote((e as Error).message || t("doc.linkFail"))
    } finally {
      setBusy(false)
    }
  }

  const saveOrShare = async () => {
    setNote("")
    if (!bytes) return openLink()
    const r = await saveFile(bytes, fname, mime)
    setNote(r === "shared" ? t("doc.shared") : r === "downloaded" ? t("doc.downloadStarted") : "")
  }

  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-background" role="dialog" aria-modal="true">
      <div className="flex items-center gap-2 border-b p-3">
        <p className="min-w-0 flex-1 truncate font-medium">{title}</p>
        {onDelete && (
          <Button size="icon" variant="outline" aria-label={deleteLabel ?? t("common.delete")} className="text-destructive" onClick={onDelete}>
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
        <Button size="icon" variant="outline" aria-label={t("doc.close")} onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </div>
      <div className="flex-1 space-y-3 overflow-auto bg-muted/30 p-3">
        {urls.length > 0 && !isVideo && <p className="text-center text-xs text-muted-foreground">{t("doc.longPress")}</p>}
        {urls.length === 0 ? (
          isVideo ? <Loader2 className="mx-auto my-10 h-6 w-6 animate-spin text-muted-foreground" /> : <p className="py-10 text-center text-sm text-muted-foreground">{t("doc.noPreview")}</p>
        ) : isVideo ? (
          // eslint-disable-next-line jsx-a11y/media-has-caption
          <video src={urls[0]} controls playsInline preload="metadata" onError={onVideoError} className="mx-auto max-h-full w-full max-w-xl rounded border bg-black" />
        ) : (
          urls.map((u, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={u} src={u} alt={`${title} ${i + 1}`} className="mx-auto w-full max-w-xl rounded border bg-white" />
          ))
        )}
        {videoMsg && <p className="text-center text-sm text-destructive">{videoMsg}</p>}
        {urls.length === 0 && isPdf && <p className="text-center text-xs text-muted-foreground">{t("doc.pdfBrowser")}</p>}
      </div>
      <div className="space-y-2 border-t p-3 pb-6">
        {note && <p className="text-center text-xs text-muted-foreground">{note}</p>}
        {pi ? (
          <>
            <Button className="h-auto w-full whitespace-normal py-3" disabled={busy} onClick={openLink}>
              {busy ? <Loader2 className="me-2 h-4 w-4 shrink-0 animate-spin" /> : <Download className="me-2 h-4 w-4 shrink-0" />}
              {t("doc.share")}
            </Button>
            <p className="text-center text-[11px] text-muted-foreground">{t("doc.piHint", { n: 10 })}</p>
          </>
        ) : (
          <>
            <Button className="h-auto w-full whitespace-normal py-3" onClick={saveOrShare}>
              <Download className="me-2 h-4 w-4 shrink-0" />
              {t("doc.share")}
            </Button>
            <Button variant="outline" className="h-auto w-full whitespace-normal py-3" onClick={() => (fileId || !bytes ? openLink() : openFile(bytes, fname, mime))}>
              <ExternalLink className="me-2 h-4 w-4 shrink-0" />
              {t("doc.openShort")}
            </Button>
          </>
        )}
        {actions}
      </div>
    </div>
  )
}
