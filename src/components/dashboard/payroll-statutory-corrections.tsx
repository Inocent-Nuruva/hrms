"use client"

import * as React from "react"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { adminRequest } from "@/lib/admin-api"
import { readToken, useSetupData } from "./payroll-setup/payroll-setup-kit"

const path = "/api/payroll/statutory-corrections"
const selectClass = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm"

type Lookup = { id: number; label: string }
type Correction = {
  id: number; version: number; prepared_by: number; status: string; reason: string;
  employee_no: string; employee_name: string; original_period: string; currency: string;
  reference: string; authority_reference: string; jurisdiction: string; scheme_code: string;
  employee_difference: string; employer_difference: string;
  prior_employee: string; corrected_employee: string; prior_employer: string; corrected_employer: string;
  filing_reference: string | null; filed_on: string | null;
  reconciliation_reference: string | null; reconciled_on: string | null;
}

export function PayrollStatutoryCorrections({ canPrepare, canApprove, membershipId }: {
  canPrepare: boolean; canApprove: boolean; membershipId?: number | null
}) {
  const data = useSetupData((token) => adminRequest<Correction[]>(path, { token }))
  const [selected, setSelected] = React.useState<number | "new" | null>(null)
  const row = data.data?.find(({ id }) => id === selected)

  function saved() {
    setSelected(null)
    void data.reload()
  }

  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-semibold">Statutory corrections</h2>
      {canPrepare && <Button onClick={() => setSelected("new")}>New correction</Button>}
    </div>
    {data.error && <p role="alert" className="text-sm text-destructive">{data.error}</p>}
    {data.loading && <p role="status" className="text-sm">Loading statutory corrections…</p>}
    {data.data?.length === 0 && <p className="text-sm text-muted-foreground">No statutory corrections recorded.</p>}
    {data.data?.length ? <div className="overflow-x-auto rounded-lg border">
      <table className="w-full min-w-[46rem] text-left text-sm">
        <thead className="bg-muted/50"><tr>
          {["Reference", "Employee", "Original period", "Scheme", "Employee difference", "Employer difference", "Status"].map((label) =>
            <th scope="col" className="p-3 font-medium" key={label}>{label}</th>)}
        </tr></thead>
        <tbody>{data.data.map((item) => <tr key={item.id} className="border-t">
          <td className="p-3"><button className="font-medium text-primary hover:underline" onClick={() => setSelected(item.id)}>{item.reference}</button></td>
          <td className="p-3">{item.employee_name}<span className="block text-xs text-muted-foreground">{item.employee_no}</span></td>
          <td className="p-3">{item.original_period}</td>
          <td className="p-3">{item.scheme_code}</td>
          <td className="p-3 tabular-nums">{item.currency} {item.employee_difference}</td>
          <td className="p-3 tabular-nums">{item.currency} {item.employer_difference}</td>
          <td className="p-3 capitalize">{item.status.toLowerCase()}</td>
        </tr>)}</tbody>
      </table>
    </div> : null}
    {selected === "new" && <NewCorrection saved={saved} close={() => setSelected(null)} />}
    {row && <CorrectionDetails key={row.id} row={row} canApprove={canApprove && row.prepared_by !== membershipId}
      saved={saved} close={() => setSelected(null)} />}
  </section>
}

function NewCorrection({ saved, close }: { saved: () => void; close: () => void }) {
  const [employee, setEmployee] = React.useState("")
  const [search, setSearch] = React.useState("")
  const searchValue = React.useDeferredValue(search)
  const request = new URLSearchParams({ search: searchValue })
  if (employee) request.set("employee_id", employee)
  const options = useSetupData((token) => adminRequest<{
    employees: Lookup[]; periods: (Lookup & { historical: boolean })[];
  }>(`/api/payroll/arrears/options?${request}`, { token }), true, String(request))
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState("")

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    setSaving(true)
    setError("")
    try {
      await adminRequest(path, { token: readToken(), method: "POST", body: {
        ...Object.fromEntries(values), employee_id: Number(employee), original_period_id: Number(values.get("original_period_id")),
      } })
      saved()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the correction.")
    } finally {
      setSaving(false)
    }
  }

  return <AppDrawer open busy={saving} title="New statutory correction" onOpenChange={(open) => { if (!open) close() }}>
    <form onSubmit={submit} className="space-y-4">
      {(error || options.error) && <p role="alert" className="text-sm text-destructive">{error || options.error}</p>}
      <FormField label="Find employee"><Input value={search} onChange={(event) => setSearch(event.target.value)} /></FormField>
      <FormField label="Employee" required><select aria-label="Employee" value={employee} required className={selectClass}
        onChange={(event) => setEmployee(event.target.value)}>
        <option value="">Select employee</option>
        {options.data?.employees.map(({ id, label }) => <option value={id} key={id}>{label}</option>)}
      </select></FormField>
      <FormField label="Original payroll period" required>
        <select key={employee} aria-label="Original payroll period" name="original_period_id" required className={selectClass}>
          <option value="">Select closed payroll period</option>
          {options.data?.periods.filter((period) => period.historical).map(({ id, label }) => <option value={id} key={id}>{label}</option>)}
        </select>
      </FormField>
      <FormField label="Statutory scheme code" required><Input name="scheme_code" pattern="[A-Z][A-Z0-9_]{0,79}" required /></FormField>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="Corrected employee amount" required><Input name="corrected_employee" inputMode="decimal" pattern="[0-9]{1,16}([.][0-9]{1,2})?" required /></FormField>
        <FormField label="Corrected employer amount" required><Input name="corrected_employer" inputMode="decimal" pattern="[0-9]{1,16}([.][0-9]{1,2})?" required /></FormField>
      </div>
      <FormField label="Correction reference" required><Input name="reference" maxLength={100} required /></FormField>
      <FormField label="Authority reference" required><Input name="authority_reference" maxLength={300} required /></FormField>
      <FormField label="Reason" required><Input name="reason" maxLength={1000} required /></FormField>
      <Button type="submit" disabled={saving || options.loading || !employee}>Create draft</Button>
    </form>
  </AppDrawer>
}

function CorrectionDetails({ row, canApprove, saved, close }: {
  row: Correction; canApprove: boolean; saved: () => void; close: () => void
}) {
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState("")
  const actions = row.status === "DRAFT" ? ["APPROVE", "REJECT"] : row.status === "APPROVED" ? ["FILE"] : row.status === "FILED" ? ["RECONCILE"] : []

  async function decide(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const button = (event.nativeEvent as SubmitEvent).submitter
    if (!(button instanceof HTMLButtonElement) || !button.dataset.action) return
    const values = new FormData(event.currentTarget)
    setSaving(true)
    setError("")
    try {
      await adminRequest(`${path}/${row.id}/decision`, { method: "POST", token: readToken(), body: {
        ...Object.fromEntries(values), expected_version: row.version, action: button.dataset.action,
      } })
      saved()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the correction.")
    } finally {
      setSaving(false)
    }
  }

  return <AppDrawer open busy={saving} title={row.reference} description={`${row.employee_name} · ${row.original_period}`}
    onOpenChange={(open) => { if (!open) close() }}>
    <dl className="grid grid-cols-2 gap-4 pb-5 text-sm">
      {[["Jurisdiction", row.jurisdiction], ["Scheme", row.scheme_code], ["Authority reference", row.authority_reference],
        ["Original employee amount", `${row.currency} ${row.prior_employee}`], ["Corrected employee amount", `${row.currency} ${row.corrected_employee}`],
        ["Original employer amount", `${row.currency} ${row.prior_employer}`], ["Corrected employer amount", `${row.currency} ${row.corrected_employer}`],
        ["Filing", row.filing_reference && `${row.filed_on?.slice(0, 10)} · ${row.filing_reference}`],
        ["Reconciliation", row.reconciliation_reference && `${row.reconciled_on?.slice(0, 10)} · ${row.reconciliation_reference}`],
      ].filter(([, value]) => value).map(([label, value]) => <div key={label}>
        <dt className="text-muted-foreground">{label}</dt><dd>{value}</dd>
      </div>)}
    </dl>
    <p className="pb-4 text-sm">{row.reason}</p>
    {canApprove && actions.length > 0 && <form className="space-y-4" onSubmit={decide}>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {row.status !== "DRAFT" && <>
        <FormField label="Evidence reference" required><Input name="evidence_reference" maxLength={300} required /></FormField>
        <FormField label="Date" required><Input name="date" type="date" required /></FormField>
      </>}
      {row.status === "FILED" && <>
        <FormField label="Confirmed employee difference" required><Input name="employee_difference" inputMode="decimal" required /></FormField>
        <FormField label="Confirmed employer difference" required><Input name="employer_difference" inputMode="decimal" required /></FormField>
      </>}
      <FormField label="Reason" required><Input name="reason" maxLength={1000} required /></FormField>
      <div className="flex gap-2">{actions.map((action) => <Button type="submit" data-action={action} key={action} disabled={saving}
        variant={action === "REJECT" ? "outline" : "default"} className="capitalize">{action.toLowerCase()}</Button>)}</div>
    </form>}
  </AppDrawer>
}
