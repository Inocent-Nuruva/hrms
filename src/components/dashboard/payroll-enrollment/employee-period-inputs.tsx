"use client"

import * as React from "react"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { FluentSelect } from "@/components/ui/fluent-select"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ProfileErrorState, RecordStatusTag } from "@/components/dashboard/employee-profile/profile-kit"
import { formatMoney, useSetupAction, useSetupData } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { payrollRunApi, type PeriodInput, type PeriodInputWorkspace } from "@/lib/payroll-run-api"
import { useEnrollmentPermissions } from "./payroll-enrollment-kit"

export function EmployeePeriodInputs({ employeeId, currency, onChanged }: {
  employeeId: number; currency: string; onChanged: () => void
}) {
  const actor = useDashboardActor()
  const { membershipId } = useEnrollmentPermissions()
  const has = (permission: string) => canPerformPermission(actor.permissionLabels, permission)
  const canCreate = has("payroll:inputs")
  const canApprove = has("payroll:inputs-approve")
  const canRead = actor.ready && (canCreate || canApprove || has("payroll:inputs-read"))
  const query = useSetupData((token) => payrollRunApi.inputs(token, employeeId), canRead)
  const { busy, run } = useSetupAction()
  const [open, setOpen] = React.useState(false)
  if (!canRead) return null

  const change = () => { void query.reload(); onChanged() }
  const decide = async (input: PeriodInput, action: "approve" | "cancel") => {
    if (await run(action, (token) => payrollRunApi.decideInput(token, employeeId, input, action)))
      change()
  }
  const workspace = query.data
  return (
    <div className="mt-3 space-y-2 border-t border-border pt-3">
      {query.error ? <ProfileErrorState message={query.error} onRetry={() => void query.reload()} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium">One-time earnings and arrears</h3>
        {canCreate && workspace?.periods.length && workspace.components.length ? (
          <Button appearance="secondary" onClick={() => setOpen(true)}>Add period input</Button>
        ) : null}
      </div>
      {workspace?.inputs.length ? <ul className="divide-y divide-border">
        {workspace.inputs.map((input) => (
          <li key={input.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <div>
              <span className="font-medium">{workspace.components.find((item) => item.code === input.componentCode)?.name ?? input.componentCode} · {formatMoney(input.amount, currency)}</span>
              <p className="text-muted-foreground">{input.reason}{input.reference ? ` · ${input.reference}` : ""}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <RecordStatusTag status={input.status} />
              {input.status === "DRAFT" && canApprove && input.requestedBy !== membershipId ? (
                <Button appearance="secondary" disabled={busy !== null} onClick={() => void decide(input, "approve")}>Approve</Button>
              ) : null}
              {input.status === "DRAFT" && canCreate && input.requestedBy === membershipId ? (
                <Button appearance="secondary" disabled={busy !== null} onClick={() => void decide(input, "cancel")}>Cancel draft</Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul> : <p className="text-sm text-muted-foreground">No period inputs recorded.</p>}
      {open && workspace ? <PeriodInputForm workspace={workspace} employeeId={employeeId}
        onClose={() => setOpen(false)} onSaved={() => { setOpen(false); change() }} /> : null}
    </div>
  )
}

function PeriodInputForm({ workspace, employeeId, onClose, onSaved }: {
  workspace: PeriodInputWorkspace; employeeId: number; onClose: () => void; onSaved: () => void
}) {
  const [period, setPeriod] = React.useState(String(workspace.periods[0]?.id ?? ""))
  const [component, setComponent] = React.useState("")
  const [sourcePeriod, setSourcePeriod] = React.useState("")
  const [reference, setReference] = React.useState("")
  const [amount, setAmount] = React.useState("")
  const [reason, setReason] = React.useState("")
  const { busy, run } = useSetupAction()
  const arrears = component === "ARREARS"
  const valid = period && component && /^\d{1,16}(\.\d{1,2})?$/.test(amount) && Number(amount) > 0 &&
    reason.trim() && (!arrears || (sourcePeriod && reference.trim()))
  const save = async () => {
    if (!valid) return
    if (await run("save", (token) => payrollRunApi.addInput(token, employeeId, {
      period_id: Number(period), component_code: component, amount, reason: reason.trim(),
      ...(arrears ? { source_period_id: Number(sourcePeriod), reference: reference.trim() } : {}),
    }), { success: "Payroll input drafted" })) onSaved()
  }
  return (
    <AppDrawer open title="Add payroll period input" size="md" busy={busy !== null}
      dirty={Boolean(amount || reason)} onOpenChange={(value) => { if (!value) onClose() }}
      footer={<Button appearance="primary" disabled={!valid || busy !== null} onClick={() => void save()}>Save draft</Button>}>
      <div className="grid gap-3">
        <FormField label="Pay period" required><FluentSelect value={period} onChange={setPeriod}
          options={workspace.periods.map((item) => ({ value: String(item.id), label: item.name }))} /></FormField>
        <FormField label="Earning" required><FluentSelect value={component} onChange={setComponent}
          options={workspace.components.map((item) => ({ value: item.code, label: item.name }))} /></FormField>
        {arrears ? <>
          <FormField label="Original finalized period" required><FluentSelect value={sourcePeriod} onChange={setSourcePeriod}
            options={workspace.sourcePeriods.map((item) => ({ value: String(item.id), label: item.name }))} /></FormField>
          <FormField label="Correction reference" required><Input value={reference} maxLength={100} onChange={(event) => setReference(event.target.value)} /></FormField>
        </> : null}
        <FormField label="Amount" required><Input value={amount} inputMode="decimal" onChange={(event) => setAmount(event.target.value)} /></FormField>
        <FormField label="Reason" required><Textarea value={reason} maxLength={2000} onChange={(event) => setReason(event.target.value)} /></FormField>
      </div>
    </AppDrawer>
  )
}
