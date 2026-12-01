"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { ChartMultiple20Regular, DataBarVertical20Regular, DocumentData20Regular } from "@fluentui/react-icons"

import ReportsAnalyticsView from "@/components/dashboard/reports-analytics-view"
import { KpiReportsWorkspace } from "@/components/dashboard/kpi/kpi-reports-workspace"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import {
  ATTENDANCE_REPORTS_ROUTE_PERMISSION,
  hasPermission,
  normalizePermissionLabels,
} from "@/lib/dashboard-permissions"
import { reportsEnabled } from "@/lib/kpi-session"
import { PageShell, PageShellBody, PageShellHeader, PageShellTabs } from "@/components/dashboard/page-shell"

type ReportsTab = "operations" | "kpi"

export function UnifiedReportsView() {
  const actor = useDashboardActor()
  const router = useRouter()
  const searchParams = useSearchParams()
  const labels = normalizePermissionLabels(actor.permissionLabels)
  const selfOnly = labels.includes("data_scope:self") &&
    !["data_scope:company", "data_scope:branch", "data_scope:department", "data_scope:team"].some((scope) => labels.includes(scope))
  const operationalAccess = !selfOnly && hasPermission(actor.permissionLabels, ATTENDANCE_REPORTS_ROUTE_PERMISSION)
  const kpiAccess = reportsEnabled && actor.scope === "company"
  const requestedTab = searchParams?.get("tab")
  const selectedTab = requestedTab === "kpi" && kpiAccess ? "kpi" :
    requestedTab === "operations" && operationalAccess ? "operations" :
    operationalAccess ? "operations" : "kpi"
  const roles = actor.roleNames ?? []
  const personal = selfOnly || !roles.some((role) =>
    ["COMPANY_ADMIN", "HR_MANAGER", "DEPARTMENT_MANAGER", "BRANCH_MANAGER", "MANAGEMENT"].includes(role.toUpperCase()),
  )

  const header = (
    <PageShellHeader
      withTabs={operationalAccess && kpiAccess}
      icon={DataBarVertical20Regular}
      title="Reports & Analytics"
      description="Generate reports from the data you are authorized to see."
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
    { id: "operations", label: "Operational reports", icon: DocumentData20Regular },
    { id: "kpi", label: "KPI reports", icon: ChartMultiple20Regular },
  ]

  return (
    <PageShell className="overflow-hidden">
      {header}
      {operationalAccess && kpiAccess ? (
        <PageShellTabs<ReportsTab>
          tabs={tabs}
          active={selectedTab}
          onChange={(tab) => router.replace(`/dashboard/operations/reports?tab=${tab}`, { scroll: false })}
          ariaLabel="Report categories"
          idPrefix="reports"
        />
      ) : null}
      {selectedTab === "operations" && operationalAccess ? (
        <PageShellBody flush idPrefix={operationalAccess && kpiAccess ? "reports" : undefined} tabId={selectedTab}>
          <ReportsAnalyticsView embedded />
        </PageShellBody>
      ) : kpiAccess ? (
        <PageShellBody idPrefix={operationalAccess && kpiAccess ? "reports" : undefined} tabId={selectedTab}>
          <KpiReportsWorkspace personal={personal} embedded />
        </PageShellBody>
      ) : null}
    </PageShell>
  )
}
