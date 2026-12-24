"use client"

import { useMemo, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/contexts/i18n-context"
import { FULL_QUAD, isFullQuad, renderPage, type Quad } from "@/lib/image-tools"

// Full-screen editor: drag the 4 corners onto the document corners.
export function CropEditor({ img, initial, auto, onApply, onCancel }: { img: HTMLImageElement; initial: Quad; auto: Quad | null; onApply: (q: Quad) => void; onCancel: () => void }) {
  const { t } = useI18n()
  // With no crop yet, start slightly inside the photo so the handles are easy to grab.
  const INSET: Quad = [{ x: 0.08, y: 0.08 }, { x: 0.92, y: 0.08 }, { x: 0.92, y: 0.92 }, { x: 0.08, y: 0.92 }]
  const [quad, setQuad] = useState<Quad>(isFullQuad(initial) ? INSET : initial)
  const [noAuto, setNoAuto] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const preview = useMemo(() => renderPage(img, 0, "original", 1000).toDataURL("image/jpeg", 0.8), [img])
  const drag = useRef<number | null>(null)

  const move = (e: React.PointerEvent) => {
    if (drag.current === null || !box.current) return
    const r = box.current.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))
    const i = drag.current
    setQuad((q) => q.map((p, k) => (k === i ? { x, y } : p)) as Quad)
  }
  const pts = quad.map((p) => `${p.x},${p.y}`).join(" ")

  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-background" role="dialog" aria-modal="true">
      <div className="border-b p-3 text-center text-sm font-medium">{t("scan.cropTitle")}</div>
      <div className="flex flex-1 items-center justify-center overflow-auto p-4">
        <div ref={box} className="relative max-h-full select-none" style={{ position: "relative", touchAction: "none" }} onPointerMove={move} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt="" draggable={false} className="block max-h-[70vh] w-auto max-w-full" />
          <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1 1" preserveAspectRatio="none">
            <polygon points={pts} fill="rgba(59,130,246,0.15)" stroke="#3b82f6" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          </svg>
          {quad.map((p, i) => (
            <div
              key={i}
              data-handle={i}
              className="absolute h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-blue-500 shadow"
              style={{ position: "absolute", width: 32, height: 32, left: `${p.x * 100}%`, top: `${p.y * 100}%`, touchAction: "none" }}
              onPointerDown={(e) => {
                drag.current = i
                ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
              }}
            />
          ))}
        </div>
      </div>
      <p className="px-4 text-center text-xs text-muted-foreground">{t("scan.cropHint")}</p>
      {noAuto && <p className="px-4 pt-1 text-center text-xs text-destructive">{t("scan.cropNoAuto")}</p>}
      <div className="grid grid-cols-2 gap-2 p-3">
        <Button variant="outline" onClick={() => (auto ? (setNoAuto(false), setQuad(auto)) : setNoAuto(true))}>
          {t("scan.cropAuto")}
        </Button>
        <Button variant="outline" onClick={() => setQuad(FULL_QUAD)}>
          {t("scan.cropFull")}
        </Button>
        <Button variant="outline" onClick={onCancel}>
          {t("common.cancel")}
        </Button>
        <Button onClick={() => onApply(quad)}>{t("scan.cropApply")}</Button>
      </div>
    </div>
  )
}
