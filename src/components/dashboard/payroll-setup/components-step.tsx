"use client"

import * as React from "react"
import {
  Add20Regular,
  CheckmarkCircle20Regular,
  DismissCircle20Regular,
  Layer20Regular,
  LockClosed16Regular,
} from "@fluentui/react-icons"

import {
  ProfileErrorState,
  ProfileLoadingState,
  ProfileNotice,
  ProfileReadOnlyNote,
  RecordFilterChips,
} from "@/components/dashboard/employee-profile/profile-kit"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { FluentSelect } from "@/components/ui/fluent-select"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  COMPONENT_BASES,
  COMPONENT_CALCULATION_METHODS,
  COMPONENT_CATEGORIES,
  COMPONENT_FREQUENCIES,
  BENEFIT_VALUATION_OPTIONS,
  EARNING_ATTENDANCE_METRICS,
  payrollSetupApi,
  type SalaryComponent,
  type SaveSalaryComponentInput,
  type StatutoryScheme,
} from "@/lib/payroll-setup-api"
import { cn } from "@/lib/utils"

import {
  FormGrid,
  SelectField,
  SetupEmptyState,
  SetupStatusTag,
  SetupTable,
  StepSection,
  ToggleRow,
  decimalOrNull,
  formatAmount,
  formatRate,
  hasErrors,
  humanize,
  isDecimal,
  toOptions,
  useSetupAction,
  useSetupData,
  type FieldErrors,
  type SetupColumn,
  type StepProps,
} from "./payroll-setup-kit"

type Category = SalaryComponent["category"]
type Method = SalaryComponent["calculationMethod"]

const CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]*$/

const CATEGORY_LABELS: Record<Category, string> = {
  EARNING: "Earnings",
  DEDUCTION: "Deductions",
  EMPLOYER_CONTRIBUTION: "Employer contributions",
}

const METHOD_HINTS: Partial<Record<Method, string>> = {
  EMPLOYEE_SPECIFIC: "Amount set per employee (e.g. basic salary).",
  FIXED_AMOUNT: "Same amount for everyone unless a structure sets its own.",
  PERCENTAGE: "A percentage of basic (or gross, for deductions and employer contributions).",
  HOURLY_FORMULA: "Hourly rate × multiplier × approved hours.",
  DAILY_RATE: "Daily rate × days entered for the period (e.g. per diem).",
  VARIABLE: "Amount entered each period (e.g. bonus, commission).",
  FORMULA: "Calculate from payroll components in the period.",
  CALCULATED: "Calculated by payroll (e.g. arrears).",
  STATUTORY: "Calculated from an approved statutory scheme version.",
  INSTALMENT: "Recovered in instalments (loans, advances).",
  POLICY_BASED: "Calculated from a payroll policy.",
}

/** Inclusion flags shown in the table, in legal order. */
const FLAGS = [
  { key: "includeInGross", label: "Gross" },
  { key: "includeInPaye", label: "PAYE" },
  { key: "includeInPension", label: "Pension" },
  { key: "includeInSdl", label: "SDL" },
  { key: "includeInWcf", label: "WCF" },
] as const

function editableDecimal(value: string | null | undefined) {
  if (!value) return ""
  return value.includes(".") ? value.replace(/0+$/, "").replace(/\.$/, "") : value
}

/** "20% of basic", "Fixed · 150,000", "Statutory · PAYE" … */
function describeCalculation(component: SalaryComponent) {
  const method = component.calculationMethod
  const config = component.calculationConfig ?? {}
  switch (method) {
    case "FIXED_AMOUNT":
      return component.defaultAmount ? `Fixed · ${formatAmount(component.defaultAmount)}` : "Fixed amount"
    case "PERCENTAGE":
      return component.defaultPercentage
        ? `${formatRate(component.defaultPercentage)} of ${humanize(component.calculationBase ?? "BASIC").toLowerCase()}`
        : `Percentage of ${humanize(component.calculationBase ?? "BASIC").toLowerCase()}`
    case "HOURLY_FORMULA":
      return `Hourly × ${config.hourly_multiplier ? Number(config.hourly_multiplier) : "?"}${
        config.monthly_hours_divisor ? ` (÷ ${Number(config.monthly_hours_divisor)} h)` : ""
      }`
    case "DAILY_RATE":
      return config.daily_rate ? `Daily · ${formatAmount(config.daily_rate)}` : "Daily rate"
    case "POLICY_BASED":
      return config.policy_key ? `Policy · ${config.policy_key}` : "Policy based"
    case "FORMULA":
      return config.formula || "Formula"
    case "STATUTORY":
      return `Statutory · ${component.statutorySchemeCode ?? "—"}`
    default:
      return humanize(method)
  }
}

function FlagChips({ component }: { component: SalaryComponent }) {
  if (component.category !== "EARNING") return <span className="text-xs text-muted-foreground">Not in gross</span>
  return (
    <div className="flex flex-wrap gap-1">
      {FLAGS.map((flag) => {
        const on = component[flag.key]
        return (
          <span
            key={flag.key}
            title={`${on ? "Included in" : "Excluded from"} ${flag.label}`}
            className={cn(
              "inline-flex h-5 items-center rounded-full border px-1.5 text-[11px] font-medium",
              on
                ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300"
                : "border-border bg-muted/40 text-muted-foreground line-through",
            )}
          >
            {flag.label}
          </span>
        )
      })}
    </div>
  )
}

function yesNo(value: boolean) {
  return value ? "Yes" : <span className="text-muted-foreground">No</span>
}

/* ---------- Form ---------- */

type ComponentForm = {
  code: string
  name: string
  category: Category
  reportGroup: string
  method: Method
  base: string
  defaultAmount: string
  defaultPercentage: string
  hourlyMultiplier: string
  monthlyHoursDivisor: string
  dailyRate: string
  policyKey: string
  formula: string
  attendanceMetric: string
  leaveType: string
  annualAmount: string
  benefitValuation: string
  periodInputSource: string
  frequency: string
  schemeCode: string
  includeInPaye: boolean
  includeInPension: boolean
  includeInSdl: boolean
  includeInWcf: boolean
  includeInConsolidatedSalary: boolean
  allowOverride: boolean
  includeInGross: boolean
  prorate: boolean
  showOnPayslip: boolean
  treatmentNote: string
  displayOrder: string
  description: string
}

function toForm(component: SalaryComponent | null, category: Category): ComponentForm {
  const earning = (component?.category ?? category) === "EARNING"
  const config = component?.calculationConfig ?? {}
  return {
    code: component?.code ?? "",
    name: component?.name ?? "",
    category: component?.category ?? category,
    reportGroup: component?.reportGroup ?? "",
    method: component?.calculationMethod ?? "FIXED_AMOUNT",
    base: component?.calculationMethod === "HOURLY_FORMULA" ? "BASIC" : component?.calculationBase ?? "",
    defaultAmount: editableDecimal(component?.defaultAmount),
    defaultPercentage: editableDecimal(component?.defaultPercentage),
    hourlyMultiplier: editableDecimal(config.hourly_multiplier),
    monthlyHoursDivisor: editableDecimal(config.monthly_hours_divisor),
    dailyRate: editableDecimal(config.daily_rate),
    policyKey: config.policy_key ?? "",
    formula: config.formula ?? "",
    attendanceMetric: config.attendance_metric ?? "",
    leaveType: config.leave_type_code ?? "",
    annualAmount: editableDecimal(config.annual_amount),
    benefitValuation: config.benefit_valuation ?? "",
    periodInputSource: config.period_input_source ?? "",
    frequency: component?.frequency ?? "MONTHLY",
    schemeCode: component?.statutorySchemeCode ?? "",
    includeInPaye: component ? component.includeInPaye : earning,
    includeInPension: component ? component.includeInPension : earning,
    includeInSdl: component ? component.includeInSdl : earning,
    includeInWcf: component ? component.includeInWcf : earning,
    includeInConsolidatedSalary: component?.includeInConsolidatedSalary ?? false,
    allowOverride: component?.allowEmployeeOverride ?? false,
    includeInGross: component?.includeInGross ?? earning,
    prorate: component?.prorate ?? earning,
    showOnPayslip: component?.showOnPayslip ?? true,
    treatmentNote: component?.statutoryTreatmentNote ?? "",
    displayOrder: component ? String(component.displayOrder) : "",
    description: component?.description ?? "",
  }
}

function methodsFor(category: Category): Method[] {
  return COMPONENT_CALCULATION_METHODS.filter((method) => {
    if (method === "STATUTORY") return category !== "EARNING"
    if (method === "EMPLOYEE_SPECIFIC") return category === "EARNING"
    if (method === "FORMULA") return true
    return true
  })
}

/** Builds the request body; inclusion flags follow the law, not preference. */
function toInput(form: ComponentForm, component: SalaryComponent | null): SaveSalaryComponentInput {
  const earning = form.category === "EARNING"
  const method = form.method
  const usesBase = method === "PERCENTAGE" || method === "HOURLY_FORMULA"
  const config: NonNullable<SalaryComponent["calculationConfig"]> = {}
  if (method === "HOURLY_FORMULA") {
    config.hourly_multiplier = decimalOrNull(form.hourlyMultiplier)
    config.monthly_hours_divisor = decimalOrNull(form.monthlyHoursDivisor)
  }
  if (method === "DAILY_RATE") config.daily_rate = decimalOrNull(form.dailyRate)
  if (earning && (method === "DAILY_RATE" || method === "HOURLY_FORMULA")) {
    config.attendance_metric = EARNING_ATTENDANCE_METRICS.find(({ value }) => value === form.attendanceMetric)?.value
  }
  if (method === "POLICY_BASED") config.policy_key = form.policyKey.trim() || null
  if (method === "POLICY_BASED" && form.frequency === "ANNUAL" && form.leaveType) {
    config.leave_type_code = form.leaveType
    config.annual_amount = decimalOrNull(form.annualAmount)
  }
  if (method === "POLICY_BASED" && form.frequency === "MONTHLY" && earning && !form.includeInGross) {
    config.benefit_valuation = BENEFIT_VALUATION_OPTIONS.find(({ value }) => value === form.benefitValuation)?.value
  }
  if (method === "FORMULA") config.formula = form.formula.trim() || null
  if (earning && method === "VARIABLE") config.period_input_source = form.periodInputSource.trim().toUpperCase() || null
  const hasConfig = Object.values(config).some((value) => value !== null && value !== undefined && value !== "")
  return {
    expected_version: component?.version,
    code: form.code.trim().toUpperCase(),
    name: form.name.trim(),
    category: form.category,
    report_group: (earning && form.includeInGross ? ["ARREARS", "ACTING"] : form.category === "DEDUCTION" ? ["LOAN", "ADVANCE"] : [])
      .includes(form.reportGroup) ? form.reportGroup as SalaryComponent["reportGroup"] : null,
    calculation_method: method,
    calculation_base: usesBase ? form.base || null : null,
    default_amount: method === "FIXED_AMOUNT" ? decimalOrNull(form.defaultAmount) : null,
    default_percentage: method === "PERCENTAGE" ? decimalOrNull(form.defaultPercentage) : null,
    calculation_config: hasConfig ? config : null,
    frequency: method === "FORMULA" ? "MONTHLY" : form.frequency,
    statutory_scheme_code: method === "STATUTORY" ? form.schemeCode || null : null,
    include_in_gross: earning && form.includeInGross,
    include_in_paye: earning && form.includeInPaye,
    include_in_pension: earning && form.includeInPension,
    include_in_sdl: earning && form.includeInSdl,
    include_in_wcf: earning && form.includeInWcf,
    include_in_consolidated_salary: earning && form.includeInConsolidatedSalary,
    allow_employee_override: method === "STATUTORY" || method === "FORMULA" || Boolean(config.period_input_source) ? false : form.allowOverride,
    prorate: method === "FORMULA" ? false : form.prorate,
    show_on_payslip: form.code.trim().toUpperCase() === "BASIC" || form.category === "DEDUCTION" || method === "STATUTORY" || form.showOnPayslip,
    statutory_treatment_note: earning ? form.treatmentNote.trim() || null : null,
    display_order: form.displayOrder.trim() ? Number(form.displayOrder.trim()) : undefined,
    description: form.description.trim() || null,
  }
}

/**
 * Client-side mirror of the backend's `salaryComponentProblems` plus field
 * format checks, keyed by field so each message sits under its control.
 */
function validate(form: ComponentForm, isNew: boolean): FieldErrors {
  const errors: FieldErrors = {}
  if (form.method === "FORMULA" && !form.formula.trim()) errors.formula = "Enter an earning formula."
  if (form.method === "POLICY_BASED" && form.frequency === "ANNUAL" && form.leaveType && !(Number(form.annualAmount) > 0)) {
    errors.annualAmount = "Enter a positive allowance."
  }
  const earning = form.category === "EARNING"
  const method = form.method
  const code = form.code.trim().toUpperCase()
  if (isNew) {
    if (!code) errors.code = "Enter a code."
    else if (!CODE_PATTERN.test(code)) errors.code = 'Use capital letters, digits, "_" or "-".'
    else if (code.length > 40) errors.code = "Use at most 40 characters."
  }
  if (form.name.trim().length < 2) errors.name = "Enter a name (at least 2 characters)."
  if (earning) {
    const excluded = !form.includeInPaye || !form.includeInPension || !form.includeInSdl || !form.includeInWcf
    if (excluded && !form.treatmentNote.trim())
      errors.treatmentNote = "Record the legal basis for excluding this earning from PAYE, pension, SDL or WCF."
  }
  if (method === "STATUTORY") {
    if (earning) errors.method = "Statutory components are deductions or employer contributions."
    if (!form.schemeCode) errors.schemeCode = "Choose the statutory scheme this component carries."
  }
  if (method === "EMPLOYEE_SPECIFIC" && !earning)
    errors.method = "Employee-specific amounts are for earnings such as Basic Salary."
  if ((method === "PERCENTAGE" || method === "HOURLY_FORMULA") && !form.base)
    errors.base = "Choose what the component is calculated from (basic or gross)."
  if (method === "PERCENTAGE" && earning && form.base === "GROSS")
    errors.base = "An earning cannot be a percentage of gross; use basic."
  if (method === "HOURLY_FORMULA" && !decimalOrNull(form.hourlyMultiplier))
    errors.hourlyMultiplier = "Enter the hourly multiplier (e.g. 1.5)."
  const decimals: Array<[keyof ComponentForm, boolean]> = [
    ["defaultAmount", method === "FIXED_AMOUNT"],
    ["defaultPercentage", method === "PERCENTAGE"],
    ["hourlyMultiplier", method === "HOURLY_FORMULA"],
    ["monthlyHoursDivisor", method === "HOURLY_FORMULA"],
    ["dailyRate", method === "DAILY_RATE"],
  ]
  for (const [key, applies] of decimals) {
    const value = decimalOrNull(String(form[key]))
    if (applies && value !== null && !isDecimal(value)) errors[key] = "Enter a positive number."
  }
  if (method === "PERCENTAGE" && !errors.defaultPercentage) {
    const pct = decimalOrNull(form.defaultPercentage)
    if (pct !== null && Number(pct) > 1000) errors.defaultPercentage = "A percentage cannot exceed 1000."
  }
  if (form.displayOrder.trim() && !/^\d+$/.test(form.displayOrder.trim())) errors.displayOrder = "Enter a whole number."
  return errors
}

/* ---------- Step ---------- */

type ComponentsData = { components: SalaryComponent[]; schemes: StatutoryScheme[] }

async function loadComponents(token: string): Promise<ComponentsData> {
  const [components, schemes] = await Promise.all([
    payrollSetupApi.listComponents(token),
    payrollSetupApi.listSchemes(token).catch(() => [] as StatutoryScheme[]),
  ])
  return { components, schemes }
}

/** Step 4: salary components (earnings, deductions, employer contributions). */
export function ComponentsStep({ permissions, onChanged }: StepProps) {
  const query = useSetupData(loadComponents, permissions.ready && permissions.canRead)
  const [category, setCategory] = React.useState<Category>("EARNING")
  const [editing, setEditing] = React.useState<SalaryComponent | "new" | null>(null)

  const components = React.useMemo(() => query.data?.components ?? [], [query.data])
  const schemes = query.data?.schemes ?? []
  const rows = components.filter((component) => component.category === category)
  const counts = Object.fromEntries(
    COMPONENT_CATEGORIES.map((value) => [value, components.filter((component) => component.category === value).length]),
  ) as Record<Category, number>

  const columns: SetupColumn<SalaryComponent>[] = [
    {
      key: "code",
      header: "Code",
      className: "min-w-32",
      cell: (row) => (
        <span className="inline-flex items-center gap-1 font-medium">
          {row.code}
          {row.isSystem ? <LockClosed16Regular aria-label="System component" className="text-muted-foreground" /> : null}
        </span>
      ),
    },
    { key: "name", header: "Name", cell: (row) => row.name, className: "min-w-44" },
    {
      key: "calculation",
      header: "Calculation",
      className: "min-w-36",
      cell: (row) => describeCalculation(row),
    },
    { key: "flags", header: "Included in", cell: (row) => <FlagChips component={row} />, className: "min-w-52" },
    { key: "override", header: "Override", cell: (row) => yesNo(row.allowEmployeeOverride) },
    { key: "prorate", header: "Prorate", cell: (row) => yesNo(row.prorate) },
    { key: "payslip", header: "Payslip", cell: (row) => yesNo(row.showOnPayslip) },
    { key: "status", header: "Status", cell: (row) => <div className="flex flex-wrap items-center gap-1">
      <SetupStatusTag status={row.pendingRule ? "PENDING_APPROVAL" : row.approvedEarningIsFuture ? "SCHEDULED" : row.status} />
      {row.category === "EARNING" && (row.status === "ACTIVE" || row.approvedEarningIsFuture) && row.hasActiveGlMapping === false ? (
        <a className="text-xs underline" href="?step=accounting" onClick={(event) => event.stopPropagation()}>Map GL</a>
      ) : null}
    </div> },
  ]

  const addButton = permissions.canWrite ? (
    <Button appearance="primary" icon={<Add20Regular />} onClick={() => setEditing("new")}>
      Add component
    </Button>
  ) : null

  return (
    <StepSection
      title="Salary components"
      description="Set how pay components are calculated, which statutory bases they affect, and what employees see on their payslips."
      actions={addButton}
    >
      {query.loading && !query.data ? (
        <ProfileLoadingState label="Loading salary components…" />
      ) : query.error && !query.data ? (
        <ProfileErrorState message={query.error} onRetry={() => void query.reload()} />
      ) : (
        <>
          <RecordFilterChips<Category>
            ariaLabel="Component category"
            value={category}
            onChange={setCategory}
            options={COMPONENT_CATEGORIES.map((value) => ({ value, label: CATEGORY_LABELS[value], count: counts[value] }))}
          />
          <SetupTable
            ariaLabel={`${CATEGORY_LABELS[category]} components`}
            rows={rows}
            columns={columns}
            rowKey={(row) => row.id}
            onRowClick={(row) => setEditing(row)}
            empty={
              <SetupEmptyState
                icon={<Layer20Regular />}
                title={`No ${CATEGORY_LABELS[category].toLowerCase()} yet`}
                description="Add the components this company pays or deducts."
                action={addButton ?? undefined}
              />
            }
          />
        </>
      )}

      {editing ? (
        <ComponentDrawer
          key={editing === "new" ? `new-${category}` : editing.id}
          component={editing === "new" ? null : editing}
          defaultCategory={category}
          schemes={schemes}
          canWrite={permissions.canWrite}
          canReview={permissions.canWrite || permissions.canApproveStructures}
          onClose={() => setEditing(null)}
          onSaved={(saved, close) => {
            query.setData((current) => {
              if (!current) return current
              const exists = current.components.some((row) => row.id === saved.id)
              const list = exists
                ? current.components.map((row) => (row.id === saved.id ? saved : row))
                : [...current.components, saved]
              return {
                ...current,
                components: [...list].sort(
                  (a, b) => a.category.localeCompare(b.category) || a.displayOrder - b.displayOrder || a.code.localeCompare(b.code),
                ),
              }
            })
            onChanged()
            if (saved.category !== category) setCategory(saved.category)
            if (close) setEditing(null)
            else setEditing(saved)
          }}
        />
      ) : null}
    </StepSection>
  )
}

/* ---------- Drawer ---------- */

function ComponentDrawer({
  component,
  defaultCategory,
  schemes,
  canWrite,
  canReview,
  onClose,
  onSaved,
}: {
  component: SalaryComponent | null
  defaultCategory: Category
  schemes: StatutoryScheme[]
  canWrite: boolean
  canReview: boolean
  onClose: () => void
  onSaved: (component: SalaryComponent, close: boolean) => void
}) {
  const initial = React.useMemo(() => toForm(
    component?.pendingRule ? { ...component, ...component.pendingRule.settings } : component,
    defaultCategory,
  ), [component, defaultCategory])
  const [form, setForm] = React.useState<ComponentForm>(initial)
  const [showErrors, setShowErrors] = React.useState(false)
  const [effectiveFrom, setEffectiveFrom] = React.useState("")
  const [showHistory, setShowHistory] = React.useState(false)
  const { busy, run } = useSetupAction()

  const isNew = !component
  const locked = Boolean(component?.isSystem)
  const pendingRule = component?.pendingRule
  const readOnly = !canWrite || Boolean(pendingRule)
  const earning = form.category === "EARNING"
  const errors = validate(form, isNew)
  const dirty = JSON.stringify(form) !== JSON.stringify(initial)
  const fieldError = (key: string) => (showErrors ? errors[key] ?? null : null)
  const excluded = earning && (!form.includeInPaye || !form.includeInPension || !form.includeInSdl || !form.includeInWcf)
  const requiredOnPayslip = form.code.trim().toUpperCase() === "BASIC" || form.category === "DEDUCTION" || form.method === "STATUTORY"
  const history = useSetupData(
    (token) => component ? payrollSetupApi.earningRules(token, component.id) : Promise.resolve([]),
    showHistory && Boolean(component) && earning,
  )
  const leaveAllowance = earning && form.method === "POLICY_BASED" && form.frequency === "ANNUAL"
  const leaveTypes = useSetupData(payrollSetupApi.earningLeaveTypes, leaveAllowance)

  const set = <K extends keyof ComponentForm>(key: K, value: ComponentForm[K]) =>
    setForm((current) => ({ ...current, [key]: value }))

  function changeCategory(next: Category) {
    setForm((current) => {
      const isEarning = next === "EARNING"
      const methods = methodsFor(next)
      return {
        ...current,
        category: next,
        method: methods.includes(current.method) ? current.method : "FIXED_AMOUNT",
        base: isEarning && current.base === "GROSS" ? "BASIC" : current.base,
        includeInPaye: isEarning,
        includeInGross: isEarning,
        includeInPension: isEarning,
        includeInSdl: isEarning,
        includeInWcf: isEarning,
        prorate: isEarning ? current.prorate : false,
      }
    })
  }

  function changeMethod(next: Method) {
    setForm((current) => ({
      ...current,
      method: next,
      attendanceMetric: next === current.method ? current.attendanceMetric : "",
      base: next === "HOURLY_FORMULA" ? "BASIC" : next === "PERCENTAGE" ? current.base || "BASIC" : current.base,
      allowOverride: next === "STATUTORY" || next === "FORMULA" ? false : current.allowOverride,
      prorate: next === "FORMULA" ? false : current.prorate,
      frequency: next === "FORMULA" ? "MONTHLY" : current.frequency,
    }))
  }

  async function save() {
    setShowErrors(true)
    if (hasErrors(errors)) return
    const body = toInput(form, component)
    if (earning && effectiveFrom) body.effective_from = effectiveFrom
    const saved = await run(
      "save",
      (token) =>
        component ? payrollSetupApi.updateComponent(token, component.id, body) : payrollSetupApi.createComponent(token, body),
      { success: earning ? "Earning rule sent for approval" : component ? "Salary component saved" : "Salary component added", failure: "The component could not be saved" },
    )
    if (saved) onSaved(saved, true)
  }

  async function reviewRule(decision: "approve" | "reject") {
    if (!component || !pendingRule) return
    const saved = await run(
      decision,
      async (token) => {
        await payrollSetupApi.reviewEarningRule(token, component.id, pendingRule.id, decision)
        return (await payrollSetupApi.listComponents(token)).find(({ id }) => id === component.id)
      },
      { success: decision === "approve" ? "Earning rule approved" : "Earning rule rejected" },
    )
    if (saved) onSaved(saved, true)
  }

  async function toggleStatus() {
    if (!component) return
    const activating = component.status !== "ACTIVE"
    const ok = await fluentConfirm(
      activating
        ? `Activate ${component.code}? It becomes available to salary structures.`
        : `Deactivate ${component.code}? This is refused while a draft, pending or active salary structure uses it — remove it from those structures first.`,
      { title: activating ? "Activate component" : "Deactivate component", confirmLabel: activating ? "Activate" : "Deactivate" },
    )
    if (!ok) return
    const saved = await run(
      "status",
      (token) =>
        activating ? payrollSetupApi.activateComponent(token, component.id) : payrollSetupApi.deactivateComponent(token, component.id),
      { success: activating ? "Component activated" : "Component deactivated" },
    )
    if (saved) onSaved(saved, false)
  }

  const schemeOptions = schemes.map((scheme) => {
    const approved = scheme.versions.some((version) => version.status === "APPROVED")
    return {
      value: scheme.code,
      label: `${scheme.code} — ${scheme.name}${approved ? "" : " (no approved version)"}`,
    }
  })
  if (form.schemeCode && !schemeOptions.some((option) => option.value === form.schemeCode))
    schemeOptions.unshift({ value: form.schemeCode, label: form.schemeCode })
  const selectedScheme = schemes.find((scheme) => scheme.code === form.schemeCode)
  const schemeUnapproved = selectedScheme && !selectedScheme.versions.some((version) => version.status === "APPROVED")

  const methodOptions = toOptions(methodsFor(form.category))
  if (!methodOptions.some((option) => option.value === form.method))
    methodOptions.unshift({ value: form.method, label: humanize(form.method) })
  const baseOptions = toOptions(form.method === "HOURLY_FORMULA" || (earning && form.method === "PERCENTAGE") ? ["BASIC"] : COMPONENT_BASES)

  const lockedField = readOnly || locked

  return (
    <AppDrawer
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      size="md"
      icon={<Layer20Regular />}
      title={component ? `${component.code} · ${component.name}` : "Add salary component"}
      description={component ? `${humanize(component.category)}${component.isSystem ? " · system component" : ""}` : "An earning, deduction or employer contribution."}
      headerAside={component ? <SetupStatusTag status={component.status} /> : undefined}
      busy={busy !== null}
      dirty={canWrite && dirty}
      footer={
        <>
          <Button appearance="secondary" onClick={onClose} disabled={busy !== null}>
            {canWrite ? "Cancel" : "Close"}
          </Button>
          {canWrite && component && !pendingRule && !(component.initialEarningReviewRequired && !component.earningRuleId) ? (
            <Button
              appearance="secondary"
              icon={component.status === "ACTIVE" ? <DismissCircle20Regular /> : <CheckmarkCircle20Regular />}
              disabled={busy !== null || dirty}
              title={dirty ? "Save or discard your changes first" : undefined}
              onClick={() => void toggleStatus()}
            >
              {busy === "status" ? "Updating…" : component.status === "ACTIVE" ? "Deactivate" : "Activate"}
            </Button>
          ) : null}
          {canReview && pendingRule ? (
            <>
              <Button disabled={busy !== null} onClick={() => void reviewRule("reject")}>Reject change</Button>
              <Button appearance="primary" disabled={busy !== null} onClick={() => void reviewRule("approve")}>Approve change</Button>
            </>
          ) : canWrite && !pendingRule ? (
            <Button appearance="primary" disabled={busy !== null || (!isNew && !dirty)} onClick={() => void save()}>
              {busy === "save" ? "Saving…" : earning ? "Send for approval" : isNew ? "Add component" : "Save changes"}
            </Button>
          ) : null}
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {pendingRule && component ? (
          <ProfileNotice tone="info">
            Pending change effective {pendingRule.effectiveFrom}. {pendingRule.settings.name} · {describeCalculation({ ...component, ...pendingRule.settings })}.
          </ProfileNotice>
        ) : !canWrite ? <ProfileReadOnlyNote>You can view salary components but not change them.</ProfileReadOnlyNote> : null}
        {component && earning ? (
          <details onToggle={(event) => setShowHistory(event.currentTarget.open)}>
            <summary className="cursor-pointer text-sm font-medium">Earning rule history</summary>
            {history.loading ? <p className="mt-2 text-sm">Loading history…</p> : history.error ? <p className="mt-2 text-sm">{history.error}</p> : (
              <ul className="mt-2 space-y-2 text-sm">
                {history.data?.length ? history.data.map((rule) => (
                  <li key={rule.id}>{rule.effectiveFrom === "0001-01-01" ? "Original rule" : rule.effectiveFrom} · {humanize(rule.status)} · {describeCalculation({ ...component, ...rule.settings })}</li>
                )) : <li>Original rule</li>}
              </ul>
            )}
          </details>
        ) : null}
        {locked && !readOnly ? (
          <ProfileReadOnlyNote>
            System component: its category, calculation method, statutory scheme and inclusion flags are fixed by law and cannot be
            changed. You can still edit the name, payslip, proration and description.
          </ProfileReadOnlyNote>
        ) : null}
        {showErrors && hasErrors(errors) ? (
          <ProfileNotice tone="danger">Fix the highlighted fields before saving.</ProfileNotice>
        ) : null}

        <section className="flex flex-col gap-3" aria-labelledby="component-basics">
          <h3 id="component-basics" className="text-sm font-semibold text-foreground">Basics</h3>
          <FormGrid>
            {earning && !pendingRule && canWrite ? (
              <FormField label="Effective from" hint="Leave blank to use today. Recurring earnings use the approved rate for each payable date.">
                <Input type="date" value={effectiveFrom} onChange={(_event, data) => setEffectiveFrom(data.value)} />
              </FormField>
            ) : null}
            <FormField
              label="Code"
              required
              error={fieldError("code")}
              hint={isNew ? "Capital letters, digits, _ or -. It cannot change later." : "The code cannot change; structures and employee records refer to it."}
            >
              <Input
                value={form.code}
                disabled={readOnly || !isNew}
                maxLength={40}
                onChange={(_event, data) => set("code", data.value.toUpperCase())}
              />
            </FormField>
            <FormField label="Name" required error={fieldError("name")}>
              <Input value={form.name} disabled={readOnly} maxLength={150} onChange={(_event, data) => set("name", data.value)} />
            </FormField>
            <SelectField
              label="Category"
              required
              value={form.category}
              onChange={(value) => changeCategory(value as Category)}
              options={COMPONENT_CATEGORIES.map((value) => ({ value, label: humanize(value) }))}
              disabled={lockedField}
            />
            <SelectField
              label="Frequency"
              required
              value={form.frequency}
              onChange={(value) => set("frequency", value)}
              options={toOptions(COMPONENT_FREQUENCIES)}
              disabled={readOnly}
            />
          </FormGrid>
        </section>

        <section className="flex flex-col gap-3" aria-labelledby="component-calculation">
          <h3 id="component-calculation" className="text-sm font-semibold text-foreground">Calculation</h3>
          <FormGrid>
            <SelectField
              label="Calculation method"
              required
              value={form.method}
              onChange={(value) => changeMethod(value as Method)}
              options={methodOptions}
              disabled={lockedField}
              error={fieldError("method")}
              hint={METHOD_HINTS[form.method]}
            />
            {earning && (form.method === "DAILY_RATE" || form.method === "HOURLY_FORMULA") ? (
              <SelectField
                label="Attendance source"
                value={form.attendanceMetric}
                onChange={(value) => set("attendanceMetric", value)}
                options={[{ value: "", label: "No attendance source" }, ...EARNING_ATTENDANCE_METRICS.filter(({ value }) => (value === "qualifying_shift_work") === (form.method === "DAILY_RATE"))]}
                placeholder={form.method === "DAILY_RATE" ? "Enter days through period inputs" : "Choose an approved attendance source"}
                disabled={readOnly}
              />
            ) : null}
            {form.method === "PERCENTAGE" || form.method === "HOURLY_FORMULA" ? (
              <SelectField
                label="Calculated from"
                required
                value={form.base}
                onChange={(value) => set("base", value)}
                options={baseOptions}
                disabled={readOnly}
                error={fieldError("base")}
              />
            ) : null}
            {form.category === "EARNING" && form.method === "VARIABLE" ? (
              <FormField label="Approved input source" hint="Enter MANUAL, HRMS_REWARD, or the external import source code. This source controls who can enter period inputs under the approved rule.">
                <Input value={form.periodInputSource} disabled={readOnly} maxLength={20}
                  pattern="[A-Za-z0-9][A-Za-z0-9_\-]{0,19}" onChange={(_, data) => set("periodInputSource", data.value)} />
              </FormField>
            ) : null}
            {form.method === "FIXED_AMOUNT" ? (
              <FormField label="Default amount" error={fieldError("defaultAmount")} hint="Structures can set their own amount.">
                <Input
                  value={form.defaultAmount}
                  disabled={readOnly}
                  inputMode="decimal"
                  onChange={(_event, data) => set("defaultAmount", data.value)}
                />
              </FormField>
            ) : null}
            {form.method === "PERCENTAGE" ? (
              <FormField label="Default percentage" error={fieldError("defaultPercentage")} hint="For example 20 for 20%.">
                <Input
                  value={form.defaultPercentage}
                  disabled={readOnly}
                  inputMode="decimal"
                  contentAfter={<span className="text-xs text-muted-foreground">%</span>}
                  onChange={(_event, data) => set("defaultPercentage", data.value)}
                />
              </FormField>
            ) : null}
            {form.method === "HOURLY_FORMULA" ? (
              <>
                <FormField label="Hourly multiplier" required error={fieldError("hourlyMultiplier")} hint="For example 1.5 for time and a half.">
                  <Input
                    value={form.hourlyMultiplier}
                    disabled={readOnly}
                    inputMode="decimal"
                    onChange={(_event, data) => set("hourlyMultiplier", data.value)}
                  />
                </FormField>
                <FormField
                  label="Monthly hours divisor"
                  error={fieldError("monthlyHoursDivisor")}
                  hint="Hours used to turn the monthly base into an hourly rate (e.g. 195)."
                >
                  <Input
                    value={form.monthlyHoursDivisor}
                    disabled={readOnly}
                    inputMode="decimal"
                    onChange={(_event, data) => set("monthlyHoursDivisor", data.value)}
                  />
                </FormField>
              </>
            ) : null}
            {form.method === "DAILY_RATE" ? (
              <FormField label="Daily rate" error={fieldError("dailyRate")} hint={form.attendanceMetric ? "Amount paid for each qualifying shift." : "Amount paid per day entered for the period."}>
                <Input value={form.dailyRate} disabled={readOnly} inputMode="decimal" onChange={(_event, data) => set("dailyRate", data.value)} />
              </FormField>
            ) : null}
            {leaveAllowance ? (
              <>
                <SelectField label="Approved leave trigger" value={form.leaveType} onChange={(value) => set("leaveType", value)}
                  options={[{ value: "", label: "Enter the allowance through period inputs" }, ...(leaveTypes.data ?? []).map(({ code, name }) => ({ value: code, label: name }))]}
                  disabled={readOnly || leaveTypes.loading} error={leaveTypes.error} />
                {form.leaveType ? (
                  <FormField label="Annual allowance amount" required error={fieldError("annualAmount")}>
                    <Input value={form.annualAmount} inputMode="decimal" disabled={readOnly} onChange={(_event, data) => set("annualAmount", data.value)} />
                  </FormField>
                ) : null}
              </>
            ) : form.method === "POLICY_BASED" && earning && !form.includeInGross && form.frequency === "MONTHLY" ? (
              <SelectField label="Benefit valuation" value={form.benefitValuation} onChange={(value) => {
                setForm((current) => ({ ...current, benefitValuation: value, allowOverride: Boolean(value) || current.allowOverride }))
              }} options={[{ value: "", label: "Enter an approved amount for each employee" }, ...BENEFIT_VALUATION_OPTIONS]} disabled={readOnly} />
            ) : form.method === "POLICY_BASED" ? (
              <FormField label="Policy key" hint="The payroll policy that calculates this component.">
                <Input value={form.policyKey} disabled={readOnly} maxLength={60} onChange={(_event, data) => set("policyKey", data.value)} />
              </FormField>
            ) : null}
            {form.method === "FORMULA" ? (
              <FormField label="Formula" required error={fieldError("formula")} hint="Use earning codes in brackets, for example [BASIC] * 0.05. The amounts already reflect period proration.">
                <Input value={form.formula} disabled={readOnly} maxLength={300} onChange={(_event, data) => set("formula", data.value)} />
              </FormField>
            ) : null}
            {form.method === "STATUTORY" ? (
              <SelectField
                label="Statutory scheme"
                required
                value={form.schemeCode}
                onChange={(value) => set("schemeCode", value)}
                options={schemeOptions}
                disabled={lockedField}
                placeholder="Choose a scheme"
                error={fieldError("schemeCode")}
                hint={schemeUnapproved ? "This scheme has no approved version yet; it will not be calculated until one is approved." : undefined}
              />
            ) : null}
          </FormGrid>
        </section>

        <section className="flex flex-col gap-3" aria-labelledby="component-statutory">
          <h3 id="component-statutory" className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            Statutory treatment
            {locked ? <LockClosed16Regular aria-label="Locked" className="text-muted-foreground" /> : null}
          </h3>
          {earning ? (
            <>
              <p className="text-xs text-muted-foreground">
                Cash earnings increase gross and net pay. Set the statutory bases for each earning and record the legal basis for any exclusions.
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                <ToggleRow label="Include in gross pay" description="Turn off for a non-cash benefit." checked={form.includeInGross}
                  disabled={lockedField} onChange={(checked) => { set("includeInGross", checked); if (!checked) set("reportGroup", "") }} />
                <ToggleRow
                  label="PAYE (taxable income)"
                  checked={form.includeInPaye}
                  disabled={lockedField}
                  onChange={(checked) => set("includeInPaye", checked)}
                />
                <ToggleRow
                  label="Pension base"
                  checked={form.includeInPension}
                  disabled={lockedField}
                  onChange={(checked) => set("includeInPension", checked)}
                />
                <ToggleRow label="SDL base" checked={form.includeInSdl} disabled={lockedField} onChange={(checked) => set("includeInSdl", checked)} />
                <ToggleRow label="WCF base" checked={form.includeInWcf} disabled={lockedField} onChange={(checked) => set("includeInWcf", checked)} />
                <ToggleRow label="Consolidated salary" description="Include this contractual earning in the consolidated salary base used by schemes such as ZHSF." checked={form.includeInConsolidatedSalary} disabled={lockedField} onChange={(checked) => set("includeInConsolidatedSalary", checked)} />
              </div>
              {excluded || form.treatmentNote.trim() ? (
                <FormField
                  label="Legal basis for the exclusion"
                  required={excluded}
                  error={fieldError("treatmentNote")}
                  hint="Cite the provision or ruling (e.g. TRA practice note) that exempts this earning."
                >
                  <Textarea
                    formatting={false}
                    value={form.treatmentNote}
                    disabled={readOnly}
                    maxLength={2000}
                    onChange={(_event, data) => set("treatmentNote", data.value)}
                  />
                </FormField>
              ) : null}
              {excluded ? (
                <ProfileNotice tone="warning">
                  This earning is excluded from a statutory base. Confirm the exemption with the relevant authority before running payroll.
                </ProfileNotice>
              ) : null}
            </>
          ) : (
            <p className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
              Deductions and employer contributions are not part of gross salary or any statutory base, so they carry no inclusion flags.
            </p>
          )}
        </section>

        <section className="flex flex-col gap-3" aria-labelledby="component-behaviour">
          <h3 id="component-behaviour" className="text-sm font-semibold text-foreground">Behaviour</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            <ToggleRow
              label="Allow employee override"
              description={form.method === "STATUTORY" ? "Statutory amounts cannot be overridden." : "HR can set a different amount for one employee."}
              checked={form.allowOverride && form.method !== "STATUTORY" && !(form.method === "VARIABLE" && form.periodInputSource.trim())}
              disabled={readOnly || form.method === "STATUTORY" || form.method === "FORMULA" || Boolean(form.method === "VARIABLE" && form.periodInputSource.trim()) || Boolean(form.benefitValuation && !form.includeInGross && form.method === "POLICY_BASED" && form.frequency === "MONTHLY")}
              onChange={(checked) => set("allowOverride", checked)}
            />
            <ToggleRow
              label="Prorate"
              description="Reduce for partial periods (joiners, leavers, unpaid days)."
              checked={form.prorate}
              disabled={readOnly || form.method === "FORMULA"}
              onChange={(checked) => set("prorate", checked)}
            />
            <ToggleRow
              label="Show on payslip"
              checked={requiredOnPayslip || form.showOnPayslip}
              disabled={readOnly || requiredOnPayslip}
              onChange={(checked) => set("showOnPayslip", checked)}
            />
          </div>
          <FormGrid>
            {form.category === "DEDUCTION" || (form.category === "EARNING" && form.includeInGross) ? (
              <FormField label="Payroll report group">
                <FluentSelect value={form.reportGroup} onChange={(value) => set("reportGroup", value)} options={[
                  { value: "", label: "Default for component category" },
                  ...(form.category === "EARNING" ? [
                    { value: "ARREARS", label: "Salary arrears" },
                    { value: "ACTING", label: "Acting allowance" },
                  ] : [
                    { value: "LOAN", label: "Loan repayment" },
                    { value: "ADVANCE", label: "Salary advance" },
                  ]),
                ]} />
              </FormField>
            ) : null}
            <FormField label="Display order" error={fieldError("displayOrder")} hint="Lower numbers appear first on payslips and payroll reports.">
              <Input
                value={form.displayOrder}
                disabled={readOnly}
                inputMode="numeric"
                onChange={(_event, data) => set("displayOrder", data.value)}
              />
            </FormField>
          </FormGrid>
          <FormField label="Description">
            <Textarea
              formatting={false}
              value={form.description}
              disabled={readOnly}
              maxLength={2000}
              onChange={(_event, data) => set("description", data.value)}
            />
          </FormField>
        </section>
      </div>
    </AppDrawer>
  )
}
