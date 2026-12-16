"use client"

import * as React from "react"
import { CheckmarkCircle20Regular, Save20Regular } from "@fluentui/react-icons"

import { ProfileErrorState, ProfileLoadingState, ProfileNotice } from "@/components/dashboard/employee-profile/profile-kit"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import {
  payrollSetupApi,
  type EmployerSector,
  type PayrollSettingsResponse,
  type SavePayrollSettingsInput,
} from "@/lib/payroll-setup-api"

import {
  FormGrid,
  SelectField,
  SetupStatusTag,
  StepSection,
  ToggleRow,
  formatDateTime,
  formatDate,
  hasErrors,
  toOptions,
  useSetupAction,
  useSetupData,
  type FieldErrors,
  type StepProps,
} from "./payroll-setup-kit"

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
]

const JURISDICTION_LABELS: Record<string, string> = {
  TZ_MAINLAND: "Tanzania Mainland",
  TZ_ZANZIBAR: "Zanzibar",
}

const EMPLOYER_SECTOR_OPTIONS = [
  { value: "", label: "Not set" },
  { value: "PRIVATE", label: "Private" },
  { value: "PUBLIC", label: "Public" },
]

const EMPLOYER_SECTOR_HINTS: Record<string, string> = {
  "": "Sector-specific schemes (NSSF, PSSSF) cannot be decided until this is set.",
  PRIVATE: "Private-sector schemes such as NSSF apply; public-sector schemes such as PSSSF do not.",
  PUBLIC: "Public-sector schemes such as PSSSF apply; private-sector schemes such as NSSF do not.",
}

const PRORATION_HINTS: Record<string, string> = {
  CALENDAR_DAYS: "Divide eligible calendar days by calendar days in the period.",
  WORKING_DAYS: "Divide eligible working days by working days in the period. Weekends and company-wide non-working holidays are excluded.",
  FIXED_30_DAYS: "Divide eligible calendar days by 30 for a partial period, capped at full monthly pay.",
}

type FormState = {
  country_code: string
  jurisdiction_code: string
  employer_sector: string
  currency: string
  payroll_frequency: string
  financial_year_start_month: string
  opening_period_start: string
  processing_lead_days: string
  automatic_preparer_id: string
  run_reference_format: string
  payment_day: string
  cutoff_day: string
  proration_method: string
  decimal_precision: string
  rounding_mode: NonNullable<SavePayrollSettingsInput["rounding_mode"]>
  payment_method: string
  negative_net_salary_policy: string
  payroll_approval_required: boolean
  salary_structure_approval_required: boolean
  automatic_employee_enrollment: boolean
  automatic_enrollment_preparer_id: string
  allow_self_approval: boolean
}

function toForm(settings: PayrollSettingsResponse["settings"]): FormState {
  return {
    country_code: settings.countryCode,
    jurisdiction_code: settings.jurisdictionCode,
    employer_sector: settings.employerSector ?? "",
    currency: settings.currency,
    payroll_frequency: settings.payrollFrequency,
    financial_year_start_month: String(settings.financialYearStartMonth),
    opening_period_start: settings.openingPeriodStart ?? "",
    processing_lead_days: String(settings.processingLeadDays ?? 0),
    automatic_preparer_id: String(settings.automaticPreparerId ?? ""),
    run_reference_format: settings.runReferenceFormat ?? "RUN-{run}",
    payment_day: String(settings.paymentDay),
    cutoff_day: String(settings.cutoffDay),
    proration_method: settings.prorationMethod,
    decimal_precision: String(settings.decimalPrecision),
    rounding_mode: settings.roundingMode ?? "HALF_UP",
    payment_method: settings.paymentMethod,
    negative_net_salary_policy: settings.negativeNetSalaryPolicy,
    payroll_approval_required: settings.payrollApprovalRequired,
    salary_structure_approval_required: settings.salaryStructureApprovalRequired,
    automatic_employee_enrollment: settings.automaticEmployeeEnrollment,
    automatic_enrollment_preparer_id: String(settings.automaticEnrollmentPreparerId ?? ""),
    allow_self_approval: settings.allowSelfApproval ?? false,
  }
}

function dayNumber(value: string) {
  const day = Number(value)
  return Number.isInteger(day) ? day : NaN
}

function validate(form: FormState): FieldErrors {
  const payment = dayNumber(form.payment_day)
  const cutoff = dayNumber(form.cutoff_day)
  const precision = Number(form.decimal_precision)
  return {
    currency: /^[A-Z]{3}$/.test(form.currency.trim().toUpperCase()) ? undefined : "Use the 3-letter currency code, e.g. TZS.",
    automatic_enrollment_preparer_id: form.automatic_employee_enrollment && !form.automatic_enrollment_preparer_id ? "Select a preparer for automatic enrollment drafts." : undefined,
    opening_period_start: !form.opening_period_start || /^\d{4}-\d{2}-01$/.test(form.opening_period_start) ? undefined : "Select the first day of a month.",
    processing_lead_days: form.processing_lead_days !== "" && Number.isInteger(Number(form.processing_lead_days)) && Number(form.processing_lead_days) >= 0 && Number(form.processing_lead_days) <= 31 ? undefined : "Enter 0 to 31 days.",
    run_reference_format: form.run_reference_format.includes("{run}") && /^[A-Za-z0-9_-]+$/.test(form.run_reference_format.replace(/\{(?:run|period|company)\}/g, "1")) ? undefined : "Include {run}. Use letters, digits, hyphens, underscores, and the supported placeholders.",
    payment_day: payment >= 1 && payment <= 31 ? undefined : "Enter a day from 1 to 31.",
    cutoff_day:
      !(cutoff >= 1 && cutoff <= 31)
        ? "Enter a day from 1 to 31."
        : payment >= 1 && cutoff > payment
          ? "The cutoff must be on or before the payment day."
          : undefined,
    decimal_precision: form.decimal_precision !== "" && Number.isInteger(precision) && precision >= 0 && precision <= 2 ? undefined : "Use 0 to 2 decimal places.",
  }
}

function toInput(form: FormState, version: number): SavePayrollSettingsInput {
  return {
    expected_version: version,
    country_code: form.country_code.trim().toUpperCase(),
    jurisdiction_code: form.jurisdiction_code,
    currency: form.currency.trim().toUpperCase(),
    payroll_frequency: form.payroll_frequency,
    financial_year_start_month: Number(form.financial_year_start_month),
    opening_period_start: form.opening_period_start || null,
    processing_lead_days: Number(form.processing_lead_days),
    automatic_preparer_id: form.automatic_preparer_id ? Number(form.automatic_preparer_id) : null,
    run_reference_format: form.run_reference_format,
    payment_day: dayNumber(form.payment_day),
    cutoff_day: dayNumber(form.cutoff_day),
    proration_method: form.proration_method,
    employer_sector: form.employer_sector ? (form.employer_sector as EmployerSector) : null,
    decimal_precision: Number(form.decimal_precision),
    rounding_mode: form.rounding_mode,
    payment_method: form.payment_method,
    negative_net_salary_policy: form.negative_net_salary_policy,
    payroll_approval_required: form.payroll_approval_required,
    salary_structure_approval_required: form.salary_structure_approval_required,
    automatic_employee_enrollment: form.automatic_employee_enrollment,
    automatic_enrollment_preparer_id: form.automatic_enrollment_preparer_id ? Number(form.automatic_enrollment_preparer_id) : null,
    allow_self_approval: form.allow_self_approval,
  }
}

/** Step 1: company-wide payroll rules (jurisdiction, pay day, cutoff, proration, controls). */
export function GeneralStep({ permissions, onChanged }: StepProps) {
  const query = useSetupData(payrollSetupApi.getSettings)
  const preparers = useSetupData(payrollSetupApi.approverOptions)
  const action = useSetupAction()
  const [form, setForm] = React.useState<FormState | null>(null)
  const [showErrors, setShowErrors] = React.useState(false)

  const response: PayrollSettingsResponse | null = query.data
  React.useEffect(() => {
    if (response) setForm(toForm(response.settings))
  }, [response])

  if (query.error) return <ProfileErrorState message={query.error} onRetry={() => void query.reload()} />
  if (!response || !form) return <ProfileLoadingState label="Loading general settings…" />

  const { configured, settings, options } = response
  const readOnly = !permissions.canWrite
  const errors = validate(form)
  const shown = (key: keyof FormState) => (showErrors ? errors[key] : undefined)
  const dirty = JSON.stringify(form) !== JSON.stringify(toForm(settings))
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((current) => (current ? { ...current, [key]: value } : current))

  const save = async () => {
    setShowErrors(true)
    if (hasErrors(errors)) return
    const saved = await action.run("save", (token) => payrollSetupApi.saveSettings(token, toInput(form, settings.version)), {
      success: "General settings saved",
    })
    if (saved) {
      setShowErrors(false)
      query.setData({ ...response, configured: true, settings: saved })
      onChanged()
    }
  }

  const activate = async () => {
    const saved = await action.run("activate", (token) => payrollSetupApi.activateSettings(token), {
      success: "Payroll settings activated",
    })
    if (saved) {
      query.setData({ ...response, configured: true, settings: saved })
      onChanged()
    }
  }

  const numberInput = (key: "payment_day" | "cutoff_day" | "decimal_precision" | "processing_lead_days", min: number, max: number) => (
    <Input
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      value={form[key]}
      disabled={readOnly}
      onChange={(event) => set(key, event.target.value)}
    />
  )

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <SetupStatusTag status={settings.status ?? "NOT_CONFIGURED"} />
        {settings.status === "ACTIVE" ? (
          <span>Active since {formatDateTime(settings.activatedAt)}</span>
        ) : settings.status === "DRAFT" ? (
          <span>Draft: activate once the settings are right.</span>
        ) : null}
      </div>

      <StepSection title="Company and jurisdiction" description="Where payroll is run and in which currency.">
        <FormGrid>
          <FormField label="Country" required hint="ISO country code.">
            <Input value={form.country_code} maxLength={2} disabled={readOnly} onChange={(event) => set("country_code", event.target.value)} />
          </FormField>
          <SelectField
            label="Jurisdiction"
            required
            value={form.jurisdiction_code}
            onChange={(value) => set("jurisdiction_code", value)}
            options={toOptions(options.jurisdictions, (value) => JURISDICTION_LABELS[value] ?? value)}
            disabled={readOnly}
            hint="Statutory schemes are configured per jurisdiction."
          />
          <SelectField
            label="Employer sector"
            value={form.employer_sector}
            onChange={(value) => set("employer_sector", value)}
            options={EMPLOYER_SECTOR_OPTIONS}
            disabled={readOnly}
            hint={EMPLOYER_SECTOR_HINTS[form.employer_sector]}
          />
          <FormField label="Currency" required error={shown("currency")}>
            <Input value={form.currency} maxLength={3} disabled={readOnly} onChange={(event) => set("currency", event.target.value)} />
          </FormField>
          <SelectField
            label="Payroll frequency"
            required
            value={form.payroll_frequency}
            onChange={(value) => set("payroll_frequency", value)}
            options={toOptions(options.frequencies)}
            disabled={readOnly}
          />
          <SelectField
            label="Financial year starts"
            required
            value={form.financial_year_start_month}
            onChange={(value) => set("financial_year_start_month", value)}
            options={MONTHS.map((month, index) => ({ value: String(index + 1), label: month }))}
            disabled={readOnly}
          />
          {response.taxYear ? <FormField label="Current statutory tax year">
            <p className="text-sm">{formatDate(response.taxYear.from)} – {formatDate(response.taxYear.to)}</p>
          </FormField> : null}
        </FormGrid>
      </StepSection>

      <StepSection title="Pay dates and calculation" description="Defaults for new payroll calendars and salary calculation.">
        <FormGrid>
          <FormField label="Payment day" required error={shown("payment_day")} hint="Day of the month salaries are paid. Shorter months use their last day.">
            {numberInput("payment_day", 1, 31)}
          </FormField>
          <FormField label="Cutoff day" required error={shown("cutoff_day")} hint="Last day for attendance, overtime and other inputs.">
            {numberInput("cutoff_day", 1, 31)}
          </FormField>
          <FormField label="First live payroll period" hint="Periods before this date are skipped when opening payroll." error={shown("opening_period_start")}>
            <Input type="date" value={form.opening_period_start} disabled={readOnly} onChange={(event) => set("opening_period_start", event.target.value)} />
          </FormField>
          <FormField label="Processing days before payment" hint="Processing moves to the cutoff date if the calculated date is earlier." error={shown("processing_lead_days")}>
            {numberInput("processing_lead_days", 0, 31)}
          </FormField>
          <SelectField
            label="Scheduled calculation preparer"
            value={form.automatic_preparer_id}
            onChange={(value) => set("automatic_preparer_id", value)}
            disabled={readOnly || preparers.loading || !!preparers.error}
            options={[
              { value: "", label: "Calculate manually" },
              ...(preparers.data?.users ?? []).filter((person) => person.can_prepare_run || String(person.id) === form.automatic_preparer_id).map((person) => ({ value: String(person.id), label: person.name || person.email || String(person.id) })),
            ]}
            hint="Calculates due open periods. Review, approval and locking still follow the payroll workflow."
          />
          <FormField label="Payroll reference format" hint="Use {run}, optionally {company} or {period}. Example PAY-{period}-{run}." error={shown("run_reference_format")}>
            <Input value={form.run_reference_format} disabled={readOnly} maxLength={60} onChange={(event) => set("run_reference_format", event.target.value)} />
          </FormField>
          <SelectField
            label="Proration method"
            required
            value={form.proration_method}
            onChange={(value) => set("proration_method", value)}
            options={toOptions(options.proration_methods)}
            disabled={readOnly}
            hint={PRORATION_HINTS[form.proration_method]}
          />
          <FormField label="Earnings decimal places" required error={shown("decimal_precision")} hint="Rounds calculated and prorated earnings. Approved fixed amounts, payments and deductions retain their stated precision.">
            {numberInput("decimal_precision", 0, 2)}
          </FormField>
          <SelectField label="Earnings rounding mode" value={form.rounding_mode} disabled={readOnly}
            onChange={(value) => set("rounding_mode", value as FormState["rounding_mode"])}
            options={[{ value: "HALF_UP", label: "Round half up" }, { value: "HALF_EVEN", label: "Round half to even" }, { value: "DOWN", label: "Round toward zero" }]}
          />
          <SelectField
            label="Payment method"
            required
            value={form.payment_method}
            onChange={(value) => set("payment_method", value)}
            options={toOptions(options.payment_methods)}
            disabled={readOnly}
          />
          <SelectField
            label="Negative net salary"
            required
            value={form.negative_net_salary_policy}
            onChange={(value) => set("negative_net_salary_policy", value)}
            options={toOptions(options.negative_net_salary_policies)}
            disabled={readOnly}
            hint={
              form.negative_net_salary_policy === "BLOCK_PAYROLL"
                ? "Stop calculation when net pay is below zero."
                : form.negative_net_salary_policy === "REVIEW"
                  ? "Show negative net pay in a draft for review. Approval stays blocked until it is corrected."
                  : "Leave unpaid Staff Finance installments on their schedules when available net pay is insufficient."
            }
          />
        </FormGrid>
      </StepSection>

      <StepSection title="Controls" description="Approvals and enrollment.">
        <div className="grid gap-3 lg:grid-cols-3">
          <ToggleRow
            label="Require a payroll approver"
            description="Payroll needs an Approval stage configured in Accounting & approvals. Existing workflow stages still apply when this is off."
            checked={form.payroll_approval_required}
            onChange={(value) => set("payroll_approval_required", value)}
            disabled={readOnly}
          />
          <ToggleRow
            label="Salary structure approval required"
            description="Structure versions become active after approval."
            checked={form.salary_structure_approval_required}
            onChange={(value) => set("salary_structure_approval_required", value)}
            disabled={readOnly}
          />
          <ToggleRow
            label="Automatic employee enrollment"
            description="Creates first-time drafts for eligible active employees with approved compensation. HR still reviews and submits them."
            checked={form.automatic_employee_enrollment}
            onChange={(value) => set("automatic_employee_enrollment", value)}
            disabled={readOnly}
          />
          {form.automatic_employee_enrollment ? <SelectField
            label="Automatic enrollment preparer"
            value={form.automatic_enrollment_preparer_id}
            onChange={(value) => set("automatic_enrollment_preparer_id", value)}
            error={shown("automatic_enrollment_preparer_id")}
            disabled={readOnly || preparers.loading || !!preparers.error}
            options={[
              { value: "", label: "Select preparer" },
              ...(preparers.data?.users ?? []).filter((person) => person.can_prepare_enrollment || String(person.id) === form.automatic_enrollment_preparer_id).map((person) => ({ value: String(person.id), label: person.name || person.email || String(person.id) })),
            ]}
          /> : null}
          <ToggleRow
            label="Allow self-approval"
            description="Preparers can approve a starting salary or enrollment for another employee and decide more than one enrollment level. Authorized approvers can approve statutory versions and salary structures they prepared. Own-pay decisions follow the controls for each workflow. Every approval is recorded in the audit log."
            checked={form.allow_self_approval}
            onChange={(value) => set("allow_self_approval", value)}
            disabled={readOnly}
          />
        </div>
      </StepSection>

      {readOnly ? (
        <ProfileNotice tone="info">You can view these settings. Changing them needs the payroll configuration permission.</ProfileNotice>
      ) : (
        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
          {settings.status === "DRAFT" ? (
            <Button variant="outline" onClick={() => void activate()} disabled={dirty || action.busy !== null}>
              <CheckmarkCircle20Regular aria-hidden="true" />
              {action.isBusy("activate") ? "Activating…" : "Activate settings"}
            </Button>
          ) : null}
          <Button onClick={() => void save()} disabled={(configured && !dirty) || action.busy !== null}>
            <Save20Regular aria-hidden="true" />
            {action.isBusy("save") ? "Saving…" : "Save settings"}
          </Button>
        </div>
      )}
    </div>
  )
}
