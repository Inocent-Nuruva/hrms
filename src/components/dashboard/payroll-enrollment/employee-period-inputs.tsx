"use client"

import * as React from "react"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { DateInput } from "@/components/ui/date-input"
import { FluentSelect } from "@/components/ui/fluent-select"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ProfileErrorState, RecordStatusTag } from "@/components/dashboard/employee-profile/profile-kit"
import { formatDate, formatMoney, useSetupAction, useSetupData } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { payrollRunApi, type PeriodInput, type PeriodInputWorkspace } from "@/lib/payroll-run-api"
import { useEnrollmentPermissions } from "./payroll-enrollment-kit"

/** "3 days × TZS 120,000 · " for per diem; empty for plain amounts. */
function daysPaid(input: PeriodInput, currency: string) {
  if (!input.quantity || !input.rate) return ""
  const days = Number(input.quantity)
  return `${days} ${days === 1 ? "day" : "days"} × ${formatMoney(input.rate, currency)} · `
}

export function EmployeePeriodInputs({ employeeId, currency, category = "EARNING", onChanged }: {
  employeeId: number; currency: string; category?: "EARNING" | "DEDUCTION" | "EMPLOYER_CONTRIBUTION"; onChanged: () => void
}) {
  const actor = useDashboardActor()
  const { membershipId } = useEnrollmentPermissions()
  const has = (permission: string) => canPerformPermission(actor.permissionLabels, permission)
  const canCreate = has("payroll:inputs")
  const canApprove = has("payroll:inputs-approve")
  const managesPayroll = has("payroll:workflow-manage")
  const canRead = actor.ready && (canCreate || canApprove || managesPayroll || has("payroll:inputs-read"))
  const query = useSetupData((token) => payrollRunApi.inputs(token, employeeId), canRead)
  const { busy, run } = useSetupAction()
  const [open, setOpen] = React.useState(false)
  if (!canRead) return null

  const change = () => { void query.reload(); onChanged() }
  const decide = async (input: PeriodInput, action: "approve" | "cancel") => {
    if (await run(action, (token) => payrollRunApi.decideInput(token, employeeId, input, action)))
      change()
  }
  const workspace = query.data ? {
    ...query.data,
    components: query.data.components.filter((item) => (item.category ?? "EARNING") === category),
    inputs: query.data.inputs.filter((input) =>
      (query.data!.components.find((item) => item.code === input.componentCode)?.category ?? "EARNING") === category),
  } : null
  return (
    <div className="mt-3 space-y-2 border-t border-border pt-3">
      {query.error ? <ProfileErrorState message={query.error} onRetry={() => void query.reload()} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium">{category === "EARNING" ? "One-time earnings and arrears" :
          category === "DEDUCTION" ? "One-time deductions" : "One-time employer contributions"}</h3>
        {canCreate && workspace?.periods.length && workspace.components.length ? (
          <Button appearance="secondary" onClick={() => setOpen(true)}>Add period input</Button>
        ) : null}
      </div>
      {workspace?.inputs.length ? <ul className="divide-y divide-border">
        {workspace.inputs.map((input) => (
          <li key={input.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <div>
              <span className="font-medium">{workspace.components.find((item) => item.code === input.componentCode)?.name ?? input.componentCode} · {formatMoney(input.amount, currency)}</span>
              <p className="text-muted-foreground">{daysPaid(input, currency)}{input.reason}{input.reference ? ` · ${input.reference}` : ""}
                {input.earnedOn ? ` · Earned ${formatDate(input.earnedOn)}` : ""}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <RecordStatusTag status={input.status} />
              {input.status === "DRAFT" && (managesPayroll || (canApprove && input.requestedBy !== membershipId)) ? (
                <Button appearance="secondary" disabled={busy !== null} onClick={() => void decide(input, "approve")}>Approve</Button>
              ) : null}
              {input.status === "DRAFT" && canCreate && input.requestedBy === membershipId ? (
                <Button appearance="secondary" disabled={busy !== null} onClick={() => void decide(input, "cancel")}>Cancel draft</Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul> : <p className="text-sm text-muted-foreground">No period inputs recorded.</p>}
      {open && workspace ? <PeriodInputForm workspace={workspace} employeeId={employeeId} category={category} currency={currency}
        onClose={() => setOpen(false)} onSaved={() => { setOpen(false); change() }} /> : null}
    </div>
  )
}

export function EmployeePeriodInputHistory({ employeeId, currency }: { employeeId: number; currency: string }) {
  const [page, setPage] = React.useState(1)
  const [expanded, setExpanded] = React.useState(false)
  const query = useSetupData((token) => payrollRunApi.inputHistory(token, employeeId, page), expanded, String(page))
  const history = query.data
  return <details className="text-sm" onToggle={(event) => setExpanded(event.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold">One-time entries and corrections</summary>
    {query.error ? <ProfileErrorState message={query.error} onRetry={() => void query.reload()} /> : null}
    {history?.entries.length ? <ul className="divide-y divide-border">{history.entries.map((row) =>
      <li key={row.id} className="space-y-1 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <span>{row.componentName} · {formatMoney(row.amount, currency)} · {row.periodName}</span>
          <RecordStatusTag status={row.status} />
        </div>
        <p>{daysPaid(row, currency)}{row.reason}{row.reference ? ` · ${row.reference}` : ""}</p>
        <p className="text-xs text-muted-foreground">Requested by member #{row.requestedBy} on {formatDate(row.createdAt)}
          {row.approvedBy ? ` · Approved by member #${row.approvedBy} on ${formatDate(row.updatedAt)}` : ""}</p>
      </li>)}</ul> : history ? <p className="pt-2 text-muted-foreground">No one-time entries recorded.</p> : null}
    {history && history.total > history.pageSize ? <div className="flex gap-2 pt-2">
      <Button appearance="secondary" disabled={query.loading || page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
      <Button appearance="secondary" disabled={query.loading || page * history.pageSize >= history.total} onClick={() => setPage(page + 1)}>Next</Button>
    </div> : null}
  </details>
}

function PeriodInputForm({ workspace, employeeId, category, currency, onClose, onSaved }: {
  workspace: PeriodInputWorkspace; employeeId: number; currency: string; category: "EARNING" | "DEDUCTION" | "EMPLOYER_CONTRIBUTION"; onClose: () => void; onSaved: () => void
}) {
  const [period, setPeriod] = React.useState(String(workspace.periods[0]?.id ?? ""))
  const [component, setComponent] = React.useState("")
  const [sourcePeriod, setSourcePeriod] = React.useState("")
  const [reference, setReference] = React.useState("")
  const [amount, setAmount] = React.useState("")
  const [days, setDays] = React.useState("")
  const [dailyRate, setDailyRate] = React.useState("")
  const [error, setError] = React.useState("")
  const [reason, setReason] = React.useState("")
  const [earnedOn, setEarnedOn] = React.useState("")
  const { busy, run } = useSetupAction()
  const arrears = component === "ARREARS"
  const selected = workspace.components.find((item) => item.code === component)
  const perDay = Boolean(selected?.paidPerDay)
  const needsReference = arrears || perDay || category !== "EARNING"
  const money = (value: string) => /^\d{1,16}(\.\d{1,2})?$/.test(value) && Number(value) > 0
  const validDays = /^\d{1,3}(\.\d{1,2})?$/.test(days) && Number(days) > 0
  const validAmount = perDay ? validDays && money(dailyRate) : money(amount)
  const choose = (code: string) => {
    setComponent(code)
    setError("")
    const next = workspace.components.find((item) => item.code === code)
    setDailyRate(next?.dailyRate ? String(Number(next.dailyRate)) : "")
  }
  const valid = period && component && validAmount &&
    reason.trim() && (!arrears || sourcePeriod) && (!needsReference || reference.trim())
  const save = async () => {
    if (!valid) return
    setError("")
    if (await run("save", (token) => payrollRunApi.addInput(token, employeeId, {
      period_id: Number(period), component_code: component, reason: reason.trim(),
      ...(perDay ? { days, daily_rate: dailyRate } : { amount }),
      ...(sourcePeriod && (arrears || category === "DEDUCTION") ? { source_period_id: Number(sourcePeriod) } : {}),
      ...(reference.trim() ? { reference: reference.trim() } : {}),
      ...(category === "EARNING" && !arrears && earnedOn ? { earned_on: earnedOn } : {}),
    }), { success: "Payroll input drafted", onError: setError })) onSaved()
  }
  return (
    <AppDrawer open title="Add payroll period input" size="md" busy={busy !== null}
      dirty={Boolean(amount || days || reason)} onOpenChange={(value) => { if (!value) onClose() }}
      footer={<Button appearance="primary" disabled={!valid || busy !== null} onClick={() => void save()}>Save draft</Button>}>
      <div className="grid gap-3">
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        <FormField label="Pay period" required><FluentSelect value={period} onChange={setPeriod}
          options={workspace.periods.map((item) => ({ value: String(item.id), label: item.name }))} /></FormField>
        <FormField label={category === "EARNING" ? "Earning" : category === "DEDUCTION" ? "Deduction" : "Contribution"} required
          hint={selected?.oncePerYear ? "Paid once per calendar year." : undefined}><FluentSelect value={component} onChange={choose}
          options={workspace.components.map((item) => ({ value: item.code, label: item.name }))} /></FormField>
        {category === "EARNING" && !arrears ? <FormField label="Date earned" hint="Use the earning date when a rule changes during the period.">
          <DateInput value={earnedOn} onValueChange={setEarnedOn} />
        </FormField> : null}
        {arrears || category === "DEDUCTION" ? <FormField label="Original finalized period" required={arrears}>
          <FluentSelect value={sourcePeriod} onChange={setSourcePeriod}
            options={[...(arrears ? [] : [{ value: "", label: "No correction" }]),
              ...workspace.sourcePeriods.map((item) => ({ value: String(item.id), label: item.name }))]} />
        </FormField> : null}
        {needsReference ? <FormField label={arrears || sourcePeriod ? "Correction reference" : perDay ? "Trip reference" : "Authorization reference"} required
          hint={perDay ? "The approved trip or duty. Each trip is paid once." : undefined}>
          <Input value={reference} maxLength={100} onChange={(event) => setReference(event.target.value)} />
        </FormField> : null}
        {perDay ? <>
          <FormField label="Days" required><Input value={days} inputMode="decimal" onChange={(event) => setDays(event.target.value)} /></FormField>
          <FormField label="Daily rate" required hint={selected?.dailyRateLocked
            ? "Set in Payroll → Setup → Salary components."
            : undefined}>
            <Input value={dailyRate} inputMode="decimal" disabled={selected?.dailyRateLocked} onChange={(event) => setDailyRate(event.target.value)} />
          </FormField>
          <p className="text-sm">Amount: <span className="font-medium">{validAmount ? formatMoney((Number(days) * Number(dailyRate)).toFixed(2), currency) : "—"}</span></p>
        </> : <FormField label="Amount" required><Input value={amount} inputMode="decimal" onChange={(event) => setAmount(event.target.value)} /></FormField>}
        <FormField label="Reason" required><Textarea formatting={false} value={reason} maxLength={2000} onChange={(event) => setReason(event.target.value)} /></FormField>
      </div>
    </AppDrawer>
  )
}
