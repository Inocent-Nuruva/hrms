import { adminRequest } from "@/lib/admin-api"
import { readToken } from "@/components/dashboard/payroll-setup/payroll-setup-kit"

export const payrollPath = "/api/payroll/final-settlements"
export const policyPath = "/api/payroll/final-settlement-policies"
export const casePath = (id: number) => `/api/offboarding/requests/${id}/final-settlement`
export const settlementReasons = [
  "RESIGNATION", "REDUNDANCY", "EMPLOYER_OTHER", "FAIR_MISCONDUCT", "CONTRACT_EXPIRY", "MUTUAL_AGREEMENT",
  "RETIREMENT_NORMAL", "RETIREMENT_EARLY", "RETIREMENT_VOLUNTARY", "RETIREMENT_MEDICAL", "RETIREMENT_OTHER", "OTHER",
]
export const earningKinds = ["ARREARS", "ALLOWANCE", "COMMISSION", "BONUS", "GRATUITY", "EMPLOYER_BENEFIT", "TRANSPORT", "OTHER"]
export const componentKinds = ["LEAVE", "NOTICE", "SEVERANCE", ...earningKinds, "LOAN", "ADVANCE", "NOTICE_RECOVERY"]

export type Case = {
  id: number; reference: string; type: string; status: string;
  last_working_date: string; employee_name: string; employee_no: string
}
export type ReportRow = {
  id: number; case_id: number; reference: string; employee_name: string; employee_no: string;
  exit_date: string; due_date: string; route: string; status: string; net_amount: string; paid: string; currency: string
  timing_status?: string
}
export type Policy = {
  id: number; effective_from: string; effective_to: string | null; authority_reference: string;
  approved_at: string | null; rules: { ordinary_days_per_week: number; severance_days_per_year: number; recovery_max_percent: string; jurisdiction_code?: "TZ_MAINLAND" | "TZ_ZANZIBAR" }
}
export type Payment = { id: number; kind: string; amount: string; reference: string; paid_on: string; reverses_id: number | null }
export type PensionReferral = {
  scheme: string; reference: string; status: string; version: number; note: string
  event_on?: string; follow_up_on?: string | null; fund_reference?: string | null
  outcome?: string | null; document_ids?: number[]
}
export type CaseDocument = { id: number; title: string; document_type: string | null }
export type CertificateDelivery = { document_id: number; signed_on: string; delivered_on: string; delivery_reference: string }
export type Version = {
  id: number; reference: string; revision: number; version: number; status: string; route: string
  net_amount: string; currency: string; due_date: string; exit_date: string; run_id: number | null
  inputs: {
    lines: { kind: string; title: string; reference: string; amount: string }[]
    decision: {
      pension_reference?: string
      authorized_payee?: { name: string; authority_reference: string }
      deferred_recovery?: { source: string; amount: string }[]
      historical_leave?: { method: "RECONSTRUCTED" | "REVIEWED"; cycle_start: string; cycle_end: string; work_days: number; taken_days: number; carry_days: number; encashed_days: number }
      prior_payroll?: { reference: string; net: string; cash_paid?: string; transferred?: string; posted_account_ids?: number[]; collected_deduction_ids?: number[] } | null
    }
  }
  calculation: {
    basicSalary: string; grossSalary: string; totalDeductions: string
    lines: { category: string; code: string; label: string; amount: string }[]
    report?: { nonStatutoryPreTax?: string; statutory: {
      scheme_code: string; scheme_type: string; generates_liability?: boolean; base_amount: string;
      paye_special?: { taxable_base: string; withholding: string };
      employee_amount: string; employer_amount: string; pay_cycle?: { eligible_base: string }
    }[] }
  }
}
export type Workspace = {
  case_id: number; case_type: string; exit_date: string; periods: { id: number; label: string; payment_date: string }[];
  versions: Version[]; payments: Payment[]; pension_referral: PensionReferral | null
  paid_leave_types?: { id: number; name: string }[]
  jurisdiction?: "TZ_MAINLAND" | "TZ_ZANZIBAR"
  latest_due_date?: string
  documents?: CaseDocument[]
  service_certificate_delivery?: CertificateDelivery | null
  statutory_readiness?: string | null
  outstanding_held_wages?: { id: number; period_id: number; period: string; reference: string; currency: string; outstanding: string }[]
}

export const getSettlementData = <T,>(path: string, signal?: AbortSignal) =>
  adminRequest<T>(path, { token: readToken(), signal })
export const postSettlementData = (path: string, body?: Record<string, unknown>) =>
  adminRequest(path, { token: readToken(), method: "POST", body })

export function formatStatus(status: string) {
  return status.toLowerCase().replaceAll("_", " ").replace(/^./, (value) => value.toUpperCase())
}

export function formatAmount(currency: string, amount: string) {
  return `${currency} ${Number(amount).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

const defaultReasons: Record<string, string> = {
  resignation: "RESIGNATION", termination: "EMPLOYER_OTHER", layoff: "REDUNDANCY",
  contract_end: "CONTRACT_EXPIRY", retirement: "RETIREMENT_NORMAL",
}
export const defaultReason = (type?: string) => defaultReasons[type ?? ""] ?? "OTHER"
