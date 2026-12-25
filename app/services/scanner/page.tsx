"use client"

import { PlanCard } from "@/components/plan-card"
import { ServiceHeader } from "@/components/service-header"
import { useEffect, useRef, useState } from "react"
import { ArrowDown, ArrowUp, Camera, Crop, FileDown, Image as ImageIcon, Loader2, RotateCw, ShieldCheck, Trash2 } from "lucide-react"
import { Header } from "@/components/header"
import { BottomNav } from "@/components/bottom-nav"
import { RequireAuth } from "@/components/require-auth"
import { VaultGate } from "@/components/vault-gate"
import { CropEditor } from "@/components/crop-editor"
import { DocViewer } from "@/components/doc-viewer"
import { inputCls, Field } from "@/components/syndic/common"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useI18n } from "@/contexts/i18n-context"
import { buildPdf } from "@/lib/pdf"
import { canvasToJpeg, detectDocumentQuad, FULL_QUAD, loadImage, renderPage, type Quad, type ScanMode } from "@/lib/image-tools"
import type { Vault } from "@/lib/vault/vault"

interface Page {
  id: number
  img: HTMLImageElement
  rotation: number
  quad: Quad
  auto: Quad | null
  thumb: string
}
const MODES: ScanMode[] = ["document", "gray", "original"]
let nextId = 1

const thumbOf = (p: { img: HTMLImageElement; rotation: number; quad: Quad }, mode: ScanMode) => renderPage(p.img, p.rotation, mode, 260, p.quad).toDataURL("image/jpeg", 0.7)

function SaveToVault({ vault, pdf, title }: { vault: Vault; pdf: Uint8Array; title: string }) {
  const { t } = useI18n()
  const [state, setState] = useState<"idle" | "busy" | "ok" | "err">("idle")
  return (
    <div className="space-y-1">
      <Button
        className="w-full"
        disabled={state === "busy" || state === "ok"}
        onClick={async () => {
          setState("busy")
          try {
            await vault.add({ title, kind: "other", mime: "application/pdf" }, pdf.slice().buffer as ArrayBuffer)
            setState("ok")
          } catch {
            setState("err")
          }
        }}
      >
        {state === "busy" ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="me-2 h-4 w-4" />}
        {t("scan.toVault")}
      </Button>
      {state === "ok" && <p className="text-center text-sm text-green-600">{t("scan.savedVault")}</p>}
      {state === "err" && <p className="text-center text-sm text-destructive">{t("vault.unavailable")}</p>}
    </div>
  )
}

function VaultSave({ pdf, title }: { pdf: Uint8Array; title: string }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  if (!open)
    return (
      <Button variant="outline" className="w-full" onClick={() => setOpen(true)}>
        <ShieldCheck className="me-2 h-4 w-4" />
        {t("scan.toVault")}
      </Button>
    )
  return (
    <RequireAuth>
      <VaultGate>{(vault) => <SaveToVault vault={vault} pdf={pdf} title={title} />}</VaultGate>
    </RequireAuth>
  )
}

export default function ScannerPage() {
  const { t } = useI18n()
  const [pages, setPages] = useState<Page[]>([])
  const [mode, setMode] = useState<ScanMode>("document")
  const [title, setTitle] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [editing, setEditing] = useState<number | null>(null)
  const [result, setResult] = useState<Uint8Array | null>(null)
  const camRef = useRef<HTMLInputElement>(null)
  const galRef = useRef<HTMLInputElement>(null)
  const docTitle = () => title.trim() || t("scan.defaultName")

  useEffect(() => {
    setPages((ps) => ps.map((p) => ({ ...p, thumb: thumbOf(p, mode) })))
  }, [mode])

  const add = async (files: FileList | null) => {
    if (!files || !files.length) return
    setErr("")
    setBusy(true)
    try {
      const added: Page[] = []
      for (const f of Array.from(files)) {
        if (!f.type.startsWith("image/")) throw new Error(t("scan.imagesOnly"))
        const img = await loadImage(f)
        let auto: Quad | null = null
        try {
          auto = detectDocumentQuad(img)
        } catch {}
        const p = { img, rotation: 0, quad: auto ?? FULL_QUAD }
        added.push({ id: nextId++, ...p, auto, thumb: thumbOf(p, mode) })
      }
      setPages((ps) => [...ps, ...added].slice(0, 30))
      setResult(null)
    } catch (e) {
      setErr(e instanceof Error && e.message !== "IMAGE_READ" ? e.message : t("scan.readFail"))
    } finally {
      setBusy(false)
      if (camRef.current) camRef.current.value = ""
      if (galRef.current) galRef.current.value = ""
    }
  }

  const update = (id: number, fn: (p: Page) => Page) => {
    setPages((ps) => ps.map((p) => (p.id === id ? fn(p) : p)))
    setResult(null)
  }
  const move = (i: number, d: number) => {
    setResult(null)
    setPages((ps) => {
      const j = i + d
      if (j < 0 || j >= ps.length) return ps
      const c = ps.slice()
      ;[c[i], c[j]] = [c[j], c[i]]
      return c
    })
  }

  const create = async () => {
    setBusy(true)
    setErr("")
    try {
      const out = []
      for (const p of pages) {
        const c = renderPage(p.img, p.rotation, mode, 1800, p.quad)
        out.push({ jpeg: await canvasToJpeg(c, 0.85), width: c.width, height: c.height })
      }
      setResult(buildPdf(out))
    } catch {
      setErr(t("scan.exportFail"))
    } finally {
      setBusy(false)
    }
  }

  const editPage = pages.find((p) => p.id === editing)

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container space-y-4 px-4 pb-24 pt-6">
        <ServiceHeader art="scanner" title={t("svc.scanner")} subtitle={t("scan.subtitle")} />
        <PlanCard plan="storage" />
        <Card>
          <CardContent className="space-y-3 p-4">
            <div className="grid grid-cols-2 gap-2">
              <Button disabled={busy} onClick={() => camRef.current?.click()}>
                <Camera className="me-2 h-4 w-4" />
                {t("scan.camera")}
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => galRef.current?.click()}>
                <ImageIcon className="me-2 h-4 w-4" />
                {t("scan.gallery")}
              </Button>
            </div>
            <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => add(e.target.files)} />
            <input ref={galRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => add(e.target.files)} />
            <Field label={t("scan.mode")}>
              <select className={inputCls} value={mode} onChange={(e) => setMode(e.target.value as ScanMode)}>
                {MODES.map((m) => (
                  <option key={m} value={m}>
                    {t("scan.mode." + m)}
                  </option>
                ))}
              </select>
            </Field>
            {busy && <Loader2 className="mx-auto h-5 w-5 animate-spin" />}
            {err && <p className="text-sm text-destructive">{err}</p>}
          </CardContent>
        </Card>

        {pages.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{t("scan.empty")}</p>
        ) : (
          <>
            {pages.map((p, i) => (
              <Card key={p.id}>
                <CardContent className="flex items-center gap-3 p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.thumb} alt={t("scan.page", { n: i + 1 })} className="h-28 w-24 rounded border bg-white object-contain" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{t("scan.page", { n: i + 1 })}</p>
                    <p className="text-xs text-muted-foreground">{p.auto ? t("scan.autoCropped") : t("scan.noEdges")}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <Button size="icon" variant="outline" aria-label={t("scan.crop")} onClick={() => setEditing(p.id)}>
                      <Crop className="h-4 w-4" />
                    </Button>
                    <Button size="icon" variant="outline" aria-label={t("scan.rotate")} onClick={() => update(p.id, (x) => ({ ...x, rotation: (x.rotation + 90) % 360, thumb: thumbOf({ ...x, rotation: (x.rotation + 90) % 360 }, mode) }))}>
                      <RotateCw className="h-4 w-4" />
                    </Button>
                    <Button size="icon" variant="outline" aria-label={t("scan.up")} disabled={i === 0} onClick={() => move(i, -1)}>
                      <ArrowUp className="h-4 w-4" />
                    </Button>
                    <Button size="icon" variant="outline" aria-label={t("scan.down")} disabled={i === pages.length - 1} onClick={() => move(i, 1)}>
                      <ArrowDown className="h-4 w-4" />
                    </Button>
                    <Button size="icon" variant="outline" className="col-span-2 w-full" aria-label={t("common.delete")} onClick={() => (setResult(null), setPages((ps) => ps.filter((x) => x.id !== p.id)))}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
            <Card>
              <CardContent className="space-y-3 p-4">
                <Field label={t("scan.name")}>
                  <input className={inputCls} value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
                </Field>
                <Button className="w-full" disabled={busy} onClick={create}>
                  <FileDown className="me-2 h-4 w-4" />
                  {t("scan.create", { n: pages.length })}
                </Button>
                <p className="text-xs text-muted-foreground">{t("scan.privacy")}</p>
              </CardContent>
            </Card>
          </>
        )}
      </main>
      <BottomNav />

      {editPage && (
        <CropEditor
          img={editPage.img}
          initial={editPage.quad}
          auto={editPage.auto}
          onCancel={() => setEditing(null)}
          onApply={(q) => {
            update(editPage.id, (x) => ({ ...x, quad: q, thumb: thumbOf({ ...x, quad: q }, mode) }))
            setEditing(null)
          }}
        />
      )}
      {result && <DocViewer title={docTitle()} mime="application/pdf" bytes={result} onClose={() => setResult(null)} actions={<VaultSave pdf={result} title={docTitle()} />} />}
    </div>
  )
}
