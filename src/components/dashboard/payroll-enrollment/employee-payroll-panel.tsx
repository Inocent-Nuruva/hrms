"use client"

import * as React from "react"
import {
  ProfileErrorState, ProfileInfoCard, ProfileLoadingState, ProfileStatGrid, RecordStatusTag,
} from "@/components/dashboard/employee-profile/profile-kit"
import { EnrollmentValidationDrawer } from "@/components/dashboard/payroll-activation/enrollment-validation-drawer"
import { usePayrollActivationPermissions } from "@/components/dashboard/payroll-activation/activation-kit"
import { PayrollEmployeeSalaryDialog } from "@/components/dashboard/payroll-employee-salary-dialog"
import { formatDate, formatMoney, humanize, useSetupData } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { Button } from "@/components/ui/button"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { employeeSalaryApi, type SalaryVersion } from "@/lib/employee-salary-api"
import { payrollEnrollmentApi, type EnrollmentPreviewResult, type EnrollmentSummary } from "@/lib/payroll-enrollment-api"
import { payrollSetupApi } from "@/lib/payroll-setup-api"
import { EnrollEmployeesDrawer } from "./enroll-employees-drawer"
import { EnrollmentDetailView } from "./enrollment-detail-view"
import { EnrollmentStatusTag, OnHoldTag, useEnrollmentPermissions } from "./payroll-enrollment-kit"
import { SalaryAdjustments } from "./salary-adjustments"
import { EmployeePeriodInputs } from "./employee-period-inputs"

type SalaryLine = { code: string; name: string; amount?: string; source?: string }

const todayInPayroll = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Dar_es_Salaam" }).format(new Date())

export function EmployeePayrollPanel({ employeeId, employeeName, bankAccounts }: {
  employeeId: number; employeeName: string; bankAccounts?: React.ReactNode
}) {
  const enrollmentPermissions = useEnrollmentPermissions()
  const activationPermissions = usePayrollActivationPermissions()
  const actor = useDashboardActor()
  const has = (permission: string) => canPerformPermission(actor.permissionLabels, permission)
  const readSalary = actor.ready && (has("employee_salary:read") || has("payroll:profiles-read"))
  const readEnrollment = enrollmentPermissions.ready && (enrollmentPermissions.canRead || activationPermissions.canActivate)
  const [historyPage, setHistoryPage] = React.useState(1)
  const [salaryOpen, setSalaryOpen] = React.useState(false)
  const [creating, setCreating] = React.useState(false)
  const [detailId, setDetailId] = React.useState<number | null>(null)
  const [activationRow, setActivationRow] = React.useState<EnrollmentSummary | null>(null)
  const [showBankAccounts, setShowBankAccounts] = React.useState(false)

  const salary = useSetupData(
    (token) => employeeSalaryApi.get(token, employeeId, historyPage),
    readSalary,
    String(historyPage),
  )
  const workspace = useSetupData(
    (token) => payrollEnrollmentApi.employeeWorkspace(token, employeeId),
    readEnrollment,
  )
  const { active, pending, ended } = workspace.data ?? {}
  const current = pending ?? active
  const payday = active ? todayInPayroll() : undefined
  const preview = useSetupData(
    (token) => payrollEnrollmentApi.preview(token, active!.id, payday),
    readEnrollment && !!active && !!payday && active.effectiveFrom <= payday && (!active.effectiveTo || active.effectiveTo >= payday),
    active ? `${active.id}:${active.version}:${payday}` : undefined,
  )
  const pendingPreview = useSetupData(
    (token) => payrollEnrollmentApi.preview(token, pending!.id),
    readEnrollment && !!pending,
    pending ? `${pending.id}:${pending.version}` : undefined,
  )
  const structures = useSetupData(
    (token) => payrollSetupApi.listStructures(token, "all"),
    salaryOpen,
  )
  const refresh = () => {
    void salary.reload()
    void workspace.reload()
    void preview.reload()
    void pendingPreview.reload()
  }
  if (!readSalary && !readEnrollment) return null

  const record = readSalary ? salary.data : null
  const compensation = record?.compensation
  const grade = record?.salary_structure?.grade
  const currency = compensation?.currency ?? active?.currency ?? "TZS"
  const result = preview.data?.enrollmentId === active?.id && !preview.error ? preview.data : null
  const calculation = result?.ready ? result.preview : null
  const breakdown = record?.breakdown
  const fromPreview = (category: "EARNING" | "DEDUCTION" | "EMPLOYER_CONTRIBUTION") =>
    calculation?.lines.filter((line) => line.category === category && line.code !== "BASIC")
      .map((line) => ({ ...line, source: result?.deductions.find((deduction) => deduction.code === line.code)?.source }))
  const fromStructure = (lines: NonNullable<typeof breakdown>["earnings"]) =>
    lines.filter((line) => line.component_code !== "BASIC").map((line) => ({
      code: line.component_code, name: line.component_name, amount: line.amount,
    }))
  const earnings = fromPreview("EARNING") ?? fromStructure(breakdown?.earnings ?? [])
  const periodItems = breakdown?.period_items.filter((line) =>
    !earnings.some((earning) => earning.code === line.component_code) &&
    !breakdown.deductions.some((deduction) => deduction.component_code === line.component_code)) ?? []
  const canStart = enrollmentPermissions.canWrite && !workspace.loading && !workspace.error && !pending
  const canAssign = has("employee_salary:assign") && !!record && !compensation &&
    !record.pending_compensation && !record.scheduled_compensation.length
  const pendingCheck = pendingPreview.data?.enrollmentId === pending?.id ? pendingPreview.data : null

  return (
    <div id="payroll-compensation" className="space-y-4" role="tabpanel" aria-label="Salary & Payroll">
      <ProfileInfoCard title="Salary Overview" actions={readSalary ? (
        <Button appearance="secondary" onClick={() => setSalaryOpen(true)}>
          {canAssign ? "Set up salary" : record?.pending_compensation ? "Review starting salary" : "Salary record"}
        </Button>
      ) : null}>
        {readSalary && salary.error && !record ? <ProfileErrorState message={salary.error} onRetry={() => void salary.reload()} />
          : readSalary && salary.loading && !record ? <ProfileLoadingState label="Loading salary…" />
          : compensation || calculation ? (
            <>
              <ProfileStatGrid items={[
                { label: "Basic salary", value: formatMoney(compensation?.baseSalary ?? active?.baseSalary, currency) },
                { label: calculation ? "Estimated gross" : "Structure gross", value: formatMoney(calculation?.grossPay ?? breakdown?.gross_pay, currency) },
                { label: "Estimated net", value: calculation ? formatMoney(calculation.netPay, currency) : "—" },
                { label: "Effective from", value: formatDate(compensation?.effectiveFrom ?? active?.effectiveFrom) },
              ]} />
              {calculation && result?.firstPeriod ? <p className="mt-3 text-xs text-muted-foreground">
                Estimate for {result.firstPeriod.name}
              </p> : null}
              {!calculation && breakdown ? <p className="mt-3 text-xs text-muted-foreground">
                {breakdown.note ?? "The net estimate becomes available when payroll validation passes."}
              </p> : null}
            </>
          ) : <p className="text-sm text-muted-foreground">
            {record?.pending_compensation ? "Starting salary is awaiting approval." : "No approved salary is effective today."}
          </p>}
      </ProfileInfoCard>

      {readSalary ? (
        <>
          <ProfileInfoCard title="Salary Structure">
            {record?.salary_structure ? (
              <ProfileStatGrid items={[
                { label: "Structure", value: `${record.salary_structure.name} · v${record.salary_structure.version_number}` },
                { label: "Grade", value: grade ? `${grade.code} · ${grade.name}` : "—" },
                { label: "Salary band", value: grade ? `${formatMoney(grade.minimum, currency)} – ${formatMoney(grade.maximum, currency)}` : "—" },
                { label: "Band midpoint", value: formatMoney(grade?.midpoint, currency) },
              ]} />
            ) : <p className="text-sm text-muted-foreground">No salary structure is effective today.</p>}
            {record?.scheduled_compensation.length ? <ul className="mt-3 space-y-2 text-sm">
              {record.scheduled_compensation.map((entry) => (
                <li key={entry.id} className="flex flex-wrap items-center gap-2">
                  <RecordStatusTag status="SCHEDULED" />
                  <span>{entry.salaryStructureCode} · {formatDate(entry.effectiveFrom)}</span>
                </li>
              ))}
            </ul> : null}
          </ProfileInfoCard>

          <ProfileInfoCard title="Earnings & Allowances">
            <SalaryLines currency={currency} rows={[
              ...earnings,
              ...periodItems.map((line) => ({ code: line.component_code, name: line.component_name, source: "Period input" })),
            ]} empty="No earnings or allowances are available." />
            <EmployeePeriodInputs employeeId={employeeId} currency={currency} onChanged={refresh} />
          </ProfileInfoCard>

          <ProfileInfoCard title="Deductions & Contributions">
            <SalaryLines currency={currency} rows={[
              ...(fromPreview("DEDUCTION") ?? fromStructure(breakdown?.deductions ?? [])),
              ...(fromPreview("EMPLOYER_CONTRIBUTION") ?? fromStructure(breakdown?.employer_contributions ?? []))
                .map((line) => ({ ...line, source: "Employer contribution" })),
            ]} empty="No deductions or contributions are available." />
          </ProfileInfoCard>
        </>
      ) : null}

      {readEnrollment ? (
        <ProfileInfoCard title="Payroll Enrollment" actions={
          <div className="flex flex-wrap gap-2">
            {bankAccounts ? <Button appearance="secondary" aria-expanded={showBankAccounts} onClick={() => setShowBankAccounts((open) => !open)}>
              {showBankAccounts ? "Hide bank accounts" : "Manage bank accounts"}
            </Button> : null}
            {canStart ? <Button appearance="primary" onClick={() => setCreating(true)}>{active ? "Prepare replacement" : "Enroll employee"}</Button> : null}
          </div>
        }>
          {workspace.error ? <ProfileErrorState message={workspace.error} onRetry={() => void workspace.reload()} />
            : workspace.loading && !workspace.data ? <ProfileLoadingState label="Loading payroll enrollment…" />
            : current || ended ? (
              <div className="space-y-4">
                {[active, pending, !current ? ended : null].map((entry) => entry ? (
                  <EnrollmentRow key={entry.id} entry={entry}
                    canEdit={enrollmentPermissions.canRead}
                    canActivate={activationPermissions.canActivate}
                    onOpen={() => setDetailId(entry.id)}
                    onManage={() => setActivationRow(entry)}
                  />
                ) : null)}
                {current ? (
                  <EnrollmentProgress
                    record={current}
                    result={pending ? pendingCheck : result}
                    loading={pending ? pendingPreview.loading : preview.loading}
                  />
                ) : null}
              </div>
            ) : <p className="text-sm text-muted-foreground">Not enrolled in payroll.</p>}
          {showBankAccounts && bankAccounts ? <div className="mt-3 border-t border-border pt-3">{bankAccounts}</div> : null}
        </ProfileInfoCard>
      ) : null}

      {readSalary ? (
        <>
          <SalaryAdjustments employeeId={employeeId} current={compensation ?? null} onChanged={refresh} />
          <ProfileInfoCard title="Salary History">
            <SalaryHistory entries={record?.history ?? []} />
            {record && record.history_total > record.history_page_size ? (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button appearance="secondary" disabled={salary.loading || historyPage <= 1} onClick={() => setHistoryPage((page) => page - 1)}>Previous</Button>
                <span className="text-sm text-muted-foreground">Page {historyPage} of {Math.ceil(record.history_total / record.history_page_size)}</span>
                <Button appearance="secondary" disabled={salary.loading || historyPage * record.history_page_size >= record.history_total} onClick={() => setHistoryPage((page) => page + 1)}>Next</Button>
              </div>
            ) : null}
          </ProfileInfoCard>
        </>
      ) : null}

      {creating ? <EnrollEmployeesDrawer employee={{ id: employeeId, name: employeeName }}
        onClose={() => setCreating(false)}
        onCreated={(id) => { setCreating(false); setDetailId(id); void workspace.reload() }}
        onBulkDone={() => void workspace.reload()} /> : null}
      {detailId ? <EnrollmentDetailView key={detailId} enrollmentId={String(detailId)} onClose={() => setDetailId(null)} onChanged={refresh} /> : null}
      {activationRow ? <EnrollmentValidationDrawer key={activationRow.id} row={activationRow}
        permissions={activationPermissions} onClose={() => setActivationRow(null)} onChanged={refresh} /> : null}
      {salaryOpen ? <PayrollEmployeeSalaryDialog open drawer employeeId={String(employeeId)} employeeLabel={employeeName}
        onOpenChange={setSalaryOpen} structures={structures.data ?? []}
        canEdit={has("employee_salary:assign")} canStartRevision={false}
        canApprove={has("payroll:salary-approve")} onChanged={refresh} /> : null}
    </div>
  )
}

function EnrollmentRow({ entry, canEdit, canActivate, onOpen, onManage }: {
  entry: EnrollmentSummary; canEdit: boolean; canActivate: boolean; onOpen: () => void; onManage: () => void
}) {
  const lifecycleAvailable = ["ACTIVE", "APPROVED", "SCHEDULED"].includes(entry.status)
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
      <div className="space-y-1 text-sm">
        <div className="flex flex-wrap items-center gap-2"><EnrollmentStatusTag status={entry.status} /><OnHoldTag record={entry} /></div>
        <p className="text-muted-foreground">
          {[entry.calendarName, entry.calendarFrequency ? humanize(entry.calendarFrequency) : null,
            formatDate(entry.effectiveFrom), entry.effectiveTo ? `Ends ${formatDate(entry.effectiveTo)}` : null].filter(Boolean).join(" · ")}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {canEdit ? <Button appearance="secondary" onClick={onOpen}>
          {["DRAFT", "RETURNED", "REJECTED"].includes(entry.status) ? "Open enrollment draft" : "View enrollment"}
        </Button> : null}
        {canActivate && lifecycleAvailable ? <Button appearance="secondary" onClick={onManage}>Manage activation</Button> : null}
      </div>
    </div>
  )
}

function EnrollmentProgress({ record, result, loading }: {
  record: EnrollmentSummary; result: EnrollmentPreviewResult | null; loading: boolean
}) {
  if (!result) return <p className="text-sm text-muted-foreground">
    {loading ? "Checking enrollment requirements…" : record.activationBlockedReason ?? "Open enrollment to review readiness."}
  </p>
  const completed = result.checks.filter((check) => check.passed).length
  const missing = result.checks.filter((check) => !check.passed && check.severity === "ERROR")
  const warnings = result.checks.filter((check) => !check.passed && check.severity === "WARNING")
  const awaitingApproval = ["DRAFT", "PENDING_APPROVAL", "RETURNED", "REJECTED"].includes(record.status)
  const awaitingActivation = record.status !== "ACTIVE"
  const total = result.checks.length + 2
  const done = completed + Number(!awaitingApproval) + Number(!awaitingActivation)
  const pending = warnings.length + Number(awaitingApproval) + Number(awaitingActivation)
  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium" htmlFor={`enrollment-progress-${record.id}`}>Enrollment completeness</label>
      <progress className="h-2 w-full accent-primary" id={`enrollment-progress-${record.id}`} value={done} max={total} />
      <p className="text-sm text-muted-foreground">{done} complete · {missing.length} missing · {pending} pending</p>
      {record.currentLevelName ? <p className="text-sm">Waiting for {record.currentLevelName}</p> : null}
      {missing.length || warnings.length ? <ul className="list-disc space-y-1 pl-5 text-sm">
        {[...missing, ...warnings].map((check) => <li key={check.code}>{check.message}</li>)}
      </ul> : null}
    </div>
  )
}

function SalaryLines({ rows, currency, empty }: { rows: SalaryLine[]; currency: string; empty: string }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">{empty}</p>
  return <dl className="divide-y divide-border">{rows.map((row, index) => (
    <div key={`${row.code}:${index}`} className="flex items-baseline justify-between gap-4 py-2 text-sm">
      <dt>{row.name}{row.source ? <span className="ml-2 text-xs text-muted-foreground">{humanize(row.source)}</span> : null}</dt>
      <dd className="shrink-0 tabular-nums">{row.amount == null ? "Calculated per period" : formatMoney(row.amount, currency)}</dd>
    </div>
  ))}</dl>
}

function SalaryHistory({ entries }: { entries: SalaryVersion[] }) {
  if (!entries.length) return <p className="text-sm text-muted-foreground">No salary versions recorded.</p>
  return (
    <ol className="divide-y divide-border">
      {entries.map((entry) => (
        <li key={entry.id} className="py-3 text-sm">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium tabular-nums">{formatMoney(entry.baseSalary, entry.currency)}</span>
            <RecordStatusTag status={entry.status} />
            <span className="text-muted-foreground">{formatDate(entry.effectiveFrom)}{entry.effectiveTo ? ` – ${formatDate(entry.effectiveTo)}` : ""}</span>
            {entry.salarySnapshot ? <span>{entry.salarySnapshot.structure.code} · v{entry.salarySnapshot.structure.version}</span>
              : entry.salaryStructureCode ? <span>{entry.salaryStructureCode}</span> : null}
          </div>
          {entry.justification ? <p className="mt-1">{entry.justification}</p> : null}
          <p className="mt-1 text-xs text-muted-foreground">
            {[entry.approval.submitted_by?.name ? `Requested by ${entry.approval.submitted_by.name}` : null,
              entry.approval.approved_by?.name ? `Approved by ${entry.approval.approved_by.name}` : null].filter(Boolean).join(" · ")}
          </p>
          {entry.events?.length ? <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
            {entry.events.map((event, index) => <li key={`${event.at}:${index}`}>
              {humanize(event.action)} · {formatDate(event.at)}{event.reason ? ` · ${event.reason}` : ""}
            </li>)}
          </ul> : null}
          {entry.salarySnapshot ? <details className="mt-2">
            <summary className="cursor-pointer">Approved breakdown</summary>
            <SalaryLines currency={entry.currency} rows={[
              ...entry.salarySnapshot.breakdown.earnings,
              ...entry.salarySnapshot.breakdown.deductions,
              ...entry.salarySnapshot.breakdown.employer_contributions,
            ].map((line) => ({ code: line.component_code, name: line.component_name, amount: line.amount }))} empty="No component amounts recorded." />
          </details> : null}
        </li>
      ))}
    </ol>
  )
}
