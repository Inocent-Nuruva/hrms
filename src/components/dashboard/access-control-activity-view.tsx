"use client"

import { Input } from "@/components/ui/input"
import { FluentLoadingIndicator } from "@/components/common/FluentLoadingIndicator"
import * as React from "react"
import {
  Eye20Regular,
  ShieldCheckmark20Regular,
} from "@fluentui/react-icons"
import { HistoryIcon, KeyRoundIcon, RefreshCcwIcon, SquareTerminalIcon } from "lucide-react"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { PageShell, PageShellField, PageShellHeader } from "@/components/dashboard/page-shell"
import { PageShellToolbar, type PageShellActiveFilter, type PageShellToolbarAction } from "@/components/dashboard/page-shell-toolbar"
import {
  ProfileErrorState,
  ProfileLoadingState,
  RecordStatusTag,
  recordStatusTone,
  type RecordTone,
} from "@/components/dashboard/employee-profile/profile-kit"
import { cn } from "@/lib/utils"
import { FluentSelect } from "@/components/ui/fluent-select"
import { FluentSearchBox } from "@/components/common/fluent-search-box"
import { Textarea } from "@/components/ui/textarea"
import { ResizableTable } from "@/components/ui/resizable-table"
import { useFluentToastState } from "@/components/ui/use-fluent-toast-state"
import {
  getAccessAuditLogById,
  getAccessCredentialById,
  getAccessCredentialDeviceActionRoutes,
  getAccessDeviceCommandLogById,
  getCompanyById,
  getCurrentCompanyUser,
  getHikvisionSyncLogById,
  getMyCompany,
  listAccessAuditLogs,
  listAccessCredentials,
  listAccessDeviceCommandLogs,
  listAttendanceDevices,
  listBranches,
  listHikvisionSyncLogs,
  updateAccessCredentialStatus,
  type AdminRecord,
} from "@/lib/admin-api"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { canSeeDashboardPage } from "@/lib/forbidden-routes"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { useForbiddenRouteGuard, useLeaveIfForbidden } from "@/hooks/use-forbidden-route-guard"
import { useDebouncedValue } from "@/hooks/use-debounced-value"
import { AUTH_STORAGE_KEYS } from "@/utils/constants"

type AccessControlActivitySectionKey =
  | "access-credentials"
  | "audit-logs"
  | "device-command-logs"
  | "hikvision-sync-logs"

type CredentialLifecycleAction = "enable" | "disable" | "block" | "lost" | "revoke"

type SectionConfig = {
  title: string
  description: string
  preferredColumns: string[]
}

const TOKEN_STORAGE_KEY = "hrms.admin.accessToken"
const PAGE_SIZE = 20
const DEVICE_CREDENTIAL_COLUMNS = [
  "employee_no",
  "employee_name",
  "credential_type",
  "card_no",
  "fingerprint_id",
  "credential_status",
  "device_sync_status",
  "last_synced_at",
]

const SECTION_ICONS: Record<AccessControlActivitySectionKey, React.ComponentType<{ className?: string }>> = {
  "access-credentials": KeyRoundIcon,
  "audit-logs": HistoryIcon,
  "device-command-logs": SquareTerminalIcon,
  "hikvision-sync-logs": RefreshCcwIcon,
}

const SECTION_CONFIG: Record<AccessControlActivitySectionKey, SectionConfig> = {
  "access-credentials": {
    title: "Cards and fingerprints",
    description: "Cards, fingerprints and PINs assigned to people.",
    preferredColumns: [
      "credential_type",
      "credential_status",
      "employee_no",
      "employee_name",
      "device_name",
      "card_no",
      "fingerprint_id",
      "updated_at",
    ],
  },
  "audit-logs": {
    title: "Audit log",
    description: "Who changed access for people and devices.",
    preferredColumns: ["action", "status", "employee_no", "employee_name", "device_name", "created_at"],
  },
  "device-command-logs": {
    title: "Device commands",
    description: "Commands sent to door devices and their result.",
    preferredColumns: ["commandType", "status", "device_name", "company_name", "branch_name", "created_by", "created_at", "updated_at"],
  },
  "hikvision-sync-logs": {
    title: "Device sync",
    description: "People, doors and schedules copied to or from devices.",
    preferredColumns: ["syncType", "direction", "status", "device_name", "company_name", "created_at", "updated_at"],
  },
}

function readStoredToken() {
  if (typeof window === "undefined") {
    return ""
  }

  const direct = window.localStorage.getItem(TOKEN_STORAGE_KEY)?.trim() ?? ""
  if (direct) {
    return direct
  }

  const authTokensRaw = window.localStorage.getItem(AUTH_STORAGE_KEYS.tokens)
  if (!authTokensRaw) {
    return ""
  }

  try {
    const parsed = JSON.parse(authTokensRaw) as { accessToken?: string; access_token?: string }
    return (parsed.accessToken ?? parsed.access_token ?? "").trim()
  } catch {
    return ""
  }
}

function readNumberFromRecord(row: AdminRecord, keys: string[]) {
  for (const key of keys) {
    const value = row[key]
    if (typeof value === "number" && Number.isFinite(value)) {
      return value
    }
    if (typeof value === "string" && value.trim()) {
      const parsed = Number(value)
      if (Number.isFinite(parsed)) {
        return parsed
      }
    }
  }
  return null
}

function readStringFromRecord(row: AdminRecord, keys: string[]) {
  for (const key of keys) {
    const value = row[key]
    if (typeof value === "string" && value.trim()) {
      return value.trim()
    }
  }
  return null
}

async function withCompanyNames(rows: AdminRecord[], token: string) {
  const currentCompany = await getMyCompany(token).catch(() => null)
  const currentCompanyId = currentCompany
    ? readNumberFromRecord(currentCompany, ["id", "company_id", "companyId"])
    : null
  const currentCompanyName = currentCompany
    ? readStringFromRecord(currentCompany, ["company_name", "companyName", "name", "display_name"])
    : null
  const companyNames = new Map<string, string>()
  if (currentCompanyId !== null && currentCompanyName) {
    companyNames.set(String(currentCompanyId), currentCompanyName)
  }

  const companyIds = Array.from(new Set(rows
    .map((row) => readNumberFromRecord(row, ["company_id", "companyId"]))
    .filter((id): id is number => id !== null)))
  await Promise.all(companyIds
    .filter((id) => !companyNames.has(String(id)))
    .map(async (id) => {
      const company = await getCompanyById(token, id).catch(() => null)
      const name = company
        ? readStringFromRecord(company, ["company_name", "companyName", "name", "display_name"])
        : null
      if (name) companyNames.set(String(id), name)
    }))

  return rows.map((row) => {
    const companyId = readNumberFromRecord(row, ["company_id", "companyId"])
    const name = readStringFromRecord(row, ["company_name", "companyName", "company"]) ??
      (companyId === null ? null : companyNames.get(String(companyId))) ??
      currentCompanyName ??
      "Unknown company"
    const displayRow = { ...row }
    delete displayRow.company_id
    delete displayRow.companyId
    displayRow.company_name = name
    return displayRow
  })
}

async function withCommandLogNames(rows: AdminRecord[], token: string) {
  const creatorIds = Array.from(new Set(rows
    .map((row) => readNumberFromRecord(row, ["created_by_company_user_id", "createdByCompanyUserId", "created_by_user_id", "createdByUserId"]))
    .filter((id): id is number => id !== null)))

  const [branchesResult, creatorEntries] = await Promise.all([
    listBranches(token, { page: 1, limit: 100 }).catch(() => null),
    Promise.all(creatorIds.map(async (id) => {
      const user = await getCurrentCompanyUser(token, id).catch(() => null)
      const name = user
        ? readStringFromRecord(user, ["display_name", "displayName", "full_name", "fullName", "name", "user_name", "username"]) ??
          [readStringFromRecord(user, ["first_name", "firstName"]), readStringFromRecord(user, ["last_name", "lastName"])].filter(Boolean).join(" ")
        : ""
      return [String(id), name] as const
    })),
  ])

  const branchNames = new Map<string, string>()
  for (const branch of branchesResult?.rows ?? []) {
    const id = readNumberFromRecord(branch, ["id", "branch_id", "branchId"])
    const name = readStringFromRecord(branch, ["branch_name", "branchName", "name", "display_name", "title"])
    if (id !== null && name) branchNames.set(String(id), name)
  }
  const creatorNames = new Map(creatorEntries.filter(([, name]) => name))

  return rows.map((row) => {
    const branchId = readNumberFromRecord(row, ["branch_id", "branchId"])
    const creatorId = readNumberFromRecord(row, ["created_by_company_user_id", "createdByCompanyUserId", "created_by_user_id", "createdByUserId"])
    const branchName = readStringFromRecord(row, ["branch_name", "branchName"]) ??
      (branchId === null ? null : branchNames.get(String(branchId))) ?? "Unknown branch"
    const creatorName = readStringFromRecord(row, ["created_by", "createdBy", "created_by_user_name", "createdByUserName", "created_by_name"]) ??
      (creatorId === null ? null : creatorNames.get(String(creatorId))) ?? "Unknown user"
    const displayRow = { ...row }
    for (const key of ["branch_id", "branchId", "created_by_company_user_id", "createdByCompanyUserId", "created_by_user_id", "createdByUserId"]) {
      delete displayRow[key]
    }
    displayRow.branch_name = branchName
    displayRow.created_by = creatorName
    return displayRow
  })
}

function resolveRowId(row: AdminRecord, fallbackIndex: number) {
  const keys = ["id", "credential_id", "log_id"]
  return readStringFromRecord(row, keys) ?? String(readNumberFromRecord(row, keys) ?? fallbackIndex + 1)
}

function formatDateTime(value: string) {
  const parsed = Date.parse(value)
  if (!Number.isFinite(parsed)) {
    return value
  }

  return new Intl.DateTimeFormat("en-TZ", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(parsed))
}

function prettifyLabel(value: string) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replaceAll("_", " ")
    .replaceAll("-", " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

function stringifyValue(value: unknown) {
  if (value === null || value === undefined) return "-"
  if (typeof value === "boolean") return value ? "Yes" : "No"
  if (typeof value === "number") return String(value)
  if (typeof value === "string") {
    const trimmed = value.trim()
    if (!trimmed) return "-"
    if (/^\d{4}-\d{2}-\d{2}(?:T|\s)/.test(trimmed)) {
      return formatDateTime(trimmed)
    }
    return trimmed
  }
  if (Array.isArray(value)) return value.length ? `${value.length} item(s)` : "-"
  if (typeof value === "object") return "Available"
  return "-"
}

function rowSearchText(row: AdminRecord) {
  return Object.values(row)
    .flatMap((value) => {
      if (value === null || value === undefined) return []
      if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
        return [String(value)]
      }
      if (Array.isArray(value)) {
        return value.map((entry) => (typeof entry === "object" ? JSON.stringify(entry) : String(entry)))
      }
      if (typeof value === "object") {
        return [JSON.stringify(value)]
      }
      return []
    })
    .join(" ")
    .toLowerCase()
}

function resolveColumns(rows: AdminRecord[], preferred: string[]) {
  const keySet = new Set<string>()
  rows.forEach((row) => Object.keys(row).forEach((key) => keySet.add(key)))
  const ordered = preferred.filter((key) => keySet.has(key))
  const extras = Array.from(keySet).filter((key) => !ordered.includes(key)).sort((a, b) => a.localeCompare(b))
  return [...ordered, ...extras].slice(0, 8)
}

function resolveCredentialActionLabel(action: CredentialLifecycleAction) {
  if (action === "enable") return "Enable"
  if (action === "disable") return "Disable"
  if (action === "block") return "Block"
  if (action === "lost") return "Mark Lost"
  return "Revoke"
}

/** Status text → tag tone; adds the device words (success, synced, blocked…) to the shared mapping. */
function activityStatusTone(status: string): RecordTone {
  const key = status.toLowerCase()
  if (/(success|synced|enabled)/.test(key)) return "success"
  if (/(block|lost|revok|delet)/.test(key)) return "danger"
  if (/partial/.test(key)) return "warning"
  return recordStatusTone(status)
}

/** Readable widths; the table scrolls sideways when they do not fit. */
function activityColumnWidth(column: string) {
  if (isStatusColumn(column) || /^(direction|id)$/i.test(column)) return 110
  if (/(_at|At|time|name|Name)$/.test(column)) return 170
  return 140
}

function isStatusColumn(column: string) {
  return /status$/i.test(column) || column === "state"
}

function StatusValue({ value }: { value: unknown }) {
  const text = stringifyValue(value)
  if (text === "-") return <>-</>
  return <RecordStatusTag status={text} tone={activityStatusTone(text)} />
}

type DetailItem = { label: string; value: React.ReactNode; wide?: boolean }

function DetailList({ items }: { items: DetailItem[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
      {items.map((item) => (
        <div key={item.label} className={cn("min-w-0", item.wide && "sm:col-span-2")}>
          <dt className="text-xs font-medium text-muted-foreground">{item.label}</dt>
          <dd className="mt-0.5 break-words text-foreground">{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}

const DETAIL_TITLES: Record<AccessControlActivitySectionKey, string> = {
  "access-credentials": "Credential details",
  "audit-logs": "Audit entry",
  "device-command-logs": "Device command",
  "hikvision-sync-logs": "Sync run",
}

function detailStatus(section: AccessControlActivitySectionKey, record: AdminRecord | null) {
  if (!record) return null
  return section === "access-credentials"
    ? record.credential_status ?? record.status ?? record.state
    : record.status
}

/** One line under the drawer title: who or which device the record is about. */
function detailSubject(section: AccessControlActivitySectionKey, record: AdminRecord | null, scoped: boolean) {
  if (!record) return undefined
  if (section === "access-credentials" && scoped) {
    return record.shared_across_devices === true ? "Shared credential" : undefined
  }
  const subject = section === "audit-logs"
    ? readStringFromRecord(record, ["employee_name", "full_name", "fullName"]) ?? readStringFromRecord(record, ["employee_no"])
    : readStringFromRecord(record, ["device_name", "deviceName", "terminal_name"])
  return subject ?? undefined
}

function AccessControlDetailContent({
  section,
  record,
  routes,
  scoped,
}: {
  section: AccessControlActivitySectionKey
  record: AdminRecord | null
  routes: AdminRecord | null
  scoped: boolean
}) {
  if (!record) {
    return <p className="text-sm text-muted-foreground">No details are available for this record.</p>
  }

  const employee = stringifyValue(
    readStringFromRecord(record, ["employee_name", "full_name", "fullName"]) ??
      readStringFromRecord(record, ["employee_no"]) ??
      "-"
  )
  const device = stringifyValue(readStringFromRecord(record, ["device_name", "deviceName", "terminal_name"]))
  const createdAt = stringifyValue(record.created_at ?? record.createdAt)
  const updatedAt = stringifyValue(record.updated_at ?? record.updatedAt)

  if (section === "access-credentials") {
    return (
      <div className="flex flex-col gap-6">
        <DetailList
          items={[
            { label: "Employee", value: employee },
            { label: "Credential type", value: stringifyValue(record.credential_type ?? record.credentialType) },
            { label: "Employee no.", value: stringifyValue(record.employee_no ?? record.employeeNo) },
            { label: "Card number", value: stringifyValue(record.card_no ?? record.cardNo) },
            { label: "Fingerprint ID", value: stringifyValue(record.fingerprint_id ?? record.fingerprintId) },
            { label: "Face template ID", value: stringifyValue(record.face_id ?? record.face_template_id ?? record.faceTemplateId) },
            ...(scoped
              ? [
                  { label: "Device sync", value: <StatusValue value={record.device_sync_status} /> },
                  { label: "Last synced", value: stringifyValue(record.last_synced_at) },
                ]
              : [{ label: "Credential code", value: stringifyValue(record.credential_code ?? record.credentialCode) }]),
            { label: "Created", value: createdAt },
            { label: "Updated", value: updatedAt },
          ]}
        />
        {routes ? (
          <section className="border-t border-border pt-5">
            <h3 className="mb-3 text-sm font-semibold text-foreground">Device action routes</h3>
            <DetailList
              items={Object.entries(routes).map(([key, value]) => ({
                label: prettifyLabel(key),
                value: stringifyValue(value),
              }))}
            />
          </section>
        ) : null}
      </div>
    )
  }

  if (section === "audit-logs") {
    return (
      <DetailList
        items={[
          { label: "Action", value: stringifyValue(record.action ?? record.event_name ?? record.eventName) },
          { label: "Employee", value: employee },
          { label: "Device", value: device },
          { label: "Actor", value: stringifyValue(record.actor_name ?? record.actorName ?? record.performed_by ?? record.performedBy) },
          { label: "Reference", value: stringifyValue(record.reference_id ?? record.referenceId ?? record.id) },
          { label: "Created", value: createdAt },
          ...(readStringFromRecord(record, ["message", "description", "details"])
            ? [{ label: "Details", value: stringifyValue(record.message ?? record.description ?? record.details), wide: true }]
            : []),
        ]}
      />
    )
  }

  if (section === "device-command-logs") {
    return (
      <DetailList
        items={[
          { label: "Command", value: stringifyValue(record.commandType ?? record.command_type ?? record.command) },
          { label: "Device", value: device },
          { label: "Direction", value: stringifyValue(record.direction) },
          { label: "Command ID", value: stringifyValue(record.command_id ?? record.commandId ?? record.id) },
          { label: "Created", value: createdAt },
          { label: "Updated", value: updatedAt },
          { label: "Response code", value: stringifyValue(record.response_code ?? record.responseCode) },
          { label: "Message", value: stringifyValue(record.message ?? record.response_message ?? record.responseMessage), wide: true },
        ]}
      />
    )
  }

  return (
    <DetailList
      items={[
        { label: "Sync type", value: stringifyValue(record.syncType ?? record.sync_type) },
        { label: "Device", value: device },
        { label: "Direction", value: stringifyValue(record.direction) },
        { label: "Scope", value: stringifyValue(record.scope ?? record.entity_type ?? record.entityType) },
        { label: "Started", value: stringifyValue(record.started_at ?? record.startedAt ?? record.created_at ?? record.createdAt) },
        { label: "Completed", value: stringifyValue(record.completed_at ?? record.completedAt ?? record.updated_at ?? record.updatedAt) },
        { label: "Processed", value: stringifyValue(record.processed_count ?? record.processedCount) },
        { label: "Succeeded", value: stringifyValue(record.success_count ?? record.successCount) },
        { label: "Failed", value: stringifyValue(record.failed_count ?? record.failedCount) },
        { label: "Skipped", value: stringifyValue(record.skipped_count ?? record.skippedCount) },
        ...(readStringFromRecord(record, ["error_message", "errorMessage", "message"])
          ? [{ label: "Result", value: stringifyValue(record.error_message ?? record.errorMessage ?? record.message), wide: true }]
          : []),
      ]}
    />
  )
}

const NO_ACTIONS: PageShellToolbarAction[] = []

export function AccessControlActivityView({
  section,
  deviceId,
  heading,
  toolbarActions = NO_ACTIONS,
}: {
  section: string
  deviceId?: number
  /** Shown before the record count when the view sits inside another page. */
  heading?: string
  /** Extra toolbar actions, before Refresh. */
  toolbarActions?: PageShellToolbarAction[]
  /** Kept for API compatibility; the section menu above the page names the module. */
  moduleTitle?: string
}) {
  const actor = useDashboardActor()
  const leaveIfForbidden = useLeaveIfForbidden()
  const scoped = deviceId !== undefined
  const activeSection = (
    !scoped && Object.keys(SECTION_CONFIG).includes(section) ? section : "access-credentials"
  ) as AccessControlActivitySectionKey
  const config = SECTION_CONFIG[activeSection]
  const title = scoped ? "Biometric Access" : config.title
  const sectionPath = `/dashboard/access-control/${activeSection}`
  const canAccess =
    actor.ready &&
    (scoped
      ? canPerformPermission(actor.permissionLabels, "employee_access_credentials:read")
      : canSeeDashboardPage(sectionPath, actor.permissionLabels, actor.accessMode))
  useForbiddenRouteGuard(scoped || canAccess)

  const [rows, setRows] = React.useState<AdminRecord[]>([])
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [message, setMessage] = React.useState<string | null>(null)

  useFluentToastState(message, setMessage, "success")
  const [search, setSearch] = React.useState("")
  const [statusFilter, setStatusFilter] = React.useState("")
  const [typeFilter, setTypeFilter] = React.useState("")
  const [directionFilter, setDirectionFilter] = React.useState("")
  const [page, setPage] = React.useState(1)
  const [total, setTotal] = React.useState<number | null>(null)
  const [totalPages, setTotalPages] = React.useState<number | null>(null)
  const listRequest = React.useRef(0)
  const [detailOpen, setDetailOpen] = React.useState(false)
  const [detailLoading, setDetailLoading] = React.useState(false)
  const [detailError, setDetailError] = React.useState<string | null>(null)
  const [selectedRecord, setSelectedRecord] = React.useState<AdminRecord | null>(null)
  const [selectedRoutes, setSelectedRoutes] = React.useState<AdminRecord | null>(null)
  const [actionOpen, setActionOpen] = React.useState(false)
  const [actionLoading, setActionLoading] = React.useState(false)
  const [actionError, setActionError] = React.useState<string | null>(null)
  const [actionTarget, setActionTarget] = React.useState<AdminRecord | null>(null)
  const [actionKind, setActionKind] = React.useState<CredentialLifecycleAction>("disable")
  const [actionReason, setActionReason] = React.useState("")
  const debouncedSearch = useDebouncedValue(search, 350)

  const canManageCredentials =
    actor.ready &&
    canPerformPermission(actor.permissionLabels, "employee_access_credentials:update")
  const canManageCredential = (row: AdminRecord) =>
    canManageCredentials && (!scoped || (
      readNumberFromRecord(row, ["device_id"]) === deviceId &&
      row.shared_across_devices !== true
    ))

  const loadRows = React.useCallback(async () => {
    const request = ++listRequest.current
    const token = readStoredToken()
    if (!token) {
      setRows([])
      setError("Authentication required. Please log in again.")
      return
    }

    setLoading(true)
    setError(null)
    try {
      if (activeSection === "access-credentials") {
        const result = await listAccessCredentials(token, {
          page: scoped ? page : 1,
          limit: scoped ? PAGE_SIZE : 100,
          device_id: deviceId,
          search: debouncedSearch.trim() || undefined,
          credential_status: statusFilter || undefined,
          credential_type: typeFilter || undefined,
          sort_order: "DESC",
        })
        if (request !== listRequest.current) return
        if (scoped) {
          setTotal(result.total)
          setTotalPages(result.totalPages)
          setRows(result.rows.filter((row) => readNumberFromRecord(row, ["scoped_device_id", "device_id"]) === deviceId))
          if (result.totalPages && page > result.totalPages) setPage(result.totalPages)
        } else {
          setRows(result.rows)
        }
        return
      }

      if (activeSection === "audit-logs") {
        const result = await listAccessAuditLogs(token, {
          page: 1,
          limit: 100,
          status: statusFilter || undefined,
        })
        setRows(result.rows)
        return
      }

      if (activeSection === "device-command-logs") {
        const result = await listAccessDeviceCommandLogs(token, {
          page: 1,
          limit: 100,
          status: statusFilter || undefined,
          commandType: typeFilter || undefined,
        })
        const rowsWithNames = await withCommandLogNames(result.rows, token)
        setRows(await withCompanyNames(rowsWithNames, token))
        return
      }

      const result = await listHikvisionSyncLogs(token, {
        page: 1,
        limit: 100,
        status: statusFilter || undefined,
        syncType: typeFilter || undefined,
        direction: directionFilter || undefined,
      })
      const devices = await listAttendanceDevices(token).catch(() => null)
      const deviceNames = new Map<string, string>()
      devices?.rows.forEach((device) => {
        const id = readNumberFromRecord(device, ["id", "device_id", "deviceId"])
        const name = readStringFromRecord(device, ["device_name", "deviceName", "name", "title"])
        if (id !== null && name) deviceNames.set(String(id), name)
      })
      const rowsWithDeviceNames = result.rows.map((row) => {
        const deviceId = readNumberFromRecord(row, ["device_id", "deviceId"])
        const deviceName = readStringFromRecord(row, ["device_name", "deviceName", "terminal_name"])
          ?? (deviceId === null ? null : deviceNames.get(String(deviceId)))
        const displayRow = { ...row }
        delete displayRow.device_id
        delete displayRow.deviceId
        displayRow.device_name = deviceName ?? "-"
        return displayRow
      })
      setRows(await withCompanyNames(rowsWithDeviceNames, token))
    } catch (errorObject) {
      if (request !== listRequest.current || (!scoped && leaveIfForbidden(errorObject))) return
      setRows([])
      setTotal(null)
      setTotalPages(null)
      setError(errorObject instanceof Error ? errorObject.message : `Failed to load ${title.toLowerCase()}.`)
    } finally {
      if (request === listRequest.current) setLoading(false)
    }
  }, [activeSection, debouncedSearch, deviceId, directionFilter, leaveIfForbidden, page, scoped, statusFilter, title, typeFilter])

  React.useEffect(() => {
    if (!canAccess) return
    void loadRows()
  }, [canAccess, loadRows])

  const filteredRows = React.useMemo(() => {
    const searchTerm = debouncedSearch.trim().toLowerCase()
    if (!searchTerm || activeSection === "access-credentials") {
      return rows
    }
    return rows.filter((row) => rowSearchText(row).includes(searchTerm))
  }, [activeSection, debouncedSearch, rows])

  const columns = React.useMemo(
    () => scoped ? DEVICE_CREDENTIAL_COLUMNS : resolveColumns(filteredRows, config.preferredColumns),
    [config.preferredColumns, filteredRows, scoped]
  )

  const openDetail = async (row: AdminRecord, index: number) => {
    const token = readStoredToken()
    if (!token) {
      setDetailError("Authentication required. Please log in again.")
      setDetailOpen(true)
      return
    }

    const id = resolveRowId(row, index)
    setDetailOpen(true)
    setDetailLoading(true)
    setDetailError(null)
    setSelectedRecord(row)
    setSelectedRoutes(null)

    try {
      const detail =
        activeSection === "access-credentials"
          ? await getAccessCredentialById(token, id, deviceId)
          : activeSection === "audit-logs"
            ? await getAccessAuditLogById(token, id)
            : activeSection === "device-command-logs"
              ? await getAccessDeviceCommandLogById(token, id)
              : await getHikvisionSyncLogById(token, id)
      if (scoped && (!detail || readNumberFromRecord(detail, ["scoped_device_id", "device_id"]) !== deviceId)) {
        throw new Error("This credential could not be loaded for the selected device.")
      }
      const mergedDetail = detail ? { ...row, ...detail } : row
      const namedDetail = activeSection === "device-command-logs"
        ? (await withCommandLogNames([mergedDetail], token))[0]
        : mergedDetail
      const displayDetail = activeSection === "device-command-logs"
        ? (await withCompanyNames([namedDetail], token))[0]
        : namedDetail
      setSelectedRecord(displayDetail)

      if (activeSection === "access-credentials" && !scoped) {
        const routes = await getAccessCredentialDeviceActionRoutes(token, id)
        setSelectedRoutes(routes)
      }
    } catch (errorObject) {
      setDetailError(errorObject instanceof Error ? errorObject.message : "Failed to load details.")
      setSelectedRecord(row)
      setSelectedRoutes(null)
    } finally {
      setDetailLoading(false)
    }
  }

  const openActionDialog = (row: AdminRecord) => {
    setActionTarget(row)
    setActionKind("disable")
    setActionReason("")
    setActionError(null)
    setActionOpen(true)
  }

  const submitAction = async () => {
    const token = readStoredToken()
    if (!token) {
      setActionError("Authentication required. Please log in again.")
      return
    }
    if (!actionTarget) {
      setActionError("Select a credential first.")
      return
    }

    const id =
      readStringFromRecord(actionTarget, ["id", "credential_id"]) ??
      String(readNumberFromRecord(actionTarget, ["id", "credential_id"]) ?? "")
    if (!id.trim()) {
      setActionError("Credential id is missing.")
      return
    }

    if (!canManageCredential(actionTarget)) {
      setActionError("Manage this shared credential in the company credential inventory.")
      return
    }

    setActionLoading(true)
    setActionError(null)
    try {
      await updateAccessCredentialStatus(token, id, actionKind, {
        reason: actionReason.trim() || undefined,
        metadata: {
          source: "dashboard-access-control",
          note: "Backend lifecycle update only. Device sync remains explicit.",
        },
      }, deviceId)
      setMessage(`${resolveCredentialActionLabel(actionKind)} completed.`)
      setActionOpen(false)
      await loadRows()
    } catch (errorObject) {
      setActionError(errorObject instanceof Error ? errorObject.message : "Credential lifecycle update failed.")
    } finally {
      setActionLoading(false)
    }
  }

  if (!canAccess) return null

  const noun = scoped ? "credentials" : title.toLowerCase()
  const fieldLabel = "text-xs font-medium text-muted-foreground"
  const iconButton =
    "inline-flex size-8 items-center justify-center rounded-md border border-transparent text-muted-foreground transition-colors focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40"
  const statusOptions =
    activeSection === "access-credentials"
      ? [
          { value: "", label: "All statuses" },
          { value: "ACTIVE", label: "Active" },
          { value: "INACTIVE", label: "Inactive" },
          { value: "LOST", label: "Lost" },
          { value: "BLOCKED", label: "Blocked" },
          { value: "DELETED", label: "Deleted" },
        ]
      : activeSection === "hikvision-sync-logs"
        ? [
            { value: "", label: "All statuses" },
            { value: "SUCCESS", label: "Success" },
            { value: "FAILED", label: "Failed" },
            { value: "PARTIAL", label: "Partial" },
          ]
        : [
            { value: "", label: "All statuses" },
            { value: "PENDING", label: "Pending" },
            { value: "SUCCESS", label: "Success" },
            { value: "FAILED", label: "Failed" },
          ]
  const detailStatusValue = detailStatus(activeSection, selectedRecord)
  const detailStatusText = detailStatusValue === null ? "-" : stringifyValue(detailStatusValue)

  const typeOptions = [
    { value: "", label: "All types" },
    { value: "CARD", label: "Card" },
    { value: "FINGERPRINT", label: "Fingerprint" },
    { value: "FACE", label: "Face" },
    { value: "PASSWORD", label: "Password" },
    { value: "PIN", label: "PIN" },
    { value: "QR", label: "QR" },
  ]
  const directionOptions = [
    { value: "", label: "All directions" },
    { value: "PULL", label: "Pull" },
    { value: "PUSH", label: "Push" },
  ]
  const optionLabel = (options: { value: string; label: string }[], value: string) =>
    options.find((option) => option.value === value)?.label ?? value
  const changeType = (value: string) => {
    setTypeFilter(value)
    setPage(1)
  }
  const changeStatus = (value: string) => {
    setStatusFilter(value)
    setPage(1)
  }
  const typeLabel =
    activeSection === "access-credentials" ? "Type" : activeSection === "device-command-logs" ? "Command type" : "Sync type"
  const activeFilters: PageShellActiveFilter[] = []
  if (typeFilter) {
    activeFilters.push({
      key: "type",
      label: `${typeLabel}: ${activeSection === "access-credentials" ? optionLabel(typeOptions, typeFilter) : typeFilter}`,
      clear: () => changeType(""),
    })
  }
  if (directionFilter) {
    activeFilters.push({ key: "direction", label: `Direction: ${optionLabel(directionOptions, directionFilter)}`, clear: () => setDirectionFilter("") })
  }
  if (statusFilter) {
    activeFilters.push({ key: "status", label: `Status: ${optionLabel(statusOptions, statusFilter)}`, clear: () => changeStatus("") })
  }
  const clearFilters = () => {
    changeType("")
    setDirectionFilter("")
    changeStatus("")
  }

  const filterFields = (
    <>
      {activeSection === "access-credentials" ? (
        <PageShellField label="Type">
          <FluentSelect
            ariaLabel="Filter credentials by type"
            size="small"
            className="w-full"
            value={typeFilter}
            onChange={changeType}
            placeholder="All types"
            options={typeOptions}
          />
        </PageShellField>
      ) : activeSection === "device-command-logs" ? (
        <PageShellField label="Command type">
          <Input
            size="small"
            className="w-full"
            placeholder="All commands"
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value)}
          />
        </PageShellField>
      ) : activeSection === "hikvision-sync-logs" ? (
        <>
          <PageShellField label="Sync type">
            <Input
              size="small"
              className="w-full"
              placeholder="All sync types"
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value)}
            />
          </PageShellField>
          <PageShellField label="Direction">
            <FluentSelect
              ariaLabel="Filter by sync direction"
              size="small"
              className="w-full"
              value={directionFilter}
              onChange={setDirectionFilter}
              placeholder="All directions"
              options={directionOptions}
            />
          </PageShellField>
        </>
      ) : null}
      <PageShellField label="Status">
        <FluentSelect
          ariaLabel="Filter by status"
          size="small"
          className="w-full"
          value={statusFilter}
          onChange={changeStatus}
          placeholder="All statuses"
          options={statusOptions}
        />
      </PageShellField>
    </>
  )
  const recordCount = scoped ? (total ?? rows.length) : rows.length
  const countText =
    loading && rows.length === 0
      ? "Loading…"
      : !scoped && filteredRows.length !== rows.length
        ? `${filteredRows.length} of ${rows.length} records`
        : `${recordCount} ${recordCount === 1 ? "record" : "records"}`
  const filters = (
    <PageShellToolbar
      search={
        <FluentSearchBox
          size="small"
          aria-label={`Search ${noun}`}
          className="w-full !max-w-none"
          placeholder={`Search ${noun}…`}
          value={search}
          onChange={(_event, data) => {
            setSearch(data.value)
            setPage(1)
          }}
        />
      }
      filters={filterFields}
      activeFilters={activeFilters}
      onClearFilters={clearFilters}
      summary={heading ? <><h2 className="inline font-semibold text-foreground">{heading}</h2> · {countText}</> : countText}
      actions={toolbarActions}
      onRefresh={() => void loadRows()}
      refreshing={loading}
    />
  )

  const content = (
    <>
      {!scoped && (
        <PageShellHeader
          title={title}
          description={config.description}
          icon={SECTION_ICONS[activeSection]}
          dense
        />
      )}
      {error ? (
        scoped ? (
          <div className="px-4 py-3 sm:px-6">
            <ProfileErrorState message={error} onRetry={() => void loadRows()} />
          </div>
        ) : (
          <div role="alert" className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700 sm:px-6 dark:border-rose-900/60 dark:bg-rose-950/25 dark:text-rose-300">
            {error}
          </div>
        )
      ) : null}

      {filters}

      <ResizableTable
        title={scoped ? "Credential" : title}
        data={filteredRows}
        columns={[
          ...columns.map((column) => ({
            key: column,
            label: prettifyLabel(column),
            defaultWidth: activityColumnWidth(column),
            sortable: !scoped,
            render: (row: AdminRecord) =>
              isStatusColumn(column) ? <StatusValue value={row[column]} /> : stringifyValue(row[column]),
          })),
          {
            key: "actions",
            label: "Actions",
            defaultWidth: activeSection === "access-credentials" && canManageCredentials ? 110 : 90,
            sortable: false,
            render: (row: AdminRecord) => (
              <div className="flex justify-end gap-0.5" onClick={(event) => event.stopPropagation()}>
                <button
                  type="button"
                  className={cn(iconButton, "hover:border-border hover:bg-muted hover:text-foreground")}
                  aria-label="View details"
                  title="View details"
                  onClick={() => void openDetail(row, filteredRows.indexOf(row))}
                >
                  <Eye20Regular className="size-4" />
                </button>
                {activeSection === "access-credentials" && canManageCredential(row) ? (
                  <button
                    type="button"
                    className={cn(iconButton, "hover:border-primary/20 hover:bg-primary/10 hover:text-primary")}
                    aria-label="Manage credential status"
                    title="Change status"
                    onClick={() => openActionDialog(row)}
                  >
                    <ShieldCheckmark20Regular className="size-4" />
                  </button>
                ) : null}
              </div>
            ),
          },
        ]}
        itemsPerPage={PAGE_SIZE}
        showSort={false}
        page={scoped ? page : undefined}
        totalPages={scoped ? totalPages : undefined}
        totalItems={scoped ? total : undefined}
        onPageChange={scoped ? setPage : undefined}
        loading={loading}
        showExport={false}
        enableColumnVisibility
        compact
        modern
        fluent
        hiddenColumnKeys={activeSection === "hikvision-sync-logs" ? ["id", "company_id", "companyId"] : ["id"]}
        storageKey={scoped ? "device-biometric-access" : `access-control-${activeSection}`}
        emptyContent={`No ${noun} found.`}
        showToolbar={false}
        fillHeight
        pinFirstColumn
        className="[&>div:last-child]:mb-2 [&>div:last-child:not(:has(table))]:px-4 sm:[&>div:last-child:not(:has(table))]:px-6"
        frameClassName="rounded-none border-0 shadow-none"
      />

      <AppDrawer
        open={detailOpen}
        onOpenChange={setDetailOpen}
        icon={React.createElement(SECTION_ICONS[activeSection])}
        title={DETAIL_TITLES[activeSection]}
        description={detailSubject(activeSection, selectedRecord, scoped)}
        headerAside={detailStatusText === "-" ? undefined : (
          <RecordStatusTag status={detailStatusText} tone={activityStatusTone(detailStatusText)} />
        )}
        footer={
          <Button type="button" variant="outline" onClick={() => setDetailOpen(false)}>
            Close
          </Button>
        }
      >
        {detailError ? (
          <div className="mb-4">
            <ProfileErrorState message={detailError} />
          </div>
        ) : null}
        {detailLoading ? (
          <ProfileLoadingState label="Loading details…" />
        ) : (
          <AccessControlDetailContent
            section={activeSection}
            record={selectedRecord}
            routes={selectedRoutes}
            scoped={scoped}
          />
        )}
      </AppDrawer>

      <AppDrawer
        open={actionOpen}
        onOpenChange={setActionOpen}
        size="sm"
        icon={<ShieldCheckmark20Regular />}
        title="Manage credential lifecycle"
        description={scoped
          ? "Saves the status, then shows the device sync result."
          : "Changes the credential record only. Enable, disable or remove it on devices from the device page."}
        busy={actionLoading}
        dirty={Boolean(actionReason.trim())}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => setActionOpen(false)}
              disabled={actionLoading}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void submitAction()}
              disabled={actionLoading}
            >
              {actionLoading ? <FluentLoadingIndicator className="h-3.5 w-3.5 animate-spin" /> : null}
              {actionLoading ? "Updating…" : resolveCredentialActionLabel(actionKind)}
            </Button>
          </>
        }
      >
        {actionError ? (
          <div className="mb-4">
            <ProfileErrorState message={actionError} />
          </div>
        ) : null}
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Action</span>
            <FluentSelect
              ariaLabel="Action"
              className="w-full"
              value={actionKind}
              onChange={(value) => setActionKind(value as CredentialLifecycleAction)}
              options={[
                { value: "enable", label: "Enable" },
                { value: "disable", label: "Disable" },
                { value: "block", label: "Block" },
                { value: "lost", label: "Mark lost" },
                { value: "revoke", label: "Revoke" },
              ]}
            />
          </div>
          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Reason (optional)</span>
            <Textarea
              className="min-h-24"
              placeholder="Why is the status changing?"
              value={actionReason}
              onChange={(event) => setActionReason(event.target.value)}
            />
          </label>
        </div>
      </AppDrawer>
    </>
  )

  return scoped ? content : <PageShell className="overflow-hidden" spacing="tight">{content}</PageShell>
}
