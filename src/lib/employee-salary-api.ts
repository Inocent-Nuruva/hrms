import { adminRequest, type PayrollSalaryBreakdown, type PayrollSalaryStructurePreview } from "@/lib/admin-api"

type Person = { company_user_id: number; name: string }

export type SalaryVersion = {
  id: number
  movementId: number | null
  status: string
  baseSalary: string
  currency: string
  salaryStructureCode: string | null
  salarySnapshot?: {
    structure: { id: number; code: string; version: number; name: string }
    breakdown: PayrollSalaryBreakdown
  } | null
  componentOverrides: Record<string, { amount?: string | null; rate?: string | null; excluded?: boolean }> | null
  effectiveFrom: string
  effectiveTo: string | null
  justification: string | null
  revisionReference: string | null
  events?: Array<{ action: string; at: string; reason: string | null }>
  approval: { submitted_by?: Person | null; approved_by?: Person | null; assigned_to?: Person | null }
}

export type EmployeeSalary = {
  as_of: string
  compensation: SalaryVersion | null
  pending_compensation: SalaryVersion | null
  scheduled_compensation: SalaryVersion[]
  salary_structure: {
    id: number
    code: string
    name: string
    version_number: number
    grade: { code: string; name: string; minimum: string; midpoint: string; maximum: string } | null
  } | null
  breakdown: PayrollSalaryBreakdown | null
  warnings: string[]
  history: SalaryVersion[]
  history_total: number
  history_page_size: number
}

export type SalaryProposal = {
  salary_structure_code: string
  base_salary: string
  effective_from: string
  component_overrides?: Array<{ component_code: string; amount?: string; rate?: string; excluded?: boolean }> | null
}

export const employeeSalaryApi = {
  get: (token: string, employeeId: number, page: number) =>
    adminRequest<EmployeeSalary>(`/api/payroll/employees/${employeeId}/salary?history_page=${page}`, { token }),
  preview: (token: string, employeeId: number, body: SalaryProposal) =>
    adminRequest<{ breakdown: PayrollSalaryStructurePreview; currency: string }>(`/api/payroll/employees/${employeeId}/salary/preview`, {
      token, method: "POST", body,
    }),
  reject: (token: string, employeeId: string, reason: string) =>
    adminRequest(`/api/payroll/employees/${employeeId}/salary/reject`, { token, method: "POST", body: { reason } }),
  override: (token: string, employeeId: string, compensationId: string, version: number, reason: string) =>
    adminRequest(`/api/payroll/employees/${employeeId}/salary/${compensationId}/override`, {
      token, method: "POST", body: { expected_version: version, reason },
    }),
}
