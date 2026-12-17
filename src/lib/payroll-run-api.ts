import { adminRequest, downloadAdminBlob } from "@/lib/admin-api"
import type { FinancePayrollProration, FinanceSalaryLine } from "@/lib/my-finance-api"

export type PeriodInput = {
  id: number
  periodId: number
  componentCode: string
  earnedOn?: string | null
  amount: string
  /** Days and daily rate, for components paid per day. */
  quantity?: string | null
  rate?: string | null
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
  components: {
    code: string
    name: string
    category?: "EARNING" | "DEDUCTION" | "EMPLOYER_CONTRIBUTION"
    /** Paid as days × a daily rate (per diem). */
    paidPerDay?: boolean
    dailyRate?: string | null
    dailyRateLocked?: boolean
    oncePerYear?: boolean
  }[]
}

export type PayrollRun = {
  id: number
  reference?: string
  needsNetPayReview?: boolean
  version: number
  preparedBy: number
  status: "CALCULATED" | "APPROVED" | "LOCKED" | "CANCELLED"
  reportContext?: {
    source: "CALCULATION" | "CURRENT_RECORD_BACKFILL"
    legacyIdentities?: Record<number, { name: string; number: string }>
  } | null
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
    wageAdjustment?: {
      hold: { amount: string; reference: string; protectedArrears?: string; releaseDueOn?: string } | null
      releases: { amount: string }[]
      payable: string
    }
    totalDeductions: string
    lines: FinanceSalaryLine[]
    publishedPayslipId?: number
    paymentStatus?: "PENDING" | "FAILED" | "PAID"
    paymentDate?: string | null
    paymentReference?: string | null
    report?: { identity: { name: string; number: string } }
    settlementStatus?: SettlementStatus
    confirmedAmount?: string
    outstandingAmount?: string
    transferredAmount?: string
    correctionReference?: string
    employerContributions?: string
    journal: { componentCode: string; debitAccountId: number; creditAccountId: number; amount: string }[]
    recoveries: { accountId: number; amount: string }[]
    deferredDeductions?: { source: "STAFF_FINANCE" | "APPROVED_RECOVERIES"; sourceId: number; code: string; label: string; requested: string; collected: string; deferred: string }[]
  }[]
}

export type SettlementStatus = "PENDING" | "PARTIAL" | "PAID" | "FAILED" | "NOT_DUE" | "TRANSFERRED"

export type SettlementEntry = {
  id: number
  kind: "SETTLEMENT" | "FAILED" | "REVERSAL"
  reference: string
  date: string
  amount: string
  evidence: string | null
  reversesId: number | null
}

export type SettlementBalance = {
  target: string
  label: string
  employeeId?: number
  currency: string
  due: string
  settled: string
  outstanding: string
  transferred?: string
  correctionReference?: string
  status: SettlementStatus
  dueDate?: string | null
  overdue?: boolean
  legalReference?: string | null
  reportedPayment?: { date: string | null; reference: string | null }
  history: SettlementEntry[]
  paymentMonthReview?: {
    scheduledMonth: string
    actualMonths: string[]
    settlementIds: number[]
    verified?: boolean
    reviewOutdated?: boolean
    statutory: { schemeCode: string; schemeName: string; actualPaymentOnly: boolean; eligibleBase: string; employeeAmount: string; employerAmount: string; separatePaye?: { taxable_base: string; withholding: string }; filingEarnings?: { basicPay: string; grossPay: string; nonStatutoryPreTax?: string; nonCashBenefits?: string } }[]
    review: {
      id: number
      evidence_reference: string
      later_payroll_reference: string | null
      allocations: { date: string; basic_pay?: string; gross_pay?: string; non_statutory_pre_tax?: string; non_cash_benefits?: string; line: { scheme_code: string; base_amount: string; employee_amount: string; employer_amount: string; paye_special?: { taxable_base: string; withholding: string }; pay_cycle?: { contribution_month: string; eligible_base: string } } }[]
    } | null
  }
}

export type PaymentMonthAllocation = {
  scheme_code: string
  month: string
  eligible_base: string
  employee_amount: string
  employer_amount: string
  basic_pay?: string
  gross_pay?: string
  non_statutory_pre_tax?: string
  non_cash_benefits?: string
  separate_taxable_base?: string
  separate_paye_withheld?: string
}

export type PayrollReconciliation = {
  balances: SettlementBalance[]
  statements: {
    id: number
    source: string
    fileName: string
    rows: { lineNumber: number; payrollNumber: string; date: string; currency: string;
      amount: string; reference: string; recorded: boolean; suggestedTarget: string | null }[]
  }[]
}

export const payrollMovementTypes = [
  "Transfer", "New joiner", "Reinstated", "Terminated", "Salary change",
  "Arrears", "Acting allowance", "Stopped pay", "Disciplinary adjustment",
] as const

export type PayrollMovement = {
  employeeId: number
  type: (typeof payrollMovementTypes)[number]
  date: string
  reason: string
  reference: string
  identity?: { number: string; name: string }
  componentCode?: string
  actingPositionSalary?: string
}

const base = "/api/payroll/runs"
const inputPath = (employeeId: number) => `${base}/employees/${employeeId}/inputs`
const periodPath = (periodId: number) => `${base}/periods/${periodId}`

export type WageAdjustmentRequest = {
  employee_id: number; source_hold_id?: number; evidence_id?: number; mode: "AMOUNT" | "PERCENTAGE"; value: string;
  currency: string; reference: string; reason: string; authority_reference: string
  policy_id?: number; review_on?: string; release_due_on?: string; protect_arrears?: boolean; direct_release?: boolean;
}
export type WageHoldPolicyRequest = {
  jurisdiction: "TZ_MAINLAND" | "TZ_ZANZIBAR"; code: string; effective_from: string;
  max_percent: string; max_days: number; authority_reference: string; evidence_required: boolean; allow_arrears: boolean;
}
export type WageHoldPolicy = WageHoldPolicyRequest & { id: number; approved_by: number | null }
export type WageReleaseReceipt = {
  id: number; paid_on: string; amount: string; reference: string; reverses_id: number | null; failed: boolean;
}
export type WageAdjustment = {
  id: number; employee_id: number; employee_name: string; period_id: number; period_name: string;
  evidence_id: number | null; effective_from: string; effective_to: string;
  source_hold_id: number | null; source_hold_reference: string | null; run_id: number | null;
  entry_mode: WageAdjustmentRequest["mode"]; status: "REQUESTED" | "APPROVED" | "CANCELLED";
  value: string; currency: string; reference: string; reason: string; authority_reference: string;
  posted_amount: string | null; paid_amount: string; outstanding: string | null; available_to_release: string | null;
  policy_code?: string | null; review_on?: string | null; release_due_on?: string | null; reviewed_on?: string | null;
  source_release_due_on?: string | null; employee_notice_on?: string | null; employee_notice_reference?: string | null;
  direct_release?: boolean; receipts?: WageReleaseReceipt[];
}

export const payrollRunApi = {
  get: (token: string, periodId: number) => adminRequest<PayrollRun | null>(periodPath(periodId), { token }),
  importEarnings: (token: string, periodId: number, body: {
    source: string
    entries: { employee_id: number; component_code: string; amount: string; source_reference: string; earned_on?: string }[]
  }) => adminRequest<{ created: number[]; existing: number[] }>(
    `${periodPath(periodId)}/import-earnings`, { token, method: "POST", body },
  ),
  wageAdjustments: (token: string, periodId: number) =>
    adminRequest<WageAdjustment[]>(`${periodPath(periodId)}/wage-adjustments`, { token }),
  downloadWageAdjustments: (token: string, periodId: number) =>
    downloadAdminBlob(`${periodPath(periodId)}/wage-adjustments.xlsx`, token, `payroll-wage-adjustments-${periodId}.xlsx`),
  wageHoldPolicies: (token: string) =>
    adminRequest<WageHoldPolicy[]>(`${base}/wage-hold-policies`, { token }),
  createWageHoldPolicy: (token: string, body: WageHoldPolicyRequest) =>
    adminRequest<WageHoldPolicy>(`${base}/wage-hold-policies`, { token, method: "POST", body }),
  approveWageHoldPolicy: (token: string, id: number) =>
    adminRequest<WageHoldPolicy>(`${base}/wage-hold-policies/${id}/approve`, { token, method: "POST" }),
  recordWageHoldEvidence: (token: string, periodId: number, id: number, kind: "notice" | "review", body: {
    delivered_on: string; reference: string;
  }) => adminRequest<WageAdjustment>(`${periodPath(periodId)}/wage-adjustments/${id}/${kind}`, { token, method: "POST", body }),
  recordDirectWageRelease: (token: string, periodId: number, id: number, body: {
    paid_on: string; amount: string; reference: string; evidence: string; reverses_id?: number; failed?: boolean;
  }) => adminRequest<WageAdjustment>(`${periodPath(periodId)}/wage-adjustments/${id}/receipts`, { token, method: "POST", body }),
  requestWageAdjustment: (token: string, periodId: number, body: WageAdjustmentRequest) =>
    adminRequest<WageAdjustment>(`${periodPath(periodId)}/wage-adjustments`, { token, method: "POST", body }),
  decideWageAdjustment: (token: string, periodId: number, id: number, decision: "APPROVED" | "CANCELLED", reason: string) =>
    adminRequest<WageAdjustment>(`${periodPath(periodId)}/wage-adjustments/${id}/decision`, { token, method: "POST", body: { decision, reason } }),
  downloadReport: (token: string, periodId: number) =>
    downloadAdminBlob(`${periodPath(periodId)}/report.xlsx`, token, `payroll-period-${periodId}.xlsx`),
  reconciliation: (token: string, periodId: number) =>
    adminRequest<PayrollReconciliation>(`${periodPath(periodId)}/reconciliation`, { token }),
  importStatement: (token: string, periodId: number, body: { source: string; file_name: string; csv: string }) =>
    adminRequest<{ imported: boolean; records: number }>(`${periodPath(periodId)}/statements`, { token, method: "POST", body }),
  recordSettlement: (token: string, periodId: number, body: {
    target: string; currency: string; kind: SettlementEntry["kind"]; date?: string; amount?: string;
    reference?: string; evidence?: string; reverses_id?: number; statement_id?: number; line_number?: number
  }) => adminRequest<{ recorded: boolean; reviewRequired?: boolean }>(`${periodPath(periodId)}/settlements`, { token, method: "POST", body }),
  reviewPaymentMonths: (token: string, periodId: number, body: {
    employee_id: number; settlement_ids: number[]; evidence_reference: string; later_payroll_reference?: string; allocations: PaymentMonthAllocation[]
  }) => adminRequest<{ id: number }>(`${periodPath(periodId)}/payment-month-review`, { token, method: "POST", body }),
  withdrawPaymentMonthReview: (token: string, periodId: number, body: { review_id: number; reason: string }) =>
    adminRequest<{ withdrawn: boolean }>(`${periodPath(periodId)}/payment-month-review/withdraw`, { token, method: "POST", body }),
  movements: (token: string, periodId: number) =>
    adminRequest<PayrollMovement[]>(`${periodPath(periodId)}/movements`, { token }),
  recordMovement: (token: string, periodId: number, movement: Omit<PayrollMovement, "employeeId"> & {
    employeeId?: number; payrollNumber?: string; remove?: boolean
  }) =>
    adminRequest<PayrollMovement[]>(`${periodPath(periodId)}/movements`, {
      token, method: "POST", body: {
        employee_id: movement.employeeId, movement_type: movement.type, date: movement.date,
        reason: movement.reason, reference: movement.reference,
        payroll_number: movement.payrollNumber, remove: movement.remove,
        component_code: movement.componentCode, acting_position_salary: movement.actingPositionSalary,
      },
    }),
  transition: (token: string, periodId: number, action: "calculate" | "review" | "approve" | "override" | "lock" | "close", version: number, override?: { stage: "Review" | "Approval"; reason: string }) =>
    adminRequest<PayrollRun>(`${periodPath(periodId)}/${action}`, { token, method: "POST", body: { expected_version: version, ...override } }),
  cancelCalculation: (token: string, periodId: number, version: number, reason: string) =>
    adminRequest<PayrollRun>(`${periodPath(periodId)}/cancel-calculation`, { token, method: "POST", body: { expected_version: version, reason } }),
  inputs: (token: string, employeeId: number) => adminRequest<PeriodInputWorkspace>(inputPath(employeeId), { token }),
  inputHistory: (token: string, employeeId: number, page: number) =>
    adminRequest<{ total: number; pageSize: number; entries: (PeriodInput & { periodName: string; componentName: string; updatedAt: string })[] }>(
      `${inputPath(employeeId)}/history?page=${page}`, { token },
    ),
  addInput: (token: string, employeeId: number, body: {
    period_id: number; component_code: string; amount?: string; days?: string; daily_rate?: string; reason: string
    source_period_id?: number; reference?: string; earned_on?: string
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
