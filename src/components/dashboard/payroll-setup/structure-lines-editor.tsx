"use client"

import * as React from "react"
import { Dropdown, Option, OptionGroup } from "@fluentui/react-components"
import { ArrowDown20Regular, ArrowUp20Regular, Delete20Regular, Warning16Regular } from "@fluentui/react-icons"

import { Button } from "@/components/ui/button"
import { FluentSelect } from "@/components/ui/fluent-select"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import type {
  SalaryComponent,
  SalaryStructureLine,
  SalaryStructureLineInput,
  StatutoryScheme,
} from "@/lib/payroll-setup-api"
import { cn } from "@/lib/utils"
import { LEAVE_POLICY_EMPLOYMENT_TYPE_OPTIONS } from "@/lib/leave-policy-form"

import { decimalOrNull, formatAmount, formatRate, humanize, isDecimal, type FieldErrors } from "./payroll-setup-kit"

type Method = SalaryComponent["calculationMethod"]
type Category = SalaryComponent["category"]
export type Applicability = "ALWAYS" | "IF_APPLICABLE"

/** One editable structure line; `key` is a client-only id for React lists. */
export type LineDraft = {
  key: string
  componentCode: string
  method: Method
  base: string
  amount: string
  percentage: string
  applicability: Applicability
  employmentType: string
}

const CATEGORY_ORDER: Category[] = ["EARNING", "DEDUCTION", "EMPLOYER_CONTRIBUTION"]
const CATEGORY_LABELS: Record<Category, string> = {
  EARNING: "Earnings",
  DEDUCTION: "Deductions",
  EMPLOYER_CONTRIBUTION: "Employer contributions",
}
const APPLICABILITY_OPTIONS = [
  { value: "ALWAYS", label: "Always" },
  { value: "IF_APPLICABLE", label: "If applicable" },
]
export const STRUCTURE_EMPLOYMENT_TYPE_OPTIONS = [
  ...LEAVE_POLICY_EMPLOYMENT_TYPE_OPTIONS,
  { value: "probation", label: "Probation" },
]

function usesComponentEligibility(method: Method) {
  return !["FIXED_AMOUNT", "PERCENTAGE", "FORMULA", "EMPLOYEE_SPECIFIC"].includes(method)
}

/** "1500000.00" → "1500000" for editing. */
export function editableDecimal(value: string | null | undefined) {
  if (!value) return ""
  return value.includes(".") ? value.replace(/0+$/, "").replace(/\.$/, "") : value
}

let lineCounter = 0
function nextKey() {
  lineCounter += 1
  return `line-${lineCounter}`
}

/** Methods a component may use on a structure line (mirrors the backend). */
export function allowedLineMethods(component: SalaryComponent): Method[] {
  return component.calculationMethod === "FIXED_AMOUNT" || component.calculationMethod === "PERCENTAGE"
    ? ["FIXED_AMOUNT", "PERCENTAGE"]
    : [component.calculationMethod]
}

export function lineFromComponent(component: SalaryComponent): LineDraft {
  return {
    key: nextKey(),
    componentCode: component.code,
    method: component.calculationMethod,
    base: component.calculationMethod === "PERCENTAGE" ? (component.calculationBase ?? "BASIC") : "",
    amount: "",
    percentage: "",
    applicability: "ALWAYS",
    employmentType: "",
  }
}

export function lineFromStructure(line: SalaryStructureLine): LineDraft {
  return {
    key: nextKey(),
    componentCode: line.component.code,
    method: line.calculationMethod,
    base: line.calculationBase ?? (line.calculationMethod === "PERCENTAGE" ? "BASIC" : ""),
    amount: editableDecimal(line.amount),
    percentage: editableDecimal(line.percentage),
    applicability: line.calculationMethod === "EMPLOYEE_SPECIFIC" ? "ALWAYS" : line.applicability,
    employmentType: line.calculationMethod === "EMPLOYEE_SPECIFIC" ? "" : line.applicableEmploymentType ?? "",
  }
}

export function toLineInputs(lines: LineDraft[]): SalaryStructureLineInput[] {
  return lines.map((line, index) => ({
    component_code: line.componentCode,
    calculation_method: line.method,
    calculation_base: line.method === "PERCENTAGE" ? line.base || "BASIC" : null,
    amount: line.method === "FIXED_AMOUNT" ? decimalOrNull(line.amount) : null,
    percentage: line.method === "PERCENTAGE" ? decimalOrNull(line.percentage) : null,
    applicability: line.applicability,
    applicable_employment_type: line.applicability === "IF_APPLICABLE" ? line.employmentType || null : null,
    display_order: (index + 1) * 10,
  }))
}

export function schemeHasApprovedVersion(scheme: StatutoryScheme | undefined) {
  return Boolean(scheme?.versions.some((version) => version.status === "APPROVED"))
}

/**
 * Checks the lines like the backend does. `errors` (keyed `<line key>.<field>`)
 * block saving; `warnings` (keyed the same way) only block submission or
 * point at missing statutory approvals; `summary` lists structure-level hints.
 */
export function checkLines(
  lines: LineDraft[],
  componentsByCode: Map<string, SalaryComponent>,
  schemes: StatutoryScheme[],
) {
  const errors: FieldErrors = {}
  const warnings: FieldErrors = {}
  const summary: string[] = []
  const basicLines = lines.filter((line) => line.method === "EMPLOYEE_SPECIFIC")
  if (basicLines.length !== 1)
    summary.push(
      basicLines.length
        ? `Only one employee-specific earning (Basic Salary) is allowed; this structure has ${basicLines.length}.`
        : "Add one employee-specific earning (Basic Salary) — a structure needs exactly one before it can be submitted.",
    )
  for (const line of lines) {
    const component = componentsByCode.get(line.componentCode)
    if (!component) {
      errors[`${line.key}.component`] = `Component ${line.componentCode} no longer exists; remove it.`
      continue
    }
    if (component.status !== "ACTIVE") errors[`${line.key}.component`] = `${component.code} is inactive; remove it or activate it first.`
    if (line.applicability === "IF_APPLICABLE" && !usesComponentEligibility(line.method) && !line.employmentType)
      errors[`${line.key}.applicability`] = "Choose an employment type for this line."
    if (line.method === "FIXED_AMOUNT") {
      const amount = decimalOrNull(line.amount)
      if (amount !== null && !isDecimal(amount)) errors[`${line.key}.amount`] = "Enter a positive number."
      else if (amount === null && !component.defaultAmount) warnings[`${line.key}.amount`] = "Needs an amount before submission."
    }
    if (line.method === "PERCENTAGE") {
      const pct = decimalOrNull(line.percentage)
      if (pct !== null && !isDecimal(pct)) errors[`${line.key}.percentage`] = "Enter a positive number."
      else if (pct !== null && Number(pct) > 1000) errors[`${line.key}.percentage`] = "Cannot exceed 1000%."
      else if (pct === null && !component.defaultPercentage)
        warnings[`${line.key}.percentage`] = "Needs a percentage before submission."
      if (component.category === "EARNING" && line.base === "GROSS")
        errors[`${line.key}.base`] = "An earning cannot be a percentage of gross."
    }
    if (component.calculationMethod === "STATUTORY" && component.statutorySchemeCode) {
      const scheme = schemes.find((item) => item.code === component.statutorySchemeCode)
      if (!scheme) warnings[`${line.key}.component`] = `Statutory scheme ${component.statutorySchemeCode} does not exist.`
      else if (!schemeHasApprovedVersion(scheme))
        warnings[`${line.key}.component`] = `${scheme.code} has no approved version yet; it will not be calculated until one is approved.`
    }
  }
  return { errors, warnings, summary }
}

/** Read-only text for lines whose method has no editable value. */
function methodNote(method: Method, component: SalaryComponent) {
  if (component.calculationConfig?.attendance_metric) return "From approved attendance"
  if (component.calculationConfig?.leave_type_code) return "From approved leave"
  switch (method) {
    case "EMPLOYEE_SPECIFIC":
      return "Set per employee"
    case "STATUTORY":
      return `Statutory · ${component.statutorySchemeCode ?? "—"}`
    case "VARIABLE":
    case "HOURLY_FORMULA":
    case "DAILY_RATE":
    case "INSTALMENT":
      return "Entered each period"
    case "CALCULATED":
      return "Calculated by payroll"
    case "FORMULA":
      return "Uses the earning formula"
    case "POLICY_BASED":
      return "From payroll policy"
    default:
      return humanize(method)
  }
}

export function StructureLinesEditor({
  lines,
  onChange,
  components,
  errors,
  warnings,
  showErrors,
  disabled,
}: {
  lines: LineDraft[]
  onChange: (lines: LineDraft[]) => void
  /** Every component (inactive ones too, so existing lines still resolve). */
  components: SalaryComponent[]
  errors: FieldErrors
  warnings: FieldErrors
  showErrors: boolean
  disabled?: boolean
}) {
  const byCode = React.useMemo(() => new Map(components.map((component) => [component.code, component])), [components])
  const used = new Set(lines.map((line) => line.componentCode))
  const available = components.filter((component) => component.status === "ACTIVE" && !used.has(component.code))

  const update = (key: string, patch: Partial<LineDraft>) =>
    onChange(lines.map((line) => (line.key === key ? { ...line, ...patch } : line)))
  const move = (index: number, delta: number) => {
    const target = index + delta
    if (target < 0 || target >= lines.length) return
    const next = [...lines]
    const [item] = next.splice(index, 1)
    next.splice(target, 0, item)
    onChange(next)
  }
  const remove = (key: string) => onChange(lines.filter((line) => line.key !== key))
  const add = (code: string) => {
    const component = byCode.get(code)
    if (!component || used.has(code)) return
    onChange([...lines, lineFromComponent(component)])
  }

  return (
    <div className="flex flex-col gap-3">
      {lines.length ? (
        <ol className="flex flex-col gap-2" aria-label="Structure components">
          {lines.map((line, index) => {
            const component = byCode.get(line.componentCode)
            const lineError = (field: string) => (showErrors ? errors[`${line.key}.${field}`] ?? null : null)
            const componentProblem = errors[`${line.key}.component`]
            const componentWarning = warnings[`${line.key}.component`]
            const valueWarning = warnings[`${line.key}.amount`] ?? warnings[`${line.key}.percentage`]
            const methods = component ? allowedLineMethods(component) : [line.method]
            const earning = component?.category === "EARNING"
            return (
              <li
                key={line.key}
                className={cn(
                  "grid gap-3 rounded-lg border border-border bg-background p-3 @md/drawer:grid-cols-2 @min-[52rem]/drawer:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,0.9fr)_auto] @min-[52rem]/drawer:items-start",
                  componentProblem && "border-rose-300 dark:border-rose-800",
                )}
              >
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span className="text-xs tabular-nums text-muted-foreground">{index + 1}.</span>
                    <span className="min-w-0 wrap-anywhere text-sm font-medium text-foreground">{component?.name ?? line.componentCode}</span>
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {line.componentCode} · {component ? humanize(component.category) : "Unknown"}
                  </div>
                  {componentProblem ? (
                    <p role="alert" className="mt-1 text-[11px] text-destructive">
                      {componentProblem}
                    </p>
                  ) : componentWarning ? (
                    <p className="mt-1 flex items-start gap-1 text-[11px] text-amber-700 dark:text-amber-300">
                      <Warning16Regular className="mt-px size-3.5 shrink-0" aria-hidden="true" />
                      {componentWarning}
                    </p>
                  ) : null}
                </div>

                <FormField label="Method">
                  {methods.length > 1 ? (
                    <FluentSelect
                      value={line.method}
                      ariaLabel={`${line.componentCode} method`}
                      disabled={disabled}
                      options={methods.map((method) => ({ value: method, label: humanize(method) }))}
                      onChange={(value) =>
                        update(line.key, {
                          method: value as Method,
                          base: value === "PERCENTAGE" ? line.base || component?.calculationBase || "BASIC" : line.base,
                        })
                      }
                    />
                  ) : (
                    <p className="py-1.5 text-sm text-foreground">{humanize(line.method)}</p>
                  )}
                </FormField>

                <div className="min-w-0">
                  {line.method === "FIXED_AMOUNT" ? (
                    <FormField
                      label="Amount"
                      error={lineError("amount")}
                      hint={component?.defaultAmount ? `Default ${formatAmount(component.defaultAmount)}` : undefined}
                    >
                      <Input
                        value={line.amount}
                        disabled={disabled}
                        inputMode="decimal"
                        aria-label={`${line.componentCode} amount`}
                        placeholder={component?.defaultAmount ? editableDecimal(component.defaultAmount) : "0"}
                        onChange={(_event, data) => update(line.key, { amount: data.value })}
                      />
                    </FormField>
                  ) : line.method === "PERCENTAGE" ? (
                    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
                      <FormField
                        label="Percentage"
                        error={lineError("percentage")}
                        hint={component?.defaultPercentage ? `Default ${formatRate(component.defaultPercentage)}` : undefined}
                      >
                        <Input
                          value={line.percentage}
                          disabled={disabled}
                          inputMode="decimal"
                          aria-label={`${line.componentCode} percentage`}
                          placeholder={component?.defaultPercentage ? editableDecimal(component.defaultPercentage) : "0"}
                          contentAfter={<span className="text-xs text-muted-foreground">%</span>}
                          onChange={(_event, data) => update(line.key, { percentage: data.value })}
                        />
                      </FormField>
                      <FormField label="Of" error={lineError("base")}>
                        {earning ? (
                          <p className="py-1.5 text-sm text-foreground">Basic</p>
                        ) : (
                          <FluentSelect
                            value={line.base || "BASIC"}
                            ariaLabel={`${line.componentCode} percentage of`}
                            disabled={disabled}
                            options={[
                              { value: "BASIC", label: "Basic" },
                              { value: "GROSS", label: "Gross" },
                            ]}
                            onChange={(value) => update(line.key, { base: value })}
                          />
                        )}
                      </FormField>
                    </div>
                  ) : (
                    <FormField label="Value">
                      <p className="py-1.5 text-sm text-muted-foreground">{component ? methodNote(line.method, component) : "—"}</p>
                    </FormField>
                  )}
                  {valueWarning && !lineError("amount") && !lineError("percentage") ? (
                    <p className="mt-1 flex items-start gap-1 text-[11px] text-amber-700 dark:text-amber-300">
                      <Warning16Regular className="mt-px size-3.5 shrink-0" aria-hidden="true" />
                      {valueWarning}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <FormField label="Applies" error={lineError("applicability")}>
                    <FluentSelect
                      value={line.method === "EMPLOYEE_SPECIFIC" ? "ALWAYS" : line.applicability}
                      ariaLabel={`${line.componentCode} applicability`}
                      disabled={disabled || line.method === "EMPLOYEE_SPECIFIC"}
                      options={APPLICABILITY_OPTIONS}
                      onChange={(value) => update(line.key, { applicability: value as Applicability, employmentType: "" })}
                    />
                  </FormField>
                  {line.applicability === "IF_APPLICABLE" && line.method !== "EMPLOYEE_SPECIFIC" ? (
                    usesComponentEligibility(line.method) ? (
                      <p className="text-xs text-muted-foreground">Uses the component’s eligibility rules.</p>
                    ) : (
                      <FormField label="Employment type">
                        <FluentSelect
                          value={line.employmentType}
                          ariaLabel={`${line.componentCode} employment type`}
                          disabled={disabled}
                          options={[{ value: "", label: "Select employment type" }, ...STRUCTURE_EMPLOYMENT_TYPE_OPTIONS]}
                          onChange={(employmentType) => update(line.key, { employmentType })}
                        />
                      </FormField>
                    )
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-1 @md/drawer:col-span-2 @md/drawer:justify-end @min-[52rem]/drawer:col-span-1 @min-[52rem]/drawer:pt-5">
                  <Button
                    appearance="subtle"
                    size="small"
                    icon={<ArrowUp20Regular />}
                    aria-label={`Move ${line.componentCode} up`}
                    title="Move up"
                    disabled={disabled || index === 0}
                    onClick={() => move(index, -1)}
                  />
                  <Button
                    appearance="subtle"
                    size="small"
                    icon={<ArrowDown20Regular />}
                    aria-label={`Move ${line.componentCode} down`}
                    title="Move down"
                    disabled={disabled || index === lines.length - 1}
                    onClick={() => move(index, 1)}
                  />
                  <Button
                    appearance="subtle"
                    size="small"
                    icon={<Delete20Regular />}
                    aria-label={`Remove ${line.componentCode}`}
                    title="Remove"
                    disabled={disabled}
                    onClick={() => remove(line.key)}
                  />
                </div>
              </li>
            )
          })}
        </ol>
      ) : (
        <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
          No components yet. Add Basic Salary first, then allowances, statutory deductions and employer contributions.
        </p>
      )}

      {!disabled ? (
        <FormField label="Add component" hint="Only active components that are not already in this structure are listed.">
          <Dropdown
            aria-label="Add component"
            className="!w-full !min-w-0 sm:!max-w-md"
            placeholder={available.length ? "Choose a component to add" : "Every active component is already added"}
            disabled={!available.length}
            value=""
            selectedOptions={[]}
            onOptionSelect={(_event, data) => {
              if (data.optionValue) add(data.optionValue)
            }}
          >
            {CATEGORY_ORDER.map((category) => {
              const options = available.filter((component) => component.category === category)
              if (!options.length) return null
              return (
                <OptionGroup key={category} label={CATEGORY_LABELS[category]}>
                  {options.map((component) => (
                    <Option key={component.code} value={component.code} text={`${component.code} — ${component.name}`}>
                      {component.code} — {component.name}
                    </Option>
                  ))}
                </OptionGroup>
              )
            })}
          </Dropdown>
        </FormField>
      ) : null}
    </div>
  )
}
