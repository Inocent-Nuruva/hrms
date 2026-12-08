"use client"

import { PayrollRunPanel } from "./payroll-run-panel"

import * as React from "react"
import Link from "next/link"
import {
  ArrowClockwise20Regular,
  CalendarLtr20Regular,
  CheckmarkCircle20Filled,
  ErrorCircle20Regular,
  LockOpen20Regular,
  Open20Regular,
  PauseCircle20Regular,
} from "@fluentui/react-icons"

import {
  ProfileErrorState,
  ProfileLoadingState,
  ProfileNotice,
} from "@/components/dashboard/employee-profile/profile-kit"
import {
  DetailGrid,
  SetupEmptyState,
  SetupStatusTag,
  SetupTable,
  StepSection,
  formatDate,
  formatDateTime,
  humanize,
  useSetupAction,
  type SetupColumn,
} from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { IconBadge } from "@/components/ui/icon-badge"
import {
  payrollActivationApi,
  type EnrollmentEmployee,
  type PeriodReadinessEmployee,
  type PeriodReadinessSummary,
} from "@/lib/payroll-activation-api"
import { cn } from "@/lib/utils"
import { ContractWarningNotice } from "@/components/dashboard/payroll-enrollment/contract-warning"

import {
  EnrollmentStatusTag,
  MetricTile,
  ReadinessTag,
  employeeLine,
  useKeyedData,
  type PayrollActivationPermissions,
} from "./activation-kit"

/** Live readiness of one period, and the action that opens it. */
export function PeriodReadinessDrawer({
  period,
  permissions,
  onClose,
  onChanged,
}: {
  period: PeriodReadinessSummary
  permissions: PayrollActivationPermissions
  onClose: () => void
  /** Called after the period opens so the list refreshes. */
  onChanged: () => void
}) {
  const query = useKeyedData((token) => payrollActivationApi.periodReadiness(token, period.id), String(period.id))
  const { busy, run } = useSetupAction()
  const readiness = query.data
  const status = readiness?.status ?? period.status
  const canOpen = permissions.canActivate && status === "SCHEDULED" && Boolean(readiness?.ready)

  async function openPeriod() {
    if (!readiness) return
    const ok = await fluentConfirm(
      `Open ${readiness.name} (${formatDate(readiness.startDate)} – ${formatDate(readiness.endDate)})? Readiness is checked again, and a snapshot of it is kept with the period.`,
      { title: "Open payroll period", confirmLabel: "Open period" },
    )
    if (!ok) return
    const result = await run("open", (token) => payrollActivationApi.openPeriod(token, readiness.id, readiness.version), {
      success: `${readiness.name} is open`,
    })
    if (result) {
      query.setData(result)
      onChanged()
    } else {
      // Blocked or changed by someone else: show the current state.
      await query.reload()
    }
  }

  const footer = (
    <>
      <Button appearance="secondary" onClick={onClose} disabled={busy !== null}>
        Close
      </Button>
      <Button
        appearance="secondary"
        icon={<ArrowClockwise20Regular />}
        disabled={busy !== null || query.loading}
        onClick={() => void query.reload()}
      >
        Check again
      </Button>
      {permissions.canActivate && status === "SCHEDULED" ? (
        <Button
          appearance="primary"
          icon={<LockOpen20Regular />}
          disabled={busy !== null || !canOpen}
          title={canOpen ? undefined : "Resolve the blocking issues first"}
          onClick={() => void openPeriod()}
        >
          {busy === "open" ? "Opening…" : "Open period"}
        </Button>
      ) : null}
    </>
  )

  return (
    <AppDrawer
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      size="lg"
      icon={<CalendarLtr20Regular />}
      title={readiness?.name ?? period.name}
      description={`${formatDate(period.startDate)} – ${formatDate(period.endDate)} · payment ${formatDate(period.paymentDate)}`}
      headerAside={<SetupStatusTag status={status} />}
      busy={busy !== null}
      footer={footer}
    >
      {query.loading && !readiness ? (
        <ProfileLoadingState label="Checking period readiness…" rows={4} />
      ) : query.error && !readiness ? (
        <ProfileErrorState message={query.error} onRetry={() => void query.reload()} />
      ) : readiness ? (
        <div className="flex flex-col gap-6">
          <ReadinessBanner
            status={readiness.status}
            ready={readiness.ready}
            openedAt={readiness.openedAt}
            blockingIssues={readiness.blockingIssues}
          />

          <StepSection title="Period">
            <DetailGrid
              columns={3}
              items={[
                { label: "Sequence", value: readiness.sequence },
                { label: "Dates", value: `${formatDate(readiness.startDate)} – ${formatDate(readiness.endDate)}` },
                { label: "Cut-off", value: formatDate(readiness.cutoffDate) },
                { label: "Payment date", value: formatDate(readiness.paymentDate) },
                { label: "Status", value: humanize(readiness.status) },
                { label: "Opened", value: formatDateTime(readiness.openedAt) },
              ]}
            />
          </StepSection>

          <StepSection title="Payroll setup">
            {readiness.setup.complete ? (
              <ProfileNotice tone="info">Company payroll configuration is complete.</ProfileNotice>
            ) : (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
                <p className="font-medium">Setup is not complete.</p>
                {readiness.setup.incompleteSteps.length ? (
                  <ul className="mt-1 list-disc pl-5">
                    {readiness.setup.incompleteSteps.map((step) => (
                      <li key={step}>{humanize(step)}</li>
                    ))}
                  </ul>
                ) : null}
                <Link
                  href="/dashboard/payroll/setup"
                  className="mt-2 inline-flex items-center gap-1 font-medium text-primary hover:underline"
                >
                  Open payroll setup
                  <Open20Regular aria-hidden="true" className="size-4" />
                </Link>
              </div>
            )}
          </StepSection>

          <StepSection title="Totals">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <MetricTile label="Active enrollments" value={readiness.totals.activeEnrollments} />
              <MetricTile label="Ready" value={readiness.totals.ready} tone={readiness.totals.ready ? "success" : "default"} />
              <MetricTile label="With errors" value={readiness.totals.withErrors} tone={readiness.totals.withErrors ? "danger" : "default"} />
              <MetricTile
                label="With warnings"
                value={readiness.totals.withWarnings}
                tone={readiness.totals.withWarnings ? "warning" : "default"}
              />
              <MetricTile label="On hold" value={readiness.totals.onHold} tone={readiness.totals.onHold ? "warning" : "default"} />
              <MetricTile
                label="Awaiting activation"
                value={readiness.totals.awaitingActivation}
                tone={readiness.totals.awaitingActivation ? "warning" : "default"}
              />
              <MetricTile
                label="Active, not enrolled"
                value={readiness.totals.activeEmployeesNotEnrolled}
                tone={readiness.totals.activeEmployeesNotEnrolled ? "warning" : "default"}
              />
            </div>
          </StepSection>

          <PayrollRunPanel
            periodId={period.id}
            status={status}
            employees={readiness.employees}
            onChanged={() => { void query.reload(); onChanged() }}
          />
          <ReadinessEmployees employees={readiness.employees} />
          <NotEnrolled employees={readiness.notEnrolled} />
        </div>
      ) : null}
    </AppDrawer>
  )
}

function ReadinessBanner({
  status,
  ready,
  openedAt,
  blockingIssues,
}: {
  status: PeriodReadinessSummary["status"]
  ready: boolean
  openedAt: string | null
  blockingIssues: string[]
}) {
  const scheduled = status === "SCHEDULED"
  const good = scheduled ? ready : true
  const title = !scheduled
    ? `This period is ${humanize(status).toLowerCase()}${openedAt ? `, opened ${formatDateTime(openedAt)}` : ""}.`
    : ready
      ? "Ready to open"
      : `Blocked: ${blockingIssues.length || 1} issue${blockingIssues.length === 1 ? "" : "s"} to resolve`
  return (
    <div
      role={!good ? "alert" : undefined}
      className={cn(
        "flex items-start gap-3 rounded-lg border px-3 py-3",
        good
          ? "border-emerald-200 bg-emerald-50 dark:border-emerald-900/60 dark:bg-emerald-950/30"
          : "border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/30",
      )}
    >
      <IconBadge size="sm" tone={good ? "success" : "danger"}>
        {good ? <CheckmarkCircle20Filled /> : <ErrorCircle20Regular />}
      </IconBadge>
      <div className="min-w-0 text-sm">
        <p className="font-semibold text-foreground">{title}</p>
        {scheduled && ready ? (
          <p className="text-muted-foreground">Setup is complete and every active, not-on-hold enrollment passes validation.</p>
        ) : null}
        {blockingIssues.length && scheduled ? (
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-rose-700 dark:text-rose-300">
            {blockingIssues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  )
}

function ReadinessEmployees({ employees }: { employees: PeriodReadinessEmployee[] }) {
  const columns: SetupColumn<PeriodReadinessEmployee>[] = [
    {
      key: "employee",
      header: "Employee",
      className: "min-w-48",
      cell: (row) => (
        <div className="min-w-0">
          <Link
            href={`/dashboard/payroll/enrollment/${row.enrollmentId}`}
            className="font-medium text-foreground hover:text-primary hover:underline"
          >
            {row.employee.fullName}
          </Link>
          <div className="truncate text-xs text-muted-foreground">{employeeLine(row.employee) || "—"}</div>
        </div>
      ),
    },
    { key: "status", header: "Status", cell: (row) => <EnrollmentStatusTag status={row.status} /> },
    ...(employees.some((row) => row.contractWarning) ? [{
      key: "contract",
      header: "Contract warning",
      className: "min-w-56",
      cell: (row: PeriodReadinessEmployee) => <ContractWarningNotice warning={row.contractWarning} />,
    }] : []),
    {
      key: "readiness",
      header: "Readiness",
      cell: (row) => (
<ReadinessTag validation={row} />
      ),
    },
    {
      key: "hold",
      header: "On hold",
      cell: (row) =>
        row.onHold ? (
          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
            <PauseCircle20Regular aria-hidden="true" className="size-4" />
            On hold
          </span>
        ) : (
          <span className="text-muted-foreground">No</span>
        ),
    },
    {
      key: "error",
      header: "First error",
      className: "min-w-56",
      cell: (row) =>
        row.firstError ? (
          <span className="text-rose-700 dark:text-rose-300">{row.firstError}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
  ]
  const blocking = employees.filter((row) =>
    (row.status === "ACTIVE" || row.status === "ENDED") && !row.onHold && !row.ready,
  ).length
  return (
    <StepSection
      title="Employees"
      description={
        blocking
          ? `${blocking} active enrollment${blocking === 1 ? " blocks" : "s block"} this period. Fix them in the Employees tab or put them on hold.`
          : "Enrollments considered for this period."
      }
    >
      <SetupTable
        ariaLabel="Enrollments in this period"
        rows={employees}
        columns={columns}
        rowKey={(row) => row.enrollmentId}
        empty={
          <SetupEmptyState
            icon={<CalendarLtr20Regular />}
            title="No enrollments"
            description="Activate at least one enrollment before opening a period."
          />
        }
      />
    </StepSection>
  )
}

function NotEnrolled({ employees }: { employees: EnrollmentEmployee[] }) {
  if (!employees.length) return null
  return (
    <StepSection
      title={`Not enrolled (${employees.length})`}
      description="Active employees with no active enrollment covering this period. They are not paid in it; this does not block opening."
    >
      <ul className="divide-y divide-border rounded-lg border border-border" aria-label="Active employees not enrolled">
        {employees.map((employee) => (
          <li key={employee.id} className="flex flex-col gap-0.5 px-3 py-2 text-sm sm:flex-row sm:items-center sm:justify-between">
            <span className="font-medium">{employee.fullName}</span>
            <span className="text-xs text-muted-foreground">{employeeLine(employee) || humanize(employee.employmentStatus)}</span>
          </li>
        ))}
      </ul>
      <Link
        href="/dashboard/payroll/enrollment"
        className="inline-flex items-center gap-1 self-start text-sm font-medium text-primary hover:underline"
      >
        Enroll employees
        <Open20Regular aria-hidden="true" className="size-4" />
      </Link>
    </StepSection>
  )
}
