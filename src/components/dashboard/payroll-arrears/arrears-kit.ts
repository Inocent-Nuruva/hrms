import type { RecordTone } from "@/components/dashboard/employee-profile/profile-kit"
import type { PayrollDocument } from "@/components/dashboard/payroll-document-field"

export type Arrears = {
  id: number
  employee_no: string
  employee_name: string
  component_name: string
  original_period: string
  scheduled_period: string
  source_module: string
  source_reference: string
  status: string
  currency: string
  amount: string
  original: string
  corrected: string
  previously_paid: string | null
  previously_adjusted: string
  installment: string | null
  posted: string
  settled: string
  outstanding: string
  register_outstanding: string
  register_settled: string
  register_pending: number
  reason?: string
  prepared_by?: number
  version: number
  history: { period_id: number; period: string; amount: string; paid: boolean; run_id?: number | null;
    settlement_id?: number | null; settlement_reference?: string | null }[]
  schedule?: { period_id: number; period: string; amount: string }[]
  evidence?: { title: string; file_name: string; is_verified: boolean; uploaded_by: number | null } | null
  approval_levels?: { name: string; decision?: { action: string } }[]
}

export type Lookup = { id: number; label: string }

export type ArrearsOptions = {
  employees: Lookup[]
  periods: (Lookup & { historical: boolean })[]
  components: { code: string; name: string }[]
  compensation: Lookup[]
  recovery_categories: Lookup[]
  documents: PayrollDocument[]
}

export type AuditEvent = { id: number; action: string; createdAt: string; summary?: { reason?: string } }
export type Decision = "SUBMIT" | "APPROVE" | "REJECT" | "CANCEL"
export type ArrearsFormMode = "manual" | "generate" | "batch" | "correction" | "verify-source"

export type AdjustmentOverviewRow = {
  kind: string; currency: string; outstanding: string; settled: string; pending: number
  suspended: number; disputed: number; completed: number; current: string; days_1_30: string
  days_31_60: string; days_61_90: string; over_90: string
}
export type AdjustmentOverviewData = { company_id: number; company?: string; rows: AdjustmentOverviewRow[] }

export const ARREARS_PATH = "/api/payroll/arrears"
export const MONEY_PATTERN = "\\d{1,16}(\\.\\d{1,2})?"

export const ARREARS_SOURCES = ["SALARY", "CONTRACT", "PROMOTION", "DEMOTION", "TRANSFER", "SALARY_STRUCTURE",
  "ALLOWANCE", "ACTING", "ATTENDANCE", "SHIFT", "OVERTIME", "LEAVE", "OFFICIAL_DUTY", "BONUS",
  "COMMISSION", "REWARD", "PERFORMANCE", "EMPLOYMENT_DATES", "PAYROLL", "OTHER_ENTITLEMENT"] as const

export const DECISION_LABELS: Record<Decision, string> = {
  SUBMIT: "Submit for approval", APPROVE: "Approve and schedule", REJECT: "Reject", CANCEL: "Cancel arrears",
}

/** `SALARY_STRUCTURE` → "Salary structure". */
export function sourceLabel(source: string) {
  const text = source.replaceAll("_", " ").toLowerCase()
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** "TZS 1,234,567.00" from a decimal string, without floating-point rounding. */
export function formatArrearsAmount(currency: string, value: string) {
  const [whole, fraction = "00"] = value.split(".")
  return `${currency} ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${fraction.padEnd(2, "0")}`
}

/** What the record means to a reader, e.g. "Partially settled" or "Pending Payroll manager". */
export function arrearsStatusLabel(row: Arrears) {
  if (row.status === "APPROVED") {
    if (Number(row.outstanding) === 0) return "Completed"
    if (Number(row.settled) > 0) return "Partially settled"
    return Number(row.posted) > 0 ? "Posted" : "Scheduled"
  }
  if (row.status === "SUBMITTED") {
    const next = row.approval_levels?.find((level) => !level.decision)
    return next ? `Pending ${next.name}` : "Pending approval"
  }
  return row.status[0] + row.status.slice(1).toLowerCase()
}

export function arrearsStatusTone(row: Arrears): RecordTone {
  switch (row.status) {
    case "APPROVED":
      return Number(row.outstanding) === 0 ? "success" : "primary"
    case "SUBMITTED":
      return "warning"
    case "REJECTED":
      return "danger"
    default:
      return "neutral"
  }
}

/** Who may take which decision on a record; the same rules the API enforces. */
export function arrearsDecisions(row: Arrears, can: (permission: string) => boolean, membershipId: number | null | undefined) {
  const preparer = membershipId === row.prepared_by
  const decisions: Decision[] = []
  if (can("payroll:arrears-prepare") && preparer && row.status === "DRAFT") decisions.push("SUBMIT")
  if (can("payroll:arrears-approve") && !preparer && row.status === "SUBMITTED") decisions.push("APPROVE", "REJECT")
  if (can("payroll:arrears-prepare") && preparer && ["DRAFT", "SUBMITTED"].includes(row.status)) decisions.push("CANCEL")
  return decisions
}

export function errorText(cause: unknown, fallback: string) {
  return cause instanceof Error ? cause.message : fallback
}
