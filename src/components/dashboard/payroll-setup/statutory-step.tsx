"use client"

import { FluentSelect } from "@/components/ui/fluent-select"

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
import {
  CONTRIBUTION_FREQUENCIES,
  STATUTORY_APPLICABILITY,
  STATUTORY_CALCULATION_BASES,
  STATUTORY_CALCULATION_METHODS,
  STATUTORY_SCHEME_TYPES,
  payrollSetupApi,
  type SalaryComponent,
  type SaveStatutoryVersionInput,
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
  if (rules.sector) parts.push(`${humanize(rules.sector)} sector only`)
  if (rules.tax_residency_codes?.length) parts.push(`Tax residency: ${rules.tax_residency_codes.join(", ")}`)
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

type BandHints = { general: string[]; errors: Record<number, string[]>; warnings: Record<number, string[]> }

const num = (value: string) => Number(value.replace(/,/g, "").trim() || "0")

function bandHints(bands: BandDraft[]): BandHints {
  const hints: BandHints = { general: [], errors: {}, warnings: {} }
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
      if (previous.upper.trim() === "" || num(previous.upper) !== num(band.lower)) {
        add(
          hints.errors,
          index,
          `Should start where band ${index} ends (${previous.upper.trim() ? formatAmount(decimalOrNull(previous.upper)) : "open"}).`,
        )
      } else {
        const expected = num(previous.fixed) + ((num(previous.upper) - num(previous.lower)) * num(previous.rate)) / 100
        if (Math.abs(Math.round(expected * 100) / 100 - num(band.fixed)) > 0.005)
          add(
            hints.warnings,
            index,
            `Fixed amount differs from the tax due at ${formatAmount(decimalOrNull(band.lower))} (${formatAmount(expected.toFixed(2))}).`,
          )
      }
    }
  })
  return hints
}

/* ---------- Version form ---------- */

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
  sector: Sector
  residency: string
  employmentTypes: string
  deductBeforePaye: boolean
  membershipRequired: boolean
  generatesLiability: boolean
  remittanceBasis: "PERIOD_END" | "PAYMENT_DATE"
  remittanceType: "" | "DAYS_AFTER" | "NEXT_MONTH_END"
  remittanceDays: string
  legalReference: string
  changeReason: string
  bands: BandDraft[]
}

let bandKeySeed = 0
const newBandKey = () => `band-${++bandKeySeed}`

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
    sector: rules.sector ?? "",
    residency: (rules.tax_residency_codes ?? []).join(", "),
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
    sector: "",
    residency: "",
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
  }
  switch (type) {
    case "INCOME_TAX":
      return {
        ...base,
        method: "PROGRESSIVE",
        base: "TAXABLE_INCOME",
        residency: "RESIDENT",
        bands: [{ key: newBandKey(), lower: "0", upper: "", fixed: "0", rate: "0" }],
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
  return JSON.stringify({ ...form, bands: form.bands.map((band) => [band.lower, band.upper, band.fixed, band.rate]) })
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
  return errors
}

function payloadFrom(form: VersionForm, expectedVersion?: number): SaveStatutoryVersionInput {
  const progressive = form.method === "PROGRESSIVE"
  const rules: StatutoryEligibilityRules = {}
  if (form.minHeadcount.trim()) rules.minimum_employer_headcount = Number(form.minHeadcount.trim())
  if (form.sector) rules.sector = form.sector
  const residency = codeList(form.residency)
  if (residency.length) rules.tax_residency_codes = residency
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
    remittance_due_days: form.generatesLiability && form.remittanceType === "DAYS_AFTER" ? Number(form.remittanceDays) : undefined,
    legal_reference: form.legalReference.trim() || null,
    change_reason: form.changeReason.trim() || null,
    tax_bands: progressive
      ? form.bands.map((band) => ({
          lower_bound: decimalOrNull(band.lower) ?? "0",
          upper_bound: decimalOrNull(band.upper),
          fixed_amount: decimalOrNull(band.fixed) ?? "0",
          rate: decimalOrNull(band.rate) ?? "0",
        }))
      : [],
  }
}

/* ---------- Step ---------- */

type EditorState =
  | { mode: "create"; scheme: StatutoryScheme | Pick<StatutoryScheme, "id" | "code" | "name" | "schemeType">; source: StatutorySchemeVersion | null }
  | { mode: "edit"; scheme: StatutoryScheme; version: StatutorySchemeVersion }

type PreviewState = { open: boolean; draft: { version: StatutorySchemeVersion; scheme: StatutoryScheme } | null }

export function StatutoryStep({ permissions, onChanged }: StepProps) {
  const enabled = permissions.ready && permissions.canRead
  const { data, error, loading, reload } = useSetupData((token) => payrollSetupApi.listSchemes(token), enabled)
  const { run, busy } = useSetupAction()
  const schemes = React.useMemo(() => data ?? [], [data])

  const [selectedId, setSelectedId] = React.useState<number | null>(null)
  const [editor, setEditor] = React.useState<EditorState | null>(null)
  const [approving, setApproving] = React.useState<{ scheme: StatutoryScheme; version: StatutorySchemeVersion } | null>(null)
  const [schemeForm, setSchemeForm] = React.useState<{ mode: "create" } | { mode: "edit"; scheme: StatutoryScheme } | null>(null)
  const [preview, setPreview] = React.useState<PreviewState>({ open: false, draft: null })

  const selected = schemes.find((scheme) => scheme.id === selectedId) ?? null

  const changed = React.useCallback(async () => {
    await reload()
    onChanged()
  }, [onChanged, reload])

  const unverified = schemes.filter(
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
    { key: "type", header: "Type", className: "min-w-32", cell: (scheme) => humanize(scheme.schemeType) },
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
      <StepSection title="Statutory schemes">
        <ProfileLoadingState label="Loading statutory schemes…" />
      </StepSection>
    )
  }

  if (!permissions.canRead) {
    return (
      <StepSection title="Statutory schemes">
        <ProfileNotice tone="info">You do not have access to view payroll configuration.</ProfileNotice>
      </StepSection>
    )
  }

  return (
    <StepSection
      title="Statutory schemes"
      description="Taxes, pension, health insurance, student loan and employer levies. Each scheme has dated versions; payroll uses only approved versions."
      actions={
        <>
          <Button
            variant="outline"
            icon={<Calculator20Regular />}
            onClick={() => setPreview({ open: true, draft: null })}
            disabled={!schemes.length}
          >
            Test calculation
          </Button>
          {permissions.canWrite ? (
            <Button icon={<Add20Regular />} onClick={() => setSchemeForm({ mode: "create" })}>
              Create scheme
            </Button>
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
            rows={schemes}
            columns={columns}
            rowKey={(scheme) => scheme.id}
            onRowClick={(scheme) => setSelectedId(scheme.id)}
            ariaLabel="Statutory schemes"
            empty={
              <SetupEmptyState
                icon={<Scales20Regular />}
                title="No statutory schemes"
                description="Create the statutory schemes your payroll must calculate, then add and approve their rates."
                action={
                  permissions.canWrite ? (
                    <Button icon={<Add20Regular />} onClick={() => setSchemeForm({ mode: "create" })}>
                      Create scheme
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
        onTest={(scheme, version) => setPreview({ open: true, draft: version ? { scheme, version } : null })}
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
              <Button size="small" icon={<ShieldCheckmark20Regular />} disabled={actionBusy} onClick={() => onApproveVersion(scheme, version)}>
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
  const bandColumns: SetupColumn<StatutoryTaxBand>[] = [
    { key: "seq", header: "Band", cell: (band) => band.sequence },
    { key: "lower", header: "From", numeric: true, cell: (band) => formatAmount(band.lowerBound) },
    { key: "upper", header: "To", numeric: true, cell: (band) => (band.upperBound === null ? "No limit" : formatAmount(band.upperBound)) },
    { key: "fixed", header: "Fixed amount", numeric: true, cell: (band) => formatAmount(band.fixedAmount) },
    { key: "rate", header: "Rate on excess", numeric: true, cell: (band) => formatRate(band.rate) },
  ]
  return (
    <div className="flex flex-col gap-4">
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
          { label: "Applies to", value: humanize(version.applicability) },
          { label: "Eligibility", value: eligibilitySummary(version.eligibilityRules) },
          { label: "Deduct before PAYE", value: yesNo(version.deductBeforePaye) },
          { label: "Membership number required", value: yesNo(version.membershipNumberRequired) },
          { label: "Generates liability", value: yesNo(version.generatesLiability) },
          { label: "Remittance deadline", value: version.remittanceDueRule
            ? `${version.remittanceDueRule.type === "DAYS_AFTER" ? `${version.remittanceDueRule.days} days after` : "End of month after"} ${version.remittanceDueRule.basis === "PERIOD_END" ? "period end" : "payment date"}`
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
  const hints = progressive ? bandHints(form.bands) : null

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
              hint={progressive ? "Tax due from progressive bands (e.g. PAYE)." : "A percentage of the base (e.g. NSSF, SDL)."}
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
            <FormField label="Tax residency codes" hint="Comma separated, e.g. RESIDENT. Blank applies to all.">
              <Input value={form.residency} onChange={(_, data) => set("residency", data.value)} />
            </FormField>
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
                  { value: "NEXT_MONTH_END", label: "End of following month" }]} />
            </FormField>
            {form.remittanceType ? <FormField label="Deadline starts from">
              <FluentSelect value={form.remittanceBasis} onChange={(value) => set("remittanceBasis", value as VersionForm["remittanceBasis"])}
                options={[{ value: "PERIOD_END", label: "Period end date" }, { value: "PAYMENT_DATE", label: "Scheduled payment date" }]} />
            </FormField> : null}
            {form.remittanceType === "DAYS_AFTER" ? <FormField label="Number of days" required error={errors.remittanceDays}>
              <Input inputMode="numeric" value={form.remittanceDays} onChange={(_, data) => set("remittanceDays", data.value)} />
            </FormField> : null}
          </div>
        </EditorSection> : null}
        <EditorSection title="Reference">
          <div className="grid gap-4">
            <FormField label="Legal reference" hint="Act, schedule or authority notice these rates come from.">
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
                <FormField label="Fixed amount">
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

  async function approve() {
    if (!verified) return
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
          <Button icon={<ShieldCheckmark20Regular />} onClick={() => void approve()} disabled={!verified || busy}>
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
                I have verified these rates against the current law/authority notice
              </label>
              <p id={`${checkboxId}-hint`} className="text-xs text-muted-foreground">
                Required. Confirms the rates, calculation base and applicability match the relevant authority.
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
  onClose,
  onSaved,
}: {
  scheme: StatutoryScheme | null
  onClose: () => void
  onSaved: (scheme: StatutoryScheme, created: boolean) => Promise<void>
}) {
  const editing = Boolean(scheme)
  const initial = React.useMemo(
    () => ({
      code: scheme?.code ?? "",
      name: scheme?.name ?? "",
      type: (scheme?.schemeType ?? "PENSION") as SchemeType,
      jurisdiction: scheme?.jurisdictionCode ?? "TZ_MAINLAND",
      employeeComponent: scheme?.employeeComponentCode ?? "",
      employerComponent: scheme?.employerComponentCode ?? "",
      description: scheme?.description ?? "",
    }),
    [scheme],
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
      title={scheme ? `Edit ${scheme.code}` : "Create statutory scheme"}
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
          <FormField label="Code" required={!editing} error={errors.code} hint={editing ? undefined : "e.g. NSSF. Capital letters, digits, _ or -."}>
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
            disabled={editing}
            value={form.type}
            options={toOptions(STATUTORY_SCHEME_TYPES)}
            onChange={(value) => set("type", pick(STATUTORY_SCHEME_TYPES, value, "PENSION"))}
          />
          <FormField label="Jurisdiction" hint="Defaults to TZ_MAINLAND.">
            <Input
              value={form.jurisdiction}
              disabled={editing}
              maxLength={40}
              onChange={(_, data) => set("jurisdiction", data.value.toUpperCase())}
            />
          </FormField>
          <SelectField
            label="Employee component"
            value={form.employeeComponent}
            options={componentOptions("DEDUCTION", form.employeeComponent)}
            hint="Deduction component that carries the employee amount on the payslip."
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

function PreviewDrawer({
  schemes,
  draft,
  onClose,
}: {
  schemes: StatutoryScheme[]
  draft: { version: StatutorySchemeVersion; scheme: StatutoryScheme } | null
  onClose: () => void
}) {
  const [gross, setGross] = React.useState("")
  const [basic, setBasic] = React.useState("")
  const [pensionable, setPensionable] = React.useState("")
  const [memberships, setMemberships] = React.useState<string[]>(() =>
    draft && draft.version.applicability === "ENROLLED_MEMBERS" ? [draft.scheme.code] : [],
  )
  const [loanBeneficiary, setLoanBeneficiary] = React.useState(draft?.version.applicability === "LOAN_BENEFICIARIES")
  const [headcount, setHeadcount] = React.useState("")
  const [asOf, setAsOf] = React.useState(() => {
    const today = todayIso()
    return draft && draft.version.effectiveFrom > today ? draft.version.effectiveFrom : today
  })
  const [includeDraft, setIncludeDraft] = React.useState(Boolean(draft))
  const [errors, setErrors] = React.useState<FieldErrors>({})
  const [result, setResult] = React.useState<StatutoryPreview | null>(null)
  const { busy, error, submit } = useDrawerSubmit()

  const codes = schemes.map((scheme) => scheme.code)
  const nameOf = (code: string) => schemes.find((scheme) => scheme.code === code)?.name ?? code

  async function calculate() {
    const found: FieldErrors = {}
    if (!gross.trim() || !isDecimal(gross)) found.gross = "Enter the gross pay."
    if (basic.trim() && !isDecimal(basic)) found.basic = "Enter an amount or leave blank."
    if (pensionable.trim() && !isDecimal(pensionable)) found.pensionable = "Enter an amount or leave blank."
    if (headcount.trim() && !/^[1-9]\d*$/.test(headcount.trim())) found.headcount = "Enter a whole number of at least 1."
    setErrors(found)
    if (Object.values(found).some(Boolean)) return
    const body: StatutoryPreviewInput = {
      gross: decimalOrNull(gross) ?? "0",
      basic: decimalOrNull(basic) ?? undefined,
      pensionable: decimalOrNull(pensionable) ?? undefined,
      memberships,
      loan_beneficiary: loanBeneficiary,
      employer_headcount: headcount.trim() ? Number(headcount.trim()) : undefined,
      as_of: asOf || undefined,
      draft_version_id: draft && includeDraft ? draft.version.id : undefined,
    }
    const preview = await submit((token) => payrollSetupApi.previewStatutory(token, body), "Calculation updated", "The calculation could not be run")
    if (preview) setResult(preview)
  }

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
      title="Test statutory calculation"
      description="A what-if for one employee-month. Nothing is saved."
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
        <FormGrid className="@2xl/drawer:grid-cols-3">
          <FormField label="Gross pay" required error={errors.gross} hint="e.g. 2,300,000">
            <Input inputMode="decimal" value={gross} onChange={(_, data) => setGross(data.value)} />
          </FormField>
          <FormField label="Basic pay" error={errors.basic} hint="Blank uses gross.">
            <Input inputMode="decimal" value={basic} onChange={(_, data) => setBasic(data.value)} />
          </FormField>
          <FormField label="Pensionable pay" error={errors.pensionable} hint="Blank uses gross.">
            <Input inputMode="decimal" value={pensionable} onChange={(_, data) => setPensionable(data.value)} />
          </FormField>
          <FormField label="Employer headcount" error={errors.headcount} hint="For schemes with a minimum headcount.">
            <Input inputMode="numeric" value={headcount} onChange={(_, data) => setHeadcount(data.value)} />
          </FormField>
          <FormField label="As of" hint="Versions in force on this date are used.">
            <DateInput className="max-w-none" value={asOf} onValueChange={setAsOf} aria-label="As of" />
          </FormField>
          <div className="flex items-end">
            <div className="w-full">
              <ToggleRow label="Loan beneficiary" description="Has a student loan (HESLB)." checked={loanBeneficiary} onChange={setLoanBeneficiary} />
            </div>
          </div>
        </FormGrid>
        <fieldset className="flex flex-col gap-2">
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
        </fieldset>
      </form>

      <div className="mt-6 flex flex-col gap-4 border-t border-border pt-5" aria-live="polite">
        {error ? <ProfileNotice tone="danger">{error}</ProfileNotice> : null}
        {result ? (
          <>
            <h3 className="text-sm font-semibold text-foreground">Result as of {formatDate(result.as_of)}</h3>
            <SetupTable
              rows={result.lines}
              columns={lineColumns}
              rowKey={(line) => line.scheme_code}
              ariaLabel="Statutory calculation lines"
              empty={<p className="text-sm text-muted-foreground">No scheme applied to this example.</p>}
            />
            <DetailGrid
              columns={4}
              items={[
                { label: "Pre-tax deductions", value: formatMoney(result.pre_tax_deductions) },
                { label: "Taxable income", value: formatMoney(result.taxable_income) },
                { label: "Total employee deductions", value: <span className="font-semibold">{formatMoney(result.total_employee_deductions)}</span> },
                { label: "Total employer contributions", value: <span className="font-semibold">{formatMoney(result.total_employer_contributions)}</span> },
              ]}
            />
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
