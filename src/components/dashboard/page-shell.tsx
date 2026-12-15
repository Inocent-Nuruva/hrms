"use client"

import * as React from "react"

import { ArrowClockwise16Regular } from "@fluentui/react-icons"

import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/ui/page-header"
import { useScrollSelectedTab } from "@/hooks/use-scroll-selected-tab"
import { cn } from "@/lib/utils"

/**
 * The layout standard for HR workspace pages (invite, registration,
 * onboarding, contracts, letters, salary approvals, recruitment and the
 * employee profile). One width, one spacing scale, so every page lines up:
 * - surface: 100% of the content width on every device
 * - space below the section menu: 16px (phone) / 24px (tablet and up)
 * - space below the card: 24px (phone/tablet) / 40px (desktop)
 * - horizontal content padding: 16px (phone) / 24px (tablet and up)
 * Each page has exactly one home; pages are linked, never embedded in another.
 */
export const PAGE_SHELL_WIDTH = "max-w-full"

export function PageShell({
  children,
  className,
  surface = "card",
  spacing = "default",
}: {
  children: React.ReactNode
  className?: string
  /**
   * `tight` puts the card right under the section menu and close to the page
   * bottom, for list pages whose table fills the screen. `tight-top` is the
   * same for pages without a section menu above them.
   */
  spacing?: "default" | "tight" | "tight-top"
  /** Use a plain layout when the body already has its own cards or table frames. */
  surface?: "card" | "plain"
}) {
  return (
    <div className={cn(
      "mx-auto w-full min-w-0",
      spacing === "default" ? "pt-4 pb-6 sm:pt-6 lg:pb-10" : spacing === "tight-top" && "pt-3",
      PAGE_SHELL_WIDTH,
    )}>
      <section className={cn(
        "flex min-w-0 flex-col",
        surface === "card" && "rounded-[var(--hrms-control-radius)] border border-border bg-card",
        className,
      )}>
        {children}
      </section>
    </div>
  )
}

/** Title, description, optional stats and actions; sits at the top of the shell. */
export function PageShellHeader({
  title,
  description,
  titleAddon,
  icon,
  stats,
  actions,
  hidden,
  withTabs = false,
  compact = false,
  dense = false,
  as,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  /** Small element after the title (status badge, help tooltip). */
  titleAddon?: React.ReactNode
  icon?: React.ComponentProps<typeof PageHeader>["icon"]
  stats?: React.ComponentProps<typeof PageHeader>["stats"]
  actions?: React.ReactNode
  hidden?: boolean
  /** Tabs follow directly below: no bottom rule here (the tab row draws it). */
  withTabs?: boolean
  compact?: boolean
  /** Shortest header, for list pages with `PageShellToolbar`. */
  dense?: boolean
  as?: React.ComponentProps<typeof PageHeader>["as"]
}) {
  return (
    <div hidden={hidden} className={cn("px-4 sm:px-6", compact || dense ? "pt-3" : "pt-4", withTabs ? "pb-0" : cn("border-b border-border", dense ? "pb-3" : "pb-4"))}>
      <PageHeader className="min-w-0" title={title} titleAddon={titleAddon} description={description} icon={icon} stats={stats} actions={actions} compact={compact} dense={dense} as={as} />
    </div>
  )
}

export type PageShellTab<T extends string> = {
  id: T
  label: string
  icon?: React.ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" }>
  /** Shown as a small count pill after the label. */
  count?: number
}

/** Underline tabs with arrow-key navigation, the same on every HR page. */
export function PageShellTabs<T extends string>({
  tabs,
  active,
  onChange,
  ariaLabel,
  idPrefix,
  hidden,
  dense = false,
}: {
  tabs: ReadonlyArray<PageShellTab<T>>
  active: T
  onChange: (id: T) => void
  ariaLabel: string
  /** Unique per page, used for tab/panel ids. */
  idPrefix: string
  hidden?: boolean
  /** Less space above the tabs, to go with a `dense` header. */
  dense?: boolean
}) {
  const railRef = useScrollSelectedTab(hidden ? null : active)

  return (
    <div
      ref={railRef}
      hidden={hidden}
      role="tablist"
      aria-label={ariaLabel}
      className={cn("flex min-w-0 gap-1 overflow-x-auto overflow-y-hidden overscroll-x-contain border-b border-border px-2 sm:px-6", dense ? "mt-1" : "mt-3")}
    >
      {tabs.map((tab, index) => {
        const selected = tab.id === active
        const Icon = tab.icon
        return (
          <button
            key={tab.id}
            id={`${idPrefix}-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`${idPrefix}-panel`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={(event) => {
              if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return
              event.preventDefault()
              const next = tabs[(index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length]
              onChange(next.id)
              document.getElementById(`${idPrefix}-tab-${next.id}`)?.focus({ preventScroll: true })
            }}
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-2.5 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary sm:px-3",
              selected
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
            )}
          >
            {Icon ? <Icon className="size-4" aria-hidden="true" /> : null}
            {tab.label}
            {typeof tab.count === "number" && tab.count > 0 ? (
              <span
                className={cn(
                  "inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums",
                  selected ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
                )}
              >
                {tab.count}
              </span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}

/** Content area of the shell; `flush` removes padding for edge-to-edge tables. */
export function PageShellBody({
  children,
  flush = false,
  idPrefix,
  tabId,
  className,
}: {
  children: React.ReactNode
  flush?: boolean
  /** With tabs: the same prefix as PageShellTabs, for the tabpanel link. */
  idPrefix?: string
  tabId?: string
  className?: string
}) {
  return (
    <div
      role={idPrefix ? "tabpanel" : undefined}
      id={idPrefix ? `${idPrefix}-panel` : undefined}
      aria-labelledby={idPrefix && tabId ? `${idPrefix}-tab-${tabId}` : undefined}
      className={cn("min-w-0", !flush && "px-4 py-5 sm:px-6 sm:py-6", className)}
    >
      {children}
    </div>
  )
}

/**
 * Filter strip under the page header (list pages): labelled fields on the
 * left, page actions (refresh, pull from device…) on the right. One column on
 * phones, two from `sm`, fields in one row from `lg`, actions beside them from
 * `xl`. No inner card.
 */
export function PageShellFilters({
  children,
  actions,
  summary,
  className,
}: {
  /** `PageShellField`s. */
  children?: React.ReactNode
  actions?: React.ReactNode
  /** Short count text such as "12 shown". */
  summary?: React.ReactNode
  className?: string
}) {
  if (!children) {
    // Nothing to filter: count on the left, actions on the right.
    return (
      <div className={cn("flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/[0.12] px-4 py-2 sm:px-6", className)}>
        <span className="text-xs tabular-nums text-muted-foreground">{summary}</span>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    )
  }
  return (
    <div className={cn("flex flex-col gap-3 border-b border-border bg-muted/[0.12] px-4 py-3 sm:px-6 xl:flex-row xl:items-end", className)}>
      <div className="grid min-w-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(min(10rem,100%),1fr))] xl:max-w-5xl">
        {children}
      </div>
      {summary || actions ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2 xl:ml-auto xl:min-h-8 xl:justify-end">
          {summary ? <span className="text-xs tabular-nums text-muted-foreground">{summary}</span> : null}
          {actions}
        </div>
      ) : null}
    </div>
  )
}

/** One labelled control in `PageShellFilters`; `wide` gives search two columns. */
export function PageShellField({
  label,
  wide = false,
  children,
}: {
  label: string
  wide?: boolean
  children: React.ReactNode
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5 [&>*]:w-full [&>*]:!max-w-none", wide && "sm:col-span-2")}>
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </div>
  )
}

/** The standard refresh icon button for list pages. */
export function PageShellRefreshButton({
  onClick,
  loading = false,
  label = "Refresh",
}: {
  onClick: () => void
  loading?: boolean
  label?: string
}) {
  return (
    <Button type="button" variant="outline" size="icon-sm" onClick={onClick} disabled={loading} aria-label={label} title={label}>
      <ArrowClockwise16Regular className={loading ? "animate-spin" : undefined} />
    </Button>
  )
}
