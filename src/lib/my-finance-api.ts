import { adminRequest, downloadAdminBlob, postAdminBlob } from "@/lib/admin-api"
import Decimal from "decimal.js"
import { z } from "zod"

const BASE = "/api/me/finance"

const Money = z.string().regex(/^-?\d+(?:\.\d{1,2})?$/)
const Currency = z.string().regex(/^[A-Z]{3}$/)
const Period = z.string().regex(/^\d{4}-(?:0[1-9]|1[0-2])$/)
const PaymentStatus = z.enum(["PAID", "PENDING", "FAILED"])
const LineCategory = z.enum([
  "BASIC", "ALLOWANCE", "BONUS", "OVERTIME", "ARREARS", "ADJUSTMENT", "OTHER_EARNING",
  "PAYE", "PENSION", "HEALTH_INSURANCE", "OTHER_STATUTORY", "LOAN", "SALARY_ADVANCE", "OTHER_DEDUCTION",
  "EMPLOYER_CONTRIBUTION", "NON_CASH_BENEFIT",
])
const SalaryLine = z.object({ category: LineCategory, code: z.string(), label: z.string(), amount: Money })
const PayrollProration = z.object({
  frequency: z.enum(["MONTHLY", "WEEKLY", "FORTNIGHTLY"]).optional(),
  method: z.enum(["CALENDAR_DAYS", "WORKING_DAYS", "FIXED_30_DAYS"]),
  periodStart: z.iso.date(),
  periodEnd: z.iso.date(),
  hireDate: z.iso.date().nullable(),
  payableFrom: z.iso.date(),
  payableTo: z.iso.date(),
  monthlyBasicSalary: Money,
  periodDays: z.number().int().positive(),
  eligibleDays: z.number().int().nonnegative(),
  divisor: z.number().int().positive(),
  percentage: Money,
})
const Payslip = z.object({
  id: z.number().int().positive(),
  reference: z.string(),
  period: Period,
  currency: Currency,
  basicSalary: Money,
  proration: PayrollProration.optional(),
  gradeVersions: z.array(z.object({
    code: z.string(),
    versionNumber: z.number().int().positive(),
    step: z.number().int().positive().nullable(),
    from: z.iso.date(),
    to: z.iso.date(),
  })).optional(),
  grossSalary: Money,
  netSalary: Money,
  wageAdjustment: z.object({
    hold: z.object({
      id: z.number().int(), amount: Money, reference: z.string(),
      releaseDueOn: z.iso.date().optional(), protectedArrears: Money.optional(),
    }).nullable(),
    releases: z.array(z.object({
      id: z.number().int(), holdId: z.number().int(), amount: Money, reference: z.string(),
      holdReference: z.string().optional(), originalPeriod: z.string().optional(),
    })),
    payable: Money,
  }).optional(),
  wagePayment: z.object({
    confirmedPayroll: Money,
    heldBalance: Money.nullable(),
    confirmedReleases: z.record(z.string(), Money),
  }).optional(),
  totalDeductions: Money,
  employerContributions: Money,
  lines: z.array(SalaryLine),
  paymentStatus: PaymentStatus,
  paymentDate: z.iso.date().nullable(),
  publishedAt: z.iso.datetime({ offset: true }),
  statementStart: z.iso.date().optional(),
  statementEnd: z.iso.date().optional(),
  scheduledPaymentDate: z.iso.date().optional(),
  releasedAt: z.iso.datetime({ offset: true }).optional(),
  issuanceRevision: z.number().int().positive().optional(),
  frozenPresentation: z.boolean().optional(),
  employeeDisplay: z.object({ name: z.string(), branch: z.string().nullable(), department: z.string().nullable() }).optional(),
  template: z.object({ title: z.string(), layout: z.enum(["DETAILED", "COMPACT"]), protectPdf: z.boolean(),
    footer: z.string().nullable().optional(), version: z.number().int().nonnegative() }).optional(),
  ytd: z.array(z.object({ basis: z.enum(["CALENDAR", "FINANCIAL"]), from: z.iso.date(), through: z.iso.date(),
    statements: z.number().int().nonnegative(), openingEntries: z.number().int().nonnegative().optional(),
    gross: Money, taxable: Money.nullable(), paye: Money, employeeContributions: Money, net: Money })).optional(),
})
const Estimate = Payslip.pick({ period: true, currency: true, basicSalary: true, lines: true }).extend({
  grossSalary: Money.nullable(),
  netSalary: Money.nullable(),
  totalDeductions: Money.nullable(),
  employerContributions: Money.nullable(),
})
const Overview = z.object({ month: Period, payslip: Payslip.nullable(), estimate: Estimate.nullable() })
const Year = z.number().int().min(1900).max(2199)
const History = z.object({
  year: Year,
  statements: z.array(Payslip),
  opening: z.array(z.object({ currency: Currency, entries: z.number().int().positive(), gross: Money,
    net: Money, deductions: Money, employerContributions: Money })).optional(),
  totals: z.array(z.object({ currency: Currency, gross: Money.nullable(), net: Money.nullable(),
    deductions: Money.nullable(), employer_contributions: Money.nullable(), openingEntries: z.number(),
    partialOpening: z.boolean() })).optional(),
  adjustments: z.array(z.object({ effectiveFrom: z.iso.date(), basicSalary: Money, currency: Currency })),
})
const PayslipPage = z.object({
  items: z.array(Payslip), page: z.number().int().positive(), limit: z.number().int().positive(), total: z.number().int().nonnegative(),
})

export type FinanceSalaryLineCategory = z.output<typeof LineCategory>
export type FinanceSalaryLine = z.output<typeof SalaryLine>
export type FinancePaymentStatus = z.output<typeof PaymentStatus>
export type FinancePayslip = z.output<typeof Payslip>
export type FinancePayrollProration = z.output<typeof PayrollProration>
export type FinancePayrollEstimate = z.output<typeof Estimate>
export type FinancePayrollOverview = z.output<typeof Overview>
export type FinancePayrollHistory = z.output<typeof History>
export type FinancePayslipPage = z.output<typeof PayslipPage>

export type FinancePayslipQuery = {
  year?: number
  month?: number
  from?: string
  to?: string
  payment_status?: FinancePaymentStatus
  search?: string
  page?: number
  limit?: number
}

function queryString(query: Record<string, string | number | undefined>) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") params.set(key, String(value))
  }
  return params.size ? `?${params}` : ""
}

export const myFinanceApi = {
  overview: (token: string, signal?: AbortSignal) =>
    adminRequest(`${BASE}/payroll/overview`, Overview, { token, signal }),
  listPayslips: (token: string, query: FinancePayslipQuery = {}, signal?: AbortSignal) =>
    adminRequest(`${BASE}/payslips${queryString(query)}`, PayslipPage, { token, signal }),
  getPayslip: (token: string, id: number, signal?: AbortSignal) =>
    adminRequest(`${BASE}/payslips/${id}`, Payslip, { token, signal }),
  downloadPayslip: (token: string, id: number, password?: string) => password
    ? postAdminBlob(`${BASE}/payslips/${id}/download`, token, { password }, `payslip-${id}.pdf`)
    : downloadAdminBlob(`${BASE}/payslips/${id}/download`, token, `payslip-${id}.pdf`),
  resetPayslipPassword: (token: string) => adminRequest(`${BASE}/payslips/pdf-password/reset`,
    z.object({ password: z.string() }), { token, method: "POST", body: {} }),
  history: (token: string, year: number, signal?: AbortSignal, basis?: "calendar" | "financial") =>
    adminRequest(`${BASE}/payroll/history${queryString({ year, basis })}`, History.extend({ from: z.string().optional(), to: z.string().optional() }), { token, signal }),
}

const integerFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 })
const decimalSeparator = new Intl.NumberFormat(undefined).formatToParts(1.1).find(({ type }) => type === "decimal")?.value ?? "."
const minus = integerFormat.formatToParts(-1).find(({ type }) => type === "minusSign")?.value ?? "-"
const digits = Array.from({ length: 10 }, (_, digit) => integerFormat.format(digit))
const periodFormat = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric", timeZone: "UTC" })
const dateFormat = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })

export function formatFinanceMoney(amount: string | number | null | undefined, currency: string) {
  if (amount === null || amount === undefined || !/^-?\d+(?:\.\d+)?$/.test(String(amount))) return "—"
  const value = new Decimal(amount).toFixed(2)
  const [whole, fraction] = value.split(".")
  const negative = whole.startsWith("-")
  const formattedWhole = integerFormat.format(BigInt(negative ? whole.slice(1) : whole))
  const formattedFraction = [...fraction].map((digit) => digits[Number(digit)]).join("")
  return `${currency} ${negative ? minus : ""}${formattedWhole}${decimalSeparator}${formattedFraction}`
}

export function formatFinancePeriod(period: string) {
  const date = new Date(`${period}-01T00:00:00Z`)
  return Number.isNaN(date.getTime()) ? period : periodFormat.format(date)
}

export function formatPayslipPeriod(payslip: Pick<FinancePayslip, "period" | "proration" | "statementStart" | "statementEnd">) {
  const proration = payslip.proration
  return proration?.frequency === "WEEKLY" || proration?.frequency === "FORTNIGHTLY"
    ? `${formatFinanceDate(payslip.statementStart ?? proration.periodStart)} – ${formatFinanceDate(payslip.statementEnd ?? proration.periodEnd)}`
    : formatFinancePeriod(payslip.period)
}

export function formatFinanceDate(value: string | null) {
  if (!value) return "—"
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? "—" : dateFormat.format(date)
}

export const FINANCE_EARNING_CATEGORIES = new Set<FinanceSalaryLineCategory>([
  "BASIC", "ALLOWANCE", "BONUS", "OVERTIME", "ARREARS", "ADJUSTMENT", "OTHER_EARNING",
])
