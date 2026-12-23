"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { CalendarLtr20Regular, ChartMultiple20Regular, DataBarVertical20Regular, DocumentData20Regular } from "@fluentui/react-icons"

import ReportsAnalyticsView from "@/components/dashboard/reports-analytics-view"
import { KpiReportsWorkspace } from "@/components/dashboard/kpi/kpi-reports-workspace"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { KPI_PERMISSIONS, kpiCan } from "@/lib/kpi-permissions"
import {
  ATTENDANCE_REPORTS_ROUTE_PERMISSION,
  hasPermission,
  normalizePermissionLabels,
} from "@/lib/dashboard-permissions"
import { reportsEnabled } from "@/lib/kpi-session"
import { PageShell, PageShellBody, PageShellHeader, PageShellTabs } from "@/components/dashboard/page-shell"
import { Button } from "@/components/ui/button"

type ReportsTab = "attendance" | "kpi" | "other"

export function UnifiedReportsView() {
  const actor = useDashboardActor()
  const router = useRouter()
  const searchParams = useSearchParams()
  const labels = normalizePermissionLabels(actor.permissionLabels)
  const selfOnly = labels.includes("data_scope:self") &&
    !["data_scope:company", "data_scope:branch", "data_scope:department", "data_scope:team", "data_scope:direct_reports"].some((scope) => labels.includes(scope))
  const operationalAccess = !selfOnly && hasPermission(actor.permissionLabels, ATTENDANCE_REPORTS_ROUTE_PERMISSION)
  const kpiAccess = reportsEnabled && actor.scope === "company"
  const requestedTab = searchParams?.get("tab")
  const selectedTab: ReportsTab = requestedTab === "kpi" && kpiAccess ? "kpi" :
    (requestedTab === "other" || requestedTab === "operations") && operationalAccess ? "other" :
    requestedTab === "attendance" && operationalAccess ? "attendance" :
    operationalAccess ? "attendance" : "kpi"
  const personal = selfOnly || !kpiCan(actor.permissionLabels, KPI_PERMISSIONS.read)

  const header = (
    <PageShellHeader
      withTabs={operationalAccess || kpiAccess}
      icon={DataBarVertical20Regular}
      title="Reports & Analytics"
      description={selectedTab === "attendance"
        ? "Attendance patterns, exceptions and corrections."
        : selectedTab === "kpi"
          ? "KPI results and performance reporting."
          : "Workforce, leave, payroll, field and other operational reports."}
      actions={operationalAccess ? <Button variant="outline" size="sm" render={<Link href="/dashboard/operations/scheduled-reporting" />}>Scheduled reporting</Button> : undefined}
    />
  )

  if (!actor.ready || (!operationalAccess && !kpiAccess)) {
    return (
      <PageShell>
        {header}
        <PageShellBody>
          <p className="text-sm text-muted-foreground">
            {!actor.ready ? "Loading reports…" : "No reports are available for this account."}
          </p>
        </PageShellBody>
      </PageShell>
    )
  }

  const tabs: ReadonlyArray<{ id: ReportsTab; label: string; icon: typeof DocumentData20Regular }> = [
    { id: "attendance", label: "Attendance", icon: CalendarLtr20Regular },
    { id: "kpi", label: "KPI reports", icon: ChartMultiple20Regular },
    { id: "other", label: "Other reports", icon: DocumentData20Regular },
  ]

  return (
    <PageShell surface="plain">
      {header}
      {operationalAccess || kpiAccess ? (
        <PageShellTabs<ReportsTab>
          tabs={tabs.filter((tab) => tab.id === "kpi" ? kpiAccess : operationalAccess)}
          active={selectedTab}
          onChange={(tab) => router.replace(`/dashboard/operations/reports?tab=${tab}`, { scroll: false })}
          ariaLabel="Report categories"
          idPrefix="reports"
        />
      ) : null}
      {selectedTab !== "kpi" && operationalAccess ? (
        <PageShellBody flush idPrefix={operationalAccess ? "reports" : undefined} tabId={selectedTab}>
          <ReportsAnalyticsView embedded domain={selectedTab} />
        </PageShellBody>
      ) : kpiAccess ? (
        <PageShellBody idPrefix="reports" tabId={selectedTab}>
          <KpiReportsWorkspace personal={personal} embedded />
        </PageShellBody>
      ) : null}
    </PageShell>
  )
}
