"use client"

import type { ReactNode } from "react"

export type Tone = "blue" | "amber" | "green" | "red" | "gray"

const BOX: Record<Tone, string> = {
  blue: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200",
  amber: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200",
  green: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200",
  red: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200",
  gray: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
}
const DOT: Record<Tone, string> = {
  blue: "bg-blue-500",
  amber: "bg-amber-500",
  green: "bg-green-500",
  red: "bg-red-500",
  gray: "bg-slate-400",
}
// Left accent used on cards (border-s-4) so the state is readable at a glance.
export const ACCENT: Record<Tone, string> = {
  blue: "border-s-blue-500",
  amber: "border-s-amber-500",
  green: "border-s-green-500",
  red: "border-s-red-500",
  gray: "border-s-slate-300 dark:border-s-slate-600",
}

// One colour language for every status in the app: blue = new / waiting, amber = in progress,
// green = done / paid, red = needs action, grey = closed / cancelled.
export const STATUS_TONE: Record<string, Tone> = {
  open: "blue",
  answered: "green",
  in_progress: "amber",
  partial: "amber",
  resolved: "green",
  paid: "green",
  closed: "gray",
  cancelled: "gray",
  unpaid: "red",
  overdue: "red",
}

export function toneOf(status: string): Tone {
  return STATUS_TONE[status] ?? "red"
}

export function Chip({ tone, children, dot = true, className = "" }: { tone: Tone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={`inline-flex w-fit shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${BOX[tone]} ${className}`}>
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${DOT[tone]}`} />}
      {children}
    </span>
  )
}
