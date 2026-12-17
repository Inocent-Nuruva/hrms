/**
 * Payroll → Setup (company payroll configuration) API client.
 * Backend: `/api/payroll/setup/*` (PayrollSetupController). Responses are
 * entity-shaped (camelCase) with a few computed snake_case fields; request
 * bodies are snake_case DTOs. Money and rates travel as decimal strings.
 */
import { adminRequest } from "@/lib/admin-api"

const BASE = "/api/payroll/setup"

type Id = number
type Decimal = string
type Timestamp = string
type IsoDate = string

/* ---------- Shared ---------- */

export type SetupStepKey =
  | "general"
  | "calendars"
  | "statutory"
  | "components"
  | "grades"
  | "structures"
  | "policies"
  | "accounting"

export type SetupStepStatus = {
  key: SetupStepKey
  title: string
  complete: boolean
  issues: string[]
  warnings: string[]
  summary: Record<string, unknown>
}

export type PayrollSetupStatus = {
  complete: boolean
  target_date: IsoDate
  completed_steps: number
  steps: SetupStepStatus[]
}

export type AuditEntry = {
  id: Id
  entityType: string
  entityId: string
  action: string
  summary: Record<string, unknown> | null
  beforeValues: Record<string, unknown> | null
  afterValues: Record<string, unknown> | null
  actorCompanyUserId: Id | null
  createdAt: Timestamp
  [key: string]: unknown
}

type Versioned = { version: number; createdAt: Timestamp; updatedAt: Timestamp }

/* ---------- Step 1: General settings ---------- */

export type EmployerSector = "PUBLIC" | "PRIVATE"
export type PayrollCarryForwardSource = "STAFF_FINANCE" | "APPROVED_RECOVERIES"
export type PayrollCarryForwardRules = { priority: PayrollCarryForwardSource[]; protected_net: Decimal }

type PayrollSettingsValues = {
  countryCode: string
  jurisdictionCode: string
  currency: string
  payrollFrequency: string
  financialYearStartMonth: number
  openingPeriodStart?: IsoDate | null
  processingLeadDays?: number
  automaticPreparerId?: Id | null
  runReferenceFormat?: string
  paymentDay: number
  cutoffDay: number
  weeklyPaymentDay: number
  weeklyCutoffDay: number
  fortnightlyPaymentDay: number
  fortnightlyCutoffDay: number
  prorationMethod: string
  employerSector: EmployerSector | null
  decimalPrecision: number
  roundingMode?: "HALF_UP" | "HALF_EVEN" | "DOWN"
  paymentMethod: string
  negativeNetSalaryPolicy: string
  carryForwardRules?: PayrollCarryForwardRules
  payrollApprovalRequired: boolean
  salaryStructureApprovalRequired: boolean
  automaticEmployeeEnrollment: boolean
  automaticEnrollmentPreparerId?: Id | null
  allowSelfApproval: boolean
}

export type PayrollSettings = PayrollSettingsValues & Versioned & {
  id: Id
  status: "DRAFT" | "ACTIVE"
  activatedAt: Timestamp | null
}

export type PayrollSettingsResponse = (
  | { configured: true; settings: PayrollSettings }
  | { configured: false; settings: PayrollSettingsValues & { id: null; status: null; version: 0 } }
) & {
  taxYear?: { year: number; from: IsoDate; to: IsoDate }
  options: {
    jurisdictions: string[]
    proration_methods: string[]
    payment_methods: string[]
    negative_net_salary_policies: string[]
    carry_forward_sources?: PayrollCarryForwardSource[]
    frequencies: string[]
    calendar_frequencies?: string[]
  }
}

export type SavePayrollSettingsInput = {
  expected_version?: number
  country_code: string
  jurisdiction_code: string
  currency: string
  payroll_frequency: string
  financial_year_start_month: number
  opening_period_start?: IsoDate | null
  processing_lead_days?: number
  automatic_preparer_id?: Id | null
  run_reference_format?: string
  payment_day: number
  cutoff_day: number
  weekly_payment_day?: number
  weekly_cutoff_day?: number
  fortnightly_payment_day?: number
  fortnightly_cutoff_day?: number
  proration_method: string
  employer_sector: EmployerSector | null
  decimal_precision: number
  rounding_mode?: "HALF_UP" | "HALF_EVEN" | "DOWN"
  payment_method: string
  negative_net_salary_policy: string
  carry_forward_rules?: PayrollCarryForwardRules
  payroll_approval_required: boolean
  salary_structure_approval_required: boolean
  automatic_employee_enrollment: boolean
  automatic_enrollment_preparer_id?: Id | null
  allow_self_approval: boolean
}

/* ---------- Step 2: Calendars ---------- */

export type PayrollNonWorkingDayRule = "PREVIOUS_WORKING_DAY" | "NEXT_WORKING_DAY" | "NO_ADJUSTMENT"

/** A recurring payment/cut-off rule for one month of the year (1 = January). */
export type PayrollMonthRule = {
  month: number
  payment_day: number
  cutoff_day: number
  note?: string | null
}

export type PayrollDateAdjustment = {
  field: "PAYMENT" | "CUTOFF"
  reason: "MONTH_RULE" | "NON_WORKING_DAY" | "BEFORE_PAYMENT" | "MANUAL"
  from: IsoDate
  to: IsoDate
  detail: string
}

export type PayrollCalendar = Versioned & {
  id: Id
  code: string
  name: string
  frequency: string
  startDate: IsoDate
  endDate: IsoDate
  paymentDay: number
  cutoffDay: number
  inheritCompanyDays?: boolean
  nonWorkingDayRule: PayrollNonWorkingDayRule
  monthRules: PayrollMonthRule[]
  status: "DRAFT" | "ACTIVE" | "CLOSED"
  isDefault: boolean
  number_of_periods: number
  period_status_counts: Record<string, number>
}

export type PayrollPeriod = Versioned & {
  id: Id
  calendarId: Id
  sequence: number
  code: string
  name: string
  startDate: IsoDate
  endDate: IsoDate
  cutoffDate: IsoDate
  paymentDate: IsoDate
  processingDate?: IsoDate
  processingDateOverride?: IsoDate | null
  status: "SCHEDULED" | "OPEN" | "PROCESSING" | "LOCKED" | "CLOSED"
  dateAdjustments: PayrollDateAdjustment[]
  datesOverridden: boolean
  overrideReason: string | null
  overriddenAt: string | null
}

export type UpdatePayrollPeriodDatesInput =
  | { expected_version: number; reset: true }
  | { expected_version: number; payment_date: IsoDate; cutoff_date: IsoDate; processing_date?: IsoDate | null; reason: string }

export type CreatePayrollCalendarInput = {
  code: string
  name: string
  frequency: string
  start_date: IsoDate
  end_date: IsoDate
  number_of_periods?: number
  payment_day?: number
  cutoff_day?: number
  inherit_company_days?: boolean
  non_working_day_rule?: PayrollNonWorkingDayRule
  month_rules?: PayrollMonthRule[]
  is_default?: boolean
}

export type UpdatePayrollCalendarInput = {
  expected_version?: number
  name?: string
  start_date?: IsoDate
  end_date?: IsoDate
  payment_day?: number
  cutoff_day?: number
  inherit_company_days?: boolean
  non_working_day_rule?: PayrollNonWorkingDayRule
  month_rules?: PayrollMonthRule[]
  is_default?: boolean
}

/* ---------- Step 3: Statutory ---------- */

export const STATUTORY_SCHEME_TYPES = [
  "INCOME_TAX",
  "PENSION",
  "HEALTH_INSURANCE",
  "STUDENT_LOAN",
  "EMPLOYER_LEVY",
  "WORKERS_COMPENSATION",
] as const
export const STATUTORY_CALCULATION_METHODS = ["PERCENTAGE", "PROGRESSIVE"] as const
export const STATUTORY_CALCULATION_BASES = [
  "GROSS",
  "BASIC",
  "PENSIONABLE",
  "TAXABLE_INCOME",
  "SDL_BASE",
  "WCF_BASE",
  "CONSOLIDATED_SALARY",
] as const
export const STATUTORY_APPLICABILITY = [
  "ALL_EMPLOYEES",
  "ENROLLED_MEMBERS",
  "LOAN_BENEFICIARIES",
  "EMPLOYER",
] as const
export const CONTRIBUTION_FREQUENCIES = ["MONTHLY"] as const

export type StatutoryTaxBand = {
  id?: Id
  sequence: number
  lowerBound: Decimal
  upperBound: Decimal | null
  fixedAmount: Decimal
  rate: Decimal
}

export type StatutoryEligibilityRules = {
  employer_exemption_reference?: string | null
  minimum_employer_headcount?: number | null
  employment_types?: string[] | null
  sector?: "PUBLIC" | "PRIVATE" | null
  tax_residency_codes?: string[] | null
  employment_tax_categories?: string[] | null
}

export type StatutoryVersionStatus = "DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "REJECTED"

export const SUBMONTHLY_FREQUENCIES = ["WEEKLY", "FORTNIGHTLY"] as const
export type StatutoryPayCycleRule = {
  frequency: (typeof SUBMONTHLY_FREQUENCIES)[number]
  method: "MONTH_TO_DATE" | "PER_PAY_RUN"
  base_ceiling?: Decimal | null
  tax_bands?: Array<{ lower_bound: Decimal; upper_bound?: Decimal | null; fixed_amount: Decimal; rate: Decimal }>
}

export const PAYE_EARNING_SOURCES = ["BONUS", "ARREARS", "FINAL_SETTLEMENT"] as const

export type PayeEarningTreatment = {
  source: (typeof PAYE_EARNING_SOURCES)[number]
  componentCode: string | null
  taxablePercent: Decimal
  authorityReference: string
  method?: "ORDINARY" | "SEPARATE_RATE" | "ORIGINAL_PERIOD"
  withholdingRate?: Decimal | null
}

export type StatutorySchemeVersion = Versioned & {
  id: Id
  schemeId: Id
  versionNumber: number
  effectiveFrom: IsoDate
  effectiveTo: IsoDate | null
  status: StatutoryVersionStatus
  calculationMethod: (typeof STATUTORY_CALCULATION_METHODS)[number]
  calculationBase: (typeof STATUTORY_CALCULATION_BASES)[number]
  employeeRate: Decimal | null
  employerRate: Decimal | null
  baseCeiling: Decimal | null
  contributionFrequency: string
  applicability: (typeof STATUTORY_APPLICABILITY)[number]
  eligibilityRules: StatutoryEligibilityRules | null
  deductBeforePaye: boolean
  membershipNumberRequired: boolean
  generatesLiability: boolean
  remittanceDueRule?: { basis: "PERIOD_END" | "PAYMENT_DATE"; type: "DAYS_AFTER" | "NEXT_MONTH_END" | "NEXT_MONTH_DAY"; days?: number } | null
  legalReference: string | null
  changeReason: string | null
  requiresVerification: boolean
  createdByCompanyUserId: Id | null
  submittedByCompanyUserId: Id | null
  submittedAt: Timestamp | null
  approvedByCompanyUserId: Id | null
  approvedAt: Timestamp | null
  rejectionReason: string | null
  taxBands: StatutoryTaxBand[]
  paye_band_approval_errors?: string[]
  payeEarningTreatments?: PayeEarningTreatment[]
  payCycleRules?: Array<{
    frequency: StatutoryPayCycleRule["frequency"]
    method: StatutoryPayCycleRule["method"]
    baseCeiling: Decimal | null
    bands: Array<Pick<StatutoryTaxBand, "lowerBound" | "upperBound" | "fixedAmount" | "rate">>
  }>
}

export type StatutoryScheme = Versioned & {
  id: Id
  code: string
  name: string
  schemeType: (typeof STATUTORY_SCHEME_TYPES)[number]
  jurisdictionCode: string
  employeeComponentCode: string | null
  employerComponentCode: string | null
  isActive: boolean
  description: string | null
  versions: StatutorySchemeVersion[]
  current_version_id: Id | null
  pending_version_id: Id | null
}

export type SaveStatutoryVersionInput = {
  pay_cycle_rules?: StatutoryPayCycleRule[]
  paye_earning_treatments?: Array<{
    source: PayeEarningTreatment["source"]
    component_code: string | null
    taxable_percent: Decimal
    authority_reference: string
    method?: PayeEarningTreatment["method"]
    withholding_rate?: Decimal
  }>
  expected_version?: number
  effective_from: IsoDate
  effective_to?: IsoDate | null
  calculation_method: string
  calculation_base: string
  employee_rate?: Decimal | null
  employer_rate?: Decimal | null
  base_ceiling?: Decimal | null
  contribution_frequency: string
  applicability: string
  eligibility_rules?: StatutoryEligibilityRules | null
  deduct_before_paye: boolean
  membership_number_required: boolean
  generates_liability: boolean
  remittance_basis?: "PERIOD_END" | "PAYMENT_DATE"
  remittance_due_type?: "DAYS_AFTER" | "NEXT_MONTH_END" | "NEXT_MONTH_DAY"
  remittance_due_days?: number
  legal_reference?: string | null
  change_reason?: string | null
  tax_bands?: Array<{
    lower_bound: Decimal
    upper_bound?: Decimal | null
    fixed_amount: Decimal
    rate: Decimal
  }>
}

export type CreateStatutorySchemeInput = {
  code: string
  name: string
  scheme_type: string
  jurisdiction_code?: string
  employee_component_code?: string | null
  employer_component_code?: string | null
  description?: string | null
}

export type UpdateStatutorySchemeInput = {
  expected_version?: number
  name?: string
  employee_component_code?: string | null
  employer_component_code?: string | null
  description?: string | null
  is_active?: boolean
}

export type PayePreviewEarlierPayment = {
  payment_date: IsoDate
  taxable_income: Decimal
  paye_withheld: Decimal
}

export type StatutoryPreviewInput = {
  jurisdiction_code?: string
  tax_residency_code?: string
  employment_tax_category?: string
  gross?: Decimal
  basic?: Decimal
  pensionable?: Decimal
  paye_earnings?: Decimal
  consolidated_salary?: Decimal
  memberships?: string[]
  loan_beneficiary?: boolean
  employer_headcount?: number
  as_of?: IsoDate
  draft_version_id?: Id
  paye_pay_cycle?: {
    frequency: StatutoryPayCycleRule["frequency"]
    scheduled_payment_date: IsoDate
    actual_payment_date?: IsoDate
    pre_tax_deductions?: Decimal
    earlier_payments: PayePreviewEarlierPayment[]
  }
}

export type StatutoryPreviewLine = {
  scheme_code: string
  scheme_name: string
  scheme_type: string
  version_id: Id | null
  version_number: number | null
  calculation_base: string
  base_amount: Decimal
  employee_amount: Decimal
  employer_amount: Decimal
  employee_component_code: string | null
  employer_component_code: string | null
  deduct_before_paye: boolean
  [key: string]: unknown
}

export type StatutoryPreview = {
  as_of: IsoDate
  jurisdiction_code: string
  taxable_income: Decimal
  pre_tax_deductions: Decimal
  lines: StatutoryPreviewLine[]
  skipped: Array<{ scheme_code: string; reason: string }>
  problems?: string[]
  total_employee_deductions: Decimal
  total_employer_contributions: Decimal
  schemes_without_effective_version?: string[]
  paye_pay_cycle?: {
    frequency: StatutoryPayCycleRule["frequency"]
    scheduled_payment_date: IsoDate
    payment_date: IsoDate
    withholding_month: string
    requires_payment_month_review: boolean
    other_month_payments: number
    prior_taxable_income: Decimal
    prior_paye_withheld: Decimal
    method: StatutoryPayCycleRule["method"] | null
    paye_due: Decimal | null
  }
}

/* ---------- Step 4: Components ---------- */

export const COMPONENT_CATEGORIES = ["EARNING", "DEDUCTION", "EMPLOYER_CONTRIBUTION"] as const
export const COMPONENT_CALCULATION_METHODS = [
  "EMPLOYEE_SPECIFIC",
  "FIXED_AMOUNT",
  "PERCENTAGE",
  "HOURLY_FORMULA",
  "DAILY_RATE",
  "VARIABLE",
  "FORMULA",
  "CALCULATED",
  "STATUTORY",
  "INSTALMENT",
  "POLICY_BASED",
] as const
export const COMPONENT_BASES = ["BASIC", "GROSS"] as const
export const COMPONENT_FREQUENCIES = ["MONTHLY", "ONE_OFF", "ANNUAL"] as const
export const EARNING_ATTENDANCE_METRICS = [
  { value: "approved_overtime_minutes", label: "Approved overtime" },
  { value: "qualifying_shift_work", label: "Qualifying shifts" },
  { value: "night_work_minutes", label: "Night work" },
  { value: "holiday_work_minutes", label: "Public holiday work" },
  { value: "rest_day_work_minutes", label: "Rest-day work" },
  { value: "on_call_minutes", label: "On-call assignments" },
  { value: "standby_minutes", label: "Standby assignments" },
  { value: "approved_call_out_minutes", label: "Approved call-out overtime" },
] as const
export const BENEFIT_VALUATION_OPTIONS = [
  { value: "HOUSING", label: "Employer-provided housing" },
  { value: "VEHICLE", label: "Employer-provided vehicle" },
  { value: "CONCESSIONAL_LOAN", label: "Concessional loan" },
  { value: "EMPLOYER_COST", label: "Verified employer cost less employee payment" },
  { value: "MARKET_VALUE", label: "Verified market value less employee payment" },
] as const
export type BenefitValuationKind = (typeof BENEFIT_VALUATION_OPTIONS)[number]["value"]

export type SalaryComponent = Versioned & {
  id: Id
  code: string
  name: string
  category: (typeof COMPONENT_CATEGORIES)[number]
  reportGroup?: "ARREARS" | "ACTING" | "LOAN" | "ADVANCE" | null
  calculationMethod: (typeof COMPONENT_CALCULATION_METHODS)[number]
  calculationBase: (typeof COMPONENT_BASES)[number] | null
  defaultAmount: Decimal | null
  defaultPercentage: Decimal | null
  calculationConfig: {
    hourly_multiplier?: Decimal | null
    monthly_hours_divisor?: Decimal | null
    daily_rate?: Decimal | null
    policy_key?: string | null
    formula?: string | null
    attendance_metric?: (typeof EARNING_ATTENDANCE_METRICS)[number]["value"] | null
    leave_type_code?: string | null
    annual_amount?: Decimal | null
    benefit_valuation?: BenefitValuationKind | null
    period_input_source?: string | null
  } | null
  frequency: (typeof COMPONENT_FREQUENCIES)[number]
  statutorySchemeCode: string | null
  includeInGross: boolean
  includeInPaye: boolean
  includeInPension: boolean
  includeInSdl: boolean
  includeInWcf: boolean
  includeInConsolidatedSalary?: boolean
  allowEmployeeOverride: boolean
  prorate: boolean
  showOnPayslip: boolean
  statutoryTreatmentNote: string | null
  isSystem: boolean
  status: "ACTIVE" | "INACTIVE"
  displayOrder: number
  description: string | null
  earningRuleId?: number
  pendingRule?: EarningRule
  hasActiveGlMapping?: boolean
  approvedEarningIsFuture?: true
  initialEarningReviewRequired?: boolean
}

export type EarningRule = {
  id: number
  effectiveFrom: string
  status: "PENDING" | "APPROVED" | "REJECTED"
  settings: Omit<SalaryComponent, "id" | "version" | "code" | "category" | "status" | "isSystem" | "earningRuleId" | "pendingRule">
}

export type SaveSalaryComponentInput = {
  expected_version?: number
  effective_from?: string
  code: string
  name: string
  category: string
  report_group?: SalaryComponent["reportGroup"]
  calculation_method: string
  calculation_base?: string | null
  default_amount?: Decimal | null
  default_percentage?: Decimal | null
  calculation_config?: SalaryComponent["calculationConfig"]
  frequency: string
  statutory_scheme_code?: string | null
  include_in_gross: boolean
  include_in_paye: boolean
  include_in_pension: boolean
  include_in_sdl: boolean
  include_in_wcf: boolean
  include_in_consolidated_salary?: boolean
  allow_employee_override: boolean
  prorate: boolean
  show_on_payslip: boolean
  statutory_treatment_note?: string | null
  display_order?: number
  description?: string | null
}

/* ---------- Step 5: Grades ---------- */

export type SalaryGrade = Versioned & {
  id: Id
  code: string
  name: string
  currency: string
  minimumAmount: Decimal
  midpointAmount: Decimal
  maximumAmount: Decimal
  sortOrder: number
  status: "ACTIVE" | "INACTIVE"
  description: string | null
  steps?: Decimal[]
  progressionMonths?: number | null
  versionNumber?: number
  effectiveFrom?: IsoDate
}

export type SaveSalaryGradeInput = {
  expected_version?: number
  code: string
  name: string
  currency?: string
  minimum_amount: Decimal
  midpoint_amount: Decimal
  maximum_amount: Decimal
  sort_order?: number
  description?: string | null
  steps?: Decimal[]
  progression_months?: number | null
  effective_from?: IsoDate
  reason?: string
}

export type GradeChange = {
  id: Id | null
  effectiveFrom: IsoDate
  state: "PENDING" | "APPROVED" | "REJECTED"
  reason: string | null
  reviewerNote: string | null
}
export type GradeRevision = GradeChange & {
  versionNumber: number
  band: Pick<SalaryGrade, "name" | "currency" | "minimumAmount" | "midpointAmount" | "maximumAmount" | "sortOrder" |
    "description" | "status" | "steps" | "progressionMonths">
}
export type GradeMapping = GradeChange & { gradeId: Id | null }
export type GradeTarget = "positions" | "employment-grades"
export type GradeImpact = {
  affectedCount: number
  structures: string[]
  requiresReview: boolean
  employees: {
    employeeId: Id; employeeNumber: string; date: IsoDate; problem: string | null
    issues?: { date: IsoDate; problem: string }[]
  }[]
}
export type GradeMappingInput = {
  salary_grade_id: Id | null
  effective_from: IsoDate
  reason?: string
}
export type GradeReviewInput = { approve: boolean; acknowledge_impact?: boolean; reason?: string }
export type SalaryProgression = {
  employeeId: Id; employeeNumber: string; gradeCode: string; currentStep: number; nextStep: number
  amount: Decimal; currency: string; dueDate: IsoDate; effectiveFrom: IsoDate
  movementId: Id | null; movementStatus: string | null; canRetry: boolean; problem: string | null
}

/* ---------- Step 6: Structures ---------- */

export type SalaryStructureStatus = "DRAFT" | "PENDING_APPROVAL" | "ACTIVE" | "RETIRED" | "REJECTED"

export type SalaryStructureLine = {
  id: Id
  componentId: Id
  calculationMethod: SalaryComponent["calculationMethod"]
  calculationBase: SalaryComponent["calculationBase"]
  amount: Decimal | null
  percentage: Decimal | null
  applicability: "ALWAYS" | "IF_APPLICABLE"
  applicableEmploymentType: string | null
  displayOrder: number
  component: SalaryComponent
}

export type SalaryStructure = Versioned & {
  id: Id
  code: string
  name: string
  versionNumber: number
  status: SalaryStructureStatus
  salaryGradeId: Id | null
  salaryGrade: SalaryGrade | null
  targetEmployees: string | null
  eligibleEmploymentType: string | null
  eligiblePositionId: Id | null
  frequency: string
  currency: string
  minimumBasic: Decimal | null
  maximumBasic: Decimal | null
  effectiveFrom: IsoDate
  effectiveTo: IsoDate | null
  description: string | null
  changeReason: string | null
  createdByCompanyUserId: Id | null
  submittedByCompanyUserId: Id | null
  submittedAt: Timestamp | null
  approvedByCompanyUserId: Id | null
  approvedAt: Timestamp | null
  rejectionReason: string | null
}

export type SalaryStructureSummary = SalaryStructure & {
  component_count: number
  is_current: boolean
}

export type SalaryStructureDetail = SalaryStructure & {
  can_approve: boolean
  lines: SalaryStructureLine[]
  versions: Array<{
    id: Id
    versionNumber: number
    status: SalaryStructureStatus
    effectiveFrom: IsoDate
    effectiveTo: IsoDate | null
    changeReason: string | null
    approvedAt: Timestamp | null
  }>
  employee_count: number
}

export type SalaryBreakdownItem = {
  component_code: string
  component_name: string
  category: string
  calculation: string
  amount: Decimal
  show_on_payslip?: boolean
  [key: string]: unknown
}

export type SalaryStructurePreview = {
  basic_salary: Decimal
  as_of: IsoDate
  structure_version_number?: number
  note?: string
  earnings: SalaryBreakdownItem[]
  deductions: SalaryBreakdownItem[]
  employer_contributions: SalaryBreakdownItem[]
  /** Components calculated each period (overtime, bonus…), listed without an amount. */
  period_items: Array<{ component_code: string; component_name: string; calculation: string }>
  /** Codes of components left out (e.g. not applicable). */
  excluded_components: string[]
  statutory_skipped: Array<{ scheme_code: string; reason: string }>
  warnings: string[]
  gross_pay: Decimal
  taxable_income: Decimal
  total_deductions: Decimal
  net_pay: Decimal
  total_employer_contributions: Decimal
  employer_cost: Decimal
}

export type SalaryStructureLineInput = {
  component_code: string
  calculation_method?: string
  calculation_base?: string | null
  amount?: Decimal | null
  percentage?: Decimal | null
  applicability?: "ALWAYS" | "IF_APPLICABLE"
  applicable_employment_type?: string | null
  display_order?: number
}

export type SaveSalaryStructureInput = {
  expected_version?: number
  code: string
  name: string
  salary_grade_code?: string | null
  target_employees?: string | null
  eligible_employment_type?: string | null
  eligible_position_id?: Id | null
  frequency: string
  currency?: string
  minimum_basic?: Decimal | null
  maximum_basic?: Decimal | null
  effective_from: IsoDate
  description?: string | null
  change_reason?: string | null
  lines: SalaryStructureLineInput[]
}

/* ---------- Step 7: Policies ---------- */

export type PayrollPolicyDefinition = {
  key: string
  label: string
  description: string
  treatments: Array<{ value: string; label: string }>
  defaultTreatment: string
  parameters?: Array<{
    key: string
    label: string
    type: "number"
    min?: number
    max?: number
    default: number
  }>
}

export type PayrollPolicy = Versioned & {
  id: Id
  policyKey: string
  treatment: string
  parameters: Record<string, unknown> | null
  notes: string | null
  effectiveFrom: IsoDate
  isActive: boolean
}

export type PayrollPolicyEntry = {
  definition: PayrollPolicyDefinition
  policy: PayrollPolicy | null
}

export type SavePayrollPolicyInput = {
  expected_version?: number
  treatment: string
  parameters?: Record<string, unknown>
  notes?: string | null
  effective_from: IsoDate
  is_active?: boolean
}

/* ---------- Step 8: Accounting & approvals ---------- */

export const GL_ACCOUNT_TYPES = ["EXPENSE", "LIABILITY", "ASSET", "BANK", "EQUITY"] as const

export type GlAccount = Versioned & {
  id: Id
  code: string
  name: string
  accountType: string
  status: "ACTIVE" | "INACTIVE"
}

export type SaveGlAccountInput = {
  expected_version?: number
  code: string
  name: string
  account_type: string
  is_active?: boolean
}

export type AccountingMapping = Versioned & {
  id: Id
  postingEvent: "COMPONENT" | "NET_SALARY_PAYMENT" | "RECOVERY_RECEIPT"
  componentId: Id | null
  debitAccountId: Id
  creditAccountId: Id
  component: SalaryComponent | null
  debitAccount: GlAccount
  creditAccount: GlAccount
}

export type AccountingMappingsResponse = {
  mappings: AccountingMapping[]
  unmapped_components: Array<Pick<SalaryComponent, "id" | "code" | "name" | "category"> & Record<string, unknown>>
  net_salary_payment_mapped: boolean
}

export type AccountingMappingInput = {
  posting_event: AccountingMapping["postingEvent"]
  component_code?: string | null
  debit_account_code: string
  credit_account_code: string
}

export type ApprovalWorkflowType = "EMPLOYEE_ENROLLMENT" | "PAYROLL_RUN" | "ARREARS" | "RECOVERY"

export type ApprovalLevel = {
  id: Id
  level_order: number
  name: string
  responsibility: string | null
  approver_type: "ROLE" | "USER"
  role_id: Id | null
  company_user_id: Id | null
}

export type ApprovalWorkflow = Versioned & {
  id: Id
  workflowType: ApprovalWorkflowType
  name: string
  isActive: boolean
  levels: ApprovalLevel[]
}

export type ApproverOptions = {
  roles: Array<{ id: Id; name: string; display_name?: string; displayName?: string; can_review_run?: boolean; can_approve_run?: boolean; [key: string]: unknown }>
  users: Array<{ id: Id; name: string; email?: string | null; can_review_run?: boolean; can_approve_run?: boolean; can_prepare_run?: boolean; can_prepare_enrollment?: boolean }>
}

export type SaveApprovalWorkflowInput = {
  expected_version?: number
  name: string
  is_active: boolean
  levels: Array<{
    name: string
    responsibility?: string | null
    approver_type: "ROLE" | "USER"
    role_id?: Id | null
    company_user_id?: Id | null
  }>
}

/* ---------- Requests ---------- */

const get = <T,>(token: string, path: string) => adminRequest<T>(`${BASE}${path}`, { token })
const send = <T,>(token: string, method: "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown) =>
  adminRequest<T>(`${BASE}${path}`, { token, method, body })

export const payrollSetupApi = {
  status: (token: string, targetDate?: IsoDate) =>
    get<PayrollSetupStatus>(token, `/status${targetDate ? `?target_date=${encodeURIComponent(targetDate)}` : ""}`),
  audit: (token: string, query: { entity_type?: string; entity_id?: string; limit?: number } = {}) => {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== "") params.set(key, String(value))
    const suffix = params.toString()
    return get<AuditEntry[]>(token, `/audit${suffix ? `?${suffix}` : ""}`)
  },

  getSettings: (token: string) => get<PayrollSettingsResponse>(token, "/settings"),
  saveSettings: (token: string, body: SavePayrollSettingsInput) => send<PayrollSettings>(token, "PUT", "/settings", body),
  activateSettings: (token: string) => send<PayrollSettings>(token, "POST", "/settings/activate"),

  listCalendars: (token: string) => get<PayrollCalendar[]>(token, "/calendars"),
  createCalendar: (token: string, body: CreatePayrollCalendarInput) => send<PayrollCalendar>(token, "POST", "/calendars", body),
  updateCalendar: (token: string, id: Id, body: UpdatePayrollCalendarInput) =>
    send<PayrollCalendar>(token, "PATCH", `/calendars/${id}`, body),
  deleteCalendar: (token: string, id: Id) => send<unknown>(token, "DELETE", `/calendars/${id}`),
  activateCalendar: (token: string, id: Id) => send<PayrollCalendar>(token, "POST", `/calendars/${id}/activate`),
  extendCalendar: (token: string, id: Id, body: { end_date: IsoDate; expected_version: number; payment_day?: number; cutoff_day?: number }) =>
    send<PayrollCalendar>(token, "POST", `/calendars/${id}/extend`, body),
  closeCalendar: (token: string, id: Id) => send<PayrollCalendar>(token, "POST", `/calendars/${id}/close`),
  listPeriods: (token: string, calendarId: Id) => get<PayrollPeriod[]>(token, `/calendars/${calendarId}/periods`),
  recalculateCalendarDates: (token: string, id: Id, expected_version: number) =>
    send<{ updated: number }>(token, "POST", `/calendars/${id}/recalculate-dates`, { expected_version }),
  updatePeriodDates: (token: string, calendarId: Id, periodId: Id, body: UpdatePayrollPeriodDatesInput) =>
    send<PayrollPeriod>(token, "PATCH", `/calendars/${calendarId}/periods/${periodId}/dates`, body),

  listSchemes: (token: string, asOf?: IsoDate) =>
    get<StatutoryScheme[]>(token, `/statutory/schemes${asOf ? `?as_of=${encodeURIComponent(asOf)}` : ""}`),
  createScheme: (token: string, body: CreateStatutorySchemeInput) => send<StatutoryScheme>(token, "POST", "/statutory/schemes", body),
  addZanzibarDrafts: (token: string) => send<{ created: string[] }>(token, "POST", "/statutory/presets/zanzibar", {}),
  updateScheme: (token: string, id: Id, body: UpdateStatutorySchemeInput) =>
    send<StatutoryScheme>(token, "PATCH", `/statutory/schemes/${id}`, body),
  deleteScheme: (token: string, id: Id) => send<unknown>(token, "DELETE", `/statutory/schemes/${id}`),
  createVersion: (token: string, schemeId: Id, body: SaveStatutoryVersionInput) =>
    send<StatutorySchemeVersion>(token, "POST", `/statutory/schemes/${schemeId}/versions`, body),
  updateVersion: (token: string, id: Id, body: SaveStatutoryVersionInput) =>
    send<StatutorySchemeVersion>(token, "PUT", `/statutory/versions/${id}`, body),
  deleteVersion: (token: string, id: Id) => send<unknown>(token, "DELETE", `/statutory/versions/${id}`),
  submitVersion: (token: string, id: Id) => send<StatutorySchemeVersion>(token, "POST", `/statutory/versions/${id}/submit`),
  withdrawVersion: (token: string, id: Id, expectedVersion?: number) =>
    send<StatutorySchemeVersion>(
      token,
      "POST",
      `/statutory/versions/${id}/withdraw`,
      expectedVersion === undefined ? {} : { expected_version: expectedVersion },
    ),
  approveVersion: (token: string, id: Id, body: { rates_verified: boolean; note?: string }) =>
    send<StatutorySchemeVersion>(token, "POST", `/statutory/versions/${id}/approve`, body),
  rejectVersion: (token: string, id: Id, reason: string) =>
    send<StatutorySchemeVersion>(token, "POST", `/statutory/versions/${id}/reject`, { reason }),
  previewStatutory: (token: string, body: StatutoryPreviewInput) =>
    send<StatutoryPreview>(token, "POST", "/statutory/preview", body),

  listComponents: (token: string) => get<SalaryComponent[]>(token, "/components"),
  earningLeaveTypes: (token: string) => get<Array<{ code: string; name: string }>>(token, "/components/leave-types"),
  createComponent: (token: string, body: SaveSalaryComponentInput) => send<SalaryComponent>(token, "POST", "/components", body),
  updateComponent: (token: string, id: Id, body: SaveSalaryComponentInput) =>
    send<SalaryComponent>(token, "PUT", `/components/${id}`, body),
  earningRules: (token: string, id: Id) => get<EarningRule[]>(token, `/components/${id}/rules`),
  reviewEarningRule: (token: string, id: Id, ruleId: number, decision: "approve" | "reject") =>
    send<EarningRule>(token, "POST", `/components/${id}/rules/${ruleId}/${decision}`),
  activateComponent: (token: string, id: Id) => send<SalaryComponent>(token, "POST", `/components/${id}/activate`),
  deactivateComponent: (token: string, id: Id) => send<SalaryComponent>(token, "POST", `/components/${id}/deactivate`),

  listGrades: (token: string, asOf?: IsoDate) =>
    get<SalaryGrade[]>(token, `/grades${asOf ? `?target_date=${encodeURIComponent(asOf)}` : ""}`),
  listPositionGrades: (token: string) => get<PositionGradeAssignment[]>(token, "/grades/positions"),
  gradeTargets: (token: string, type: GradeTarget) => get<PositionGradeAssignment[]>(token, `/grades/${type}`),
  mapGrade: (token: string, type: GradeTarget, id: Id, body: GradeMappingInput & { expected_updated_at?: string }) =>
    send<GradeMapping>(token, "PUT", `/grades/${type}/${id}`, body),
  gradeMappingImpact: (token: string, type: GradeTarget, id: Id, body: GradeMappingInput) =>
    send<GradeImpact>(token, "POST", `/grades/${type}/${id}/impact`, body),
  gradeVersions: (token: string, id: Id) => get<GradeRevision[]>(token, `/grades/${id}/versions`),
  gradeImpact: (token: string, id: Id, body: SaveSalaryGradeInput) =>
    send<GradeImpact>(token, "POST", `/grades/${id}/impact`, body),
  reviewGrade: (token: string, id: Id, body: GradeReviewInput) =>
    send<GradeRevision>(token, "POST", `/grades/versions/${id}/review`, body),
  reviewGradeMapping: (token: string, id: Id, body: GradeReviewInput) =>
    send<GradeMapping>(token, "POST", `/grades/mappings/${id}/review`, body),
  salaryProgressions: (token: string, date: IsoDate) =>
    adminRequest<SalaryProgression[]>(`/api/employee-movements/salary-progressions?target_date=${encodeURIComponent(date)}`, { token }),
  prepareSalaryProgression: (token: string, employeeId: Id, date: IsoDate, retry = false) =>
    adminRequest<{ id: Id }>(`/api/employee-movements/salary-progressions/${employeeId}`, {
      token, method: "POST", body: { target_date: date, ...(retry && { retry: true }) },
    }),
  createGrade: (token: string, body: SaveSalaryGradeInput) => send<SalaryGrade>(token, "POST", "/grades", body),
  updateGrade: (token: string, id: Id, body: SaveSalaryGradeInput) => send<GradeRevision>(token, "PUT", `/grades/${id}`, body),
  activateGrade: (token: string, id: Id) => send<SalaryGrade>(token, "POST", `/grades/${id}/activate`),
  deactivateGrade: (token: string, id: Id) => send<SalaryGrade>(token, "POST", `/grades/${id}/deactivate`),

  listStructures: (token: string, versions: "latest" | "all" = "latest") =>
    get<SalaryStructureSummary[]>(token, `/salary-structures?versions=${versions}`),
  getStructure: (token: string, id: Id) => get<SalaryStructureDetail>(token, `/salary-structures/${id}`),
  previewStructure: (token: string, id: Id, basic: Decimal, asOf?: IsoDate, employmentType?: string) => {
    const parameters = new URLSearchParams({ basic })
    if (asOf) parameters.set("as_of", asOf)
    if (employmentType) parameters.set("employment_type", employmentType)
    return get<SalaryStructurePreview>(token, `/salary-structures/${id}/preview?${parameters}`)
  },
  createStructure: (token: string, body: SaveSalaryStructureInput) =>
    send<SalaryStructure>(token, "POST", "/salary-structures", body),
  updateStructure: (token: string, id: Id, body: SaveSalaryStructureInput) =>
    send<SalaryStructure>(token, "PUT", `/salary-structures/${id}`, body),
  deleteStructure: (token: string, id: Id) => send<unknown>(token, "DELETE", `/salary-structures/${id}`),
  newStructureVersion: (token: string, id: Id, body: { effective_from: IsoDate; change_reason: string }) =>
    send<SalaryStructure>(token, "POST", `/salary-structures/${id}/versions`, body),
  submitStructure: (token: string, id: Id) => send<SalaryStructure>(token, "POST", `/salary-structures/${id}/submit`),
  withdrawStructure: (token: string, id: Id) => send<SalaryStructure>(token, "POST", `/salary-structures/${id}/withdraw`),
  approveStructure: (token: string, id: Id) => send<SalaryStructure>(token, "POST", `/salary-structures/${id}/approve`),
  rejectStructure: (token: string, id: Id, reason: string) =>
    send<SalaryStructure>(token, "POST", `/salary-structures/${id}/reject`, { reason }),
  structureRetirementImpact: (token: string, id: Id, date: IsoDate) =>
    get<{ last_active_date: IsoDate; affected_employee_ids: Id[]; employees_requiring_reassignment: Id[] }>(
      token, `/salary-structures/${id}/retirement-impact?last_active_date=${encodeURIComponent(date)}`,
    ),
  retireStructure: (token: string, id: Id, body: { last_active_date: IsoDate; reason?: string }) =>
    send<SalaryStructure>(token, "POST", `/salary-structures/${id}/retire`, body),

  listPolicies: (token: string) => get<PayrollPolicyEntry[]>(token, "/policies"),
  savePolicy: (token: string, key: string, body: SavePayrollPolicyInput) =>
    send<PayrollPolicy>(token, "PUT", `/policies/${encodeURIComponent(key)}`, body),

  listGlAccounts: (token: string) => get<GlAccount[]>(token, "/gl-accounts"),
  createGlAccount: (token: string, body: SaveGlAccountInput) => send<GlAccount>(token, "POST", "/gl-accounts", body),
  updateGlAccount: (token: string, id: Id, body: SaveGlAccountInput) => send<GlAccount>(token, "PUT", `/gl-accounts/${id}`, body),
  listMappings: (token: string) => get<AccountingMappingsResponse>(token, "/accounting-mappings"),
  saveMappings: (token: string, mappings: AccountingMappingInput[]) =>
    send<AccountingMappingsResponse>(token, "PUT", "/accounting-mappings", { mappings }),
  deleteMapping: (token: string, id: Id) => send<unknown>(token, "DELETE", `/accounting-mappings/${id}`),

  approverOptions: (token: string) => get<ApproverOptions>(token, "/approval-workflows/approver-options"),
  getWorkflow: (token: string, type: ApprovalWorkflowType) => get<ApprovalWorkflow | null>(token, `/approval-workflows/${type}`),
  saveWorkflow: (token: string, type: ApprovalWorkflowType, body: SaveApprovalWorkflowInput) =>
    send<ApprovalWorkflow>(token, "PUT", `/approval-workflows/${type}`, body),
}

export type PositionGradeAssignment = {
  id: Id
  code: string | null
  name: string
  salaryGradeId: Id | null
  updatedAt: string
  pending?: GradeMapping | null
  history?: GradeMapping[]
}
