"use client"

import { ServiceArt, type ArtKey } from "@/components/service-art"

// Illustrated page header shared by all services.
export function ServiceHeader({ art, title, subtitle }: { art: ArtKey; title: string; subtitle?: string }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3.5 rounded-[22px] border border-[#d7ddf0] bg-[#fffdf8] p-3.5 dark:border-slate-700 dark:bg-slate-900">
      <span className="flex h-[76px] w-[76px] shrink-0 items-center justify-center rounded-[18px] bg-[#eef1fb] dark:bg-slate-800">
        <ServiceArt name={art} size={62} />
      </span>
      <div className="min-w-0">
        <h1 className="text-xl font-bold leading-tight">{title}</h1>
        {subtitle && <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{subtitle}</p>}
      </div>
    </div>
  )
}
