import { adminRequest, buildUrl, type NotificationChannel, type NotificationPriority } from "@/lib/admin-api"

const base = "/api/notifications/automation"

export type AutomationEvent = {
  code: string
  name: string
  module: string
  allowedAudiences: string[]
}

export type AutomationConfig = {
  slots: { offsetMinutes: number; audience?: string }[]
  channels: NotificationChannel[]
  fallbackChannel?: "EMAIL" | "SMS"
  useCompanySmtp?: boolean
  audience: string
  priority?: NotificationPriority
  companyMemberIds?: number[]
  deliveryTime?: string
  calendar?: "CALENDAR" | "WORKING"
  workingDays?: number[]
  repeatEveryMinutes?: number
  maximumOccurrences?: number
  slaMinutes?: number
  catchUpMinutes?: number
  effectiveFrom?: string
  effectiveUntil?: string
  templateCode?: string
  birthdayVisibilityEnabled?: boolean
  allowPeerBirthdayGreetings?: boolean
  birthdayVisibility?: string
  acceptGroupBirthdays?: boolean
  acceptGroupBirthdayVisibility?: boolean
  leapDay?: "FEB_28" | "MAR_01" | "LEAP_YEARS_ONLY"
}

export type AutomationPolicy = {
  event_code: string
  version: number
  enabled: boolean
  settings: AutomationConfig
  updated_at: string
  inherited_group_key?: string | null
}

export type AutomationPreferences = {
  allowedChannels?: NotificationChannel[]
  birthdayGreetings?: boolean
  birthdayPublication?: boolean
  birthdayAnnouncements?: boolean
  language?: "en" | "sw"
  quietFrom?: string | null
  quietTo?: string | null
}

export type OccurrenceHistory = {
  occurrence_id: number
  event_code: string
  scheduled_at: string
  state: string
  channel: NotificationChannel | null
  delivery_status: string | null
  attempt_count: number | null
}

export type Birthday = { name: string; day: number; month: number; greetingId?: number }
type CompanySummary = { company_id: number; name: string; group_key: string; generated: number; accepted: number; delivered: number; needs_attention: number }
type BirthdayRegister = { employees: { name: string; department: string; month_day: string; upcoming: string | null }[];
  departments: { id: number | null; department: string; count: number }[] }

export type NotificationReport = {
  rows: {
    notification_id: number | null
    occurrence_id: number | null
    recorded_at: string
    event: string
    channel: string | null
    status: string
    attempts: number | null
    provider: string | null
    sms_segments: number | null
    sms_estimated_cost?: string | null
    sms_cost_currency?: string | null
  }[]
  summary: Record<string, number>
  smsCosts?: { currency: string; estimated: string; messages: number }[]
}

export const notificationAutomationApi = {
  events: (token: string) => adminRequest<AutomationEvent[]>(base + "/events", { token }),
  policies: (token: string) => adminRequest<AutomationPolicy[]>(base + "/policies", { token }),
  update: (token: string, event: string, body: AutomationConfig & { version: number; enabled: boolean }) =>
    adminRequest<AutomationPolicy>(base + "/policies/" + encodeURIComponent(event), { token, method: "PATCH", body }),
  versions: (token: string, event: string) =>
    adminRequest<AutomationPolicy[]>(base + "/policies/" + encodeURIComponent(event) + "/versions", { token }),
  preferences: (token: string) => adminRequest<AutomationPreferences>(base + "/preferences", { token }),
  savePreferences: (token: string, body: AutomationPreferences) =>
    adminRequest<AutomationPreferences>(base + "/preferences", { token, method: "PATCH", body }),
  birthdays: (token: string, days: number) =>
    adminRequest<{ enabled: boolean; birthdays: Birthday[] }>(base + "/birthdays?days=" + days, { token }),
  greet: (token: string, employeeId: number) => adminRequest<{ sent: boolean }>(`${base}/birthdays/${employeeId}/greet`, { token, method: "POST" }),
  birthdayRegister: (token: string, query: URLSearchParams) =>
    adminRequest<BirthdayRegister>(base + "/birthdays/register?" + query.toString(), { token }),
  exportBirthdayRegister: async (token: string, query: URLSearchParams, format: "csv" | "xlsx" | "pdf") => {
    const search = new URLSearchParams(query)
    search.set("format", format)
    const response = await fetch(buildUrl(base + "/birthdays/register/export?" + search), {
      headers: { Authorization: "Bearer " + token }, cache: "no-store",
    })
    if (!response.ok) throw new Error("Unable to export the birthday report.")
    return response.blob()
  },
  queueHealth: (token: string) => adminRequest<{ open_since: string | null; pending_count: number; oldest_pending_at: string | null } | null>(
    base + "/queue-health", { token }),
  groupReport: (token: string) => adminRequest<{ accessible: boolean; companies: CompanySummary[] }>(base + "/group-report", { token }),
  companyGroupEvents: (token: string) => adminRequest<string[]>(base + "/company-group/events", { token }),
  inheritGroupPolicy: (token: string, event: string, version: number) => adminRequest<AutomationPolicy>(
    base + "/policies/" + encodeURIComponent(event) + "/inherit", { token, method: "POST", body: { version } }),
  groupEvents: (token: string) => adminRequest<AutomationEvent[]>(base + "/platform/company-groups/events", { token }),
  groupPolicies: (token: string, group: string) => adminRequest<AutomationPolicy[]>(`${base}/platform/company-groups/${encodeURIComponent(group)}/policies`, { token }),
  saveGroupPolicy: (token: string, group: string, event: string, body: AutomationConfig & { version: number; enabled: boolean }) =>
    adminRequest<AutomationPolicy>(`${base}/platform/company-groups/${encodeURIComponent(group)}/policies/${encodeURIComponent(event)}`, { token, method: "PATCH", body }),
  groupMembers: (token: string, group: string) => adminRequest<{ member_id: number; name: string; company: string; granted: boolean }[]>(
    `${base}/platform/company-groups/${encodeURIComponent(group)}/reporting-access`, { token }),
  setGroupAccess: (token: string, group: string, id: number, enabled: boolean) => adminRequest<{ member_id: number; granted: boolean }>(
    `${base}/platform/company-groups/${encodeURIComponent(group)}/reporting-access/${id}`, { token, method: "PATCH", body: { enabled } }),
  emailEmployeeDocument: (token: string, employeeId: number, documentId: number) => adminRequest<{ queued: boolean }>(
    `${base}/employee-documents/${employeeId}/${documentId}/email`, { token, method: "POST" }),
  history: (token: string, event?: string) =>
    adminRequest<OccurrenceHistory[]>(base + "/history" + (event ? "?event=" + encodeURIComponent(event) : ""), { token }),
  cancel: (token: string, id: number) =>
    adminRequest<{ cancelled: boolean }>(base + "/occurrences/" + id + "/cancel", { token, method: "POST" }),
  report: (token: string, query: URLSearchParams) =>
    adminRequest<NotificationReport>(base + "/reports?" + query.toString(), { token }),
  exportReport: async (token: string, query: URLSearchParams, format: "csv" | "xlsx" | "pdf") => {
    const search = new URLSearchParams(query)
    search.set("format", format)
    const response = await fetch(buildUrl(base + "/reports/export?" + search.toString()), {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
    })
    if (!response.ok) {
      const error = await response.json().catch(() => null)
      throw new Error(typeof error?.message === "string" ? error.message : "Unable to export the notification report.")
    }
    return response.blob()
  },
  groups: (token: string) =>
    adminRequest<{ company_id: number; name: string; group_key: string | null }[]>(base + "/platform/company-groups", { token }),
  updateGroup: (token: string, companyId: number, groupKey: string | null) =>
    adminRequest<{ company_id: number; group_key: string | null }>(
      base + "/platform/company-groups/" + companyId, { token, method: "PATCH", body: { groupKey } },
    ),
  download: async (token: string, event: string, format: "csv" | "xlsx" | "pdf") => {
    const query = new URLSearchParams({ event, format })
    const response = await fetch(buildUrl(base + "/history/export?" + query.toString()), {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
    })
    if (!response.ok) throw new Error("Unable to export notification history.")
    return response.blob()
  },
}
