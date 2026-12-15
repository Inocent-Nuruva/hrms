"use client"

import * as React from "react"

import { ArrowClockwise16Regular, ChevronDown16Regular, Dismiss12Regular, Filter16Regular, MoreHorizontal20Regular } from "@fluentui/react-icons"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"

const SIZES = ["narrow", "medium", "wide", "extra-wide"] as const
type ToolbarSize = (typeof SIZES)[number]

/** Width of the toolbar itself, so an open sidebar counts as a smaller screen. */
function toolbarSize(width: number): ToolbarSize {
  if (width < 640) return "narrow"
  if (width < 880) return "medium"
  return width < 1280 ? "wide" : "extra-wide"
}

export type PageShellToolbarAction = {
  id: string
  label: string
  icon?: React.ReactNode
  onClick: () => void
  disabled?: boolean
  title?: string
  ariaLabel?: string
  /** Filled button; stays visible at every width (icon only when narrow). */
  primary?: boolean
  /** Icon button when it is in the toolbar (the label is used in the menu). */
  iconOnly?: boolean
  /** Smallest toolbar width that shows the button; below it the action is in the ⋯ menu. */
  showFrom?: ToolbarSize
  /** Always in the ⋯ menu, for rarely used variants of another action. */
  menuOnly?: boolean
}

export type PageShellActiveFilter = { key: string; label: string; clear: () => void }

/**
 * One-row toolbar under the page header: search, Filters popover and count on
 * the left, actions on the right. Active filters show as removable chips below.
 * When narrow, search gets its own row and secondary actions move into ⋯.
 */
export function PageShellToolbar({
  search,
  view,
  filters,
  activeFilters = [],
  onClearFilters,
  onApplyFilters,
  onResetFilters,
  applyDisabled = false,
  summary,
  actions: pageActions = [],
  onRefresh,
  refreshing = false,
  refreshLabel = "Refresh",
  className,
}: {
  /** A search box with `className="w-full !max-w-none"`. */
  search?: React.ReactNode
  /** A control that switches what the table shows; always visible. */
  view?: React.ReactNode
  /** `PageShellField`s for the Filters popover. */
  filters?: React.ReactNode
  activeFilters?: PageShellActiveFilter[]
  onClearFilters?: () => void
  /** For filters that load only when asked: adds Apply (and Reset) to the popover. */
  onApplyFilters?: () => void
  onResetFilters?: () => void
  applyDisabled?: boolean
  summary?: React.ReactNode
  actions?: PageShellToolbarAction[]
  /** Adds the standard refresh action after `actions`. */
  onRefresh?: () => void
  refreshing?: boolean
  refreshLabel?: string
  className?: string
}) {
  const ref = React.useRef<HTMLDivElement>(null)
  const [size, setSize] = React.useState<ToolbarSize>("wide")
  const [filtersOpen, setFiltersOpen] = React.useState(false)
  React.useLayoutEffect(() => {
    const element = ref.current
    if (!element || typeof ResizeObserver === "undefined") return
    const measure = () => {
      if (element.clientWidth > 0) setSize(toolbarSize(element.clientWidth))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const actions: PageShellToolbarAction[] = onRefresh
    ? [...pageActions, {
        id: "refresh",
        label: "Refresh",
        ariaLabel: refreshLabel,
        title: refreshLabel,
        icon: <ArrowClockwise16Regular className={refreshing ? "animate-spin" : undefined} />,
        onClick: onRefresh,
        disabled: refreshing,
        iconOnly: true,
        showFrom: "medium",
      }]
    : pageActions
  const narrow = size === "narrow"
  // A view control and Filters leave no room for the count on a phone.
  const summaryBelow = narrow && Boolean(view) && Boolean(filters)
  const fits = (action: PageShellToolbarAction) =>
    !action.menuOnly && (action.primary || SIZES.indexOf(size) >= SIZES.indexOf(action.showFrom ?? "narrow"))
  const collapsed = actions.filter((action) => !fits(action))
  // A menu for one item only adds a click: show that action as an icon instead.
  const single = collapsed.length === 1 && collapsed[0].icon ? collapsed[0] : null
  const menuActions = single ? [] : collapsed
  const buttons = actions.filter((action) => !menuActions.includes(action))

  return (
    <div ref={ref} className={cn("border-b border-border bg-muted/[0.12]", className)}>
      <div className={cn("flex min-w-0 items-center gap-2 px-4 py-2 sm:px-6", narrow && "flex-wrap")}>
        {search ? <div className={cn("min-w-0", narrow ? "w-full" : "w-80 shrink")}>{search}</div> : null}
        <div className={cn("flex min-w-0 items-center gap-2", narrow ? "w-full" : "flex-1", summaryBelow && "flex-wrap")}>
        {view}
        {filters ? (
          <Popover open={filtersOpen} onOpenChange={setFiltersOpen}>
            <PopoverTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className={cn("!min-h-8 shrink-0 gap-1.5", activeFilters.length > 0 && "!border-primary/40 !text-primary")}
                />
              }
            >
              <Filter16Regular data-icon="inline-start" />
              <span>Filters</span>
              {activeFilters.length > 0 ? <Badge>{activeFilters.length}</Badge> : null}
              <ChevronDown16Regular data-icon="inline-end" />
            </PopoverTrigger>
            <PopoverContent
              align="start"
              aria-label="Filters"
              className="flex max-h-[min(34rem,var(--available-height))] w-[min(27rem,calc(100vw-1.5rem))] flex-col overflow-hidden p-0"
            >
              <div className="min-h-0 overflow-y-auto p-4">
                <div className="grid gap-3 sm:grid-cols-2">{filters}</div>
              </div>
              {onApplyFilters ? (
                <div className="flex shrink-0 justify-end gap-2 border-t border-border px-4 py-3">
                  {onResetFilters ? (
                    <Button type="button" variant="outline" size="sm" onClick={() => { onResetFilters(); setFiltersOpen(false) }}>Reset</Button>
                  ) : null}
                  <Button type="button" size="sm" disabled={applyDisabled} onClick={() => { onApplyFilters(); setFiltersOpen(false) }}>Apply</Button>
                </div>
              ) : null}
            </PopoverContent>
          </Popover>
        ) : null}
        {summary ? (
          <span aria-live="polite" className={cn("min-w-0 truncate text-xs tabular-nums text-muted-foreground", summaryBelow && "order-last w-full")}>{summary}</span>
        ) : null}
        {actions.length ? (
          <div className="ml-auto flex shrink-0 items-center gap-2">
            {buttons.map((action) => {
              const iconOnly = Boolean(action.icon) && (action.iconOnly || action === single || (action.primary && narrow))
              return (
                <Button
                  key={action.id}
                  type="button"
                  variant={action.primary ? undefined : "outline"}
                  size={iconOnly ? "icon-sm" : "sm"}
                  className={iconOnly ? "!size-8 !min-w-8 !p-0" : "!min-h-8 gap-1.5 whitespace-nowrap"}
                  disabled={action.disabled}
                  onClick={action.onClick}
                  aria-label={action.ariaLabel ?? (iconOnly ? action.label : undefined)}
                  title={action.title ?? (iconOnly ? action.label : undefined)}
                >
                  {action.icon}
                  {iconOnly ? null : action.label}
                </Button>
              )
            })}
            {menuActions.length ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  className="inline-flex size-8 items-center justify-center rounded-md border border-border bg-background text-foreground transition-colors hover:bg-muted"
                  aria-label="More actions"
                  title="More actions"
                >
                  <MoreHorizontal20Regular className="size-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-48">
                  {menuActions.map((action) => (
                    <DropdownMenuItem key={action.id} disabled={action.disabled} title={action.title} onClick={action.onClick}>
                      {action.icon}
                      {action.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        ) : null}
        </div>
      </div>
      {activeFilters.length ? (
        <div className={cn("flex items-center gap-1.5 px-4 pb-2 sm:px-6", narrow ? "overflow-x-auto overscroll-x-contain" : "flex-wrap")}>
          {activeFilters.map((filter) => (
            <button
              key={filter.key}
              type="button"
              onClick={filter.clear}
              aria-label={`Remove filter ${filter.label}`}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-muted/40 px-2.5 py-0.5 text-xs whitespace-nowrap text-foreground hover:bg-muted"
            >
              {filter.label}
              <Dismiss12Regular className="text-muted-foreground" />
            </button>
          ))}
          {onClearFilters ? (
            <button type="button" className="ml-1 shrink-0 text-xs font-medium whitespace-nowrap text-primary hover:underline" onClick={onClearFilters}>
              Clear all
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
