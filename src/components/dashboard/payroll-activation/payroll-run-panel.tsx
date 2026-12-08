"use client"

import * as React from "react"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { FluentSelect } from "@/components/ui/fluent-select"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ProfileErrorState, ProfileInfoCard, RecordStatusTag } from "@/components/dashboard/employee-profile/profile-kit"
import { payrollProrationFields } from "@/components/dashboard/payroll-proration-fields"
import { formatDateTime, formatMoney, useSetupAction, useSetupData } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { saveBlob } from "@/lib/contracts-api"
import { type PayrollPeriodStatus, type PeriodReadinessEmployee } from "@/lib/payroll-activation-api"
import { payrollRunApi, type PayrollRun } from "@/lib/payroll-run-api"
import { FINANCE_EARNING_CATEGORIES } from "@/lib/my-finance-api"

type RunAction = "calculate" | "review" | "approve" | "override" | "lock" | "close"
type RunResult = PayrollRun["results"][number]

export function PayrollRunPanel({ periodId, status, employees, onChanged }: {
  periodId: number
  status: PayrollPeriodStatus
  employees: readonly PeriodReadinessEmployee[]
  onChanged: () => void
}) {
  const actor = useDashboardActor()
  const has = (permission: string) => canPerformPermission(actor.permissionLabels, permission)
  const visible = actor.ready && has("payroll:runs-read") && status !== "SCHEDULED"
  const query = useSetupData((token) => payrollRunApi.get(token, periodId), visible, String(periodId))
  const { busy, run } = useSetupAction()
  const [payment, setPayment] = React.useState<RunResult | null>(null)
  const [overrideReason, setOverrideReason] = React.useState<string | null>(null)
  if (!visible) return null
  const batch = query.data
  const employeeNames = new Map(employees.map(({ employee }) => [employee.id, employee.fullName]))
  const workflow = batch?.workflow
  const pending = workflow?.levels.find((level) => !level.decision)
  const managesWorkflow = has("payroll:workflow-manage")
  const actions: { id: RunAction; label: string }[] = []
  if (has("payroll:runs-process") && ["OPEN", "PROCESSING"].includes(status))
    actions.push({ id: "calculate", label: batch ? "Recalculate payroll" : "Calculate payroll" })
  if (workflow?.canReview)
    actions.push({ id: "review", label: "Complete review" })
  if (workflow?.canApprove)
    actions.push({ id: "approve", label: "Approve calculation" })
  if (workflow?.canOverride && pending)
    actions.push({ id: "override", label: `Override ${pending.name.toLowerCase()}` })
  if (workflow?.canLock)
    actions.push({ id: "lock", label: "Lock and publish payslips" })
  if ((has("payroll:runs-close") || managesWorkflow) && status === "LOCKED" && batch?.status === "LOCKED")
    actions.push({ id: "close", label: "Close period" })

  const transition = async ({ id, label }: { id: RunAction; label: string }) => {
    let override: { stage: "Review" | "Approval"; reason: string } | undefined
    if (id === "override") {
      const reason = overrideReason?.trim()
      if (!pending || !reason) return
      override = { stage: pending.name, reason }
    }
    if ((id === "lock" || id === "close" || (id === "calculate" && !!batch)) &&
      !(await fluentConfirm(id === "lock"
        ? "Lock these payroll amounts and publish payslips as pending payment?"
        : id === "close" ? "Close this payroll period after reconciling payments and Staff Finance recoveries?"
          : "Calculate again and reset decisions for the current payroll stages?", { title: label, confirmLabel: label }))) return
    const result = await run(id, (token) => payrollRunApi.transition(token, periodId, id, batch?.version ?? 0, override))
    if (result) {
      setOverrideReason(null)
      query.setData(result)
      void query.reload()
      onChanged()
    }
  }

  const downloadReport = () => run("report", async (token) => {
    const { blob, filename } = await payrollRunApi.downloadReport(token, periodId)
    saveBlob(blob, filename)
  }, { failure: "Could not download the payroll report." })

  return (
    <ProfileInfoCard title="Internal Payroll Run" actions={batch ? <RecordStatusTag status={batch.status} /> : null}>
      {query.error ? <ProfileErrorState message={query.error} onRetry={() => void query.reload()} /> : null}
      {batch ? (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{batch.results.length} employee{batch.results.length === 1 ? "" : "s"}</p>
          {workflow?.levels.length ? (
            <ul className="space-y-1 text-sm" aria-label="Payroll workflow stages">
              {workflow.levels.map(({ name, decision }) => (
                <li key={name}>{name} · {decision?.overrideReason ? "Overridden" : decision ? "Complete" : "Pending"}</li>
              ))}
            </ul>
          ) : null}
          {workflow?.overrides.length ? (
            <details className="text-sm">
              <summary className="cursor-pointer font-medium">Override history</summary>
              <ul className="mt-2 space-y-2">
                {workflow.overrides.map((entry) => (
                  <li key={entry.id}>
                    <span>{entry.stage} · {formatDateTime(entry.at)}{entry.actorCompanyUserId && ` · Member #${entry.actorCompanyUserId}`}</span>
                    <p className="text-muted-foreground">{entry.reason}</p>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          <ul className="divide-y divide-border">
            {batch.results.map((row) => (
              <li key={row.employeeId} className="py-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>{employeeNames.get(row.employeeId) || `Employee #${row.employeeId}`} · {formatMoney(row.netSalary, row.currency)} net</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {row.paymentStatus ? <RecordStatusTag status={row.paymentStatus} /> : null}
                    {row.publishedPayslipId && row.paymentStatus !== "PAID" && (has("payroll:payments-confirm") || managesWorkflow) ? (
                      <Button appearance="secondary" onClick={() => setPayment(row)}>Record payment outcome</Button>
                    ) : null}
                  </div>
                </div>
                <RunSalaryDetails row={row} />
                {batch.status === "LOCKED" && row.recoveries.length ? <ul className="mt-1 text-xs text-muted-foreground">
                  {row.recoveries.map((item) => <li key={item.accountId}>
                    Staff Finance recovery #{item.accountId} · {formatMoney(item.amount, row.currency)} · PAYROLL-{batch.id}-{item.accountId}
                  </li>)}
                </ul> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : <p className="text-sm text-muted-foreground">{query.loading ? "Loading payroll run…" : "Payroll has yet to be calculated."}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {actions.map((action) => <Button key={action.id} appearance={action.id === "lock" ? "primary" : "secondary"}
          disabled={busy !== null || query.loading || Boolean(query.error) || overrideReason !== null}
          onClick={() => action.id === "override" ? setOverrideReason("") : void transition(action)}>{action.label}</Button>)}
        {batch ? <Button appearance="secondary" disabled={busy !== null || query.loading || Boolean(query.error)}
          onClick={() => void downloadReport()}>{busy === "report" ? "Downloading report…" : "Download Excel report"}</Button> : null}
        {batch?.status === "LOCKED" ? <Button appearance="secondary" onClick={() => downloadJournal(batch)}>Download journal</Button> : null}
      </div>
      {overrideReason !== null && pending && workflow?.canOverride ? (
        <div className="mt-4 space-y-3 rounded-lg border border-border p-3">
          <FormField label="Reason" htmlFor="payroll-run-override-reason" required hint="The reason will be recorded in the payroll audit trail.">
            <Textarea id="payroll-run-override-reason" formatting={false} autoFocus rows={3} maxLength={2000}
              value={overrideReason} disabled={busy !== null} onChange={(event) => setOverrideReason(event.target.value)} />
          </FormField>
          <div className="flex flex-wrap gap-2">
            <Button appearance="secondary" disabled={busy !== null} onClick={() => setOverrideReason(null)}>Cancel</Button>
            <Button appearance="primary" disabled={busy !== null || query.loading || Boolean(query.error) || !overrideReason.trim()}
              onClick={() => void transition({ id: "override", label: "Confirm override" })}>Confirm override</Button>
          </div>
        </div>
      ) : null}
      {payment?.publishedPayslipId ? (
        <PaymentForm id={payment.publishedPayslipId} onClose={() => setPayment(null)}
          onSaved={() => { setPayment(null); void query.reload(); onChanged() }} />
      ) : null}
    </ProfileInfoCard>
  )
}

function RunSalaryDetails({ row }: { row: RunResult }) {
  const fields = [
    ...(row.proration ? payrollProrationFields(row.proration, row.currency) : []),
    { label: row.proration ? "Prorated basic salary" : "Basic salary", value: formatMoney(row.basicSalary, row.currency) },
    { label: "Gross salary", value: formatMoney(row.grossSalary, row.currency) },
    { label: "Total deductions", value: formatMoney(row.totalDeductions, row.currency) },
    { label: "Net salary", value: formatMoney(row.netSalary, row.currency) },
  ]
  const groups = [
    { label: "Earnings", lines: row.lines.filter((line) => FINANCE_EARNING_CATEGORIES.has(line.category)) },
    { label: "Benefits in kind", lines: row.lines.filter((line) => line.category === "NON_CASH_BENEFIT") },
    { label: "Deductions", lines: row.lines.filter((line) => !FINANCE_EARNING_CATEGORIES.has(line.category) &&
      line.category !== "NON_CASH_BENEFIT" && line.category !== "EMPLOYER_CONTRIBUTION") },
    { label: "Employer contributions", lines: row.lines.filter((line) => line.category === "EMPLOYER_CONTRIBUTION") },
  ]
  return <details className="mt-2 rounded-md border border-border p-3">
    <summary className="cursor-pointer font-medium">Calculation details</summary>
    <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {fields.map(({ label, value }) => <div key={label}>
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="tabular-nums">{value}</dd>
      </div>)}
    </dl>
    {groups.filter(({ lines }) => lines.length > 0).map(({ label, lines }) => <div key={label} className="mt-3">
      <h4 className="font-medium">{label}</h4>
      <dl className="divide-y divide-border">
        {lines.map((line) => <div key={line.code} className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-1">
          <dt>{line.label}</dt>
          <dd className="tabular-nums">{formatMoney(line.amount, row.currency)}</dd>
        </div>)}
      </dl>
    </div>)}
  </details>
}

function PaymentForm({ id, onClose, onSaved }: { id: number; onClose: () => void; onSaved: () => void }) {
  const [status, setStatus] = React.useState<"PAID" | "FAILED">("PAID")
  const [date, setDate] = React.useState("")
  const [reference, setReference] = React.useState("")
  const { busy, run } = useSetupAction()
  const save = async () => {
    if (await run("payment", (token) => payrollRunApi.recordPayment(token, id, status, reference.trim(), date),
      { success: "Payment outcome recorded" })) onSaved()
  }
  return (
    <AppDrawer open title="Record payment outcome" onOpenChange={(open) => { if (!open) onClose() }}
      dirty={Boolean(reference || date)} busy={busy !== null}
      footer={<Button appearance="primary" disabled={!reference.trim() || (status === "PAID" && !date) || busy !== null}
        onClick={() => void save()}>Record payment</Button>}>
      <div className="grid gap-3">
        <FormField label="Outcome"><FluentSelect value={status} options={[{ value: "PAID", label: "Paid" }, { value: "FAILED", label: "Failed" }]}
          onChange={(value) => setStatus(value === "FAILED" ? "FAILED" : "PAID")} /></FormField>
        {status === "PAID" ? <FormField label="Payment date" required><Input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></FormField> : null}
        <FormField label="Payment reference" required><Input value={reference} maxLength={200} onChange={(event) => setReference(event.target.value)} /></FormField>
      </div>
    </AppDrawer>
  )
}

function downloadJournal(batch: PayrollRun) {
  const rows = batch.results.flatMap((result) => result.journal.map((item) => [
    result.employeeId, result.currency, item.componentCode, item.debitAccountId, item.creditAccountId, item.amount,
  ].join(",")))
  const file = new Blob([["Employee ID,Currency,Component,Debit account ID,Credit account ID,Amount", ...rows].join("\r\n")], { type: "text/csv;charset=utf-8" })
  const url = URL.createObjectURL(file)
  const link = document.createElement("a")
  link.href = url
  link.download = `payroll-run-${batch.id}-journal.csv`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
