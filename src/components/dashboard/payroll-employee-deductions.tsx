"use client"

import * as React from "react"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { fluentPrompt } from "@/components/ui/fluent-dialog-service"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { readToken } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { adminRequest, downloadAdminBlob } from "@/lib/admin-api"
import { canPerformPermission } from "@/lib/dashboard-permissions"

type DeductionCategory = {
  id: number
  version: number
  code: string
  name: string
  status: string
  component_code: string
  effective_from: string
  effective_to: string | null
  authority_reference: string
  requires_document: boolean
  requires_consent: boolean
}

type DeductionCase = {
  id: number
  version: number
  employee_name: string
  employee_no: string
  category_name: string
  reference: string
  amount: string
  reserved: string
  collected: string
  outstanding: string
  currency: string
  status: string
}

type Lookup = { id: number; label: string }
type Options = { employees: Lookup[]; periods: Lookup[] }
type Refund = { id: number; version: number; status: string; amount: string; reason: string; reference: string | null }
type History = {
  reason: string
  evidence_id: number | null
  consent_id: number | null
  allocations: { run_id: number | null; settlement_id: number | null; period: string; amount: string; collected: boolean }[]
  refunds: Refund[]
  events: { id: number; action: string; createdAt: string; summary: { reason?: string } | null }[]
}

const categoriesPath = "/api/payroll/deduction-categories"
const casesPath = "/api/payroll/employee-deductions"
const selectClass = "h-9 rounded-md border border-input bg-background px-3 text-sm"

const policyFields = [
  { name: "code", label: "Category code" },
  { name: "name", label: "Category name" },
  { name: "component_code", label: "Payroll component code" },
  { name: "authority_reference", label: "Approved legal authority reference" },
  { name: "description", label: "Description" },
  { name: "effective_from", label: "Effective from", type: "date" },
  { name: "effective_to", label: "Effective through", type: "date", optional: true },
  { name: "period_maximum", label: "Category maximum per period", type: "number", step: "0.01" },
  { name: "aggregate_percent", label: "Aggregate limit as % of gross cash pay", type: "number", step: "0.0001", max: 100 },
  { name: "protected_net", label: "Protected net pay", type: "number", step: "0.01" },
  { name: "priority", label: "Priority", type: "number", step: "1" },
  { name: "challenge_days", label: "Employee review period in days", type: "number", step: "1", max: 90, optional: true },
] as const

export function EmployeeDeductionsView() {
  const actor = useDashboardActor()
  return <EmployeeDeductionsViewContent key={actor.version} actor={actor} />
}

function EmployeeDeductionsViewContent({ actor }: { actor: ReturnType<typeof useDashboardActor> }) {
  const can = (action: string) => actor.ready && canPerformPermission(actor.permissionLabels, `payroll:deductions-${action}`)
  const canRead = can("read")
  const canPrepare = can("prepare")
  const canApprove = can("approve")
  const canAdjust = can("adjust")
  const canExport = canPerformPermission(actor.permissionLabels, "payroll:runs-export")
  const canPay = canPerformPermission(actor.permissionLabels, "payroll:payments-confirm")
  const [categories, setCategories] = React.useState<DeductionCategory[]>([])
  const [cases, setCases] = React.useState<DeductionCase[]>([])
  const [options, setOptions] = React.useState<Options>({ employees: [], periods: [] })
  const [search, setSearch] = React.useState("")
  const [page, setPage] = React.useState(1)
  const [revision, reload] = React.useReducer((value: number) => value + 1, 0)
  const [drawer, setDrawer] = React.useState<"policy" | "case" | null>(null)
  const [percentage, setPercentage] = React.useState(false)
  const [categoryId, setCategoryId] = React.useState("")
  const [filter, setFilter] = React.useState("")
  const [loading, setLoading] = React.useState(true)
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState("")
  const [drawerError, setDrawerError] = React.useState("")
  const [focusedCase, setFocusedCase] = React.useState<DeductionCase | null>(null)
  const [history, setHistory] = React.useState<History | null>(null)
  const [historyError, setHistoryError] = React.useState("")

  React.useEffect(() => {
    if (!canRead) return
    let current = true
    void Promise.all([
      adminRequest<DeductionCategory[]>(categoriesPath, { token: readToken() }),
      adminRequest<DeductionCase[]>(`${casesPath}?${new URLSearchParams({ page: String(page), status: filter })}`, { token: readToken() }),
    ]).then(([policies, records]) => {
      if (current) {
        setCategories(policies)
        setCases(records)
        setError("")
      }
    }).catch((err: unknown) => {
      if (current) setError(err instanceof Error ? err.message : "Could not load employee deductions.")
    }).finally(() => {
      if (current) setLoading(false)
    })
    return () => { current = false }
  }, [canRead, actor.version, page, revision, filter])

  React.useEffect(() => {
    if (drawer !== "case" || !canPrepare) return
    let current = true
    void adminRequest<Options>(`${casesPath}/options?search=${encodeURIComponent(search)}`, { token: readToken() })
      .then((result) => { if (current) setOptions(result) })
      .catch((err: unknown) => {
        if (current) setDrawerError(err instanceof Error ? err.message : "Could not load employees and periods.")
      })
    return () => { current = false }
  }, [drawer, canPrepare, search])

  const selectedCategory = categories.find((row) => String(row.id) === categoryId)

  React.useEffect(() => {
    if (!focusedCase || !canRead) return
    const controller = new AbortController()
    void adminRequest<History>(`${casesPath}/${focusedCase.id}/history`, {
      signal: controller.signal, token: readToken(),
    }).then((result) => {
      if (!controller.signal.aborted) setHistory(result)
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) setHistoryError(err instanceof Error ? err.message : "Could not load deduction history.")
    })
    return () => controller.abort()
  }, [canRead, focusedCase, revision])

  function open(kind: "policy" | "case") {
    setDrawerError("")
    setSearch("")
    setCategoryId("")
    setPercentage(false)
    setDrawer(kind)
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!drawer || !canPrepare) return
    const fields = new FormData(event.currentTarget)
    const value = (key: string) => String(fields.get(key) ?? "").trim()
    const optional = (key: string) => value(key) || undefined
    const optionalId = (key: string) => optional(key) ? Number(value(key)) : undefined
    const body = drawer === "policy" ? {
      code: value("code").toUpperCase(),
      name: value("name"),
      description: value("description"),
      component_code: value("component_code").toUpperCase(),
      authority_reference: value("authority_reference"),
      effective_from: value("effective_from"),
      effective_to: optional("effective_to"),
      calculation: percentage ? "PERCENTAGE" : "FIXED",
      percentage: optional("percentage"),
      period_maximum: value("period_maximum"),
      aggregate_percent: value("aggregate_percent"),
      protected_net: value("protected_net"),
      priority: Number(value("priority")),
      requires_document: fields.has("requires_document"),
      requires_consent: fields.has("requires_consent"),
      legal_basis: value("legal_basis"),
      requires_acknowledgment: fields.has("requires_acknowledgment"),
      challenge_days: Number(value("challenge_days")),
      carry_forward: fields.has("carry_forward"),
    } : {
      employee_id: Number(value("employee_id")),
      category_id: Number(categoryId),
      initial_period_id: Number(value("initial_period_id")),
      reference: value("reference"),
      reason: value("reason"),
      currency: value("currency").toUpperCase(),
      amount: value("amount"),
      installment_amount: optional("installment_amount"),
      evidence_id: optionalId("evidence_id"),
      consent_id: optionalId("consent_id"),
    }
    setSaving(true)
    setDrawerError("")
    try {
      await adminRequest(drawer === "policy" ? categoriesPath : casesPath, { token: readToken(), method: "POST", body })
      setDrawer(null)
      reload()
    } catch (err) {
      setDrawerError(err instanceof Error ? err.message : "Could not save the record.")
    } finally {
      setSaving(false)
    }
  }

  async function decide(path: string, action: string, version: number) {
    const reason = await fluentPrompt(`${action[0].toUpperCase()}${action.slice(1)} reason`, "")
    if (!reason?.trim()) return
    setSaving(true)
    setError("")
    try {
      await adminRequest(path, { token: readToken(), method: "POST", body: { expected_version: version, reason: reason.trim() } })
      reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not apply the decision.")
    } finally {
      setSaving(false)
    }
  }

  async function exportRegister() {
    const token = readToken()
    if (!token) return
    try {
      await downloadAdminBlob(`${casesPath}.xlsx?${new URLSearchParams({ status: filter })}`, token, "employee-deductions.xlsx")
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Could not download the deductions register.")
    }
  }

  async function saveRefund(path: string, body: Record<string, unknown>) {
    if (!focusedCase) return
    setSaving(true)
    setHistoryError("")
    try {
      await adminRequest(`${casesPath}/${focusedCase.id}/refunds${path}`, { method: "POST", token: readToken(), body })
      reload()
    } catch (cause: unknown) {
      setHistoryError(cause instanceof Error ? cause.message : "Could not record the deduction refund.")
    } finally {
      setSaving(false)
    }
  }

  async function reviewRefund(refund: Refund, action: "approve" | "reject") {
    const reason = await fluentPrompt("Refund decision reason", "")
    if (reason?.trim()) await saveRefund(`/${refund.id}/${action}`, { expected_version: refund.version, reason: reason.trim() })
  }

  if (!actor.ready || !canRead) return null

  return (
    <div className="space-y-4 p-4 md:p-6">
      <header>
        <h1 className="text-xl font-semibold">Employee deductions</h1>
      </header>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <section className="space-y-3 rounded-lg border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Deduction cases</h2>
          <div className="flex flex-wrap gap-2">
            <select aria-label="Filter by status" className={selectClass} value={filter} onChange={(event) => {
              setLoading(true)
              setPage(1)
              setFilter(event.target.value)
            }}>
              <option value="">All statuses</option>
              {["DRAFT", "SUBMITTED", "APPROVED", "SUSPENDED", "DISPUTED", "REJECTED", "CANCELLED", "WAIVED"].map((status) => <option key={status}>{status}</option>)}
            </select>
            {canPrepare ? <Button onClick={() => open("case")}>New deduction</Button> : null}
            {canExport ? <Button variant="outline" onClick={() => void exportRegister()}>Export Excel</Button> : null}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b text-muted-foreground"><tr>
              {["Employee", "Category", "Reference", "Amount", "Reserved", "Collected", "Outstanding", "Status", "Actions"].map((label) => <th key={label} className="p-2 font-medium">{label}</th>)}
            </tr></thead>
            <tbody>
              {cases.map((row) => {
                const actions = [
                  ...(canPrepare && row.status === "DRAFT" ? ["submit", "cancel"] : []),
                  ...(canPrepare && row.status === "SUBMITTED" ? ["cancel"] : []),
                  ...(canApprove && row.status === "SUBMITTED" ? ["approve", "reject"] : []),
                  ...(canApprove && row.status === "APPROVED" ? ["suspend"] : []),
                  ...(canApprove && row.status === "SUSPENDED" ? ["resume"] : []),
                  ...(canApprove && row.status === "DISPUTED" ? ["resume", "reject"] : []),
                  ...(canAdjust && ["APPROVED", "SUSPENDED", "DISPUTED"].includes(row.status) ? ["waive"] : []),
                ]
                return (
                  <tr key={row.id} className="border-b">
                    <td className="p-2">{row.employee_name}<span className="block text-xs text-muted-foreground">{row.employee_no}</span></td>
                    <td className="p-2">{row.category_name}</td>
                    <td className="p-2">
                      <button type="button" className="font-medium text-primary underline-offset-4 hover:underline" onClick={() => {
                        setHistory(null)
                        setHistoryError("")
                        setFocusedCase(row)
                      }}>{row.reference}</button>
                    </td>
                    {[row.amount, row.reserved, row.collected, row.outstanding].map((amount, index) => <td key={index} className="whitespace-nowrap p-2 tabular-nums">{row.currency} {amount}</td>)}
                    <td className="p-2">{row.status}</td>
                    <td className="p-2">{actions.map((action) => <Button key={action} disabled={saving} variant="ghost" size="sm" className="capitalize" onClick={() => void decide(`${casesPath}/${row.id}/actions/${action}`, action, row.version)}>{action}</Button>)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {loading || cases.length === 0 ? <p className="text-sm text-muted-foreground">{loading ? "Loading deductions…" : "No matching deductions."}</p> : null}
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="outline" disabled={page === 1 || loading} onClick={() => { setLoading(true); setPage(page - 1) }}>Previous</Button>
          <Button size="sm" variant="outline" disabled={cases.length < 50 || loading} onClick={() => { setLoading(true); setPage(page + 1) }}>Next</Button>
        </div>
      </section>
      <section className="space-y-3 rounded-lg border bg-card p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold">Category policies</h2>
          {canPrepare ? <Button variant="outline" onClick={() => open("policy")}>New policy</Button> : null}
        </div>
        {categories.length ? <ul className="divide-y">{categories.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
            <div><p className="font-medium">{row.name} · {row.code}</p><p className="text-muted-foreground">{row.component_code} · {row.effective_from.slice(0, 10)}{row.effective_to ? ` to ${row.effective_to.slice(0, 10)}` : ""} · {row.status}</p></div>
            {canApprove && row.status === "DRAFT" ? <Button variant="outline" size="sm" disabled={saving} onClick={() => void decide(`${categoriesPath}/${row.id}/approve`, "approve", row.version)}>Approve</Button> : null}
            {canApprove && row.status === "APPROVED" ? <Button variant="outline" size="sm" disabled={saving} onClick={() => void decide(`${categoriesPath}/${row.id}/retire`, "retire", row.version)}>Retire</Button> : null}
          </li>
        ))}</ul> : <p className="text-sm text-muted-foreground">No category policies.</p>}
      </section>
      <AppDrawer open={drawer !== null} onOpenChange={(isOpen) => { if (!isOpen) setDrawer(null) }} title={drawer === "policy" ? "New deduction policy" : "New deduction case"} busy={saving} footer={<Button type="submit" form="deduction-draft" disabled={saving}>Save draft</Button>}>
        {drawerError ? <p role="alert" className="mb-3 text-sm text-destructive">{drawerError}</p> : null}
        <form id="deduction-draft" onSubmit={save} className="grid gap-4 sm:grid-cols-2" key={drawer}>
          {drawer === "policy" ? <>
            {policyFields.map((field) => (
              <FormField key={field.name} label={field.label} required={!("optional" in field)}>
                <Input name={field.name} type={"type" in field ? field.type : "text"} required={!("optional" in field)} step={"step" in field ? field.step : undefined} max={"max" in field ? field.max : undefined} />
              </FormField>
            ))}
            <FormField label="Calculation">
              <select className={selectClass} value={percentage ? "PERCENTAGE" : "FIXED"} onChange={(event) => setPercentage(event.target.value === "PERCENTAGE")}>
                <option value="FIXED">Fixed</option><option value="PERCENTAGE">Percentage of gross cash pay</option>
              </select>
            </FormField>
            {percentage ? <FormField label="Percentage" required><Input name="percentage" type="number" step="0.0001" min="0.0001" max="100" required /></FormField> : null}
            <FormField label="Legal basis" required>
              <select name="legal_basis" className={selectClass}>
                <option value="WRITTEN_AUTHORITY">Written legal or collective authority</option>
                <option value="WRITTEN_DEBT">Written debt agreement</option>
                <option value="LOSS_DAMAGE">Loss or damage under section 29</option>
              </select>
            </FormField>
            <label className="flex gap-2 text-sm"><input type="checkbox" name="requires_document" defaultChecked /> Require verified supporting evidence</label>
            <label className="flex gap-2 text-sm"><input type="checkbox" name="requires_consent" defaultChecked /> Require written consent</label>
            <label className="flex gap-2 text-sm"><input type="checkbox" name="requires_acknowledgment" /> Require employee acknowledgment</label>
            <label className="flex gap-2 text-sm"><input type="checkbox" name="carry_forward" /> Permit carry-forward</label>
          </> : <>
            <FormField label="Find employee"><Input value={search} onChange={(event) => setSearch(event.target.value)} /></FormField>
            <FormField label="Employee" required><select name="employee_id" className={selectClass} required><option value="">Choose employee</option>{options.employees.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select></FormField>
            <FormField label="Category" required><select className={selectClass} value={categoryId} onChange={(event) => setCategoryId(event.target.value)} required><option value="">Choose approved policy</option>{categories.filter((row) => row.status === "APPROVED").map((row) => <option key={row.id} value={row.id}>{row.name} · {row.effective_from.slice(0, 10)}</option>)}</select></FormField>
            <FormField label="First payroll period" required><select name="initial_period_id" className={selectClass} required><option value="">Choose payroll period</option>{options.periods.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select></FormField>
            <FormField label="Debt or incident reference" required><Input name="reference" required maxLength={100} /></FormField>
            <FormField label="Reason" required><Input name="reason" required maxLength={2000} /></FormField>
            <FormField label="Currency" required><Input name="currency" required maxLength={3} /></FormField>
            <FormField label="Authorized amount" required><Input name="amount" type="number" step="0.01" min="0.01" required /></FormField>
            <FormField label="Installment amount"><Input name="installment_amount" type="number" step="0.01" min="0.01" /></FormField>
            <FormField label="Verified evidence document ID" required={selectedCategory?.requires_document}><Input name="evidence_id" type="number" min="1" required={selectedCategory?.requires_document} /></FormField>
            <FormField label="Written consent document ID" required={selectedCategory?.requires_consent}><Input name="consent_id" type="number" min="1" required={selectedCategory?.requires_consent} /></FormField>
          </>}
        </form>
      </AppDrawer>
      <AppDrawer open={focusedCase !== null} onOpenChange={(isOpen) => { if (!isOpen) setFocusedCase(null) }} title={focusedCase?.reference ?? "Deduction history"}>
        {historyError ? <p role="alert" className="text-sm text-destructive">{historyError}</p> : null}
        {!history && !historyError ? <p className="text-sm text-muted-foreground">Loading history…</p> : null}
        {history ? <div className="space-y-5 text-sm">
          <section className="space-y-2">
            <h3 className="font-semibold">{focusedCase?.category_name}</h3>
            <p>{history.reason}</p>
            {history.evidence_id ? <p>Verified evidence document {history.evidence_id}</p> : null}
            {history.consent_id ? <p>Written consent document {history.consent_id}</p> : null}
          </section>
          <section className="space-y-2">
            <h3 className="font-semibold">Payroll allocations</h3>
            {history.allocations.length ? <ul className="space-y-1">{history.allocations.map((row) => (
              <li key={row.run_id ? `run-${row.run_id}` : `exit-${row.settlement_id}`}>{row.period} · {focusedCase?.currency} {row.amount} · {row.collected ? "Collected" : "Reserved"}</li>
            ))}</ul> : <p className="text-muted-foreground">No payroll allocations.</p>}
          </section>
          <section className="space-y-3">
            <h3 className="font-semibold">Deduction refunds</h3>
            {history.refunds.map((refund) => <article key={refund.id} className="space-y-2 rounded-md border p-3">
              <p>{focusedCase?.currency} {refund.amount} · {refund.status}{refund.reference ? ` · ${refund.reference}` : ""}</p>
              <p className="text-muted-foreground">{refund.reason}</p>
              {canApprove && refund.status === "SUBMITTED" ? <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={saving} onClick={() => void reviewRefund(refund, "approve")}>Approve refund</Button>
                <Button size="sm" variant="outline" disabled={saving} onClick={() => void reviewRefund(refund, "reject")}>Reject refund</Button>
              </div> : null}
              {canPay && refund.status === "APPROVED" ? <form className="grid gap-2" onSubmit={(event) => {
                event.preventDefault()
                const form = Object.fromEntries(new FormData(event.currentTarget))
                void saveRefund(`/${refund.id}/payment`, { ...form, expected_version: refund.version })
              }}>
                <FormField label="Refund payment date" required><Input name="paid_on" type="date" required /></FormField>
                <FormField label="Bank reference" required><Input name="reference" required maxLength={150} /></FormField>
                <FormField label="Payment evidence" required><Input name="evidence" required maxLength={500} /></FormField>
                <Button size="sm" type="submit" disabled={saving}>Verify refund payment</Button>
              </form> : null}
            </article>)}
            {canAdjust && history.allocations.some((item) => item.collected) && !history.refunds.some((refund) => ["SUBMITTED", "APPROVED"].includes(refund.status)) ?
              <form className="space-y-2 rounded-md border p-3" onSubmit={(event) => {
                event.preventDefault()
                const values = new FormData(event.currentTarget)
                const [kind, sourceId] = String(values.get("source")).split(":")
                void saveRefund("", { [kind]: Number(sourceId), amount: values.get("amount"), reason: values.get("reason") })
              }}>
                <FormField label="Original collection" required><select name="source" className={selectClass} required>
                  {history.allocations.filter((item) => item.collected).map((item) => {
                    const key = item.run_id ? `run_id:${item.run_id}` : `settlement_id:${item.settlement_id}`
                    return <option key={key} value={key}>{item.period} · {focusedCase?.currency} {item.amount}</option>
                  })}
                </select></FormField>
                <FormField label="Refund amount" required><Input name="amount" type="number" min="0.01" step="0.01" required /></FormField>
                <FormField label="Refund and waiver reason" required><Input name="reason" required maxLength={300} /></FormField>
                <Button size="sm" type="submit" disabled={saving}>Submit refund</Button>
              </form> : null}
          </section>
          <section className="space-y-2">
            <h3 className="font-semibold">Approval history</h3>
            <ul className="space-y-2">{history.events.map((event) => (
              <li key={event.id}><p className="capitalize">{event.action.split(".").at(-1)} · {new Date(event.createdAt).toLocaleDateString("en-GB", { timeZone: "Africa/Dar_es_Salaam" })}</p>
                {event.summary?.reason ? <p className="text-muted-foreground">{event.summary.reason}</p> : null}</li>
            ))}</ul>
          </section>
        </div> : null}
      </AppDrawer>
    </div>
  )
}
