"use client"

import * as React from "react"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { FluentSelect } from "@/components/ui/fluent-select"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { ProfileErrorState } from "@/components/dashboard/employee-profile/profile-kit"
import { formatDate, useSetupAction, useSetupData } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import type { PeriodReadinessEmployee } from "@/lib/payroll-activation-api"
import { payrollMovementTypes, payrollRunApi, type PayrollMovement } from "@/lib/payroll-run-api"

export function PayrollMovementWorkspace({ periodId, employees, canRecord, onClose, onChanged }: {
  periodId: number; employees: readonly PeriodReadinessEmployee[]; canRecord: boolean;
  onClose: () => void; onChanged: () => void
}) {
  const query = useSetupData((token) => payrollRunApi.movements(token, periodId), true, String(periodId))
  const { run, busy } = useSetupAction()
  const [employeeId, setEmployeeId] = React.useState("")
  const [payrollNumber, setPayrollNumber] = React.useState("")
  const [type, setType] = React.useState<PayrollMovement["type"]>("Salary change")
  const [date, setDate] = React.useState("")
  const [reason, setReason] = React.useState("")
  const [reference, setReference] = React.useState("")
  const [componentCode, setComponentCode] = React.useState("")
  const [actingPositionSalary, setActingPositionSalary] = React.useState("")
  const validSalary = !actingPositionSalary || /^\d{1,16}(\.\d{1,2})?$/.test(actingPositionSalary)
  const options = [...new Map(employees.map(({ employee }) => [employee.id, employee.fullName])).entries()]
  const update = async (movement: Parameters<typeof payrollRunApi.recordMovement>[2]) => {
    const result = await run("movement", (token) => payrollRunApi.recordMovement(token, periodId, movement),
      { success: movement.remove ? "Movement removed" : "Movement recorded" })
    if (!result) return
    query.setData(result)
    if (!movement.remove) { setReason(""); setReference(""); setComponentCode(""); setActingPositionSalary("") }
    onChanged()
  }
  return (
    <AppDrawer open size="lg" title="Payroll movements" onOpenChange={(open) => { if (!open) onClose() }}
      dirty={canRecord && Boolean(reason || reference)} busy={busy !== null}
      footer={<Button appearance="secondary" onClick={onClose}>Close</Button>}>
      <div className="space-y-4">
        {query.error ? <ProfileErrorState message={query.error} onRetry={() => void query.reload()} /> : null}
        {canRecord ? <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
          <FormField label="Employee" required>
            <FluentSelect value={employeeId} onChange={setEmployeeId} options={[
              { value: "", label: "Enter payroll number below" },
              ...options.map(([id, label]) => ({ value: String(id), label })),
            ]} />
          </FormField>
          {!employeeId ? <FormField label="Payroll number" required>
            <Input value={payrollNumber} maxLength={60} onChange={(event) => setPayrollNumber(event.target.value)} />
          </FormField> : null}
          <FormField label="Movement type">
            <FluentSelect value={type} onChange={(value) => setType(value as PayrollMovement["type"])}
              options={payrollMovementTypes.map((value) => ({ value, label: value }))} />
          </FormField>
          <FormField label="Effective date" required><Input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></FormField>
          <FormField label="Reason" required><Input value={reason} maxLength={300} onChange={(event) => setReason(event.target.value)} /></FormField>
          <FormField label="Source record reference" required>
            <Input value={reference} maxLength={100} onChange={(event) => setReference(event.target.value)} />
          </FormField>
          <FormField label="Related payroll component code">
            <Input value={componentCode} maxLength={40} onChange={(event) => setComponentCode(event.target.value.toUpperCase())} />
          </FormField>
          {type === "Acting allowance" ? <FormField label="Acting position salary" error={!validSalary ? "Enter a valid salary." : undefined}>
            <Input inputMode="decimal" value={actingPositionSalary} onChange={(event) => setActingPositionSalary(event.target.value)} />
          </FormField> : null}
          <Button appearance="primary" disabled={busy !== null || !(employeeId || payrollNumber.trim()) || !date || !reason.trim() || !reference.trim() ||
            (type === "Acting allowance" && !validSalary)}
            onClick={() => void update({ employeeId: employeeId ? Number(employeeId) : undefined, payrollNumber: employeeId ? undefined : payrollNumber.trim(),
              type, date, reason: reason.trim(), reference: reference.trim(), componentCode: componentCode.trim() || undefined,
              actingPositionSalary: type === "Acting allowance" ? actingPositionSalary || undefined : undefined })}>Record approved movement</Button>
          <p className="self-center text-sm text-muted-foreground">Recalculate payroll after changing the approved movement records.</p>
        </div> : null}
        {query.loading ? <p className="text-sm">Loading movements…</p> : null}
        {query.data?.length ? <ul className="divide-y">
          {query.data.map((movement) => (
            <li key={`${movement.employeeId}:${movement.type}:${movement.reference}`} className="flex flex-wrap items-start justify-between gap-2 py-2 text-sm">
              <div>
                <p className="font-medium">{movement.identity?.name ?? options.find(([id]) => id === movement.employeeId)?.[1] ?? `Employee #${movement.employeeId}`} • {movement.type}</p>
                <p className="text-muted-foreground">{formatDate(movement.date)} • {movement.reason} • {movement.reference}</p>
              </div>
              {canRecord ? <Button appearance="secondary" size="small" disabled={busy !== null} onClick={async () => {
                if (await fluentConfirm("Remove this movement from the period?", { title: "Remove payroll movement", confirmLabel: "Remove" }))
                  await update({ ...movement, remove: true })
              }}>Remove</Button> : null}
            </li>
          ))}
        </ul> : query.data ? <p className="text-sm text-muted-foreground">No approved movements have been recorded.</p> : null}
      </div>
    </AppDrawer>
  )
}
