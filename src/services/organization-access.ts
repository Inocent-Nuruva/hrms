import { z } from "zod"
import { apiDownload, apiRequest } from "@/services/api"

const organizationSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  canManageAppointments: z.boolean(),
  canUseCentralHr: z.boolean().default(false),
  canViewWorkforceReport: z.boolean().default(false),
})

const companySchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  slug: z.string(),
  canEnter: z.boolean(),
})

export type AuthorizedOrganization = z.infer<typeof organizationSchema>
export type OrganizationCompany = z.infer<typeof companySchema>

export function listAuthorizedOrganizations(token: string, signal?: AbortSignal) {
  return apiRequest("/api/organizations", z.array(organizationSchema), { token, signal })
}

export function listOrganizationCompanies(token: string, organizationId: number, signal?: AbortSignal) {
  return apiRequest(`/api/organizations/${organizationId}/companies`, z.array(companySchema), { token, signal })
}

const reportCompanySchema = companySchema.pick({ id: true, name: true })
const count = z.number().int().nonnegative()
const totalsSchema = z.object({
  closingHeadcount: count,
  joiners: count,
  completedExits: count,
  attendanceDays: count,
  presentDays: count,
  approvedLeaveRequests: count,
})
const workforceReportSchema = z.object({
  organization: reportCompanySchema,
  period: z.object({ from: z.iso.date(), to: z.iso.date() }),
  generatedAt: z.iso.datetime(),
  availableCompanies: z.array(reportCompanySchema),
  rows: z.array(
    reportCompanySchema.extend({ legalName: z.string(), canEnter: z.boolean() }).extend(totalsSchema.shape),
  ),
  totals: totalsSchema,
})

export type WorkforceReport = z.infer<typeof workforceReportSchema>
export type WorkforceFilters = { from: string; to: string; companyIds: number[] | null }
export type WorkforceExportFormat = "csv" | "xlsx" | "pdf"

const exportContentTypes: Record<WorkforceExportFormat, string> = {
  csv: "text/csv",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
}

function reportQuery({ from, to, companyIds }: WorkforceFilters) {
  const query = new URLSearchParams({ date_from: from, date_to: to })
  if (companyIds?.length) query.set("company_ids", companyIds.join(","))
  return query.toString()
}

export function getOrganizationWorkforceReport(
  token: string, organizationId: number, filters: WorkforceFilters, signal?: AbortSignal,
) {
  return apiRequest(
    `/api/organizations/${organizationId}/workforce-report?${reportQuery(filters)}`,
    workforceReportSchema,
    { token, signal },
  )
}

export function downloadOrganizationWorkforceReport(
  token: string, report: WorkforceReport, format: WorkforceExportFormat, signal?: AbortSignal,
) {
  const { organization, period, rows } = report
  if (!rows.length) throw new Error("Select companies before exporting the report.")
  const query = reportQuery({ ...period, companyIds: rows.map(({ id }) => id) })
  return apiDownload(
    `/api/organizations/${organization.id}/workforce-report/export/${format}?${query}`,
    exportContentTypes[format],
    { token, signal },
  )
}
