"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { adminRequest, downloadAdminBlob } from "@/lib/admin-api"
import { saveBlob } from "@/lib/contracts-api"
import { readToken } from "./payroll-setup/payroll-setup-kit"

const selectClass = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
const remittancesPath = "/api/payroll/deduction-remittances"

type Payable = {
  id: number
  payee_name: string
  payee_reference: string
  employee_no: string
  component_code: string
  currency: string
  amount: string
  outstanding: string
  remitted: string
  refunded: string
  collected: boolean
  due_date: string
}
type CashLine = { id: number; reference: string; paid_on: string; refund_id: number | null; reverses_id: number | null; reversed_by: number | null; amount: string; currency: string }
type Remittances = {
  payees: { component_code: string; payee_name: string; payee_reference: string; due_day: number }[]
  components: { code: string; name: string }[]
  payables: Payable[]
  journal: CashLine[]
}
type Controls = { aggregate_percent: string; protected_net: string; currency: string }

function formValues(event: React.FormEvent<HTMLFormElement>) {
  event.preventDefault()
  return Object.fromEntries(new FormData(event.currentTarget))
}

function PaymentEvidence() {
  return <>
    <FormField label="Payment date" required><Input name="paid_on" type="date" required /></FormField>
    <FormField label="Bank or receipt reference" required><Input name="reference" required maxLength={150} /></FormField>
    <FormField label="Payment evidence" required><Input name="evidence" required maxLength={500} /></FormField>
  </>
}

export function PayrollDeductionOperations({ canConfigure, canPay, canExport }: { canConfigure: boolean; canPay: boolean; canExport: boolean }) {
  const [open, setOpen] = React.useState(false)
  const [data, setData] = React.useState<Remittances | null>(null)
  const [controls, setControls] = React.useState<Controls | null>(null)
  const [message, setMessage] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [group, setGroup] = React.useState("")
  const [revision, reload] = React.useReducer((value: number) => value + 1, 0)
  React.useEffect(() => {
    const token = readToken()
    if (!open || !token) return
    const abort = new AbortController()
    const request = { token, signal: abort.signal }
    Promise.all([
      adminRequest<Remittances>(remittancesPath, request),
      adminRequest<Controls | null>("/api/payroll/deduction-controls", request),
    ]).then(([remittances, rules]) => {
      if (abort.signal.aborted) return
      setData(remittances)
      setControls(rules)
    }).catch((error: Error) => { if (!abort.signal.aborted) setMessage(error.message) })
    return () => abort.abort()
  }, [open, revision])

  async function save(path: string, body: Record<string, unknown>) {
    setBusy(true)
    setMessage("")
    try {
      await adminRequest(path, { token: readToken(), method: "POST", body })
      reload()
      setMessage("Saved.")
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save the deduction record.")
    } finally {
      setBusy(false)
    }
  }

  async function exportJournal() {
    const token = readToken()
    if (!token) return
    try {
      const { blob, filename } = await downloadAdminBlob(`${remittancesPath}.xlsx`, token, "deduction-remittances-and-refunds.xlsx")
      saveBlob(blob, filename)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not export the cash journal.")
    }
  }

  const groupKey = (p: Payable) => JSON.stringify([p.payee_reference, p.payee_name, p.currency])
  const outstanding = data?.payables.filter((p) => p.collected && Number(p.outstanding) > 0) ?? []
  const groups = new Map(outstanding.map((p) => [groupKey(p), `${p.payee_name} · ${p.payee_reference} · ${p.currency}`]))
  const payableRows = outstanding.filter((p) => groupKey(p) === group)
  const remittances = new Map(data?.journal.filter((item) => !item.refund_id && !item.reverses_id).map((item) => [item.id, item]) ?? [])

  return <details className="space-y-3 rounded-lg border bg-card p-4" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold">Limits, beneficiaries and remittances</summary>
    {message && <p role="status" className="text-sm">{message}</p>}
    {data && <>
      {canConfigure && <details>
        <summary className="cursor-pointer text-sm font-medium">Combined deduction limits</summary>
        <form className="my-3 grid max-w-lg gap-3 sm:grid-cols-2" key={`${controls?.aggregate_percent}:${controls?.protected_net}`} onSubmit={(event) => void save("/api/payroll/deduction-controls", formValues(event))}>
          <FormField label="Combined cap (% of cash gross)" required><Input name="aggregate_percent" type="number" min="0.0001" max="100" step="0.0001" required defaultValue={controls?.aggregate_percent} /></FormField>
          <FormField label={`Minimum take-home pay${controls?.currency ? ` (${controls.currency})` : ""}`} required><Input name="protected_net" type="number" min="0" step="0.01" required defaultValue={controls?.protected_net} /></FormField>
          <Button type="submit" variant="outline" disabled={busy}>Save limits</Button>
        </form>
      </details>}
      {canConfigure && <details>
        <summary className="cursor-pointer text-sm font-medium">Beneficiary mapping</summary>
        <form className="my-3 grid max-w-lg gap-3" onSubmit={(event) => {
          const values = formValues(event)
          void save("/api/payroll/deduction-payees", { ...values, due_day: Number(values.due_day) })
        }}>
          <FormField label="Deduction component" required>
            <select name="component_code" className={selectClass} required defaultValue=""><option value="">Choose a component mapped to a liability</option>{data.components.map((item) => <option key={item.code} value={item.code}>{item.name} ({item.code})</option>)}</select>
          </FormField>
          <FormField label="Beneficiary" required><Input name="payee_name" maxLength={150} required /></FormField>
          <FormField label="Beneficiary registration or account reference" required><Input name="payee_reference" maxLength={150} required /></FormField>
          <FormField label="Due day in the following month" required><Input name="due_day" type="number" min="1" max="31" step="1" required /></FormField>
          <Button type="submit" variant="outline" disabled={busy}>Save beneficiary</Button>
        </form>
        {data.payees.map((p) => <p key={p.component_code} className="text-sm">{p.component_code} · {p.payee_name} · {p.payee_reference} · Due day {p.due_day}</p>)}
      </details>}
      {canExport && <Button type="button" variant="outline" onClick={() => void exportJournal()}>Export balances and cash journal</Button>}
      <div className="overflow-x-auto">
        {data.payables.length > 0 && <table className="min-w-full text-left text-sm">
          <thead><tr>{["Beneficiary", "Employee", "Component", "Due", "Withheld", "Remitted", "Refunded", "Outstanding", "Status"].map((title) => <th key={title} className="p-2">{title}</th>)}</tr></thead>
          <tbody>{data.payables.map((p) => <tr key={p.id} className="border-t">{[p.payee_name, p.employee_no, p.component_code, p.due_date, `${p.currency} ${p.amount}`, p.remitted, p.refunded, p.outstanding, !p.collected ? "Awaiting salary payment" : Number(p.outstanding) ? "Due" : "Reconciled"].map((value, index) => <td className="p-2" key={index}>{value}</td>)}</tr>)}</tbody>
        </table>}
      </div>
      {canPay && groups.size > 0 && <details>
        <summary className="cursor-pointer text-sm font-medium">Record beneficiary payment</summary>
        <div className="my-3 max-w-lg space-y-3">
          <FormField label="Beneficiary"><select className={selectClass} value={group} onChange={(event) => setGroup(event.target.value)}><option value="">Choose a beneficiary</option>{[...groups].map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></FormField>
          {payableRows.length > 0 && <form key={group} className="space-y-3" onSubmit={(event) => {
            event.preventDefault()
            const values = new FormData(event.currentTarget)
            const items = values.getAll("payable").map((id) => ({ payable_id: Number(id), amount: String(values.get(`amount-${id}`) ?? "") }))
            if (!items.length) { setMessage("Select at least one withheld amount."); return }
            void save(remittancesPath, { paid_on: values.get("paid_on"), reference: values.get("reference"), evidence: values.get("evidence"), items })
          }}>
            {payableRows.map((p) => <div key={p.id} className="flex items-center gap-2">
              <label className="flex grow items-center gap-2 text-sm"><input type="checkbox" name="payable" value={p.id} />{p.employee_no} · {p.component_code}</label>
              <Input aria-label={`Amount for ${p.employee_no} ${p.component_code}`} className="w-32" name={`amount-${p.id}`} type="number" min="0.01" max={p.outstanding} step="0.01" defaultValue={p.outstanding} />
            </div>)}
            <PaymentEvidence />
            <Button type="submit" disabled={busy}>Record remittance</Button>
          </form>}
        </div>
      </details>}
      {canPay && remittances.size > 0 && <details>
        <summary className="cursor-pointer text-sm font-medium">Remittance history</summary>
        {[...remittances.values()].map((row) => <div key={row.id} className="my-3 rounded-md border p-3 text-sm">
          <p>{row.reference} · {row.paid_on} · {row.reversed_by ? "Reversed" : "Recorded"}</p>
          {!row.reversed_by && <details><summary className="cursor-pointer text-primary">Record a reversal</summary>
            <form className="my-2 max-w-lg space-y-2" onSubmit={(event) => void save(`${remittancesPath}/${row.id}/reversal`, formValues(event))}>
              <PaymentEvidence /><Button type="submit" variant="outline" disabled={busy}>Record reversal</Button>
            </form>
          </details>}
        </div>)}
      </details>}
    </>}
  </details>
}

type ObligationSource = { source_key: string; source_type: string; component_code: string; reference: string | null; obligation_reference: string | null; collecting_source: boolean }
type TransferCase = { id: number; version: number; status: string }
type PolicyChoice = { id: number; name: string; status: string }

export function CaseDeductionOperations({ record, employeeId, categories, canAdjust, onSaved }: {
  record?: TransferCase; employeeId: number; categories: PolicyChoice[]; canAdjust: boolean; onSaved: () => void;
}) {
  const [panel, setPanel] = React.useState<"sources" | "transfer" | null>(null)
  const [sources, setSources] = React.useState<ObligationSource[]>([])
  const [periods, setPeriods] = React.useState<{ id: number; label: string }[]>([])
  const [outstanding, setOutstanding] = React.useState("")
  const [feedback, setFeedback] = React.useState("")
  const [working, setWorking] = React.useState(false)
  const casePath = `/api/payroll/employee-deductions/${record?.id}`
  const obligationPath = "/api/payroll/deduction-obligations"

  async function open(next: "sources" | "transfer") {
    setPanel(next === panel ? null : next)
    if (next === panel) return
    setFeedback("")
    setWorking(true)
    const token = readToken()
    try {
      if (next === "sources") setSources(await adminRequest<ObligationSource[]>(`${obligationPath}/${employeeId}`, { token }))
      else if (record) {
        const options = await adminRequest<{ periods: { id: number; label: string }[]; outstanding: string }>(`${casePath}/transfer-options`, { token })
        setPeriods(options.periods)
        setOutstanding(options.outstanding)
      }
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Could not load the deduction records.")
    } finally {
      setWorking(false)
    }
  }

  async function save(path: string, body: Record<string, unknown>) {
    setWorking(true)
    setFeedback("")
    try {
      await adminRequest(path, { token: readToken(), method: "POST", body })
      setPanel(null)
      onSaved()
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Could not save the deduction records.")
    } finally {
      setWorking(false)
    }
  }

  return <section className="space-y-3">
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" disabled={working} onClick={() => void open("sources")}>Review related deductions</Button>
      {canAdjust && record && ["APPROVED", "SUSPENDED"].includes(record.status) && <Button size="sm" variant="outline" disabled={working} onClick={() => void open("transfer")}>Transfer outstanding balance</Button>}
    </div>
    {feedback && <p role="status" className="text-sm">{feedback}</p>}
    {panel === "sources" && <form className="space-y-2 rounded-md border p-3" onSubmit={(event) => {
      event.preventDefault()
      const data = new FormData(event.currentTarget)
      const selections = new Set(data.getAll("source"))
      const selected = sources.filter((item) => selections.has(`${item.source_type}:${item.source_key}`))
      const owner = selected.find((item) => `${item.source_type}:${item.source_key}` === data.get("owner"))
      if (!owner) { setFeedback("Select the related records and choose one of them as the collecting source."); return }
      void save(obligationPath, { employee_id: employeeId, obligation_reference: data.get("obligation_reference"),
        owner: { source_type: owner.source_type, source_key: owner.source_key }, sources: selected.map(({ source_type, source_key }) => ({ source_type, source_key })) })
    }}>
      <p className="text-sm">Link records for the same debt using its verified reference. Resolve overlapping collections in their source workflows.</p>
      {sources.map((item) => <label key={`${item.source_type}:${item.source_key}`} className="flex gap-2 text-sm">
        {canAdjust && <input type="checkbox" name="source" value={`${item.source_type}:${item.source_key}`} />}
        {item.source_type.replaceAll("_", " ")} · {item.component_code} · {item.obligation_reference ?? "Reference required"}{item.collecting_source ? " · Collecting source" : ""}
      </label>)}
      {canAdjust && sources.length > 0 && <>
        <FormField label="Verified obligation reference" required><Input name="obligation_reference" required maxLength={150} /></FormField>
        <FormField label="Collecting source" required><select name="owner" className={selectClass} required defaultValue=""><option value="">Choose one of the selected records</option>
          {sources.map((item) => <option key={`${item.source_type}:${item.source_key}`} value={`${item.source_type}:${item.source_key}`}>{item.source_type} · {item.component_code} · {item.reference ?? item.source_key}</option>)}</select></FormField>
        <Button size="sm" type="submit" disabled={working}>Link selected records</Button>
      </>}
    </form>}
    {panel === "transfer" && record && <form className="space-y-3 rounded-md border p-3" onSubmit={(event) => {
      const values = formValues(event)
      void save(`${casePath}/transfer`, { ...values, expected_version: record.version, category_id: Number(values.category_id), period_id: Number(values.period_id) })
    }}>
      <FormField label="Target payroll period" required><select name="period_id" className={selectClass} required defaultValue=""><option value="">Choose a calendar and period</option>{periods.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></FormField>
      <FormField label="Approved policy" required><select name="category_id" className={selectClass} required defaultValue=""><option value="">Choose an approved policy</option>{categories.filter((item) => item.status === "APPROVED").map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></FormField>
      <FormField label="New installment" required hint={`Unallocated balance ${outstanding}`}><Input name="installment_amount" type="number" step="0.01" min="0.01" max={outstanding || undefined} required /></FormField>
      <FormField label="Transfer reason" required><Input name="reason" required maxLength={1000} /></FormField>
      <Button size="sm" type="submit" disabled={working}>Transfer balance</Button>
    </form>}
  </section>
}

export function EmployeeObligationReview({ canAdjust }: { canAdjust: boolean }) {
  const [search, setSearch] = React.useState("")
  const [employees, setEmployees] = React.useState<{ id: number; label: string }[]>([])
  const [employee, setEmployee] = React.useState<number | null>(null)
  const [feedback, setFeedback] = React.useState("")

  async function find(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFeedback("")
    setEmployee(null)
    try {
      const options = await adminRequest<{ id: number; label: string }[]>(`/api/payroll/deduction-obligations/employees?${new URLSearchParams({ search })}`, { token: readToken() })
      setEmployees(options)
      if (options.length === 0) setFeedback("No matching employees.")
      if (options.length === 1) setEmployee(options[0].id)
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Could not find employees.")
    }
  }

  return <details className="space-y-3 rounded-lg border bg-card p-4">
    <summary className="cursor-pointer font-semibold">Review employee obligations</summary>
    <form className="flex max-w-lg items-end gap-2" onSubmit={(event) => void find(event)}>
      <FormField label="Employee name or payroll number" required><Input value={search} onChange={(event) => setSearch(event.target.value)} required /></FormField>
      <Button type="submit" variant="outline">Find</Button>
    </form>
    {feedback && <p role="status" className="text-sm">{feedback}</p>}
    {employees.length > 1 && <FormField label="Employee"><select value={employee ?? ""} className={selectClass} onChange={(event) => setEmployee(Number(event.target.value) || null)}>
      <option value="">Choose an employee</option>{employees.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
    </select></FormField>}
    {employee != null && <CaseDeductionOperations key={employee} employeeId={employee} categories={[]} canAdjust={canAdjust} onSaved={() => setFeedback("Obligation links saved.")} />}
  </details>
}
