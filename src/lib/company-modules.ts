export type CompanyModuleKey = "roles" | "permissions"

export type CompanyModules = {
  roles: boolean
  permissions: boolean
  features?: Record<string, boolean>
}

export const DEFAULT_COMPANY_MODULES: CompanyModules = {
  roles: true,
  permissions: true,
}

/** Platform operators always keep the Roles and Permissions catalog. */
export const PLATFORM_COMPANY_MODULES: CompanyModules = {
  roles: true,
  permissions: true,
}

export const COMPANY_MODULES_EVENT = "hrms:company-modules-changed"
const COMPANY_MODULES_STORAGE_KEY = "hrms.company.modules"
const FORBIDDEN_ROUTES_EVENT = "hrms:forbidden-routes-changed"

const ROLE_PATHS = new Set(["/dashboard/roles", "/dashboard/access-control/roles"])
const PERMISSION_PATHS = new Set([
  "/dashboard/permissions",
  "/dashboard/access-control/permissions",
])

const MODULE_ROUTES: Readonly<Record<string, readonly string[]>> = {
  payroll: ["/dashboard/payroll", "/dashboard/operations/payroll", "/dashboard/employees/salary-approvals", "/dashboard/me/payroll"],
  attendance: ["/dashboard/attendance", "/dashboard/me/attendance"],
  leave: ["/dashboard/leave-management", "/dashboard/me/leave"],
  "employee-finance": ["/dashboard/finance", "/dashboard/me/finance"],
  "access-control": ["/dashboard/access-control", "/dashboard/attendance/devices"],
  recruitment: ["/dashboard/operations/recruitment", "/dashboard/employees/recruitment", "/dashboard/recruitment"],
  onboarding: ["/dashboard/employees/onboarding", "/dashboard/me/onboarding"],
  offboarding: ["/dashboard/employees/offboarding", "/dashboard/me/offboarding"],
  probation: ["/dashboard/probation", "/dashboard/me/probation"],
  movements: ["/dashboard/movements", "/dashboard/me/movements", "/dashboard/team/movements", "/dashboard/operations/promotion"],
  activities: ["/dashboard/official-duty/field", "/dashboard/official-duty/my-field", "/dashboard/official-duty/daily-activities", "/dashboard/official-duty/team-activities", "/dashboard/official-duty/activities", "/dashboard/activities", "/dashboard/field"],
  insights: ["/dashboard/insights", "/dashboard/operations/reports"],
  kpi: ["/dashboard/kpi", "/dashboard/me/kpi", "/dashboard/me/scorecards", "/dashboard/me/evaluations"],
  "forms-feedback": ["/dashboard/forms-feedback", "/dashboard/me/forms-feedback"],
  privacy: ["/dashboard/data-protection"],
  structure: ["/dashboard/structure", "/dashboard/branches", "/dashboard/departments"],
  employees: ["/dashboard/employees/all", "/dashboard/employees/inactive", "/dashboard/employees/profile", "/dashboard/employees/registration"],
  documents: ["/dashboard/employees/contracts", "/dashboard/operations/letters", "/dashboard/me/contracts"],
  "scheduled-reporting": ["/dashboard/smtp", "/dashboard/operations/scheduled-reporting"],
  notifications: ["/dashboard/operations/notifications", "/dashboard/notifications"],
  security: ["/dashboard/insights/identity-audit", "/dashboard/security"],
  sms: ["/dashboard/sms"],
  team: ["/dashboard/team", "/dashboard/me/team"],
  "self-service": ["/dashboard/me", "/dashboard/to-do"],
  "payroll.payroll-runs": ["/dashboard/payroll/runs", "/dashboard/payroll/activation", "/dashboard/operations/payroll/runs"],
  "payroll.payroll-activation": ["/dashboard/payroll/activation"],
  "payroll.payroll-setup": ["/dashboard/payroll/setup", "/dashboard/payroll/opening-balances", "/dashboard/payroll/cutover"],
  "payroll.employee-payroll-enrollments": ["/dashboard/payroll/enrollment"],
  "payroll.employee-payroll": ["/dashboard/employees/salary-approvals"],
  "access-control.attendance-devices": ["/dashboard/access-control/devices", "/dashboard/attendance/devices"],
  "access-control.access-doors": ["/dashboard/access-control/doors"],
  "access-control.access-groups": ["/dashboard/access-control/groups"],
  "access-control.access-organizations": ["/dashboard/access-control/organizations"],
  "access-control.access-schedule-templates": ["/dashboard/access-control/templates"],
  "access-control.access-week-plans": ["/dashboard/access-control/week-plans"],
  "access-control.employee-access-credentials": ["/dashboard/access-control/access-credentials"],
  "access-control.device-command-logs": ["/dashboard/access-control/device-command-logs"],
  "access-control.hikvision-sync-logs": ["/dashboard/access-control/hikvision-sync-logs"],
  "attendance.attendance-policies": ["/dashboard/attendance/policies", "/dashboard/attendance/settings"],
  "attendance.attendance-checkpoints": ["/dashboard/attendance/checkpoints"],
  "attendance.attendance-geofences": ["/dashboard/attendance/geofences"],
  "attendance.attendance-wifi-networks": ["/dashboard/attendance/wifi-networks"],
  "attendance.attendance-holidays": ["/dashboard/attendance/holidays"],
  "attendance.attendance-holiday-groups": ["/dashboard/attendance/holiday-groups", "/dashboard/attendance/groups"],
  "attendance.attendance-mobile-punches": ["/dashboard/attendance/mobile-punches"],
  "attendance.attendance-device-sync-logs": ["/dashboard/attendance/device-sync-logs"],
  "attendance.attendance-processing": ["/dashboard/attendance/daily-summaries", "/dashboard/attendance/exemptions", "/dashboard/attendance/processing-exceptions", "/dashboard/attendance/recalculation-jobs", "/dashboard/attendance/unmatched-logs"],
  "attendance.attendance-business-trips": ["/dashboard/attendance/business-trips", "/dashboard/leave-management/business-trips"],
  "attendance.attendance-work-from-home": ["/dashboard/official-duty/work-from-home"],
  "attendance.shifts": ["/dashboard/attendance/shifts"],
  "attendance.shift-breaks": ["/dashboard/attendance/shift-breaks"],
  "attendance.shift-assignments": ["/dashboard/attendance/shift-assignments"],
  "attendance.shift-schedules": ["/dashboard/attendance/shift-schedules", "/dashboard/attendance/timetable-generated-schedules"],
  "attendance.shift-rotation-groups": ["/dashboard/attendance/shift-rotation-groups"],
  "attendance.shift-rotation-rules": ["/dashboard/attendance/shift-rotation-rules"],
  "attendance.timetables": ["/dashboard/attendance/timetables"],
  "attendance.timetable-days": ["/dashboard/attendance/timetable-days", "/dashboard/attendance/timetable-shift-rules"],
  "attendance.timetable-holiday-rules": ["/dashboard/attendance/timetable-holiday-rules"],
  "attendance.timetable-rotations": ["/dashboard/attendance/timetable-rotations"],
  "attendance.timetable-rotation-rules": ["/dashboard/attendance/timetable-rotation-rules"],
  "attendance.employee-timetables": ["/dashboard/attendance/employee-timetables"],
  "employees.employees": ["/dashboard/employees/all", "/dashboard/employees/inactive", "/dashboard/employees/profile", "/dashboard/employees/registration"],
  "leave.leave": ["/dashboard/leave-management/requests", "/dashboard/leave-management/balances", "/dashboard/leave-management/team-calendar"],
  "leave.leave-operations": ["/dashboard/leave-management/operations"],
  "leave.leave-reports": ["/dashboard/leave-management/reports"],
  "recruitment.recruitment": ["/dashboard/operations/recruitment"],
  "scheduled-reporting.scheduled-reporting": ["/dashboard/smtp", "/dashboard/operations/scheduled-reporting"],
  "notifications.notifications": ["/dashboard/operations/notifications", "/dashboard/notifications"],
  "security.identity-audit": ["/dashboard/insights/identity-audit"],
}

type CompanyModulesSnapshot = {
  modules: CompanyModules
  ready: boolean
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function normalizePath(url: string) {
  const path = url.split("?")[0] ?? url
  return path.endsWith("/") && path.length > 1 ? path.slice(0, -1) : path
}

function readOptionalBoolean(
  record: Record<string, unknown> | null,
  keys: string[],
): boolean | undefined {
  if (!record) return undefined
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(record, key)) continue
    const value = record[key]
    if (typeof value === "boolean") return value
    if (typeof value === "number") {
      if (value === 1) return true
      if (value === 0) return false
    }
    if (typeof value === "string") {
      const normalized = value.trim().toLowerCase()
      if (["1", "true", "yes", "on", "enabled"].includes(normalized)) return true
      if (["0", "false", "no", "off", "disabled"].includes(normalized)) return false
    }
  }
  return undefined
}

export function parseCompanyModules(metadata: unknown): CompanyModules {
  let record = asRecord(metadata)
  if (!record && typeof metadata === "string" && metadata.trim()) {
    try {
      record = asRecord(JSON.parse(metadata))
    } catch {
      record = null
    }
  }

  const nested =
    asRecord(record?.modules) ??
    (record && ("roles" in record || "permissions" in record)
      ? record
      : asRecord(record?.features) ?? record)

  const combined = readOptionalBoolean(nested, [
    "access_governance",
    "accessGovernance",
    "access-governance",
    "roles_and_permissions",
    "rolesAndPermissions",
  ])
  const fallback = combined ?? true
  const features = Object.fromEntries(
    Object.entries(asRecord(nested?.features) ?? {}).filter(
      (entry): entry is [string, boolean] => typeof entry[1] === "boolean",
    ),
  )

  return {
    roles: readOptionalBoolean(nested, ["roles", "roles_enabled", "rolesEnabled"]) ?? fallback,
    permissions:
      readOptionalBoolean(nested, [
        "permissions",
        "permissions_enabled",
        "permissionsEnabled",
      ]) ?? fallback,
    ...(Object.keys(features).length > 0 ? { features } : {}),
  }
}

export function parseCompanyModulesFromCompany(company: unknown): CompanyModules {
  const record = asRecord(company)
  if (!record) return { ...DEFAULT_COMPANY_MODULES }
  return parseCompanyModules(record.modules ?? record.features ?? record.metadata ?? record)
}

export function readCompanyId(value: unknown): string | number | null {
  const record = asRecord(value)
  if (!record) return null

  const nestedCompany =
    asRecord(record.company) ??
    asRecord(record.organization) ??
    asRecord(record.tenant)

  const pick = (source: Record<string, unknown> | null, keys: string[]) => {
    if (!source) return null
    for (const key of keys) {
      const raw = source[key]
      if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return raw
      if (typeof raw === "bigint") {
        const parsed = Number(raw)
        if (Number.isFinite(parsed) && parsed > 0) return parsed
      }
      if (typeof raw === "string" && raw.trim()) {
        const parsed = Number(raw)
        if (Number.isFinite(parsed) && parsed > 0) return parsed
        return raw.trim()
      }
    }
    return null
  }

  return (
    pick(record, ["company_id", "companyId"]) ??
    pick(nestedCompany, ["id", "company_id", "companyId"]) ??
    pick(record, ["id"])
  )
}

export function withCompanyModules<T extends Record<string, unknown>>(
  company: T,
  modules: CompanyModules,
): T & { modules: CompanyModules } {
  return {
    ...company,
    modules: parseCompanyModules(modules),
  }
}

const COMPANY_MODULES_BY_ID_KEY = "hrms.company.modules.byId"

function readModulesByIdMap(): Record<string, CompanyModules> {
  if (typeof window === "undefined") return {}
  try {
    const raw = window.sessionStorage.getItem(COMPANY_MODULES_BY_ID_KEY)
    if (!raw) return {}
    const parsed = asRecord(JSON.parse(raw))
    if (!parsed) return {}
    const result: Record<string, CompanyModules> = {}
    for (const [key, value] of Object.entries(parsed)) {
      result[key] = parseCompanyModules(value)
    }
    return result
  } catch {
    return {}
  }
}

export function rememberCompanyModules(
  companyId: string | number,
  modules: CompanyModules,
) {
  if (typeof window === "undefined") return
  const map = readModulesByIdMap()
  map[String(companyId)] = parseCompanyModules(modules)
  window.sessionStorage.setItem(COMPANY_MODULES_BY_ID_KEY, JSON.stringify(map))
}

export function readRememberedCompanyModules(
  companyId: string | number,
): CompanyModules | null {
  return readModulesByIdMap()[String(companyId)] ?? null
}

export async function resolveCompanyDashboardModules(options: {
  company: unknown
  extraIdSources?: unknown[]
  loadModules: (id: string | number) => Promise<unknown>
}): Promise<CompanyModules> {
  const id =
    readCompanyId(options.company) ??
    options.extraIdSources?.map(readCompanyId).find((value) => value != null) ??
    null
  const remembered = id != null ? readRememberedCompanyModules(id) : null
  const fallback = remembered ?? parseCompanyModulesFromCompany(options.company)
  if (id == null) return fallback

  try {
    const payload = await options.loadModules(id)
    if (payload == null) return fallback
    const modules = parseCompanyModules(payload)
    rememberCompanyModules(id, modules)
    return modules
  } catch {
    return fallback
  }
}

export function toCompanyModulesPayload(modules: CompanyModules) {
  return parseCompanyModules(modules)
}

export function companyModulesSummary(modules: CompanyModules) {
  const parts: string[] = []
  if (modules.roles) parts.push("Roles")
  if (modules.permissions) parts.push("Permissions")
  return parts.length > 0 ? parts.join(" · ") : "None"
}

export function companyModuleForDashboardRoute(url: string): CompanyModuleKey | null {
  const path = normalizePath(url)
  if (ROLE_PATHS.has(path)) return "roles"
  if (PERMISSION_PATHS.has(path)) return "permissions"
  return null
}

export function isDashboardRouteEnabledForCompanyModules(
  url: string,
  modules: CompanyModules,
) {
  const kind = companyModuleForDashboardRoute(url)
  if (kind !== null) return modules[kind] !== false
  const path = normalizePath(url)
  return !Object.entries(MODULE_ROUTES).some(([feature, prefixes]) =>
    modules.features?.[feature] === false &&
    prefixes.some((prefix) => path === prefix || path.startsWith(prefix + "/")),
  )
}

function notifyCompanyModulesChanged() {
  if (typeof window === "undefined") return
  window.dispatchEvent(new Event(COMPANY_MODULES_EVENT))
  // Sidebar, tab rails, and route guards already refresh on this event.
  window.dispatchEvent(new Event(FORBIDDEN_ROUTES_EVENT))
}

export function publishCompanyModules(modules: CompanyModules) {
  if (typeof window === "undefined") return
  const snapshot: CompanyModulesSnapshot = {
    modules: parseCompanyModules(modules),
    ready: true,
  }
  window.sessionStorage.setItem(COMPANY_MODULES_STORAGE_KEY, JSON.stringify(snapshot))
  notifyCompanyModulesChanged()
}

export function clearPublishedCompanyModules() {
  if (typeof window === "undefined") return
  window.sessionStorage.removeItem(COMPANY_MODULES_STORAGE_KEY)
  notifyCompanyModulesChanged()
}

export function readPublishedCompanyModulesSnapshot(): CompanyModulesSnapshot {
  if (typeof window === "undefined") {
    return { modules: { ...DEFAULT_COMPANY_MODULES }, ready: false }
  }
  try {
    const raw = window.sessionStorage.getItem(COMPANY_MODULES_STORAGE_KEY)
    if (!raw) {
      return { modules: { ...DEFAULT_COMPANY_MODULES }, ready: false }
    }
    const parsed = asRecord(JSON.parse(raw))
    return {
      modules: parseCompanyModules(parsed?.modules),
      ready: parsed?.ready === true,
    }
  } catch {
    return { modules: { ...DEFAULT_COMPANY_MODULES }, ready: false }
  }
}

export function readPublishedCompanyModules() {
  return readPublishedCompanyModulesSnapshot().modules
}
