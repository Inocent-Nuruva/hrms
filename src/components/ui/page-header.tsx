import * as React from "react"
import { IconBadge } from "@/components/ui/icon-badge"
import { cn } from "@/lib/utils"

export type PageStat = {
  label: string
  value: React.ReactNode
  tone?: "default" | "success" | "warning" | "danger" | "info"
}

const toneClass: Record<NonNullable<PageStat["tone"]>, string> = {
  default: "text-foreground",
  success: "text-emerald-600 dark:text-emerald-400",
  warning: "text-amber-600 dark:text-amber-400",
  danger: "text-rose-600 dark:text-rose-400",
  info: "text-sky-600 dark:text-sky-400",
}

/** Shared header for list pages, with an inline summary option for dense pages. */
export function PageHeader({
  title,
  description,
  titleAddon,
  icon,
  stats,
  actions,
  className,
  compact = false,
  dense = false,
  as: Heading = "h1",
}: {
  title: React.ReactNode
  description?: React.ReactNode
  titleAddon?: React.ReactNode
  /** Optional page icon, shown in the standard circular badge before the title. */
  icon?: React.ComponentType<{ className?: string }>
  stats?: PageStat[]
  actions?: React.ReactNode
  className?: string
  compact?: boolean
  /**
   * Shortest layout for full-height list pages: the action stays beside the
   * title on every width and the stats drop below it when the content area
   * (not the screen) is narrow.
   */
  dense?: boolean
  as?: "h1" | "h2" | "h3"
}) {
  if (dense) {
    return (
      <div className={cn("flex flex-wrap items-start gap-x-4 gap-y-1", className)}>
        <div className="order-1 flex min-w-0 flex-1 items-start gap-2">
          {icon ? <IconBadge icon={icon} size="sm" className="shrink-0" /> : null}
          <div className="min-w-0 flex-1">
            <div className="flex min-h-8 flex-wrap items-center gap-1">
              <Heading className="min-w-0 text-xl font-semibold tracking-tight text-foreground wrap-anywhere md:text-2xl">{title}</Heading>
              {titleAddon}
            </div>
            {description ? (
              <p className="truncate text-sm text-muted-foreground" title={typeof description === "string" ? description : undefined}>{description}</p>
            ) : null}
          </div>
        </div>
        {actions ? <div className="order-2 flex min-h-8 max-w-full shrink-0 items-center gap-2 [&>button]:!min-h-8 [&>button]:gap-1.5 @4xl/main:order-3">{actions}</div> : null}
        {stats?.length ? (
          <div className={cn("order-3 flex w-full flex-wrap items-center gap-x-3 gap-y-1 @4xl/main:order-2 @4xl/main:min-h-8 @4xl/main:w-auto @4xl/main:pl-0", icon && "pl-10")}>
            {stats.map((stat) => (
              <div key={stat.label} className="inline-flex items-baseline gap-1 text-xs">
                <span className={cn("text-sm font-semibold tabular-nums", toneClass[stat.tone ?? "default"])}>{stat.value}</span>
                <span className="text-muted-foreground">{stat.label}</span>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    )
  }
  return (
    <div className={cn("flex flex-wrap justify-between", compact ? "items-center gap-x-4 gap-y-2" : "items-start gap-3", className)}>
      <div className={cn("flex min-w-0 items-start", compact ? "flex-[1_1_12rem] gap-2" : "flex-[1_1_24rem] gap-3")}>
        {icon ? <IconBadge icon={icon} size={compact ? "sm" : "md"} className="shrink-0" /> : null}
        <div className="min-w-0 wrap-anywhere">
          <div className="flex flex-wrap items-center gap-1">
            <Heading className="min-w-0 text-2xl font-semibold tracking-tight text-foreground md:text-[1.75rem]">{title}</Heading>
            {titleAddon}
          </div>
          {description ? <p className="mt-0.5 text-sm text-muted-foreground">{description}</p> : null}
        </div>
      </div>
      {stats?.length || actions ? (
        <div className={cn("flex min-w-0 max-w-full flex-wrap items-center gap-2", compact ? "w-full justify-between lg:w-auto lg:justify-end" : (stats?.length ?? 0) > 1 && "max-sm:w-full")}>
          {stats?.length ? (
            <div className={cn("min-w-0", compact ? "flex flex-wrap items-center gap-x-3 gap-y-1" : stats.length > 1 ? "grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap" : "flex gap-2")}>
              {stats.map((stat) => (
                <div key={stat.label} className={cn("max-w-full wrap-anywhere", compact ? "inline-flex items-baseline gap-1 text-xs" : "min-w-20 rounded-lg border border-border bg-muted/30 px-3 py-1.5 text-center")}>
                  <div className={cn("font-semibold tabular-nums", compact ? "text-sm" : "text-lg", toneClass[stat.tone ?? "default"])}>{stat.value}</div>
                  <div className={cn("text-muted-foreground", !compact && "text-[11px] uppercase tracking-wide")}>{stat.label}</div>
                </div>
              ))}
            </div>
          ) : null}
          {actions ? <div className="flex min-w-0 flex-wrap items-center gap-2 max-sm:w-full">{actions}</div> : null}
        </div>
      ) : null}
    </div>
  )
}
