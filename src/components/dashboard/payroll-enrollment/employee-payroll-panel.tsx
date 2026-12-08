"use client"

import * as React from "react"
import {
  ProfileErrorState, ProfileInfoCard, ProfileLoadingState, ProfileNotice, ProfileStatGrid, RecordStatusTag,
} from "@/components/dashboard/employee-profile/profile-kit"
import { EnrollmentValidationDrawer } from "@/components/dashboard/payroll-activation/enrollment-validation-drawer"
import { usePayrollActivationPermissions } from "@/components/dashboard/payroll-activation/activation-kit"
import { PayrollEmployeeSalaryDialog } from "@/components/dashboard/payroll-employee-salary-dialog"
import { formatDate, formatMoney, humanize, useSetupData } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { Button } from "@/components/ui/button"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { employeeSalaryApi, type SalaryVersion } from "@/lib/employee-salary-api"
import { employeePayrollComponentsApi } from "@/lib/employee-payroll-components-api"
import { payrollEnrollmentApi, type EnrollmentPreviewResult, type EnrollmentSummary } from "@/lib/payroll-enrollment-api"
import { payrollSetupApi } from "@/lib/payroll-setup-api"
import { EnrollEmployeesDrawer } from "./enroll-employees-drawer"
import { EnrollmentDetailView } from "./enrollment-detail-view"
import { ContractWarningNotice } from "./contract-warning"
import { EnrollmentStatusTag, OnHoldTag, useEnrollmentPermissions } from "./payroll-enrollment-kit"
import { SalaryAdjustments } from "./salary-adjustments"
import { EmployeePeriodInputHistory, EmployeePeriodInputs } from "./employee-period-inputs"
import { EmployeeComponentAssignments, EmployeeComponentHistory } from "./employee-component-assignments"
import { EmployeeFinanceAccounts } from "./employee-finance-accounts"
import { EmployeeOvertimeRequests } from "./employee-overtime-requests"
import { EmployeePayrollSourcePanel } from "./employee-payroll-source-panel"

type SalaryLine = { code: string; name: string; amount?: string; source?: string }

const todayInPayroll = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Dar_es_Salaam" }).format(new Date())

export function EmployeePayrollPanel({ employeeId, employeeName, employeeNumber, sourceSection, bankAccounts, documents }: {
  employeeId: number; employeeName: string; employeeNumber?: string; sourceSection?: string | null; bankAccounts?: React.ReactNode; documents?: { id: number; name: string }[]
}) {
  const enrollmentPermissions = useEnrollmentPermissions()
  const activationPermissions = usePayrollActivationPermissions()
  const actor = useDashboardActor()
  const has = (permission: string) => canPerformPermission(actor.permissionLabels, permission)
  const readSalary = actor.ready && (has("employee_salary:read") || has("payroll:profiles-read"))
  const readEnrollment = enrollmentPermissions.ready && (enrollmentPermissions.canRead || activationPermissions.canActivate)
  const canEditInputs = has("payroll:inputs")
  const managesPayroll = has("payroll:workflow-manage")
  const canApproveInputs = has("payroll:inputs-approve") || managesPayroll
  const readInputs = actor.ready && (canEditInputs || canApproveInputs || has("payroll:inputs-read"))
  const readFinance = actor.ready && has("employee_finance:accounts-read")
  const reviewOvertime = actor.ready && has("overtime_requests:hr-review")
  const [historyPage, setHistoryPage] = React.useState(1)
  const [componentPage, setComponentPage] = React.useState(1)
  const [openAdjustment, setOpenAdjustment] = React.useState(0)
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
  const components = useSetupData(
    (token) => employeePayrollComponentsApi.workspace(token, employeeId, componentPage),
    readInputs, String(componentPage),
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
    void components.reload()
  }
  if (!readSalary && !readEnrollment && !readInputs && !readFinance && !reviewOvertime) return null

  const record = readSalary ? salary.data : null
  const compensation = record?.compensation
  const grade = record?.salary_structure?.grade
  const currency = compensation?.currency ?? active?.currency ?? components.data?.currency ?? "TZS"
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
  const contractWarnings = [active?.contractWarning, pending?.contractWarning,
    result?.checks.find((check) => check.contractWarning)?.contractWarning,
  ].flatMap((warning) => warning ? [warning] : [])
  const distinctContractWarnings = [...new Map(contractWarnings.map((warning) => [
    `${warning.periodStart}:${warning.periodEnd}`, warning,
  ])).values()]
  const canAdjust = Boolean(compensation) && has("employee_movements:read") && has("employee_movements:create")
  const assignmentProps = {
    employeeId, currency, canCreate: canEditInputs, canApprove: canApproveInputs, managesPayroll,
    data: components.data, error: components.error, loading: components.loading, onChanged: refresh, documents,
  }
  const activeAssignments = readInputs ? components.data?.current ?? [] : []
  const managedCodes = new Set(activeAssignments.map((row) => row.componentCode))
  const benefitCodes = new Set([
    "MEDICAL", "GROUP_LIFE",
    ...activeAssignments.filter((row) => row.section === "BENEFIT").map((row) => row.componentCode),
    ...(components.data?.components ?? []).filter((item) => item.category === "EARNING" && !item.cash).map((item) => item.code),
  ])
  const deductions = fromPreview("DEDUCTION") ?? fromStructure(breakdown?.deductions ?? [])
  const contributions = fromPreview("EMPLOYER_CONTRIBUTION") ?? fromStructure(breakdown?.employer_contributions ?? [])

  return (
    <div id="payroll-compensation" className="space-y-4" role="tabpanel" aria-label="Salary & Payroll">
      {enrollmentPermissions.canRead ? <EmployeePayrollSourcePanel employeeId={employeeId} employeeNumber={employeeNumber} sourceSection={sourceSection} canEdit={enrollmentPermissions.canWrite} onChanged={refresh} /> : null}
      {distinctContractWarnings.length ? <ProfileNotice tone="warning">
        <div className="space-y-3">
          {distinctContractWarnings.map((warning) => <ContractWarningNotice key={`${warning.periodStart}:${warning.periodEnd}`} warning={warning} />)}
        </div>
      </ProfileNotice> : null}
      {readSalary || readEnrollment ? <ProfileInfoCard title="Salary Overview" actions={readSalary ? (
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
                { label: "Estimated deductions", value: formatMoney(calculation?.totalDeductions ?? breakdown?.total_deductions, currency) },
                { label: "Estimated net", value: formatMoney(calculation?.netPay ?? breakdown?.net_pay, currency) },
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
      </ProfileInfoCard> : null}

      {readSalary ? (
          <ProfileInfoCard title="Salary Structure" actions={canAdjust || canAssign ? (
            <Button appearance="secondary" onClick={() => canAssign ? setSalaryOpen(true) : setOpenAdjustment((value) => value + 1)}>
              {canAssign ? "Assign structure" : "Change salary or structure"}
            </Button>
          ) : null}>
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
      ) : null}

      {readSalary || readInputs || reviewOvertime ? (
        <>
          <ProfileInfoCard title="Earnings & Allowances">
            {readSalary ? <SalaryLines currency={currency} rows={[
              ...earnings.filter((line) => !managedCodes.has(line.code) && !benefitCodes.has(line.code)),
              ...periodItems.map((line) => ({ code: line.component_code, name: line.component_name, source: "Period input" })),
            ]} empty="No structure earnings or allowances are available." /> : null}
            {readInputs ? <EmployeeComponentAssignments section="EARNING" {...assignmentProps} /> : null}
            <EmployeePeriodInputs employeeId={employeeId} currency={currency} onChanged={refresh} />
            {readInputs || reviewOvertime ? <EmployeeOvertimeRequests employeeId={employeeId} canReview={reviewOvertime} onChanged={refresh} /> : null}
          </ProfileInfoCard>

          <ProfileInfoCard title="Deductions & Contributions" actions={readEnrollment && current && enrollmentPermissions.canRead
            ? <Button appearance="secondary" onClick={() => setDetailId(current.id)}>Open statutory enrollment</Button> : null}>
            {readSalary ? <SalaryLines currency={currency} rows={[
              ...deductions.filter((line) => !managedCodes.has(line.code) && !benefitCodes.has(line.code)),
              ...contributions.filter((line) => !managedCodes.has(line.code) && !benefitCodes.has(line.code))
                .map((line) => ({ ...line, source: "Employer contribution" })),
            ]} empty="No structure deductions or contributions are available." /> : null}
            {readInputs ? <EmployeeComponentAssignments section="DEDUCTION" {...assignmentProps} /> : null}
            <EmployeePeriodInputs employeeId={employeeId} currency={currency} category="DEDUCTION" onChanged={refresh} />
          </ProfileInfoCard>

          <ProfileInfoCard title="Employee Benefits">
            {readSalary ? <SalaryLines currency={currency} rows={[...earnings, ...deductions, ...contributions]
              .filter((line) => benefitCodes.has(line.code) && !managedCodes.has(line.code))}
              empty="No structure benefits are available." /> : null}
            {readInputs ? <EmployeeComponentAssignments section="BENEFIT" {...assignmentProps} /> : null}
            <EmployeePeriodInputs employeeId={employeeId} currency={currency} category="EMPLOYER_CONTRIBUTION" onChanged={refresh} />
          </ProfileInfoCard>
        </>
      ) : null}

      {readInputs || readFinance ? <ProfileInfoCard title="Loans & Salary Advances">
        <div className="space-y-4" id="employee-payroll-loans">
          {readFinance ? <EmployeeFinanceAccounts employeeId={employeeId} currency={currency} onChanged={refresh} /> : null}
          {readInputs ? <div className="space-y-2">
            <h3 className="text-sm font-semibold">External loan deductions</h3>
            <EmployeeComponentAssignments section="EXTERNAL_LOAN" {...assignmentProps} />
          </div> : null}
        </div>
      </ProfileInfoCard> : null}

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

      {readSalary ? <SalaryAdjustments employeeId={employeeId} current={compensation ?? null} openRequest={openAdjustment} onChanged={refresh} /> : null}
      {readSalary || readInputs || readEnrollment || readFinance ? (
          <ProfileInfoCard title="Salary & Payroll History">
            {readSalary ? <SalaryHistory entries={record?.history ?? []} /> : null}
            {record && record.history_total > record.history_page_size ? (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button appearance="secondary" disabled={salary.loading || historyPage <= 1} onClick={() => setHistoryPage((page) => page - 1)}>Previous</Button>
                <span className="text-sm text-muted-foreground">Page {historyPage} of {Math.ceil(record.history_total / record.history_page_size)}</span>
                <Button appearance="secondary" disabled={salary.loading || historyPage * record.history_page_size >= record.history_total} onClick={() => setHistoryPage((page) => page + 1)}>Next</Button>
              </div>
            ) : null}
            {readInputs ? <div className="mt-3 space-y-3">
              {components.data ? <EmployeeComponentHistory data={components.data}
                currency={currency} page={componentPage} setPage={setComponentPage} loading={components.loading} /> : null}
              <EmployeePeriodInputHistory employeeId={employeeId} currency={currency} />
            </div> : null}
            {readFinance ? <Button appearance="secondary" href="#employee-payroll-loans">View loan repayment history</Button> : null}
            {readEnrollment ? <EmployeeEnrollmentHistory employeeId={employeeId}
              canOpen={enrollmentPermissions.canRead} onOpen={setDetailId} /> : null}
          </ProfileInfoCard>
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

function EmployeeEnrollmentHistory({ employeeId, canOpen, onOpen }: {
  employeeId: number; canOpen: boolean; onOpen: (id: number) => void
}) {
  const [open, setOpen] = React.useState(false)
  const [page, setPage] = React.useState(1)
  const query = useSetupData((token) => payrollEnrollmentApi.employeeHistory(token, employeeId, page), open, String(page))
  const data = query.data
  return <details className="mt-3 text-sm" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold">Enrollment records</summary>
    {query.error ? <ProfileErrorState message={query.error} onRetry={() => void query.reload()} />
      : query.loading && open && !data ? <ProfileLoadingState label="Loading enrollment history…" />
      : data?.entries.length ? <ul className="mt-2 space-y-2">{data.entries.map((entry) => <li key={entry.id}>
        <EnrollmentRow entry={entry} canEdit={canOpen} canActivate={false} onOpen={() => onOpen(entry.id)} onManage={() => {}} />
      </li>)}</ul>
      : data ? <p className="pt-2 text-muted-foreground">No enrollment records.</p> : null}
    {data && data.total > data.pageSize ? <div className="mt-2 flex gap-2">
      <Button appearance="secondary" disabled={query.loading || page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
      <Button appearance="secondary" disabled={query.loading || page * data.pageSize >= data.total} onClick={() => setPage(page + 1)}>Next</Button>
    </div> : null}
  </details>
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
  const visibleChecks = [...missing, ...warnings].filter((check) => !check.contractWarning)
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
      {visibleChecks.length ? <ul className="list-disc space-y-1 pl-5 text-sm">
        {visibleChecks.map((check) => <li key={check.code}>{check.message}</li>)}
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
