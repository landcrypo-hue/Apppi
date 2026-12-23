"use client"

import { useEffect, useRef, useState } from "react"
import { ArrowDown, ArrowUp, Camera, Download, FileDown, Image as ImageIcon, Loader2, RotateCw, Share2, ShieldCheck, Trash2 } from "lucide-react"
import { Header } from "@/components/header"
import { BottomNav } from "@/components/bottom-nav"
import { RequireAuth } from "@/components/require-auth"
import { VaultGate } from "@/components/vault-gate"
import { inputCls, Field } from "@/components/syndic/common"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useI18n } from "@/contexts/i18n-context"
import { buildPdf } from "@/lib/pdf"
import { canvasToJpeg, loadImage, renderPage, type ScanMode } from "@/lib/image-tools"
import type { Vault } from "@/lib/vault/vault"

interface Page {
  id: number
  img: HTMLImageElement
  rotation: number
  thumb: string
}
const MODES: ScanMode[] = ["document", "gray", "original"]
let nextId = 1

function thumbOf(img: HTMLImageElement, rotation: number, mode: ScanMode) {
  return renderPage(img, rotation, mode, 240).toDataURL("image/jpeg", 0.7)
}

function SaveToVault({ vault, makePdf, title }: { vault: Vault; makePdf: () => Promise<Uint8Array>; title: string }) {
  const { t } = useI18n()
  const [state, setState] = useState<"idle" | "busy" | "ok" | "err">("idle")
  return (
    <div className="space-y-1">
      <Button
        className="w-full"
        disabled={state === "busy"}
        onClick={async () => {
          setState("busy")
          try {
            const pdf = await makePdf()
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
      {state === "ok" && <p className="text-sm text-green-600">{t("scan.savedVault")}</p>}
      {state === "err" && <p className="text-sm text-destructive">{t("vault.unavailable")}</p>}
    </div>
  )
}

export default function ScannerPage() {
  const { t } = useI18n()
  const [pages, setPages] = useState<Page[]>([])
  const [mode, setMode] = useState<ScanMode>("document")
  const [title, setTitle] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const camRef = useRef<HTMLInputElement>(null)
  const galRef = useRef<HTMLInputElement>(null)
  const [showVault, setShowVault] = useState(false)

  // Re-render thumbnails when the filter changes.
  useEffect(() => {
    setPages((ps) => ps.map((p) => ({ ...p, thumb: thumbOf(p.img, p.rotation, mode) })))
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
        added.push({ id: nextId++, img, rotation: 0, thumb: thumbOf(img, 0, mode) })
      }
      setPages((ps) => [...ps, ...added].slice(0, 30))
    } catch (e) {
      setErr(e instanceof Error && e.message === "IMAGE_READ" ? t("scan.readFail") : e instanceof Error ? e.message : t("scan.readFail"))
    } finally {
      setBusy(false)
      if (camRef.current) camRef.current.value = ""
      if (galRef.current) galRef.current.value = ""
    }
  }

  const update = (id: number, fn: (p: Page) => Page) => setPages((ps) => ps.map((p) => (p.id === id ? fn(p) : p)))
  const move = (i: number, d: number) =>
    setPages((ps) => {
      const j = i + d
      if (j < 0 || j >= ps.length) return ps
      const c = ps.slice()
      ;[c[i], c[j]] = [c[j], c[i]]
      return c
    })

  const makePdf = async () => {
    const out = []
    for (const p of pages) {
      const c = renderPage(p.img, p.rotation, mode)
      out.push({ jpeg: await canvasToJpeg(c, 0.85), width: c.width, height: c.height })
    }
    return buildPdf(out)
  }
  const fileName = () => (title.trim() || t("scan.defaultName")).replace(/[^\p{L}\p{N} ._-]/gu, "") + ".pdf"

  const download = async () => {
    setBusy(true)
    try {
      const pdf = await makePdf()
      const url = URL.createObjectURL(new Blob([pdf.slice().buffer as ArrayBuffer], { type: "application/pdf" }))
      const a = document.createElement("a")
      a.href = url
      a.download = fileName()
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch {
      setErr(t("scan.exportFail"))
    } finally {
      setBusy(false)
    }
  }
  const share = async () => {
    try {
      const pdf = await makePdf()
      const file = new File([pdf.slice().buffer as ArrayBuffer], fileName(), { type: "application/pdf" })
      const nav = navigator as any
      if (nav.canShare && nav.canShare({ files: [file] })) await nav.share({ files: [file], title: fileName() })
      else await download()
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") setErr(t("scan.exportFail"))
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container space-y-4 px-4 pb-24 pt-6">
        <div>
          <h1 className="text-2xl font-bold">{t("svc.scanner")}</h1>
          <p className="text-sm text-muted-foreground">{t("scan.subtitle")}</p>
        </div>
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
                  <img src={p.thumb} alt={t("scan.page", { n: i + 1 })} className="h-24 w-20 rounded border object-contain" />
                  <p className="flex-1 text-sm font-medium">{t("scan.page", { n: i + 1 })}</p>
                  <div className="flex flex-col gap-1">
                    <div className="flex gap-1">
                      <Button size="icon" variant="outline" aria-label={t("scan.rotate")} onClick={() => update(p.id, (x) => ({ ...x, rotation: (x.rotation + 90) % 360, thumb: thumbOf(x.img, (x.rotation + 90) % 360, mode) }))}>
                        <RotateCw className="h-4 w-4" />
                      </Button>
                      <Button size="icon" variant="outline" aria-label={t("common.delete")} onClick={() => setPages((ps) => ps.filter((x) => x.id !== p.id))}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                    <div className="flex gap-1">
                      <Button size="icon" variant="outline" aria-label={t("scan.up")} disabled={i === 0} onClick={() => move(i, -1)}>
                        <ArrowUp className="h-4 w-4" />
                      </Button>
                      <Button size="icon" variant="outline" aria-label={t("scan.down")} disabled={i === pages.length - 1} onClick={() => move(i, 1)}>
                        <ArrowDown className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
            <Card>
              <CardContent className="space-y-3 p-4">
                <Field label={t("scan.name")}>
                  <input className={inputCls} value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
                </Field>
                <Button className="w-full" disabled={busy} onClick={download}>
                  {busy ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : <FileDown className="me-2 h-4 w-4" />}
                  {t("scan.pdf", { n: pages.length })}
                </Button>
                <Button className="w-full" variant="outline" disabled={busy} onClick={share}>
                  <Share2 className="me-2 h-4 w-4" />
                  {t("scan.share")}
                </Button>
                <Button className="w-full" variant="outline" onClick={() => setShowVault((v) => !v)}>
                  <Download className="me-2 h-4 w-4" />
                  {t("scan.toVault")}
                </Button>
                {showVault && (
                  <RequireAuth>
                    <VaultGate>{(vault) => <SaveToVault vault={vault} makePdf={makePdf} title={title.trim() || t("scan.defaultName")} />}</VaultGate>
                  </RequireAuth>
                )}
                <p className="text-xs text-muted-foreground">{t("scan.privacy")}</p>
              </CardContent>
            </Card>
          </>
        )}
      </main>
      <BottomNav />
    </div>
  )
}
