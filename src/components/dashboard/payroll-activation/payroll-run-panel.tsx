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
import { formatDate, formatDateTime, formatMoney, useSetupAction, useSetupData } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { saveBlob } from "@/lib/contracts-api"
import { type PayrollPeriodStatus, type PeriodReadinessEmployee } from "@/lib/payroll-activation-api"
import { payrollRunApi, type PayrollRun } from "@/lib/payroll-run-api"
import { MetricTile } from "./activation-kit"
import { summarizePaymentResults, summarizePeriodResults } from "./period-summary"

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
  const [reconciliationOpen, setReconciliationOpen] = React.useState(false)
  const [overrideReason, setOverrideReason] = React.useState<string | null>(null)
  if (!visible) return null
  const batch = query.data
  const employeeNames = new Map(employees.map(({ employee }) => [employee.id, employee.fullName]))
  const totals = batch ? summarizePeriodResults(batch.results) : []
  const paymentTotals = batch ? summarizePaymentResults(batch.results) : []
  const paidCount = paymentTotals.reduce((total, currency) => total + currency.paid, 0)
  const unpaidCount = batch ? batch.results.length - paidCount : 0
  const canRecordPayment = has("payroll:payments-confirm") || has("payroll:workflow-manage")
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
    <ProfileInfoCard title="Payroll summary" actions={batch && batch.status !== "LOCKED" ? <RecordStatusTag status={batch.status} /> : null}>
      {query.error ? <ProfileErrorState message={query.error} onRetry={() => void query.reload()} /> : null}
      {batch ? (
        <div className="space-y-3">
          {totals.length ? totals.map((total) => (
            <div key={total.currency} className="space-y-2">
              {totals.length > 1 ? <p className="text-xs font-medium text-muted-foreground">{total.currency}</p> : null}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <MetricTile label="Total employees" value={total.employees} />
                <MetricTile label="Total earnings" value={formatMoney(total.earnings, total.currency)} />
                <MetricTile label="Total deductions" value={formatMoney(total.deductions, total.currency)} />
                <MetricTile label="Net pay" value={formatMoney(total.netPay, total.currency)} />
                <MetricTile label="Employer contributions" value={formatMoney(total.employerContributions, total.currency)} />
              </div>
            </div>
          )) : <p className="text-sm text-muted-foreground">No employees have been calculated for this period.</p>}
          {batch.status !== "LOCKED" && workflow?.levels.length ? (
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
        </div>
      ) : <p className="text-sm text-muted-foreground">{query.loading ? "Loading payroll run…" : "Payroll has yet to be calculated."}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {actions.map((action) => <Button key={action.id} appearance={action.id === "lock" ? "primary" : "secondary"}
          disabled={busy !== null || query.loading || Boolean(query.error) || overrideReason !== null || (action.id === "close" && unpaidCount > 0)}
          onClick={() => action.id === "override" ? setOverrideReason("") : void transition(action)}>{action.label}</Button>)}
        {batch?.status === "LOCKED" && batch.results.some((row) => row.publishedPayslipId) ? (
          <Button appearance="secondary" onClick={() => setReconciliationOpen(true)}>
            Reconcile payments ({paidCount}/{batch.results.length} paid)
          </Button>
        ) : null}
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
      <AppDrawer
        open={reconciliationOpen}
        onOpenChange={setReconciliationOpen}
        size="lg"
        title="Payment reconciliation"
        description="Compare net pay and recorded references with the bank statement, then record each payment outcome."
        footer={
          <div className="flex gap-2">
            <Button appearance="secondary" onClick={() => void query.reload()}>Refresh payments</Button>
            <Button appearance="secondary" onClick={() => setReconciliationOpen(false)}>Close</Button>
          </div>
        }
      >
        {batch ? (
          <div className="space-y-4">
            {paymentTotals.map((total) => (
              <div key={total.currency} className="space-y-2">
                {paymentTotals.length > 1 ? <p className="text-sm font-semibold">{total.currency}</p> : null}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <MetricTile label="Paid" value={total.paid} tone="success" />
                  <MetricTile label="Pending" value={total.pending} tone={total.pending ? "warning" : "default"} />
                  <MetricTile label="Failed" value={total.failed} tone={total.failed ? "danger" : "default"} />
                  <MetricTile label="Paid amount" value={formatMoney(total.paidAmount, total.currency)} />
                  <MetricTile label="Outstanding amount" value={formatMoney(total.outstandingAmount, total.currency)} />
                </div>
              </div>
            ))}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border text-xs text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Employee</th>
                    <th className="py-2 pr-3 font-medium">Net pay</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Payment date</th>
                    <th className="py-2 pr-3 font-medium">Bank reference</th>
                    <th className="py-2 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {batch.results.map((row) => (
                    <tr key={row.employeeId}>
                      <td className="py-2 pr-3 font-medium">{employeeNames.get(row.employeeId) || `Employee #${row.employeeId}`}</td>
                      <td className="py-2 pr-3 whitespace-nowrap tabular-nums">{formatMoney(row.netSalary, row.currency)}</td>
                      <td className="py-2 pr-3"><RecordStatusTag status={row.paymentStatus ?? "PENDING"} /></td>
                      <td className="py-2 pr-3 whitespace-nowrap">{row.paymentDate ? formatDate(row.paymentDate) : "—"}</td>
                      <td className="max-w-48 break-all py-2 pr-3">{row.paymentReference || "—"}</td>
                      <td className="py-2">
                        {row.publishedPayslipId && row.paymentStatus !== "PAID" && canRecordPayment ? (
                          <Button appearance="secondary" size="small" onClick={() => setPayment(row)}>Record outcome</Button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {unpaidCount ? (
              <p className="text-sm text-muted-foreground">{unpaidCount} payment{unpaidCount === 1 ? " remains" : "s remain"} unconfirmed. The period can close after every payslip is paid and Staff Finance recoveries are reconciled.</p>
            ) : (
              <p className="text-sm text-muted-foreground">All published payslips are marked paid. Confirm Staff Finance recoveries before closing the period.</p>
            )}
            {batch.results.some((row) => row.recoveries.length) ? (
              <Button appearance="secondary" href="/dashboard/finance/accounts">Review Staff Finance recoveries</Button>
            ) : null}
          </div>
        ) : null}
      </AppDrawer>
      {payment?.publishedPayslipId ? (
        <PaymentForm id={payment.publishedPayslipId}
          employeeName={employeeNames.get(payment.employeeId) || `Employee #${payment.employeeId}`}
          amount={formatMoney(payment.netSalary, payment.currency)}
          onClose={() => setPayment(null)}
          onSaved={() => { setPayment(null); void query.reload(); onChanged() }} />
      ) : null}
    </ProfileInfoCard>
  )
}

function PaymentForm({ id, employeeName, amount, onClose, onSaved }: {
  id: number
  employeeName: string
  amount: string
  onClose: () => void
  onSaved: () => void
}) {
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
        <p className="text-sm">{employeeName} · {amount} net</p>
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
