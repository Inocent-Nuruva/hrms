"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import type { EmployeeOverviewLayout } from "./employee-overview"

const layouts: { id: EmployeeOverviewLayout; label: string; description: string }[] = [
  { id: "classic", label: "Classic", description: "Horizontal summary and shortcuts" },
  { id: "split", label: "Split", description: "Identity beside statistics" },
  { id: "minimal", label: "Minimal", description: "Open three column layout" },
]

function Preview({ layout }: { layout: EmployeeOverviewLayout }) {
  const bar = "rounded-sm bg-indigo-300 dark:bg-indigo-700"
  return <span aria-hidden="true" className="block h-20 rounded-md border border-border bg-white p-2 dark:bg-slate-900">
    {layout === "classic" ? <span className="grid h-full grid-rows-[1fr_1fr_1fr] gap-1.5"><span className="flex gap-1.5"><span className="size-5 rounded-full bg-indigo-200" /><span className="flex-1 space-y-1"><span className={cn("block h-1.5 w-1/2", bar)} /><span className="block h-1 w-1/3 rounded-sm bg-slate-200" /></span><span className="grid w-1/2 grid-cols-5 gap-1">{Array.from({ length: 5 }, (_, i) => <span key={i} className={bar} />)}</span></span><span className="grid grid-cols-5 gap-1 border-y border-slate-200 py-1">{Array.from({ length: 5 }, (_, i) => <span key={i} className="rounded-sm bg-slate-200" />)}</span><span className="grid grid-cols-5 gap-1">{Array.from({ length: 5 }, (_, i) => <span key={i} className={bar} />)}</span></span> : null}
    {layout === "split" ? <span className="grid h-full grid-cols-[38%_1fr] gap-1.5"><span className="space-y-1 rounded-sm bg-indigo-100 p-1"><span className="block size-4 rounded-full bg-indigo-300" /><span className="block h-1 w-3/4 rounded-sm bg-indigo-300" /><span className="block h-1 w-1/2 rounded-sm bg-indigo-200" /></span><span className="grid grid-rows-[1fr_1fr] gap-1.5"><span className="grid grid-cols-4 gap-1">{Array.from({ length: 4 }, (_, i) => <span key={i} className={bar} />)}</span><span className="grid grid-cols-5 gap-1 border-t border-slate-200 pt-1">{Array.from({ length: 5 }, (_, i) => <span key={i} className="rounded-sm bg-violet-200" />)}</span></span></span> : null}
    {layout === "minimal" ? <span className="grid h-full grid-cols-3 gap-1.5"><span className="space-y-1"><span className="block size-4 rounded-full bg-indigo-200" /><span className={cn("block h-1 w-3/4", bar)} /><span className="block h-1 w-1/2 rounded-sm bg-slate-200" /></span><span className="grid grid-cols-2 gap-1 border-x border-indigo-200 px-1">{Array.from({ length: 4 }, (_, i) => <span key={i} className={bar} />)}</span><span className="space-y-1">{Array.from({ length: 5 }, (_, i) => <span key={i} className="block h-1.5 rounded-sm bg-slate-200" />)}</span></span> : null}
  </span>
}

export function EmployeeOverviewLayoutSelector({ value, onChange }: { value: EmployeeOverviewLayout; onChange: (value: EmployeeOverviewLayout) => void }) {
  return <fieldset>
    <legend className="text-sm font-semibold text-foreground">Dashboard layout</legend>
    <p className="mt-1 text-xs text-muted-foreground">Choose how your overview is arranged.</p>
    <div className="mt-3 grid gap-2 sm:grid-cols-3">
      {layouts.map((layout) => <label key={layout.id} className={cn("cursor-pointer rounded-lg border p-2 transition-colors focus-within:ring-2 focus-within:ring-primary", value === layout.id ? "border-primary bg-primary/5" : "border-border hover:border-primary/50")}>
        <input type="radio" name="employee-overview-layout" value={layout.id} checked={value === layout.id} onChange={() => onChange(layout.id)} className="sr-only" />
        <Preview layout={layout.id} />
        <span className="mt-2 block text-sm font-medium text-foreground">{layout.label}</span>
        <span className="block text-xs text-muted-foreground">{layout.description}</span>
      </label>)}
    </div>
  </fieldset>
}
