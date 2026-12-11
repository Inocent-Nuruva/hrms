"use client"

import * as React from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import {
  ArrowClockwise20Regular,
  CalendarLtr20Regular,
  People20Regular,
  ShieldCheckmark20Regular,
} from "@fluentui/react-icons"

import { ProfileLoadingState } from "@/components/dashboard/employee-profile/profile-kit"
import { PageShell, PageShellBody, PageShellHeader, PageShellTabs, type PageShellTab } from "@/components/dashboard/page-shell"
import { SetupEmptyState } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { Button } from "@/components/ui/button"
import { payrollActivationApi } from "@/lib/payroll-activation-api"

import { countEnrollments } from "./activation-helpers"
import { usePayrollActivationPermissions, useKeyedData } from "./activation-kit"
import { EmployeesTab } from "./employees-tab"
import { PeriodsTab } from "./periods-tab"

export type ActivationTabId = "employees" | "periods"

const TAB_IDS = new Set<ActivationTabId>(["employees", "periods"])

function isTabId(value: string | null): value is ActivationTabId {
  return value !== null && TAB_IDS.has(value as ActivationTabId)
}

/**
 * Payroll → Activation (phase 3 of the payroll rebuild): approved enrollments
 * are validated and activated, and payroll periods are opened once every
 * active employee passes. `?tab=` keeps the open tab in the URL.
 */
export function PayrollActivationView() {
  const permissions = usePayrollActivationPermissions()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const requested = searchParams?.get("tab") ?? null
  const fallbackTab: ActivationTabId = permissions.canReadEnrollments || !permissions.canReadPeriods ? "employees" : "periods"
  const active: ActivationTabId = isTabId(requested) ? requested : fallbackTab

  const summary = useKeyedData(
    (token) => payrollActivationApi.listEnrollments(token),
    "summary",
    permissions.ready && permissions.canReadEnrollments,
  )
  const counts = summary.data ? countEnrollments(summary.data) : null

  const openTab = React.useCallback(
    (id: ActivationTabId) => {
      const params = new URLSearchParams(searchParams?.toString() ?? "")
      if (id === "employees") params.delete("tab")
      else params.set("tab", id)
      const query = params.toString()
      router.replace(`${pathname ?? "/dashboard/payroll/activation"}${query ? `?${query}` : ""}`, { scroll: false })
    },
    [pathname, router, searchParams],
  )

  const { reload } = summary
  const refreshSummary = React.useCallback(() => {
    void reload()
  }, [reload])

  if (!permissions.ready) {
    return (
      <PageShell>
        <PageShellBody>
          <ProfileLoadingState label="Loading payroll activation…" />
        </PageShellBody>
      </PageShell>
    )
  }

  if (!permissions.canReadEnrollments && !permissions.canReadPeriods) {
    return (
      <PageShell>
        <PageShellBody>
          <SetupEmptyState
            icon={<ShieldCheckmark20Regular />}
            title="You do not have access to payroll activation"
            description="Ask an administrator for the payroll activation, payroll profiles or payroll periods permission."
          />
        </PageShellBody>
      </PageShell>
    )
  }

  const tabs: PageShellTab<ActivationTabId>[] = [
    ...(permissions.canReadEnrollments
      ? [{ id: "employees" as const, label: "Employees", icon: People20Regular, count: counts?.withErrors || undefined }]
      : []),
    ...(permissions.canReadPeriods ? [{ id: "periods" as const, label: "Periods", icon: CalendarLtr20Regular }] : []),
  ]
  const shownTab: ActivationTabId = tabs.some((tab) => tab.id === active) ? active : tabs[0].id

  return (
    <PageShell>
      <PageShellHeader
        withTabs
        compact
        icon={shownTab === "periods" ? CalendarLtr20Regular : ShieldCheckmark20Regular}
        title={shownTab === "periods" ? "Payroll periods" : "Payroll activation"}
        stats={
          shownTab === "employees" && permissions.canReadEnrollments
            ? [
                {
                  label: "Awaiting activation",
                  value: counts ? counts.approved : "—",
                  tone: counts?.approved ? "warning" : "default",
                },
                { label: "Active", value: counts ? counts.active : "—", tone: counts?.active ? "success" : "default" },
                { label: "Ready", value: counts ? counts.ready : "—", tone: counts?.ready ? "success" : "default" },
                {
                  label: "With errors",
                  value: counts ? counts.withErrors : "—",
                  tone: counts?.withErrors ? "danger" : "default",
                },
                { label: "Not validated", value: counts ? counts.notValidated : "—" },
              ]
            : undefined
        }
        actions={
          shownTab === "employees" && permissions.canReadEnrollments ? (
            <Button
              variant="outline"
              size="sm"
              onClick={refreshSummary}
              disabled={summary.loading}
              aria-label="Refresh activation summary"
            >
              <ArrowClockwise20Regular aria-hidden="true" />
              Refresh
            </Button>
          ) : null
        }
      />
      <PageShellTabs
        tabs={tabs}
        active={shownTab}
        onChange={openTab}
        ariaLabel="Payroll activation sections"
        idPrefix="payroll-activation"
      />
      <PageShellBody idPrefix="payroll-activation" tabId={shownTab}>
        {shownTab === "employees" ? (
          <EmployeesTab permissions={permissions} onChanged={refreshSummary} linkedEnrollmentId={Number(searchParams?.get("enrollment")) || undefined} />
        ) : (
          <PeriodsTab permissions={permissions} linkedPeriodId={Number(searchParams?.get("period")) || undefined} />
        )}
      </PageShellBody>
    </PageShell>
  )
}
