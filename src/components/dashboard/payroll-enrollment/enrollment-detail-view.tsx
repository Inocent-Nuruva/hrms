"use client"

import { AppDrawer } from "@/components/ui/app-drawer"

import * as React from "react"
import { ContractWarningNotice } from "./contract-warning"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowLeft20Regular,
  ArrowRight20Regular,
  ArrowUndo20Regular,
  CheckmarkCircle20Regular,
  Delete20Regular,
  DismissCircle20Regular,
  PersonMoney20Regular,
  Save20Regular,
  Send20Regular,
} from "@fluentui/react-icons"

import {
  ProfileErrorState,
  ProfileLoadingState,
  ProfileNotice,
} from "@/components/dashboard/employee-profile/profile-kit"
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell"
import {
  DetailGrid,
  FormGrid,
  SelectField,
  SetupEmptyState,
  StepSection,
  formatDate,
  formatDateTime,
  formatMoney,
  humanize,
  readToken,
  useSetupData,
} from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { Button } from "@/components/ui/button"
import { DateInput } from "@/components/ui/date-input"
import { fluentConfirm, fluentPrompt } from "@/components/ui/fluent-dialog-service"
import { toast } from "@/components/ui/fluent-toast-store"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  payrollEnrollmentApi,
  type EnrollmentDetail,
  type EnrollmentEmployeeOptions,
  type EnrollmentPreviewResult,
  type UpdateEnrollmentInput,
} from "@/lib/payroll-enrollment-api"
import {
  payrollSetupApi,
  type PayrollCalendar,
  type PayrollSettingsResponse,
  type SalaryGrade,
  type SalaryStructureSummary,
  type StatutoryScheme,
} from "@/lib/payroll-setup-api"
import { cn } from "@/lib/utils"

import {
  ApprovalSection,
  MembershipsSection,
  SalaryBreakdownSection,
  ValidationSection,
  newMembershipKey,
  type MembershipDraft,
} from "./enrollment-sections"
import { AccountingSection, DeductionsSection, SimulationSection, type AllocationDraft, type DeductionDraft } from "./enrollment-wizard-sections"
import {
  ACTIVATION_URL,
  EMPLOYMENT_TAX_CATEGORIES,
  ENROLLMENT_LIST_URL,
  EnrollmentStatusTag,
  OnHoldTag,
  PAYMENT_METHODS,
  TAX_RESIDENCY_CODES,
  baseSalaryText,
  employeeSubtitle,
  optionsWith,
  useEnrollmentAction,
  useEnrollmentPermissions,
  preparedByMe,
  type EnrollmentPermissions,
} from "./payroll-enrollment-kit"

const NO_VALUE = "__none"
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const WIZARD_STEPS = [
  ["employee", "Employee information"],
  ["assignment", "Payroll assignment"],
  ["salary", "Salary structure"],
  ["earnings", "Earnings and allowances"],
  ["statutory", "Statutory information"],
  ["deductions", "Other deductions"],
  ["contributions", "Employer contributions"],
  ["payment", "Payment and accounting"],
  ["validation", "Preview and validation"],
  ["approval", "Review and approval"],
] as const

type WizardStep = (typeof WIZARD_STEPS)[number][0]

function isEditableStatus(status: EnrollmentDetail["status"]) {
  return status === "DRAFT" || status === "REJECTED" || status === "RETURNED"
}

/** Lists the editor chooses from. `null` means not available to this user (403) — the field falls back to text. */
type ReferenceData = {
  calendars: PayrollCalendar[] | null
  structures: SalaryStructureSummary[] | null
  grades: SalaryGrade[] | null
  schemes: StatutoryScheme[] | null
  settings: PayrollSettingsResponse["settings"] | null
}

const orNull = <T,>(promise: Promise<T>) => promise.catch(() => null)

async function loadReferences(token: string): Promise<ReferenceData> {
  const [calendars, structures, grades, schemes, settings] = await Promise.all([
    orNull(payrollSetupApi.listCalendars(token)),
    orNull(payrollSetupApi.listStructures(token, "all")),
    orNull(payrollSetupApi.listGrades(token)),
    orNull(payrollSetupApi.listSchemes(token)),
    orNull(payrollSetupApi.getSettings(token)),
  ])
  return { calendars, structures, grades, schemes, settings: settings?.settings ?? null }
}

/**
 * One enrollment: employee, salary and breakdown, payroll profile, payment,
 * statutory memberships, approvals and the phase 3 validation. DRAFT and
 * REJECTED enrollments are edited in place by users with `payroll:profiles`.
 */
export function EnrollmentDetailView({ enrollmentId, listUrl = ENROLLMENT_LIST_URL, onClose, onChanged }: {
  enrollmentId: string
  listUrl?: string
  onClose?: () => void
  onChanged?: () => void
}) {
  const router = useRouter()
  const permissions = useEnrollmentPermissions()
  const id = Number(enrollmentId)
  const validId = Number.isInteger(id) && id > 0
  const query = useSetupData(
    React.useCallback((token: string) => payrollEnrollmentApi.get(token, id), [id]),
    permissions.ready && validId,
  )
  const detail = query.data
  const [step, setStep] = React.useState<WizardStep | null>(null)
  const [preview, setPreview] = React.useState<{ id: number; version: number; result: EnrollmentPreviewResult } | null>(null)

  if (onClose && (!detail || !validId)) {
    return (
      <AppDrawer open title="Payroll enrollment" size="lg" onOpenChange={(open) => { if (!open) onClose() }}>
        {permissions.ready && !query.loading ? (
          <ProfileErrorState message={query.error ?? "This enrollment could not be loaded."} onRetry={() => void query.reload()} />
        ) : <ProfileLoadingState label="Loading enrollment…" />}
      </AppDrawer>
    )
  }

  if (!validId) {
    return (
      <PageShell>
        <PageShellBody>
          <SetupEmptyState
            icon={<PersonMoney20Regular />}
            title="Enrollment not found"
            action={
              <Button appearance="secondary" onClick={() => router.push(listUrl)} icon={<ArrowLeft20Regular />}>
                Back to enrollments
              </Button>
            }
          />
        </PageShellBody>
      </PageShell>
    )
  }

  if (!permissions.ready || (query.loading && !detail)) {
    return (
      <PageShell>
        <PageShellBody>
          <ProfileLoadingState label="Loading enrollment…" />
        </PageShellBody>
      </PageShell>
    )
  }

  if (!detail) {
    return (
      <PageShell>
        <PageShellHeader
          icon={PersonMoney20Regular}
          title="Payroll enrollment"
          actions={
            <Button appearance="secondary" onClick={() => router.push(listUrl)} icon={<ArrowLeft20Regular />}>
              Back to enrollments
            </Button>
          }
        />
        <PageShellBody>
          <ProfileErrorState message={query.error ?? "This enrollment could not be loaded."} onRetry={() => void query.reload()} />
        </PageShellBody>
      </PageShell>
    )
  }

  // Remount the workspace whenever a new version arrives so the form starts from it.
  return (
    <EnrollmentWorkspace
      key={`${detail.id}-${detail.version}-${detail.status}`}
      detail={detail}
      permissions={permissions}
      reload={query.reload}
      setDetail={(next) => {
        query.setData(next)
        onChanged?.()
      }}
      step={step ?? (isEditableStatus(detail.status) ? "employee" : "approval")}
      onStepChange={setStep}
      preview={preview?.id === detail.id && preview.version === detail.version ? preview.result : null}
      setPreview={(next, version) => setPreview({ id: detail.id, version, result: next })}
      listUrl={listUrl}
      onClose={onClose}
      onChanged={onChanged}
    />
  )
}

/* ---------- Form ---------- */

type EnrollmentForm = {
  calendarId: string
  effectiveFrom: string
  salaryStructureCode: string
  compensationVersionId: string
  gradeCode: string
  paymentMethod: string
  bankAccountId: string
  costCenter: string
  payrollGroup: string
  expenseAllocations: AllocationDraft[]
  deductions: DeductionDraft[]
  notes: string
  payrollNumber: string
  tin: string
  taxResidencyCode: string
  employmentTaxCategory: string
  memberships: MembershipDraft[]
}

function initialForm(detail: EnrollmentDetail): EnrollmentForm {
  return {
    calendarId: String(detail.calendarId),
    effectiveFrom: detail.effectiveFrom,
    salaryStructureCode: detail.salaryStructureCode ?? "",
    compensationVersionId: detail.salary.compensationVersionId === null ? NO_VALUE : String(detail.salary.compensationVersionId),
    gradeCode: detail.gradeCode ?? NO_VALUE,
    paymentMethod: detail.paymentMethod || "BANK_TRANSFER",
    bankAccountId: detail.bankAccount ? String(detail.bankAccount.id) : NO_VALUE,
    costCenter: detail.costCenter ?? "",
    payrollGroup: detail.payrollGroup ?? "",
    expenseAllocations: (detail.expenseAllocations ?? []).map((row) => ({ ...row, key: newMembershipKey() })),
    deductions: (detail.deductions ?? []).map((row) => ({
      ...row,
      key: newMembershipKey(),
      effectiveTo: row.effectiveTo ?? "",
      maximumAmount: row.maximumAmount ?? "",
    })),
    notes: detail.notes ?? "",
    payrollNumber: detail.profile?.payrollNumber ?? detail.employee.employeeNumber ?? "",
    tin: detail.profile?.taxpayerIdentificationNumber ?? "",
    taxResidencyCode: detail.profile?.taxResidencyCode ?? "RESIDENT",
    employmentTaxCategory: detail.profile?.employmentTaxCategory ?? "PRIMARY_EMPLOYMENT",
    memberships: detail.memberships
      .filter((row) => !row.effectiveTo || row.effectiveTo >= detail.effectiveFrom)
      .map((row) => ({
        key: newMembershipKey(),
        schemeCode: row.schemeCode,
        membershipNumber: row.membershipNumber ?? "",
        effectiveFrom: row.effectiveFrom,
        effectiveTo: row.effectiveTo ?? "",
        verificationReference: row.verificationReference ?? "",
        exceptionReference: row.exceptionReference ?? "",
      })),
  }
}

function membershipSignature(rows: MembershipDraft[]) {
  return JSON.stringify(rows.map((row) => [row.schemeCode.trim(), row.membershipNumber.trim(), row.effectiveFrom,
    row.effectiveTo, row.verificationReference.trim(), row.exceptionReference.trim()]))
}

function formSignature(form: EnrollmentForm) {
  return JSON.stringify({ ...form, memberships: membershipSignature(form.memberships) })
}

function validate(form: EnrollmentForm) {
  const errors: Record<string, string | undefined> = {}
  if (!ISO_DATE.test(form.effectiveFrom)) errors.effectiveFrom = "Choose the date payroll starts."
  if (form.payrollNumber.trim().length > 50) errors.payrollNumber = "Use at most 50 characters."
  if (form.tin.trim().length > 50) errors.tin = "Use at most 50 characters."
  const seen = new Set<string>()
  for (const row of form.memberships) {
    const code = row.schemeCode.trim()
    if (!code) errors[`${row.key}.scheme`] = "Choose a scheme."
    else if (seen.has(code)) errors[`${row.key}.scheme`] = "This scheme is listed twice."
    seen.add(code)
    if (row.effectiveFrom && !ISO_DATE.test(row.effectiveFrom)) errors[`${row.key}.date`] = "Enter a valid date."
    if (row.effectiveTo && (!ISO_DATE.test(row.effectiveTo) || row.effectiveTo < row.effectiveFrom))
      errors[`${row.key}.endDate`] = "Enter an end date on or after the start date."
  }
  for (const row of form.deductions) {
    if (!row.componentCode.trim()) errors[`${row.key}.component`] = "Choose a deduction component."
    if (!validPositiveDecimal(row.amount)) errors[`${row.key}.amount`] = "Enter a positive amount."
    if (!row.authorizationReference.trim()) errors[`${row.key}.authorization`] = "Enter the authorization reference."
    if (!ISO_DATE.test(row.effectiveFrom)) errors[`${row.key}.from`] = "Enter a valid start date."
    if (row.effectiveTo && (!ISO_DATE.test(row.effectiveTo) || row.effectiveTo < row.effectiveFrom))
      errors[`${row.key}.to`] = "Enter an end date on or after the start date."
    if (row.maximumAmount && !validPositiveDecimal(row.maximumAmount)) errors[`${row.key}.maximum`] = "Enter a positive limit."
  }
  for (const row of form.expenseAllocations) {
    if (!row.costCenter.trim()) errors[`${row.key}.costCenter`] = "Enter the cost centre code."
    if (!validPositiveDecimal(row.percentage) || Number(row.percentage) > 100)
      errors[`${row.key}.percentage`] = "Enter a percentage from 0.01 to 100."
  }
  return errors
}

function validPositiveDecimal(value: string) {
  return /^\d+(\.\d{1,2})?$/.test(value.trim()) && Number(value) > 0
}

/** What submit checks on the server, shown up front so HR can fix it first. */
function completenessIssues(form: EnrollmentForm) {
  const issues: string[] = []
  if (!form.salaryStructureCode.trim()) issues.push("Choose a salary structure.")
  if (form.compensationVersionId === NO_VALUE)
    issues.push("The employee has no approved salary effective on the enrollment date. Approve a salary first.")
  if (!form.payrollNumber.trim()) issues.push("Enter a payroll number.")
  if (form.paymentMethod === "BANK_TRANSFER" && form.bankAccountId === NO_VALUE)
    issues.push("Choose the bank account for bank transfer payments.")
  return issues
}

function EnrollmentWorkspace({
  detail,
  permissions,
  reload,
  setDetail,
  step,
  onStepChange,
  preview,
  setPreview,
  listUrl,
  onClose,
  onChanged,
}: {
  detail: EnrollmentDetail
  permissions: EnrollmentPermissions
  reload: () => Promise<void>
  setDetail: (detail: EnrollmentDetail) => void
  step: WizardStep
  onStepChange: (step: WizardStep) => void
  preview: EnrollmentPreviewResult | null
  setPreview: (preview: EnrollmentPreviewResult, version: number) => void
  listUrl: string
  onClose?: () => void
  onChanged?: () => void
}) {
  const router = useRouter()
  const { busy, run } = useEnrollmentAction(reload)
  const status = detail.status
  const editable = isEditableStatus(status) && detail.canEdit && permissions.canWrite
  const [initial] = React.useState(() => initialForm(detail))
  const [form, setForm] = React.useState<EnrollmentForm>(initial)
  const [showErrors, setShowErrors] = React.useState(false)
  const [refs, setRefs] = React.useState<ReferenceData | null>(null)
  const [employeeOptions, setEmployeeOptions] = React.useState<{ date: string; data: EnrollmentEmployeeOptions | null } | null>(null)

  React.useEffect(() => {
    if (!editable) return
    const token = readToken()
    if (!token) return
    let cancelled = false
    void loadReferences(token).then((data) => {
      if (!cancelled) setRefs(data)
    })
    return () => {
      cancelled = true
    }
  }, [editable])

  React.useEffect(() => {
    if (!editable || !ISO_DATE.test(form.effectiveFrom)) return
    const token = readToken()
    if (!token) return
    let cancelled = false
    const date = form.effectiveFrom
    void payrollEnrollmentApi.employeeOptions(token, detail.employee.id, date).then(
      (data) => { if (!cancelled) setEmployeeOptions({ date, data }) },
      () => { if (!cancelled) setEmployeeOptions({ date, data: null }) },
    )
    return () => { cancelled = true }
  }, [editable, detail.employee.id, form.effectiveFrom])

  const dirty = formSignature(form) !== formSignature(initial)
  const errors = validate(form)
  const hasFieldErrors = Object.values(errors).some(Boolean)
  const fieldError = (key: string) => (showErrors ? (errors[key] ?? null) : null)
  const issues = editable ? completenessIssues(form) : []
  const options = employeeOptions?.date === form.effectiveFrom ? employeeOptions.data : null
  const hasOptionsFailure = employeeOptions?.date === form.effectiveFrom && !employeeOptions.data
  const currentPreview = dirty ? null : preview
  const isBusy = busy !== null
  const mine = preparedByMe(permissions.membershipId, detail)
  // The server decides: canApprove already accounts for self-approval.
  const canDecide = status === "PENDING_APPROVAL" && detail.canApprove
  const canWithdraw = ["PENDING_APPROVAL", "APPROVED", "SCHEDULED"].includes(status) && permissions.canWrite
  const canPreview = permissions.canRead || canDecide

  const set = <K extends keyof EnrollmentForm>(key: K, value: EnrollmentForm[K]) =>
    setForm((current) => ({ ...current, [key]: value }))

  // Warn before leaving the page with unsaved changes.
  React.useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ""
    }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  function buildBody(): UpdateEnrollmentInput {
    const body: UpdateEnrollmentInput = {
      expected_version: detail.version,
      effective_from: form.effectiveFrom,
      salary_structure_code: options?.compensationOptions.find((item) =>
        String(item.id) === form.compensationVersionId)?.salaryStructureCode ?? (form.salaryStructureCode.trim() || undefined),
      ...(form.compensationVersionId !== NO_VALUE ? { compensation_version_id: Number(form.compensationVersionId) } : {}),
      grade_code: form.gradeCode === NO_VALUE ? null : form.gradeCode.trim() || null,
      payment_method: form.paymentMethod,
      bank_account_id: form.bankAccountId === NO_VALUE ? null : Number(form.bankAccountId),
      cost_center: form.costCenter.trim() || null,
      payroll_group: form.payrollGroup.trim() || null,
      notes: form.notes.trim() || null,
    }
    const calendarId = Number(form.calendarId)
    if (Number.isInteger(calendarId) && calendarId > 0) body.calendar_id = calendarId
    if (JSON.stringify(form.expenseAllocations) !== JSON.stringify(initial.expenseAllocations)) {
      body.expense_allocations = form.expenseAllocations.map((row) => ({
        cost_center: row.costCenter.trim(),
        percentage: row.percentage.trim(),
      }))
    }
    if (JSON.stringify(form.deductions) !== JSON.stringify(initial.deductions)) {
      body.deductions = form.deductions.map((row) => ({
        component_code: row.componentCode.trim().toUpperCase(),
        amount: row.amount.trim(),
        authorization_reference: row.authorizationReference.trim(),
        effective_from: row.effectiveFrom,
        effective_to: row.effectiveTo || null,
        maximum_amount: row.maximumAmount.trim() || null,
      }))
    }
    const profileChanged =
      form.payrollNumber !== initial.payrollNumber ||
      form.tin !== initial.tin ||
      form.taxResidencyCode !== initial.taxResidencyCode ||
      form.employmentTaxCategory !== initial.employmentTaxCategory ||
      !detail.profile
    if (profileChanged) {
      body.profile = {
        ...(form.payrollNumber.trim() ? { payroll_number: form.payrollNumber.trim() } : {}),
        // A masked TIN is sent back only when HR typed a new one.
        ...(form.tin !== initial.tin ? { taxpayer_identification_number: form.tin.trim() || null } : {}),
        tax_residency_code: form.taxResidencyCode,
        employment_tax_category: form.employmentTaxCategory,
      }
    }
    if (membershipSignature(form.memberships) !== membershipSignature(initial.memberships)) {
      body.memberships = form.memberships.map((row) => ({
        scheme_code: row.schemeCode.trim(),
        membership_number: row.membershipNumber.trim() || null,
        ...(row.effectiveFrom ? { effective_from: row.effectiveFrom } : {}),
        effective_to: row.effectiveTo || null,
        verification_reference: row.verificationReference.trim() || null,
        exception_reference: row.exceptionReference.trim() || null,
      }))
    }
    return body
  }

  /** Saves the form; returns the saved enrollment, or undefined when it failed or was invalid. */
  async function save(options: { quiet?: boolean } = {}) {
    setShowErrors(true)
    if (hasFieldErrors) {
      toast.error("Fix the highlighted fields before saving.")
      return undefined
    }
    if (form.tin.includes("*") && form.tin !== initial.tin) {
      toast.error("Enter the full tax identification number, not a masked value.")
      return undefined
    }
    const saved = await run("save", (token) => payrollEnrollmentApi.update(token, detail.id, buildBody()), {
      success: options.quiet ? undefined : "Draft saved",
      failure: "The enrollment could not be saved",
    })
    return saved
  }

  async function onSave() {
    const saved = await save()
    if (saved) setDetail(saved)
  }

  async function runPreview() {
    const saved = dirty ? await save({ quiet: true }) : detail
    if (!saved) return
    if (dirty) setDetail(saved)
    const result = await run("preview", (token) => payrollEnrollmentApi.preview(token, saved.id), {
      failure: "The salary simulation could not be generated",
    })
    if (result) setPreview(result, saved.version)
  }

  async function nextStep() {
    const index = WIZARD_STEPS.findIndex(([key]) => key === step)
    if (dirty && editable) {
      const saved = await save({ quiet: true })
      if (!saved) return
      setDetail(saved)
    }
    const next = WIZARD_STEPS[index + 1]
    if (next) onStepChange(next[0])
  }

  async function onSubmit() {
    const ok = await fluentConfirm(
      `Submit ${detail.employee.fullName}'s enrollment for approval?${dirty ? " Your changes are saved first." : ""} It cannot be edited while it waits for a decision.`,
      { title: "Submit enrollment", confirmLabel: "Submit" },
    )
    if (!ok) return
    // A rejected enrollment goes back to draft by saving it; unsaved changes are saved first.
    let saved: EnrollmentDetail | undefined
    if (dirty || status === "REJECTED" || status === "RETURNED") {
      saved = await save({ quiet: true })
      if (!saved) return
    }
    const version = saved?.version ?? detail.version
    const submitted = await run("submit", (token) => payrollEnrollmentApi.submit(token, detail.id, version), {
      failure: "The enrollment could not be submitted",
    })
    if (!submitted) {
      if (saved) setDetail(saved)
      return
    }
    toast.success(submitted.status === "PENDING_APPROVAL" ? "Enrollment submitted for approval" : "Enrollment approved")
    setDetail(submitted)
  }

  async function onWithdraw() {
    const ok = await fluentConfirm(
      "Withdraw this enrollment from approval? It returns to draft so it can be edited and submitted again; decisions so far are kept in the history.",
      { title: "Withdraw enrollment", confirmLabel: "Withdraw" },
    )
    if (!ok) return
    const result = await run("withdraw", (token) => payrollEnrollmentApi.withdraw(token, detail.id, detail.version), {
      success: "Enrollment returned to draft",
    })
    if (result) setDetail(result)
  }

  async function onDelete() {
    const ok = await fluentConfirm(`Delete the draft enrollment for ${detail.employee.fullName}? This cannot be undone.`, {
      title: "Delete enrollment",
      confirmLabel: "Delete",
    })
    if (!ok) return
    const deleted = await run("delete", (token) => payrollEnrollmentApi.remove(token, detail.id), {
      success: "Draft enrollment deleted",
    })
    if (!deleted) return
    onChanged?.()
    if (onClose) onClose()
    else router.push(listUrl)
  }

  async function onApprove() {
    const level = detail.currentLevelName ? ` at level "${detail.currentLevelName}"` : ""
    const note = await fluentPrompt(`Approve ${detail.employee.fullName}'s enrollment${level}? Add a note if you want one recorded (optional).`, "", {
      title: "Approve enrollment",
      confirmLabel: "Approve",
    })
    if (note === null) return
    const result = await run("approve", (token) => payrollEnrollmentApi.approve(token, detail.id, note.trim() || undefined), {
      failure: "The enrollment could not be approved",
    })
    if (!result) return
    toast.success(result.status === "PENDING_APPROVAL" ? "Level approved" : "Enrollment approved")
    setDetail(result)
  }

  async function onReject() {
    const reason = await fluentPrompt(
      `Reject ${detail.employee.fullName}'s enrollment? The preparer sees this reason and can edit and resubmit it.`,
      "",
      { title: "Reject enrollment", confirmLabel: "Reject" },
    )
    if (reason === null) return
    if (!reason.trim()) {
      toast.error("Enter a reason to reject the enrollment.")
      return
    }
    const result = await run("reject", (token) => payrollEnrollmentApi.reject(token, detail.id, reason.trim()), {
      success: "Enrollment rejected",
    })
    if (result) setDetail(result)
  }

  async function giveReason(action: "return" | "cancel") {
    const title = action === "return" ? "Return for correction" : "Cancel enrollment"
    const reason = await fluentPrompt("Enter the reason to record in enrollment history.", "", { title, confirmLabel: title })
    if (reason === null) return
    if (!reason.trim()) {
      toast.error("Enter a reason.")
      return
    }
    const result = await run(action, (token) => action === "return"
      ? payrollEnrollmentApi.returnForCorrection(token, detail.id, reason.trim())
      : payrollEnrollmentApi.cancel(token, detail.id, reason.trim()), {
      success: action === "return" ? "Enrollment returned for correction" : "Enrollment cancelled",
    })
    if (result) setDetail(result)
  }

  async function goBack() {
    if (dirty && !(await fluentConfirm("Discard your unsaved changes to this enrollment?", { confirmLabel: "Discard" }))) return
    router.push(listUrl)
  }

  const actions = (
    <div className="flex flex-wrap gap-2">
      {!onClose ? <Button appearance="secondary" icon={<ArrowLeft20Regular />} onClick={() => void goBack()} disabled={isBusy}>
        Enrollments
      </Button> : null}
      {editable && status === "DRAFT" ? (
        <Button appearance="secondary" icon={<Delete20Regular />} disabled={isBusy} onClick={() => void onDelete()}>
          {busy === "delete" ? "Deleting…" : "Delete"}
        </Button>
      ) : null}
      {editable ? (
        <>
          <Button
            appearance="secondary"
            icon={<Save20Regular />}
            disabled={isBusy || !dirty}
            onClick={() => void onSave()}
          >
            {busy === "save" ? "Saving…" : "Save draft"}
          </Button>
          <Button appearance="secondary" disabled={isBusy} onClick={() => void giveReason("cancel")}>Cancel enrollment</Button>
        </>
      ) : null}
      {canWithdraw ? (
        <>
          <Button appearance="secondary" icon={<ArrowUndo20Regular />} disabled={isBusy} onClick={() => void onWithdraw()}>
            {busy === "withdraw" ? "Withdrawing…" : "Withdraw"}
          </Button>
          <Button appearance="secondary" disabled={isBusy} onClick={() => void giveReason("cancel")}>Cancel enrollment</Button>
        </>
      ) : null}
      {canDecide ? (
        <>
          <Button appearance="secondary" disabled={isBusy} onClick={() => void giveReason("return")}>Return for correction</Button>
          <Button appearance="secondary" icon={<DismissCircle20Regular />} disabled={isBusy} onClick={() => void onReject()}>
            {busy === "reject" ? "Rejecting…" : "Reject"}
          </Button>
          <Button appearance="primary" icon={<CheckmarkCircle20Regular />} disabled={isBusy} onClick={() => void onApprove()}>
            {busy === "approve" ? "Approving…" : "Approve"}
          </Button>
        </>
      ) : null}
    </div>
  )

  const stepIndex = WIZARD_STEPS.findIndex(([key]) => key === step)
  const previous = WIZARD_STEPS[stepIndex - 1]
  const next = WIZARD_STEPS[stepIndex + 1]
  const employee = options?.employee ?? detail.employee

  function renderStep() {
    switch (step) {
      case "employee":
        return (
          <StepSection title="Employee information">
            <DetailGrid columns={3} items={[
              { label: "Employee number", value: employee.employeeNumber || "—" },
              { label: "Name", value: employee.fullName },
              { label: "Company", value: employee.companyName || "—" },
              { label: "Department", value: employee.departmentName || "—" },
              { label: "Position", value: employee.positionTitle || "—" },
              { label: "Branch", value: employee.branchName || "—" },
              { label: "Employment type", value: employee.employmentType ? humanize(employee.employmentType) : "—" },
              { label: "Employment status", value: humanize(employee.employmentStatus) },
              { label: "Employment start date", value: formatDate(employee.hireDate) },
            ]} />
          </StepSection>
        )
      case "assignment":
        return <EnrollmentSection detail={detail} editable={editable} form={form} set={set} refs={refs} fieldError={fieldError} preview={currentPreview} />
      case "salary":
        return <SalarySection detail={detail} editable={editable} form={form} set={set} refs={refs} options={options} optionsFailed={hasOptionsFailure} />
      case "earnings":
        return <SalaryBreakdownSection detail={detail} dirty={dirty} group="Earning" />
      case "statutory":
        return (
          <div className="flex flex-col gap-6">
            <ProfileSection detail={detail} editable={editable} form={form} set={set} fieldError={fieldError} />
            <MembershipsSection
              detail={detail}
              editable={editable}
              rows={form.memberships}
              onChange={(rows) => set("memberships", rows)}
              schemes={refs?.schemes ?? null}
              defaultEffectiveFrom={form.effectiveFrom}
              errors={showErrors ? errors : {}}
            />
          </div>
        )
      case "deductions":
        return <DeductionsSection
          rows={form.deductions} editable={editable} onChange={(rows) => set("deductions", rows)}
          currency={detail.currency} effectiveFrom={form.effectiveFrom} preview={currentPreview} errors={showErrors ? errors : {}}
        />
      case "contributions":
        return <SalaryBreakdownSection detail={detail} dirty={dirty} group="Employer contribution" />
      case "payment":
        return (
          <div className="flex flex-col gap-6">
            <PaymentSection detail={detail} editable={editable} form={form} set={set} options={options} />
            <AccountingSection
              costCenter={form.costCenter} onCostCenterChange={(value) => set("costCenter", value)}
              employee={employee} editable={editable} rows={form.expenseAllocations}
              onChange={(rows) => set("expenseAllocations", rows)} errors={showErrors ? errors : {}}
            />
          </div>
        )
      case "validation":
        return (
          <div className="flex flex-col gap-6">
            <SimulationSection result={currentPreview} currency={detail.currency} action={
              canPreview ? <Button appearance="primary" onClick={() => void runPreview()} disabled={isBusy}>
                {busy === "preview" ? "Calculating…" : dirty ? "Save and calculate" : "Calculate preview"}
              </Button> : null
            } />
            {currentPreview ? <ValidationSection summary={currentPreview} beforeSubmission={isEditableStatus(status)} />
              : !dirty && detail.validationSummary ? <ValidationSection summary={detail.validationSummary} beforeSubmission={isEditableStatus(status)} /> : null}
          </div>
        )
      case "approval":
        return (
          <div className="flex flex-col gap-6">
            {editable ? (
              <StepSection
                title="Submit for approval"
                description={currentPreview?.ready ? "The draft passed payroll validation." : "Calculate the payroll preview and resolve any blocking checks before submitting."}
                actions={currentPreview?.ready
                  ? <Button appearance="primary" disabled={isBusy} icon={<Send20Regular />} onClick={() => void onSubmit()}>
                      {busy === "submit" ? "Submitting…" : "Submit"}
                    </Button>
                  : <Button appearance="secondary" onClick={() => onStepChange("validation")}>Open validation</Button>}
              />
            ) : null}
            {canDecide ? <SimulationSection
              result={currentPreview}
              currency={detail.currency}
              action={<Button appearance="secondary" onClick={() => void runPreview()} disabled={isBusy}>
                {busy === "preview" ? "Calculating…" : "Review salary simulation"}
              </Button>}
            /> : null}
            <ApprovalSection detail={detail} />
          </div>
        )
    }
  }

  const body = (
        <div className={cn("grid gap-6", !onClose && "md:grid-cols-[15rem_minmax(0,1fr)]")}>
          <nav aria-label="Enrollment steps" className="h-fit rounded-lg border border-border bg-card p-2">
            <ol className={cn("grid grid-cols-2 gap-1", !onClose && "md:grid-cols-1")}>
              {WIZARD_STEPS.map(([key, label], index) => (
                <li key={key}>
                  <button type="button" aria-current={step === key ? "step" : undefined} disabled={isBusy}
                    onClick={() => onStepChange(key)}
                    className={cn("flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-muted",
                      step === key && "bg-muted font-semibold text-primary")}>
                    <span className="w-5 shrink-0 text-right tabular-nums">{index + 1}</span>{label}
                  </button>
                </li>
              ))}
            </ol>
          </nav>
          <div className="flex min-w-0 flex-col gap-6">
            <Notices detail={detail} permissions={permissions} mine={mine} editable={editable} issues={step === "validation" ? issues : []} />
            {(step !== "validation" || (!currentPreview && !detail.validationSummary)) && !dirty && detail.contractWarning ? <ProfileNotice tone="warning">
              <ContractWarningNotice warning={detail.contractWarning} />
            </ProfileNotice> : null}
            {showErrors && hasFieldErrors ? <ProfileNotice tone="danger">Fix the highlighted fields before saving.</ProfileNotice> : null}
            {renderStep()}
            <div className="flex justify-between gap-3 border-t border-border pt-4">
              {previous ? <Button appearance="secondary" icon={<ArrowLeft20Regular />} disabled={isBusy}
                onClick={() => onStepChange(previous[0])}>Previous</Button> : <span />}
              {next ? <Button appearance="primary" icon={<ArrowRight20Regular />} disabled={isBusy}
                onClick={() => void nextStep()}>{editable && dirty ? "Save and continue" : "Continue"}</Button> : null}
            </div>
            <p className="text-xs text-muted-foreground">
              Last updated {formatDateTime(detail.updatedAt)}
              {detail.submittedAt ? ` · submitted ${formatDateTime(detail.submittedAt)}` : ""}
              {detail.approvedAt ? ` · approved ${formatDateTime(detail.approvedAt)}` : ""}
              {detail.activatedAt ? ` · activated ${formatDateTime(detail.activatedAt)}` : ""}
            </p>
          </div>
        </div>
  )

  if (onClose) return (
    <AppDrawer
      open
      size="lg"
      title="Payroll enrollment"
      description={detail.employee.fullName}
      icon={<PersonMoney20Regular />}
      headerAside={<EnrollmentStatusTag status={status} />}
      footer={actions}
      busy={isBusy}
      dirty={editable && dirty}
      onOpenChange={(open) => { if (!open) onClose() }}
    >
      {body}
    </AppDrawer>
  )

  return (
    <PageShell>
      <PageShellHeader
        icon={PersonMoney20Regular}
        title={detail.employee.fullName}
        titleAddon={
          <span className="inline-flex flex-wrap items-center gap-1">
            <EnrollmentStatusTag status={status} />
            <OnHoldTag record={detail} />
          </span>
        }
        description={`Payroll enrollment #${detail.id}${employeeSubtitle(detail.employee) ? ` · ${employeeSubtitle(detail.employee)}` : ""}`}
        stats={[
          { label: "Base salary", value: baseSalaryText(detail.salary.baseSalary ?? detail.baseSalary, detail.currency) },
          { label: "Effective from", value: formatDate(detail.effectiveFrom) },
          ...(status === "PENDING_APPROVAL" && detail.currentLevelName
            ? [{ label: "Waiting at", value: detail.currentLevelName, tone: "warning" as const }]
            : []),
        ]}
        actions={actions}
      />
      <PageShellBody>{body}</PageShellBody>
    </PageShell>
  )
}

/* ---------- Notices ---------- */

function Notices({
  detail,
  permissions,
  mine,
  editable,
  issues,
}: {
  detail: EnrollmentDetail
  permissions: EnrollmentPermissions
  mine: boolean
  editable: boolean
  issues: string[]
}) {
  const notices: React.ReactNode[] = []
  if ((detail.status === "REJECTED" || detail.status === "RETURNED") && detail.rejectionReason) {
    notices.push(
      <ProfileNotice key="rejected" tone="danger">
        {detail.status === "RETURNED" ? "Returned for correction" : "Rejected"} · {detail.rejectionReason}
      </ProfileNotice>,
    )
  }
  if (detail.status === "PENDING_APPROVAL") {
    notices.push(
      <ProfileNotice key="pending" tone="info">
        Waiting for approval{detail.currentLevelName ? ` at level "${detail.currentLevelName}"` : ""}
        {detail.submittedAt ? ` since ${formatDateTime(detail.submittedAt)}` : ""}.
        {detail.canApprove && mine
          ? " You prepared or submitted it; self-approval is allowed, so you can decide it."
          : detail.canApprove
            ? " It is waiting for your decision."
            : ""}
      </ProfileNotice>,
    )
  }
  if (detail.status === "APPROVED") {
    notices.push(
      <ProfileNotice key="approved" tone="info">
        Approved{detail.approvedAt ? ` on ${formatDateTime(detail.approvedAt)}` : ""}. Check activation in{" "}
        <Link href={ACTIVATION_URL} className="font-medium underline">
          Payroll → Activation
        </Link>.
      </ProfileNotice>,
    )
  }
  if (detail.status === "SCHEDULED") {
    notices.push(<ProfileNotice key="scheduled" tone="info">Approved and scheduled to activate on {formatDate(detail.effectiveFrom)}.</ProfileNotice>)
  }
  if (detail.status === "ENDED") {
    notices.push(
      <ProfileNotice key="ended" tone="warning">
        Ended{detail.effectiveTo ? ` on ${formatDate(detail.effectiveTo)}` : ""}
        {detail.endReason ? `: ${detail.endReason}` : "."}
      </ProfileNotice>,
    )
  }
  if (detail.onHold || detail.profile?.payrollHold) {
    const reason = detail.payrollHoldReason ?? detail.profile?.payrollHoldReason ?? null
    notices.push(
      <ProfileNotice key="hold" tone="warning">
        Payroll is on hold for this employee{reason ? `: ${reason}` : "."}
      </ProfileNotice>,
    )
  }
  if (editable && issues.length) {
    notices.push(
      <ProfileNotice key="issues" tone="warning">
        <p className="font-medium">Before this enrollment can be submitted:</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-4">
          {issues.map((issue) => (
            <li key={issue}>{issue}</li>
          ))}
        </ul>
      </ProfileNotice>,
    )
  }
  if (!editable && isEditableStatus(detail.status) && !permissions.canWrite) {
    notices.push(
      <ProfileNotice key="readonly" tone="info">
        You can view this enrollment. Preparing enrollments needs the payroll profiles permission.
      </ProfileNotice>,
    )
  }
  return notices.length ? <div className="flex flex-col gap-2">{notices}</div> : null
}

/* ---------- Editable sections ---------- */

type SectionProps = {
  detail: EnrollmentDetail
  editable: boolean
  form: EnrollmentForm
  set: <K extends keyof EnrollmentForm>(key: K, value: EnrollmentForm[K]) => void
}

function EnrollmentSection({
  detail,
  editable,
  form,
  set,
  refs,
  fieldError,
  preview,
}: SectionProps & { refs: ReferenceData | null; fieldError: (key: string) => string | null; preview: EnrollmentPreviewResult | null }) {
  const calendar = refs?.calendars?.find((row) => String(row.id) === form.calendarId)
  const loadPeriods = React.useCallback((token: string) => payrollSetupApi.listPeriods(token, Number(form.calendarId)), [form.calendarId])
  const periods = useSetupData(loadPeriods, editable && Number(form.calendarId) > 0)
  const firstPeriod = preview?.firstPeriod ?? periods.data?.find((period) => period.calendarId === Number(form.calendarId)
    && period.startDate <= form.effectiveFrom && period.endDate >= form.effectiveFrom)
  const assignmentItems = [
    { label: "Frequency", value: calendar?.frequency ? humanize(calendar.frequency) : "—" },
    { label: "Currency", value: detail.currency || "—" },
    { label: "First payroll period", value: firstPeriod?.name || "—" },
    { label: "Tax jurisdiction", value: refs?.settings?.jurisdictionCode ? humanize(refs.settings.jurisdictionCode) : "Company default" },
    { label: "Proration", value: refs?.settings?.prorationMethod ? humanize(refs.settings.prorationMethod) : "Company default" },
  ]
  if (!editable) {
    return (
      <StepSection title="Payroll assignment">
        <DetailGrid
          columns={3}
          items={[
            { label: "Payroll calendar", value: detail.calendarName || "—" },
            {
              label: "Effective",
              value: `${formatDate(detail.effectiveFrom)}${detail.effectiveTo ? ` – ${formatDate(detail.effectiveTo)}` : " onwards"}`,
            },
            { label: "Payroll group", value: detail.payrollGroup || "—" },
            ...assignmentItems,
            ...(detail.notes ? [{ label: "Notes", value: detail.notes }] : []),
          ]}
        />
      </StepSection>
    )
  }
  const calendars = refs?.calendars ?? null
  const calendarOptions = [
    ...(calendars ?? []).filter((row) => row.status === "ACTIVE" || String(row.id) === form.calendarId),
  ].map((row) => ({ value: String(row.id), label: `${row.name} (${row.code})${row.isDefault ? " · default" : ""}` }))
  if (!calendarOptions.some((option) => option.value === form.calendarId))
    calendarOptions.unshift({ value: form.calendarId, label: detail.calendarName || `Calendar #${form.calendarId}` })

  return (
    <StepSection title="Payroll assignment">
      <FormGrid>
        <FormField label="Payroll start date" required error={fieldError("effectiveFrom")}>
          <DateInput value={form.effectiveFrom} onValueChange={(value) => set("effectiveFrom", value)} className="!max-w-none" />
        </FormField>
        {calendars === null ? (
          <FormField label="Payroll calendar" hint="Calendars are not available to you; ask payroll to change it.">
            <Input value={detail.calendarName || "Company default"} disabled />
          </FormField>
        ) : (
          <SelectField label="Payroll calendar" value={form.calendarId} onChange={(value) => set("calendarId", value)} options={calendarOptions} />
        )}
        <FormField label="Payroll group">
          <Input value={form.payrollGroup} maxLength={60} onChange={(_event, data) => set("payrollGroup", data.value)} />
        </FormField>
      </FormGrid>
      <DetailGrid columns={3} items={assignmentItems} />
      <FormField label="Notes">
        <Textarea formatting={false} value={form.notes} maxLength={2000} onChange={(_event, data) => set("notes", data.value)} />
      </FormField>
    </StepSection>
  )
}

function SalarySection({ detail, editable, form, set, refs, options, optionsFailed }: SectionProps & {
  refs: ReferenceData | null
  options: EnrollmentEmployeeOptions | null
  optionsFailed: boolean
}) {
  const selectedSalary = options?.compensationOptions.find((row) => String(row.id) === form.compensationVersionId)
  const grade = refs?.grades?.find((row) => row.code === form.gradeCode)
  const selectedBasic = selectedSalary?.baseSalary ?? (detail.salary.compensationVersionId !== null
    && String(detail.salary.compensationVersionId) === form.compensationVersionId ? detail.salary.baseSalary : null)
  const salaryItems = [
    { label: "Approved base salary", value: baseSalaryText(selectedBasic, selectedSalary?.currency ?? detail.currency) },
    {
      label: "Compensation version",
      value: form.compensationVersionId === NO_VALUE ? "None selected" : `#${form.compensationVersionId}`,
    },
    ...(grade ? [{ label: "Approved grade range", value: `${formatMoney(grade.minimumAmount, grade.currency)} – ${formatMoney(grade.maximumAmount, grade.currency)}` }] : []),
  ]
  if (!editable) {
    return (
      <StepSection title="Salary">
        <DetailGrid
          columns={4}
          items={[
            { label: "Salary structure", value: detail.salaryStructureCode || "—" },
            { label: "Grade", value: detail.gradeCode || "—" },
            ...salaryItems,
          ]}
        />
      </StepSection>
    )
  }
  const structures = refs?.structures ?? null
  const grades = refs?.grades ?? null
  const structureOptions = [
    ...new Map(
      (structures ?? [])
        .filter((row) => row.status === "ACTIVE" && row.effectiveFrom <= form.effectiveFrom && (!row.effectiveTo || row.effectiveTo >= form.effectiveFrom))
        .map((row) => [row.code, { value: row.code, label: `${row.code} — ${row.name}` }]),
    ).values(),
  ]
  if (form.salaryStructureCode && !structureOptions.some((option) => option.value === form.salaryStructureCode)) {
    structureOptions.push({ value: form.salaryStructureCode, label: `${form.salaryStructureCode} (current selection)` })
  }
  const gradeOptions = [
    { value: NO_VALUE, label: "No grade" },
    ...(grades ?? [])
      .filter((row) => row.status === "ACTIVE" || row.code === form.gradeCode)
      .map((row) => ({ value: row.code, label: `${row.code} — ${row.name}` })),
  ]
  if (form.gradeCode !== NO_VALUE && !gradeOptions.some((option) => option.value === form.gradeCode))
    gradeOptions.push({ value: form.gradeCode, label: form.gradeCode })

  function chooseStructure(value: string) {
    set("salaryStructureCode", value)
    const structure = structures?.find((row) => row.code === value && row.status === "ACTIVE" && row.effectiveFrom <= form.effectiveFrom
      && (!row.effectiveTo || row.effectiveTo >= form.effectiveFrom))
    const structureGrade = grades?.find((row) => row.id === structure?.salaryGradeId)
    if (structureGrade) set("gradeCode", structureGrade.code)
  }

  const salaryOptions = (options?.compensationOptions ?? []).map((row) => ({
    value: String(row.id),
    label: `${formatMoney(row.baseSalary, row.currency)} · ${formatDate(row.effectiveFrom)}`,
  }))
  if (form.compensationVersionId !== NO_VALUE && !salaryOptions.some((row) => row.value === form.compensationVersionId)) {
    salaryOptions.push({ value: form.compensationVersionId, label: `Version #${form.compensationVersionId} (current selection)` })
  }

  return (
    <StepSection
      title="Salary structure"
      description="The salary and authorized allowances come from the employee’s approved compensation record."
      actions={detail.employee.employeeNumber ? <Link
        className="text-sm font-medium text-primary underline underline-offset-4"
        href={`/dashboard/employees/profile/${encodeURIComponent(detail.employee.employeeNumber)}#payroll-compensation`}>
        Open employee salary record
      </Link> : undefined}
    >
      <FormGrid>
        <SelectField label="Approved salary version" value={form.compensationVersionId === NO_VALUE ? "" : form.compensationVersionId}
          required options={salaryOptions} placeholder="Choose a salary version"
          hint={optionsFailed ? "Salary options could not be loaded." : options && !options.compensationOptions.length
            ? "Approve a compensation version effective on the payroll start date." : undefined}
          onChange={(value) => {
            set("compensationVersionId", value)
            const salary = options?.compensationOptions.find((row) => String(row.id) === value)
            if (salary?.salaryStructureCode)
              chooseStructure(salary.salaryStructureCode)
          }} />
        {selectedSalary?.salaryStructureCode ? (
          <FormField label="Salary structure">
            <Input value={selectedSalary.salaryStructureCode} readOnly />
          </FormField>
        ) : structures === null ? (
          <FormField label="Salary structure code" required>
            <Input
              value={form.salaryStructureCode}
              maxLength={40}
              onChange={(_event, data) => set("salaryStructureCode", data.value.toUpperCase())}
            />
          </FormField>
        ) : (
          <SelectField
            label="Salary structure"
            required
            value={form.salaryStructureCode}
            onChange={chooseStructure}
            options={structureOptions}
            placeholder="Choose a structure"
            hint="Active structures only."
          />
        )}
        {grades === null ? (
          <FormField label="Grade code">
            <Input
              value={form.gradeCode === NO_VALUE ? "" : form.gradeCode}
              maxLength={20}
              onChange={(_event, data) => set("gradeCode", data.value.trim() ? data.value.toUpperCase() : NO_VALUE)}
            />
          </FormField>
        ) : (
          <SelectField label="Grade" value={form.gradeCode} onChange={(value) => set("gradeCode", value)} options={gradeOptions} />
        )}
      </FormGrid>
      <DetailGrid items={salaryItems} />
    </StepSection>
  )
}

function ProfileSection({ detail, editable, form, set, fieldError }: SectionProps & { fieldError: (key: string) => string | null }) {
  if (!editable) {
    const profile = detail.profile
    return (
      <StepSection title="Payroll profile">
        {profile ? (
          <DetailGrid
            columns={4}
            items={[
              { label: "Payroll number", value: profile.payrollNumber || "—" },
              { label: "Tax identification number", value: profile.taxpayerIdentificationNumber || "—" },
              { label: "Tax residency", value: humanize(profile.taxResidencyCode) },
              { label: "Tax category", value: humanize(profile.employmentTaxCategory) },
            ]}
          />
        ) : (
          <p className="text-sm text-muted-foreground">No payroll profile yet.</p>
        )}
      </StepSection>
    )
  }
  return (
    <StepSection
      title="Payroll profile"
      description="Tax details for this payroll enrollment."
    >
      <FormGrid>
        <FormField
          label="Payroll number"
          required
          error={fieldError("payrollNumber")}
          hint="Unique in the company. Defaults to the employee number."
        >
          <Input value={form.payrollNumber} maxLength={50} onChange={(_event, data) => set("payrollNumber", data.value)} />
        </FormField>
        <FormField
          label="Tax identification number (TIN)"
          error={fieldError("tin")}
          hint={initialMasked(detail) ? "Shown masked. Type a new number only to replace it." : "Required when PAYE applies."}
        >
          <Input value={form.tin} maxLength={50} onChange={(_event, data) => set("tin", data.value)} />
        </FormField>
        <SelectField
          label="Tax residency"
          value={form.taxResidencyCode}
          onChange={(value) => set("taxResidencyCode", value)}
          options={optionsWith(TAX_RESIDENCY_CODES, form.taxResidencyCode)}
        />
        <SelectField
          label="Employment tax category"
          value={form.employmentTaxCategory}
          onChange={(value) => set("employmentTaxCategory", value)}
          options={optionsWith(EMPLOYMENT_TAX_CATEGORIES, form.employmentTaxCategory)}
        />
      </FormGrid>
    </StepSection>
  )
}

function initialMasked(detail: EnrollmentDetail) {
  return Boolean(detail.profile?.taxpayerIdentificationNumber?.includes("*"))
}

function bankLabel(option: { bankName: string | null; accountName: string | null; accountNumber: string | null; isPrimary?: boolean }) {
  return [option.bankName, option.accountNumber, option.accountName].filter(Boolean).join(" · ") + (option.isPrimary ? " (primary)" : "")
}

function PaymentSection({ detail, editable, form, set, options: employeeOptions }: SectionProps & { options: EnrollmentEmployeeOptions | null }) {
  if (!editable) {
    return (
      <StepSection title="Payment">
        <DetailGrid
          items={[
            { label: "Payment method", value: humanize(detail.paymentMethod) },
            {
              label: "Bank account",
              value: detail.bankAccount
                ? bankLabel({ ...detail.bankAccount, accountNumber: detail.bankAccount.accountNumberMasked })
                : "—",
            },
            { label: "Verification", value: detail.bankAccount?.verificationStatus ? humanize(detail.bankAccount.verificationStatus) : "—" },
            { label: "Currency", value: detail.bankAccount?.accountCurrency || detail.currency },
          ]}
        />
      </StepSection>
    )
  }
  const accounts = employeeOptions?.bankAccounts ?? null
  const options = [
    { value: NO_VALUE, label: "No bank account" },
    ...(accounts ?? []).map((row) => ({
      value: String(row.id),
      label: `${bankLabel({ ...row, accountNumber: row.accountNumberMasked })} · ${humanize(row.verificationStatus)} · ${row.accountCurrency}`,
    })),
  ]
  if (detail.bankAccount && !options.some((option) => option.value === String(detail.bankAccount?.id)))
    options.push({
      value: String(detail.bankAccount.id),
      label: bankLabel({ ...detail.bankAccount, accountNumber: detail.bankAccount.accountNumberMasked }),
    })
  const needsBank = form.paymentMethod === "BANK_TRANSFER"

  return (
    <StepSection title="Payment" description="How net pay is paid. Bank accounts come from the employee's profile.">
      <FormGrid>
        <SelectField
          label="Payment method"
          required
          value={form.paymentMethod}
          onChange={(value) => set("paymentMethod", value)}
          options={optionsWith(PAYMENT_METHODS, form.paymentMethod)}
        />
        <SelectField
          label="Bank account"
          required={needsBank}
          value={form.bankAccountId}
          onChange={(value) => set("bankAccountId", value)}
          options={options}
          hint={
            accounts !== null && !accounts.length
              ? "The employee has no bank account on file. Add one in the employee profile."
              : needsBank
                ? "Required for bank transfer."
                : "Not used for this payment method."
          }
        />
      </FormGrid>
    </StepSection>
  )
}
