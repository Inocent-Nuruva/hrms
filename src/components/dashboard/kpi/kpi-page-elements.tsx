"use client"

import * as React from "react"
import { Badge, MessageBar, MessageBarBody, type BadgeProps } from "@fluentui/react-components"
import { UmojaSpinner as Spinner } from "@/components/ui/umoja-loader"
import { Target20Regular } from "@fluentui/react-icons"
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell"
import { SelfServicePage } from "@/components/dashboard/self-service/self-service-page"
import type { PageStat } from "@/components/ui/page-header"

const tones: Record<string, BadgeProps["color"]> = {
  published: "success", approved: "success", active: "success",
  draft: "informative", draft_revision: "warning", submitted: "brand",
  archived: "subtle", returned: "warning", rejected: "danger",
  scored: "success", partial: "warning", awaiting_data: "informative",
  finalized: "success", self_submitted: "brand", manager_submitted: "brand",
}

export function KpiStatusBadge({ status }: { status: string }) {
  const normalized = status.toLowerCase()
  return <Badge appearance="outline" color={tones[normalized] ?? "informative"} className="capitalize">
    {status.replaceAll("_", " ")}
  </Badge>
}

type KpiPageIcon = React.ComponentType<{ className?: string }>

type KpiPageHeaderProps = {
  title: string
  description?: React.ReactNode
  actions?: React.ReactNode
  /** Kept for API compatibility; the shared header has no eyebrow, so it is not rendered. */
  section?: string
  /** Kept for API compatibility; every variant renders the shared page header. */
  variant?: "hero" | "plain"
  leadingContent?: React.ReactNode
  /** Kept for API compatibility; the shared header owns the title type scale. */
  titleFontFamily?: string
  /** Kept for API compatibility; the shared header owns the title type scale. */
  titleSize?: 700 | 800 | 900
  /** Kept for API compatibility; the shared header never adds space below itself. */
  flushBelow?: boolean
  icon?: KpiPageIcon
  stats?: PageStat[]
  /** Tabs follow directly below the header. */
  withTabs?: boolean
}

/**
 * KPI page header, built on the shared PageShellHeader so every KPI page
 * matches the Employees module. Render it as the first child of `KpiPage`
 * (or of a `PageShell`).
 */
export function KpiPageHeader({ title, description, actions, leadingContent, icon = Target20Regular, stats, withTabs }: KpiPageHeaderProps) {
  return <>
    {leadingContent ? <div className="px-4 pt-4 sm:px-6">{leadingContent}</div> : null}
    <PageShellHeader title={title} description={description} icon={icon} stats={stats} actions={actions} withTabs={withTabs} />
  </>
}

/**
 * Standard KPI page frame: full-width PageShell card, shared header and padded
 * body (`flush` for edge-to-edge tables). With `personal` the page is a
 * self-service page and uses `SelfServicePage` (same card, profile-style header).
 */
export function KpiPage({ children, flush = false, bodyClassName, className, personal = false, back, ...header }: KpiPageHeaderProps & {
  children: React.ReactNode
  flush?: boolean
  bodyClassName?: string
  className?: string
  /** Render as a /dashboard/me self-service page. */
  personal?: boolean
  /** Back link (self-service pages only). */
  back?: { href: string; label: string }
}) {
  if (personal) {
    return <SelfServicePage icon={header.icon ?? Target20Regular} title={header.title} description={header.description} actions={header.actions} back={back} flush={flush}>
      {header.leadingContent}
      {bodyClassName ? <div className={bodyClassName}>{children}</div> : children}
    </SelfServicePage>
  }
  return <PageShell className={className}>
    <KpiPageHeader {...header} />
    <PageShellBody flush={flush} className={bodyClassName}>{children}</PageShellBody>
  </PageShell>
}

export function KpiFeedback({ intent, children }: { intent: "error" | "success" | "warning" | "info"; children: React.ReactNode }) {
  return <MessageBar intent={intent} role={intent === "error" ? "alert" : "status"}><MessageBarBody>{children}</MessageBarBody></MessageBar>
}

export function KpiLoading({ label }: { label: string }) {
  return <div className="py-4"><Spinner label={label} size="small" /></div>
}
