"use client"

import * as React from "react"
import Link from "next/link"
import { Tab, TabList } from "@fluentui/react-components"
import {
  ArrowClockwise20Regular,
  CalendarLtr20Regular,
  CheckmarkCircle20Filled,
  ErrorCircle20Regular,
  LockOpen20Regular,
  Open20Regular,
} from "@fluentui/react-icons"

import {
  ProfileErrorState,
  ProfileLoadingState,
  ProfileNotice,
} from "@/components/dashboard/employee-profile/profile-kit"
import {
  SetupStatusTag,
  StepSection,
  formatDate,
  formatDateTime,
  humanize,
  useSetupAction,
} from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { IconBadge } from "@/components/ui/icon-badge"
import {
  payrollActivationApi,
  type PeriodReadinessSummary,
} from "@/lib/payroll-activation-api"
import { cn } from "@/lib/utils"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { payrollRunApi } from "@/lib/payroll-run-api"

import {
  MetricTile,
  useKeyedData,
  type PayrollActivationPermissions,
} from "./activation-kit"
import { PayrollReconciliationWorkspace } from "./payroll-reconciliation-workspace"
import { PayrollRunPanel } from "./payroll-run-panel"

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
  const actor = useDashboardActor()
  const canImport = canPerformPermission(actor.permissionLabels, "payroll:inputs")
  const [refreshVersion, setRefreshVersion] = React.useState(0)
  const [tab, setTab] = React.useState<"overview" | "reconciliation">("overview")
  const tabId = React.useId()
  const readiness = query.data
  const status = readiness?.status ?? period.status
  const scheduled = status === "SCHEDULED"
  const canOpen = permissions.canActivate && status === "SCHEDULED" && Boolean(readiness?.ready)
  const canReconcile = permissions.canConfirmPayments || permissions.canManageWorkflow
  const canViewReconciliation = canReconcile || permissions.canReadRuns
  const showReconciliation = canViewReconciliation && tab === "reconciliation"
  const hasLockedRun = status === "LOCKED" || status === "CLOSED"

  function refreshDetails() {
    setRefreshVersion((version) => version + 1)
    void query.reload()
  }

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
        onClick={refreshDetails}
      >
        {scheduled && !showReconciliation ? "Check readiness" : "Refresh"}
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
      {canViewReconciliation ? (
        <TabList aria-label="Payroll period views" selectedValue={showReconciliation ? "reconciliation" : "overview"}
          onTabSelect={(_event, data) => setTab(data.value === "reconciliation" ? "reconciliation" : "overview")}
          className="mb-4 border-b border-border">
          <Tab value="overview" id={`${tabId}-overview-tab`} aria-controls={`${tabId}-overview`}>Overview</Tab>
          <Tab value="reconciliation" id={`${tabId}-reconciliation-tab`} aria-controls={`${tabId}-reconciliation`}>Reconciliation</Tab>
        </TabList>
      ) : null}
      <div hidden={showReconciliation} role={canViewReconciliation ? "tabpanel" : undefined}
        id={canViewReconciliation ? `${tabId}-overview` : undefined}
        aria-labelledby={canViewReconciliation ? `${tabId}-overview-tab` : undefined}>
        {query.loading && !readiness ? (
          <ProfileLoadingState label="Checking period readiness…" rows={4} />
        ) : query.error && !readiness ? (
          <ProfileErrorState message={query.error} onRetry={() => void query.reload()} />
        ) : readiness ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
              <span>Cut-off: {formatDate(readiness.cutoffDate)}</span>
              {readiness.processingDate ? <span>Processing {formatDate(readiness.processingDate)}</span> : null}
              {readiness.financialYear ? <span>Financial year {formatDate(readiness.financialYear.from)} – {formatDate(readiness.financialYear.to)}</span> : null}
              {readiness.taxYear ? <span>Tax year {readiness.taxYear.year}</span> : null}
              {readiness.openedAt ? <span>Opened: {formatDateTime(readiness.openedAt)}</span> : null}
            </div>
            {readiness.automaticCalculationError ? <p role="status" className="text-sm text-destructive">{readiness.automaticCalculationError}</p> : null}

            {scheduled ? (
              <>
                <ReadinessBanner ready={readiness.ready} blockingIssues={readiness.blockingIssues} />
                {!readiness.setup.complete ? (
                  <StepSection title="Payroll setup">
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
                  </StepSection>
                ) : null}

                <StepSection title="Readiness">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <MetricTile label="Employees" value={readiness.totals.activeEnrollments} />
                    <MetricTile label="Ready" value={readiness.totals.ready} tone={readiness.totals.ready ? "success" : "default"} />
                    <MetricTile label="Errors" value={readiness.totals.withErrors} tone={readiness.totals.withErrors ? "danger" : "default"} />
                    <MetricTile label="Warnings" value={readiness.totals.withWarnings} tone={readiness.totals.withWarnings ? "warning" : "default"} />
                  </div>
                </StepSection>
                {readiness.employees.some((row) => row.payeIssues?.length) ? (
                  <StepSection title="Employee PAYE checks">
                    <ul className="space-y-2 text-sm">
                      {readiness.employees.filter((row) => row.payeIssues?.length).map((row) => (
                        <li key={row.enrollmentId} className="rounded-md border p-2">
                          <Link className="font-medium underline" href={`/dashboard/payroll/enrollment/${row.enrollmentId}`}>
                            {row.employee.fullName}
                          </Link>
                          <ul className="mt-1 space-y-1">
                            {row.payeIssues?.map((issue) => (
                              <li key={issue.code}>{issue.fixHref
                                ? <Link className="underline" href={issue.fixHref}>{issue.message}</Link>
                                : issue.message}</li>
                            ))}
                          </ul>
                        </li>
                      ))}
                    </ul>
                  </StepSection>
                ) : null}
                {readiness.notEnrolled.length ? (
                  <ProfileNotice tone="info">
                    {readiness.notEnrolled.length} active employee{readiness.notEnrolled.length === 1 ? " is" : "s are"} not enrolled in this period and will not be paid. {" "}
                    <Link href="/dashboard/payroll/enrollment" className="font-medium underline">Review enrollments</Link>
                  </ProfileNotice>
                ) : null}
              </>
            ) : null}

            {canImport && (status === "SCHEDULED" || status === "OPEN") ? (
              <ApprovedEarningsImport periodId={period.id} onChanged={() => { refreshDetails(); onChanged() }} />
            ) : null}
            <PayrollRunPanel
              key={`${period.id}:${refreshVersion}`}
              periodId={period.id}
              status={status}
              employees={readiness.employees}
              onChanged={() => { void query.reload(); onChanged() }}
            />
          </div>
        ) : null}
      </div>
      {canViewReconciliation ? (
        <div hidden={!showReconciliation} role="tabpanel" id={`${tabId}-reconciliation`} aria-labelledby={`${tabId}-reconciliation-tab`}>
          {showReconciliation ? hasLockedRun ? (
            <PayrollReconciliationWorkspace
              key={`${period.id}:${canReconcile}:${permissions.canConfirmPayments}`}
              periodId={period.id}
              refreshVersion={refreshVersion}
              canReconcile={canReconcile}
              canRemit={permissions.canConfirmPayments}
              onChanged={() => { refreshDetails(); onChanged() }}
            />
          ) : <ProfileNotice tone="info">Reconciliation is available after payroll is locked.</ProfileNotice> : null}
        </div>
      ) : null}
    </AppDrawer>
  )
}

function ApprovedEarningsImport({ periodId, onChanged }: { periodId: number; onChanged: () => void }) {
  const { busy, run } = useSetupAction()
  const [source, setSource] = React.useState("")
  const [rows, setRows] = React.useState("")
  const [error, setError] = React.useState("")
  const [notice, setNotice] = React.useState("")

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNotice("")
    const fields = rows.trim().split(/\r?\n/).filter((line) => line.trim()).map((line) => line.split(/[,\t]/).map((value) => value.trim()))
    const invalid = fields.findIndex(([employee, code, amount, reference, earnedOn, ...extra]) =>
      !/^\d+$/.test(employee) || !Number.isSafeInteger(Number(employee)) || Number(employee) <= 0 ||
      !/^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(code ?? "") || !/^\d{1,16}(\.\d{1,2})?$/.test(amount ?? "") ||
      !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/.test(reference ?? "") ||
      (Boolean(earnedOn) && !/^\d{4}-\d{2}-\d{2}$/.test(earnedOn)) || extra.length > 0)
    if (invalid >= 0 || !fields.length || fields.length > 250) {
      setError(invalid >= 0 ? `Check the fields on row ${invalid + 1}.` : "Paste between 1 and 250 rows.")
      return
    }
    setError("")
    const entries = fields.map(([employee, component_code, amount, source_reference, earned_on]) => ({
      employee_id: Number(employee), component_code, amount, source_reference,
      ...(earned_on && { earned_on }),
    }))
    const result = await run("import", (token) => payrollRunApi.importEarnings(token, periodId, { source: source.trim(), entries }), {
      onError: setError,
    })
    if (result) {
      setRows("")
      setNotice(`${result.created.length} payroll drafts created. ${result.existing.length} already imported.`)
      onChanged()
    }
  }

  return <details className="rounded-lg border p-3">
    <summary className="cursor-pointer text-sm font-medium">Import approved earnings</summary>
    <form onSubmit={(event) => void submit(event)} className="mt-3 space-y-3">
      <FormField label="Source code" required>
        <Input required value={source} onChange={(event) => setSource(event.target.value)}
          maxLength={20} pattern={"[A-Za-z0-9][A-Za-z0-9_\\-]{0,19}"} placeholder="SALES" />
      </FormField>
      <FormField label="Approved earnings rows" required>
        <Textarea formatting={false} required value={rows} onChange={(event) => setRows(event.target.value)}
          placeholder="125,COMMISSION,85000,SALES-125" />
      </FormField>
      <p className="text-xs text-muted-foreground">Paste the employee ID, earning code, amount and source reference. Add the earning date as an optional fifth column in YYYY-MM-DD format.</p>
      <p className="text-xs text-muted-foreground">For an earning from a closed period, use Correct a locked earning in Payroll Arrears with the original date and verified evidence.</p>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {notice ? <p role="status" className="text-sm">{notice}</p> : null}
      <Button type="submit" disabled={busy !== null}>Import as drafts</Button>
    </form>
  </details>
}

function ReadinessBanner({
  ready,
  blockingIssues,
}: {
  ready: boolean
  blockingIssues: string[]
}) {
  const title = ready
    ? "Ready to open"
    : `Blocked: ${blockingIssues.length || 1} issue${blockingIssues.length === 1 ? "" : "s"} to resolve`
  return (
    <div
      role={!ready ? "alert" : undefined}
      className={cn(
        "flex items-start gap-3 rounded-lg border px-3 py-3",
        ready
          ? "border-emerald-200 bg-emerald-50 dark:border-emerald-900/60 dark:bg-emerald-950/30"
          : "border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/30",
      )}
    >
      <IconBadge size="sm" tone={ready ? "success" : "danger"}>
        {ready ? <CheckmarkCircle20Filled /> : <ErrorCircle20Regular />}
      </IconBadge>
      <div className="min-w-0 text-sm">
        <p className="font-semibold text-foreground">{title}</p>
        {ready ? (
          <p className="text-muted-foreground">Setup is complete and every active, not-on-hold enrollment passes validation.</p>
        ) : null}
        {blockingIssues.length ? (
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
