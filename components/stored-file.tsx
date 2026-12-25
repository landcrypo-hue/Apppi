"use client"

import { useState } from "react"
import { Download, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DocViewer } from "@/components/doc-viewer"
import { useI18n } from "@/contexts/i18n-context"
import { fetchStoredFile } from "@/lib/api-client"

// Button that opens a file stored on the server inside the app viewer (works in Pi Browser).
export function StoredFileButton({ id, name, label, variant = "ghost" }: { id: string; name: string; label?: string; variant?: "ghost" | "outline" }) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [doc, setDoc] = useState<{ bytes: Uint8Array; mime: string } | null>(null)
  const open = async () => {
    setBusy(true)
    setErr("")
    try {
      setDoc(await fetchStoredFile(id))
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Button variant={variant} size="sm" className="gap-1" disabled={busy} onClick={open}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} {label ?? t("file.open")}
      </Button>
      {err && <p className="text-sm text-destructive">{err}</p>}
      {doc && <DocViewer title={name} mime={doc.mime} bytes={doc.bytes} fileId={id} onClose={() => setDoc(null)} />}
    </>
  )
}
