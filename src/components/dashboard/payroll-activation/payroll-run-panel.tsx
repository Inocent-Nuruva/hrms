"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import { fluentConfirm, fluentPrompt } from "@/components/ui/fluent-dialog-service"
import { FormField } from "@/components/ui/form-field"
import { Textarea } from "@/components/ui/textarea"
import { ProfileErrorState, ProfileInfoCard, RecordStatusTag } from "@/components/dashboard/employee-profile/profile-kit"
import { formatDateTime, formatMoney, useSetupAction, useSetupData } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { saveBlob } from "@/lib/contracts-api"
import { type PayrollPeriodStatus, type PeriodReadinessEmployee } from "@/lib/payroll-activation-api"
import { payrollRunApi, type PayrollRun } from "@/lib/payroll-run-api"
import { MetricTile } from "./activation-kit"
import { summarizePeriodResults } from "./period-summary"
import { PayrollMovementWorkspace } from "./payroll-movement-workspace"
import { PayrollWageAdjustmentsWorkspace } from "./payroll-wage-adjustments-workspace"
import { PayrollPaymentBatchesWorkspace } from "./payroll-payment-batches-workspace"
import { PayrollLedgerWorkspace } from "@/components/dashboard/payroll-setup/payroll-ledger-workspace"
import { PayslipIssuanceWorkspace } from "@/components/dashboard/payroll-setup/payslip-issuance-workspace"

type RunAction = "calculate" | "review" | "approve" | "override" | "lock" | "close"

export function PayrollRunPanel({ periodId, status, employees, onChanged }: {
  periodId: number
  status: PayrollPeriodStatus
  employees: readonly PeriodReadinessEmployee[]
  onChanged: () => void
}) {
  const actor = useDashboardActor()
  const has = (permission: string) => canPerformPermission(actor.companyWidePermissionLabels ?? [], permission)
  const visible = actor.ready && has("payroll:runs-read") && status !== "SCHEDULED"
  const query = useSetupData((token) => payrollRunApi.get(token, periodId), visible, String(periodId))
  const { busy, run } = useSetupAction()
  const [movementsOpen, setMovementsOpen] = React.useState(false)
  const [wagesOpen, setWagesOpen] = React.useState(false)
  const [paymentsOpen, setPaymentsOpen] = React.useState(false)
  const [ledgerOpen, setLedgerOpen] = React.useState(false)
  const [payslipsOpen, setPayslipsOpen] = React.useState(false)
  const [overrideReason, setOverrideReason] = React.useState<string | null>(null)
  if (!visible) return null
  const batch = query.data
  const totals = batch ? summarizePeriodResults(batch.results) : []
  const deferredCount = batch?.results.reduce((count, result) => count + (result.deferredDeductions?.length ?? 0), 0) ?? 0
  const requiresEvidence = batch?.reportContext?.source === "CALCULATION"
  const unpaidCount = batch?.results.filter((row) => row.settlementStatus !== "NOT_DUE" && row.settlementStatus !== "TRANSFERRED" &&
    (requiresEvidence ? row.settlementStatus !== "PAID" : row.paymentStatus !== "PAID")).length ?? 0
  const canRecordMovement = has("payroll:inputs-approve") || has("payroll:workflow-manage")
  const canChangeWages = status === "OPEN" || status === "PROCESSING"
  const workflow = batch?.workflow
  const pending = workflow?.levels.find((level) => !level.decision)
  const managesWorkflow = has("payroll:workflow-manage")
  const canCancel = has("payroll:runs-process") && status === "PROCESSING" &&
    (batch?.status === "CALCULATED" || (batch?.status === "APPROVED" && (has("payroll:runs-approve") || managesWorkflow)))
  const actions: { id: RunAction; label: string }[] = []
  if (has("payroll:runs-process") && ["OPEN", "PROCESSING"].includes(status))
    actions.push({ id: "calculate", label: batch && batch.status !== "CANCELLED" ? "Recalculate payroll" : "Calculate payroll" })
  if (workflow?.canReview)
    actions.push({ id: "review", label: "Complete review" })
  if (workflow?.canApprove)
    actions.push({ id: "approve", label: "Approve calculation" })
  if (workflow?.canOverride && pending)
    actions.push({ id: "override", label: `Override ${pending.name.toLowerCase()}` })
  if (workflow?.canLock)
    actions.push({ id: "lock", label: "Lock payroll and prepare payslips" })
  if ((has("payroll:runs-close") || managesWorkflow) && status === "LOCKED" && batch?.status === "LOCKED")
    actions.push({ id: "close", label: "Close period" })

  const transition = async ({ id, label }: { id: RunAction; label: string }) => {
    let override: { stage: "Review" | "Approval"; reason: string } | undefined
    if (id === "override") {
      const reason = overrideReason?.trim()
      if (!pending || !reason) return
      override = { stage: pending.name, reason }
    }
    if ((id === "lock" || id === "close" || (id === "calculate" && !!batch && batch.status !== "CANCELLED")) &&
      !(await fluentConfirm(id === "lock"
        ? "Lock these amounts and prepare the payslips using the company release policy?"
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

  const cancelCalculation = async () => {
    if (!batch) return
    const reason = await fluentPrompt("Enter a reason for cancelling this calculation.", "", { title: "Cancel calculation" })
    if (!reason?.trim()) return
    const result = await run("cancel", (token) => payrollRunApi.cancelCalculation(token, periodId, batch.version, reason.trim()))
    if (result) {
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
      {batch && batch.status !== "CANCELLED" ? (
        <div className="space-y-3">
          {batch.reference ? <p className="text-sm text-muted-foreground">Reference {batch.reference}</p> : null}
          {batch.needsNetPayReview ? <p role="status" className="text-sm text-destructive">Resolve negative net pay and recalculate before approving or locking payroll.</p> : null}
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
          {deferredCount > 0 ? <details className="rounded-lg border border-border p-3 text-sm">
            <summary className="cursor-pointer font-medium">Deferred deductions ({deferredCount})</summary>
            <ul className="mt-2 max-h-56 space-y-2 overflow-auto">
              {batch.results.flatMap((result) => (result.deferredDeductions ?? []).map((item) => (
                <li key={`${result.employeeId}:${item.source}:${item.sourceId}`}>
                  <span>{result.report?.identity.name ?? `Employee #${result.employeeId}`} · {item.label}</span>
                  <span className="block text-muted-foreground">{formatMoney(item.collected, result.currency)} in this run · {formatMoney(item.deferred, result.currency)} deferred</span>
                </li>
              )))}
            </ul>
          </details> : null}
          {batch.results.some((result) => result.wageAdjustment?.hold) ? <details className="rounded-lg border border-border p-3 text-sm">
            <summary className="cursor-pointer font-medium">Calculated wage holds</summary>
            <ul className="mt-2 max-h-56 space-y-2 overflow-auto">
              {batch.results.map((result) => {
                const adjustment = result.wageAdjustment
                if (!adjustment?.hold) return null
                const { hold, payable } = adjustment
                return <li key={result.employeeId}>
                  <span>{result.report?.identity.name ?? String(result.employeeId)} · {hold.reference}</span>
                  <span className="block text-muted-foreground">
                    Held {formatMoney(hold.amount, result.currency)} · Payable {formatMoney(payable, result.currency)}
                    {hold.protectedArrears ? " · Arrears reserved " + formatMoney(hold.protectedArrears, result.currency) : ""}
                  </span>
                </li>
              })}
            </ul>
          </details> : null}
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
      ) : <p className="text-sm text-muted-foreground">{query.loading ? "Loading payroll run…" : batch?.status === "CANCELLED" ? "Calculate payroll again when the period is ready." : "Payroll has yet to be calculated."}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {actions.map((action) => <Button key={action.id} appearance={action.id === "lock" ? "primary" : "secondary"}
          disabled={busy !== null || query.loading || Boolean(query.error) || overrideReason !== null || (action.id === "close" && unpaidCount > 0)}
          onClick={() => action.id === "override" ? setOverrideReason("") : void transition(action)}>{action.label}</Button>)}
        {canCancel && <Button appearance="secondary" disabled={busy !== null || query.loading || Boolean(query.error)}
          onClick={() => void cancelCalculation()}>Cancel calculation</Button>}
        {["OPEN", "PROCESSING", "LOCKED", "CLOSED"].includes(status) ? (
          <Button appearance="secondary" onClick={() => setMovementsOpen(true)}>Payroll movements</Button>
        ) : null}
        {batch && batch.status !== "CANCELLED" && has("payroll:runs-export") ? <Button appearance="secondary" disabled={busy !== null || query.loading || Boolean(query.error)}
          onClick={() => void downloadReport()}>{busy === "report" ? "Downloading report…" : "Download Excel report"}</Button> : null}
        {batch?.status === "LOCKED" && has("payroll:runs-export") ? <Button appearance="secondary" onClick={() => downloadJournal(batch)}>Download journal</Button> : null}
        <Button appearance="secondary" onClick={() => setWagesOpen(true)}>Salary holds and releases</Button>
        <Button appearance="secondary" onClick={() => setPaymentsOpen(true)}>Salary payment batches</Button>
        {has("payroll:accounting") || has("payroll:runs-approve") || managesWorkflow ?
          <Button appearance="secondary" onClick={() => setLedgerOpen(true)}>Open payroll ledger</Button> : null}
        {batch?.status === "LOCKED" && (has("payroll:payslips") || has("payroll:payslips-read") || has("payroll:config") || has("payroll:runs-approve") || managesWorkflow) ?
          <Button appearance="secondary" onClick={() => setPayslipsOpen(true)}>Manage payslip release</Button> : null}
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
      {movementsOpen ? <PayrollMovementWorkspace periodId={periodId} employees={employees}
        canRecord={canRecordMovement && ["OPEN", "PROCESSING"].includes(status)}
        onClose={() => setMovementsOpen(false)} onChanged={() => { void query.reload(); onChanged() }} /> : null}
      {wagesOpen ? <PayrollWageAdjustmentsWorkspace periodId={periodId} employees={employees}
        canChangeWages={canChangeWages} canRequest={has("payroll:inputs")} canApprove={has("payroll:inputs-approve")}
        canPay={has("payroll:payments-confirm")}
        canExport={has("payroll:runs-read") && has("payroll:runs-export")}
        onClose={() => setWagesOpen(false)} onChanged={() => { void query.reload(); onChanged() }} /> : null}
      {paymentsOpen ? <PayrollPaymentBatchesWorkspace periodId={periodId} hasLockedRun={batch?.status === "LOCKED"}
        canPrepare={has("payroll:runs-process")}
        canApprove={has("payroll:runs-approve") || managesWorkflow} canRelease={has("payroll:payments-confirm")}
        canExport={has("payroll:runs-export")}
        onClose={() => setPaymentsOpen(false)} onChanged={() => { void query.reload(); onChanged() }} /> : null}
      {ledgerOpen ? <PayrollLedgerWorkspace canWrite={has("payroll:accounting")}
        canReview={has("payroll:runs-approve") || managesWorkflow} onClose={() => setLedgerOpen(false)} /> : null}
      {payslipsOpen && batch ? <PayslipIssuanceWorkspace runId={batch.id} onClose={() => setPayslipsOpen(false)} /> : null}
    </ProfileInfoCard>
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
