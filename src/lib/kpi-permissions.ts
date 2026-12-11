import { canPerformPermission } from "@/lib/dashboard-permissions"

/** KPI capabilities (backend kpi-permissions.ts). UI gating only; the API decides. */
export const KPI_PERMISSIONS = {
  administer: "kpi:administer",
  manage: "kpi:manage",
  read: "kpi:read",
  selfService: "kpi:self-service",
  companyAnalytics: "kpi_analytics:company-read",
  definitionsReadAll: "kpi_definitions:read-all",
  evaluationManagerReview: "kpi_evaluations:manager-review",
  evaluationHrReview: "kpi_evaluations:hr-review",
  evaluationHrOverride: "kpi_evaluations:hr-override",
  exportReports: "kpi_reports:export",
  exportOwnReports: "kpi_reports:export-own",
} as const

const RESPONSIBILITY_LABELS: Record<string, string> = {
  [KPI_PERMISSIONS.administer]: "KPI administrators",
  [KPI_PERMISSIONS.manage]: "KPI managers",
  [KPI_PERMISSIONS.read]: "KPI readers",
  [KPI_PERMISSIONS.selfService]: "Employees",
}

/** Readable "responsible" text for workflow stage permissions. */
export function kpiResponsibilityLabel(permissions: string[] | undefined) {
  return (permissions ?? []).map((permission) => RESPONSIBILITY_LABELS[permission] ?? permission).join(", ")
}

function permissionNames(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry) =>
    typeof entry === "string" ? [entry] :
      entry && typeof entry === "object" && typeof (entry as { name?: unknown }).name === "string" ? [(entry as { name: string }).name] : [])
}

/**
 * Picker filter for HR reviewer candidates. Uses the user's role permissions
 * when the listing includes them; otherwise keeps the user and lets the API
 * reject an ineligible reviewer.
 */
export function mayHoldKpiPermission(user: Record<string, unknown>, permission: string) {
  const roles = Array.isArray(user.roles) ? user.roles as unknown[] : []
  const names = [
    ...permissionNames(user.permissions),
    ...roles.flatMap((role) => role && typeof role === "object" ? permissionNames((role as { permissions?: unknown }).permissions) : []),
  ]
  return names.length === 0 || names.includes(permission)
}

/** True when the labels hold any of the given KPI permissions. */
export function kpiCan(permissionLabels: string[] | undefined, ...permissions: string[]) {
  return canPerformPermission(permissionLabels ?? [], { permissions, mode: "any" })
}
