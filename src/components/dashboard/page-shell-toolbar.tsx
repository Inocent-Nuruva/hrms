"use client"

import * as React from "react"

import { UmojaSpinner as Spinner } from "@/components/ui/umoja-loader"
import { ArrowClockwise16Regular, ChevronDown16Regular, Dismiss12Regular, Filter16Regular, MoreHorizontal20Regular } from "@fluentui/react-icons"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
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
  /** From this toolbar width up the action is left out, for a compact form of other actions. */
  hideFrom?: ToolbarSize
  /** Below `showFrom`: "menu" (default) moves the action into ⋯; "hide" leaves it out. */
  collapse?: "menu" | "hide"
  /** Always in the ⋯ menu, for rarely used variants of another action. */
  menuOnly?: boolean
  /** Makes the button a dropdown of these choices; in ⋯ they show under the label. */
  items?: PageShellToolbarMenuItem[]
  /** Shows a spinner in place of the icon and disables the action. */
  busy?: boolean
}

export type PageShellToolbarMenuItem = {
  id: string
  label: string
  icon?: React.ReactNode
  onClick: () => void
  disabled?: boolean
  title?: string
}

export type PageShellActiveFilter = { key: string; label: string; clear: () => void }

/**
 * "field" toolbar controls share the look of the form inputs: white, a 1px
 * light-grey border, the input radius and height, and a brand border on
 * hover, focus and while open.
 */
const FIELD_CONTROL =
  "!h-8 !min-h-8 !rounded-[2px] !border !border-solid !border-[var(--colorNeutralStroke1,#d1d1d1)] !bg-[var(--colorNeutralBackground1,#ffffff)] transition-colors hover:!border-[var(--colorCompoundBrandStroke,#0f6cbd)] focus-visible:!border-[var(--colorCompoundBrandStroke,#0f6cbd)] aria-expanded:!border-[var(--colorCompoundBrandStroke,#0f6cbd)] data-[popup-open]:!border-[var(--colorCompoundBrandStroke,#0f6cbd)]"

function ActionIcon({ action }: { action: PageShellToolbarAction }) {
  if (action.busy) return <Spinner size="extra-tiny" aria-hidden="true" className="shrink-0" />
  return <>{action.icon}</>
}

function MenuItems({ items }: { items: PageShellToolbarMenuItem[] }) {
  return items.map((item) => (
    <DropdownMenuItem key={item.id} disabled={item.disabled} title={item.title} onClick={item.onClick}>
      {item.icon}
      {item.label}
    </DropdownMenuItem>
  ))
}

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
  appearance = "default",
  inlineFilterChips = false,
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
  /** "field": buttons and the Filters control look like the form inputs. */
  appearance?: "default" | "field"
  /** Shows active filter chips beside the Filters button instead of in a row below. */
  inlineFilterChips?: boolean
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
  const field = appearance === "field"
  // On a phone the chips keep their own scrolling row below.
  const chipsInline = inlineFilterChips && activeFilters.length > 0 && !narrow
  // A view control and Filters leave no room for the count on a phone.
  const summaryBelow = narrow && Boolean(view) && Boolean(filters)
  const atLeast = (limit: ToolbarSize) => SIZES.indexOf(size) >= SIZES.indexOf(limit)
  const shown = actions.filter((action) => !action.hideFrom || !atLeast(action.hideFrom))
  const fits = (action: PageShellToolbarAction) =>
    !action.menuOnly && (action.primary || atLeast(action.showFrom ?? "narrow"))
  const collapsed = shown.filter((action) => !fits(action) && (action.menuOnly || action.collapse !== "hide"))
  // A menu for one item only adds a click: show that action as an icon instead.
  // Field toolbars keep ⋯ for a menu-only action, so its icon isn't mistaken for another button.
  const single = collapsed.length === 1 && collapsed[0].icon && !(field && collapsed[0].menuOnly) ? collapsed[0] : null
  const menuActions = single ? [] : collapsed
  const buttons = shown.filter((action) => (fits(action) || action === single))

  const chips = activeFilters.map((filter) => (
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
  ))

  const actionsBlock = actions.length ? (
    <div className="ml-auto flex shrink-0 items-center gap-2">
      {buttons.map((action) => {
        const iconOnly = Boolean(action.icon) && (action.iconOnly || action === single || (action.primary && narrow))
        const buttonClass = cn(
          iconOnly ? "!size-8 !min-w-8 !p-0" : "!min-h-8 gap-1.5 whitespace-nowrap",
          field && !action.primary && FIELD_CONTROL,
          field && !action.primary && !iconOnly && "!px-2.5",
        )
        const content = (
          <>
            <ActionIcon action={action} />
            {iconOnly ? null : action.label}
          </>
        )
        const buttonProps = {
          type: "button" as const,
          variant: action.primary ? undefined : ("outline" as const),
          size: iconOnly ? ("icon-sm" as const) : ("sm" as const),
          className: buttonClass,
          disabled: action.disabled || action.busy,
          "aria-busy": action.busy || undefined,
          "aria-label": action.ariaLabel ?? (iconOnly ? action.label : undefined),
          title: action.title ?? (iconOnly ? action.label : undefined),
        }
        if (action.items?.length) {
          return (
            <DropdownMenu key={action.id}>
              <DropdownMenuTrigger render={<Button {...buttonProps} />}>
                {content}
                {iconOnly ? null : <ChevronDown16Regular data-icon="inline-end" />}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-auto min-w-44">
                <MenuItems items={action.items} />
              </DropdownMenuContent>
            </DropdownMenu>
          )
        }
        return (
          <Button key={action.id} {...buttonProps} onClick={action.onClick}>
            {content}
          </Button>
        )
      })}
      {menuActions.length ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            className={cn(
              "inline-flex size-8 items-center justify-center rounded-md border border-border bg-background text-foreground transition-colors hover:bg-muted",
              field && FIELD_CONTROL,
            )}
            aria-label="More actions"
            title="More actions"
          >
            <MoreHorizontal20Regular className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto min-w-48">
            {menuActions.map((action, index) =>
              action.items?.length ? (
                <DropdownMenuGroup key={action.id}>
                  {index > 0 ? <DropdownMenuSeparator /> : null}
                  <DropdownMenuLabel>{action.label}</DropdownMenuLabel>
                  <MenuItems items={action.items} />
                  {index < menuActions.length - 1 && !menuActions[index + 1].items?.length ? <DropdownMenuSeparator /> : null}
                </DropdownMenuGroup>
              ) : (
                <DropdownMenuItem
                  key={action.id}
                  disabled={action.disabled || action.busy}
                  title={action.title}
                  onClick={action.onClick}
                >
                  <ActionIcon action={action} />
                  {action.label}
                </DropdownMenuItem>
              ),
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  ) : null

  return (
    <div ref={ref} className={cn("border-b border-border bg-muted/[0.12]", className)}>
      {/* Field toolbars wrap whole groups: the actions move to a right-aligned
          second line before the count or chips are cut short. */}
      <div className={cn("flex min-w-0 items-center gap-2 px-4 py-2 sm:px-6", (narrow || field) && "flex-wrap")}>
        {search ? <div className={cn("min-w-0", narrow ? "w-full" : "w-80 shrink")}>{search}</div> : null}
        <div
          className={cn(
            "flex min-w-0 items-center gap-2",
            field ? (narrow ? "flex-1" : "flex-wrap") : narrow ? "w-full" : "flex-1",
            (summaryBelow || chipsInline) && "flex-wrap",
          )}
        >
        {view}
        {filters ? (
          <Popover open={filtersOpen} onOpenChange={setFiltersOpen}>
            <PopoverTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className={cn(
                    "!min-h-8 shrink-0 gap-1.5",
                    field && cn(FIELD_CONTROL, "!px-2.5 !font-normal"),
                    activeFilters.length > 0 && (field ? "!text-primary" : "!border-primary/40 !text-primary"),
                  )}
                />
              }
            >
              <Filter16Regular data-icon="inline-start" />
              <span>Filters</span>
              {activeFilters.length > 0 ? (
                field ? (
                  <span className="tabular-nums">· {activeFilters.length}</span>
                ) : (
                  <Badge>{activeFilters.length}</Badge>
                )
              ) : null}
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
        {chipsInline ? (
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {chips}
            {onClearFilters && activeFilters.length > 1 ? (
              <button type="button" className="shrink-0 text-xs font-medium whitespace-nowrap text-primary hover:underline" onClick={onClearFilters}>
                Clear all
              </button>
            ) : null}
          </div>
        ) : null}
        {summary ? (
          <span aria-live="polite" className={cn("min-w-0 truncate text-xs tabular-nums text-muted-foreground", summaryBelow && "order-last w-full")}>{summary}</span>
        ) : null}
        {field ? null : actionsBlock}
        </div>
        {field ? actionsBlock : null}
      </div>
      {activeFilters.length && !chipsInline ? (
        <div className={cn("flex items-center gap-1.5 px-4 pb-2 sm:px-6", narrow ? "overflow-x-auto overscroll-x-contain" : "flex-wrap")}>
          {chips}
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
