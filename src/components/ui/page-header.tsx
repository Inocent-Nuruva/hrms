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

/**
 * Shared header for list pages: title and description on the left, count
 * tiles and actions on the right. Stacks on phones, one row on wider screens.
 */
export function PageHeader({
  title,
  description,
  titleAddon,
  icon,
  stats,
  actions,
  className,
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
  as?: "h1" | "h2" | "h3"
}) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-3", className)}>
      <div className="flex min-w-0 flex-[1_1_24rem] items-start gap-3">
        {icon ? <IconBadge icon={icon} size="md" className="shrink-0" /> : null}
        <div className="min-w-0 wrap-anywhere">
          <div className="flex flex-wrap items-center gap-1">
            <Heading className="min-w-0 text-base font-semibold tracking-tight text-foreground">{title}</Heading>
            {titleAddon}
          </div>
          {description ? <p className="mt-0.5 text-sm text-muted-foreground">{description}</p> : null}
        </div>
      </div>
      {stats?.length || actions ? (
        <div className={cn("flex min-w-0 max-w-full flex-wrap items-center gap-2", (stats?.length ?? 0) > 1 && "max-sm:w-full")}>
          {stats?.length ? (
            <div className={cn("min-w-0 gap-2", stats.length > 1 ? "grid w-full grid-cols-2 sm:flex sm:w-auto sm:flex-wrap" : "flex")}>
              {stats.map((stat) => (
                <div key={stat.label} className="min-w-20 max-w-full rounded-lg border border-border bg-muted/30 px-3 py-1.5 text-center wrap-anywhere">
                  <div className={cn("text-lg font-semibold tabular-nums", toneClass[stat.tone ?? "default"])}>{stat.value}</div>
                  <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{stat.label}</div>
                </div>
              ))}
            </div>
          ) : null}
          {actions ? <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
    </div>
  )
}
