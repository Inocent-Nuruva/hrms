import { adminRequest } from "@/lib/admin-api"
import type { BenefitValuationKind } from "@/lib/payroll-setup-api"

export type ComponentSection = "EARNING" | "DEDUCTION" | "BENEFIT" | "EXTERNAL_LOAN"

export type PayrollComponentChange = {
  id: number
  componentCode: string
  section: ComponentSection
  effectiveFrom: string
  effectiveTo: string | null
  amount: string | null
  valuationEvidence?: Record<string, string> | null
  rate: string | null
  stopped: boolean
  provider: string | null
  reference: string | null
  documentId: number | null
  previousId: number | null
  reason: string
  status: "DRAFT" | "APPROVED" | "REJECTED" | "CANCELLED"
  decisionReason: string | null
  requestedBy: number
  decidedBy: number | null
  createdAt: string
  updatedAt: string
  version: number
}

export type PayrollComponentOption = {
  code: string
  name: string
  category: "EARNING" | "DEDUCTION" | "EMPLOYER_CONTRIBUTION"
  sections: ComponentSection[]
  percentage: boolean
  base: "BASIC" | "GROSS" | null
  taxable: boolean
  cash: boolean
  prorate: boolean
  benefitValuation?: BenefitValuationKind | null
}

export type EmployeeComponentsWorkspace = {
  history: PayrollComponentChange[]
  previous: PayrollComponentChange[]
  current: PayrollComponentChange[]
  scheduled?: PayrollComponentChange[]
  latest: PayrollComponentChange[]
  drafts: PayrollComponentChange[]
  total: number
  pageSize: number
  today: string
  currency?: string
  actors?: Record<number, string>
  components: PayrollComponentOption[]
}

type ChangeInput = {
  component_code: string
  section: ComponentSection
  effective_from: string
  effective_to?: string
  amount?: string
  valuation_evidence?: Record<string, string>
  rate?: string
  stopped: boolean
  provider?: string
  reference?: string
  document_id?: number
  previous_id?: number
  reason: string
}

const path = (employeeId: number) => `/api/payroll/employees/${employeeId}/components`

export const employeePayrollComponentsApi = {
  workspace: (token: string, employeeId: number, page: number) =>
    adminRequest<EmployeeComponentsWorkspace>(`${path(employeeId)}?page=${page}`, { token }),
  add: (token: string, employeeId: number, body: ChangeInput) =>
    adminRequest<PayrollComponentChange>(path(employeeId), { token, method: "POST", body }),
  decide: (token: string, employeeId: number, change: PayrollComponentChange, action: "approve" | "reject" | "cancel", reason?: string) =>
    adminRequest<PayrollComponentChange>(`${path(employeeId)}/${change.id}/${action}`, {
      token, method: "POST", body: { expected_version: change.version, reason },
    }),
}
