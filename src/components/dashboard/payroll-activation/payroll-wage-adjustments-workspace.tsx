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
import { payrollRunApi, type WageAdjustment, type WageHoldPolicyRequest } from "@/lib/payroll-run-api"
import { saveBlob } from "@/lib/contracts-api"

const requestFields = [
  ["reference", "Adjustment reference", 120],
  ["reason", "Reason", 1000],
  ["authority_reference", "Authority or supporting document reference", 300],
] as const

export function PayrollWageAdjustmentsWorkspace({ periodId, employees, canRequest, canApprove, canExport, canChangeWages, canPay, onClose, onChanged }: {
  periodId: number
  employees: readonly PeriodReadinessEmployee[]
  canRequest: boolean
  canApprove: boolean
  canExport: boolean
  canChangeWages: boolean
  canPay: boolean
  onClose: () => void
  onChanged: () => void
}) {
  const query = useSetupData((token) => payrollRunApi.wageAdjustments(token, periodId), true, String(periodId))
  const policyQuery = useSetupData((token) => payrollRunApi.wageHoldPolicies(token), canRequest || canApprove, "wage-hold-policies")
  const { busy, run } = useSetupAction()
  const [kind, setKind] = React.useState(canChangeWages ? "hold" : "direct")
  const [employeeId, setEmployeeId] = React.useState("")
  const [sourceId, setSourceId] = React.useState("")
  const [mode, setMode] = React.useState<WageAdjustment["entry_mode"]>("AMOUNT")
  const [value, setValue] = React.useState("")
  const [currency, setCurrency] = React.useState("")
  const [evidenceId, setEvidenceId] = React.useState("")
  const [holdRule, setHoldRule] = React.useState("")
  const [reviewOn, setReviewOn] = React.useState("")
  const [releaseDueOn, setReleaseDueOn] = React.useState("")
  const [protectArrears, setProtectArrears] = React.useState(false)
  const [evidenceAction, setEvidenceAction] = React.useState<{
    row: WageAdjustment; kind: "notice" | "review" | "payment"; reversesId?: number; amount?: string;
  } | null>(null)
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
  const policies = Array.isArray(policyQuery.data) ? policyQuery.data : []
  const policy = policies.find((item) => String(item.id) === holdRule)
  const direct = kind === "direct"
  const available = rows.filter((row) => (direct || row.period_id !== periodId) && Number(row.available_to_release) > 0)
  const source = available.find((row) => String(row.id) === sourceId)
  const employeeOptions = [...new Map(employees.map(({ employee }) => [employee.id, employee.fullName]))]
  const release = kind !== "hold"
  const validValue = /^\d{1,16}(\.\d{1,2})?$/.test(value) && Number(value) > 0 &&
    (release || mode !== "PERCENTAGE" || Number(value) <= 100)
  const validEvidence = !evidenceId || (/^\d{1,10}$/.test(evidenceId) && Number(evidenceId) > 0 && Number(evidenceId) <= 2147483647)

  async function save() {
    if (release && !source) return
    const row = await run("request", (token) => payrollRunApi.requestWageAdjustment(token, periodId, {
      employee_id: source?.employee_id ?? Number(employeeId), source_hold_id: source?.id,
      evidence_id: evidenceId ? Number(evidenceId) : undefined,
      currency: source?.currency ?? currency, mode: release ? "AMOUNT" : mode, value,
      ...(direct && { direct_release: true }),
      ...(!release && { policy_id: Number(holdRule), review_on: reviewOn,
        release_due_on: releaseDueOn, protect_arrears: protectArrears }),
      ...details,
    }), { success: "Submitted for approval" })
    if (!row) return
    setValue("")
    setEvidenceId("")
    setDetails({ reference: "", reason: "", authority_reference: "" })
    await query.reload()
    onChanged()
  }

  async function recordEvidence(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!evidenceAction) return
    const form = new FormData(event.currentTarget)
    const field = (name: string) => String(form.get(name) ?? "").trim()
    const { kind, row, reversesId } = evidenceAction
    const changed = await run("wage-evidence", (token) => kind === "payment"
      ? payrollRunApi.recordDirectWageRelease(token, row.period_id, row.id, {
        paid_on: field("date"), amount: field("amount"), reference: field("reference"),
        evidence: field("evidence"), reverses_id: reversesId, failed: field("outcome") === "failed",
      })
      : payrollRunApi.recordWageHoldEvidence(token, row.period_id, row.id, kind, {
        delivered_on: field("date"), reference: field("reference"),
      }))
    if (!changed) return
    setEvidenceAction(null)
    await query.reload()
    onChanged()
  }

  async function createPolicy(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const field = (name: string) => String(data.get(name) ?? "").trim()
    const saved = await run("new-hold-policy", (token) => payrollRunApi.createWageHoldPolicy(token, {
      jurisdiction: field("jurisdiction") as WageHoldPolicyRequest["jurisdiction"], code: field("code").toUpperCase(),
      effective_from: field("effective_from"), authority_reference: field("authority"),
      max_percent: field("percent"), max_days: Number(field("max_days")),
      evidence_required: data.has("evidence_required"), allow_arrears: data.has("allow_arrears"),
    }))
    if (!saved) return
    form.reset()
    await policyQuery.reload()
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
        {policyQuery.error ? <ProfileErrorState message={policyQuery.error} onRetry={() => void policyQuery.reload()} /> : null}
        {canRequest || canApprove ? <details className="space-y-3 rounded-lg border p-3">
          <summary className="cursor-pointer font-medium">Wage hold policies</summary>
          {policies.map((item) => <div className="flex flex-wrap items-center justify-between gap-2 text-sm" key={item.id}>
            <span>{item.code} · {item.jurisdiction === "TZ_ZANZIBAR" ? "Zanzibar" : "Mainland"} · {item.effective_from} · {item.approved_by ? "Approved" : "Awaiting approval"}</span>
            {canApprove && !item.approved_by ? <Button size="small" appearance="secondary" disabled={busy !== null}
              onClick={() => void run("approve-hold-policy", (token) => payrollRunApi.approveWageHoldPolicy(token, item.id))
                .then((result) => result && policyQuery.reload())}>Approve policy</Button> : null}
          </div>)}
          {canRequest ? <form className="grid gap-2 sm:grid-cols-2" onSubmit={createPolicy}>
            <FormField label="Jurisdiction" required><select name="jurisdiction" className="rounded-md border bg-background p-2">
              <option value="TZ_MAINLAND">Tanzania Mainland</option><option value="TZ_ZANZIBAR">Zanzibar</option>
            </select></FormField>
            <FormField label="Policy code" required><Input name="code" required maxLength={40} /></FormField>
            <FormField label="Effective from" required><Input name="effective_from" required type="date" /></FormField>
            <FormField label="Authority reference" required><Input name="authority" required maxLength={300} /></FormField>
            <FormField label="Maximum hold percentage" required><Input name="percent" required type="number" min="0.01" max="100" step="0.01" /></FormField>
            <FormField label="Maximum days after payday" required><Input name="max_days" required type="number" min="0" max="32767" /></FormField>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="evidence_required" defaultChecked />Require a verified document</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="allow_arrears" />Allow a hold with protected arrears</label>
            <Button appearance="secondary" type="submit" disabled={busy !== null}>Submit policy for approval</Button>
          </form> : null}
        </details> : null}
        {canExport ? <Button appearance="secondary" disabled={busy !== null} onClick={() => void run("export", async (token) => {
          const { blob, filename } = await payrollRunApi.downloadWageAdjustments(token, periodId)
          saveBlob(blob, filename)
        }, { failure: "Could not download wage adjustment reports." })}>Download wage adjustment reports</Button> : null}
        {canRequest ? <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
          <FormField label="Adjustment type">
            <FluentSelect value={kind} onChange={(next) => { setKind(next); setSourceId(""); setValue("") }}
              options={[
                ...(canChangeWages ? [{ value: "hold", label: "Hold current wages" }, { value: "release", label: "Release through payroll" }] : []),
                { value: "direct", label: "Release through Treasury" },
              ]} />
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
            <FormField label="Approved wage hold rule" required>
              <FluentSelect value={holdRule} onChange={(id) => { setHoldRule(id); setProtectArrears(false) }} options={[
                { value: "", label: "Choose an approved policy" },
                ...policies.filter((item) => item.approved_by).map((item) => ({
                  value: String(item.id), label: [item.code, item.jurisdiction, item.effective_from].join(" · "),
                })),
              ]} />
            </FormField>
            <FormField label="Review due" required><Input type="date" value={reviewOn} onChange={(event) => setReviewOn(event.target.value)} /></FormField>
            <FormField label="Release due" required><Input type="date" value={releaseDueOn} onChange={(event) => setReleaseDueOn(event.target.value)} /></FormField>
            {policy?.allow_arrears ? <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={protectArrears} onChange={(event) => setProtectArrears(event.target.checked)} />
              Reserve all approved arrears for immediate payment
            </label> : null}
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
            (release ? !source : !employeeId || !/^[A-Z]{3}$/.test(currency) || !policy || !reviewOn ||
              !releaseDueOn || reviewOn > releaseDueOn || (policy.evidence_required && !evidenceId))}
            onClick={() => void save()}>Submit for approval</Button>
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
            {row.policy_code ? <p>{row.policy_code} · Review {row.reviewed_on ? "completed " + row.reviewed_on : "due " + row.review_on} · Release due {row.release_due_on}</p> : null}
            {row.source_release_due_on ? <p>Original hold release due {row.source_release_due_on}</p> : null}
            {row.employee_notice_on ? <p>Employee notice delivered {row.employee_notice_on} · {row.employee_notice_reference}</p> : null}
            {row.direct_release ? <p>Direct Treasury settlement</p> : null}
            {row.receipts?.map((receipt) => <div className="flex flex-wrap items-center gap-2" key={receipt.id}>
              <span>{receipt.paid_on} · {receipt.reference} · {receipt.failed ? "Failed" : receipt.reverses_id ? "Reversal" : "Paid"} · {formatMoney(receipt.amount, row.currency)}</span>
              {canPay && !receipt.failed && !receipt.reverses_id && !row.receipts?.some((item) => item.reverses_id === receipt.id) ?
                <Button size="small" appearance="secondary" onClick={() => setEvidenceAction({ row, kind: "payment", reversesId: receipt.id, amount: receipt.amount })}>Reverse receipt</Button> : null}
            </div>)}
            {canApprove && row.period_id === periodId && (canChangeWages || row.direct_release) && !row.run_id && row.status !== "CANCELLED" &&
              (!row.receipts?.length) ? <div className="flex gap-2 pt-1">
              {row.status === "REQUESTED" ? <Button appearance="primary" size="small" disabled={busy !== null}
                onClick={() => void decide(row, "APPROVED")}>Approve</Button> : null}
              <Button appearance="secondary" size="small" disabled={busy !== null} onClick={() => void decide(row, "CANCELLED")}>Cancel adjustment</Button>
            </div> : null}
            {row.status === "APPROVED" ? <div className="flex flex-wrap gap-2">
              {canApprove && !row.source_hold_id && !row.employee_notice_on ?
                <Button appearance="secondary" size="small" onClick={() => setEvidenceAction({ row, kind: "notice" })}>Record employee notice</Button> : null}
              {canApprove && row.review_on && !row.reviewed_on ?
                <Button appearance="secondary" size="small" onClick={() => setEvidenceAction({ row, kind: "review" })}>Record review</Button> : null}
              {canPay && row.direct_release && Number(row.paid_amount) < Number(row.posted_amount) ?
                <Button appearance="secondary" size="small" onClick={() => setEvidenceAction({ row, kind: "payment" })}>Record Treasury evidence</Button> : null}
            </div> : null}
            {evidenceAction?.row.id === row.id ? <form className="grid gap-2 rounded-md border p-2 sm:grid-cols-2" onSubmit={recordEvidence}>
              <FormField label={evidenceAction.kind === "payment" ? "Receipt date" : evidenceAction.kind === "notice" ? "Delivery date" : "Review date"} required>
                <Input name="date" type="date" required />
              </FormField>
              <FormField label="Evidence reference" required><Input name="reference" maxLength={evidenceAction.kind === "payment" ? 120 : 300} required /></FormField>
              {evidenceAction.kind === "payment" ? <>
                <FormField label="Receipt amount" required><Input name="amount" type="number" min="0.01" step="0.01" defaultValue={evidenceAction.amount} readOnly={Boolean(evidenceAction.reversesId)} required /></FormField>
                {!evidenceAction.reversesId ? <FormField label="Payment outcome"><select className="rounded-md border bg-background p-2" name="outcome">
                  <option value="paid">Paid</option><option value="failed">Failed</option>
                </select></FormField> : null}
                <FormField label="Payment evidence" required><Input name="evidence" maxLength={300} required /></FormField>
              </> : null}
              <div className="flex gap-2">
                <Button type="submit" appearance="primary" disabled={busy !== null}>Save evidence</Button>
                <Button type="button" appearance="secondary" onClick={() => setEvidenceAction(null)}>Cancel</Button>
              </div>
            </form> : null}
          </li>)}
        </ul> : query.data ? <p className="text-sm text-muted-foreground">
          {rows.length ? "No wage adjustments match your filters." : "No wage adjustments for this period."}
        </p> : null}
      </div>
    </AppDrawer>
  )
}
