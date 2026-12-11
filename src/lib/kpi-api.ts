import { adminRequest } from "@/lib/admin-api"

export type KpiDefinitionForm = {
  code: string; name: string; description?: string; category: string; strategicObjective?: string;
  measurementType: string; measurementUnit?: string; direction: string; frequency: string; activityAggregation?: "manual" | "sum" | "ratio"; ownerEmployeeId?: number; preferredPeriodId?: number;
}
export type KpiDefinition = { id: number; code: string; status: string; createdBy?: number; createdAt?: string; currentVersion?: KpiVersion | null; draftVersion?: KpiVersion | null; versions?: KpiVersion[] }
export type KpiVersion = { id: number; version: number; name: string; description: string | null; category: string; strategicObjective: string | null; measurementType: string; measurementUnit: string | null; direction: string; frequency: string; activityAggregation?: "manual" | "sum" | "ratio"; publishedAt: string | null; ownerEmployeeId?: number | null; preferredPeriodId?: number | null }
export type KpiTemplate = KpiDefinitionForm & { id: number; status: string; departmentClassification: string | null }
export type KpiPeriod = { id: number; label: string; frequency: string; startDate: string; endDate: string; timezone: string | null }
export type KpiAssignment = { id: number; periodId: number; subjectType: string; subjectId: number; organizationSnapshot?: { departmentId?: number | null; branchId?: number | null; managerEmployeeId?: number | null; generation?: GeneratedKpiSource; assignmentProposal?: boolean; replacesAssignmentId?: number; replacementReason?: string }; status: string; managerEmployeeId: number | null; acknowledgedAt?: string | null; createdBy?: number; createdAt?: string; creatorName?: string; definitionVersion: KpiVersion; period: KpiPeriod; currentTarget: { revision: number; target: Record<string, unknown> } | null; targetHistory?: { revision: number; target: Record<string, unknown>; reason: string; changedAt: string }[] }
export type KpiProposal = KpiAssignment & {
  proposalRevision: number
  definitionCode?: string
  rejectionReason?: string
}
export type GeneratedKpiSource = { responsibility: string; deliverable: string; weight: string; positionId: number; trainingProgramCode?: string;
  operationalSource?: { type: "ATTENDANCE_HOURS" | "EXTERNAL_DAILY_METRIC"; providerCode?: string; metricCode?: string } }
type ProposalInput = KpiDefinitionForm & { periodId: number; target: Record<string, unknown> }
const root = "/api/hr/kpi"
export const kpiApi = {
  initiatives: (token: string) => adminRequest<Array<{ id: number; name: string; code: string; type: string }>>(`${root}/initiatives`, { token, dedupe: false }),
  definitions: (token: string, search = "", scope: "library" | "assignment" = "library") => adminRequest<KpiDefinition[]>(`${root}/definitions?search=${encodeURIComponent(search)}&scope=${scope}`, { token }),
  definition: (token: string, id: number) => adminRequest<KpiDefinition>(`${root}/definitions/${id}`, { token }),
  createDefinition: (token: string, body: KpiDefinitionForm) => adminRequest<KpiDefinition>(`${root}/definitions`, { token, method: "POST", body }),
  updateDefinition: (token: string, id: number, body: KpiDefinitionForm) => adminRequest<KpiDefinition>(`${root}/definitions/${id}/draft`, { token, method: "PATCH", body }),
  publishDefinition: (token: string, id: number) => adminRequest<KpiDefinition>(`${root}/definitions/${id}/publish`, { token, method: "POST" }),
  archiveDefinition: (token: string, id: number) => adminRequest<KpiDefinition>(`${root}/definitions/${id}`, { token, method: "DELETE" }),
  deleteUnassignedDefinition: (token: string, id: number) => adminRequest<{ deleted: boolean; id: number }>(`${root}/definitions/${id}/permanent`, { token, method: "DELETE" }),
  reviseDefinition: (token: string, id: number) => adminRequest<KpiVersion>(`${root}/definitions/${id}/revisions`, { token, method: "POST" }),
  templates: (token: string, search = "") => adminRequest<KpiTemplate[]>(`${root}/templates?search=${encodeURIComponent(search)}`, { token }),
  createTemplate: (token: string, body: KpiDefinitionForm & { departmentClassification?: string }) => adminRequest<KpiTemplate>(`${root}/templates`, { token, method: "POST", body }),
  updateTemplate: (token: string, id: number, body: KpiDefinitionForm & { departmentClassification?: string }) => adminRequest<KpiTemplate>(`${root}/templates/${id}`, { token, method: "PATCH", body }),
  publishTemplate: (token: string, id: number) => adminRequest<KpiTemplate>(`${root}/templates/${id}/publish`, { token, method: "POST" }),
  createFromTemplate: (token: string, id: number, code: string, preferredPeriodId?: number) => adminRequest<KpiDefinition>(`${root}/templates/${id}/definitions`, { token, method: "POST", body: { code, preferredPeriodId } }),
  periods: (token: string) => adminRequest<KpiPeriod[]>(`${root}/periods`, { token }),
  createPeriod: (token: string, body: { frequency: string; label: string; startDate: string; endDate: string; timezone: string }) => adminRequest<KpiPeriod>(`${root}/periods`, { token, method: "POST", body }),
  setPeriodTimezone: (token: string, id: number, timezone: string) => adminRequest<KpiPeriod>(`${root}/periods/${id}/timezone`, { token, method: "PATCH", body: { timezone } }),
  assignments: (token: string) => adminRequest<KpiAssignment[]>(`${root}/assignments`, { token }),
  createAssignment: (token: string, body: { definitionId: number; periodId: number; subjectType: string; subjectId: number; managerEmployeeId?: number; target: Record<string, unknown> }) => adminRequest<KpiAssignment>(`${root}/assignments`, { token, method: "POST", body }),
  createMyProposal: (token: string, body: ProposalInput) => adminRequest<KpiProposal>(`${root}/me/proposals`, { token, method: "POST", body }),
  reviseMyProposal: (token: string, id: number, resubmit: boolean, body: ProposalInput & { expectedRevision: number }) =>
    adminRequest<KpiProposal>(`${root}/me/proposals/${id}${resubmit ? "/resubmit" : ""}`, { token, method: resubmit ? "POST" : "PATCH", body }),
  withdrawMyProposal: (token: string, id: number, expectedRevision: number) =>
    adminRequest<{ id: number; status: string }>(`${root}/me/proposals/${id}/withdraw`, { token, method: "POST", body: { expectedRevision } }),
  proposals: (token: string) => adminRequest<(KpiProposal & { employeeName: string })[]>(`${root}/proposals`, { token }),
  approveProposal: (token: string, id: number, expectedRevision: number, target?: Record<string, unknown>) =>
    adminRequest<KpiProposal>(`${root}/proposals/${id}/approve`, { token, method: "POST", body: { expectedRevision, target } }),
  acknowledgeAssignment: (token: string, id: number) =>
    adminRequest<{ id: number; acknowledgedAt: string }>(`${root}/me/assignments/${id}/acknowledge`, { token, method: "POST" }),
  rejectProposal: (token: string, id: number, expectedRevision: number, reason: string) =>
    adminRequest<KpiProposal>(`${root}/proposals/${id}/reject`, { token, method: "POST", body: { expectedRevision, reason } }),
  assignment: (token: string, id: number) => adminRequest<KpiAssignment>(`${root}/assignments/${id}`, { token }),
  activityResultPreview: (token: string, assignmentId: number) => adminRequest<{ mode: "manual" | "sum" | "ratio"; available: boolean; value: number | null; unit?: string | null; numerator?: number; denominator?: number; sources: Array<{ id: number; title: string; activityDate: string; measurement: { value?: number; numerator?: number; denominator?: number } }>; excluded: Array<{ id: number; title: string; reason: string }>; reason: string | null }>(`${root}/me/assignments/${assignmentId}/activity-result-preview`, { token }),
  dailyWorkSummary: (token: string, id: number) => adminRequest<{ assignmentId: number; total: number; byReportStatus: Record<string, number>; recent: Array<{ id: number; title: string; reportId: number; activityDate: string; reportStatus: string }> }>(`${root}/assignments/${id}/daily-work-summary`, { token }),
  updateAssignment: (token: string, id: number, body: { status?: string; managerEmployeeId?: number }) => adminRequest<KpiAssignment>(`${root}/assignments/${id}`, { token, method: "PATCH", body }),
  reviseTarget: (token: string, id: number, target: Record<string, unknown>, reason: string) => adminRequest<KpiAssignment>(`${root}/assignments/${id}/targets`, { token, method: "POST", body: { target, reason } }),
  mine: (token: string) => adminRequest<(KpiAssignment & Partial<KpiProposal>)[]>(`${root}/me/assignments`, { token }),
}
