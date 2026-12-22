"use client"

import * as React from "react"
import Link from "next/link"
import { ArrowLeftIcon, DoorOpenIcon, MonitorSmartphoneIcon, ScanSearchIcon, ShieldCheckIcon, UserPlusIcon, UsersIcon } from "lucide-react"
import {
  Add16Regular,
  ArrowClockwise16Regular,
  ArrowSync16Regular,
  Delete16Regular,
  Info16Regular,
} from "@fluentui/react-icons"

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { PageShell, PageShellBody, PageShellHeader, PageShellTabs } from "@/components/dashboard/page-shell"
import { PageShellToolbar } from "@/components/dashboard/page-shell-toolbar"
import { FluentSearchBox } from "@/components/common/fluent-search-box"
import { ResizableTable, type Column } from "@/components/ui/resizable-table"
import { ServerSearchSelect, type ServerSearchFn } from "@/components/ui/server-search-select"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import {
  ProfileErrorState,
  ProfileLoadingState,
  ProfileNotice,
  RecordStatusTag,
} from "@/components/dashboard/employee-profile/profile-kit"
import { useFluentToastState } from "@/components/ui/use-fluent-toast-state"
import {
  assignAccessGroupDevices,
  assignAccessGroupDoors,
  assignAccessGroupEmployees,
  getAccessControlResourceById,
  listAttendanceDevices,
  listAccessControlResources,
  listAccessGroupDevices,
  listEmployees,
  removeAccessGroupDevice,
  listAccessGroupDoors,
  listAccessGroupEmployees,
  removeAccessGroupDoor,
  searchAccessControlResources,
  searchAccessOrganizationEmployees,
  searchAttendanceDevices,
  syncAccessGroup,
  previewAccessGroup,
  type AccessGroupPreview,
  previewEffectiveDeviceAccess,
  type EffectiveDeviceAccess,
  listGroupReconciliationOperations,
  type AccessReconciliationOperation,
  inspectAccessReconciliationDevice,
  type AccessReconciliationInspection,
  type AdminRecord,
} from "@/lib/admin-api"
import {
  EmployeeAccessRemovalDialog,
  type EmployeeAccessRemovalTarget,
} from "@/components/dashboard/employee-access-removal-dialog"
import { AUTH_STORAGE_KEYS } from "@/utils/constants"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { ManageEmployeeAccessButton, useCanManageEmployeeAccess } from "./manage-employee-access"

const TOKEN_STORAGE_KEY = "hrms.admin.accessToken"

/** The session token for a picker search; a missing one shows as a load error. */
function requireToken() {
  const token = readStoredToken()
  if (!token) throw new Error("Authentication required. Please log in again.")
  return token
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

function looksLikeIdentifier(value: string | null) {
  if (!value) {
    return false
  }

  const trimmed = value.trim()
  if (!trimmed) {
    return false
  }

  return /^[0-9]+$/.test(trimmed) || /^[A-Z0-9_-]+$/i.test(trimmed)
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

function stringifyValue(value: unknown) {
  if (value === null || value === undefined) return "-"
  if (typeof value === "boolean") return value ? "Yes" : "No"
  if (typeof value === "number") return String(value)
  if (typeof value === "string") {
    const trimmed = value.trim()
    if (!trimmed) return "-"
    if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) {
      return formatDateTime(trimmed)
    }
    return trimmed
  }
  if (Array.isArray(value)) return value.length ? `${value.length} item(s)` : "-"
  if (typeof value === "object") return "Available"
  return "-"
}

function resolveColumns(rows: AdminRecord[], preferred: string[]) {
  const keySet = new Set<string>()
  rows.forEach((row) => Object.keys(row).forEach((key) => keySet.add(key)))
  const ordered = preferred.filter((key) => keySet.has(key))
  const extras = Array.from(keySet).filter((key) => !ordered.includes(key)).sort((a, b) => a.localeCompare(b))
  return [...ordered, ...extras].slice(0, 6)
}

/** Edge-to-edge ResizableTable look used inside a flush PageShellBody (as on the Employees list). */
const FLUSH_TABLE_PROPS = {
  compact: true,
  modern: true,
  fluent: true,
  showSort: false,
  showExport: false,
  className: "[&>div:last-child]:mb-2 [&>div:last-child:not(:has(table))]:px-4 sm:[&>div:last-child:not(:has(table))]:px-6",
  frameClassName: "rounded-none border-0 shadow-none",
} as const

const MESSAGE_ROW = "border-b border-border px-4 py-2 text-sm sm:px-6"

function recordColumns(
  keys: string[],
  renderActions: (row: AdminRecord) => React.ReactNode,
): Column<AdminRecord>[] {
  return [
    ...keys.map((key) => ({
      key,
      label: prettifyLabel(key),
      defaultWidth: 160,
      sortable: false,
      render: (row: AdminRecord) => {
        const value = row[key]
        return key === "status" && typeof value === "string" && value.trim()
          ? <RecordStatusTag status={value} />
          : stringifyValue(value)
      },
    })),
    { key: "actions", label: "Actions", defaultWidth: 110, sortable: false, render: renderActions },
  ]
}

function InfoTip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={label}
            className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground hover:text-primary"
          />
        }
      >
        <Info16Regular aria-hidden="true" />
      </TooltipTrigger>
      <TooltipContent side="top" align="start" className="max-w-72 text-left leading-relaxed">
        {children}
      </TooltipContent>
    </Tooltip>
  )
}

/** Section heading strip above an edge-to-edge table. */
function SectionStrip({ title, meta, actions }: { title: string; meta?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-y border-border bg-muted/[0.12] px-4 py-2 sm:px-6">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        {meta}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-1.5">{actions}</div> : null}
    </div>
  )
}

function DetailList({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="grid gap-x-8 sm:grid-cols-2">
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between gap-4 border-b border-border py-2.5">
          <dt className="shrink-0 text-sm text-muted-foreground">{label}</dt>
          <dd className="min-w-0 break-words text-right text-sm font-medium text-foreground">{value || "-"}</dd>
        </div>
      ))}
    </dl>
  )
}

function RightsList({ rights, empty }: { rights: EffectiveDeviceAccess["desired_rights"]; empty: string }) {
  if (!rights.length) return <p className="text-sm text-muted-foreground">{empty}</p>
  return (
    <ul className="divide-y divide-border border-y border-border text-sm">
      {rights.map((right) => (
        <li key={`${right.door_no}-${right.template_no}`} className="py-2">
          <span className="font-medium text-foreground">{right.door_name}</span>
          <span className="text-muted-foreground"> · {right.template_name} · {right.groups.map((group) => group.name).join(", ")}</span>
        </li>
      ))}
    </ul>
  )
}

/** Permission check only: the page-level button has no employee chosen yet. */
const GROUP_ACCESS_ENTRY = {}

export function AccessGroupDetailView({ groupId }: { groupId: string }) {
  const actor = useDashboardActor()
  const [group, setGroup] = React.useState<AdminRecord | null>(null)
  const [assignedDoors, setAssignedDoors] = React.useState<AdminRecord[]>([])
  const [assignedDevices, setAssignedDevices] = React.useState<AdminRecord[]>([])
  const [employees, setEmployees] = React.useState<AdminRecord[]>([])
  const [allEmployees, setAllEmployees] = React.useState<AdminRecord[]>([])
  const [templates, setTemplates] = React.useState<AdminRecord[]>([])
  const [devices, setDevices] = React.useState<AdminRecord[]>([])
  const [loading, setLoading] = React.useState(true)
  const [message, setMessage] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  useFluentToastState(message, setMessage, "success")
  const [assignOpen, setAssignOpen] = React.useState(false)
  const [selectedDoorId, setSelectedDoorId] = React.useState("")
  // The chosen door's record, for the device it belongs to.
  const [pickedDoor, setPickedDoor] = React.useState<AdminRecord | null>(null)
  const [selectedTemplateId, setSelectedTemplateId] = React.useState("")
  const [assigning, setAssigning] = React.useState(false)
  const [removingDoorId, setRemovingDoorId] = React.useState("")
  const [assignError, setAssignError] = React.useState<string | null>(null)
  const [removeConfirmOpen, setRemoveConfirmOpen] = React.useState(false)
  const [removeError, setRemoveError] = React.useState<string | null>(null)
  const [doorPendingRemoval, setDoorPendingRemoval] = React.useState<AdminRecord | null>(null)
  const [assignDeviceOpen, setAssignDeviceOpen] = React.useState(false)
  const [selectedDeviceId, setSelectedDeviceId] = React.useState("")
  const [assignDeviceError, setAssignDeviceError] = React.useState<string | null>(null)
  const [assigningDevice, setAssigningDevice] = React.useState(false)
  const [removeDeviceConfirmOpen, setRemoveDeviceConfirmOpen] = React.useState(false)
  const [removeDeviceError, setRemoveDeviceError] = React.useState<string | null>(null)
  const [devicePendingRemoval, setDevicePendingRemoval] = React.useState<AdminRecord | null>(null)
  const [removingDeviceId, setRemovingDeviceId] = React.useState("")
  const [assignEmployeeOpen, setAssignEmployeeOpen] = React.useState(false)
  const [selectedEmployeeId, setSelectedEmployeeId] = React.useState("")
  const [assignEmployeeError, setAssignEmployeeError] = React.useState<string | null>(null)
  const [assigningEmployee, setAssigningEmployee] = React.useState(false)
  const [removalOpen, setRemovalOpen] = React.useState(false)
  const [removalTarget, setRemovalTarget] = React.useState<EmployeeAccessRemovalTarget | null>(null)
  const [activeTab, setActiveTab] = React.useState<"details" | "doors" | "devices" | "employees">("details")
  const [doorSearch, setDoorSearch] = React.useState("")
  const [deviceSearch, setDeviceSearch] = React.useState("")
  const [employeeSearch, setEmployeeSearch] = React.useState("")
  const [syncingGroup, setSyncingGroup] = React.useState(false)
  const [preview, setPreview] = React.useState<AccessGroupPreview | null>(null)
  const [previewError, setPreviewError] = React.useState<string | null>(null)
  const [effectiveAccess, setEffectiveAccess] = React.useState<EffectiveDeviceAccess | null>(null)
  const [effectiveAfterRemoval, setEffectiveAfterRemoval] = React.useState<EffectiveDeviceAccess | null>(null)
  const [effectiveError, setEffectiveError] = React.useState<string | null>(null)
  const [effectiveLoading, setEffectiveLoading] = React.useState(false)
  const [operations, setOperations] = React.useState<AccessReconciliationOperation[] | null>(null)
  const [operationsError, setOperationsError] = React.useState<string | null>(null)
  const [operationsLoading, setOperationsLoading] = React.useState(false)
  const [inspection, setInspection] = React.useState<AccessReconciliationInspection | null>(null)
  const [inspectionLoading, setInspectionLoading] = React.useState(false)
  const [inspectionError, setInspectionError] = React.useState<string | null>(null)
  const [effectiveOpen, setEffectiveOpen] = React.useState(false)
  const [inspectionOpen, setInspectionOpen] = React.useState(false)

  const fetchGroupData = React.useCallback(async () => {
    const token = readStoredToken()
    if (!token) {
      setError("Authentication required. Please log in again.")
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)
    setPreview(null)
    setPreviewError(null)
    setOperations(null)
    setOperationsError(null)
    setInspection(null)
    setInspectionError(null)
    setEffectiveAccess(null)
    setEffectiveAfterRemoval(null)
    setEffectiveError(null)
    try {
      const [groupRecord, groupDoorRows, groupDeviceRows, employeeRows, deviceRows, allEmployeeRows, templateRows] =
        await Promise.all([
          getAccessControlResourceById(token, "groups", groupId),
          listAccessGroupDoors(token, groupId),
          listAccessGroupDevices(token, groupId),
          listAccessGroupEmployees(token, groupId),
          listAttendanceDevices(token, {
            page: 1,
            limit: 100,
            sortBy: "created_at",
            sortOrder: "DESC",
          }),
          listEmployees(token, {
            page: 1,
            limit: 100,
            sortBy: "created_at",
            sortOrder: "DESC",
          }),
          listAccessControlResources(token, "schedule-templates", {
            page: 1,
            limit: 100,
            sortBy: "created_at",
            sortOrder: "DESC",
          }),
        ])

      setGroup(groupRecord)
      setAssignedDoors(groupDoorRows)
      setAssignedDevices(groupDeviceRows)
      setEmployees(employeeRows)
      setDevices(deviceRows.rows)
      setAllEmployees(allEmployeeRows.rows)
      setTemplates(templateRows.rows)
      try {
        setPreview(await previewAccessGroup(token, groupId))
      } catch (previewFailure) {
        setPreviewError(previewFailure instanceof Error ? previewFailure.message : "Unable to check access readiness.")
      }
    } catch (errorObject) {
      setError(errorObject instanceof Error ? errorObject.message : "Failed to load group details.")
    } finally {
      setLoading(false)
    }
  }, [groupId])

  React.useEffect(() => {
    void fetchGroupData()
  }, [fetchGroupData])

  const [manageAccessOpen, setManageAccessOpen] = React.useState(false)
  const canManageEmployeeAccess = useCanManageEmployeeAccess(GROUP_ACCESS_ENTRY)
  const groupName = React.useMemo(
    () => readStringFromRecord(group ?? {}, ["group_name", "groupName", "name"]) ?? `Group ${groupId}`,
    [group, groupId]
  )

  const assignedDoorIds = React.useMemo(
    () =>
      new Set(
        assignedDoors
          .map((door) => readNumberFromRecord(door, ["door_id", "doorId", "id"]))
          .filter((doorId): doorId is number => doorId !== null)
      ),
    [assignedDoors]
  )

  const selectedDoorRecord =
    pickedDoor && selectedDoorId && String(readNumberFromRecord(pickedDoor, ["id", "door_id", "doorId"])) === selectedDoorId
      ? pickedDoor
      : null

  const assignedDeviceIds = React.useMemo(
    () =>
      new Set(
        assignedDevices
          .map((device) => readNumberFromRecord(device, ["device_id", "deviceId", "id"]))
          .filter((deviceId): deviceId is number => deviceId !== null)
      ),
    [assignedDevices]
  )

  const deviceDisplayRows = React.useMemo(
    () =>
      assignedDevices.map((device) => {
        const deviceId = readNumberFromRecord(device, ["device_id", "deviceId", "id"])
        const matchedDevice =
          deviceId === null
            ? null
            : devices.find((entry) => readNumberFromRecord(entry, ["id", "device_id"]) === deviceId) ?? null

        return {
          ...device,
          device_id: deviceId ?? device.device_id ?? device.deviceId,
          device_name:
            readStringFromRecord(device, ["device_name", "deviceName", "name"]) ??
            readStringFromRecord(matchedDevice ?? {}, ["device_name", "deviceName", "name"]) ??
            (deviceId !== null ? `Device ${deviceId}` : "-"),
          device_code:
            readStringFromRecord(device, ["device_code", "deviceCode"]) ??
            readStringFromRecord(matchedDevice ?? {}, ["device_code", "deviceCode"]) ??
            "-",
          access_group_name:
            readStringFromRecord(device, ["access_group_name", "accessGroupName", "group_name", "groupName"]) ??
            groupName,
        }
      }),
    [assignedDevices, devices, groupName]
  )

  const doorDisplayRows = React.useMemo(
    () =>
      assignedDoors.map((door) => {
        const deviceId = readNumberFromRecord(door, ["device_id", "deviceId"])
        const matchedDevice =
          deviceId === null
            ? null
            : devices.find((device) => readNumberFromRecord(device, ["id", "device_id"]) === deviceId) ?? null

        const templateId = readNumberFromRecord(door, ["schedule_template_id", "scheduleTemplateId"])
        const matchedTemplate =
          templateId === null
            ? null
            : templates.find((template) => readNumberFromRecord(template, ["id", "template_id", "templateId"]) === templateId) ?? null

        return {
          ...door,
          device_name:
            readStringFromRecord(door, ["device_name", "deviceName"]) ??
            readStringFromRecord(matchedDevice ?? {}, ["device_name", "deviceName", "name"]) ??
            (deviceId !== null ? `Device ${deviceId}` : "-"),
          schedule_template_name:
            readStringFromRecord(door, ["schedule_template_name", "scheduleTemplateName", "template_name", "templateName"]) ??
            readStringFromRecord(matchedTemplate ?? {}, ["template_name", "templateName", "name"]) ??
            (templateId !== null ? `Template ${templateId}` : "-"),
          access_group_name:
            readStringFromRecord(door, ["access_group_name", "accessGroupName", "group_name", "groupName"]) ??
            groupName,
          access_group_id:
            readNumberFromRecord(door, ["access_group_id", "accessGroupId", "group_id", "groupId"]) ??
            Number(groupId),
        }
      }),
    [assignedDoors, devices, groupId, groupName, templates]
  )

  const employeeDisplayRows = React.useMemo(
    () =>
      employees.map((employee) => {
        const employeeId = readNumberFromRecord(employee, ["employee_id", "employeeId", "id"])
        const employeeNo =
          readStringFromRecord(employee, ["employee_no", "employee_number", "employeeNumber", "name"]) ?? null
        const matchedEmployee =
          allEmployees.find((entry) => {
            const candidateId = readNumberFromRecord(entry, ["id", "employee_id", "employeeId"])
            const candidateNo =
              readStringFromRecord(entry, ["employee_no", "employee_number", "employeeNumber"]) ?? null

            if (employeeId !== null && candidateId === employeeId) {
              return true
            }

            if (employeeNo && candidateNo && candidateNo === employeeNo) {
              return true
            }

            return false
          }) ?? null

        const employeeNameParts = [
          readStringFromRecord(matchedEmployee ?? {}, ["first_name"]),
          readStringFromRecord(matchedEmployee ?? {}, ["middle_name"]),
          readStringFromRecord(matchedEmployee ?? {}, ["last_name"]),
        ].filter(Boolean)

        const directEmployeeName = readStringFromRecord(employee, [
          "employee_name",
          "employeeName",
          "full_name",
          "display_name",
        ])

        return {
          ...employee,
          resolved_employee_id:
            employeeId ??
            readNumberFromRecord(matchedEmployee ?? {}, ["id", "employee_id", "employeeId"]),
          resolved_employee_no:
            employeeNo ??
            readStringFromRecord(matchedEmployee ?? {}, ["employee_no", "employee_number", "employeeNumber"]),
          employee_name:
            (employeeNameParts.length > 0 ? employeeNameParts.join(" ") : null) ??
            readStringFromRecord(matchedEmployee ?? {}, ["full_name", "display_name", "name"]) ??
            (directEmployeeName && !looksLikeIdentifier(directEmployeeName) ? directEmployeeName : null) ??
            "-",
          access_group_name:
            readStringFromRecord(employee, ["access_group_name", "accessGroupName", "group_name", "groupName"]) ??
            groupName,
        }
      }),
    [allEmployees, employees, groupName]
  )

  const assignedEmployeeKeys = React.useMemo(
    () =>
      new Set(
        employeeDisplayRows.flatMap((employee) => {
          const keys: string[] = []
          const employeeId = readNumberFromRecord(employee, ["resolved_employee_id", "employee_id", "employeeId", "id"])
          const employeeNo = readStringFromRecord(employee, [
            "resolved_employee_no",
            "employee_no",
            "employee_number",
            "employeeNumber",
          ])
          if (employeeId !== null) {
            keys.push(`id:${employeeId}`)
          }
          if (employeeNo) {
            keys.push(`no:${employeeNo}`)
          }
          return keys
        })
      ),
    [employeeDisplayRows]
  )

  const organizationId = readNumberFromRecord(group ?? {}, ["organization_id", "organizationId"])

  const searchDoors = React.useCallback<ServerSearchFn<AdminRecord>>(async (query, { page, limit, signal }) => {
    const result = await searchAccessControlResources(requireToken(), "doors", { search: query, page, limit }, signal)
    return { items: result.rows, hasMore: result.hasMore }
  }, [])

  const searchTemplates = React.useCallback<ServerSearchFn<AdminRecord>>(async (query, { page, limit, signal }) => {
    const result = await searchAccessControlResources(
      requireToken(),
      "schedule-templates",
      { search: query, page, limit },
      signal,
    )
    return { items: result.rows, hasMore: result.hasMore }
  }, [])

  const searchDevices = React.useCallback<ServerSearchFn<AdminRecord>>(async (query, { page, limit, signal }) => {
    const result = await searchAttendanceDevices(requireToken(), { search: query, page, limit }, signal)
    return { items: result.rows, hasMore: result.hasMore }
  }, [])

  const searchOrganizationMembers = React.useCallback<ServerSearchFn<AdminRecord>>(
    async (query, { page, limit, signal }) => {
      if (organizationId === null) return { items: [], hasMore: false }
      const result = await searchAccessOrganizationEmployees(
        requireToken(),
        organizationId,
        { search: query, page, limit },
        signal,
      )
      return { items: result.rows, hasMore: result.hasMore }
    },
    [organizationId],
  )

  const deviceNameById = React.useMemo(
    () =>
      new Map(
        devices.flatMap((device) => {
          const deviceId = readNumberFromRecord(device, ["id", "device_id"])
          const deviceName = readStringFromRecord(device, ["device_name", "deviceName", "name"])
          return deviceId === null || !deviceName ? [] : [[deviceId, deviceName] as const]
        }),
      ),
    [devices],
  )

  const doorColumns = React.useMemo(
    () =>
      resolveColumns(doorDisplayRows, [
        "door_name",
        "doorName",
        "door_no",
        "doorNo",
        "device_name",
        "schedule_template_name",
        "access_group_name",
        "access_group_id",
        "created_at",
      ]),
    [doorDisplayRows]
  )

  const employeeColumns = React.useMemo(
    () =>
      resolveColumns(employeeDisplayRows, [
        "employee_no",
        "employee_number",
        "employee_name",
        "status",
        "access_group_name",
        "assigned_at",
        "created_at",
        "email",
      ]),
    [employeeDisplayRows]
  )

  const deviceColumns = React.useMemo(
    () =>
      resolveColumns(deviceDisplayRows, [
        "device_name",
        "device_code",
        "device_id",
        "status",
        "branch_name",
        "created_at",
      ]),
    [deviceDisplayRows]
  )

  const filteredDoorRows = React.useMemo(() => {
    const normalizedSearch = doorSearch.trim().toLowerCase()
    if (!normalizedSearch) {
      return doorDisplayRows
    }

    return doorDisplayRows.filter((door) =>
      [
        readStringFromRecord(door, ["door_name", "doorName", "name"]),
        readStringFromRecord(door, ["door_no", "doorNo"]),
        readStringFromRecord(door, ["device_name"]),
        readStringFromRecord(door, ["schedule_template_name"]),
      ]
        .filter(Boolean)
        .some((value) => value?.toLowerCase().includes(normalizedSearch))
    )
  }, [doorDisplayRows, doorSearch])

  const filteredDeviceRows = React.useMemo(() => {
    const normalizedSearch = deviceSearch.trim().toLowerCase()
    if (!normalizedSearch) {
      return deviceDisplayRows
    }

    return deviceDisplayRows.filter((device) =>
      [
        readStringFromRecord(device, ["device_name", "deviceName", "name"]),
        readStringFromRecord(device, ["device_code", "deviceCode"]),
        readStringFromRecord(device, ["status"]),
      ]
        .filter(Boolean)
        .some((value) => value?.toLowerCase().includes(normalizedSearch))
    )
  }, [deviceDisplayRows, deviceSearch])

  const filteredEmployeeRows = React.useMemo(() => {
    const normalizedSearch = employeeSearch.trim().toLowerCase()
    if (!normalizedSearch) {
      return employeeDisplayRows
    }

    return employeeDisplayRows.filter((employee) =>
      [
        readStringFromRecord(employee, ["employee_no", "employee_number", "employeeNumber"]),
        readStringFromRecord(employee, ["employee_name"]),
        readStringFromRecord(employee, ["access_group_name"]),
        readStringFromRecord(employee, ["status"]),
      ]
        .filter(Boolean)
        .some((value) => value?.toLowerCase().includes(normalizedSearch))
    )
  }, [employeeDisplayRows, employeeSearch])

  const onAssignDoor = async () => {
    const token = readStoredToken()
    if (!token) {
      setAssignError("Authentication required. Please log in again.")
      return
    }
    if (!selectedDoorId) {
      setAssignError("Select a door to assign.")
      return
    }
    if (!selectedTemplateId) {
      setAssignError("Select a schedule template for this door.")
      return
    }

    setAssigning(true)
    setAssignError(null)
    try {
      await assignAccessGroupDoors(token, groupId, [
        {
          door_id: selectedDoorId,
          schedule_template_id: selectedTemplateId,
          device_id: readNumberFromRecord(selectedDoorRecord ?? {}, ["device_id", "deviceId"]),
        },
      ])
      setMessage("Door assigned successfully.")
      setError(null)
      setAssignOpen(false)
      setSelectedDoorId("")
      setSelectedTemplateId("")
      await fetchGroupData()
    } catch (errorObject) {
      setAssignError(errorObject instanceof Error ? errorObject.message : "Failed to assign door.")
    } finally {
      setAssigning(false)
    }
  }

  const onAssignDevice = async () => {
    const token = readStoredToken()
    if (!token) {
      setAssignDeviceError("Authentication required. Please log in again.")
      return
    }
    if (!selectedDeviceId) {
      setAssignDeviceError("Select a device to assign.")
      return
    }

    setAssigningDevice(true)
    setAssignDeviceError(null)
    try {
      await assignAccessGroupDevices(token, groupId, [selectedDeviceId])
      setMessage("Device assigned successfully.")
      setError(null)
      setAssignDeviceOpen(false)
      setSelectedDeviceId("")
      await fetchGroupData()
    } catch (errorObject) {
      setAssignDeviceError(errorObject instanceof Error ? errorObject.message : "Failed to assign device.")
    } finally {
      setAssigningDevice(false)
    }
  }

  const requestRemoveDoor = (door: AdminRecord) => {
    setDoorPendingRemoval(door)
    setRemoveError(null)
    setRemoveConfirmOpen(true)
  }

  const onRemoveDoor = async () => {
    const token = readStoredToken()
    if (!token) {
      setRemoveError("Authentication required. Please log in again.")
      return
    }

    if (!doorPendingRemoval) {
      setRemoveError("Select a door to remove.")
      return
    }

    const doorId = readNumberFromRecord(doorPendingRemoval, ["door_id", "doorId", "id"])
    if (doorId === null) {
      setRemoveError("This door does not have a valid id.")
      return
    }

    setRemovingDoorId(String(doorId))
    setRemoveError(null)
    try {
      await removeAccessGroupDoor(token, groupId, doorId)
      setMessage("Door removed from group.")
      setError(null)
      setRemoveConfirmOpen(false)
      setDoorPendingRemoval(null)
      await fetchGroupData()
    } catch (errorObject) {
      setRemoveError(errorObject instanceof Error ? errorObject.message : "Failed to remove door.")
    } finally {
      setRemovingDoorId("")
    }
  }

  const requestRemoveDevice = (device: AdminRecord) => {
    setDevicePendingRemoval(device)
    setRemoveDeviceError(null)
    setRemoveDeviceConfirmOpen(true)
  }

  const onRemoveDevice = async () => {
    const token = readStoredToken()
    if (!token) {
      setRemoveDeviceError("Authentication required. Please log in again.")
      return
    }

    if (!devicePendingRemoval) {
      setRemoveDeviceError("Select a device to remove.")
      return
    }

    const deviceId = readNumberFromRecord(devicePendingRemoval, ["device_id", "deviceId", "id"])
    if (deviceId === null) {
      setRemoveDeviceError("This device does not have a valid id.")
      return
    }

    setRemovingDeviceId(String(deviceId))
    setRemoveDeviceError(null)
    try {
      await removeAccessGroupDevice(token, groupId, deviceId)
      setMessage("Device removed from group.")
      setError(null)
      setRemoveDeviceConfirmOpen(false)
      setDevicePendingRemoval(null)
      await fetchGroupData()
    } catch (errorObject) {
      setRemoveDeviceError(errorObject instanceof Error ? errorObject.message : "Failed to remove device.")
    } finally {
      setRemovingDeviceId("")
    }
  }

  const onSyncGroup = async () => {
    const token = readStoredToken()
    if (!token) {
      setError("Authentication required. Please log in again.")
      return
    }

    setSyncingGroup(true)
    setError(null)
    try {
      const response = await syncAccessGroup(token, groupId)
      const result = response && typeof response === "object" ? response as AdminRecord : {}
      const rows = Array.isArray(result.results) ? result.results : []
      const failed = rows.filter((row) => row && typeof row === "object" && (row as AdminRecord).status === "FAILED").length
      const skipped = rows.filter((row) => row && typeof row === "object" && (row as AdminRecord).status === "SKIPPED").length
      setMessage(failed || skipped ? `Group sync completed with ${failed} failed and ${skipped} skipped result(s). Review device audit logs.` : `Group sync completed for ${rows.length} result(s).`)
    } catch (errorObject) {
      setError(errorObject instanceof Error ? errorObject.message : "Failed to sync group.")
    } finally {
      setSyncingGroup(false)
    }
  }

  const onPreviewEffective = async (employeeId: number, deviceId: number) => {
    const token = readStoredToken()
    if (!token) { setEffectiveError("Authentication required. Please log in again."); return }
    setEffectiveLoading(true)
    setEffectiveAccess(null)
    setEffectiveAfterRemoval(null)
    setEffectiveError(null)
    try {
      const groupNumber = Number(groupId)
      if (!Number.isInteger(groupNumber) || groupNumber <= 0) throw new Error("Invalid group ID.")
      const [current, afterRemoval] = await Promise.all([
        previewEffectiveDeviceAccess(token, employeeId, deviceId),
        previewEffectiveDeviceAccess(token, employeeId, deviceId, groupNumber),
      ])
      setEffectiveAccess(current)
      setEffectiveAfterRemoval(afterRemoval)
    }
    catch (errorObject) { setEffectiveError(errorObject instanceof Error ? errorObject.message : "Could not calculate combined access.") }
    finally { setEffectiveLoading(false) }
  }

  const onLoadOperations = async () => {
    const token = readStoredToken()
    if (!token) { setOperationsError("Authentication required."); return }
    setOperationsLoading(true)
    setOperationsError(null)
    try { setOperations((await listGroupReconciliationOperations(token, groupId)).data) }
    catch (errorObject) { setOperationsError(errorObject instanceof Error ? errorObject.message : "Could not load pending changes.") }
    finally { setOperationsLoading(false) }
  }

  const onInspectOperation = async (operationId: number) => {
    const token = readStoredToken()
    if (!token) { setInspectionError("Authentication required."); return }
    setInspectionLoading(true)
    setInspectionError(null)
    setInspection(null)
    try { setInspection(await inspectAccessReconciliationDevice(token, operationId)) }
    catch (errorObject) { setInspectionError(errorObject instanceof Error ? errorObject.message : "Device inspection failed.") }
    finally { setInspectionLoading(false) }
  }

  const onAssignEmployee = async () => {
    const token = readStoredToken()
    if (!token) {
      setAssignEmployeeError("Authentication required. Please log in again.")
      return
    }
    if (!selectedEmployeeId) {
      setAssignEmployeeError("Select an employee to assign.")
      return
    }

    setAssigningEmployee(true)
    setAssignEmployeeError(null)
    try {
      await assignAccessGroupEmployees(token, groupId, [selectedEmployeeId])
      setMessage("Employee assigned successfully.")
      setError(null)
      setAssignEmployeeOpen(false)
      setSelectedEmployeeId("")
      await fetchGroupData()
    } catch (errorObject) {
      setAssignEmployeeError(
        errorObject instanceof Error ? errorObject.message : "Failed to assign employee."
      )
    } finally {
      setAssigningEmployee(false)
    }
  }

  const requestRemoveEmployee = (employee: AdminRecord) => {
    const employeeId = readNumberFromRecord(employee, [
      "resolved_employee_id",
      "employee_id",
      "employeeId",
      "id",
    ])
    if (employeeId === null) {
      setError("This employee does not have a valid id.")
      return
    }
    setRemovalTarget({
      employeeId,
      employeeName:
        readStringFromRecord(employee, ["employee_name", "full_name", "name"]) ??
        `Employee #${employeeId}`,
      employeeNo:
        readStringFromRecord(employee, [
          "resolved_employee_no",
          "employee_no",
          "employee_number",
          "employeeNumber",
        ]) ?? null,
      preferredGroupId: groupId,
      preferredGroupLabel: groupName,
    })
    setRemovalOpen(true)
  }

  const canReviewPendingChanges =
    actor.ready && ["access_groups:read", "data_scope:company"].every((permission) => canPerformPermission(actor.permissionLabels, permission))

  const groupStatus = readStringFromRecord(group ?? {}, ["status"])
  const displayName = readStringFromRecord(group ?? {}, ["name"])

  const doorTableColumns = recordColumns(doorColumns, (door) => {
    const rowId = readNumberFromRecord(door, ["door_id", "doorId", "id"])
    return (
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="text-destructive"
        onClick={() => requestRemoveDoor(door)}
        disabled={rowId !== null && removingDoorId === String(rowId)}
        aria-label="Remove door"
        title="Remove door"
      >
        <Delete16Regular />
      </Button>
    )
  })

  const deviceTableColumns = recordColumns(deviceColumns, (device) => {
    const rowId = readNumberFromRecord(device, ["device_id", "deviceId", "id"])
    return (
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="text-destructive"
        onClick={() => requestRemoveDevice(device)}
        disabled={rowId !== null && removingDeviceId === String(rowId)}
        aria-label="Remove device"
        title="Remove device"
      >
        <Delete16Regular />
      </Button>
    )
  })

  const employeeTableColumns = recordColumns(employeeColumns, (employee) => {
    const personId = readNumberFromRecord(employee, ["resolved_employee_id", "employee_id", "employeeId"])
    const personName = readStringFromRecord(employee, ["resolved_employee_name", "employee_name", "fullName"]) ?? `Employee ${personId}`
    return (
      <div className="flex items-center justify-end gap-1">
        {personId && <ManageEmployeeAccessButton entry={{
          group: { id: Number(groupId), label: groupName },
          employee: { id: personId, label: personName, number: readStringFromRecord(employee, ["resolved_employee_no", "employee_no"]) ?? undefined },
          tab: "current",
        }} label={"Manage access for " + personName} iconOnly onChanged={() => void fetchGroupData()} />}
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="text-destructive"
          onClick={() => requestRemoveEmployee(employee)}
          disabled={
            readNumberFromRecord(employee, [
              "resolved_employee_id",
              "employee_id",
              "employeeId",
              "id",
            ]) === null
          }
          aria-label="Remove employee"
          title="Remove employee"
        >
          <Delete16Regular />
        </Button>
      </div>
    )
  })

  type PreviewRow = AccessGroupPreview["access"][number]
  const previewColumns: Column<PreviewRow>[] = [
    { key: "employee", label: "Employee", defaultWidth: 180, sortable: false, render: (row) => row.employee_name || row.employee_no || row.employee_id },
    { key: "device", label: "Device", defaultWidth: 150, sortable: false, render: (row) => row.device_name },
    { key: "door", label: "Door", defaultWidth: 150, sortable: false, render: (row) => row.door_name },
    { key: "schedule", label: "Schedule", defaultWidth: 180, sortable: false, render: (row) => `${row.schedule_template_name}${row.week_plan_name ? ` (${row.week_plan_name})` : ""}` },
    {
      key: "result",
      label: "Result",
      defaultWidth: 110,
      sortable: false,
      render: (row) => <RecordStatusTag status={row.included ? "included" : "skipped"} tone={row.included ? "success" : "neutral"} />,
    },
    {
      key: "actions",
      label: "Combined access",
      defaultWidth: 140,
      sortable: false,
      render: (row) => (
        <Button
          type="button"
          variant="link"
          size="sm"
          disabled={effectiveLoading}
          onClick={() => {
            setEffectiveOpen(true)
            void onPreviewEffective(row.employee_id, row.device_id)
          }}
        >
          View
        </Button>
      ),
    },
  ]

  const operationColumns: Column<AccessReconciliationOperation>[] = [
    {
      key: "employee",
      label: "Employee",
      defaultWidth: 200,
      sortable: false,
      render: (operation) => operation.employee_id === null ? `Unlinked device user ${operation.unresolved_employee_no || "(number missing)"}` : `Employee #${operation.employee_id}`,
    },
    { key: "device", label: "Device", defaultWidth: 110, sortable: false, render: (operation) => `Device #${operation.device_id}` },
    { key: "reason", label: "Reason", defaultWidth: 180, sortable: false, render: (operation) => operation.reason.replaceAll("_", " ") },
    { key: "status", label: "Status", defaultWidth: 140, sortable: false, render: (operation) => <RecordStatusTag status={operation.status} /> },
    {
      key: "actions",
      label: "Actions",
      defaultWidth: 140,
      sortable: false,
      render: (operation) =>
        operation.employee_id !== null && canPerformPermission(actor.permissionLabels, "access_control_sync:execute") ? (
          <Button
            type="button"
            variant="link"
            size="sm"
            disabled={inspectionLoading}
            onClick={() => {
              setInspectionOpen(true)
              void onInspectOperation(operation.id)
            }}
          >
            Inspect device
          </Button>
        ) : null,
    },
  ]

  return (
    <PageShell className="overflow-hidden" spacing="tight">
      <PageShellHeader
        title={groupName}
        titleAddon={groupStatus ? <RecordStatusTag status={groupStatus} /> : undefined}
        icon={UsersIcon}
        withTabs
        dense
        stats={[
          { label: "Doors", value: assignedDoors.length },
          { label: "Devices", value: assignedDevices.length },
          { label: "Employees", value: employees.length },
        ]}
        actions={
          <>
            <Link
              href="/dashboard/access-control/groups"
              aria-label="Groups"
              className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground transition hover:text-primary"
            >
              <ArrowLeftIcon className="h-4 w-4" />
              <span className="hidden @2xl/main:inline">Groups</span>
            </Link>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void onSyncGroup()}
              disabled={syncingGroup || loading || !preview?.ready}
              title={preview && !preview.ready ? "Resolve the access preview issues before syncing" : undefined}
            >
              <ArrowSync16Regular data-icon="inline-start" className={syncingGroup ? "animate-spin" : undefined} />
              {syncingGroup ? "Syncing…" : "Sync group"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              className="!size-8 !min-w-8 !p-0"
              onClick={() => void fetchGroupData()}
              disabled={loading}
              aria-label="Refresh"
              title="Refresh"
            >
              <ArrowClockwise16Regular className={loading ? "animate-spin" : undefined} />
            </Button>
          </>
        }
      />

      <PageShellTabs
        tabs={[
          { id: "details", label: "Details" },
          { id: "doors", label: "Doors", count: assignedDoors.length },
          { id: "devices", label: "Devices", count: assignedDevices.length },
          { id: "employees", label: "Employees", count: employees.length },
        ]}
        active={activeTab}
        onChange={setActiveTab}
        ariaLabel="Access group sections"
        idPrefix="access-group"
        dense
      />

      {error && group ? (
        <div role="alert" className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-700 sm:px-6 dark:border-rose-900/60 dark:bg-rose-950/25 dark:text-rose-300">
          {error}
        </div>
      ) : null}

      <PageShellBody idPrefix="access-group" tabId={activeTab} flush>
        {!group ? (
          <div className="px-4 py-5 sm:px-6 sm:py-6">
            {loading ? (
              <ProfileLoadingState label="Loading group…" />
            ) : (
              <ProfileErrorState message={error ?? "Failed to load group details."} onRetry={() => void fetchGroupData()} />
            )}
          </div>
        ) : null}

        {group && activeTab === "details" ? (
          <>
            <div className="px-4 py-5 sm:px-6">
              <DetailList
                rows={[
                  ...(displayName && displayName !== groupName ? [["Display name", displayName] as [string, React.ReactNode]] : []),
                  ["Code", readStringFromRecord(group ?? {}, ["group_code", "groupCode"])],
                  [
                    "Device",
                    readStringFromRecord(group ?? {}, ["device_name", "deviceName"]) ??
                      stringifyValue(group?.device_id ?? group?.deviceId),
                  ],
                  ["Description", readStringFromRecord(group ?? {}, ["description"])],
                ]}
              />
            </div>

            <section aria-label="Access preview">
              <SectionStrip
                title="Access preview"
                meta={
                  preview ? (
                    <>
                      <RecordStatusTag
                        status={preview.ready ? "ready" : "required"}
                        tone={preview.ready ? "success" : "danger"}
                        label={preview.ready ? "Ready to sync" : "Resolve these issues before syncing"}
                      />
                      <span className="text-xs text-muted-foreground">
                        Showing {Math.min(preview.access.length, 100)} of {preview.access.length} employee, device and door assignments
                      </span>
                    </>
                  ) : null
                }
              />
              {previewError ? <p role="alert" className={`${MESSAGE_ROW} text-destructive`}>{previewError}</p> : null}
              {preview && preview.issues.length > 0 ? (
                <ul className={`${MESSAGE_ROW} space-y-1`}>
                  {preview.issues.map((issue, index) => (
                    <li key={`${issue.message}-${index}`} className={issue.severity === "error" ? "text-destructive" : "text-amber-700 dark:text-amber-300"}>
                      {issue.severity === "error" ? "Required: " : "Note: "}{issue.message}
                    </li>
                  ))}
                </ul>
              ) : null}
              <ResizableTable<PreviewRow>
                {...FLUSH_TABLE_PROPS}
                title="Access preview"
                data={preview?.access.slice(0, 100) ?? []}
                columns={previewColumns}
                getRowId={(row, index) => `${row.employee_id}-${row.device_id}-${row.door_id}-${index}`}
                loading={!preview && !previewError}
                itemsPerPage={25}
                storageKey="access-group:preview"
                showToolbar={false}
                emptyContent={previewError ? "Access preview is unavailable." : "No employee, device and door assignments yet."}
              />
            </section>

            {canReviewPendingChanges ? (
              <section aria-label="Pending access changes">
                <SectionStrip
                  title="Pending access changes"
                  meta={
                    <InfoTip label="About pending access changes">
                      Shows the latest 100 recorded membership changes. Each one needs review.
                    </InfoTip>
                  }
                  actions={
                    <Button type="button" variant="outline" size="sm" disabled={operationsLoading} onClick={() => void onLoadOperations()}>
                      {operationsLoading ? "Loading…" : "Load changes"}
                    </Button>
                  }
                />
                <p className={`${MESSAGE_ROW} text-xs text-amber-700 dark:text-amber-300`}>
                  Device synchronization and revocation are not yet automatic.
                </p>
                {operationsError ? <p role="alert" className={`${MESSAGE_ROW} text-destructive`}>{operationsError}</p> : null}
                <ResizableTable<AccessReconciliationOperation>
                  {...FLUSH_TABLE_PROPS}
                  title="Pending access changes"
                  data={operations ?? []}
                  columns={operationColumns}
                  getRowId={(operation) => String(operation.id)}
                  loading={operationsLoading}
                  itemsPerPage={25}
                  storageKey="access-group:pending-changes"
                  showToolbar={false}
                  emptyContent={operations ? "No recorded membership changes." : "Load changes to review recorded membership changes."}
                />
              </section>
            ) : null}
          </>
        ) : null}

        {group && activeTab === "doors" ? (
          <>
          <PageShellToolbar
            search={
              <FluentSearchBox
                size="small"
                aria-label="Search doors"
                className="w-full !max-w-none"
                placeholder="Door, number, device or template…"
                value={doorSearch}
                onChange={(_event, data) => setDoorSearch(data.value)}
              />
            }
            summary={filteredDoorRows.length === assignedDoors.length
              ? `${assignedDoors.length} ${assignedDoors.length === 1 ? "door" : "doors"}`
              : `${filteredDoorRows.length} of ${assignedDoors.length} doors`}
            actions={[
              { id: "assign", label: "Assign door", icon: <Add16Regular />, primary: true, onClick: () => setAssignOpen(true) },
            ]}
          />
          <ResizableTable<AdminRecord>
            {...FLUSH_TABLE_PROPS}
            title="Assigned doors"
            data={filteredDoorRows}
            columns={doorTableColumns}
            getRowId={(door, index) => String(readNumberFromRecord(door, ["door_id", "doorId", "id"]) ?? `door-${index}`)}
            loading={loading}
            itemsPerPage={25}
            storageKey="access-group:doors"
            enableAnimations
            emptyContent={doorSearch.trim() ? "No assigned doors matched your search." : "No doors assigned to this group yet."}
            showToolbar={false}
            fillHeight
            pinFirstColumn
          />
          </>
        ) : null}

        {group && activeTab === "devices" ? (
          <>
          <PageShellToolbar
            search={
              <FluentSearchBox
                size="small"
                aria-label="Search devices"
                className="w-full !max-w-none"
                placeholder="Device, code or status…"
                value={deviceSearch}
                onChange={(_event, data) => setDeviceSearch(data.value)}
              />
            }
            summary={filteredDeviceRows.length === assignedDevices.length
              ? `${assignedDevices.length} ${assignedDevices.length === 1 ? "device" : "devices"}`
              : `${filteredDeviceRows.length} of ${assignedDevices.length} devices`}
            actions={[
              { id: "assign", label: "Assign device", icon: <Add16Regular />, primary: true, onClick: () => setAssignDeviceOpen(true) },
            ]}
          />
          <ResizableTable<AdminRecord>
            {...FLUSH_TABLE_PROPS}
            title="Assigned devices"
            data={filteredDeviceRows}
            columns={deviceTableColumns}
            getRowId={(device, index) => String(readNumberFromRecord(device, ["device_id", "deviceId", "id"]) ?? `device-${index}`)}
            loading={loading}
            itemsPerPage={25}
            storageKey="access-group:devices"
            enableAnimations
            emptyContent={deviceSearch.trim() ? "No assigned devices matched your search." : "No devices assigned to this group yet."}
            showToolbar={false}
            fillHeight
            pinFirstColumn
          />
          </>
        ) : null}

        {group && activeTab === "employees" ? (
          <>
          <PageShellToolbar
            search={
              <FluentSearchBox
                size="small"
                aria-label="Search employees"
                className="w-full !max-w-none"
                placeholder="Number, name, group or status…"
                value={employeeSearch}
                onChange={(_event, data) => setEmployeeSearch(data.value)}
              />
            }
            summary={filteredEmployeeRows.length === employees.length
              ? `${employees.length} ${employees.length === 1 ? "employee" : "employees"}`
              : `${filteredEmployeeRows.length} of ${employees.length} employees`}
            actions={[
              ...(canManageEmployeeAccess
                ? [{
                    id: "manage",
                    label: "Manage access",
                    icon: <ShieldCheckIcon className="size-4" aria-hidden="true" />,
                    onClick: () => setManageAccessOpen(true),
                    showFrom: "medium" as const,
                  }]
                : []),
              { id: "assign", label: "Assign employee", icon: <Add16Regular />, primary: true, onClick: () => setAssignEmployeeOpen(true) },
            ]}
          />
          <ManageEmployeeAccessButton
            entry={{ group: { id: Number(groupId), label: groupName } }}
            open={manageAccessOpen}
            onOpenChange={setManageAccessOpen}
            onChanged={() => void fetchGroupData()}
          />
          <ResizableTable<AdminRecord>
            {...FLUSH_TABLE_PROPS}
            title="Assigned employees"
            data={filteredEmployeeRows}
            columns={employeeTableColumns}
            getRowId={(employee, index) => String(readNumberFromRecord(employee, ["id", "employee_id", "employeeId"]) ?? `employee-${index}`)}
            loading={loading}
            itemsPerPage={25}
            storageKey="access-group:employees"
            enableAnimations
            emptyContent={employeeSearch.trim() ? "No assigned employees matched your search." : "No employees assigned to this group yet."}
            showToolbar={false}
            fillHeight
            pinFirstColumn
          />
          </>
        ) : null}
      </PageShellBody>

      <AppDrawer
        open={assignOpen}
        onOpenChange={(open) => {
          setAssignOpen(open)
          if (!open) {
            setAssignError(null)
            setSelectedDoorId("")
            setSelectedTemplateId("")
          }
        }}
        size="sm"
        icon={<DoorOpenIcon />}
        title="Assign door"
        busy={assigning}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setAssignOpen(false)
                setAssignError(null)
                setSelectedDoorId("")
                setSelectedTemplateId("")
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void onAssignDoor()}
              disabled={assigning || !selectedDoorId || !selectedTemplateId}
            >
              {assigning ? "Assigning…" : "Assign door"}
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          {assignError ? <ProfileNotice tone="danger">{assignError}</ProfileNotice> : null}
          <ServerSearchSelect<AdminRecord>
            label="Door"
            required
            placeholder="Select a door"
            searchPlaceholder="Search by door name or number"
            value={selectedDoorId}
            selectedOption={pickedDoor}
            onChange={(value, door) => {
              setSelectedDoorId(value)
              setPickedDoor(door)
            }}
            search={searchDoors}
            getOptionValue={(door) => String(readNumberFromRecord(door, ["id", "door_id", "doorId"]) ?? "")}
            getOptionLabel={(door) =>
              readStringFromRecord(door, ["door_name", "doorName", "name"]) ??
              `Door ${readNumberFromRecord(door, ["id", "door_id", "doorId"]) ?? ""}`.trim()
            }
            getOptionDescription={(door) => {
              const doorNo =
                readNumberFromRecord(door, ["door_no", "doorNo"]) ?? readStringFromRecord(door, ["door_no", "doorNo"])
              const deviceId = readNumberFromRecord(door, ["device_id", "deviceId"])
              const deviceName = deviceId === null ? null : deviceNameById.get(deviceId)
              return [doorNo !== null ? `Door #${doorNo}` : null, deviceName].filter(Boolean).join(" · ") || null
            }}
            getOptionDisabled={(door) => {
              const doorId = readNumberFromRecord(door, ["id", "door_id", "doorId"])
              return doorId !== null && assignedDoorIds.has(doorId) ? "Already in this group" : false
            }}
          />
          <ServerSearchSelect<AdminRecord>
            label="Schedule template"
            required
            placeholder="Select a schedule template"
            searchPlaceholder="Search by template name or number"
            value={selectedTemplateId}
            onChange={(value) => setSelectedTemplateId(value)}
            search={searchTemplates}
            getOptionValue={(template) =>
              String(readNumberFromRecord(template, ["id", "template_id", "templateId"]) ?? "")
            }
            getOptionLabel={(template) =>
              readStringFromRecord(template, ["template_name", "templateName", "name"]) ??
              `Template ${readNumberFromRecord(template, ["id", "template_id", "templateId"]) ?? ""}`.trim()
            }
            getOptionDescription={(template) => {
              const templateNo = readStringFromRecord(template, ["hikvision_template_no", "hikvisionTemplateNo"])
              return templateNo ? `Template #${templateNo}` : null
            }}
          />
        </div>
      </AppDrawer>

      <AlertDialog
        open={removeConfirmOpen}
        onOpenChange={(open) => {
          setRemoveConfirmOpen(open)
          if (!open) {
            setRemoveError(null)
            setDoorPendingRemoval(null)
          }
        }}
      >
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove door?</AlertDialogTitle>
            <AlertDialogDescription>
              {readStringFromRecord(doorPendingRemoval ?? {}, ["door_name", "doorName", "name"]) ?? "The selected door"}
              {" "}(door no {readStringFromRecord(doorPendingRemoval ?? {}, ["door_no", "doorNo"]) ?? "-"}, schedule{" "}
              {readStringFromRecord(doorPendingRemoval ?? {}, [
                "schedule_template_name",
                "scheduleTemplateName",
                "template_name",
                "templateName",
              ]) ?? "-"}) will be removed from this access group.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {removeError ? <p role="alert" className="text-sm text-destructive">{removeError}</p> : null}
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => {
                setRemoveConfirmOpen(false)
                setRemoveError(null)
                setDoorPendingRemoval(null)
              }}
            >
              Cancel
            </AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              className="min-w-24"
              onClick={() => void onRemoveDoor()}
              disabled={
                !doorPendingRemoval ||
                removingDoorId ===
                  String(readNumberFromRecord(doorPendingRemoval ?? {}, ["door_id", "doorId", "id"]) ?? "")
              }
            >
              {removingDoorId &&
              removingDoorId ===
                String(readNumberFromRecord(doorPendingRemoval ?? {}, ["door_id", "doorId", "id"]) ?? "")
                ? "Removing…"
                : "Remove door"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AppDrawer
        open={assignDeviceOpen}
        onOpenChange={(open) => {
          setAssignDeviceOpen(open)
          if (!open) {
            setAssignDeviceError(null)
            setSelectedDeviceId("")
          }
        }}
        size="sm"
        icon={<MonitorSmartphoneIcon />}
        title="Assign device"
        busy={assigningDevice}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setAssignDeviceOpen(false)
                setAssignDeviceError(null)
                setSelectedDeviceId("")
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void onAssignDevice()}
              disabled={assigningDevice || !selectedDeviceId}
            >
              {assigningDevice ? "Assigning…" : "Assign device"}
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          {assignDeviceError ? <ProfileNotice tone="danger">{assignDeviceError}</ProfileNotice> : null}
          <ServerSearchSelect<AdminRecord>
            label="Device"
            required
            placeholder="Select a device"
            searchPlaceholder="Search by name, code or serial number"
            value={selectedDeviceId}
            onChange={(value) => setSelectedDeviceId(value)}
            search={searchDevices}
            getOptionValue={(device) => String(readNumberFromRecord(device, ["id", "device_id"]) ?? "")}
            getOptionLabel={(device) =>
              readStringFromRecord(device, ["device_name", "deviceName", "name"]) ??
              `Device ${readNumberFromRecord(device, ["id", "device_id"]) ?? ""}`.trim()
            }
            getOptionDescription={(device) =>
              [
                readStringFromRecord(device, ["device_code", "deviceCode"]),
                readStringFromRecord(device, ["device_serial_number", "deviceSerialNumber"]),
              ]
                .filter(Boolean)
                .join(" · ") || null
            }
            getOptionDisabled={(device) => {
              const deviceId = readNumberFromRecord(device, ["id", "device_id"])
              return deviceId !== null && assignedDeviceIds.has(deviceId) ? "Already in this group" : false
            }}
          />
        </div>
      </AppDrawer>

      <AlertDialog
        open={removeDeviceConfirmOpen}
        onOpenChange={(open) => {
          setRemoveDeviceConfirmOpen(open)
          if (!open) {
            setRemoveDeviceError(null)
            setDevicePendingRemoval(null)
          }
        }}
      >
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove device?</AlertDialogTitle>
            <AlertDialogDescription>
              {readStringFromRecord(devicePendingRemoval ?? {}, ["device_name", "deviceName", "name"]) ?? "The selected device"}
              {" "}(code {readStringFromRecord(devicePendingRemoval ?? {}, ["device_code", "deviceCode"]) ?? "-"}) will be removed from this access group.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {removeDeviceError ? <p role="alert" className="text-sm text-destructive">{removeDeviceError}</p> : null}
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => {
                setRemoveDeviceConfirmOpen(false)
                setRemoveDeviceError(null)
                setDevicePendingRemoval(null)
              }}
            >
              Cancel
            </AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              className="min-w-24"
              onClick={() => void onRemoveDevice()}
              disabled={
                !devicePendingRemoval ||
                removingDeviceId ===
                  String(readNumberFromRecord(devicePendingRemoval ?? {}, ["device_id", "deviceId", "id"]) ?? "")
              }
            >
              {removingDeviceId &&
              removingDeviceId ===
                String(readNumberFromRecord(devicePendingRemoval ?? {}, ["device_id", "deviceId", "id"]) ?? "")
                ? "Removing…"
                : "Remove device"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AppDrawer
        open={assignEmployeeOpen}
        onOpenChange={(open) => {
          setAssignEmployeeOpen(open)
          if (!open) {
            setAssignEmployeeError(null)
            setSelectedEmployeeId("")
          }
        }}
        size="sm"
        icon={<UserPlusIcon />}
        title="Assign employee"
        busy={assigningEmployee}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setAssignEmployeeOpen(false)
                setAssignEmployeeError(null)
                setSelectedEmployeeId("")
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void onAssignEmployee()}
              disabled={assigningEmployee || !selectedEmployeeId}
            >
              {assigningEmployee ? "Assigning…" : "Assign employee"}
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          {assignEmployeeError ? <ProfileNotice tone="danger">{assignEmployeeError}</ProfileNotice> : null}
          <ServerSearchSelect<AdminRecord>
            label="Employee"
            required
            placeholder="Select an employee"
            searchPlaceholder="Search by name or number"
            disabled={organizationId === null}
            hint={
              organizationId === null
                ? "No unassigned employees are currently available for this group."
                : "Only members of this group's access organization are listed."
            }
            value={selectedEmployeeId}
            onChange={(value) => setSelectedEmployeeId(value)}
            search={searchOrganizationMembers}
            getOptionValue={(member) => String(readNumberFromRecord(member, ["employee_id", "employeeId"]) ?? "")}
            getOptionLabel={(member) =>
              readStringFromRecord(member, ["employee_name", "full_name", "name"]) ??
              `Employee ${readNumberFromRecord(member, ["employee_id", "employeeId"]) ?? ""}`.trim()
            }
            getOptionDescription={(member) => readStringFromRecord(member, ["employee_no", "employee_number"])}
            getOptionDisabled={(member) => {
              const employeeId = readNumberFromRecord(member, ["employee_id", "employeeId"])
              const employeeNo = readStringFromRecord(member, ["employee_no", "employee_number"])
              const assigned =
                (employeeId !== null && assignedEmployeeKeys.has(`id:${employeeId}`)) ||
                (employeeNo !== null && assignedEmployeeKeys.has(`no:${employeeNo}`))
              return assigned ? "Already in this group" : false
            }}
          />
        </div>
      </AppDrawer>

      <AppDrawer
        open={effectiveOpen}
        onOpenChange={(open) => {
          setEffectiveOpen(open)
          if (!open) {
            setEffectiveAccess(null)
            setEffectiveAfterRemoval(null)
            setEffectiveError(null)
          }
        }}
        size="md"
        icon={<ShieldCheckIcon />}
        title="Combined access"
        description={effectiveAccess ? `Employee ${effectiveAccess.employee_no || effectiveAccess.employee_id} on ${effectiveAccess.device_name}` : undefined}
        busy={effectiveLoading}
        footer={<Button type="button" variant="outline" onClick={() => setEffectiveOpen(false)}>Close</Button>}
      >
        <div className="grid gap-5 text-sm">
          {effectiveLoading ? <ProfileLoadingState label="Calculating combined access…" rows={2} /> : null}
          {effectiveError ? <ProfileErrorState message={effectiveError} /> : null}
          {effectiveAccess ? (
            <>
              {effectiveAccess.warning ? <ProfileNotice tone="warning">{effectiveAccess.warning}</ProfileNotice> : null}
              {effectiveAccess.issues.map((issue) => <ProfileNotice key={issue} tone="danger">{issue}</ProfileNotice>)}
              <section className="grid gap-2">
                <h3 className="text-sm font-semibold text-foreground">Current rights</h3>
                <RightsList rights={effectiveAccess.desired_rights} empty="No group-derived rights are configured for this employee and device." />
              </section>
              {effectiveAfterRemoval ? (
                <section className="grid gap-2">
                  <h3 className="text-sm font-semibold text-foreground">If this group is removed</h3>
                  {effectiveAfterRemoval.issues.map((issue) => <ProfileNotice key={issue} tone="danger">{issue}</ProfileNotice>)}
                  <RightsList rights={effectiveAfterRemoval.desired_rights} empty="No group-derived rights would remain for this device." />
                </section>
              ) : null}
              <p className="text-xs text-muted-foreground">
                Recorded HRMS sync state: {effectiveAccess.recorded_sync_status || "none"}; device state has not been verified. Removing a group does not automatically update the device.
              </p>
            </>
          ) : null}
        </div>
      </AppDrawer>

      <AppDrawer
        open={inspectionOpen}
        onOpenChange={(open) => {
          setInspectionOpen(open)
          if (!open) {
            setInspection(null)
            setInspectionError(null)
          }
        }}
        size="md"
        icon={<ScanSearchIcon />}
        title="Device inspection"
        description={inspection ? `Operation #${inspection.operation_id}` : undefined}
        busy={inspectionLoading}
        footer={<Button type="button" variant="outline" onClick={() => setInspectionOpen(false)}>Close</Button>}
      >
        <div className="grid gap-4 text-sm">
          {inspectionLoading ? <ProfileLoadingState label="Reading device…" rows={2} /> : null}
          {inspectionError ? <ProfileErrorState message={inspectionError} /> : null}
          {inspection ? (
            <>
              {inspection.warning ? <ProfileNotice tone="warning">{inspection.warning}</ProfileNotice> : null}
              {inspection.desired.issues.map((issue) => <ProfileNotice key={issue} tone="danger">{issue}</ProfileNotice>)}
              <DetailList
                rows={[
                  ["HRMS desired", inspection.desired.desired_rights.map((right) => `${right.door_name} (${right.template_name})`).join(", ") || "No group-derived rights"],
                  ["Device", inspection.observed ? inspection.observed.exists ? `User found; door rights ${inspection.observed.door_right || "none"}; plans ${inspection.observed.right_plan.map((plan) => `${plan.door_no}:${plan.plan_template_no}`).join(", ") || "none"}` : "User not found" : "Not inspected"],
                ]}
              />
            </>
          ) : null}
        </div>
      </AppDrawer>

      <EmployeeAccessRemovalDialog
        open={removalOpen}
        target={removalTarget}
        onOpenChange={(open) => {
          setRemovalOpen(open)
          if (!open) setRemovalTarget(null)
        }}
        onCompleted={() => {
          void fetchGroupData()
        }}
      />
    </PageShell>
  )
}
