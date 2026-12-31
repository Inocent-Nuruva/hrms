import { z } from "zod"
import { apiDownload, apiRequest } from "@/services/api"
import { organizationReportContentType, type OrganizationReportFormat } from "./organization-report-formats"

const id = z.number().int().positive()
const area = z.enum(["kpi", "recruitment", "training", "recognition"])
const overview = z.object({
  name: z.string(),
  companies: z.array(z.object({ id, name: z.string(), canEnter: z.boolean() })),
  visibility: z.array(z.object({ area, companyIds: z.array(id) })),
  counts: z.array(
    z.object({
      companyId: id,
      area,
      status: z.string(),
      count: z.number().int().nonnegative(),
    })
  ),
})
const employee = z.object({
  id,
  companyId: id,
  employeeNo: z.string(),
  name: z.string(),
  status: z.string(),
  branch: z.string().nullable(),
  department: z.string().nullable(),
  position: z.string().nullable(),
})
const approval = z.object({
  id,
  companyId: id,
  area: z.enum([
    "leave",
    "onboarding",
    "offboarding",
    "training",
    "kpi",
    "recruitment",
    "recognition",
  ]),
  reference: z.string(),
  kind: z.string(),
  priority: z.string(),
  dueAt: z.iso.datetime().nullable(),
})
const page = <T extends z.ZodType>(row: T) =>
  z.object({ rows: z.array(row), page: id, hasMore: z.boolean() })
const template = z.object({
  id,
  area,
  code: z.string(),
  version: id,
  title: z.string(),
  content: z.string(),
  approval_reference: z.string(),
})
const adoption = template.extend({
  revision: id,
  title_override: z.string().nullable(),
  content_override: z.string().nullable(),
})
const catalog = z.object({
  templates: z.array(template),
  adoptions: z.array(adoption),
  canAdopt: z.array(area),
})
const reportRecord = z.object({
  id, companyId: id, company: z.string(), title: z.string(),
  status: z.string(), createdOn: z.iso.date(),
})

export type CentralHrArea = z.infer<typeof area>
export type CentralHrOverview = z.infer<typeof overview>
export type CentralHrEmployee = z.infer<typeof employee>
export type CentralHrApproval = z.infer<typeof approval>
export type HrTemplate = z.infer<typeof template>
export type HrTemplateAdoption = z.infer<typeof adoption>
export type HrTemplateCatalog = z.infer<typeof catalog>

export const centralHrAreaLabels: Record<CentralHrArea, string> = {
  kpi: "KPIs",
  recruitment: "Recruitment",
  training: "Training",
  recognition: "Recognition",
}

export function centralHrApi(organizationId: number, token: string) {
  const base = `/api/organizations/${organizationId}`
  function query(companyId?: number, currentPage?: number, search?: string) {
    const params = new URLSearchParams()
    if (companyId) params.set("company_id", String(companyId))
    if (currentPage) params.set("page", String(currentPage))
    if (search) params.set("search", search)
    return params.size ? `?${params}` : ""
  }

  return {
    report: (filters: URLSearchParams, signal: AbortSignal) =>
      apiRequest(`${base}/central-hr/report?${filters}`, page(reportRecord), { token, signal }),
    exportReport: (filters: URLSearchParams, format: OrganizationReportFormat, signal: AbortSignal) => {
      const params = new URLSearchParams(filters)
      params.set("format", format)
      return apiDownload(`${base}/central-hr/report/export?${params}`, organizationReportContentType(format), { token, signal })
    },
    overview: (signal: AbortSignal) =>
      apiRequest(`${base}/central-hr`, overview, { token, signal }),
    employees: (
      companyId: number | undefined,
      currentPage: number,
      search: string,
      signal: AbortSignal
    ) =>
      apiRequest(
        `${base}/central-hr/employees${query(companyId, currentPage, search)}`,
        page(employee),
        { token, signal }
      ),
    approvals: (
      companyId: number | undefined,
      currentPage: number,
      signal: AbortSignal
    ) =>
      apiRequest(
        `${base}/central-hr/approvals${query(companyId, currentPage)}`,
        page(approval),
        { token, signal }
      ),
    catalog: (companyId: number | undefined, signal: AbortSignal) =>
      apiRequest(`${base}/central-hr/templates${query(companyId)}`, catalog, {
        token,
        signal,
      }),
    templates: (signal: AbortSignal) =>
      apiRequest(`${base}/hr-templates`, z.array(template), { token, signal }),
    publish: (body: Omit<HrTemplate, "id" | "version">, signal: AbortSignal) =>
      apiRequest(`${base}/hr-templates`, template, {
        method: "POST",
        token,
        signal,
        body,
      }),
    adopt: (
      companyId: number,
      body: {
        version_id: number
        revision: number
        approval_reference: string
        title_override?: string
        content_override?: string
      },
      signal: AbortSignal
    ) =>
      apiRequest(
        `${base}/central-hr/companies/${companyId}/templates`,
        z.object({ version_id: id, revision: id }),
        { method: "PUT", token, signal, body }
      ),
  }
}
