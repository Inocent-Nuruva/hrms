"use client"

import { FluentSelect, type FluentSelectOption } from "@/components/ui/fluent-select"

/**
 * Payroll → Setup → Step 3: statutory configuration.
 *
 * Schemes (PAYE, NSSF, PSSSF, NHIF, HESLB, SDL, WCF …) carry effective-dated
 * versions. A version is prepared as a draft, submitted, and approved by an
 * authorized user who confirms the rates were verified against the law.
 * Only approved versions are used by payroll. The server is
 * authoritative for every rule; the hints here only mirror it.
 */
import * as React from "react"
import Link from "next/link"
import Decimal from "decimal.js"
import { Checkbox } from "@fluentui/react-components"
import {
  Add20Regular,
  ArrowUndo20Regular,
  Calculator20Regular,
  Checkmark20Regular,
  ChevronDown20Regular,
  ChevronUp20Regular,
  Delete20Regular,
  Dismiss20Regular,
  DocumentCopy20Regular,
  Edit20Regular,
  Gavel20Regular,
  History20Regular,
  Play20Regular,
  Scales20Regular,
  Send20Regular,
  ShieldCheckmark20Regular,
} from "@fluentui/react-icons"

import {
  ProfileErrorState,
  ProfileLoadingState,
  ProfileNotice,
  RecordStatusTag,
} from "@/components/dashboard/employee-profile/profile-kit"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { DateInput } from "@/components/ui/date-input"
import { fluentConfirm, fluentPrompt } from "@/components/ui/fluent-dialog-service"
import { toast } from "@/components/ui/fluent-toast-store"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import {
  CONTRIBUTION_FREQUENCIES,
  PAYE_EARNING_SOURCES,
  STATUTORY_APPLICABILITY,
  STATUTORY_CALCULATION_BASES,
  STATUTORY_CALCULATION_METHODS,
  STATUTORY_SCHEME_TYPES,
  payrollSetupApi,
  type PayeEarningTreatment,
  type PayePreviewEarlierPayment,
  type SalaryComponent,
  type SaveStatutoryVersionInput,
  SUBMONTHLY_FREQUENCIES,
  type StatutoryPayCycleRule,
  type StatutoryEligibilityRules,
  type StatutoryPreview,
  type StatutoryPreviewInput,
  type StatutoryPreviewLine,
  type StatutoryScheme,
  type StatutorySchemeVersion,
  type StatutoryTaxBand,
} from "@/lib/payroll-setup-api"
import { cn } from "@/lib/utils"

import {
  DetailGrid,
  FormGrid,
  SelectField,
  SetupEmptyState,
  SetupStatusTag,
  SetupTable,
  StepSection,
  ToggleRow,
  decimalOrNull,
  preparedByMe,
  errorMessage,
  formatAmount,
  formatDate,
  formatDateTime,
  formatMoney,
  formatRate,
  humanize,
  isConflict,
  isDecimal,
  readToken,
  todayIso,
  toOptions,
  useSetupAction,
  useSetupData,
  type FieldErrors,
  type SetupColumn,
  type StepProps,
} from "./payroll-setup-kit"

/* ---------- Types and small helpers ---------- */

type Method = (typeof STATUTORY_CALCULATION_METHODS)[number]
type Base = (typeof STATUTORY_CALCULATION_BASES)[number]
type Applicability = (typeof STATUTORY_APPLICABILITY)[number]
type SchemeType = (typeof STATUTORY_SCHEME_TYPES)[number]
type Sector = "" | "PUBLIC" | "PRIVATE"
const TAX_RESIDENCIES = ["RESIDENT", "NON_RESIDENT"] as const
const EMPLOYMENT_TAX_CATEGORIES = ["PRIMARY_EMPLOYMENT", "SECONDARY_EMPLOYMENT"] as const
const JURISDICTION_NAMES: Record<string, string> = { TZ_MAINLAND: "Tanzania Mainland", TZ_ZANZIBAR: "Zanzibar" }

function pick<T extends string>(list: readonly T[], value: string, fallback: T): T {
  return (list as readonly string[]).includes(value) ? (value as T) : fallback
}

/** "10.0000" → "10", "270000.00" → "270000"; keeps other text as is. */
function trimDecimal(value: string | null | undefined) {
  if (value === null || value === undefined) return ""
  const text = String(value).trim()
  if (!/^-?\d+\.\d+$/.test(text)) return text
  return text.replace(/\.?0+$/, "")
}

function yesNo(value: boolean) {
  return value ? "Yes" : "No"
}

function latestVersion(scheme: StatutoryScheme) {
  return scheme.versions[0] ?? null
}

function latestApproved(scheme: StatutoryScheme) {
  return [...scheme.versions]
    .filter((version) => version.status === "APPROVED")
    .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : a.effectiveFrom > b.effectiveFrom ? -1 : 0))[0] ?? null
}

function openVersion(scheme: StatutoryScheme) {
  return scheme.versions.find((version) => version.status !== "APPROVED") ?? null
}

/** The version shown in the list: the one in force today, else the newest approved, else the newest. */
function displayVersion(scheme: StatutoryScheme) {
  return (
    scheme.versions.find((version) => version.id === scheme.current_version_id) ??
    latestApproved(scheme) ??
    latestVersion(scheme)
  )
}

function rateSummary(version: StatutorySchemeVersion | null) {
  if (!version) return "No version yet"
  if (version.calculationMethod === "PROGRESSIVE") {
    const count = version.taxBands.length
    return `${count} tax band${count === 1 ? "" : "s"} · ${humanize(version.calculationBase)}`
  }
  const parts: string[] = []
  if (version.employeeRate !== null && version.employeeRate !== "") parts.push(`EE ${formatRate(version.employeeRate)}`)
  if (version.employerRate !== null && version.employerRate !== "") parts.push(`ER ${formatRate(version.employerRate)}`)
  return `${parts.join(" / ") || "No rate"} · ${humanize(version.calculationBase)}`
}

function eligibilitySummary(rules: StatutoryEligibilityRules | null) {
  if (!rules) return "No extra rules"
  const parts: string[] = []
  if (rules.minimum_employer_headcount) parts.push(`Employers with ${rules.minimum_employer_headcount}+ employees`)
  if (rules.employer_exemption_reference) parts.push(`Employer exemption ${rules.employer_exemption_reference}`)
  if (rules.sector) parts.push(`${humanize(rules.sector)} sector only`)
  if (rules.tax_residency_codes?.length) parts.push(`Tax residency: ${rules.tax_residency_codes.join(", ")}`)
  if (rules.employment_tax_categories?.length) parts.push(rules.employment_tax_categories.map(humanize).join(", "))
  if (rules.employment_types?.length) parts.push(`Employment types: ${rules.employment_types.join(", ")}`)
  return parts.length ? parts.join(" · ") : "No extra rules"
}

function effectiveRange(version: StatutorySchemeVersion) {
  return `${formatDate(version.effectiveFrom)} – ${version.effectiveTo ? formatDate(version.effectiveTo) : "open"}`
}

/**
 * Runs a drawer's save action, keeping the server's message inside the drawer
 * as well as in a toast so validation errors stay visible next to the form.
 */
function useDrawerSubmit() {
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const submit = React.useCallback(
    async <T,>(action: (token: string) => Promise<T>, success: string, failure: string): Promise<T | undefined> => {
      const token = readToken()
      if (!token) {
        toast.error("Your session has ended. Sign in again.")
        return undefined
      }
      setBusy(true)
      setError(null)
      try {
        const result = await action(token)
        toast.success(success)
        return result
      } catch (cause) {
        const message = isConflict(cause)
          ? "Someone else changed this record. Close the drawer, reload and apply your change again."
          : errorMessage(cause, failure)
        setError(message)
        toast.error(message)
        return undefined
      } finally {
        setBusy(false)
      }
    },
    [],
  )
  return { busy, error, setError, submit }
}

/* ---------- Tax band hints (mirror of taxBandProblems on the server) ---------- */

type BandDraft = { key: string; lower: string; upper: string; fixed: string; rate: string }

type BandHints = {
  general: string[]
  errors: Record<number, string[]>
  warnings: Record<number, string[]>
  expectedFixedAmounts: Record<number, { amount: string; mismatch: boolean }>
}

const num = (value: string) => Number(value.replace(/,/g, "").trim() || "0")

function bandAmount(value: string) {
  return isDecimal(value)
    ? new Decimal(decimalOrNull(value)!).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    : null
}

function bandHints(bands: BandDraft[], paye: boolean, perRun = false): BandHints {
  const hints: BandHints = { general: [], errors: {}, warnings: {}, expectedFixedAmounts: {} }
  const add = (target: Record<number, string[]>, index: number, message: string) => {
    target[index] = [...(target[index] ?? []), message]
  }
  if (!bands.length) {
    hints.general.push("A progressive scheme needs at least one tax band.")
    return hints
  }
  if (num(bands[0].lower) !== 0) add(hints.errors, 0, "The first band must start at 0.")
  bands.forEach((band, index) => {
    const isLast = index === bands.length - 1
    const upperBlank = band.upper.trim() === ""
    for (const [label, value] of [
      ["Lower bound", band.lower],
      ["Upper bound", band.upper],
      ["Fixed amount", band.fixed],
      ["Rate", band.rate],
    ] as const) {
      if (value.trim() !== "" && !isDecimal(value)) add(hints.errors, index, `${label} must be a number.`)
    }
    if (num(band.rate) < 0 || num(band.rate) > 100) add(hints.errors, index, "Rate must be between 0 and 100.")
    if (upperBlank && !isLast) add(hints.errors, index, "Only the last band can have no upper limit.")
    if (!upperBlank && isLast) add(hints.errors, index, "The last band must have no upper limit (leave it blank).")
    if (!upperBlank && num(band.upper) <= num(band.lower)) add(hints.errors, index, "Upper bound must be above the lower bound.")
    if (index > 0) {
      const previous = bands[index - 1]
      const upper = bandAmount(previous.upper)
      const nextLower = bandAmount(band.lower)
      if (!previous.upper.trim() || (upper && nextLower && !upper.eq(nextLower))) {
        add(
          hints.errors,
          index,
          `Should start where band ${index} ends (${previous.upper.trim() ? formatAmount(decimalOrNull(previous.upper)) : "open"}).`,
        )
      } else if (upper && nextLower && isDecimal(previous.rate)) {
        const lower = bandAmount(previous.lower)
        const fixed = bandAmount(previous.fixed)
        if (lower && fixed) {
          const rate = new Decimal(decimalOrNull(previous.rate)!)
          // Monthly band rates are stored at four decimal places. Per-run rules store the entered rate.
          const storedRate = perRun ? rate : rate.toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
          const expected = fixed.plus(upper.minus(lower).times(storedRate).div(100))
            .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
          const entered = bandAmount(band.fixed)
          const mismatch = entered !== null && !expected.eq(entered)
          if (paye) {
            hints.expectedFixedAmounts[index] = { amount: expected.toFixed(2), mismatch }
          } else if (mismatch) {
            add(hints.warnings, index, `Fixed amount differs from the tax due at ${formatAmount(band.lower)} (${formatAmount(expected.toFixed(2))}).`)
          }
        }
      }
    }
  })
  return hints
}

/* ---------- Version form ---------- */

type PayCycleDraft = {
  frequency: StatutoryPayCycleRule["frequency"]
  method: "" | StatutoryPayCycleRule["method"]
  ceiling: string
  bands: BandDraft[]
}

type VersionForm = {
  effectiveFrom: string
  effectiveTo: string
  method: Method
  base: Base
  employeeRate: string
  employerRate: string
  baseCeiling: string
  frequency: string
  applicability: Applicability
  minHeadcount: string
  exemptionReference: string
  sector: Sector
  residency: string
  taxCategories: string[]
  employmentTypes: string
  deductBeforePaye: boolean
  membershipRequired: boolean
  generatesLiability: boolean
  remittanceBasis: "PERIOD_END" | "PAYMENT_DATE"
  remittanceType: "" | "DAYS_AFTER" | "NEXT_MONTH_END" | "NEXT_MONTH_DAY"
  remittanceDays: string
  legalReference: string
  changeReason: string
  bands: BandDraft[]
  payCycles: PayCycleDraft[]
  payeTreatments: Array<PayeEarningTreatment & { key: string }>
}

let bandKeySeed = 0
const newBandKey = () => `band-${++bandKeySeed}`
const firstBand = () => ({ key: newBandKey(), lower: "0", upper: "", fixed: "0", rate: "0" })

function payCyclesFrom(rules: NonNullable<StatutorySchemeVersion["payCycleRules"]> = []): PayCycleDraft[] {
  return SUBMONTHLY_FREQUENCIES.map((frequency) => {
    const rule = rules.find((item) => item.frequency === frequency)
    return {
      frequency,
      method: rule?.method ?? "",
      ceiling: trimDecimal(rule?.baseCeiling ?? null),
      bands: rule?.bands?.map((band) => ({
        key: newBandKey(), lower: trimDecimal(band.lowerBound), upper: trimDecimal(band.upperBound),
        fixed: trimDecimal(band.fixedAmount), rate: trimDecimal(band.rate),
      })) ?? [],
    }
  })
}

function bandPayload(bands: BandDraft[]) {
  return bands.map((band) => ({
    lower_bound: decimalOrNull(band.lower) ?? "0",
    upper_bound: decimalOrNull(band.upper),
    fixed_amount: decimalOrNull(band.fixed) ?? "0",
    rate: decimalOrNull(band.rate) ?? "0",
  }))
}

function bandsFrom(bands: StatutoryTaxBand[]): BandDraft[] {
  return [...bands]
    .sort((a, b) => a.sequence - b.sequence)
    .map((band) => ({
      key: newBandKey(),
      lower: trimDecimal(band.lowerBound),
      upper: trimDecimal(band.upperBound),
      fixed: trimDecimal(band.fixedAmount),
      rate: trimDecimal(band.rate),
    }))
}

function formFromVersion(version: StatutorySchemeVersion, copy: boolean): VersionForm {
  const rules = version.eligibilityRules ?? {}
  return {
    effectiveFrom: copy ? "" : version.effectiveFrom,
    effectiveTo: copy ? "" : (version.effectiveTo ?? ""),
    method: version.calculationMethod,
    base: version.calculationBase,
    employeeRate: trimDecimal(version.employeeRate),
    employerRate: trimDecimal(version.employerRate),
    baseCeiling: trimDecimal(version.baseCeiling),
    frequency: version.contributionFrequency || "MONTHLY",
    applicability: version.applicability,
    minHeadcount: rules.minimum_employer_headcount ? String(rules.minimum_employer_headcount) : "",
    exemptionReference: rules.employer_exemption_reference ?? "",
    sector: rules.sector ?? "",
    residency: (rules.tax_residency_codes ?? []).join(", "),
    taxCategories: rules.employment_tax_categories ?? [],
    employmentTypes: (rules.employment_types ?? []).join(", "),
    deductBeforePaye: version.deductBeforePaye,
    membershipRequired: version.membershipNumberRequired,
    generatesLiability: version.generatesLiability,
    remittanceBasis: version.remittanceDueRule?.basis ?? "PERIOD_END",
    remittanceType: version.remittanceDueRule?.type ?? "",
    remittanceDays: version.remittanceDueRule?.days?.toString() ?? "",
    legalReference: version.legalReference ?? "",
    changeReason: copy ? "" : (version.changeReason ?? ""),
    bands: bandsFrom(version.taxBands),
    payCycles: payCyclesFrom(version.payCycleRules),
    payeTreatments: (version.payeEarningTreatments ?? []).map((rule, index) => ({ ...rule, key: `saved-${index}` })),
  }
}

/** Sensible starting values for a scheme's first version, by scheme type. */
function blankForm(type: SchemeType): VersionForm {
  const base: VersionForm = {
    effectiveFrom: "",
    effectiveTo: "",
    method: "PERCENTAGE",
    base: "GROSS",
    employeeRate: "",
    employerRate: "",
    baseCeiling: "",
    frequency: "MONTHLY",
    applicability: "ALL_EMPLOYEES",
    minHeadcount: "",
    exemptionReference: "",
    sector: "",
    residency: "",
    taxCategories: [],
    employmentTypes: "",
    deductBeforePaye: false,
    membershipRequired: false,
    generatesLiability: true,
    remittanceBasis: "PERIOD_END",
    remittanceType: "",
    remittanceDays: "",
    legalReference: "",
    changeReason: "",
    bands: [],
    payCycles: payCyclesFrom(),
    payeTreatments: [],
  }
  switch (type) {
    case "INCOME_TAX":
      return {
        ...base,
        method: "PROGRESSIVE",
        base: "TAXABLE_INCOME",
        residency: "RESIDENT",
        bands: [firstBand()],
      }
    case "PENSION":
      return { ...base, base: "PENSIONABLE", applicability: "ENROLLED_MEMBERS", deductBeforePaye: true, membershipRequired: true }
    case "HEALTH_INSURANCE":
      return { ...base, base: "BASIC", applicability: "ENROLLED_MEMBERS", membershipRequired: true }
    case "STUDENT_LOAN":
      return { ...base, base: "BASIC", applicability: "LOAN_BENEFICIARIES" }
    case "EMPLOYER_LEVY":
      return { ...base, base: "SDL_BASE", applicability: "EMPLOYER" }
    case "WORKERS_COMPENSATION":
      return { ...base, base: "WCF_BASE", applicability: "EMPLOYER" }
    default:
      return base
  }
}

/** Comparable form content (band row keys are ignored). */
function formSignature(form: VersionForm) {
  const bandValues = (bands: BandDraft[]) => bands.map(({ lower, upper, fixed, rate }) => [lower, upper, fixed, rate])
  return JSON.stringify({ ...form, bands: bandValues(form.bands), payCycles: form.payCycles.map((rule) => ({ ...rule, bands: bandValues(rule.bands) })) })
}

function codeList(value: string) {
  const codes = value
    .split(",")
    .map((item) => item.trim().toUpperCase().replace(/\s+/g, "_"))
    .filter(Boolean)
  return Array.from(new Set(codes))
}

function validateVersion(form: VersionForm): FieldErrors {
  const errors: FieldErrors = {}
  if (!form.effectiveFrom) errors.effectiveFrom = "Choose the date this version starts."
  if (form.effectiveTo && form.effectiveFrom && form.effectiveTo < form.effectiveFrom)
    errors.effectiveTo = "The end date must be on or after the effective date."
  const rate = (value: string, key: string) => {
    if (!value.trim()) return
    if (!isDecimal(value) || num(value) > 100) errors[key] = "Enter a percentage between 0 and 100."
  }
  if (form.method === "PERCENTAGE") {
    rate(form.employeeRate, "employeeRate")
    rate(form.employerRate, "employerRate")
    if (!form.employeeRate.trim() && !form.employerRate.trim())
      errors.employeeRate = "Enter an employee rate, an employer rate, or both."
    if (form.base === "TAXABLE_INCOME") errors.base = "Percentage schemes are calculated on earnings, not taxable income."
    if (form.applicability === "EMPLOYER" && form.employeeRate.trim() && num(form.employeeRate) > 0)
      errors.employeeRate = "An employer obligation cannot have an employee rate."
  }
  if (form.baseCeiling.trim() && !isDecimal(form.baseCeiling)) errors.baseCeiling = "Enter an amount, or leave it blank for no ceiling."
  if (form.minHeadcount.trim() && !/^[1-9]\d*$/.test(form.minHeadcount.trim()))
    errors.minHeadcount = "Enter a whole number of at least 1."
  if (form.method === "PROGRESSIVE") {
    const bad = form.bands.some((band) =>
      [band.lower, band.fixed, band.rate].some((value) => !isDecimal(value)) || (band.upper.trim() !== "" && !isDecimal(band.upper)),
    )
    if (bad) errors.bands = "Every band needs a lower bound, fixed amount and rate as numbers."
    if (!form.bands.length) errors.bands = "Add at least one tax band."
  }
  if (form.generatesLiability && form.remittanceType === "DAYS_AFTER" &&
      (!/^\d+$/.test(form.remittanceDays) || Number(form.remittanceDays) > 366))
    errors.remittanceDays = "Enter a whole number of days from 0 to 366."
  if (form.generatesLiability && form.remittanceType === "NEXT_MONTH_DAY" &&
      (!/^\d+$/.test(form.remittanceDays) || Number(form.remittanceDays) < 1 || Number(form.remittanceDays) > 31))
    errors.remittanceDays = "Enter a day from 1 to 31."
  if (form.payCycles.some((rule) => rule.method) && !form.legalReference.trim())
    errors.legalReference = "Enter the approved withholding policy or legal reference."
  if (form.payeTreatments.length) {
    const keys = new Set(form.payeTreatments.map(({ source, componentCode }) => `${source}:${componentCode ?? ""}`))
    if (form.method !== "PROGRESSIVE" || form.base !== "TAXABLE_INCOME") {
      errors.payeTreatments = "Select tax bands with taxable income as the calculation base."
    } else if (form.payeTreatments.some(({ source, componentCode }) => source === "BONUS" && !componentCode)) {
      errors.payeTreatments = "Choose an earning component for each bonus treatment."
    } else if (keys.size !== form.payeTreatments.length) {
      errors.payeTreatments = "Enter one treatment for each source and earning component."
    } else if (form.payeTreatments.some(({ taxablePercent }) => !/^\d{1,3}(\.\d{1,4})?$/.test(taxablePercent.trim()) || Number(taxablePercent) > 100)) {
      errors.payeTreatments = "Enter a taxable share between 0 and 100 with up to four decimal places."
    } else if (form.payeTreatments.some(({ authorityReference }) => !authorityReference.trim())) {
      errors.payeTreatments = "Enter an authority reference for each treatment."
    }
  }
  for (const rule of form.payCycles) {
    if (rule.method !== "PER_PAY_RUN") continue
    if (rule.ceiling.trim() && !isDecimal(rule.ceiling)) errors[`${rule.frequency}Ceiling`] = "Enter an amount, or leave it blank for no ceiling."
    if (form.method === "PROGRESSIVE" && (!rule.bands.length || rule.bands.some((band) =>
      [band.lower, band.fixed, band.rate].some((value) => !isDecimal(value)) || (band.upper.trim() && !isDecimal(band.upper))
    ))) errors[rule.frequency] = "Enter at least one tax band with numeric bounds, fixed amount and rate."
  }
  return errors
}

function payloadFrom(form: VersionForm, expectedVersion?: number): SaveStatutoryVersionInput {
  const progressive = form.method === "PROGRESSIVE"
  const rules: StatutoryEligibilityRules = {}
  if (form.exemptionReference.trim()) rules.employer_exemption_reference = form.exemptionReference.trim()
  if (form.minHeadcount.trim()) rules.minimum_employer_headcount = Number(form.minHeadcount.trim())
  if (form.sector) rules.sector = form.sector
  const residency = codeList(form.residency)
  if (residency.length) rules.tax_residency_codes = residency
  if (form.taxCategories.length) rules.employment_tax_categories = form.taxCategories
  const types = codeList(form.employmentTypes)
  if (types.length) rules.employment_types = types
  return {
    expected_version: expectedVersion,
    effective_from: form.effectiveFrom,
    effective_to: form.effectiveTo || null,
    calculation_method: form.method,
    calculation_base: form.base,
    employee_rate: progressive ? null : decimalOrNull(form.employeeRate),
    employer_rate: progressive ? null : decimalOrNull(form.employerRate),
    base_ceiling: decimalOrNull(form.baseCeiling),
    contribution_frequency: form.frequency,
    applicability: form.applicability,
    eligibility_rules: Object.keys(rules).length ? rules : null,
    deduct_before_paye: form.deductBeforePaye,
    membership_number_required: form.membershipRequired,
    generates_liability: form.generatesLiability,
    remittance_basis: form.generatesLiability && form.remittanceType ? form.remittanceBasis : undefined,
    remittance_due_type: form.generatesLiability && form.remittanceType ? form.remittanceType : undefined,
    remittance_due_days: form.generatesLiability && (form.remittanceType === "DAYS_AFTER" || form.remittanceType === "NEXT_MONTH_DAY")
      ? Number(form.remittanceDays) : undefined,
    legal_reference: form.legalReference.trim() || null,
    change_reason: form.changeReason.trim() || null,
    tax_bands: progressive ? bandPayload(form.bands) : [],
    paye_earning_treatments: form.payeTreatments.map(({ source, componentCode, taxablePercent, authorityReference, method, withholdingRate }) => ({
      source,
      component_code: componentCode || null,
      taxable_percent: taxablePercent.trim(),
      authority_reference: authorityReference.trim(),
      method,
      ...(method === "SEPARATE_RATE" && { withholding_rate: withholdingRate?.trim() ?? "" }),
    })),
    pay_cycle_rules: form.payCycles.flatMap(({ frequency, method, ceiling, bands }) => method ? [{
      frequency, method,
      ...(method === "PER_PAY_RUN" && { base_ceiling: decimalOrNull(ceiling), tax_bands: progressive ? bandPayload(bands) : [] }),
    }] : []),
  }
}

/* ---------- Step ---------- */

type EditorState =
  | { mode: "create"; scheme: StatutoryScheme | Pick<StatutoryScheme, "id" | "code" | "name" | "schemeType">; source: StatutorySchemeVersion | null }
  | { mode: "edit"; scheme: StatutoryScheme; version: StatutorySchemeVersion }

type PreviewState = {
  open: boolean
  jurisdiction?: string
  paye?: boolean
  draft: { version: StatutorySchemeVersion; scheme: StatutoryScheme } | null
}

export function StatutoryStep({ permissions, onChanged, schemeType }: StepProps & { schemeType?: "INCOME_TAX" | "PENSION" }) {
  const { permissionLabels } = useDashboardActor()
  const payeOnly = schemeType === "INCOME_TAX"
  const pensionOnly = schemeType === "PENSION"
  const enabled = permissions.ready && permissions.canRead
  const { data, error, loading, reload } = useSetupData((token) => payrollSetupApi.listSchemes(token), enabled)
  const { data: settings } = useSetupData((token) => payrollSetupApi.getSettings(token), enabled && (Boolean(schemeType) || permissions.canWrite))
  const payrollJurisdiction = settings?.settings.jurisdictionCode ?? ""
  const jurisdictionOptions = toOptions(settings?.options.jurisdictions ?? Object.keys(JURISDICTION_NAMES), (code) => JURISDICTION_NAMES[code] ?? code)
  const { run, busy } = useSetupAction()
  const schemes = React.useMemo(() => data ?? [], [data])
  const visibleSchemes = schemeType ? schemes.filter((scheme) => scheme.schemeType === schemeType) : schemes
  const title = payeOnly ? "PAYE tax configuration" : pensionOnly ? "Pension schemes" : "Statutory schemes"
  const createLabel = payeOnly ? "Create PAYE scheme" : pensionOnly ? "Create pension scheme" : "Create scheme"

  const [selectedId, setSelectedId] = React.useState<number | null>(null)
  const [editor, setEditor] = React.useState<EditorState | null>(null)
  const [approving, setApproving] = React.useState<{ scheme: StatutoryScheme; version: StatutorySchemeVersion } | null>(null)
  const [schemeForm, setSchemeForm] = React.useState<{ mode: "create" } | { mode: "edit"; scheme: StatutoryScheme } | null>(null)
  const [preview, setPreview] = React.useState<PreviewState>({ open: false, draft: null })

  const selected = visibleSchemes.find((scheme) => scheme.id === selectedId) ?? null

  const changed = React.useCallback(async () => {
    await reload()
    onChanged()
  }, [onChanged, reload])

  const unverified = visibleSchemes.filter(
    (scheme) =>
      !scheme.current_version_id ||
      scheme.versions.some((version) => version.requiresVerification && version.status !== "APPROVED"),
  )

  async function toggleActive(scheme: StatutoryScheme, next: boolean) {
    if (!next) {
      const ok = await fluentConfirm(
        `Payroll will stop calculating ${scheme.code} for every employee until the scheme is activated again.`,
        { title: `Deactivate ${scheme.code}?`, confirmLabel: "Deactivate" },
      )
      if (!ok) return
    }
    const result = await run(
      `active-${scheme.id}`,
      (token) => payrollSetupApi.updateScheme(token, scheme.id, { is_active: next, expected_version: scheme.version }),
      { success: next ? `${scheme.code} activated` : `${scheme.code} deactivated`, failure: "The scheme could not be updated" },
    )
    if (result) await changed()
  }

  async function submitVersion(scheme: StatutoryScheme, version: StatutorySchemeVersion) {
    const ok = await fluentConfirm(
      version.requiresVerification
        ? `Version ${version.versionNumber} of ${scheme.code} holds example rates that have not been verified. Submit it only after checking the rates, base and applicability against the current law or authority notice.`
        : `Send version ${version.versionNumber} of ${scheme.code} for approval? It cannot be edited while it waits.`,
      { title: "Submit for approval", confirmLabel: "Submit" },
    )
    if (!ok) return
    const result = await run(`submit-${version.id}`, (token) => payrollSetupApi.submitVersion(token, version.id), {
      success: `Version ${version.versionNumber} submitted for approval`,
      failure: "The version could not be submitted",
    })
    if (result) await changed()
  }

  async function withdrawVersion(scheme: StatutoryScheme, version: StatutorySchemeVersion) {
    const ok = await fluentConfirm(
      `Withdraw version ${version.versionNumber} of ${scheme.code} from approval? It returns to draft so it can be edited and submitted again.`,
      { title: "Withdraw version", confirmLabel: "Withdraw" },
    )
    if (!ok) return
    const result = await run(
      `withdraw-${version.id}`,
      (token) => payrollSetupApi.withdrawVersion(token, version.id, version.version),
      { success: `Version ${version.versionNumber} returned to draft`, failure: "The version could not be withdrawn" },
    )
    if (result) await changed()
  }

  async function deleteVersion(scheme: StatutoryScheme, version: StatutorySchemeVersion) {
    const ok = await fluentConfirm(`Delete ${humanize(version.status).toLowerCase()} version ${version.versionNumber} of ${scheme.code}? This cannot be undone.`, {
      title: "Delete version",
      confirmLabel: "Delete",
    })
    if (!ok) return
    const result = await run(`delete-${version.id}`, (token) => payrollSetupApi.deleteVersion(token, version.id), {
      success: `Version ${version.versionNumber} deleted`,
      failure: "The version could not be deleted",
    })
    if (result) await changed()
  }

  async function deleteScheme(scheme: StatutoryScheme) {
    const ok = await fluentConfirm(`Delete ${scheme.code} and all its versions? This cannot be undone.`, {
      title: "Delete statutory scheme", confirmLabel: "Delete",
    })
    if (!ok) return
    const result = await run(`delete-scheme-${scheme.id}`, (token) => payrollSetupApi.deleteScheme(token, scheme.id), {
      success: `${scheme.code} deleted`, failure: "The scheme could not be deleted",
    })
    if (result) { setSelectedId(null); await changed() }
  }

  async function rejectVersion(scheme: StatutoryScheme, version: StatutorySchemeVersion) {
    const reason = await fluentPrompt(`Why is version ${version.versionNumber} of ${scheme.code} being rejected? The preparer sees this reason.`, "", {
      title: "Reject version",
      confirmLabel: "Reject",
    })
    if (reason === null) return
    if (reason.trim().length < 3) {
      toast.error("Enter a reason of at least 3 characters.")
      return
    }
    const result = await run(`reject-${version.id}`, (token) => payrollSetupApi.rejectVersion(token, version.id, reason.trim()), {
      success: `Version ${version.versionNumber} rejected`,
      failure: "The version could not be rejected",
    })
    if (result) await changed()
  }

  const columns: SetupColumn<StatutoryScheme>[] = [
    {
      key: "code",
      header: "Scheme",
      className: "min-w-44",
      cell: (scheme) => (
        <div className="min-w-0">
          <div className="font-semibold text-foreground">{scheme.code}</div>
          <div className="text-xs text-muted-foreground">{scheme.name}</div>
        </div>
      ),
    },
    schemeType
      ? { key: "jurisdiction", header: "Jurisdiction", className: "min-w-32", cell: (scheme) => JURISDICTION_NAMES[scheme.jurisdictionCode] ?? scheme.jurisdictionCode }
      : { key: "type", header: "Type", className: "min-w-32", cell: (scheme) => humanize(scheme.schemeType) },
    ...(payeOnly ? [{
      key: "coverage",
      header: "PAYE coverage",
      className: "min-w-40",
      cell: (scheme: StatutoryScheme) => {
        const version = displayVersion(scheme)
        if (!version) return "Add a version"
        const rules = version.eligibilityRules
        return <div className="text-xs">
          <div>{rules?.tax_residency_codes?.length ? rules.tax_residency_codes.map(humanize).join(", ") : "All tax residencies"}</div>
          <div className="text-muted-foreground">{rules?.employment_tax_categories?.length ? rules.employment_tax_categories.map(humanize).join(", ") : "Primary employment"}</div>
        </div>
      },
    }] : []),
    { key: "rate", header: "Rate", className: "min-w-40", cell: (scheme) => rateSummary(displayVersion(scheme)) },
    {
      key: "from",
      header: "Effective from",
      cell: (scheme) => {
        const version = displayVersion(scheme)
        return version ? <span className="whitespace-nowrap">{formatDate(version.effectiveFrom)}</span> : "—"
      },
    },
    {
      key: "status",
      header: "Latest version",
      className: "min-w-32",
      cell: (scheme) => {
        const version = latestVersion(scheme)
        if (!version) return <span className="text-muted-foreground">None</span>
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-muted-foreground">v{version.versionNumber}</span>
            <SetupStatusTag status={version.status} />
            {version.requiresVerification && version.status !== "APPROVED" ? (
              <RecordStatusTag status="verification" label="Unverified" tone="warning" />
            ) : null}
          </div>
        )
      },
    },
    {
      key: "active",
      header: "Active",
      cell: (scheme) => <SetupStatusTag status={scheme.isActive ? "ACTIVE" : "INACTIVE"} />,
    },
    {
      key: "pending",
      header: "Approval",
      cell: (scheme) =>
        scheme.pending_version_id ? (
          <SetupStatusTag status="PENDING_APPROVAL" label="Awaiting approval" />
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
  ]

  if (!permissions.ready || (enabled && loading && !data)) {
    return (
      <StepSection title={title}>
        <ProfileLoadingState label={payeOnly ? "Loading PAYE schemes…" : pensionOnly ? "Loading pension schemes…" : "Loading statutory schemes…"} />
      </StepSection>
    )
  }

  if (!permissions.canRead) {
    return (
      <StepSection title={title}>
        <ProfileNotice tone="info">You do not have access to view payroll configuration.</ProfileNotice>
      </StepSection>
    )
  }

  return (
    <StepSection
      title={title}
      description={payeOnly
        ? payrollJurisdiction
          ? `Payroll uses the employee’s effective branch jurisdiction for PAYE. The company fallback is ${JURISDICTION_NAMES[payrollJurisdiction] ?? payrollJurisdiction} from General Settings.`
          : "Payroll uses the employee’s effective branch jurisdiction for PAYE, with General Settings as the company fallback."
        : pensionOnly
          ? "Manage pension schemes, contribution rates, eligibility and remittance rules."
          : "Taxes, pension, health insurance, student loan and employer levies. Each scheme has dated versions; payroll uses only approved versions."}
      actions={
        <>
          <Button
            variant="outline"
            icon={<Calculator20Regular />}
            onClick={() => setPreview({ open: true, draft: null })}
            disabled={!payeOnly && !visibleSchemes.length}
          >
            Test calculation
          </Button>
          {payeOnly && canPerformPermission(permissionLabels, "payroll:arrears-read") &&
            <Link className="inline-flex items-center px-2 text-sm font-medium hover:underline" href="/dashboard/payroll/arrears?view=statutory">
              PAYE corrections and approvals
            </Link>}
          {permissions.canWrite ? (
            <Button icon={<Add20Regular />} onClick={() => setSchemeForm({ mode: "create" })}>
              {createLabel}
            </Button>
          ) : null}
          {!schemeType && permissions.canWrite && settings?.settings?.jurisdictionCode === "TZ_ZANZIBAR" &&
            ["ZSSF", "ZHSF", "SDL_ZNZ"].some((code) => !schemes.some((scheme) => scheme.code === code)) ? (
            <Button variant="outline" disabled={busy !== null} onClick={() => void (async () => {
              const result = await run("zanzibar", (token) => payrollSetupApi.addZanzibarDrafts(token), {
                success: "Zanzibar contribution drafts are ready for review",
              })
              if (result) await changed()
            })()}>Add Zanzibar drafts</Button>
          ) : null}
        </>
      }
    >
      {error && !data ? (
        <ProfileErrorState message={error} onRetry={() => void reload()} />
      ) : (
        <>
          {unverified.length ? (
            <ProfileNotice tone="warning">
              Statutory rates are examples until verified and approved. Payroll does not calculate a scheme until one of its
              versions is approved and in force.{" "}
              <span className="font-medium">
                Needs attention: {unverified.map((scheme) => scheme.code).join(", ")}.
              </span>
            </ProfileNotice>
          ) : null}
          {error ? <ProfileErrorState message={error} onRetry={() => void reload()} /> : null}
          <SetupTable
            rows={visibleSchemes}
            columns={columns}
            rowKey={(scheme) => scheme.id}
            onRowClick={(scheme) => setSelectedId(scheme.id)}
            ariaLabel={title}
            empty={
              <SetupEmptyState
                icon={<Scales20Regular />}
                title={payeOnly ? "No PAYE schemes" : pensionOnly ? "No pension schemes" : "No statutory schemes"}
                description={payeOnly
                  ? "Create a PAYE scheme, then add a tax table for approval."
                  : pensionOnly
                    ? "Create a pension scheme, then add its contribution rates for approval."
                    : "Create the statutory schemes your payroll must calculate, then add and approve their rates."}
                action={
                  permissions.canWrite ? (
                    <Button icon={<Add20Regular />} onClick={() => setSchemeForm({ mode: "create" })}>
                      {createLabel}
                    </Button>
                  ) : undefined
                }
              />
            }
          />
        </>
      )}

      <SchemeDrawer
        scheme={selected}
        onClose={() => setSelectedId(null)}
        permissions={permissions}
        busy={busy}
        onToggleActive={(scheme, next) => void toggleActive(scheme, next)}
        onEditScheme={(scheme) => setSchemeForm({ mode: "edit", scheme })}
        onNewVersion={(scheme, source) => setEditor({ mode: "create", scheme, source })}
        onEditVersion={(scheme, version) => setEditor({ mode: "edit", scheme, version })}
        onSubmitVersion={(scheme, version) => void submitVersion(scheme, version)}
        onWithdrawVersion={(scheme, version) => void withdrawVersion(scheme, version)}
        onDeleteVersion={(scheme, version) => void deleteVersion(scheme, version)}
        onDeleteScheme={(scheme) => void deleteScheme(scheme)}
        onApproveVersion={(scheme, version) => setApproving({ scheme, version })}
        onRejectVersion={(scheme, version) => void rejectVersion(scheme, version)}
        onTest={(scheme, version) => setPreview({ open: true, jurisdiction: scheme.jurisdictionCode, paye: scheme.schemeType === "INCOME_TAX", draft: version ? { scheme, version } : null })}
      />

      {editor ? (
        <VersionEditorDrawer
          key={editor.mode === "edit" ? `edit-${editor.version.id}` : `create-${editor.scheme.id}-${editor.source?.id ?? "blank"}`}
          state={editor}
          schemes={schemes}
          onClose={() => setEditor(null)}
          onSaved={async () => {
            setEditor(null)
            await changed()
          }}
        />
      ) : null}

      {approving ? (
        <ApproveDrawer
          key={approving.version.id}
          scheme={approving.scheme}
          version={approving.version}
          onClose={() => setApproving(null)}
          onApproved={async () => {
            setApproving(null)
            await changed()
          }}
        />
      ) : null}

      {schemeForm ? (
        <SchemeFormDrawer
          key={schemeForm.mode === "edit" ? `scheme-${schemeForm.scheme.id}` : "scheme-new"}
          scheme={schemeForm.mode === "edit" ? schemeForm.scheme : null}
          fixedType={schemeType}
          payrollJurisdiction={payrollJurisdiction}
          jurisdictionOptions={jurisdictionOptions}
          onClose={() => setSchemeForm(null)}
          onSaved={async (saved, created) => {
            setSchemeForm(null)
            await changed()
            if (created) {
              setSelectedId(saved.id)
              setEditor({ mode: "create", scheme: saved, source: null })
            }
          }}
        />
      ) : null}

      {preview.open ? (
        <PreviewDrawer
          key={preview.draft ? `preview-${preview.draft.version.id}` : "preview"}
          schemes={schemes}
          draft={preview.draft}
          paye={payeOnly || Boolean(preview.paye)}
          defaultFrequency={settings?.settings.payrollFrequency ?? "MONTHLY"}
          defaultJurisdiction={preview.jurisdiction ?? payrollJurisdiction}
          jurisdictionOptions={jurisdictionOptions}
          onClose={() => setPreview({ open: false, draft: null })}
        />
      ) : null}
    </StepSection>
  )
}

/* ---------- Scheme drawer ---------- */

type VersionHandler = (scheme: StatutoryScheme, version: StatutorySchemeVersion) => void

function SchemeDrawer({
  scheme,
  onClose,
  permissions,
  busy,
  onToggleActive,
  onEditScheme,
  onNewVersion,
  onEditVersion,
  onSubmitVersion,
  onWithdrawVersion,
  onDeleteVersion,
  onDeleteScheme,
  onApproveVersion,
  onRejectVersion,
  onTest,
}: {
  scheme: StatutoryScheme | null
  onClose: () => void
  permissions: StepProps["permissions"]
  busy: string | null
  onToggleActive: (scheme: StatutoryScheme, next: boolean) => void
  onEditScheme: (scheme: StatutoryScheme) => void
  onNewVersion: (scheme: StatutoryScheme, source: StatutorySchemeVersion | null) => void
  onEditVersion: VersionHandler
  onSubmitVersion: VersionHandler
  onWithdrawVersion: VersionHandler
  onDeleteVersion: VersionHandler
  onDeleteScheme: (scheme: StatutoryScheme) => void
  onApproveVersion: VersionHandler
  onRejectVersion: VersionHandler
  onTest: (scheme: StatutoryScheme, version: StatutorySchemeVersion | null) => void
}) {
  // Expanded version cards, remembered per scheme; the newest version starts open.
  const [expandedState, setExpandedState] = React.useState<{ schemeId: number | null; ids: Set<number> }>({
    schemeId: null,
    ids: new Set(),
  })

  if (!scheme) {
    return (
      <AppDrawer open={false} onOpenChange={() => onClose()} title="Statutory scheme">
        {null}
      </AppDrawer>
    )
  }

  const current = scheme.versions.find((version) => version.id === scheme.current_version_id) ?? null
  const approved = latestApproved(scheme)
  const open = openVersion(scheme)
  const reference = (current ?? approved ?? latestVersion(scheme))?.legalReference ?? null
  const canWrite = permissions.canWrite

  const defaultExpanded = new Set(scheme.versions[0] ? [scheme.versions[0].id] : [])
  const expanded = expandedState.schemeId === scheme.id ? expandedState.ids : defaultExpanded
  const toggle = (id: number) => {
    const next = new Set(expanded)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setExpandedState({ schemeId: scheme.id, ids: next })
  }

  return (
    <AppDrawer
      open
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      size="lg"
      icon={<Scales20Regular />}
      title={`${scheme.code} · ${scheme.name}`}
      description={`${humanize(scheme.schemeType)} · ${humanize(scheme.jurisdictionCode)}`}
      headerAside={<SetupStatusTag status={scheme.isActive ? "ACTIVE" : "INACTIVE"} />}
      busy={busy === `active-${scheme.id}`}
      footer={
        <>
          {canWrite ? (
            <Button variant="outline" icon={<Delete20Regular />} disabled={busy !== null} onClick={() => onDeleteScheme(scheme)}>
              Delete scheme
            </Button>
          ) : null}
          <Button variant="outline" icon={<Calculator20Regular />} onClick={() => onTest(scheme, null)}>
            Test calculation
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-6">
        <section aria-labelledby={`scheme-${scheme.id}-details`} className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id={`scheme-${scheme.id}-details`} className="text-sm font-semibold text-foreground">
              Details
            </h3>
            {canWrite ? (
              <Button variant="ghost" size="small" icon={<Edit20Regular />} onClick={() => onEditScheme(scheme)}>
                Edit details
              </Button>
            ) : null}
          </div>
          <DetailGrid
            columns={3}
            items={[
              { label: "Code", value: scheme.code },
              { label: "Type", value: humanize(scheme.schemeType) },
              { label: "Jurisdiction", value: humanize(scheme.jurisdictionCode) },
              { label: "Employee component", value: scheme.employeeComponentCode ?? "Not linked" },
              { label: "Employer component", value: scheme.employerComponentCode ?? "Not linked" },
              {
                label: "In force today",
                value: current ? `Version ${current.versionNumber} · ${rateSummary(current)}` : "No approved version in force",
              },
              { label: "Legal reference", value: reference ?? "—" },
              { label: "Description", value: scheme.description ?? "—" },
            ]}
          />
          {canWrite ? (
            <ToggleRow
              label="Scheme active"
              description={
                approved
                  ? "Inactive schemes are not calculated in payroll."
                  : "A scheme can be activated only once a version is approved."
              }
              checked={scheme.isActive}
              disabled={busy === `active-${scheme.id}` || (!scheme.isActive && !approved)}
              onChange={(next) => onToggleActive(scheme, next)}
            />
          ) : null}
        </section>

        <section aria-labelledby={`scheme-${scheme.id}-versions`} className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id={`scheme-${scheme.id}-versions`} className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <History20Regular aria-hidden="true" /> Version history
            </h3>
            {canWrite ? (
              <Button
                size="small"
                icon={<Add20Regular />}
                disabled={Boolean(open)}
                onClick={() => onNewVersion(scheme, approved)}
              >
                New version
              </Button>
            ) : null}
          </div>
          {open && canWrite ? (
            <ProfileNotice tone="info">
              Version {open.versionNumber} is {humanize(open.status).toLowerCase()}. Finish, reject or delete it before
              starting another version.
            </ProfileNotice>
          ) : null}
          {scheme.versions.length ? (
            <ol className="flex flex-col gap-3" aria-label={`${scheme.code} versions`}>
              {scheme.versions.map((version) => (
                <VersionCard
                  key={version.id}
                  scheme={scheme}
                  version={version}
                  current={version.id === scheme.current_version_id}
                  expanded={expanded.has(version.id)}
                  onToggle={() => toggle(version.id)}
                  permissions={permissions}
                  busy={busy}
                  blockedByOpen={Boolean(open)}
                  onNewVersion={onNewVersion}
                  onEditVersion={onEditVersion}
                  onSubmitVersion={onSubmitVersion}
                  onWithdrawVersion={onWithdrawVersion}
                  onDeleteVersion={onDeleteVersion}
                  onApproveVersion={onApproveVersion}
                  onRejectVersion={onRejectVersion}
                  onTest={onTest}
                />
              ))}
            </ol>
          ) : (
            <SetupEmptyState
              icon={<History20Regular />}
              title="No versions yet"
              description="Add the first version with the rates, base and effective date for this scheme."
              action={
                canWrite ? (
                  <Button icon={<Add20Regular />} onClick={() => onNewVersion(scheme, null)}>
                    Add first version
                  </Button>
                ) : undefined
              }
            />
          )}
        </section>
      </div>
    </AppDrawer>
  )
}

function VersionCard({
  scheme,
  version,
  current,
  expanded,
  onToggle,
  permissions,
  busy,
  blockedByOpen,
  onNewVersion,
  onEditVersion,
  onSubmitVersion,
  onWithdrawVersion,
  onDeleteVersion,
  onApproveVersion,
  onRejectVersion,
  onTest,
}: {
  scheme: StatutoryScheme
  version: StatutorySchemeVersion
  current: boolean
  expanded: boolean
  onToggle: () => void
  permissions: StepProps["permissions"]
  busy: string | null
  blockedByOpen: boolean
  onNewVersion: (scheme: StatutoryScheme, source: StatutorySchemeVersion | null) => void
  onEditVersion: VersionHandler
  onSubmitVersion: VersionHandler
  onWithdrawVersion: VersionHandler
  onDeleteVersion: VersionHandler
  onApproveVersion: VersionHandler
  onRejectVersion: VersionHandler
  onTest: (scheme: StatutoryScheme, version: StatutorySchemeVersion | null) => void
}) {
  const detailsId = `statutory-version-${version.id}-details`
  const editable = version.status === "DRAFT" || version.status === "REJECTED"
  const actionBusy = Boolean(busy && busy.endsWith(`-${version.id}`))

  return (
    <li className="rounded-lg border border-border bg-background">
      <div className="flex flex-col gap-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-foreground">Version {version.versionNumber}</span>
              <SetupStatusTag status={version.status} />
              {current ? <RecordStatusTag status="active" label="In force today" tone="success" /> : null}
              {version.requiresVerification && version.status !== "APPROVED" ? (
                <RecordStatusTag status="verification" label="Rates not verified" tone="warning" />
              ) : null}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {effectiveRange(version)} · {rateSummary(version)}
            </p>
          </div>
          <Button
            variant="ghost"
            size="small"
            icon={expanded ? <ChevronUp20Regular /> : <ChevronDown20Regular />}
            aria-expanded={expanded}
            aria-controls={detailsId}
            onClick={onToggle}
          >
            {expanded ? "Hide details" : "Details"}
          </Button>
        </div>

        <dl className="grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
          {version.approvedAt ? (
            <div className="flex gap-1">
              <dt className="text-muted-foreground">Approved:</dt>
              <dd>{formatDateTime(version.approvedAt)}</dd>
            </div>
          ) : null}
          {version.submittedAt && version.status === "PENDING_APPROVAL" ? (
            <div className="flex gap-1">
              <dt className="text-muted-foreground">Submitted:</dt>
              <dd>{formatDateTime(version.submittedAt)}</dd>
            </div>
          ) : null}
          {version.changeReason ? (
            <div className="flex gap-1 sm:col-span-2">
              <dt className="shrink-0 text-muted-foreground">Change reason:</dt>
              <dd className="min-w-0 break-words">{version.changeReason}</dd>
            </div>
          ) : null}
        </dl>

        {version.status === "REJECTED" && version.rejectionReason ? (
          <ProfileNotice tone="danger">
            <span className="font-medium">Rejected:</span> {version.rejectionReason}
          </ProfileNotice>
        ) : null}

        {expanded ? (
          <div id={detailsId} className="border-t border-border pt-3">
            <VersionDetails version={version} />
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          {permissions.canWrite && editable ? (
            <Button size="small" variant="outline" icon={<Edit20Regular />} disabled={actionBusy} onClick={() => onEditVersion(scheme, version)}>
              Edit
            </Button>
          ) : null}
          {permissions.canWrite && version.status === "DRAFT" ? (
            <Button size="small" icon={<Send20Regular />} disabled={actionBusy} onClick={() => onSubmitVersion(scheme, version)}>
              {busy === `submit-${version.id}` ? "Submitting…" : "Submit for approval"}
            </Button>
          ) : null}
          {permissions.canApproveStatutory && version.status === "PENDING_APPROVAL" ? (
            <>
              <Button size="small" icon={<ShieldCheckmark20Regular />} disabled={actionBusy || preparedByMe(permissions.membershipId, version)}
                title={preparedByMe(permissions.membershipId, version) ? "A separate reviewer must approve this version" : undefined}
                onClick={() => onApproveVersion(scheme, version)}>
                Approve
              </Button>
              <Button size="small" variant="outline" icon={<Dismiss20Regular />} disabled={actionBusy} onClick={() => onRejectVersion(scheme, version)}>
                {busy === `reject-${version.id}` ? "Rejecting…" : "Reject"}
              </Button>
            </>
          ) : null}
          {permissions.canWrite && version.status === "PENDING_APPROVAL" ? (
            <Button size="small" variant="outline" icon={<ArrowUndo20Regular />} disabled={actionBusy} onClick={() => onWithdrawVersion(scheme, version)}>
              {busy === `withdraw-${version.id}` ? "Withdrawing…" : "Withdraw"}
            </Button>
          ) : null}
          {permissions.canWrite && version.status === "APPROVED" ? (
            <Button
              size="small"
              variant="outline"
              icon={<DocumentCopy20Regular />}
              disabled={blockedByOpen}
              title={blockedByOpen ? "Finish the open version first" : undefined}
              onClick={() => onNewVersion(scheme, version)}
            >
              Copy as new version
            </Button>
          ) : null}
          {version.status !== "APPROVED" ? (
            <Button size="small" variant="ghost" icon={<Play20Regular />} onClick={() => onTest(scheme, version)}>
              Test this version
            </Button>
          ) : null}
          {permissions.canWrite ? (
            <Button
              size="small"
              variant="ghost"
              icon={<Delete20Regular />}
              className="!text-destructive"
              disabled={actionBusy}
              onClick={() => onDeleteVersion(scheme, version)}
            >
              {busy === `delete-${version.id}` ? "Deleting…" : "Delete"}
            </Button>
          ) : null}
        </div>
        {permissions.canWrite && version.status === "REJECTED" ? (
          <p className="text-xs text-muted-foreground">Edit the version to correct it; saving returns it to draft so it can be submitted again.</p>
        ) : null}
      </div>
    </li>
  )
}

function VersionDetails({ version }: { version: StatutorySchemeVersion }) {
  const progressive = version.calculationMethod === "PROGRESSIVE"
  const approvalErrors = version.paye_band_approval_errors ?? []
  const bandColumns: SetupColumn<StatutoryTaxBand>[] = [
    { key: "seq", header: "Band", cell: (band) => band.sequence },
    { key: "lower", header: "From", numeric: true, cell: (band) => formatAmount(band.lowerBound) },
    { key: "upper", header: "To", numeric: true, cell: (band) => (band.upperBound === null ? "No limit" : formatAmount(band.upperBound)) },
    { key: "fixed", header: "Fixed amount", numeric: true, cell: (band) => formatAmount(band.fixedAmount) },
    { key: "rate", header: "Rate on excess", numeric: true, cell: (band) => formatRate(band.rate) },
  ]
  return (
    <div className="flex flex-col gap-4">
      {approvalErrors.length ? <ProfileNotice tone="danger">
        <div>
          <p className="font-medium">Correct these PAYE settings before approval.</p>
          <ul className="mt-1 list-disc pl-5">{approvalErrors.map((message) => <li key={message}>{message}</li>)}</ul>
        </div>
      </ProfileNotice> : null}
      <DetailGrid
        columns={3}
        items={[
          { label: "Effective", value: effectiveRange(version) },
          { label: "Calculation", value: humanize(version.calculationMethod) },
          { label: "Calculation base", value: humanize(version.calculationBase) },
          ...(progressive
            ? []
            : [
                { label: "Employee rate", value: formatRate(version.employeeRate) },
                { label: "Employer rate", value: formatRate(version.employerRate) },
              ]),
          { label: "Base ceiling", value: version.baseCeiling ? formatAmount(version.baseCeiling) : "No ceiling" },
          { label: "Frequency", value: humanize(version.contributionFrequency) },
          ...SUBMONTHLY_FREQUENCIES.map((frequency) => {
            const rule = version.payCycleRules?.find((item) => item.frequency === frequency)
            return { label: `${humanize(frequency)} method`, value: rule ? humanize(rule.method) : "Unconfigured" }
          }),
          { label: "Applies to", value: humanize(version.applicability) },
          { label: "Eligibility", value: eligibilitySummary(version.eligibilityRules) },
          { label: "Deduct before PAYE", value: yesNo(version.deductBeforePaye) },
          { label: "Membership number required", value: yesNo(version.membershipNumberRequired) },
          { label: "Generates liability", value: yesNo(version.generatesLiability) },
          { label: "Remittance deadline", value: version.remittanceDueRule
            ? `${version.remittanceDueRule.type === "DAYS_AFTER" ? `${version.remittanceDueRule.days} days after` : version.remittanceDueRule.type === "NEXT_MONTH_DAY" ? `Day ${version.remittanceDueRule.days} of the month after` : "End of month after"} ${version.remittanceDueRule.basis === "PERIOD_END" ? "period end" : "payment date"}`
            : "—" },
          { label: "Legal reference", value: version.legalReference ?? "—" },
        ]}
      />
      {progressive ? (
        <SetupTable
          rows={version.taxBands}
          columns={bandColumns}
          rowKey={(band) => band.id ?? band.sequence}
          ariaLabel={`Tax bands for version ${version.versionNumber}`}
          empty={<p className="text-sm text-muted-foreground">No tax bands.</p>}
        />
      ) : null}
      {version.payeEarningTreatments?.length ? (
        <section className="space-y-2">
          <h4 className="text-sm font-semibold">PAYE treatment for special earnings</h4>
          <SetupTable
            columns={[
              { key: "source", header: "Earning source", cell: (rule) => humanize(rule.source) },
              { key: "component", header: "Earning component", cell: (rule) => rule.componentCode ?? "All in source" },
              { key: "share", header: "Taxable share", numeric: true, cell: (rule) => formatRate(rule.taxablePercent) },
              { key: "method", header: "Method", cell: (rule) => rule.method === "SEPARATE_RATE" ? `Separate rate ${formatRate(rule.withholdingRate)}` : humanize(rule.method ?? "ORDINARY") },
              { key: "reference", header: "Authority reference", cell: (rule) => rule.authorityReference },
            ]}
            rows={version.payeEarningTreatments}
            rowKey={(rule) => `${rule.source}:${rule.componentCode ?? ""}`}
            ariaLabel="PAYE treatment for bonuses, arrears and final settlements"
          />
        </section>
      ) : null}
      {version.payCycleRules?.filter((rule) => rule.method === "PER_PAY_RUN").map((rule) => (
        <section className="space-y-2" key={rule.frequency}>
          <h4 className="text-sm font-semibold">{humanize(rule.frequency)} per-run calculation</h4>
          <p className="text-sm text-muted-foreground">Base ceiling {rule.baseCeiling ? formatAmount(rule.baseCeiling) : "unlimited"}</p>
          {rule.bands.length ? <SetupTable
            rows={rule.bands.map((band, index) => ({ ...band, sequence: index + 1 }))}
            columns={bandColumns}
            rowKey={(band) => band.sequence}
            ariaLabel={`${humanize(rule.frequency)} per-run tax bands`}
          /> : null}
        </section>
      ))}
    </div>
  )
}

/* ---------- Version editor ---------- */

function VersionEditorDrawer({
  state,
  schemes,
  onClose,
  onSaved,
}: {
  state: EditorState
  schemes: StatutoryScheme[]
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const scheme = state.scheme
  const fullScheme = schemes.find((item) => item.id === scheme.id) ?? null
  const approved = fullScheme ? latestApproved(fullScheme) : null
  // The drawer is keyed per version, so the starting form is computed once.
  const [initial] = React.useState<VersionForm>(() => {
    if (state.mode === "edit") return formFromVersion(state.version, false)
    if (state.source) return formFromVersion(state.source, true)
    return blankForm(scheme.schemeType)
  })
  const [form, setForm] = React.useState<VersionForm>(initial)
  const [errors, setErrors] = React.useState<FieldErrors>({})
  const { busy, error: serverError, submit } = useDrawerSubmit()
  const dirty = formSignature(form) !== formSignature(initial)

  const set = <K extends keyof VersionForm>(key: K, value: VersionForm[K]) => {
    setForm((previous) => ({ ...previous, [key]: value }))
    setErrors((previous) => ({ ...previous, [key]: undefined }))
  }

  const progressive = form.method === "PROGRESSIVE"
  const paye = scheme.schemeType === "INCOME_TAX"
  const earningComponents = useSetupData((token) => payrollSetupApi.listComponents(token), paye)
  const nextTreatmentKey = React.useRef(0)
  const earningOptions = (earningComponents.data ?? []).filter(({ category }) => category === "EARNING").map(({ code, name }) => ({ value: code, label: `${code} · ${name}` }))
  const hints = progressive ? bandHints(form.bands, paye) : null

  const setBand = (index: number, patch: Partial<BandDraft>) =>
    setForm((previous) => ({
      ...previous,
      bands: previous.bands.map((band, position) => (position === index ? { ...band, ...patch } : band)),
    }))

  const addBand = () =>
    setForm((previous) => {
      const last = previous.bands[previous.bands.length - 1]
      return {
        ...previous,
        bands: [
          ...previous.bands,
          { key: newBandKey(), lower: last ? last.upper : "0", upper: "", fixed: "", rate: "" },
        ],
      }
    })

  const removeBand = (index: number) =>
    setForm((previous) => ({ ...previous, bands: previous.bands.filter((_, position) => position !== index) }))

  async function save() {
    const found = validateVersion(form)
    setErrors(found)
    if (Object.values(found).some(Boolean)) {
      toast.error("Check the highlighted fields.")
      return
    }
    const body = payloadFrom(form, state.mode === "edit" ? state.version.version : undefined)
    const result = await submit(
      (token) =>
        state.mode === "edit"
          ? payrollSetupApi.updateVersion(token, state.version.id, body)
          : payrollSetupApi.createVersion(token, scheme.id, body),
      state.mode === "edit" ? `Version ${state.version.versionNumber} saved as draft` : `New ${scheme.code} version saved as draft`,
      "The version could not be saved",
    )
    if (result) await onSaved()
  }

  const title =
    state.mode === "edit"
      ? `Edit ${scheme.code} version ${state.version.versionNumber}`
      : state.source
        ? `New ${scheme.code} version (copy of version ${state.source.versionNumber})`
        : `New ${scheme.code} version`

  const baseOptions = toOptions(STATUTORY_CALCULATION_BASES).map((option) => ({
    ...option,
    disabled: !progressive && option.value === "TAXABLE_INCOME",
  }))

  return (
    <AppDrawer
      open
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      size="lg"
      icon={<Gavel20Regular />}
      title={title}
      description="Saved versions are drafts. Payroll uses a version only after it is submitted and approved."
      busy={busy}
      dirty={dirty}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon={<Checkmark20Regular />} onClick={() => void save()} disabled={busy}>
            {busy ? "Saving…" : "Save draft"}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
        noValidate
      >
        {serverError ? <ProfileNotice tone="danger">{serverError}</ProfileNotice> : null}
        {state.mode === "edit" && state.version.status === "REJECTED" ? (
          <ProfileNotice tone="info">Saving a rejected version returns it to draft so it can be submitted again.</ProfileNotice>
        ) : null}
        {state.mode === "edit" && state.version.requiresVerification ? (
          <ProfileNotice tone="warning">
            These are example rates. Verify the rates, calculation base and applicability against the current law or authority
            notice before submitting.
          </ProfileNotice>
        ) : null}

        <EditorSection title="Effective dates">
          <FormGrid>
            <FormField
              label="Effective from"
              required
              error={errors.effectiveFrom}
              hint={approved ? `Must be after ${formatDate(approved.effectiveFrom)}, when approved version ${approved.versionNumber} starts.` : undefined}
            >
              <DateInput
                className="max-w-none"
                value={form.effectiveFrom}
                onValueChange={(value) => set("effectiveFrom", value)}
                aria-label="Effective from"
              />
            </FormField>
            <FormField
              label="Effective to"
              error={errors.effectiveTo}
              hint="Leave blank for open-ended. Approving a later version ends this one automatically."
            >
              <div className="flex min-w-0 items-center gap-2">
                <DateInput
                  className="min-w-0 max-w-none flex-1"
                  value={form.effectiveTo}
                  min={form.effectiveFrom || undefined}
                  onValueChange={(value) => set("effectiveTo", value)}
                  aria-label="Effective to"
                />
                {form.effectiveTo ? (
                  <Button variant="ghost" size="small" onClick={() => set("effectiveTo", "")} aria-label="Clear effective to date">
                    Clear
                  </Button>
                ) : null}
              </div>
            </FormField>
          </FormGrid>
        </EditorSection>

        <EditorSection title="Calculation">
          <FormGrid>
            <SelectField
              label="Calculation method"
              required
              value={form.method}
              options={toOptions(STATUTORY_CALCULATION_METHODS)}
              hint={progressive && paye ? "For a flat rate, use one band starting at zero with no upper limit." : progressive ? "Tax due from progressive bands." : "A percentage of the selected base."}
              onChange={(value) => {
                const method = pick(STATUTORY_CALCULATION_METHODS, value, "PERCENTAGE")
                setForm((previous) => ({
                  ...previous,
                  method,
                  base: method === "PROGRESSIVE" ? "TAXABLE_INCOME" : previous.base === "TAXABLE_INCOME" ? "GROSS" : previous.base,
                  bands:
                    method === "PROGRESSIVE" && !previous.bands.length
                      ? [{ key: newBandKey(), lower: "0", upper: "", fixed: "0", rate: "0" }]
                      : previous.bands,
                }))
                setErrors({})
              }}
            />
            <SelectField
              label="Calculation base"
              required
              value={form.base}
              options={baseOptions}
              error={errors.base}
              hint={progressive ? "PAYE uses taxable income: gross less pre-PAYE deductions." : undefined}
              onChange={(value) => set("base", pick(STATUTORY_CALCULATION_BASES, value, "GROSS"))}
            />
            {!progressive ? (
              <>
                <FormField label="Employee rate" error={errors.employeeRate} hint="Percentage deducted from the employee.">
                  <Input
                    inputMode="decimal"
                    value={form.employeeRate}
                    onChange={(_, data) => set("employeeRate", data.value)}
                    contentAfter={<span aria-hidden="true">%</span>}
                  />
                </FormField>
                <FormField label="Employer rate" error={errors.employerRate} hint="Percentage paid by the employer.">
                  <Input
                    inputMode="decimal"
                    value={form.employerRate}
                    onChange={(_, data) => set("employerRate", data.value)}
                    contentAfter={<span aria-hidden="true">%</span>}
                  />
                </FormField>
              </>
            ) : null}
            <FormField label="Base ceiling" error={errors.baseCeiling} hint="Highest base the rate applies to. Blank for no ceiling.">
              <Input inputMode="decimal" value={form.baseCeiling} onChange={(_, data) => set("baseCeiling", data.value)} />
            </FormField>
            <SelectField
              label="Contribution frequency"
              required
              value={form.frequency}
              options={toOptions(CONTRIBUTION_FREQUENCIES)}
              onChange={(value) => set("frequency", value)}
            />
          </FormGrid>
          {progressive && hints ? (
            <TaxBandEditor
              bands={form.bands}
              hints={hints}
              error={errors.bands}
              onChange={setBand}
              onAdd={addBand}
              onRemove={removeBand}
            />
          ) : null}
        </EditorSection>

        <EditorSection title="Weekly and fortnightly calculation">
          <p className="text-sm text-muted-foreground">Choose how withholding is calculated for each cycle. Month to date uses the scheduled payment month and deducts amounts already booked in locked runs.</p>
          {form.payCycles.map((rule) => {
            const label = rule.frequency === "WEEKLY" ? "Weekly" : "Fortnightly"
            const change = (patch: Partial<PayCycleDraft>) => setForm((previous) => ({
              ...previous,
              payCycles: previous.payCycles.map((item) => item.frequency === rule.frequency ? { ...item, ...patch } : item),
            }))
            return (
              <div key={rule.frequency} className="space-y-3 rounded-lg border border-border p-3">
                <FormGrid>
                  <SelectField label={`${label} method`} value={rule.method} options={[
                    { value: "", label: "Unconfigured" },
                    { value: "MONTH_TO_DATE", label: "Month to date" },
                    { value: "PER_PAY_RUN", label: "Per pay run" },
                  ]} onChange={(value) => change({
                    method: value as PayCycleDraft["method"],
                    bands: value === "PER_PAY_RUN" && !rule.bands.length ? [firstBand()] : rule.bands,
                  })} />
                  {rule.method === "PER_PAY_RUN" ? <FormField label={`${label} base ceiling`} error={errors[`${rule.frequency}Ceiling`]} hint="Leave blank for no ceiling.">
                    <Input inputMode="decimal" value={rule.ceiling} onChange={(event) => change({ ceiling: event.target.value })} />
                  </FormField> : null}
                </FormGrid>
                {rule.method === "PER_PAY_RUN" && progressive ? <TaxBandEditor
                  bands={rule.bands}
                  hints={bandHints(rule.bands, paye, true)}
                  error={errors[rule.frequency]}
                  onChange={(index, patch) => change({ bands: rule.bands.map((band, position) => index === position ? { ...band, ...patch } : band) })}
                  onAdd={() => change({ bands: [...rule.bands, { ...firstBand(), lower: rule.bands.at(-1)?.upper ?? "0", fixed: "", rate: "" }] })}
                  onRemove={(index) => change({ bands: rule.bands.filter((_, position) => position !== index) })}
                /> : null}
              </div>
            )
          })}
        </EditorSection>

        {paye ? <EditorSection title="PAYE treatment for special earnings">
          <p className="text-sm text-muted-foreground">Set the share that enters taxable income for bonuses, arrears and final settlements. Enter 100 for fully taxable or 0 for exempt. A component-specific rule takes precedence over a rule for the whole source. Other earnings use their component settings.</p>
          {errors.payeTreatments ? <ProfileNotice tone="danger">{errors.payeTreatments}</ProfileNotice> : null}
          {earningComponents.error ? <ProfileNotice tone="danger">{earningComponents.error}</ProfileNotice> : null}
          {form.payeTreatments.map((rule) => {
            const change = (patch: Partial<PayeEarningTreatment>) => set("payeTreatments", form.payeTreatments.map((item) => item.key === rule.key ? { ...item, ...patch } : item))
            const componentOptions = [...earningOptions]
            if (rule.componentCode && !componentOptions.some(({ value }) => value === rule.componentCode)) {
              componentOptions.push({ value: rule.componentCode, label: rule.componentCode })
            }
            return <div key={rule.key} className="space-y-3 rounded-lg border border-border p-3">
              <FormGrid>
                <SelectField label="Earning source" value={rule.source} options={toOptions(PAYE_EARNING_SOURCES)} onChange={(value) => change({ source: pick(PAYE_EARNING_SOURCES, value, "BONUS"), ...(value !== "ARREARS" && rule.method === "ORIGINAL_PERIOD" && { method: "ORDINARY" }) })} />
                <SelectField label="Earning component" required={rule.source === "BONUS"} value={rule.componentCode ?? ""} options={[
                  { value: "", label: rule.source === "BONUS" ? "Choose a bonus component" : "All earnings from this source" },
                  ...componentOptions,
                ]} onChange={(value) => change({ componentCode: value || null })} />
                <FormField label="Taxable share" required>
                  <Input inputMode="decimal" value={rule.taxablePercent} contentAfter={<span aria-hidden="true">%</span>} onChange={(_, data) => change({ taxablePercent: data.value })} />
                </FormField>
                <SelectField label="Withholding method" value={rule.method ?? "ORDINARY"} options={[
                  { value: "ORDINARY", label: "Include in normal PAYE bands" },
                  { value: "SEPARATE_RATE", label: "Withhold using a separate approved rate" },
                  ...(rule.source === "ARREARS" ? [{ value: "ORIGINAL_PERIOD", label: "Reassess the original payroll period" }] : []),
                ]} onChange={(value) => change({ method: value as PayeEarningTreatment["method"], withholdingRate: null })} />
                {rule.method === "SEPARATE_RATE" && <FormField label="Separate withholding rate (%)" required>
                  <Input value={rule.withholdingRate ?? ""} inputMode="decimal" onChange={(_, data) => change({ withholdingRate: data.value })} />
                </FormField>}
                <FormField label="Authority reference" required>
                  <Input value={rule.authorityReference} maxLength={255} onChange={(_, data) => change({ authorityReference: data.value })} />
                </FormField>
              </FormGrid>
              <Button type="button" variant="ghost" icon={<Delete20Regular />} onClick={() => set("payeTreatments", form.payeTreatments.filter(({ key }) => key !== rule.key))}>Remove treatment</Button>
            </div>
          })}
          <Button type="button" variant="secondary" icon={<Add20Regular />} disabled={form.payeTreatments.length >= 50} onClick={() => set("payeTreatments", [...form.payeTreatments, {
            key: `new-${++nextTreatmentKey.current}`, source: "BONUS", componentCode: null, taxablePercent: "", authorityReference: "",
          }])}>Add treatment</Button>
        </EditorSection> : null}

        <EditorSection title="Who it applies to">
          <FormGrid>
            <SelectField
              label="Applicability"
              required
              value={form.applicability}
              options={toOptions(STATUTORY_APPLICABILITY)}
              hint={
                form.applicability === "ENROLLED_MEMBERS"
                  ? "Only employees registered as members of this scheme."
                  : form.applicability === "LOAN_BENEFICIARIES"
                    ? "Only employees flagged as loan beneficiaries."
                    : form.applicability === "EMPLOYER"
                      ? "An employer obligation: no employee deduction."
                      : "Every employee in payroll."
              }
              onChange={(value) => set("applicability", pick(STATUTORY_APPLICABILITY, value, "ALL_EMPLOYEES"))}
            />
            <FormField label="Minimum employer headcount" error={errors.minHeadcount} hint="Applies only to employers with at least this many employees.">
              <Input inputMode="numeric" value={form.minHeadcount} onChange={(_, data) => set("minHeadcount", data.value)} />
            </FormField>
            {["HEALTH_INSURANCE", "EMPLOYER_LEVY", "WORKERS_COMPENSATION"].includes(state.scheme.schemeType) ? (
              <FormField label="Employer exemption reference" hint="Enter the authority reference for a verified exemption. Use zero rates and clear membership, pre-tax deduction and remittance settings.">
                <Input maxLength={255} value={form.exemptionReference} onChange={(_, data) => set("exemptionReference", data.value)} />
              </FormField>
            ) : null}
            <SelectField
              label="Employer sector"
              value={form.sector}
              options={[
                { value: "", label: "Any sector" },
                { value: "PUBLIC", label: "Public sector only" },
                { value: "PRIVATE", label: "Private sector only" },
              ]}
              onChange={(value) => set("sector", value === "PUBLIC" || value === "PRIVATE" ? value : "")}
            />
            {paye ? <>
              <SelectField
                label="Tax residency"
                value={codeList(form.residency).length === 1 ? codeList(form.residency)[0] : "ALL"}
                options={[...toOptions(TAX_RESIDENCIES), { value: "ALL", label: "Residents and non-residents" }]}
                onChange={(value) => set("residency", value === "ALL" ? TAX_RESIDENCIES.join(", ") : value)}
              />
              <SelectField
                label="Employment tax category"
                value={form.taxCategories.length === 2 ? "ALL" : form.taxCategories[0] ?? "PRIMARY_EMPLOYMENT"}
                options={[...toOptions(EMPLOYMENT_TAX_CATEGORIES), { value: "ALL", label: "Primary and secondary employment" }]}
                onChange={(value) => set("taxCategories", value === "ALL" ? [...EMPLOYMENT_TAX_CATEGORIES] : [value])}
                hint="Payroll matches this to the employee’s effective tax details."
              />
            </> : <FormField label="Tax residency codes" hint="Selectivity uses employee tax details. Enter comma-separated codes or leave blank for all.">
              <Input value={form.residency} onChange={(_, data) => set("residency", data.value)} />
            </FormField>}
            <FormField label="Employment types" hint="Comma separated codes, e.g. PERMANENT, CONTRACT. Blank applies to all." className="sm:col-span-2">
              <Input value={form.employmentTypes} onChange={(_, data) => set("employmentTypes", data.value)} />
            </FormField>
          </FormGrid>
        </EditorSection>

        <EditorSection title="Options">
          <div className="grid gap-2 @xl/drawer:grid-cols-3">
            <ToggleRow
              label="Deduct before PAYE"
              description="The employee contribution reduces taxable income."
              checked={form.deductBeforePaye}
              onChange={(value) => set("deductBeforePaye", value)}
            />
            <ToggleRow
              label="Membership number required"
              description="Employees need a membership number on file."
              checked={form.membershipRequired}
              onChange={(value) => set("membershipRequired", value)}
            />
            <ToggleRow
              label="Generate liability"
              description="Amounts are owed to the authority and posted as a liability."
              checked={form.generatesLiability}
              onChange={(value) => set("generatesLiability", value)}
            />
          </div>
        </EditorSection>

        {form.generatesLiability ? <EditorSection title="Remittance deadline">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Deadline rule">
              <FluentSelect value={form.remittanceType} onChange={(value) => set("remittanceType", value as VersionForm["remittanceType"])}
                options={[{ value: "", label: "No deadline configured" }, { value: "DAYS_AFTER", label: "Days after date" },
                  { value: "NEXT_MONTH_END", label: "End of following month" },
                  { value: "NEXT_MONTH_DAY", label: "Day of following month" }]} />
            </FormField>
            {form.remittanceType ? <FormField label="Deadline starts from">
              <FluentSelect value={form.remittanceBasis} onChange={(value) => set("remittanceBasis", value as VersionForm["remittanceBasis"])}
                options={[{ value: "PERIOD_END", label: "Period end date" }, { value: "PAYMENT_DATE", label: "Scheduled payment date" }]} />
            </FormField> : null}
            {form.remittanceType === "DAYS_AFTER" || form.remittanceType === "NEXT_MONTH_DAY" ? <FormField
              label={form.remittanceType === "NEXT_MONTH_DAY" ? "Day" : "Number of days"} required error={errors.remittanceDays}>
              <Input inputMode="numeric" value={form.remittanceDays} onChange={(_, data) => set("remittanceDays", data.value)} />
            </FormField> : null}
          </div>
        </EditorSection> : null}
        <EditorSection title="Reference">
          <div className="grid gap-4">
            <FormField label="Legal reference" hint="Act, schedule, authority notice or approved withholding policy." error={errors.legalReference}>
              <Input value={form.legalReference} maxLength={255} onChange={(_, data) => set("legalReference", data.value)} />
            </FormField>
            <FormField label="Change reason" hint="Why this version is needed; shown in the version history.">
              <Textarea
                formatting={false}
                value={form.changeReason}
                maxLength={2000}
                onChange={(_, data) => set("changeReason", data.value)}
              />
            </FormField>
          </div>
        </EditorSection>
      </form>
    </AppDrawer>
  )
}

function EditorSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-3 text-sm font-semibold text-foreground">{title}</legend>
      {children}
    </fieldset>
  )
}

function TaxBandEditor({
  bands,
  hints,
  error,
  onChange,
  onAdd,
  onRemove,
}: {
  bands: BandDraft[]
  hints: BandHints
  error?: string
  onChange: (index: number, patch: Partial<BandDraft>) => void
  onAdd: () => void
  onRemove: (index: number) => void
}) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-foreground">Tax bands</h4>
          <p className="text-xs text-muted-foreground">
            Tax = fixed amount + rate × (income − lower bound). Each band starts where the previous one ends; leave the last
            band&apos;s upper bound blank.
          </p>
        </div>
        <Button size="small" variant="outline" icon={<Add20Regular />} onClick={onAdd} disabled={bands.length >= 20}>
          Add band
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      {hints.general.map((message) => (
        <p key={message} className="text-xs text-amber-700 dark:text-amber-300">
          {message}
        </p>
      ))}
      <ol className="flex flex-col gap-3" aria-label="Tax bands">
        {bands.map((band, index) => {
          const isLast = index === bands.length - 1
          const bandErrors = hints.errors[index] ?? []
          const bandWarnings = hints.warnings[index] ?? []
          const expected = hints.expectedFixedAmounts[index]
          const label = `Band ${index + 1}`
          return (
            <li key={band.key} className={cn("rounded-md border border-border p-3", bandErrors.length && "border-amber-300 dark:border-amber-800")}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">{label}</span>
                <Button
                  size="small"
                  variant="ghost"
                  icon={<Delete20Regular />}
                  aria-label={`Remove ${label.toLowerCase()}`}
                  onClick={() => onRemove(index)}
                  disabled={bands.length <= 1}
                />
              </div>
              <div className="grid gap-3 @xs/drawer:grid-cols-2 @2xl/drawer:grid-cols-4">
                <FormField label="Lower bound">
                  <Input aria-label={`${label} lower bound`} inputMode="decimal" value={band.lower} onChange={(_, data) => onChange(index, { lower: data.value })} />
                </FormField>
                <FormField label="Upper bound" hint={isLast ? "Blank = no limit" : undefined}>
                  <Input
                    aria-label={`${label} upper bound`}
                    inputMode="decimal"
                    value={band.upper}
                    placeholder={isLast ? "No limit" : undefined}
                    onChange={(_, data) => onChange(index, { upper: data.value })}
                  />
                </FormField>
                <FormField
                  label="Fixed amount"
                  hint={expected && !expected.mismatch ? `Expected accumulated tax ${expected.amount}` : undefined}
                  error={expected?.mismatch ? `Approval requires accumulated tax of ${expected.amount} from the previous band.` : undefined}
                >
                  <Input aria-label={`${label} fixed amount`} inputMode="decimal" value={band.fixed} onChange={(_, data) => onChange(index, { fixed: data.value })} />
                </FormField>
                <FormField label="Rate">
                  <Input
                    aria-label={`${label} rate percent`}
                    inputMode="decimal"
                    value={band.rate}
                    contentAfter={<span aria-hidden="true">%</span>}
                    onChange={(_, data) => onChange(index, { rate: data.value })}
                  />
                </FormField>
              </div>
              {bandErrors.length || bandWarnings.length ? (
                <ul className="mt-2 flex flex-col gap-0.5 text-[11px]" aria-live="polite">
                  {bandErrors.map((message) => (
                    <li key={message} className="text-amber-700 dark:text-amber-300">
                      {message}
                    </li>
                  ))}
                  {bandWarnings.map((message) => (
                    <li key={message} className="text-muted-foreground">
                      {message}
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/* ---------- Approve ---------- */

function ApproveDrawer({
  scheme,
  version,
  onClose,
  onApproved,
}: {
  scheme: StatutoryScheme
  version: StatutorySchemeVersion
  onClose: () => void
  onApproved: () => Promise<void>
}) {
  const [verified, setVerified] = React.useState(false)
  const [note, setNote] = React.useState("")
  const { busy, error, submit } = useDrawerSubmit()
  const checkboxId = React.useId()
  const approvalBlocked = Boolean(version.paye_band_approval_errors?.length)

  async function approve() {
    if (!verified || approvalBlocked) return
    const result = await submit(
      (token) => payrollSetupApi.approveVersion(token, version.id, { rates_verified: true, note: note.trim() || undefined }),
      `${scheme.code} version ${version.versionNumber} approved`,
      "The version could not be approved",
    )
    if (result) await onApproved()
  }

  return (
    <AppDrawer
      open
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      size="md"
      icon={<ShieldCheckmark20Regular />}
      title={`Approve ${scheme.code} version ${version.versionNumber}`}
      description="Approved versions are used by payroll from their effective date."
      busy={busy}
      dirty={verified || Boolean(note.trim())}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon={<ShieldCheckmark20Regular />} onClick={() => void approve()} disabled={!verified || busy || approvalBlocked}>
            {busy ? "Approving…" : "Approve version"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {error ? <ProfileNotice tone="danger">{error}</ProfileNotice> : null}
        <ProfileNotice tone="info">
          Approving ends the previous approved version the day before this one starts and activates the scheme.
        </ProfileNotice>
        {version.requiresVerification ? (
          <ProfileNotice tone="warning">These rates were seeded as an example and have not yet been verified.</ProfileNotice>
        ) : null}
        <VersionDetails version={version} />
        <div className="flex flex-col gap-3 border-t border-border pt-4">
          <div className="flex items-start gap-2">
            <Checkbox
              id={checkboxId}
              checked={verified}
              onChange={(_, data) => setVerified(data.checked === true)}
              aria-describedby={`${checkboxId}-hint`}
            />
            <div className="min-w-0 pt-1.5">
              <label htmlFor={checkboxId} className="text-sm font-medium text-foreground">
                I have verified this version against the applicable authority
              </label>
              <p id={`${checkboxId}-hint`} className="text-xs text-muted-foreground">
                Verify the rates, calculation base, eligibility and any special earning treatments before approval.
              </p>
            </div>
          </div>
          <FormField label="Approval note" hint="Optional. Recorded in the audit trail.">
            <Textarea formatting={false} value={note} maxLength={2000} onChange={(_, data) => setNote(data.value)} />
          </FormField>
        </div>
      </div>
    </AppDrawer>
  )
}

/* ---------- Create / edit scheme ---------- */

function SchemeFormDrawer({
  scheme,
  fixedType,
  payrollJurisdiction,
  jurisdictionOptions,
  onClose,
  onSaved,
}: {
  scheme: StatutoryScheme | null
  fixedType?: SchemeType
  payrollJurisdiction: string
  jurisdictionOptions: FluentSelectOption[]
  onClose: () => void
  onSaved: (scheme: StatutoryScheme, created: boolean) => Promise<void>
}) {
  const editing = Boolean(scheme)
  const initial = React.useMemo(
    () => ({
      code: scheme?.code ?? "",
      name: scheme?.name ?? "",
      type: scheme?.schemeType ?? fixedType ?? "PENSION",
      jurisdiction: scheme?.jurisdictionCode ?? (fixedType ? payrollJurisdiction : "TZ_MAINLAND"),
      employeeComponent: scheme?.employeeComponentCode ?? "",
      employerComponent: scheme?.employerComponentCode ?? "",
      description: scheme?.description ?? "",
    }),
    [scheme, fixedType, payrollJurisdiction],
  )
  const [form, setForm] = React.useState(initial)
  const [errors, setErrors] = React.useState<FieldErrors>({})
  const { busy, error, submit } = useDrawerSubmit()
  const components = useSetupData((token) => payrollSetupApi.listComponents(token))
  const dirty = JSON.stringify(form) !== JSON.stringify(initial)

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setForm((previous) => ({ ...previous, [key]: value }))
    setErrors((previous) => ({ ...previous, [key]: undefined }))
  }

  const componentOptions = (category: SalaryComponent["category"], currentValue: string) => {
    const list = (components.data ?? []).filter((item) => item.category === category)
    const options = [{ value: "", label: "Not linked" }, ...list.map((item) => ({ value: item.code, label: `${item.code} · ${item.name}` }))]
    if (currentValue && !list.some((item) => item.code === currentValue)) options.push({ value: currentValue, label: currentValue })
    return options
  }

  async function save() {
    const found: FieldErrors = {}
    const code = form.code.trim().toUpperCase()
    if (!editing) {
      if (!code) found.code = "Enter a code."
      else if (!/^[A-Z0-9][A-Z0-9_-]*$/.test(code)) found.code = 'Use capital letters, digits, "_" or "-", starting with a letter or digit.'
    }
    if (form.name.trim().length < 2) found.name = "Enter a name of at least 2 characters."
    if (!editing && form.type === "INCOME_TAX" && !jurisdictionOptions.some((option) => option.value === form.jurisdiction)) found.jurisdiction = "Choose a payroll jurisdiction."
    setErrors(found)
    if (Object.values(found).some(Boolean)) return
    const result = await submit<StatutoryScheme>(
      (token) =>
        scheme
          ? payrollSetupApi.updateScheme(token, scheme.id, {
              expected_version: scheme.version,
              name: form.name.trim(),
              employee_component_code: form.employeeComponent || null,
              employer_component_code: form.employerComponent || null,
              description: form.description.trim() || null,
            })
          : payrollSetupApi.createScheme(token, {
              code,
              name: form.name.trim(),
              scheme_type: form.type,
              jurisdiction_code: form.jurisdiction.trim() || undefined,
              employee_component_code: form.employeeComponent || null,
              employer_component_code: form.employerComponent || null,
              description: form.description.trim() || null,
            }),
      scheme ? `${scheme.code} updated` : `${code} created. Add its first version.`,
      scheme ? "The scheme could not be updated" : "The scheme could not be created",
    )
    if (result) await onSaved(result, !scheme)
  }

  return (
    <AppDrawer
      open
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      size="md"
      icon={<Scales20Regular />}
      title={scheme ? `Edit ${scheme.code}` : fixedType === "INCOME_TAX" ? "Create PAYE scheme" : fixedType === "PENSION" ? "Create pension scheme" : "Create statutory scheme"}
      description={scheme ? "Code, type and jurisdiction cannot be changed." : "New schemes start inactive. Add a version and have it approved to activate it."}
      busy={busy}
      dirty={dirty}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon={<Checkmark20Regular />} onClick={() => void save()} disabled={busy}>
            {busy ? "Saving…" : scheme ? "Save" : "Create scheme"}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        {error ? <ProfileNotice tone="danger">{error}</ProfileNotice> : null}
        {components.error ? <ProfileNotice tone="warning">Salary components could not be loaded: {components.error}</ProfileNotice> : null}
        <FormGrid>
          <FormField label="Code" required={!editing} error={errors.code} hint={editing ? undefined : fixedType === "INCOME_TAX" ? "e.g. PAYE. Capital letters, digits, _ or -." : "e.g. NSSF. Capital letters, digits, _ or -."}>
            <Input
              value={form.code}
              disabled={editing}
              maxLength={30}
              onChange={(_, data) => set("code", data.value.toUpperCase())}
            />
          </FormField>
          <FormField label="Name" required error={errors.name}>
            <Input value={form.name} maxLength={150} onChange={(_, data) => set("name", data.value)} />
          </FormField>
          <SelectField
            label="Scheme type"
            required
            disabled={editing || Boolean(fixedType)}
            value={form.type}
            options={toOptions(STATUTORY_SCHEME_TYPES)}
            onChange={(value) => set("type", pick(STATUTORY_SCHEME_TYPES, value, "PENSION"))}
          />
          {form.type === "INCOME_TAX" ? <SelectField
            label="Jurisdiction"
            required
            disabled={editing}
            options={jurisdictionOptions}
            value={form.jurisdiction}
            error={errors.jurisdiction}
            onChange={(value) => set("jurisdiction", value)}
          /> : <FormField label="Jurisdiction" hint="Defaults to Tanzania Mainland.">
            <Input
              value={form.jurisdiction}
              disabled={editing}
              maxLength={40}
              onChange={(_, data) => set("jurisdiction", data.value.toUpperCase())}
            />
          </FormField>}
          <SelectField
            label="Employee component"
            value={form.employeeComponent}
            options={componentOptions("DEDUCTION", form.employeeComponent)}
            hint={form.type === "INCOME_TAX" ? "Multiple PAYE rules can share the same PAYE deduction component." : "Deduction component that carries the employee amount on the payslip."}
            disabled={components.loading && !components.data}
            onChange={(value) => set("employeeComponent", value)}
          />
          <SelectField
            label="Employer component"
            value={form.employerComponent}
            options={componentOptions("EMPLOYER_CONTRIBUTION", form.employerComponent)}
            hint="Employer contribution component for the employer amount."
            disabled={components.loading && !components.data}
            onChange={(value) => set("employerComponent", value)}
          />
        </FormGrid>
        <FormField label="Description">
          <Textarea formatting={false} value={form.description} maxLength={2000} onChange={(_, data) => set("description", data.value)} />
        </FormField>
      </form>
    </AppDrawer>
  )
}

/* ---------- Test calculation ---------- */

const PAYE_PREVIEW_FREQUENCIES = ["MONTHLY", ...SUBMONTHLY_FREQUENCIES] as const
const MAX_PREVIEW_PAYMENTS = 12
type EarlierPayePaymentDraft = PayePreviewEarlierPayment & { key: number }

function PreviewDrawer({
  schemes,
  draft,
  paye,
  defaultFrequency,
  defaultJurisdiction,
  jurisdictionOptions,
  onClose,
}: {
  schemes: StatutoryScheme[]
  draft: { version: StatutorySchemeVersion; scheme: StatutoryScheme } | null
  paye: boolean
  defaultFrequency: string
  defaultJurisdiction: string
  jurisdictionOptions: FluentSelectOption[]
  onClose: () => void
}) {
  const [gross, setGross] = React.useState("")
  const [taxableEarnings, setTaxableEarnings] = React.useState("")
  const [basic, setBasic] = React.useState("")
  const [pensionable, setPensionable] = React.useState("")
  const [consolidated, setConsolidated] = React.useState("")
  const [memberships, setMemberships] = React.useState<string[]>(() =>
    draft && draft.version.applicability === "ENROLLED_MEMBERS" ? [draft.scheme.code] : [],
  )
  const [loanBeneficiary, setLoanBeneficiary] = React.useState(draft?.version.applicability === "LOAN_BENEFICIARIES")
  const [headcount, setHeadcount] = React.useState("")
  const [taxResidency, setTaxResidency] = React.useState(draft?.version.eligibilityRules?.tax_residency_codes?.[0] ?? "RESIDENT")
  const [taxCategory, setTaxCategory] = React.useState(draft?.version.eligibilityRules?.employment_tax_categories?.[0] ?? "PRIMARY_EMPLOYMENT")
  const [asOf, setAsOf] = React.useState(() => {
    const today = todayIso()
    return draft && draft.version.effectiveFrom > today ? draft.version.effectiveFrom : today
  })
  const [frequency, setFrequency] = React.useState(() => pick(PAYE_PREVIEW_FREQUENCIES, paye ? defaultFrequency : "MONTHLY", "MONTHLY"))
  const [actualDate, setActualDate] = React.useState("")
  const [preTaxDeductions, setPreTaxDeductions] = React.useState("")
  const [earlierPayments, setEarlierPayments] = React.useState<EarlierPayePaymentDraft[]>([])
  const nextPaymentKey = React.useRef(0)
  const [includeDraft, setIncludeDraft] = React.useState(Boolean(draft))
  const [jurisdiction, setJurisdiction] = React.useState(defaultJurisdiction)
  const [errors, setErrors] = React.useState<FieldErrors>({})
  const [result, setResult] = React.useState<StatutoryPreview | null>(null)
  const { busy, error, setError, submit } = useDrawerSubmit()

  const submonthly = frequency !== "MONTHLY"
  const previewJurisdiction = includeDraft && draft ? draft.scheme.jurisdictionCode : jurisdiction
  const codes = schemes.filter((scheme) => !paye || scheme.jurisdictionCode === previewJurisdiction).map((scheme) => scheme.code)
  const nameOf = (code: string) => schemes.find((scheme) => scheme.code === code)?.name ?? code

  function updateEarlierPayment(key: number, field: keyof PayePreviewEarlierPayment, value: string) {
    setEarlierPayments((payments) => payments.map((payment) => payment.key === key ? { ...payment, [field]: value } : payment))
  }

  async function calculate() {
    const found: FieldErrors = {}
    if (submonthly) {
      if (!isDecimal(taxableEarnings)) found.taxableEarnings = "Enter taxable earnings for this payment."
      if (!asOf) found.asOf = "Choose a scheduled payment date."
      if (preTaxDeductions.trim() && !isDecimal(preTaxDeductions)) found.preTaxDeductions = "Enter an amount or leave blank."
      for (const payment of earlierPayments) {
        if (!payment.payment_date || ((actualDate || asOf) && payment.payment_date > (actualDate || asOf))) {
          found[`date-${payment.key}`] = "Choose a date on or before the payment being tested."
        }
        if (!isDecimal(payment.taxable_income)) found[`income-${payment.key}`] = "Enter taxable income."
        if (!isDecimal(payment.paye_withheld)) found[`withheld-${payment.key}`] = "Enter PAYE already withheld, including 0."
      }
    } else {
      if (!isDecimal(gross)) found.gross = "Enter the gross pay."
      if (paye && taxableEarnings.trim() && !isDecimal(taxableEarnings)) found.taxableEarnings = "Enter an amount or leave blank."
      if (basic.trim() && !isDecimal(basic)) found.basic = "Enter an amount or leave blank."
      if (pensionable.trim() && !isDecimal(pensionable)) found.pensionable = "Enter an amount or leave blank."
      if (consolidated.trim() && !isDecimal(consolidated)) found.consolidated = "Enter an amount or leave blank."
    }
    if (headcount.trim() && !/^[1-9]\d*$/.test(headcount.trim())) found.headcount = "Enter a whole number of at least 1."
    if (paye && !previewJurisdiction) found.jurisdiction = "Choose a payroll jurisdiction."
    setErrors(found)
    setError(null)
    setResult(null)
    if (Object.values(found).some(Boolean)) return
    const body: StatutoryPreviewInput = {
      paye_earnings: paye ? decimalOrNull(taxableEarnings) ?? undefined : undefined,
      ...(submonthly ? {
        paye_pay_cycle: {
          frequency,
          scheduled_payment_date: asOf,
          actual_payment_date: actualDate || undefined,
          pre_tax_deductions: decimalOrNull(preTaxDeductions) ?? undefined,
          earlier_payments: earlierPayments.map(({ payment_date, taxable_income, paye_withheld }) => ({
            payment_date,
            taxable_income: decimalOrNull(taxable_income) ?? "0",
            paye_withheld: decimalOrNull(paye_withheld) ?? "0",
          })),
        },
      } : {
        gross: decimalOrNull(gross) ?? "0",
        as_of: asOf || undefined,
        basic: decimalOrNull(basic) ?? undefined,
        pensionable: decimalOrNull(pensionable) ?? undefined,
        consolidated_salary: decimalOrNull(consolidated) ?? undefined,
        memberships,
        loan_beneficiary: loanBeneficiary,
      }),
      employer_headcount: headcount.trim() ? Number(headcount.trim()) : undefined,
      tax_residency_code: taxResidency,
      employment_tax_category: taxCategory,
      jurisdiction_code: paye ? previewJurisdiction : undefined,
      draft_version_id: draft && includeDraft ? draft.version.id : undefined,
    }
    const preview = await submit((token) => payrollSetupApi.previewStatutory(token, body), "Calculation updated", "The calculation could not be run")
    if (preview) setResult(preview)
  }

  const resultCycle = result?.paye_pay_cycle

  const lineColumns: SetupColumn<StatutoryPreviewLine>[] = [
    {
      key: "scheme",
      header: "Scheme",
      cell: (line) => (
        <div className="min-w-0">
          <div className="font-medium text-foreground">{line.scheme_code}</div>
          <div className="text-xs text-muted-foreground">
            {line.version_number ? `v${line.version_number}` : ""}
            {draft && includeDraft && line.version_id === draft.version.id ? " · draft" : ""}
            {line.deduct_before_paye ? " · before PAYE" : ""}
          </div>
        </div>
      ),
    },
    {
      key: "base",
      header: "Base",
      numeric: true,
      cell: (line) => (
        <div>
          <div>{formatAmount(line.base_amount)}</div>
          <div className="text-xs text-muted-foreground">{humanize(line.calculation_base)}</div>
        </div>
      ),
    },
    { key: "employee", header: "Employee", numeric: true, cell: (line) => formatAmount(line.employee_amount) },
    { key: "employer", header: "Employer", numeric: true, cell: (line) => formatAmount(line.employer_amount) },
  ]

  return (
    <AppDrawer
      open
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      size="lg"
      icon={<Calculator20Regular />}
      title={paye ? "Test PAYE calculation" : "Test statutory calculation"}
      description="Preview withholding for a sample employee. This calculation is temporary."
      busy={busy}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button icon={<Calculator20Regular />} onClick={() => void calculate()} disabled={busy}>
            {busy ? "Calculating…" : "Calculate"}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-6"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          void calculate()
        }}
      >
        {draft ? (
          <ToggleRow
            label={`Include ${draft.scheme.code} version ${draft.version.versionNumber} (${humanize(draft.version.status).toLowerCase()})`}
            description="Uses this version instead of the approved one for its scheme, so you can check it before approval."
            checked={includeDraft}
            onChange={setIncludeDraft}
          />
        ) : null}
        {paye ? <SelectField label="Payroll frequency" value={frequency} onChange={(value) => {
          setFrequency(pick(PAYE_PREVIEW_FREQUENCIES, value, "MONTHLY"))
          setResult(null)
        }} options={toOptions(PAYE_PREVIEW_FREQUENCIES)} /> : null}
        <FormGrid className="@2xl/drawer:grid-cols-3">
          {!submonthly ? <FormField label="Gross pay" required error={errors.gross} hint="e.g. 2,300,000">
            <Input inputMode="decimal" value={gross} onChange={(_, data) => setGross(data.value)} />
          </FormField> : null}
          {paye ? <FormField label="Taxable earnings" required={submonthly} error={errors.taxableEarnings} hint={submonthly ? "For this payment, before pre-tax deductions." : "Blank uses gross pay."}>
            <Input inputMode="decimal" value={taxableEarnings} onChange={(_, data) => setTaxableEarnings(data.value)} />
          </FormField> : null}
          {submonthly ? <FormField label="Pre-tax deductions" error={errors.preTaxDeductions} hint="Enter the total allowed before PAYE, including eligible pension. Blank uses zero.">
            <Input inputMode="decimal" value={preTaxDeductions} onChange={(_, data) => setPreTaxDeductions(data.value)} />
          </FormField> : <>
          <FormField label="Basic pay" error={errors.basic} hint="Blank uses gross.">
            <Input inputMode="decimal" value={basic} onChange={(_, data) => setBasic(data.value)} />
          </FormField>
          <FormField label="Pensionable pay" error={errors.pensionable} hint="Blank uses gross.">
            <Input inputMode="decimal" value={pensionable} onChange={(_, data) => setPensionable(data.value)} />
          </FormField>
          {schemes.some((scheme) => scheme.schemeType === "HEALTH_INSURANCE") && <FormField label="Consolidated salary" error={errors.consolidated} hint="Blank uses basic pay or gross if basic is blank.">
            <Input inputMode="decimal" value={consolidated} onChange={(_, data) => setConsolidated(data.value)} />
          </FormField>}
          </>}
          <FormField label="Employer headcount" error={errors.headcount} hint="For schemes with a minimum headcount.">
            <Input inputMode="numeric" value={headcount} onChange={(_, data) => setHeadcount(data.value)} />
          </FormField>
          <FormField label={submonthly ? "Scheduled payment date" : "As of"} error={errors.asOf} required={submonthly} hint={submonthly ? undefined : "Versions in force on this date are used."}>
            <DateInput className="max-w-none" value={asOf} onValueChange={setAsOf} aria-label={submonthly ? "Scheduled payment date" : "As of"} />
          </FormField>
          {submonthly ? <FormField label="Actual payment date" hint="Leave blank to use the scheduled date. If the month changes, the preview uses the actual month.">
            <DateInput className="max-w-none" value={actualDate} onValueChange={setActualDate} aria-label="Actual payment date" />
          </FormField> : null}
          {paye ? <SelectField label="Jurisdiction" required value={previewJurisdiction} onChange={setJurisdiction} options={jurisdictionOptions} error={errors.jurisdiction} disabled={Boolean(draft && includeDraft)} /> : null}
          <SelectField label="Tax residency" value={taxResidency} onChange={setTaxResidency} options={toOptions(TAX_RESIDENCIES)} />
          <SelectField label="Employment tax category" value={taxCategory} onChange={setTaxCategory} options={toOptions(EMPLOYMENT_TAX_CATEGORIES)} />
          {!submonthly ? <div className="flex items-end">
            <div className="w-full">
              <ToggleRow label="Loan beneficiary" description="Has a student loan (HESLB)." checked={loanBeneficiary} onChange={setLoanBeneficiary} />
            </div>
          </div> : null}
        </FormGrid>
        {submonthly ? <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 text-sm font-medium text-foreground">Earlier payments</legend>
          <p className="text-xs text-muted-foreground">Enter actual payment dates, taxable income after pre-tax deductions, and PAYE already withheld for the same employee. Only payments in the withholding month can affect this calculation.</p>
          {earlierPayments.map((payment, index) => (
            <div key={payment.key} role="group" aria-label={`Earlier payment ${index + 1}`} className="flex flex-col gap-2 rounded-md border p-3">
              <FormGrid className="@2xl/drawer:grid-cols-3">
                <FormField label="Payment date" required error={errors[`date-${payment.key}`]}>
                  <DateInput className="max-w-none" value={payment.payment_date} max={actualDate || asOf || undefined} onValueChange={(value) => updateEarlierPayment(payment.key, "payment_date", value)} aria-label={`Payment date ${index + 1}`} />
                </FormField>
                <FormField label="Taxable income" required error={errors[`income-${payment.key}`]}>
                  <Input inputMode="decimal" value={payment.taxable_income} onChange={(_, data) => updateEarlierPayment(payment.key, "taxable_income", data.value)} />
                </FormField>
                <FormField label="PAYE withheld" required error={errors[`withheld-${payment.key}`]}>
                  <Input inputMode="decimal" value={payment.paye_withheld} onChange={(_, data) => updateEarlierPayment(payment.key, "paye_withheld", data.value)} />
                </FormField>
              </FormGrid>
              <Button type="button" variant="ghost" className="self-end" icon={<Delete20Regular />} aria-label={`Remove earlier payment ${index + 1}`} onClick={() => setEarlierPayments((payments) => payments.filter(({ key }) => key !== payment.key))}>Remove</Button>
            </div>
          ))}
          <Button type="button" variant="secondary" className="self-start" icon={<Add20Regular />} disabled={earlierPayments.length >= MAX_PREVIEW_PAYMENTS} onClick={() => {
            const key = nextPaymentKey.current++
            setEarlierPayments((payments) => [...payments, { key, payment_date: "", taxable_income: "", paye_withheld: "" }])
          }}>Add earlier payment</Button>
        </fieldset> : <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium text-foreground">Scheme memberships</legend>
          <p className="text-xs text-muted-foreground">Schemes for enrolled members (e.g. NSSF, PSSSF, NHIF) apply only when ticked.</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {codes.map((code) => (
              <Checkbox
                key={code}
                label={code}
                title={nameOf(code)}
                checked={memberships.includes(code)}
                onChange={(_, data) =>
                  setMemberships((previous) =>
                    data.checked === true ? [...previous, code] : previous.filter((item) => item !== code),
                  )
                }
              />
            ))}
          </div>
        </fieldset>}
      </form>

      <div className="mt-6 flex flex-col gap-4 border-t border-border pt-5" aria-live="polite">
        {error ? <ProfileNotice tone="danger">{error}</ProfileNotice> : null}
        {result ? (
          <>
            <h3 className="text-sm font-semibold text-foreground">{resultCycle ? `PAYE for ${formatDate(resultCycle.payment_date)}` : `Result as of ${formatDate(result.as_of)}`}</h3>
            {result.problems?.length ? <ProfileNotice tone="danger">
              <ul className="list-disc pl-5">{result.problems.map((problem) => <li key={problem}>{problem}</li>)}</ul>
            </ProfileNotice> : null}
            {resultCycle?.requires_payment_month_review ? <ProfileNotice tone="warning">
              The payment moved from the scheduled month to {resultCycle.withholding_month}. For a live locked run, record verified payment evidence and complete the payment-month review in Payroll Reconciliation.
            </ProfileNotice> : null}
            {resultCycle ? <>
              <DetailGrid columns={3} items={[
                { label: "Withholding month", value: resultCycle.withholding_month },
                { label: "Rule in force on", value: formatDate(result.as_of) },
                { label: "Calculation method", value: resultCycle.method ? humanize(resultCycle.method) : "—" },
                { label: "Current taxable income", value: formatMoney(result.taxable_income) },
                { label: "Current pre-tax deductions", value: formatMoney(result.pre_tax_deductions) },
                { label: "PAYE for this payment", value: <span className="font-semibold">{resultCycle.paye_due === null ? "—" : formatMoney(resultCycle.paye_due)}</span> },
                { label: "Earlier taxable income this month", value: formatMoney(resultCycle.prior_taxable_income) },
                { label: "Earlier PAYE withheld this month", value: formatMoney(resultCycle.prior_paye_withheld) },
              ]} />
              {resultCycle.method === "PER_PAY_RUN" ? <p className="text-xs text-muted-foreground">This rule calculates PAYE separately for each payment. Earlier amounts do not affect the current tax.</p> : null}
              {resultCycle.other_month_payments ? <p className="text-xs text-muted-foreground">Earlier payments outside this withholding month were excluded ({resultCycle.other_month_payments}).</p> : null}
            </> : null}
            <SetupTable
              rows={resultCycle && result.problems?.length ? [] : result.lines}
              columns={resultCycle ? lineColumns.filter(({ key }) => key !== "employer") : lineColumns}
              rowKey={(line) => line.scheme_code}
              ariaLabel="Statutory calculation lines"
              empty={<p className="text-sm text-muted-foreground">No scheme applied to this example.</p>}
            />
            {!resultCycle ? <DetailGrid
              columns={4}
              items={[
                { label: "Pre-tax deductions", value: formatMoney(result.pre_tax_deductions) },
                { label: "Taxable income", value: formatMoney(result.taxable_income) },
                { label: "Total employee deductions", value: <span className="font-semibold">{formatMoney(result.total_employee_deductions)}</span> },
                { label: "Total employer contributions", value: <span className="font-semibold">{formatMoney(result.total_employer_contributions)}</span> },
              ]}
            /> : null}
            {result.skipped.length ? (
              <div className="flex flex-col gap-1">
                <h4 className="text-xs font-semibold text-foreground">Not applied</h4>
                <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                  {result.skipped.map((item) => (
                    <li key={item.scheme_code}>
                      <span className="font-medium text-foreground">{item.scheme_code}</span>: {item.reason}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {result.schemes_without_effective_version?.length ? (
              <ProfileNotice tone="warning">
                No approved, active version in force on {formatDate(result.as_of)} for:{" "}
                {result.schemes_without_effective_version.join(", ")}. These schemes were not calculated.
              </ProfileNotice>
            ) : null}
          </>
        ) : !error ? (
          <p className="text-sm text-muted-foreground">Enter the pay figures and choose Calculate to see the deductions.</p>
        ) : null}
      </div>
    </AppDrawer>
  )
}
