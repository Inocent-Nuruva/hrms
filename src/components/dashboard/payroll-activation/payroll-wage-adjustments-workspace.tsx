"use client"

import * as React from "react"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { FluentSelect } from "@/components/ui/fluent-select"
import { fluentPrompt } from "@/components/ui/fluent-dialog-service"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { ProfileErrorState } from "@/components/dashboard/employee-profile/profile-kit"
import { formatMoney, useSetupAction, useSetupData } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import type { PeriodReadinessEmployee } from "@/lib/payroll-activation-api"
import { payrollRunApi, type WageAdjustment } from "@/lib/payroll-run-api"
import { saveBlob } from "@/lib/contracts-api"

const requestFields = [
  ["reference", "Adjustment reference", 120],
  ["reason", "Reason", 1000],
  ["authority_reference", "Authority or supporting document reference", 300],
] as const

export function PayrollWageAdjustmentsWorkspace({ periodId, employees, canRequest, canApprove, canExport, onClose, onChanged }: {
  periodId: number
  employees: readonly PeriodReadinessEmployee[]
  canRequest: boolean
  canApprove: boolean
  canExport: boolean
  onClose: () => void
  onChanged: () => void
}) {
  const query = useSetupData((token) => payrollRunApi.wageAdjustments(token, periodId), true, String(periodId))
  const { busy, run } = useSetupAction()
  const [kind, setKind] = React.useState("hold")
  const [employeeId, setEmployeeId] = React.useState("")
  const [sourceId, setSourceId] = React.useState("")
  const [mode, setMode] = React.useState<WageAdjustment["entry_mode"]>("AMOUNT")
  const [value, setValue] = React.useState("")
  const [currency, setCurrency] = React.useState("")
  const [evidenceId, setEvidenceId] = React.useState("")
  const [details, setDetails] = React.useState({ reference: "", reason: "", authority_reference: "" })
  const [search, setSearch] = React.useState("")
  const [decisionFilter, setDecisionFilter] = React.useState("")
  const rows = Array.isArray(query.data) ? query.data : []
  const term = search.trim().toLowerCase()
  const history = rows.filter((row) =>
    (!decisionFilter || row.status === decisionFilter) &&
    (!term || [row.employee_name, row.reference, row.source_hold_reference, row.period_name]
      .some((field) => field?.toLowerCase().includes(term)))
  )
  const available = rows.filter((row) => row.period_id !== periodId && Number(row.available_to_release) > 0)
  const source = available.find((row) => String(row.id) === sourceId)
  const employeeOptions = [...new Map(employees.map(({ employee }) => [employee.id, employee.fullName]))]
  const release = kind === "release"
  const validValue = /^\d{1,16}(\.\d{1,2})?$/.test(value) && Number(value) > 0 &&
    (release || mode !== "PERCENTAGE" || Number(value) <= 100)
  const validEvidence = !evidenceId || (/^\d{1,10}$/.test(evidenceId) && Number(evidenceId) > 0 && Number(evidenceId) <= 2147483647)

  async function save() {
    if (release && !source) return
    const row = await run("request", (token) => payrollRunApi.requestWageAdjustment(token, periodId, {
      employee_id: source?.employee_id ?? Number(employeeId), source_hold_id: source?.id,
      evidence_id: evidenceId ? Number(evidenceId) : undefined,
      currency: source?.currency ?? currency, mode: release ? "AMOUNT" : mode, value,
      ...details,
    }), { success: "Submitted for approval" })
    if (!row) return
    setValue("")
    setEvidenceId("")
    setDetails({ reference: "", reason: "", authority_reference: "" })
    await query.reload()
    onChanged()
  }

  async function decide(row: WageAdjustment, decision: "APPROVED" | "CANCELLED") {
    const label = decision === "APPROVED" ? "Approve adjustment" : "Cancel adjustment"
    const reason = (await fluentPrompt("Enter the reason for this decision.", "", { title: label }))?.trim()
    if (!reason) return
    const changed = await run(`decision-${row.id}`, (token) => payrollRunApi.decideWageAdjustment(token, periodId, row.id, decision, reason))
    if (!changed) return
    await query.reload()
    onChanged()
  }

  return (
    <AppDrawer open size="lg" title="Salary holds and releases" onOpenChange={(open) => { if (!open) onClose() }}
      dirty={canRequest && Object.values(details).some(Boolean)} busy={busy !== null}
      footer={<Button appearance="secondary" onClick={onClose}>Close</Button>}>
      <div className="space-y-4">
        {query.error ? <ProfileErrorState message={query.error} onRetry={() => void query.reload()} /> : null}
        {canExport ? <Button appearance="secondary" disabled={busy !== null} onClick={() => void run("export", async (token) => {
          const { blob, filename } = await payrollRunApi.downloadWageAdjustments(token, periodId)
          saveBlob(blob, filename)
        }, { failure: "Could not download wage adjustment reports." })}>Download wage adjustment reports</Button> : null}
        {canRequest ? <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
          <FormField label="Adjustment type">
            <FluentSelect value={kind} onChange={(next) => { setKind(next); setSourceId(""); setValue("") }}
              options={[{ value: "hold", label: "Hold current wages" }, { value: "release", label: "Release held wages" }]} />
          </FormField>
          {release ? <FormField label="Original hold" required>
            <FluentSelect value={sourceId} onChange={(id) => {
              setSourceId(id)
              setValue(available.find((row) => String(row.id) === id)?.available_to_release ?? "")
            }} options={[{ value: "", label: "Choose a prior hold" }, ...available.map((row) => ({
              value: String(row.id), label: `${row.employee_name} · ${row.reference} · ${formatMoney(row.available_to_release ?? "0", row.currency)}`,
            }))]} />
          </FormField> : <>
            <FormField label="Employee" required>
              <FluentSelect value={employeeId} onChange={setEmployeeId} options={[
                { value: "", label: "Choose an employee" }, ...employeeOptions.map(([id, label]) => ({ value: String(id), label })),
              ]} />
            </FormField>
            <FormField label="Hold method">
              <FluentSelect value={mode} onChange={(next) => setMode(next as WageAdjustment["entry_mode"])}
                options={[{ value: "AMOUNT", label: "Fixed amount" }, { value: "PERCENTAGE", label: "Percentage of net pay" }]} />
            </FormField>
            <FormField label="Currency" required>
              <Input value={currency} maxLength={3} placeholder="TZS" onChange={(event) => setCurrency(event.target.value.toUpperCase())} />
            </FormField>
          </>}
          <FormField label={!release && mode === "PERCENTAGE" ? "Percentage" : "Amount"} required>
            <Input inputMode="decimal" value={value} onChange={(event) => setValue(event.target.value)} />
          </FormField>
          {requestFields.map(([key, label, maxLength]) => <FormField key={key} label={label} required>
            <Input value={details[key]} maxLength={maxLength} onChange={(event) => setDetails({ ...details, [key]: event.target.value })} />
          </FormField>)}
          <FormField label="Verified supporting document ID">
            <Input inputMode="numeric" maxLength={10} value={evidenceId} onChange={(event) => setEvidenceId(event.target.value)} />
          </FormField>
          <Button appearance="primary" disabled={busy !== null || !validValue || !validEvidence || Object.values(details).some((text) => !text.trim()) ||
            (release ? !source : !employeeId || !/^[A-Z]{3}$/.test(currency))} onClick={() => void save()}>Submit for approval</Button>
        </div> : null}
        {rows.length ? <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Search adjustments">
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Employee, reference or period" />
          </FormField>
          <FormField label="Decision status">
            <FluentSelect value={decisionFilter} onChange={setDecisionFilter} options={[
              { value: "", label: "All decisions" },
              { value: "REQUESTED", label: "Requested" },
              { value: "APPROVED", label: "Approved" },
              { value: "CANCELLED", label: "Cancelled" },
            ]} />
          </FormField>
        </div> : null}
        {query.loading ? <p role="status">Loading wage adjustments…</p> : null}
        {history.length ? <ul className="divide-y">
          {history.map((row) => <li key={row.id} className="space-y-1 py-3 text-sm">
            <p className="font-medium">{row.employee_name} · {row.source_hold_id ? "Release" : "Hold"} · {row.reference}</p>
            <p className="text-muted-foreground">{row.period_name} · {row.status.toLowerCase()} · {row.posted_amount || row.entry_mode === "AMOUNT"
              ? formatMoney(row.posted_amount ?? row.value, row.currency) : `${row.value}%`}</p>
            <p>{row.reason} · {row.authority_reference}{row.evidence_id ? ` · Document #${row.evidence_id}` : ""}</p>
            {row.source_hold_reference ? <p>Original hold {row.source_hold_reference} · Paid {formatMoney(row.paid_amount, row.currency)}</p> : null}
            {row.outstanding !== null ? <p>Outstanding {formatMoney(row.outstanding, row.currency)} · Available to release {formatMoney(row.available_to_release ?? "0", row.currency)}</p> : null}
            {canApprove && row.period_id === periodId && !row.run_id && row.status !== "CANCELLED" ? <div className="flex gap-2 pt-1">
              {row.status === "REQUESTED" ? <Button appearance="primary" size="small" disabled={busy !== null}
                onClick={() => void decide(row, "APPROVED")}>Approve</Button> : null}
              <Button appearance="secondary" size="small" disabled={busy !== null} onClick={() => void decide(row, "CANCELLED")}>Cancel adjustment</Button>
            </div> : null}
          </li>)}
        </ul> : query.data ? <p className="text-sm text-muted-foreground">
          {rows.length ? "No wage adjustments match your filters." : "No wage adjustments for this period."}
        </p> : null}
      </div>
    </AppDrawer>
  )
}
