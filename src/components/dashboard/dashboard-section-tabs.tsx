"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { useDashboardIdentity } from "@/components/dashboard/dashboard-identity"
import { Tabs2 } from "@/components/ui/tabs-2"
import { UmojaLoader } from "@/components/ui/umoja-loader"
import { canSeeDashboardPage } from "@/lib/forbidden-routes"
import { canShowKpiNavigationRoute } from "@/lib/dashboard-nav"
import { cn } from "@/lib/utils"
import type { DashboardSectionTab, DashboardSectionTabGroup } from "@/lib/dashboard-sections"

type DashboardSectionTabsProps = {
  groups: DashboardSectionTabGroup[]
  className?: string
  showGroupNavigation?: boolean
  hideOnPaths?: string[]
  activePath?: string
  ariaLabel?: string
  hideSingleTab?: boolean
  /** Items waiting on each page, by URL. */
  counts?: Record<string, number>
}

function isActivePath(path: string, url: string) {
  return path === url || path.startsWith(`${url}/`)
}

/**
 * Pages that share a `tab` show as one tab with views under it. The tab opens
 * the view being read, or the first one this person can open.
 */
export function mergeSharedTabs(items: DashboardSectionTab[], path: string) {
  const active = items
    .filter((item) => isActivePath(path, item.url))
    .sort((left, right) => right.url.length - left.url.length)[0]
  const tabs: DashboardSectionTab[] = []
  for (const item of items) {
    if (!item.tab) {
      tabs.push(item)
      continue
    }
    if (tabs.some(({ tab }) => tab === item.tab)) continue
    const views = items.filter(({ tab }) => tab === item.tab)
    const shown = active?.tab === item.tab ? active : views[0]
    // A single remaining page keeps its own name, which says more than the tab.
    tabs.push({ ...shown, title: views.length > 1 ? item.tab : shown.title })
  }
  const views = active?.tab ? items.filter(({ tab }) => tab === active.tab) : []
  return { tabs, views }
}

export function DashboardSectionTabs({
  groups,
  className,
  showGroupNavigation = false,
  hideOnPaths = [],
  activePath,
  ariaLabel,
  hideSingleTab = false,
  counts,
}: DashboardSectionTabsProps) {
  const pathname = usePathname()
  const currentPath = pathname ?? ""
  const actor = useDashboardActor()
  const identity = useDashboardIdentity()
  // Defer permission-filtered UI until after mount so SSR and the first client
  // paint both render the same placeholder (avoids hydration mismatch).
  const [mounted, setMounted] = React.useState(false)
  React.useEffect(() => {
    setMounted(true)
  }, [])

  // Stick under the site header inside the main scroll pane (header is outside scroll).
  // min-w-0 keeps horizontal tab rails scrollable inside the overflow-x-hidden main pane.
  // Solid bg-card so content never shows through the sticky rail on mobile.
  // Negative margins match parent content padding (px-3 / sm:px-4 / md:px-4).
  const stickyClassName =
    "sticky top-0 z-40 -mx-3 min-w-0 border-b border-border/80 bg-card px-3 pt-1 sm:-mx-4 sm:px-4 md:-mx-4 md:px-4"

  const filteredGroups = React.useMemo(() => {
    if (!mounted || !actor.ready) {
      return [] as DashboardSectionTabGroup[]
    }
    return groups
      .map((group) => ({
        ...group,
        items: group.items.filter((item) =>
          canShowKpiNavigationRoute(item.url, actor.roleNames, actor.scope, actor.permissionLabels) &&
          canSeeDashboardPage(item.url, actor.permissionLabels, actor.accessMode, {
            roleNames: actor.roleNames,
            scope: actor.scope,
            homeDashboardKind: identity.homeDashboardKind,
          }),
        ),
      }))
      .filter((group) => group.items.length > 0)
  }, [
    actor.accessMode,
    actor.permissionLabels,
    actor.ready,
    actor.roleNames,
    actor.scope,
    groups,
    identity.homeDashboardKind,
    mounted,
  ])

  const hasGroupedTabs =
    filteredGroups.length > 1 && filteredGroups.every((group) => Boolean(group.title))

  const path = activePath ?? currentPath
  const { tabs, views } = React.useMemo(
    () => mergeSharedTabs(filteredGroups.flatMap((group) => group.items), path),
    [filteredGroups, path],
  )

  if (hideOnPaths.includes(currentPath.replace(/\/$/, ""))) {
    return null
  }

  // Keep the tab rail height stable while permissions are resolved.
  if (!mounted || !actor.ready) {
    return (
      <div
        className={cn("flex h-8 items-center justify-center", stickyClassName, className)}
      >
        <UmojaLoader variant="action" label="Loading navigation" showLabel={false} delayMs={160} />
      </div>
    )
  }

  if (filteredGroups.length === 0) {
    return null
  }

  const tabGroups = hasGroupedTabs ? filteredGroups : [{ items: tabs }]

  // The page header already names the only page, so a rail would repeat it.
  if (hideSingleTab && !hasGroupedTabs && tabs.length === 1 && views.length < 2) {
    return null
  }

  const rail = (
    <Tabs2
      groups={tabGroups}
      currentPath={path}
      ariaLabel={ariaLabel}
      showGroupNavigation={showGroupNavigation}
      counts={counts}
      className={cn(views.length > 1 ? undefined : stickyClassName, className)}
    />
  )
  if (hasGroupedTabs || views.length < 2) return rail

  return (
    <div className={stickyClassName}>
      {rail}
      <nav aria-label={`${views[0]?.tab} views`} className="flex min-w-0 gap-1 overflow-x-auto py-1.5">
        {views.map((view) => {
          const active = isActivePath(path, view.url)
          return (
            <Link
              key={view.url}
              href={view.url}
              aria-current={active ? "page" : undefined}
              className={cn(
                "shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] leading-4 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary",
                active && "border-primary bg-primary/10 font-semibold text-primary hover:bg-primary/10 hover:text-primary",
              )}
            >
              {view.title}
            </Link>
          )
        })}
      </nav>
    </div>
  )
}
