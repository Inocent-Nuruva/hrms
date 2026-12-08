"use client"

import type { ReactNode } from "react"
import { Add20Regular, Delete20Regular } from "@fluentui/react-icons"
import { DetailGrid, FormGrid, StepSection, formatDate, formatMoney, humanize } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { Button } from "@/components/ui/button"
import { DateInput } from "@/components/ui/date-input"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import type { EnrollmentDeduction, EnrollmentEmployee, EnrollmentPreviewResult } from "@/lib/payroll-enrollment-api"

import { newMembershipKey } from "./enrollment-sections"

type FieldErrors = Record<string, string | undefined>

export type DeductionDraft = Omit<EnrollmentDeduction, "effectiveTo" | "maximumAmount"> & {
  key: string
  effectiveTo: string
  maximumAmount: string
}

export function DeductionsSection({
  rows, editable, onChange, currency, effectiveFrom, preview, errors,
}: {
  rows: DeductionDraft[]
  editable: boolean
  onChange: (rows: DeductionDraft[]) => void
  currency: string
  effectiveFrom: string
  preview: EnrollmentPreviewResult | null
  errors: FieldErrors
}) {
  function update(key: string, patch: Partial<DeductionDraft>) {
    onChange(rows.map((row) => row.key === key ? { ...row, ...patch } : row))
  }

  const add = () => onChange([...rows, {
    key: newMembershipKey(), componentCode: "", amount: "", authorizationReference: "",
    effectiveFrom, effectiveTo: "", maximumAmount: "",
  }])

  return (
    <div className="flex flex-col gap-6">
      <StepSection title="Authorized deductions" description="Record recurring deductions here. Payroll takes loan and advance amounts from Employee Finance."
        actions={editable ? <Button appearance="secondary" icon={<Add20Regular />} onClick={add}>Add deduction</Button> : null}>
        {rows.length ? <ul className="flex flex-col gap-3">
          {rows.map((row, index) => <li key={row.key} className="rounded-lg border border-border p-4">
            {editable ? (
              <>
                <FormGrid>
                  <FormField label="Deduction component code" required error={errors[`${row.key}.component`]}>
                    <Input value={row.componentCode} maxLength={40} onChange={(_event, data) => update(row.key, { componentCode: data.value.toUpperCase() })} />
                  </FormField>
                  <FormField label="Monthly amount" required error={errors[`${row.key}.amount`]}>
                    <Input inputMode="decimal" value={row.amount} onChange={(_event, data) => update(row.key, { amount: data.value })} />
                  </FormField>
                  <FormField label="Authorization reference" required error={errors[`${row.key}.authorization`]}>
                    <Input value={row.authorizationReference} maxLength={150} onChange={(_event, data) => update(row.key, { authorizationReference: data.value })} />
                  </FormField>
                  <FormField label="Effective from" required error={errors[`${row.key}.from`]}>
                    <DateInput value={row.effectiveFrom} onValueChange={(value) => update(row.key, { effectiveFrom: value })} />
                  </FormField>
                  <FormField label="Effective to" error={errors[`${row.key}.to`]}>
                    <DateInput value={row.effectiveTo} onValueChange={(value) => update(row.key, { effectiveTo: value })} />
                  </FormField>
                  <FormField label="Maximum amount" error={errors[`${row.key}.maximum`]}>
                    <Input inputMode="decimal" value={row.maximumAmount} onChange={(_event, data) => update(row.key, { maximumAmount: data.value })} />
                  </FormField>
                </FormGrid>
                <Button className="mt-3" appearance="subtle" icon={<Delete20Regular />} aria-label={`Remove deduction ${index + 1}`}
                  onClick={() => onChange(rows.filter((item) => item.key !== row.key))}>Remove deduction</Button>
              </>
            ) : <DetailGrid items={[
              { label: "Component", value: row.componentCode },
              { label: "Monthly amount", value: formatMoney(row.amount, currency) },
              { label: "Authorization reference", value: row.authorizationReference },
              { label: "Effective from", value: formatDate(row.effectiveFrom) },
              { label: "Effective to", value: row.effectiveTo ? formatDate(row.effectiveTo) : "Open" },
              { label: "Maximum amount", value: row.maximumAmount ? formatMoney(row.maximumAmount, currency) : "—" },
            ]} />}
          </li>)}
        </ul> : <p className="text-sm text-muted-foreground">No recurring deductions recorded.</p>}
      </StepSection>
      <StepSection title="First-period deductions">
        {preview?.deductions.length ? <ul className="divide-y divide-border rounded-lg border border-border">
          {preview.deductions.map((row, index) => <li key={`${row.source}-${row.code}-${index}`} className="flex flex-wrap justify-between gap-3 px-3 py-2 text-sm">
            <div>
              <p className="font-medium">{row.name}</p>
              <p className="text-xs text-muted-foreground">{humanize(row.source)}{row.outstandingBalance !== null ? ` · Outstanding ${formatMoney(row.outstandingBalance, currency)}` : ""}</p>
            </div>
            <span className="tabular-nums">{formatMoney(row.amount, currency)}</span>
          </li>)}
        </ul> : <p className="text-sm text-muted-foreground">{preview ? "No other deductions are due in the first payroll period." : "Calculate the salary preview to review deductions due in the first payroll period."}</p>}
      </StepSection>
    </div>
  )
}

export type AllocationDraft = { key: string; costCenter: string; percentage: string }

export function AccountingSection({
  costCenter, onCostCenterChange, employee, editable, rows, onChange, errors,
}: {
  costCenter: string
  onCostCenterChange: (value: string) => void
  employee: EnrollmentEmployee
  editable: boolean
  rows: AllocationDraft[]
  onChange: (rows: AllocationDraft[]) => void
  errors: FieldErrors
}) {
  const companyDimensions = [
    { label: "Legal entity", value: employee.companyName || "—" },
    { label: "Branch", value: employee.branchName || "—" },
    { label: "Department", value: employee.departmentName || "—" },
    { label: "Salary accounts", value: "Inherited from payroll setup" },
    ...(!editable ? [{ label: "Cost centre", value: costCenter || "—" }] : []),
  ]
  function update(key: string, patch: Partial<AllocationDraft>) {
    onChange(rows.map((row) => row.key === key ? { ...row, ...patch } : row))
  }
  return (
    <StepSection title="Accounting dimensions" actions={editable
      ? <Button appearance="secondary" icon={<Add20Regular />} onClick={() => onChange([...rows, { key: newMembershipKey(), costCenter: "", percentage: "" }])}>Add allocation</Button>
      : null}>
      <DetailGrid columns={3} items={companyDimensions} />
      {editable ? <FormField label="Cost centre override" hint="Leave blank to use the employee’s dated cost centre."><Input value={costCenter} maxLength={60}
        onChange={(_event, data) => onCostCenterChange(data.value)} /></FormField> : null}
      {rows.length ? <ul className="flex flex-col gap-3">
        {rows.map((row, index) => <li key={row.key} className="rounded-lg border border-border p-4">
          {editable ? <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
            <FormField label="Cost centre code" required error={errors[`${row.key}.costCenter`]}>
              <Input value={row.costCenter} maxLength={60} onChange={(_event, data) => update(row.key, { costCenter: data.value })} />
            </FormField>
            <FormField label="Percentage" required error={errors[`${row.key}.percentage`]}>
              <Input inputMode="decimal" value={row.percentage} onChange={(_event, data) => update(row.key, { percentage: data.value })} />
            </FormField>
            <Button appearance="subtle" icon={<Delete20Regular />} aria-label={`Remove allocation ${index + 1}`} className="sm:mt-6"
              onClick={() => onChange(rows.filter((item) => item.key !== row.key))} />
          </div> : <DetailGrid items={[{ label: "Cost centre", value: row.costCenter }, { label: "Percentage", value: `${row.percentage}%` }]} />}
        </li>)}
      </ul> : <p className="text-sm text-muted-foreground">100% of salary expense uses the default cost centre.</p>}
    </StepSection>
  )
}

export function SimulationSection({ result, currency, action }: { result: EnrollmentPreviewResult | null; currency: string; action: ReactNode }) {
  const preview = result?.preview
  return (
    <StepSection title="Salary simulation" description={result?.firstPeriod
      ? `${result.firstPeriod.name} · Simulation only` : "Simulation only"} actions={action}>
      {preview ? <>
        <DetailGrid columns={3} items={[
          { label: "Gross pay", value: formatMoney(preview.grossPay, currency) },
          { label: "Taxable income", value: formatMoney(preview.taxableIncome, currency) },
          { label: "Total deductions", value: formatMoney(preview.totalDeductions, currency) },
          { label: "Net salary payable", value: formatMoney(preview.netPay, currency) },
          { label: "Total employer cost", value: formatMoney(preview.employerCost, currency) },
        ]} />
        <div className="grid gap-4 lg:grid-cols-3">
          {([
            ["EARNING", "Earnings"], ["DEDUCTION", "Deductions"], ["EMPLOYER_CONTRIBUTION", "Employer contributions"],
          ] as const).map(([category, label]) => {
            const lines = preview.lines.filter((line) => line.category === category)
            return <div key={category} className="min-w-0 space-y-2">
              <h3 className="text-sm font-semibold">{label}</h3>
              {lines.length ? <ul className="divide-y divide-border rounded-lg border border-border">
                {lines.map((line, index) => <li key={`${line.code}-${index}`} className="flex flex-wrap justify-between gap-2 px-3 py-2 text-sm">
                  <span>{line.name}</span><span className="tabular-nums">{formatMoney(line.amount, currency)}</span>
                </li>)}
              </ul> : <p className="text-sm text-muted-foreground">No amounts.</p>}
            </div>
          })}
        </div>
      </> : <p className="text-sm text-muted-foreground">{result ? "A salary simulation could not be calculated. Review the validation checks." : "Calculate a preview from the saved payroll assignment."}</p>}
    </StepSection>
  )
}
