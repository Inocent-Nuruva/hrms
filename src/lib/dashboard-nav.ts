import { kpiEnabled } from "@/lib/kpi-session"
import { KPI_PERMISSIONS, kpiCan } from "@/lib/kpi-permissions"

export const PAYROLL_SETUP_PATH = "/dashboard/payroll/setup"
export const PAYE_SETUP_PATH = `${PAYROLL_SETUP_PATH}/paye`
export const PENSION_SETUP_PATH = `${PAYROLL_SETUP_PATH}/pension`

export function mergeUniqueNavItems<T extends { url?: string; title: string }>(
  ...groups: T[][]
): T[] {
  const seen = new Set<string>()
  const out: T[] = []
  for (const group of groups) {
    for (const item of group) {
      const key = item.url || item.title
      if (seen.has(key)) continue
      seen.add(key)
      out.push(item)
    }
  }
  return out
}

function normalizeDashboardPath(url: string) {
  const path = url.split("?")[0] ?? url
  return path.endsWith("/") && path.length > 1 ? path.slice(0, -1) : path
}

/**
 * Navigation only. KPI API guards and record scope remain authoritative.
 * Gated by KPI permissions; role names are not used (decision D8).
 */
export function canShowKpiNavigationRoute(
  url: string,
  _roleNames: string[],
  scope: "platform" | "company" | null | undefined,
  permissionLabels: string[] = [],
) {
  const path = normalizeDashboardPath(url)
  if (!path.startsWith("/dashboard/kpi") && !path.startsWith("/dashboard/me/kpi") &&
      !path.startsWith("/dashboard/me/scorecards") && !path.startsWith("/dashboard/me/evaluations")) {
    return true
  }
  if (!kpiEnabled) return false
  if (scope !== "company") return false
  const can = (...permissions: string[]) => kpiCan(permissionLabels, ...permissions)
  const canReadAssignments = permissionLabels.includes("kpi_assignments:read")
  const canCreateDefinitions = permissionLabels.includes("kpi_definitions:create")
  const canManageAssignments = permissionLabels.includes("kpi_assignments:create") || permissionLabels.includes("kpi_assignments:update") || permissionLabels.includes("kpi_targets:revise")
  if (path === "/dashboard/me/kpi/reports") return can(KPI_PERMISSIONS.selfService)
  if (path.startsWith("/dashboard/me/")) return can(KPI_PERMISSIONS.selfService, KPI_PERMISSIONS.manage)
  if (path === "/dashboard/kpi/create") return can(KPI_PERMISSIONS.manage) || canCreateDefinitions
  if (path === "/dashboard/kpi/periods" ||
      path === "/dashboard/kpi/templates" ||
      path.startsWith("/dashboard/kpi/evaluation-cycles") ||
      path.startsWith("/dashboard/kpi/evaluation-templates") ||
      path.startsWith("/dashboard/kpi/scoring-policies") ||
      path.startsWith("/dashboard/kpi/scorecard-templates")) return can(KPI_PERMISSIONS.administer)
  if (path.startsWith("/dashboard/kpi/assignments") || path.startsWith("/dashboard/kpi/targets")) return can(KPI_PERMISSIONS.manage) || canReadAssignments || canManageAssignments
  if (path.startsWith("/dashboard/kpi/reviews") ||
      path.startsWith("/dashboard/kpi/evaluations") ||
      path.startsWith("/dashboard/kpi/scorecards/new") ||
      /\/dashboard\/kpi\/scorecards\/[^/]+\/edit(?:\/|$)/.test(path)) return can(KPI_PERMISSIONS.manage)
  return can(KPI_PERMISSIONS.read) || (path === "/dashboard/kpi" && (canReadAssignments || canCreateDefinitions))
}

const PERSONAL_ATTENDANCE_ROUTES = new Set([
  "/dashboard/attendance/today",
  "/dashboard/attendance/punch-action",
  "/dashboard/attendance/attendance-history",
  "/dashboard/attendance/schedule-preview",
  "/dashboard/attendance/corrections",
  "/dashboard/attendance/work-from-home-requests",
  "/dashboard/attendance/my-schedule-requests",
])

export function isSelfServiceDashboardRoute(url: string) {
  const path = normalizeDashboardPath(url)
  if (path === "/dashboard/to-do" || path === "/dashboard/me" || path.startsWith("/dashboard/me/")) {
    return true
  }
  if (
    path === "/dashboard/official-duty/daily-activities" ||
    path === "/dashboard/official-duty/work-from-home" ||
    path === "/dashboard/official-duty/my-field" ||
    path.startsWith("/dashboard/official-duty/my-field/")
  ) {
    return true
  }
  return PERSONAL_ATTENDANCE_ROUTES.has(path)
}

export function canShowDashboardRouteInNavigation(
  url: string,
  accessMode?: "admin" | "employee",
) {
  if (!isSelfServiceDashboardRoute(url)) {
    return true
  }
  return accessMode !== "admin"
}

export function selfServiceHomeFor(url: string): string | null {
  const path = normalizeDashboardPath(url)
  if (path.startsWith("/dashboard/me/probation") || path.startsWith("/dashboard/probation")) {
    return "/dashboard/me/probation"
  }
  if (path.startsWith("/dashboard/me/field") || path.startsWith("/dashboard/field") ||
      path.startsWith("/dashboard/official-duty/field") || path.startsWith("/dashboard/official-duty/my-field")) {
    return "/dashboard/official-duty/my-field/visits"
  }
  if (path.startsWith("/dashboard/me/finance") || path.startsWith("/dashboard/finance")) {
    return "/dashboard/me/finance"
  }
  if (path.startsWith("/dashboard/me/activities") || path.startsWith("/dashboard/activities") ||
      path === "/dashboard/official-duty/team-activities") {
    return "/dashboard/official-duty/daily-activities"
  }
  if (path.startsWith("/dashboard/me/movements") || path.startsWith("/dashboard/movements")) {
    return "/dashboard/me/movements"
  }
  if (path === "/dashboard/me/insights" || path === "/dashboard/to-do") {
    return path
  }
  if (path.startsWith("/dashboard/me/leave") || path.startsWith("/dashboard/leave-management")) {
    return "/dashboard/me/leave/requests"
  }
  if (path.startsWith("/dashboard/me/requests")) {
    return "/dashboard/me/requests/actions"
  }
  if (path.startsWith("/dashboard/me/onboarding") || path.startsWith("/dashboard/employees/onboarding")) {
    return "/dashboard/me/onboarding"
  }
  if (path.startsWith("/dashboard/me/offboarding") || path.startsWith("/dashboard/employees/offboarding")) {
    return "/dashboard/me/offboarding"
  }
  if (path.startsWith("/dashboard/me/team")) {
    return "/dashboard/me/profile"
  }
  if (PERSONAL_ATTENDANCE_ROUTES.has(path) || path.startsWith("/dashboard/attendance")) {
    return "/dashboard/attendance/attendance-history"
  }
  if (path === "/dashboard/me" || path.startsWith("/dashboard/me/")) {
    return "/dashboard/me/profile"
  }
  return null
}
