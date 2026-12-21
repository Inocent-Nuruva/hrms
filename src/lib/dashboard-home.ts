import {
  hasPermission,
  type DashboardAccessMode,
} from "@/lib/dashboard-permissions"

export type HomeDashboardKind =
  | "platform"
  | "employee"
  | "hr"
  | "management"
  | "manager"
  | "sales-field"
  | "company"

export function showsPersonalRoutesAlongsideWorkRoutes(
  kind: HomeDashboardKind | null | undefined,
  permissionLabels: string[] = [],
) {
  return (
    kind === "hr" ||
    kind === "manager" ||
    hasPermission(permissionLabels, {
      permissions: [
        "manager_self_service:read",
        "manager_team:read",
        "dashboard:manager",
        "analytics:dashboards-manager",
        "data_scope:department",
        "data_scope:branch",
        "data_scope:team",
      ],
      mode: "any",
    })
  )
}

type UnknownRecord = Record<string, unknown>

function asUnknownRecord(value: unknown): UnknownRecord | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as UnknownRecord)
    : null
}

function readDepartmentLabel(record: UnknownRecord, keys: string[]) {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === "string" && value.trim()) return value
  }
  return null
}

function isHumanResourcesLabel(value: string | null) {
  const normalized = value?.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ") ?? ""
  return (
    normalized === "hr" ||
    normalized.includes("human resource") ||
    normalized.includes("people operations") ||
    normalized.includes("people ops")
  )
}

/**
 * Detect an HR employee from either `/api/employees/me` or an employee
 * dashboard envelope. The API uses both direct employee records and nested
 * `{ employee: ... }` payloads, so checking only the first response level can
 * make the sidebar change between a hot reload and a fresh login.
 */
export function isHumanResourcesEmployeeRecord(value: unknown) {
  const root = asUnknownRecord(value)
  if (!root) return false

  const queue: UnknownRecord[] = [root]
  const visited = new Set<UnknownRecord>()
  const wrapperKeys = ["employee", "data", "result", "item", "profile"]
  const departmentKeys = [
    "department",
    "primary_department",
    "primaryDepartment",
    "employee_department",
  ]

  while (queue.length > 0) {
    const record = queue.shift()
    if (!record || visited.has(record)) continue
    visited.add(record)

    if (
      isHumanResourcesLabel(
        readDepartmentLabel(record, [
          "department_name",
          "departmentName",
          "primary_department_name",
          "primaryDepartmentName",
        ]),
      )
    ) {
      return true
    }

    for (const key of departmentKeys) {
      const department = asUnknownRecord(record[key])
      if (
        department &&
        isHumanResourcesLabel(
          readDepartmentLabel(department, [
            "name",
            "department_name",
            "departmentName",
            "display_name",
          ]),
        )
      ) {
        return true
      }
    }

    for (const key of wrapperKeys) {
      const nested = asUnknownRecord(record[key])
      if (nested && !visited.has(nested)) queue.push(nested)
    }
  }

  return false
}

/** Real backend dashboard grants per home dashboard kind. */
const HR_DASHBOARD_PERMISSIONS = ["dashboard:hr", "analytics:dashboards-hr"]
const MANAGEMENT_DASHBOARD_PERMISSIONS = [
  "dashboard:management",
  "analytics:dashboards-management",
]
const MANAGER_DASHBOARD_PERMISSIONS = [
  "dashboard:manager",
  "manager_team:read",
  "manager_self_service:read",
  "analytics:dashboards-manager",
]
const SALES_FIELD_DASHBOARD_PERMISSIONS = ["analytics:dashboards-sales-field"]

function hasAny(permissionLabels: string[], permissions: string[]) {
  return hasPermission(permissionLabels, { permissions, mode: "any" })
}

/**
 * Dashboard kind from explicit dashboard grants (replaces role-name guessing).
 * Holding both the HR and the management dashboard means the actor oversees
 * the whole company (e.g. COMPANY_ADMIN), so they get the company overview.
 */
function kindFromDashboardGrants(permissionLabels: string[]): HomeDashboardKind | null {
  const hr = hasAny(permissionLabels, HR_DASHBOARD_PERMISSIONS)
  const management = hasAny(permissionLabels, MANAGEMENT_DASHBOARD_PERMISSIONS)
  if (hr && management) return "company"
  if (hr) return "hr"
  if (management) return "management"
  if (hasAny(permissionLabels, MANAGER_DASHBOARD_PERMISSIONS)) return "manager"
  if (hasAny(permissionLabels, SALES_FIELD_DASHBOARD_PERMISSIONS)) return "sales-field"
  return null
}

/**
 * Pick the home dashboard for `/dashboard` from permissions only, so custom
 * and renamed roles resolve the same way as system roles. Shared
 * `dashboards:read` is not used so one grant cannot collapse every role into
 * the HR view. `roleNames` is accepted for compatibility and ignored.
 */
export function resolveHomeDashboardKind(input: {
  accessMode: DashboardAccessMode
  scope?: "platform" | "company" | null
  permissionLabels: string[]
  roleNames?: string[]
}): HomeDashboardKind {
  if (input.scope === "platform") return "platform"

  const fromGrant = kindFromDashboardGrants(input.permissionLabels)
  // HR and executive dashboards are explicit assignments and win even when
  // the role also carries the company overview permission or keeps the
  // employee shell for self-service.
  if (fromGrant === "hr" || fromGrant === "management") return fromGrant

  if (input.accessMode === "employee") return fromGrant ?? "employee"

  // This is an explicit dashboard assignment. It must win over manager/team
  // grants, which describe data access but do not select the home view.
  if (hasAny(input.permissionLabels, ["company_dashboard:read"])) return "company"

  if (fromGrant) return fromGrant

  if (
    hasAny(input.permissionLabels, [
      "data_scope:department",
      "data_scope:branch",
      "data_scope:team",
    ])
  ) {
    return "manager"
  }

  return "company"
}

function hasLeaveRequestWorkPermission(permissionLabels: string[]) {
  return hasPermission(permissionLabels, {
    permissions: [
      "leave_requests:read",
      "leave_requests:approve",
      "leave_requests:update",
    ],
    mode: "any",
  })
}

export function isCompanyLeaveRequestsPath(url: string) {
  const path = url.split("?")[0] ?? url
  return (
    path === "/dashboard/leave-management/requests" ||
    path.startsWith("/dashboard/leave-management/requests/")
  )
}

/**
 * Leave oversight can be assigned separately from the actor's home dashboard.
 */
export function canSeeHrLeaveRequestsQueue(input: {
  homeDashboardKind?: HomeDashboardKind | null
  accessMode: DashboardAccessMode
  scope?: "platform" | "company" | null
  permissionLabels: string[]
  roleNames?: string[]
}) {
  const kind =
    input.homeDashboardKind ??
    resolveHomeDashboardKind({
      accessMode: input.accessMode,
      scope: input.scope,
      permissionLabels: input.permissionLabels,
      roleNames: input.roleNames ?? [],
    })
  const hasOversightGrant = hasAny(input.permissionLabels, ["leave_requests:read-draft", "leave_requests:record-return", "leave_requests:reassign", "leave_reports:export"])
  return (kind === "hr" || (input.scope === "company" && input.accessMode !== "employee" && hasOversightGrant)) && hasLeaveRequestWorkPermission(input.permissionLabels)
}
