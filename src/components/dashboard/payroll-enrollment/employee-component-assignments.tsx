"use client"

import * as React from "react"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { DateInput } from "@/components/ui/date-input"
import { FluentSelect } from "@/components/ui/fluent-select"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ProfileErrorState, ProfileLoadingState, RecordStatusTag } from "@/components/dashboard/employee-profile/profile-kit"
import { formatDate, formatMoney, useSetupAction } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { employeePayrollComponentsApi, type ComponentSection, type EmployeeComponentsWorkspace, type PayrollComponentChange } from "@/lib/employee-payroll-components-api"
import { useEnrollmentPermissions } from "./payroll-enrollment-kit"

const sectionNames: Record<ComponentSection, string> = {
  EARNING: "Allowance", DEDUCTION: "Deduction", BENEFIT: "Benefit", EXTERNAL_LOAN: "External loan deduction",
}

type AssignmentsProps = {
  employeeId: number
  currency: string
  section: ComponentSection
  data: EmployeeComponentsWorkspace | null
  loading: boolean
  error: string | null
  canCreate: boolean
  canApprove: boolean
  managesPayroll: boolean
  onChanged: () => void
  documents?: { id: number; name: string }[]
}

const valueOf = (row: PayrollComponentChange, currency: string) =>
  row.stopped ? "Stopped" : row.rate != null ? `${Number(row.rate)}%` : formatMoney(row.amount, currency)

export function EmployeeComponentAssignments(props: AssignmentsProps) {
  const { data, currency, section, loading, error, onChanged, canCreate } = props
  const [form, setForm] = React.useState<{ previous?: PayrollComponentChange; stop?: boolean } | null>(null)
  const [review, setReview] = React.useState<PayrollComponentChange | null>(null)
  if (error) return <ProfileErrorState message={error} onRetry={onChanged} />
  if (!data && loading) return <ProfileLoadingState label="Loading employee assignments…" />
  if (!data) return null
  const current = data.current.filter((row) => row.section === section)
  const drafts = data.drafts.filter((row) => row.section === section)
  const scheduled = (data.scheduled ?? data.latest).filter((row) => row.section === section && row.effectiveFrom > data.today)
  const rows = [...current, ...scheduled, ...drafts]
  const available = data.components.some((component) => component.sections.includes(section) &&
    !data.latest.some((row) => row.componentCode === component.code) &&
    !data.drafts.some((row) => row.componentCode === component.code))

  return <div className="space-y-2">
    {rows.length ? <ul className="divide-y divide-border">{rows.map((row) => {
      const component = data.components.find((item) => item.code === row.componentCode)
      const editable = canCreate && data.latest.some((item) => item.id === row.id) &&
        !drafts.some((item) => item.componentCode === row.componentCode)
      return <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
        <div>
          <p className="font-medium">{component?.name ?? row.componentCode} · {valueOf(row, currency)}</p>
          <p className="text-muted-foreground">
            {formatDate(row.effectiveFrom)}{row.effectiveTo ? ` – ${formatDate(row.effectiveTo)}` : ""}
            {row.provider ? ` · ${row.provider}` : ""}{row.reference ? ` · ${row.reference}` : ""}
          </p>
          {section === "BENEFIT" && component ? <p className="text-xs text-muted-foreground">
            {component.category === "EMPLOYER_CONTRIBUTION" ? "Employer contribution"
              : component.category === "DEDUCTION" ? "Employee contribution"
              : `${component.cash ? "Cash" : "In kind"} · ${component.taxable ? "PAYE applicable" : "Excluded from PAYE"}`}
          </p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <RecordStatusTag status={row.status === "APPROVED" && row.effectiveFrom > data.today ? "SCHEDULED" : row.status} />
          {row.status === "DRAFT" ? <Button appearance="secondary" onClick={() => setReview(row)}>Review</Button> : null}
          {editable && component?.sections.includes(section) ? <Button appearance="secondary" onClick={() => setForm({ previous: row })}>
            {row.stopped ? "Resume" : "Change"}
          </Button> : null}
          {editable && !row.stopped ? <Button appearance="secondary" onClick={() => setForm({ previous: row, stop: true })}>Stop</Button> : null}
        </div>
      </li>
    })}</ul> : <p className="text-sm text-muted-foreground">No employee-specific {sectionNames[section].toLowerCase()} assignments.</p>}
    {canCreate && available ? <Button appearance="secondary" onClick={() => setForm({})}>Add {sectionNames[section].toLowerCase()}</Button> : null}
    {canCreate && data.latest.some((row) => row.section === section && !rows.includes(row)) ? (
      <RetiredAssignments data={data} section={section} onSelect={(previous) => setForm({ previous })} />
    ) : null}
    {form ? <AssignmentForm {...props} data={data} {...form} onClose={() => setForm(null)}
      onSaved={() => { setForm(null); onChanged() }} /> : null}
    {review ? <AssignmentReview {...props} row={review} onClose={() => setReview(null)}
      onSaved={() => { setReview(null); onChanged() }} /> : null}
  </div>
}

function RetiredAssignments({ data, section, onSelect }: {
  data: EmployeeComponentsWorkspace; section: ComponentSection; onSelect: (row: PayrollComponentChange) => void
}) {
  const rows = data.latest.filter((row) => row.section === section && row.effectiveFrom <= data.today &&
    !data.current.some((entry) => entry.id === row.id) &&
    !data.drafts.some((entry) => entry.componentCode === row.componentCode) &&
    data.components.some((option) => option.code === row.componentCode && option.sections.includes(section)))
  if (!rows.length) return null
  return <details className="text-sm">
    <summary className="cursor-pointer">Ended assignments</summary>
    <ul className="mt-2 space-y-2">{rows.map((row) => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2">
      <span>{data.components.find((item) => item.code === row.componentCode)?.name ?? row.componentCode}</span>
      <Button appearance="secondary" onClick={() => onSelect(row)}>Resume</Button>
    </li>)}</ul>
  </details>
}

function AssignmentForm({ data, previous, stop, section, employeeId, currency, documents, onClose, onSaved }: AssignmentsProps & {
  data: EmployeeComponentsWorkspace
  previous?: PayrollComponentChange
  stop?: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const [code, setCode] = React.useState(previous?.componentCode ?? "")
  const [from, setFrom] = React.useState(previous && previous.effectiveFrom > data.today ? previous.effectiveFrom : data.today)
  const [to, setTo] = React.useState(previous?.effectiveTo && previous.effectiveTo >= from ? previous.effectiveTo : "")
  const [value, setValue] = React.useState(previous?.amount ?? previous?.rate ?? "")
  const [provider, setProvider] = React.useState(previous?.provider ?? "")
  const [reference, setReference] = React.useState(previous?.reference ?? "")
  const [document, setDocument] = React.useState(previous?.documentId ? String(previous.documentId) : "")
  const [reason, setReason] = React.useState("")
  const [valuation, setValuation] = React.useState(previous?.valuationEvidence ?? {})
  const { busy, run } = useSetupAction()
  const options = data.components.filter((component) => previous ? component.code === previous.componentCode
    : component.sections.includes(section) && !data.latest.some((row) => row.componentCode === component.code) &&
      !data.drafts.some((row) => row.componentCode === component.code))
  const component = options.find((item) => item.code === code)
  const loanBenefit = component?.benefitValuation === "CONCESSIONAL_LOAN" && currency === "TZS"
  const staffFinance = loanBenefit && valuation.staff_finance === "1"
  const housingFields = previous?.valuationEvidence?.income_excluding_housing ? legacyHousingFields : benefitInputLabels.HOUSING
  const valuationFields = staffFinance ? staffFinanceFields : component?.benefitValuation === "HOUSING"
    ? housingFields : component?.benefitValuation === "VEHICLE" && currency !== "TZS"
      ? vehicleAmountField : component?.benefitValuation ? benefitInputLabels[component.benefitValuation] : []
  const validValue = component?.percentage ? /^\d{1,4}(\.\d{1,4})?$/.test(value) && Number(value) <= 1000 : /^\d{1,16}(\.\d{1,2})?$/.test(value)
  const validAmount = staffFinance ? /^\d{1,3}(\.\d{1,6})?$/.test(valuation.statutory_annual_rate ?? "")
    : valuationFields.length ? valuationFields.every(([key]) => /^\d{1,16}(\.\d{1,2})?$/.test(valuation[key] ?? "")) : validValue && Number(value) > 0
  const valid = code && from && reason.trim() && (stop || (component && validAmount &&
    (!to || to >= from) && (section === "EARNING" || reference.trim()) && (section !== "EXTERNAL_LOAN" || provider.trim())))
  const save = async () => {
    if (!valid) return
    const saved = await run("save", (token) => employeePayrollComponentsApi.add(token, employeeId, {
      component_code: code, section, effective_from: from, stopped: Boolean(stop), reason: reason.trim(),
      previous_id: previous?.id,
      ...(!stop ? {
        ...(valuationFields.length ? { valuation_evidence: {
          ...Object.fromEntries(valuationFields.map(([key]) => [key, valuation[key]])),
          ...(staffFinance && { staff_finance: "1" }),
        } }
          : component?.percentage ? { rate: value } : { amount: value }),
        effective_to: to || undefined,
      } : {}),
      reference: reference.trim() || undefined,
      provider: provider.trim() || undefined,
      document_id: document ? Number(document) : undefined,
    }), { success: "Sent for payroll review" })
    if (saved) onSaved()
  }
  return <AppDrawer open title={`${stop ? "Stop" : previous ? "Change" : "Add"} ${sectionNames[section].toLowerCase()}`}
    onOpenChange={(open) => { if (!open) onClose() }} dirty={Boolean(reason)} busy={busy !== null}
    footer={<Button appearance="primary" disabled={!valid || busy !== null} onClick={() => void save()}>Send for review</Button>}>
    <div className="grid gap-3">
      <FormField label="Payroll component" required>
        <FluentSelect value={code} onChange={setCode} disabled={Boolean(previous)}
          options={options.map((item) => ({ value: item.code, label: item.name }))} />
      </FormField>
      <FormField label={stop ? "Stop date" : "Effective from"} required><DateInput value={from} onValueChange={setFrom} /></FormField>
      {!stop ? <>
        <FormField label="Effective to"><DateInput value={to} onValueChange={setTo} /></FormField>
        {loanBenefit ? <FormField label="Loan source">
          <FluentSelect value={staffFinance ? "staff" : "manual"}
            onChange={(value) => setValuation((current) => ({ ...current, staff_finance: value === "staff" ? "1" : "" }))}
            options={[{ value: "staff", label: "Staff Finance ledger" }, { value: "manual", label: "Verified loan figures" }]} />
        </FormField> : null}
        {valuationFields.length ? valuationFields.map(([key, label]) => (
          <FormField key={key} label={label} required>
            {key === "older_vehicle_band" ? (
              <FluentSelect value={valuation[key] ?? ""} onChange={(value) => setValuation((current) => ({ ...current, [key]: value }))}
                options={[{ value: "", label: "Select age band" }, { value: "0", label: "Younger statutory band" }, { value: "1", label: "Older statutory band" }]} />
            ) : (
              <Input value={valuation[key] ?? ""} inputMode={key === "engine_cc" ? "numeric" : "decimal"}
                placeholder={component?.benefitValuation === "HOUSING" ? housingExamples[key] : undefined}
                onChange={(event) => setValuation((current) => ({ ...current, [key]: event.target.value }))} />
            )}
          </FormField>
        )) : <FormField label={component?.percentage ? `Percentage of ${component.base === "GROSS" ? "gross" : "basic"}` : "Monthly amount"} required>
          <Input value={value} onChange={(event) => setValue(event.target.value)} inputMode="decimal" />
        </FormField>}
        {section === "EXTERNAL_LOAN" ? <FormField label="Lender or provider" required><Input value={provider} maxLength={150} onChange={(event) => setProvider(event.target.value)} /></FormField> : null}
        <FormField label={section === "EXTERNAL_LOAN" ? "Loan or payroll authorization reference" : "Authorization reference"} required={section !== "EARNING"}>
          <Input value={reference} maxLength={150} onChange={(event) => setReference(event.target.value)} />
        </FormField>
        {documents?.length ? <FormField label="Supporting document"><FluentSelect value={document} onChange={setDocument}
          options={[{ value: "", label: "No document" }, ...documents.map((item) => ({ value: String(item.id), label: item.name }))]} /></FormField> : null}
      </> : null}
      <FormField label={section === "BENEFIT" ? "Eligibility and reason" : "Reason"} required>
        <Textarea formatting={false} value={reason} maxLength={2000} onChange={(event) => setReason(event.target.value)} />
      </FormField>
      {section === "EXTERNAL_LOAN" ? <p className="text-sm text-muted-foreground">Records payroll deductions. The lender maintains the loan balance and settlement.</p> : null}
    </div>
  </AppDrawer>
}

const vehicleAmountField = [["annual_schedule_value", "Verified annual vehicle value in payroll currency"]] as const
const staffFinanceFields = [["statutory_annual_rate", "Verified statutory annual interest rate (%)"]] as const
const housingExamples: Record<string, string> = {
  market_rent: "Example 420000", verified_annual_income_excluding_housing: "Example 28200000",
  income_excluding_housing: "Example 2350000", deductible_cost: "Example 390000", employee_rent: "Example 65000",
}

const benefitInputLabels = {
  EMPLOYER_COST: [["monthly_employer_cost", "Verified monthly employer cost"], ["employee_payment", "Monthly employee payment"]],
  MARKET_VALUE: [["monthly_market_value", "Verified monthly market value"], ["employee_payment", "Monthly employee payment"]],
  HOUSING: [
    ["market_rent", "Monthly market rent"],
    ["verified_annual_income_excluding_housing", "Verified annual income excluding the housing benefit"],
    ["deductible_cost", "Monthly deductible cost to the employer"],
    ["employee_rent", "Monthly rent paid by the employee"],
  ],
  VEHICLE: [["engine_cc", "Engine capacity in cc"], ["older_vehicle_band", "Verified statutory age band"]],
  CONCESSIONAL_LOAN: [
    ["loan_term_months", "Loan term in months"],
    ["peak_aggregate_outstanding", "Highest aggregate balance in the last 12 months"],
    ["statutory_interest", "Monthly interest at the statutory rate"],
    ["interest_paid", "Monthly interest paid by the employee"],
  ],
} as const
const legacyHousingFields = benefitInputLabels.HOUSING.map(([key, label]) => key === "verified_annual_income_excluding_housing"
  ? ["income_excluding_housing", "Apportioned monthly income excluding the housing benefit"] as const : [key, label] as const)

function AssignmentReview({ row, employeeId, data, canApprove, canCreate, managesPayroll, currency, onClose, onSaved }: AssignmentsProps & {
  row: PayrollComponentChange; onClose: () => void; onSaved: () => void
}) {
  const { membershipId } = useEnrollmentPermissions()
  const { busy, run } = useSetupAction()
  const [reason, setReason] = React.useState("")
  const reviewer = canApprove && (row.requestedBy !== membershipId || managesPayroll)
  const decide = async (action: "approve" | "reject" | "cancel") => {
    if (await run(action, (token) => employeePayrollComponentsApi.decide(token, employeeId, row, action, reason.trim() || undefined)))
      onSaved()
  }
  return <AppDrawer open title={data?.components.find((item) => item.code === row.componentCode)?.name ?? row.componentCode}
    onOpenChange={(open) => { if (!open) onClose() }} busy={busy !== null}
    footer={<div className="flex flex-wrap gap-2">
      {reviewer ? <>
        <Button appearance="secondary" disabled={busy !== null || !reason.trim()} onClick={() => void decide("reject")}>Reject</Button>
        <Button appearance="primary" disabled={busy !== null} onClick={() => void decide("approve")}>Approve</Button>
      </> : null}
      {canCreate && row.requestedBy === membershipId
        ? <Button appearance="secondary" disabled={busy !== null} onClick={() => void decide("cancel")}>Cancel draft</Button> : null}
    </div>}>
    <ChangeSummary row={row} currency={currency} />
    {row.valuationEvidence ? <dl className="my-3 space-y-1 text-sm">{Object.entries(row.valuationEvidence).map(([key, value]) => (
      <div key={key} className="flex justify-between gap-3">
        <dt>{key === "staff_finance" ? "Loan source" :
          [...Object.values(benefitInputLabels).flat(), ...legacyHousingFields, ...staffFinanceFields, ...vehicleAmountField]
            .find(([field]) => field === key)?.[1] ?? key}</dt>
        <dd>{key === "staff_finance" ? "Staff Finance ledger" : value}</dd>
      </div>
    ))}</dl> : null}
    <p className="my-3 text-sm">{row.reason}</p>
    {reviewer ? <FormField label="Review notes"><Textarea formatting={false} value={reason} maxLength={2000} onChange={(event) => setReason(event.target.value)} /></FormField> : null}
  </AppDrawer>
}

function ChangeSummary({ row, currency }: { row: PayrollComponentChange; currency: string }) {
  return <p className="text-sm">
    {valueOf(row, currency)} · {formatDate(row.effectiveFrom)}
    {row.valuationEvidence?.staff_finance === "1" ? " · Staff Finance estimate at review" : ""}
    {row.effectiveTo ? ` through ${formatDate(row.effectiveTo)}` : ""}
    {row.provider ? ` · ${row.provider}` : ""}{row.reference ? ` · ${row.reference}` : ""}
    {row.documentId ? ` · Document #${row.documentId}` : ""}
  </p>
}

export function EmployeeComponentHistory({ data, currency, page, setPage, loading }: {
  data: EmployeeComponentsWorkspace; currency: string; page: number; setPage: (page: number) => void; loading: boolean
}) {
  if (!data.total) return null
  const who = (id: number) => data.actors?.[id] || `member #${id}`
  return <div>
    <h3 className="text-sm font-semibold">Allowances, deductions, benefits and external loans</h3>
    <ol className="divide-y divide-border">{data.history.map((row) => {
      const previous = data.previous.find((item) => item.id === row.previousId)
      return <li key={row.id} className="space-y-1 py-2 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{data.components.find((item) => item.code === row.componentCode)?.name ?? row.componentCode}</span>
          <RecordStatusTag status={row.status} />
        </div>
        {previous ? <div className="text-muted-foreground"><span className="text-xs">Previous</span><ChangeSummary row={previous} currency={currency} /></div> : null}
        <ChangeSummary row={row} currency={currency} />
        <p>{row.reason}</p>
        {row.decisionReason ? <p>{row.decisionReason}</p> : null}
        <p className="text-xs text-muted-foreground">Requested by {who(row.requestedBy)} on {formatDate(row.createdAt)}
          {row.decidedBy ? ` · Reviewed by ${who(row.decidedBy)} on ${formatDate(row.updatedAt)}` : ""}</p>
      </li>
    })}</ol>
    {data.total > data.pageSize ? <div className="flex flex-wrap items-center gap-2">
      <Button appearance="secondary" disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
      <span className="text-sm text-muted-foreground">Page {page} of {Math.ceil(data.total / data.pageSize)}</span>
      <Button appearance="secondary" disabled={loading || page * data.pageSize >= data.total} onClick={() => setPage(page + 1)}>Next</Button>
    </div> : null}
  </div>
}
