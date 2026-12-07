"use client"

import * as React from "react"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { FluentSelect } from "@/components/ui/fluent-select"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { ProfileErrorState, ProfileInfoCard, RecordStatusTag } from "@/components/dashboard/employee-profile/profile-kit"
import { formatMoney, useSetupAction, useSetupData } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { type PayrollPeriodStatus } from "@/lib/payroll-activation-api"
import { payrollRunApi, type PayrollRun } from "@/lib/payroll-run-api"
import { useEnrollmentPermissions } from "../payroll-enrollment/payroll-enrollment-kit"

type RunAction = "calculate" | "approve" | "lock" | "close"
type RunResult = PayrollRun["results"][number]

export function PayrollRunPanel({ periodId, status, onChanged }: {
  periodId: number; status: PayrollPeriodStatus; onChanged: () => void
}) {
  const actor = useDashboardActor()
  const { membershipId } = useEnrollmentPermissions()
  const has = (permission: string) => canPerformPermission(actor.permissionLabels, permission)
  const visible = actor.ready && has("payroll:runs-read") && status !== "SCHEDULED"
  const query = useSetupData((token) => payrollRunApi.get(token, periodId), visible, String(periodId))
  const { busy, run } = useSetupAction()
  const [payment, setPayment] = React.useState<RunResult | null>(null)
  if (!visible) return null
  const batch = query.data
  const anotherPreparer = batch && batch.preparedBy !== membershipId
  const actions: { id: RunAction; label: string }[] = []
  if (has("payroll:runs-process") && ["OPEN", "PROCESSING"].includes(status))
    actions.push({ id: "calculate", label: batch ? "Recalculate payroll" : "Calculate payroll" })
  if (has("payroll:runs-approve") && anotherPreparer && batch.status === "CALCULATED")
    actions.push({ id: "approve", label: "Approve calculation" })
  if (has("payroll:runs-lock") && anotherPreparer && batch.status === "APPROVED")
    actions.push({ id: "lock", label: "Lock and publish payslips" })
  if (has("payroll:runs-close") && status === "LOCKED" && batch?.status === "LOCKED")
    actions.push({ id: "close", label: "Close period" })

  const transition = async ({ id, label }: { id: RunAction; label: string }) => {
    if ((id === "lock" || id === "close" || (id === "calculate" && !!batch)) &&
      !(await fluentConfirm(id === "lock"
        ? "Lock these payroll amounts and publish payslips as pending payment?"
        : id === "close" ? "Close this payroll period after reconciling payments and Staff Finance recoveries?"
          : "Calculate again and reset the current payroll approval?", { title: label, confirmLabel: label }))) return
    const result = await run(id, (token) => payrollRunApi.transition(token, periodId, id, batch?.version ?? 0))
    if (result) {
      query.setData(result)
      void query.reload()
      onChanged()
    }
  }

  return (
    <ProfileInfoCard title="Internal Payroll Run" actions={batch ? <RecordStatusTag status={batch.status} /> : null}>
      {query.error ? <ProfileErrorState message={query.error} onRetry={() => void query.reload()} /> : null}
      {batch ? (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{batch.results.length} employee{batch.results.length === 1 ? "" : "s"}</p>
          <ul className="divide-y divide-border">
            {batch.results.map((row) => (
              <li key={row.employeeId} className="py-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>Employee #{row.employeeId} · {formatMoney(row.netSalary, row.currency)} net</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {row.paymentStatus ? <RecordStatusTag status={row.paymentStatus} /> : null}
                    {row.publishedPayslipId && row.paymentStatus !== "PAID" && has("payroll:payments-confirm") ? (
                      <Button appearance="secondary" onClick={() => setPayment(row)}>Record payment outcome</Button>
                    ) : null}
                  </div>
                </div>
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
          disabled={busy !== null || query.loading || Boolean(query.error)} onClick={() => void transition(action)}>{action.label}</Button>)}
        {batch?.status === "LOCKED" ? <Button appearance="secondary" onClick={() => downloadJournal(batch)}>Download journal</Button> : null}
      </div>
      {payment?.publishedPayslipId ? (
        <PaymentForm id={payment.publishedPayslipId} onClose={() => setPayment(null)}
          onSaved={() => { setPayment(null); void query.reload(); onChanged() }} />
      ) : null}
    </ProfileInfoCard>
  )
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
