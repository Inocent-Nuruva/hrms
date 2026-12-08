/**
 * Payroll → Enrollment API client (phase 2 of the payroll rebuild).
 * Backend: `/api/payroll/enrollments/*` (EmployeePayrollEnrollmentsController).
 * Contract: backend/docs/payroll-enrollment-activation.md. Request bodies are
 * snake_case; responses are camelCase. Money is a decimal string, dates are
 * `YYYY-MM-DD`. The Phase 3 (activation) client imports the shared types here.
 */
import { adminRequest } from "@/lib/admin-api"
import type { EnrollmentValidation } from "@/lib/payroll-activation-api"
import type { SalaryStructurePreview } from "@/lib/payroll-setup-api"

const BASE = "/api/payroll/enrollments"

type Id = number
type Decimal = string
type IsoDate = string
type Timestamp = string

/* ---------- Response types ---------- */

export type EnrollmentStatus = "DRAFT" | "PENDING_APPROVAL" | "RETURNED" | "APPROVED" | "SCHEDULED" | "ACTIVE" | "REJECTED" | "ENDED" | "CANCELLED"

export const ENROLLMENT_STATUSES: readonly EnrollmentStatus[] = [
  "DRAFT",
  "PENDING_APPROVAL",
  "RETURNED",
  "APPROVED",
  "SCHEDULED",
  "ACTIVE",
  "REJECTED",
  "ENDED",
  "CANCELLED",
]

export type EnrollmentEmployee = {
  id: Id
  employeeNumber: string | null
  fullName: string
  departmentName: string | null
  positionTitle: string | null
  employmentStatus: string
  hireDate: IsoDate | null
  branchName?: string | null
  employmentType?: string | null
  companyName?: string | null
}

export type PayrollContractWarning = {
  status: "MISSING" | "EXPIRED" | "COVERAGE" | "PENDING"
  title: string
  message: string
  periodStart: IsoDate
  periodEnd: IsoDate
  fixHref: string
}

export type EnrollmentSummary = {
  id: Id
  status: EnrollmentStatus
  version: number
  employee: EnrollmentEmployee
  calendarId: Id
  calendarName: string
  calendarFrequency?: string | null
  salaryStructureCode: string
  baseSalary: Decimal | null
  currency: string
  effectiveFrom: IsoDate
  effectiveTo: IsoDate | null
  contractWarning: PayrollContractWarning | null
  currentLevelOrder: number | null
  currentLevelName: string | null
  validation: { ready: boolean; errorCount: number; warningCount: number; checkedAt: Timestamp } | null
  /** From the payroll profile: the employee's payroll is on hold. */
  onHold: boolean
  payrollHoldReason: string | null
  createdByCompanyUserId: Id | null
  submittedByCompanyUserId: Id | null
  submittedAt: Timestamp | null
  approvedAt: Timestamp | null
  activatedAt: Timestamp | null
  activationBlockedReason?: string | null
  activationLastAttemptAt?: Timestamp | null
  updatedAt: Timestamp
}

export type EnrollmentCandidate = {
  employee: EnrollmentEmployee
  hasPayrollProfile: boolean
  approvedSalary: {
    compensationVersionId: Id
    baseSalary: Decimal
    currency: string
    salaryStructureCode: string | null
    effectiveFrom: IsoDate
  } | null
  /** Set when re-enrolling an employee already on payroll. */
  activeEnrollmentId: Id | null
}

export type EnrollmentApprovalStep = {
  levelOrder: number
  name: string
  /** Role display name or the user's name. */
  approverLabel: string
  state: "DONE" | "CURRENT" | "WAITING" | "REJECTED"
  decision: {
    decision: "APPROVED" | "REJECTED" | "RETURNED" | "AUTO_APPROVED"
    decidedByName: string | null
    note: string | null
    decidedAt: Timestamp
  } | null
}

/** One phase 3 validation check, as stored on the enrollment. */
export type EnrollmentValidationCheck = {
  code: string
  severity: "ERROR" | "WARNING"
  passed: boolean
  message: string
  fixHint?: string
  /** e.g. /dashboard/payroll/setup?step=structures */
  fixHref?: string
  contractWarning?: PayrollContractWarning
}

/** Last phase 3 validation run (`validation_summary`). */
export type EnrollmentValidationSummary = {
  checkedAt: Timestamp
  ready: boolean
  errorCount: number
  warningCount: number
  checks: EnrollmentValidationCheck[]
}

/** Same shape as GET /payroll/setup/salary-structures/:id/preview. */
export type SalaryBreakdownResponse = SalaryStructurePreview

export type EnrollmentBankAccount = {
  id: Id
  bankName: string | null
  accountName: string | null
  accountNumberMasked: string
  isPrimary: boolean
  verificationStatus?: string
  accountCurrency?: string
}

export type EnrollmentProfile = {
  id: Id | null
  payrollNumber: string
  taxpayerIdentificationNumber: string | null
  taxResidencyCode: string
  employmentTaxCategory: string
  payrollHold: boolean
  payrollHoldReason: string | null
}

export type EnrollmentMembership = {
  id: Id
  schemeCode: string
  schemeName: string | null
  membershipNumber: string | null
  effectiveFrom: IsoDate
  effectiveTo: IsoDate | null
  verificationReference?: string | null
  exceptionReference?: string | null
}

export type EnrollmentCompensationOption = {
  id: Id
  baseSalary: Decimal
  currency: string
  effectiveFrom: IsoDate
  effectiveTo: IsoDate | null
  salaryStructureCode: string | null
}

export type EnrollmentEmployeeOptions = {
  employee: EnrollmentEmployee
  compensationOptions: EnrollmentCompensationOption[]
  bankAccounts: Array<Omit<EnrollmentBankAccount, "isPrimary"> & { verificationStatus: string; accountCurrency: string }>
}

export type EnrollmentDeduction = {
  componentCode: string
  amount: Decimal
  authorizationReference: string
  effectiveFrom: IsoDate
  effectiveTo: IsoDate | null
  maximumAmount: Decimal | null
}

export type EnrollmentPreviewResult = EnrollmentValidation & {
  firstPeriod: { id: Id; name: string; startDate: IsoDate; endDate: IsoDate } | null
  deductions: Array<{ code: string; name: string; amount: Decimal; outstandingBalance: Decimal | null; source: string }>
}

export type EnrollmentHistoryEntry = {
  decision: string
  levelName: string | null
  decidedByName: string | null
  note: string | null
  decidedAt: Timestamp
}

export type EnrollmentDetail = EnrollmentSummary & {
  gradeCode: string | null
  paymentMethod: string
  costCenter: string | null
  payrollGroup?: string | null
  expenseAllocations?: Array<{ costCenter: string; percentage: Decimal }>
  deductions?: EnrollmentDeduction[]
  notes: string | null
  rejectionReason: string | null
  endReason: string | null
  bankAccount: EnrollmentBankAccount | null
  profile: EnrollmentProfile | null
  memberships: EnrollmentMembership[]
  salary: {
    compensationVersionId: Id | null
    baseSalary: Decimal | null
    breakdown: SalaryBreakdownResponse | null
  }
  approvals: EnrollmentApprovalStep[]
  history: EnrollmentHistoryEntry[]
  /** The actor may decide the current level. */
  canApprove: boolean
  /** DRAFT/REJECTED and the actor has payroll:profiles. */
  canEdit: boolean
  validationSummary: EnrollmentValidationSummary | null
}

export type EnrollmentListResponse = { items: EnrollmentSummary[]; total: number }

export type BulkEnrollmentResult = {
  created: EnrollmentSummary[]
  skipped: Array<{ employee_id: Id; reason: string }>
}

/** GET /api/payroll/employees/:employeeId/bank-account-options (account number masked). */
export type EmployeeBankAccountOption = {
  id: Id
  bank_name: string | null
  account_name: string | null
  account_number: string | null
}

/* ---------- Request types ---------- */

export type EnrollmentMembershipInput = {
  scheme_code: string
  membership_number?: string | null
  effective_from?: IsoDate
  effective_to?: IsoDate | null
  verification_reference?: string | null
  exception_reference?: string | null
}

/** snake_case; omitted fields keep their value on update. */
export type SaveEnrollmentInput = {
  /** Create only. */
  employee_id?: Id
  /** Default: the company's default ACTIVE calendar. */
  calendar_id?: Id
  /** Required on create. */
  effective_from: IsoDate
  /** Default: from the employee's current approved compensation version. */
  salary_structure_code?: string
  /** Default: the employee's approved version effective on effective_from. */
  compensation_version_id?: Id
  grade_code?: string | null
  /** Default: the payroll settings payment method. */
  payment_method?: string
  /** Must belong to the employee. */
  bank_account_id?: Id | null
  cost_center?: string | null
  payroll_group?: string | null
  expense_allocations?: Array<{ cost_center: string; percentage: Decimal }>
  deductions?: Array<{
    component_code: string
    amount: Decimal
    authorization_reference: string
    effective_from: IsoDate
    effective_to?: IsoDate | null
    maximum_amount?: Decimal | null
  }>
  notes?: string | null
  /** Proposed payroll profile changes. */
  profile?: {
    /** Unique per company; default: the employee number. */
    payroll_number?: string
    taxpayer_identification_number?: string | null
    tax_residency_code?: string
    employment_tax_category?: string
  }
  /** Proposed effective-dated memberships for this enrollment. */
  memberships?: EnrollmentMembershipInput[]
}

export type UpdateEnrollmentInput = SaveEnrollmentInput & { expected_version: number }

export type EnrollmentListQuery = {
  status?: EnrollmentStatus | ""
  search?: string
  page?: number
  limit?: number
}

export type BulkEnrollmentInput = {
  employee_ids: Id[]
  effective_from: IsoDate
  calendar_id?: Id
}

/* ---------- Requests ---------- */

function queryString(query: Record<string, string | number | undefined | null>) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value))
  }
  const text = params.toString()
  return text ? `?${text}` : ""
}

const get = <T,>(token: string, path: string) => adminRequest<T>(`${BASE}${path}`, { token })
const send = <T,>(token: string, method: "POST" | "PUT" | "DELETE", path: string, body?: unknown) =>
  adminRequest<T>(`${BASE}${path}`, { token, method, body })
const versionBody = (expectedVersion?: number) =>
  expectedVersion === undefined ? {} : { expected_version: expectedVersion }

export const payrollEnrollmentApi = {
  list: (token: string, query: EnrollmentListQuery = {}) =>
    get<EnrollmentListResponse>(token, queryString(query)),
  candidates: (token: string, search = "") => get<EnrollmentCandidate[]>(token, `/candidates${queryString({ search })}`),
  myApprovals: (token: string) => get<EnrollmentSummary[]>(token, "/approvals/mine"),
  forEmployee: (token: string, employeeId: Id) => get<EnrollmentSummary | null>(token, `/employee/${employeeId}`),
  employeeWorkspace: (token: string, employeeId: Id) =>
    get<{ active: EnrollmentSummary | null; pending: EnrollmentSummary | null; ended: EnrollmentSummary | null }>(token, `/employee/${employeeId}/workspace`),
  employeeHistory: (token: string, employeeId: Id, page: number) =>
    get<{ entries: EnrollmentSummary[]; pageSize: number; total: number }>(token, `/employee/${employeeId}/history${queryString({ page })}`),
  employeeOptions: (token: string, employeeId: Id, effectiveFrom: IsoDate) =>
    get<EnrollmentEmployeeOptions>(token, `/employee/${employeeId}/options${queryString({ effective_from: effectiveFrom })}`),
  get: (token: string, id: Id) => get<EnrollmentDetail>(token, `/${id}`),
  create: (token: string, body: SaveEnrollmentInput & { employee_id: Id }) => send<EnrollmentDetail>(token, "POST", "", body),
  bulk: (token: string, body: BulkEnrollmentInput) => send<BulkEnrollmentResult>(token, "POST", "/bulk", body),
  update: (token: string, id: Id, body: UpdateEnrollmentInput) => send<EnrollmentDetail>(token, "PUT", `/${id}`, body),
  remove: (token: string, id: Id) => send<{ deleted: true }>(token, "DELETE", `/${id}`),
  preview: (token: string, id: Id, asOf?: string) =>
    send<EnrollmentPreviewResult>(token, "POST", `/${id}/preview${queryString({ as_of: asOf })}`, {}),
  submit: (token: string, id: Id, expectedVersion?: number) =>
    send<EnrollmentDetail>(token, "POST", `/${id}/submit`, versionBody(expectedVersion)),
  withdraw: (token: string, id: Id, expectedVersion?: number) =>
    send<EnrollmentDetail>(token, "POST", `/${id}/withdraw`, versionBody(expectedVersion)),
  approve: (token: string, id: Id, note?: string) =>
    send<EnrollmentDetail>(token, "POST", `/${id}/approve`, note ? { note } : {}),
  reject: (token: string, id: Id, reason: string) => send<EnrollmentDetail>(token, "POST", `/${id}/reject`, { reason }),
  returnForCorrection: (token: string, id: Id, reason: string) => send<EnrollmentDetail>(token, "POST", `/${id}/return`, { reason }),
  cancel: (token: string, id: Id, reason: string) => send<EnrollmentDetail>(token, "POST", `/${id}/cancel`, { reason }),

  /** The employee's bank accounts (requires payroll:profiles). */
  bankAccountOptions: (token: string, employeeId: Id) =>
    adminRequest<EmployeeBankAccountOption[]>(`/api/payroll/employees/${employeeId}/bank-account-options`, { token }),
}
