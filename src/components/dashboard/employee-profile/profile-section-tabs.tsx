"use client"

import { Warning16Regular } from "@fluentui/react-icons"

import { useScrollSelectedTab } from "@/hooks/use-scroll-selected-tab"
import { cn } from "@/lib/utils"

type SectionTab<T extends string> = { id: T; label: string; count?: number; missing?: boolean }

export function ProfileSectionTabs<T extends string>({ tabs, active, onChange, ariaLabel, idPrefix }: {
  tabs: readonly SectionTab<T>[]
  active: T
  onChange: (id: T) => void
  ariaLabel: string
  idPrefix: string
}) {
  const railRef = useScrollSelectedTab(active)

  return (
    <div
      ref={railRef}
      className="flex min-w-0 gap-1.5 overflow-x-auto overscroll-x-contain border-b border-border px-4 py-3 [scrollbar-width:none] sm:px-6"
      role="tablist"
      aria-label={ariaLabel}
    >
      {tabs.map(({ id, label, count, missing }, index) => {
        const selected = id === active
        return (
          <button
            key={id}
            id={`${idPrefix}-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`${idPrefix}-panel`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(id)}
            onKeyDown={(event) => {
              const { key } = event
              if (key !== "ArrowRight" && key !== "ArrowLeft" && key !== "Home" && key !== "End") return
              event.preventDefault()
              const next = key === "Home" ? 0 : key === "End" ? tabs.length - 1 : (index + (key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length
              onChange(tabs[next].id)
              document.getElementById(`${idPrefix}-tab-${tabs[next].id}`)?.focus({ preventScroll: true })
            }}
            title={missing ? "Needs attention" : undefined}
            className={cn(
              "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-primary",
              selected
                ? "border-primary bg-primary text-primary-foreground"
                : missing
                  ? "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300"
                  : "border-border bg-background text-muted-foreground hover:border-border hover:text-foreground",
            )}
          >
            {missing ? <Warning16Regular className={cn("size-3.5 shrink-0", selected ? "text-primary-foreground" : "text-amber-600 dark:text-amber-300")} aria-hidden="true" /> : null}
            {label}
            {missing ? <span className="sr-only"> (needs attention)</span> : null}
            {count !== undefined ? <span className={cn("tabular-nums", selected ? "text-primary-foreground/80" : "opacity-80")}>{count}</span> : null}
          </button>
        )
      })}
    </div>
  )
}
