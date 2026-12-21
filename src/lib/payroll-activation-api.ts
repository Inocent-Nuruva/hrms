/**
 * Payroll → Activation API client (phase 3 of the payroll rebuild).
 * Backend: `/api/payroll/activation/*` (PayrollActivationController), built to
 * the contract in backend/docs/payroll-enrollment-activation.md. Request bodies
 * are snake_case; responses are entity-style camelCase. Money is a decimal
 * string, dates are `YYYY-MM-DD`.
 */
import { adminRequest } from "@/lib/admin-api"
import {
  type EnrollmentDetail,
  type EnrollmentEmployee,
  type EnrollmentStatus,
  type EnrollmentSummary,
  type EnrollmentValidationCheck,
  type PayrollContractWarning,
} from "@/lib/payroll-enrollment-api"

const BASE = "/api/payroll/activation"

type Id = number
type Decimal = string
type IsoDate = string
type Timestamp = string

/* ---------- Shared enrollment types (phase 2) ---------- */

export type { EnrollmentDetail, EnrollmentEmployee, EnrollmentStatus, EnrollmentSummary }

/* ---------- Phase 3 types ---------- */

export type ValidationCheck = EnrollmentValidationCheck

export type EnrollmentPreviewLine = {
  code: string
  name: string
  category: "EARNING" | "DEDUCTION" | "EMPLOYER_CONTRIBUTION"
  amount: Decimal
}

export type EnrollmentPreview = {
  grossPay: Decimal
  taxableIncome: Decimal
  totalDeductions: Decimal
  netPay: Decimal
  employerCost: Decimal
  lines: EnrollmentPreviewLine[]
  statutory: Array<{ schemeCode: string; employeeAmount: Decimal; employerAmount: Decimal }>
}

export type EnrollmentValidation = {
  enrollmentId: Id
  checkedAt: Timestamp
  /** No failed ERROR check. */
  ready: boolean
  errorCount: number
  warningCount: number
  checks: ValidationCheck[]
  /** Dry run of one month at effective_from; null when the salary cannot be built. */
  preview: EnrollmentPreview | null
}

export type ValidateAllResult = { validated: number; ready: number; notReady: number }

export type PayrollPeriodStatus = "SCHEDULED" | "OPEN" | "PROCESSING" | "LOCKED" | "CLOSED"

export type PeriodReadinessSummary = {
  id: Id
  calendarId: Id
  sequence: number
  name: string
  startDate: IsoDate
  endDate: IsoDate
  cutoffDate: IsoDate
  paymentDate: IsoDate
  processingDate?: IsoDate
  financialYear?: { year: number; from: IsoDate; to: IsoDate }
  taxYear?: { year: number; from: IsoDate; to: IsoDate }
  beforeOpeningPeriod?: boolean
  automaticCalculationError?: string | null
  status: PayrollPeriodStatus
  version: number
  openedAt: Timestamp | null
}

export type PeriodReadinessEmployee = {
  enrollmentId: Id
  employee: EnrollmentEmployee
  status: EnrollmentStatus
  ready: boolean
  errorCount: number
  warningCount: number
  onHold: boolean
  firstError: string | null
  payeIssues?: { code: string; message: string; fixHref?: string }[]
  contractWarning: PayrollContractWarning | null
}

export type PeriodReadiness = PeriodReadinessSummary & {
  ready: boolean
  /** Why the period cannot open. */
  blockingIssues: string[]
  setup: { complete: boolean; incompleteSteps: string[] }
  totals: {
    activeEnrollments: number
    ready: number
    withErrors: number
    withWarnings: number
    onHold: number
    awaitingActivation: number
    activeEmployeesNotEnrolled: number
  }
  employees: PeriodReadinessEmployee[]
  /** Active employees with no ACTIVE enrollment covering the period. */
  notEnrolled: EnrollmentEmployee[]
}

export type ActivationEnrollmentQuery = {
  status?: "APPROVED" | "SCHEDULED" | "ACTIVE"
  ready?: boolean
  search?: string
}

/* ---------- Requests ---------- */

function withQuery(path: string, query: Record<string, string | number | boolean | undefined>) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") params.set(key, String(value))
  }
  const suffix = params.toString()
  return suffix ? `${path}?${suffix}` : path
}

const get = <T,>(token: string, path: string) => adminRequest<T>(`${BASE}${path}`, { token })
const post = <T,>(token: string, path: string, body: unknown = {}) =>
  adminRequest<T>(`${BASE}${path}`, { token, method: "POST", body })

export const payrollActivationApi = {
  listEnrollments: (token: string, query: ActivationEnrollmentQuery = {}) =>
    get<EnrollmentSummary[]>(
      token,
      withQuery("/enrollments", { status: query.status, ready: query.ready, search: query.search?.trim() }),
    ),
  /** Phase 2 endpoint (`GET /api/payroll/enrollments/:id`): needs payroll:profiles-read or approver rights. */
  /** Detail for users with only payroll:activate (same shape as the enrollment API). */
  getEnrollment: (token: string, id: Id) => get<EnrollmentDetail>(token, `/enrollments/${id}`),
  validate: (token: string, id: Id) => post<EnrollmentValidation>(token, `/enrollments/${id}/validate`),
  validateAll: (token: string, status?: ActivationEnrollmentQuery["status"]) =>
    post<ValidateAllResult>(token, "/enrollments/validate-all", status ? { status } : {}),
  activate: (token: string, id: Id, expectedVersion?: number) =>
    post<EnrollmentDetail>(
      token,
      `/enrollments/${id}/activate`,
      expectedVersion === undefined ? {} : { expected_version: expectedVersion },
    ),
  hold: (token: string, id: Id, reason: string, dates?: { review_on?: IsoDate; expected_release_on?: IsoDate }) =>
    post<EnrollmentDetail>(token, `/enrollments/${id}/hold`, { reason, ...dates }),
  release: (token: string, id: Id) => post<EnrollmentDetail>(token, `/enrollments/${id}/release`),
  end: (token: string, id: Id, body: { effective_to: IsoDate; reason: string; expected_version: number }) =>
    post<EnrollmentDetail>(token, `/enrollments/${id}/end`, body),

  listPeriods: (token: string, calendarId?: Id) =>
    get<PeriodReadinessSummary[]>(token, withQuery("/periods", { calendar_id: calendarId })),
  periodReadiness: (token: string, id: Id) => get<PeriodReadiness>(token, `/periods/${id}/readiness`),
  openPeriod: (token: string, id: Id, expectedVersion?: number) =>
    post<PeriodReadiness>(
      token,
      `/periods/${id}/open`,
      expectedVersion === undefined ? {} : { expected_version: expectedVersion },
    ),
}
