"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { adminRequest } from "@/lib/admin-api"
import { humanize, readToken, useSetupData } from "./payroll-setup/payroll-setup-kit"

const path = "/api/payroll/statutory-corrections/paye"
const selectClass = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
type Mode = "relief" | "transfer"
type Item = {
  id: number; prepared_by: number; status: string; authority_reference: string;
  relief_code?: string; evidence_reference?: string; currency?: string; amount?: string; maximum_per_payment?: string;
  jurisdiction?: string; tax_residency?: string; employment_tax_category?: string; effective_from?: string; effective_to?: string;
  period_name?: string; scheme_code?: string; method?: string;
  prior_totals?: { scheme_code: string; eligible_base?: string; employee_amount: string }[];
}

export function PayrollPayeInputs({ canPrepare, canApprove, membershipId }: {
  canPrepare: boolean; canApprove: boolean; membershipId?: number | null;
}) {
  const [employee, setEmployee] = React.useState("")
  const [search, setSearch] = React.useState("")
  const [mode, setMode] = React.useState<Mode>("relief")
  const [decision, setDecision] = React.useState<{ id: number; action: "APPROVE" | "REJECT" } | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")
  const searchValue = React.useDeferredValue(search)
  const query = new URLSearchParams({ search: searchValue, ...(employee && { employee_id: employee }) })
  const lookups = useSetupData((token) => adminRequest<{
    employees: { id: number; label: string }[]; periods: { id: number; label: string }[];
  }>(`${path}/inputs/options?${query}`, { token }), true, String(query))
  const inputs = useSetupData((token) => adminRequest<{ reliefs: Item[]; transfers: Item[] }>(
    `${path}/inputs?employee_id=${employee}`, { token },
  ), !!employee, employee)
  const rows = mode === "relief" ? inputs.data?.reliefs : inputs.data?.transfers

  async function save(event: React.FormEvent<HTMLFormElement>, review?: typeof decision) {
    event.preventDefault()
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    setBusy(true)
    setError("")
    try {
      await adminRequest(`${path}/${mode}${review ? `/${review.id}/decision` : ""}`, {
        method: "POST", token: readToken(),
        body: review ? { action: review.action, reason: values.reason } : {
          ...values, employee_id: Number(employee),
          ...(mode === "transfer" && { original_period_id: Number(values.original_period_id) }),
        },
      })
      form.reset()
      setDecision(null)
      await inputs.reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the PAYE review.")
    } finally {
      setBusy(false)
    }
  }

  return <div className="space-y-4">
    {(error || (employee && inputs.error) || lookups.error) && <p role="alert" className="text-sm text-destructive">{error || inputs.error || lookups.error}</p>}
    <FormField label="Find employee"><Input value={search} onChange={(event) => setSearch(event.target.value)} /></FormField>
    <FormField label="Employee" required><select aria-label="Employee" className={selectClass} disabled={busy} value={employee}
      onChange={(event) => { setEmployee(event.target.value); setDecision(null); setError("") }}>
      <option value="">Select employee</option>{lookups.data?.employees.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
    </select></FormField>
    {employee && <>
      <FormField label="PAYE input"><select aria-label="PAYE input" className={selectClass} value={mode} disabled={busy}
        onChange={(event) => { setMode(event.target.value as Mode); setDecision(null); setError("") }}>
        <option value="relief">Employee tax relief</option><option value="transfer">Branch transfer withholding</option>
      </select></FormField>
      {canPrepare && <form key={`${employee}:${mode}`} className="space-y-3 rounded-md border p-3" onSubmit={(event) => void save(event)}>
        {mode === "relief" ? <>
          <FormField label="Relief code" required><Input name="relief_code" pattern="[A-Z][A-Z0-9_-]*" maxLength={40} required /></FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Jurisdiction" required><select name="jurisdiction" aria-label="Jurisdiction" className={selectClass} required>
              <option value="TZ_MAINLAND">Tanzania Mainland</option><option value="TZ_ZANZIBAR">Zanzibar</option>
            </select></FormField>
            <FormField label="Tax residency" required><select name="tax_residency" aria-label="Tax residency" className={selectClass} required>
              <option value="RESIDENT">Resident</option><option value="NON_RESIDENT">Non-resident</option>
            </select></FormField>
            <FormField label="Employment category" required><select name="employment_tax_category" aria-label="Employment category" className={selectClass} required>
              <option value="PRIMARY_EMPLOYMENT">Primary employment</option><option value="SECONDARY_EMPLOYMENT">Secondary employment</option>
            </select></FormField>
            <FormField label="Payroll currency" required><Input name="currency" placeholder="TZS" pattern="[A-Z]{3}" required /></FormField>
            <FormField label="Relief per payment" required><Input name="amount" inputMode="decimal" required /></FormField>
            <FormField label="Maximum per payment" required><Input name="maximum_per_payment" inputMode="decimal" required /></FormField>
            <FormField label="Effective from" required><Input name="effective_from" type="date" required /></FormField>
            <FormField label="Effective to" required><Input name="effective_to" type="date" required /></FormField>
          </div>
          <FormField label="Employee eligibility evidence" required><Input name="evidence_reference" maxLength={300} required /></FormField>
        </> : <>
          <FormField label="Receiving payroll period" required><select name="original_period_id" aria-label="Receiving payroll period" className={selectClass} required>
            <option value="">Select unlocked period</option>{lookups.data?.periods.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select></FormField>
          <FormField label="Treatment of earlier withholding" required><select name="method" aria-label="Treatment of earlier withholding" className={selectClass} required>
            <option value="">Select approved treatment</option><option value="KEEP_SEPARATE">Keep earlier withholding separate</option>
            <option value="CARRY_FORWARD">Carry taxable income and withholding into the month-to-date calculation</option>
          </select></FormField>
        </>}
        <FormField label="Authority reference" required><Input name="authority_reference" maxLength={300} required /></FormField>
        <Button type="submit" disabled={busy || lookups.loading}>Send for approval</Button>
      </form>}
      {(inputs.loading ? [] : rows ?? []).map((row) => <section key={row.id} className="space-y-2 rounded-md border p-3 text-sm">
        <p className="font-medium">{mode === "relief" ? row.relief_code : `${row.period_name} · ${row.scheme_code}`} · {humanize(row.status)}</p>
        {mode === "relief" ? <>
          <p>{row.currency} {row.amount} · Limit {row.maximum_per_payment} per payment</p>
          <p>{row.jurisdiction} · {humanize(row.tax_residency ?? "")} · {humanize(row.employment_tax_category ?? "")}</p>
          <p>{row.effective_from} to {row.effective_to} · Evidence {row.evidence_reference}</p>
        </> : <>
          <p>{humanize(row.method ?? "")}</p>
          {row.prior_totals?.map((prior, index) => <p key={`${prior.scheme_code}-${index}`}>{prior.scheme_code} · Taxable {prior.eligible_base} · Withheld {prior.employee_amount}</p>)}
        </>}
        <p>Authority {row.authority_reference}</p>
        {canApprove && row.status === "DRAFT" && row.prepared_by !== membershipId && <div className="flex gap-2">
          <Button type="button" disabled={busy} onClick={() => setDecision({ id: row.id, action: "APPROVE" })}>Approve</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => setDecision({ id: row.id, action: "REJECT" })}>Reject</Button>
        </div>}
        {decision?.id === row.id && <form onSubmit={(event) => void save(event, decision)} className="space-y-2">
          <FormField label="Review reason" required><Input name="reason" maxLength={300} required /></FormField>
          <Button type="submit" disabled={busy}>Confirm {decision.action.toLowerCase()}</Button>
        </form>}
      </section>)}
      {inputs.loading && <p role="status" className="text-sm text-muted-foreground">Loading PAYE reviews…</p>}
    </>}
  </div>
}
