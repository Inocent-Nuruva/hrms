"use client"

import * as React from "react"
import Link from "next/link"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { fluentPrompt } from "@/components/ui/fluent-dialog-service"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { readToken } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { adminRequest, downloadAdminBlob } from "@/lib/admin-api"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { saveBlob } from "@/lib/contracts-api"
import { PayrollAdjustmentScheduleEditor } from "./payroll-adjustment-schedule-editor"
import { PayrollDocumentField, type PayrollDocument } from "./payroll-document-field"
import { CaseDeductionOperations, EmployeeObligationReview, PayrollDeductionOperations } from "./payroll-deduction-operations"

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
  legal_basis?: string
  pre_tax_authority?: string | null
}

type DeductionCase = {
  id: number
  version: number
  employee_id: number
  category_id: number
  consent_requested_on?: string | null
  proposed_overpayment: string | null
  confirmed_source_net?: string | null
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
  settlement_status?: string
}

type Lookup = { id: number; label: string }
type DocumentKind = "EVIDENCE" | "CONSENT"
type Options = {
  employees: Lookup[]
  periods: Lookup[]
  currency: string | null
  components: { code: string; name: string }[]
  documents: PayrollDocument[]
}
const noOptions: Options = { employees: [], periods: [], currency: null, components: [], documents: [] }
type Refund = { id: number; version: number; status: string; amount: string; reason: string; reference: string | null }
type History = {
  reason: string
  loss_review?: { actual_loss: string; findings: string; calculation: string } | null
  transfers?: { id: number; effective_from: string; installment_amount: string; reason: string; category: string; period: string }[]
  evidence_id: number | null
  consent_id: number | null
  documents: (PayrollDocument & { kind: DocumentKind; uploaded_by: number | null })[]
  allocations: { run_id: number | null; settlement_id: number | null; period: string; amount: string; collected: boolean }[]
  refunds: Refund[]
  repayments: { id: number; amount: string; reference: string; paid_on: string; reverses_id: number | null }[]
  schedule: { id: number; items: { period_id: number; period: string; amount: string }[] } | null
  events: { id: number; action: string; createdAt: string; summary: { reason?: string } | null }[]
}

const categoriesPath = "/api/payroll/deduction-categories"
const casesPath = "/api/payroll/employee-deductions"
const selectClass = "h-9 rounded-md border border-input bg-background px-3 text-sm"

function LossReviewFields() {
  return <>
    <FormField label="Actual verified loss" required><Input name="actual_loss" type="number" min="0.01" step="0.01" required /></FormField>
    <FormField label="Findings on employee fault" required><Input name="loss_findings" maxLength={1000} required /></FormField>
    <FormField label="How the recoverable amount was calculated" required><Input name="loss_calculation" maxLength={1000} required /></FormField>
  </>
}

const policyFields = [
  { name: "code", label: "Category code" },
  { name: "name", label: "Category name" },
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

type PolicyField = (typeof policyFields)[number]["name"]
type PolicyTemplate = {
  label: string
  hint: string
  values: Partial<Record<PolicyField | "component_code" | "legal_basis", string>>
  acknowledgment: boolean
  carryForward: boolean
}

/**
 * Starting points only. Limits, protected pay and the authority reference are
 * company decisions, so they stay blank (loss and damage keeps the 25% cap the
 * server enforces).
 */
const policyTemplates: Record<string, PolicyTemplate> = {
  overpayment: {
    label: "Overpaid salary recovery",
    hint: "Recovers salary paid in error, with the employee's written agreement.",
    values: {
      code: "OVERPAYMENT_RECOVERY",
      name: "Overpaid salary recovery",
      description: "Recovery of salary or allowances paid in error, as agreed in writing with the employee.",
      component_code: "OVERPAYMENT",
      legal_basis: "WRITTEN_DEBT",
      priority: "1",
    },
    acknowledgment: true,
    carryForward: true,
  },
  debt: {
    label: "Staff debt",
    hint: "Recovers money the employee agreed in writing to repay. Choose a payroll component used only for this.",
    values: {
      code: "STAFF_DEBT",
      name: "Staff debt recovery",
      description: "Recovery of a debt to the company that the employee agreed in writing to repay.",
      legal_basis: "WRITTEN_DEBT",
      priority: "2",
    },
    acknowledgment: true,
    carryForward: true,
  },
  loss: {
    label: "Loss or damage",
    hint: "Needs evidence, written consent, acknowledgment and a review period. Choose a payroll component used only for this.",
    values: {
      code: "LOSS_DAMAGE",
      name: "Loss or damage recovery",
      description: "Recovery for company property lost or damaged by the employee.",
      legal_basis: "LOSS_DAMAGE",
      aggregate_percent: "25",
      priority: "3",
    },
    acknowledgment: true,
    carryForward: true,
  },
}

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
  const [options, setOptions] = React.useState<Options>(noOptions)
  const [search, setSearch] = React.useState("")
  const [page, setPage] = React.useState(1)
  const [revision, reload] = React.useReducer((value: number) => value + 1, 0)
  const [drawer, setDrawer] = React.useState<"policy" | "case" | null>(null)
  const [percentage, setPercentage] = React.useState(false)
  const [categoryId, setCategoryId] = React.useState("")
  const [templateKey, setTemplateKey] = React.useState("")
  const [employee, setEmployee] = React.useState<Lookup | null>(null)
  const [filter, setFilter] = React.useState("")
  const [loading, setLoading] = React.useState(true)
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState("")
  const [drawerError, setDrawerError] = React.useState("")
  const [focusedCase, setFocusedCase] = React.useState<DeductionCase | null>(null)
  const [history, setHistory] = React.useState<History | null>(null)
  const [historyError, setHistoryError] = React.useState("")
  const [proposalDocuments, setProposalDocuments] = React.useState<PayrollDocument[]>([])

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
    if (!drawer || !canPrepare) return
    let current = true
    const query = new URLSearchParams({ search, ...(employee ? { employee_id: String(employee.id) } : {}) })
    void adminRequest<Options>(`${casesPath}/options?${query}`, { token: readToken() })
      .then((result) => { if (current) setOptions(result) })
      .catch((err: unknown) => {
        if (current) setDrawerError(err instanceof Error ? err.message : "Could not load the form options.")
      })
    return () => { current = false }
  }, [drawer, canPrepare, search, employee])

  const template = policyTemplates[templateKey]
  const employeeOptions = employee && !options.employees.some((option) => option.id === employee.id)
    ? [employee, ...options.employees]
    : options.employees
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

  const proposalEmployeeId = canPrepare && focusedCase?.status === "DRAFT" && focusedCase.proposed_overpayment
    ? focusedCase.employee_id : null
  React.useEffect(() => {
    if (!proposalEmployeeId) return
    let current = true
    void adminRequest<Options>(`${casesPath}/options?${new URLSearchParams({ employee_id: String(proposalEmployeeId) })}`, { token: readToken() })
      .then((result) => { if (current) setProposalDocuments(result.documents) })
      .catch((err: unknown) => {
        if (current) setHistoryError(err instanceof Error ? err.message : "Could not load the employee's documents.")
      })
    return () => { current = false }
  }, [proposalEmployeeId])

  function open(kind: "policy" | "case") {
    setDrawerError("")
    setSearch("")
    setCategoryId("")
    setTemplateKey("")
    setEmployee(null)
    setOptions(noOptions)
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
      pre_tax_authority: optional("pre_tax_authority"),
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
      ...(selectedCategory?.legal_basis === "LOSS_DAMAGE" && { loss_review: {
        actual_loss: value("actual_loss"), findings: value("loss_findings"), calculation: value("loss_calculation"),
      } }),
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
      const file = await downloadAdminBlob(`${casesPath}.xlsx?${new URLSearchParams({ status: filter })}`, token, "employee-deductions.xlsx")
      saveBlob(file.blob, file.filename)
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

  async function recordRepayment(form: HTMLFormElement, reverses?: number) {
    if (!focusedCase) return
    const values = Object.fromEntries(new FormData(form))
    setSaving(true)
    setHistoryError("")
    try {
      await adminRequest(`${casesPath}/${focusedCase.id}/repayments`, {
        method: "POST", token: readToken(), body: { ...values, ...(reverses && { reverses_id: reverses }) },
      })
      form.reset()
      reload()
    } catch (cause) {
      setHistoryError(cause instanceof Error ? cause.message : "Could not record the repayment.")
    } finally {
      setSaving(false)
    }
  }

  async function saveProposalEvidence(form: HTMLFormElement) {
    if (!focusedCase) return
    const values = new FormData(form)
    setSaving(true)
    setHistoryError("")
    try {
      const installment = values.get("installment_amount")
      const consent = values.get("consent_id")
      await adminRequest(`${casesPath}/${focusedCase.id}/proposal-evidence`, {
        method: "POST", token: readToken(), body: {
          expected_version: focusedCase.version, amount: values.get("amount"),
          evidence_id: Number(values.get("evidence_id")), ...(consent && { consent_id: Number(consent) }),
          ...(installment && { installment_amount: installment }),
        },
      })
      setFocusedCase(null)
      reload()
    } catch (cause) {
      setHistoryError(cause instanceof Error ? cause.message : "Could not complete the recovery proposal.")
    } finally {
      setSaving(false)
    }
  }

  async function openDocument(document: PayrollDocument) {
    const token = readToken()
    if (!focusedCase || !token) return
    setHistoryError("")
    try {
      const file = await downloadAdminBlob(`${casesPath}/${focusedCase.id}/documents/${document.id}`, token, document.file_name)
      saveBlob(file.blob, file.filename)
    } catch (cause: unknown) {
      setHistoryError(cause instanceof Error ? cause.message : "Could not open the document.")
    }
  }

  async function verifyDocument(document: PayrollDocument) {
    if (!focusedCase) return
    setSaving(true)
    setHistoryError("")
    try {
      await adminRequest(`${casesPath}/${focusedCase.id}/documents/${document.id}/verify`, { method: "POST", token: readToken() })
      reload()
    } catch (cause: unknown) {
      setHistoryError(cause instanceof Error ? cause.message : "Could not verify the document.")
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
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Recoveries & deductions</h1>
        {canPerformPermission(actor.permissionLabels, "payroll:arrears-read") &&
          <Link className="text-sm font-medium hover:underline" href="/dashboard/payroll/arrears">Arrears register</Link>}
      </header>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <PayrollDeductionOperations canConfigure={canPerformPermission(actor.permissionLabels, "payroll:config")} canPay={canPay} canExport={canExport} />
      <EmployeeObligationReview canAdjust={canAdjust} />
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
              {["DRAFT", "SUBMITTED", "APPROVED", "COMPLETED", "SUSPENDED", "DISPUTED", "REJECTED", "CANCELLED", "WAIVED"].map((status) => <option key={status}>{status}</option>)}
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
                    <td className="p-2">{row.settlement_status ?? row.status}</td>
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
        ))}</ul> : <p className="text-sm text-muted-foreground">No category policies. Create one and have a different person approve it before recording a deduction.</p>}
      </section>
      <AppDrawer open={drawer !== null} onOpenChange={(isOpen) => { if (!isOpen) setDrawer(null) }} title={drawer === "policy" ? "New deduction policy" : "New deduction case"} busy={saving} footer={<Button type="submit" form="deduction-draft" disabled={saving}>Save draft</Button>}>
        {drawerError ? <p role="alert" className="mb-3 text-sm text-destructive">{drawerError}</p> : null}
        <form id="deduction-draft" onSubmit={save} className="grid gap-4 sm:grid-cols-2" key={`${drawer}:${templateKey}`}>
          {drawer === "policy" ? <>
            <FormField label="Start from" hint={template?.hint ?? "Fills in the usual settings. Review every field before saving."} className="sm:col-span-2">
              <select className={selectClass} value={templateKey} onChange={(event) => setTemplateKey(event.target.value)}>
                <option value="">Blank policy</option>
                {Object.entries(policyTemplates).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
              </select>
            </FormField>
            <FormField label="Payroll component" required hint="Each component can have one approved policy, and an employee cannot also have it as a monthly deduction.">
              <select name="component_code" className={selectClass} required key={options.components.length}
                defaultValue={options.components.some((item) => item.code === template?.values.component_code) ? template?.values.component_code : ""}>
                <option value="">Choose component</option>
                {options.components.map((item) => <option key={item.code} value={item.code}>{item.name} · {item.code}</option>)}
              </select>
            </FormField>
            {policyFields.map((field) => (
              <FormField key={field.name} label={field.label} required={!("optional" in field)}>
                <Input name={field.name} type={"type" in field ? field.type : "text"} required={!("optional" in field)} defaultValue={template?.values[field.name]} step={"step" in field ? field.step : undefined} max={"max" in field ? field.max : undefined} />
              </FormField>
            ))}
            <FormField label="Calculation">
              <select className={selectClass} value={percentage ? "PERCENTAGE" : "FIXED"} onChange={(event) => setPercentage(event.target.value === "PERCENTAGE")}>
                <option value="FIXED">Fixed</option><option value="PERCENTAGE">Percentage of gross cash pay</option>
              </select>
            </FormField>
            {percentage ? <FormField label="Percentage" required><Input name="percentage" type="number" step="0.0001" min="0.0001" max="100" required /></FormField> : null}
            <FormField label="Legal basis" required>
              <select name="legal_basis" className={selectClass} defaultValue={template?.values.legal_basis}>
                <option value="WRITTEN_AUTHORITY">Written legal or collective authority</option>
                <option value="WRITTEN_DEBT">Written debt agreement</option>
                <option value="LOSS_DAMAGE">Loss or damage</option>
              </select>
            </FormField>
            <FormField label="Pre-tax authority reference" hint="Enter a specific tax authority or ruling only when this deduction is permitted before PAYE. An independent reviewer approves the policy.">
              <Input name="pre_tax_authority" maxLength={300} />
            </FormField>
            <label className="flex gap-2 text-sm"><input type="checkbox" name="requires_document" defaultChecked /> Require verified supporting evidence</label>
            <label className="flex gap-2 text-sm"><input type="checkbox" name="requires_consent" defaultChecked /> Require written consent</label>
            <label className="flex gap-2 text-sm"><input type="checkbox" name="requires_acknowledgment" defaultChecked={template?.acknowledgment} /> Require employee acknowledgment</label>
            <label className="flex gap-2 text-sm"><input type="checkbox" name="carry_forward" defaultChecked={template?.carryForward} /> Permit carry-forward</label>
          </> : <>
            <FormField label="Find employee"><Input value={search} onChange={(event) => setSearch(event.target.value)} /></FormField>
            <FormField label="Employee" required><select name="employee_id" className={selectClass} required value={employee?.id ?? ""} onChange={(event) => {
              setOptions((current) => ({ ...current, documents: [] }))
              setEmployee(employeeOptions.find((option) => String(option.id) === event.target.value) ?? null)
            }}><option value="">Choose employee</option>{employeeOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select></FormField>
            <FormField label="Category" required><select className={selectClass} value={categoryId} onChange={(event) => setCategoryId(event.target.value)} required><option value="">Choose approved policy</option>{categories.filter((row) => row.status === "APPROVED").map((row) => <option key={row.id} value={row.id}>{row.name} · {row.effective_from.slice(0, 10)}</option>)}</select></FormField>
            <FormField label="First payroll period" required><select name="initial_period_id" className={selectClass} required><option value="">Choose payroll period</option>{options.periods.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select></FormField>
            <FormField label="Debt or incident reference" required><Input name="reference" required maxLength={100} /></FormField>
            <FormField label="Reason" required><Input name="reason" required maxLength={2000} /></FormField>
            <FormField label="Currency" required><Input key={options.currency} name="currency" required maxLength={3} defaultValue={options.currency ?? ""} /></FormField>
            <FormField label="Authorized amount" required><Input name="amount" type="number" step="0.01" min="0.01" required /></FormField>
            <FormField label="Installment amount"><Input name="installment_amount" type="number" step="0.01" min="0.01" /></FormField>
            {selectedCategory?.legal_basis === "LOSS_DAMAGE" && <LossReviewFields />}
            {([["EVIDENCE", "Supporting evidence", selectedCategory?.requires_document], ["CONSENT", "Signed written consent", false]] as const).map(([kind, label, required]) => (
              <PayrollDocumentField key={`${kind}:${employee?.id ?? ""}`} name={kind === "EVIDENCE" ? "evidence_id" : "consent_id"}
                uploadPath={`${casesPath}/documents`} uploadFields={{ kind }} label={label} required={required} documents={options.documents}
                employeeId={employee ? String(employee.id) : ""} onError={setDrawerError}
                onUploaded={(document) => setOptions((current) => ({ ...current, documents: [document, ...current.documents] }))} />
            ))}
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
            {history.loss_review && <div className="text-sm">
              <p>Actual verified loss {focusedCase?.currency} {history.loss_review.actual_loss}</p>
              <p>{history.loss_review.findings}</p><p>{history.loss_review.calculation}</p>
            </div>}
          </section>
          {focusedCase && <CaseDeductionOperations key={focusedCase.id} record={focusedCase} employeeId={focusedCase.employee_id} categories={categories} canAdjust={canAdjust} onSaved={() => { setFocusedCase(null); reload() }} />}
          {history.transfers?.length ? <section className="space-y-2"><h3 className="font-semibold">Balance transfers</h3>
            {history.transfers.map((item) => <p key={item.id}>{item.effective_from} · {item.category} · {item.period} · {focusedCase?.currency} {item.installment_amount} · {item.reason}</p>)}
          </section> : null}
          {focusedCase && categories.find((category) => category.id === focusedCase.category_id)?.legal_basis === "LOSS_DAMAGE" && !history.loss_review &&
            ((focusedCase.status === "DRAFT" && canPrepare) || (["APPROVED", "SUSPENDED"].includes(focusedCase.status) && canApprove)) &&
            <form className="grid gap-3" onSubmit={async (event) => {
              event.preventDefault()
              const fields = new FormData(event.currentTarget)
              setSaving(true)
              setHistoryError("")
              try {
                await adminRequest(`${casesPath}/${focusedCase.id}/loss-review`, { token: readToken(), method: "POST", body: {
                  expected_version: focusedCase.version, actual_loss: fields.get("actual_loss"), findings: fields.get("loss_findings"), calculation: fields.get("loss_calculation"),
                } })
                setFocusedCase(null)
                reload()
              } catch (error) {
                setHistoryError(error instanceof Error ? error.message : "Could not save the loss review.")
              } finally {
                setSaving(false)
              }
            }}>
              <LossReviewFields />
              <Button size="sm" type="submit" disabled={saving}>Save verified loss details</Button>
            </form>}
          {canPrepare && focusedCase?.status === "DRAFT" && focusedCase.proposed_overpayment &&
            <form className="grid gap-3" onSubmit={(event) => {
              event.preventDefault(); void saveProposalEvidence(event.currentTarget)
            }}>
              <p className="text-sm text-muted-foreground">Gross difference {focusedCase.currency} {focusedCase.proposed_overpayment}
                {focusedCase.confirmed_source_net && ` · Confirmed net salary ${focusedCase.currency} ${focusedCase.confirmed_source_net}`}</p>
              <FormField label="Verified recoverable amount" required><Input name="amount" inputMode="decimal" required /></FormField>
              <FormField label="Amount per payroll"><Input name="installment_amount" inputMode="decimal" /></FormField>
              {([["EVIDENCE", "Supporting evidence", true], ["CONSENT", "Signed written consent", false]] as const).map(([kind, label, required]) => (
                <PayrollDocumentField key={`${focusedCase.id}:${kind}`} name={kind === "EVIDENCE" ? "evidence_id" : "consent_id"}
                  uploadPath={`${casesPath}/documents`} uploadFields={{ kind }} label={label} required={required} documents={proposalDocuments}
                  employeeId={String(focusedCase.employee_id)} initialId={kind === "EVIDENCE" ? history.evidence_id : null} onError={setHistoryError}
                  onUploaded={(document) => setProposalDocuments((current) => [document, ...current])} />
              ))}
              <Button size="sm" type="submit" disabled={saving}>Save recovery evidence</Button>
            </form>}
          {focusedCase?.proposed_overpayment && focusedCase.confirmed_source_net === null &&
            <p role="status" className="text-sm text-muted-foreground">The original salary payment needs reconciliation before recovery.</p>}
          {canPrepare && focusedCase?.status === "DRAFT" && !history.consent_id &&
            categories.some((category) => category.id === focusedCase.category_id && category.requires_consent) &&
            (focusedCase.consent_requested_on ? <p role="status">Awaiting signed consent from the employee.</p>
              : <Button size="sm" variant="outline" disabled={saving}
                onClick={() => void decide(`${casesPath}/${focusedCase.id}/consent-request`, "request consent", focusedCase.version)}>
                Request signed consent
              </Button>)}
          {history.documents.length ? <section className="space-y-2">
            <h3 className="font-semibold">Supporting documents</h3>
            <ul className="space-y-2">{history.documents.map((document) => (
              <li key={document.id} className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p>{document.kind === "CONSENT" ? "Written consent" : "Evidence"} · {document.title}</p>
                  <p className="text-muted-foreground">{document.is_verified ? "Verified" : "Not verified"}</p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => void openDocument(document)}>Download</Button>
                  {canApprove && !document.is_verified && ["SUBMITTED", "DISPUTED"].includes(focusedCase?.status ?? "")
                    ? <Button size="sm" variant="outline" disabled={saving} onClick={() => void verifyDocument(document)}>Verify</Button> : null}
                </div>
              </li>
            ))}</ul>
          </section> : null}
          <section className="space-y-2">
            <h3 className="font-semibold">Payroll allocations</h3>
            {history.allocations.length ? <ul className="space-y-1">{history.allocations.map((row) => (
              <li key={row.run_id ? `run-${row.run_id}` : `exit-${row.settlement_id}`}>{row.period} · {focusedCase?.currency} {row.amount} · {row.collected ? "Collected" : "Reserved"}</li>
            ))}</ul> : <p className="text-muted-foreground">No payroll allocations.</p>}
          </section>
          {(history.schedule || (canAdjust && ["APPROVED", "SUSPENDED"].includes(focusedCase?.status ?? ""))) &&
            <section className="space-y-2">
              <h3 className="font-semibold">Recovery schedule</h3>
              {history.schedule?.items.map((item) => <p key={item.period_id}>{item.period} · {focusedCase?.currency} {item.amount}</p>)}
              {canAdjust && focusedCase && ["APPROVED", "SUSPENDED"].includes(focusedCase.status) &&
                <PayrollAdjustmentScheduleEditor key={focusedCase.id} record={focusedCase} casesPath={casesPath} onSaved={() => { setFocusedCase(null); reload() }} />}
            </section>}
          <section className="space-y-3">
            <h3 className="font-semibold">Direct repayments</h3>
            {history.repayments.map((repayment) => <div key={repayment.id} className="space-y-2">
              <p>{repayment.paid_on} · {repayment.reference} · {focusedCase?.currency} {repayment.amount}
                {repayment.reverses_id ? " · Reversal" : ""}</p>
              {canAdjust && !repayment.reverses_id && !history.repayments.some((row) => row.reverses_id === repayment.id) &&
                <details><summary className="cursor-pointer text-primary">Reverse repayment</summary>
                  <form className="grid gap-2 py-2" onSubmit={(event) => {
                    event.preventDefault(); void recordRepayment(event.currentTarget, repayment.id)
                  }}>
                    <Input name="paid_on" type="date" aria-label="Reversal date" required />
                    <Input name="reference" placeholder="Reversal reference" aria-label="Reversal reference" maxLength={100} required />
                    <Input name="evidence" placeholder="Reversal evidence" aria-label="Reversal evidence" maxLength={500} required />
                    <Button size="sm" type="submit" disabled={saving}>Record reversal</Button>
                  </form>
                </details>}
            </div>)}
            {canAdjust && focusedCase?.status === "APPROVED" &&
              <details><summary className="cursor-pointer text-primary">Record direct repayment</summary>
                <form className="grid gap-2 py-2" onSubmit={(event) => {
                  event.preventDefault(); void recordRepayment(event.currentTarget)
                }}>
                  <Input name="amount" inputMode="decimal" placeholder="Amount" aria-label="Repayment amount" required />
                  <Input name="paid_on" type="date" aria-label="Repayment date" required />
                  <Input name="reference" placeholder="Receipt reference" aria-label="Receipt reference" maxLength={100} required />
                  <Input name="evidence" placeholder="Receipt evidence" aria-label="Receipt evidence" maxLength={500} required />
                  <Button size="sm" type="submit" disabled={saving}>Record repayment</Button>
                </form>
              </details>}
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
                void saveRefund(`/${refund.id}/payment`, { ...form, tax_correction_reference: form.tax_correction_reference || undefined, expected_version: refund.version })
              }}>
                <FormField label="Refund payment date" required><Input name="paid_on" type="date" required /></FormField>
                <FormField label="Bank reference" required><Input name="reference" required maxLength={150} /></FormField>
                <FormField label="Payment evidence" required><Input name="evidence" required maxLength={500} /></FormField>
                <Input name="tax_correction_reference" aria-label="Tax adjustment reference for a pre-tax refund" placeholder="PAYE correction or authority review reference, if pre-tax" maxLength={300} />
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
