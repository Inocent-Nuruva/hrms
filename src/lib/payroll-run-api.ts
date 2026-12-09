import { adminRequest, downloadAdminBlob } from "@/lib/admin-api"
import type { FinancePayrollProration, FinanceSalaryLine } from "@/lib/my-finance-api"

export type PeriodInput = {
  id: number
  periodId: number
  componentCode: string
  amount: string
  reason: string
  reference: string | null
  status: "DRAFT" | "APPROVED" | "CANCELLED"
  requestedBy: number
  approvedBy?: number | null
  createdAt?: string
  version: number
}

export type PeriodInputWorkspace = {
  inputs: PeriodInput[]
  periods: { id: number; name: string; cutoffDate: string }[]
  sourcePeriods: { id: number; name: string }[]
  components: { code: string; name: string; category?: "EARNING" | "DEDUCTION" | "EMPLOYER_CONTRIBUTION" }[]
}

export type PayrollRun = {
  id: number
  version: number
  preparedBy: number
  status: "CALCULATED" | "APPROVED" | "LOCKED"
  workflow?: {
    levels: Array<{
      levelOrder: number
      name: "Review" | "Approval"
      decision?: { at: string; companyUserId: number; overrideReason?: string }
    }>
    canReview: boolean
    canApprove: boolean
    canOverride: boolean
    canLock: boolean
    overrides: Array<{ id: number; stage: string; reason: string; at: string; actorCompanyUserId: number | null; version: number }>
  }
  results: {
    employeeId: number
    currency: string
    basicSalary: string
    proration?: FinancePayrollProration
    grossSalary: string
    netSalary: string
    totalDeductions: string
    lines: FinanceSalaryLine[]
    publishedPayslipId?: number
    paymentStatus?: "PENDING" | "FAILED" | "PAID"
    paymentDate?: string | null
    paymentReference?: string | null
    journal: { componentCode: string; debitAccountId: number; creditAccountId: number; amount: string }[]
    recoveries: { accountId: number; amount: string }[]
  }[]
}

const base = "/api/payroll/runs"
const inputPath = (employeeId: number) => `${base}/employees/${employeeId}/inputs`
const periodPath = (periodId: number) => `${base}/periods/${periodId}`

export const payrollRunApi = {
  get: (token: string, periodId: number) => adminRequest<PayrollRun | null>(periodPath(periodId), { token }),
  downloadReport: (token: string, periodId: number) =>
    downloadAdminBlob(`${periodPath(periodId)}/report.xlsx`, token, `payroll-period-${periodId}.xlsx`),
  transition: (token: string, periodId: number, action: "calculate" | "review" | "approve" | "override" | "lock" | "close", version: number, override?: { stage: "Review" | "Approval"; reason: string }) =>
    adminRequest<PayrollRun>(`${periodPath(periodId)}/${action}`, { token, method: "POST", body: { expected_version: version, ...override } }),
  inputs: (token: string, employeeId: number) => adminRequest<PeriodInputWorkspace>(inputPath(employeeId), { token }),
  inputHistory: (token: string, employeeId: number, page: number) =>
    adminRequest<{ total: number; pageSize: number; entries: (PeriodInput & { periodName: string; componentName: string; updatedAt: string })[] }>(
      `${inputPath(employeeId)}/history?page=${page}`, { token },
    ),
  addInput: (token: string, employeeId: number, body: {
    period_id: number; component_code: string; amount: string; reason: string; source_period_id?: number; reference?: string
  }) => adminRequest<PeriodInput>(inputPath(employeeId), { token, method: "POST", body }),
  decideInput: (token: string, employeeId: number, input: PeriodInput, action: "approve" | "cancel") =>
    adminRequest<PeriodInput>(`${inputPath(employeeId)}/${input.id}/${action}`, {
      token, method: "POST", body: { expected_version: input.version },
    }),
  recordPayment: (token: string, payslipId: number, status: "PAID" | "FAILED", reference: string, date: string) =>
    adminRequest(`/api/payroll/payslips/published/${payslipId}/payment-status`, {
      token, method: "PATCH", body: {
        payment_status: status, payment_reference: reference, ...(status === "PAID" ? { payment_date: date } : {}),
      },
    }),
}
