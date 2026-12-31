import { z } from "zod"
import { apiDownload, apiRequest } from "@/services/api"
import { organizationReportContentType, type OrganizationReportFormat } from "./organization-report-formats"

const company = z.object({
  id: z.number(), name: z.string(), slug: z.string(), payroll: z.boolean(),
  schedule_payroll: z.boolean(), schedule_workforce: z.boolean(), intake: z.boolean(),
})
const amounts = z.object({
  currency: z.string(), gross_pay: z.string(), deductions: z.string(), net_pay: z.string(),
  employer_cost: z.string(), cash_due: z.string(), confirmed_cash: z.string(),
})
const payroll = z.object({
  rows: z.array(amounts.extend({ company_id: z.number(), company_name: z.string(), period_start: z.string(), period_end: z.string() })),
  totals: z.array(amounts),
})
const kind = z.enum(["WORKFORCE", "PAYROLL"])
const frequency = z.enum(["DAILY", "WEEKLY", "MONTHLY"])
const schedule = z.object({
  id: z.number(), title: z.string(), report_kind: kind, company_ids: z.array(z.number()), active: z.boolean(),
  frequency, next_run_at: z.string(), timezone: z.string(), approval_reference: z.string(),
})
const delivery = z.object({
  id: z.number(), title: z.string(), report_kind: kind, company_ids: z.array(z.number()),
  period_from: z.string(), period_to: z.string(),
})
const preview = z.object({
  intake_id: z.string(), company_id: z.number(), company_name: z.string(), batch_id: z.string(),
  status: z.string(), rows: z.number(), ready_rows: z.number(), expires_at: z.string().nullable(),
})
const finance = z.object({
  organization_id: z.number(), name: z.string(), active: z.boolean(),
  approval_reference: z.string().nullable(), approved_at: z.string().nullable(),
})

export type PortfolioCompany = z.infer<typeof company>
export type GroupPayroll = z.infer<typeof payroll>
export type ReportSchedule = z.infer<typeof schedule>
export type ReportDelivery = z.infer<typeof delivery>
export type IntakePreview = z.infer<typeof preview>
export type FinanceApproval = z.infer<typeof finance>
export type ReportKind = z.infer<typeof kind>
export type ScheduleInput = Pick<ReportSchedule, "title" | "report_kind" | "company_ids" | "frequency" | "timezone" | "approval_reference"> & {
  execution_time: string
  recipient_emails: string[]
}

export function organizationPortfolioApi(organizationId: number, token: string) {
  const url = `/api/organizations/${organizationId}/portfolio`
  return {
    companies: (signal: AbortSignal) => apiRequest(url, z.array(company), { token, signal }),
    payroll: (query: URLSearchParams) => apiRequest(`${url}/payroll?${query}`, payroll, { token }),
    exportPayroll: (query: URLSearchParams, format: OrganizationReportFormat = "csv") => {
      const filters = new URLSearchParams(query)
      if (format !== "csv") filters.set("format", format)
      return apiDownload(`${url}/payroll/export?${filters}`, organizationReportContentType(format), { token })
    },
    schedules: (signal?: AbortSignal) => apiRequest(`${url}/schedules`, z.array(schedule), { token, signal }),
    deliveries: (signal?: AbortSignal) => apiRequest(`${url}/deliveries`, z.array(delivery), { token, signal }),
    createSchedule: (body: ScheduleInput) => apiRequest(`${url}/schedules`, schedule, { token, method: "POST", body }),
    pauseSchedule: (id: number) => apiRequest(`${url}/schedules/${id}/pause`, z.object({ id: z.number(), active: z.literal(false) }), { token, method: "POST" }),
    downloadDelivery: (id: number, format: OrganizationReportFormat = "csv") => apiDownload(
      `${url}/deliveries/${id}/download${format === "csv" ? "" : `?format=${format}`}`,
      organizationReportContentType(format), { token }
    ),
    imports: (signal?: AbortSignal) => apiRequest(`${url}/imports`, z.array(preview), { token, signal }),
    previewImport: (body: FormData, requestId: string) => apiRequest(`${url}/imports/preview`, z.object({ intake_id: z.string(), previews: z.array(preview) }), {
      method: "POST", token, body, headers: { "Idempotency-Key": requestId }, signal: AbortSignal.timeout(120_000),
    }),
  }
}

const financeUrl = "/api/organization-reporting/finance-approval"
export const getFinanceApproval = (token: string, signal: AbortSignal) => apiRequest(financeUrl, finance, { token, signal })
export const updateFinanceApproval = (token: string, active: boolean, approval_reference: string) =>
  apiRequest(financeUrl, finance, { token, method: "PUT", body: { active, approval_reference } })
