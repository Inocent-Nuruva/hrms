import { adminRequest, type PayrollSalaryBreakdown, type PayrollSalaryStructurePreview } from "@/lib/admin-api"

type Person = { company_user_id: number; name: string }

export type SalaryVersion = {
  id: number
  movementId: number | null
  status: string
  baseSalary: string
  currency: string
  salaryStructureCode: string | null
  salaryStepNumber?: number | null
  salaryStepSince?: string | null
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
  salary_step_number?: number | null
  position_id?: number
  employment_grade_id?: number
  component_overrides?: Array<{ component_code: string; amount?: string; rate?: string; excluded?: boolean }> | null
}

export const employeeSalaryApi = {
  gradeOptions: (token: string, employeeId: number | string, body: Omit<SalaryProposal, "base_salary" | "component_overrides" | "salary_step_number">) => {
    const query = new URLSearchParams({ salary_structure_code: body.salary_structure_code, effective_from: body.effective_from })
    if (body.position_id) query.set("position_id", String(body.position_id))
    if (body.employment_grade_id) query.set("employment_grade_id", String(body.employment_grade_id))
    return adminRequest<{
      grade: { id: number; code: string; name: string; versionNumber: number; currency: string; steps: string[] } | null
      conflict: boolean
    }>(`/api/payroll/employees/${employeeId}/salary/grade-options?${query}`, { token })
  },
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
