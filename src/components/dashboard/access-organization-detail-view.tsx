"use client"

import * as React from "react"
import Link from "next/link"
import { ArrowLeftIcon, Building2Icon, UserPlusIcon } from "lucide-react"
import {
  Add16Regular,
  ArrowClockwise16Regular,
  ArrowDownload16Regular,
  ArrowUpload16Regular,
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
import { FluentSelect } from "@/components/ui/fluent-select"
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
  assignAccessOrganizationEmployees,
  getAccessControlResourceById,
  listAccessOrganizationEmployees,
  listAttendanceDevices,
  listEmployees,
  removeAccessOrganizationEmployee,
  syncAccessOrganizationToDevice,
  syncAccessOrganizationsFromDevice,
  type AdminRecord,
} from "@/lib/admin-api"
import { AUTH_STORAGE_KEYS } from "@/utils/constants"

const TOKEN_STORAGE_KEY = "hrms.admin.accessToken"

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
  if (!value) return false
  const trimmed = value.trim()
  if (!trimmed) return false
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

export function AccessOrganizationDetailView({ organizationId }: { organizationId: string }) {
  const [organization, setOrganization] = React.useState<AdminRecord | null>(null)
  const [employees, setEmployees] = React.useState<AdminRecord[]>([])
  const [allEmployees, setAllEmployees] = React.useState<AdminRecord[]>([])
  const [devices, setDevices] = React.useState<AdminRecord[]>([])
  const [loading, setLoading] = React.useState(true)
  const [message, setMessage] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  useFluentToastState(message, setMessage, "success")
  const [assignEmployeeOpen, setAssignEmployeeOpen] = React.useState(false)
  const [selectedEmployeeId, setSelectedEmployeeId] = React.useState("")
  const [assignEmployeeError, setAssignEmployeeError] = React.useState<string | null>(null)
  const [assigningEmployee, setAssigningEmployee] = React.useState(false)
  const [removeConfirmOpen, setRemoveConfirmOpen] = React.useState(false)
  const [removeError, setRemoveError] = React.useState<string | null>(null)
  const [employeePendingRemoval, setEmployeePendingRemoval] = React.useState<AdminRecord | null>(null)
  const [removingEmployeeId, setRemovingEmployeeId] = React.useState("")
  const [activeTab, setActiveTab] = React.useState<"details" | "employees">("details")
  const [employeeSearch, setEmployeeSearch] = React.useState("")
  const [syncDeviceId, setSyncDeviceId] = React.useState("")
  const [syncingToDevice, setSyncingToDevice] = React.useState(false)
  const [syncingFromDevice, setSyncingFromDevice] = React.useState(false)

  const fetchOrganizationData = React.useCallback(async () => {
    const token = readStoredToken()
    if (!token) {
      setError("Authentication required. Please log in again.")
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)
    try {
      const [organizationRecord, employeeRows, deviceRows, allEmployeeRows] = await Promise.all([
        getAccessControlResourceById(token, "organizations", organizationId),
        listAccessOrganizationEmployees(token, organizationId),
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
      ])

      setOrganization(organizationRecord)
      setEmployees(employeeRows)
      setDevices(deviceRows.rows)
      setAllEmployees(allEmployeeRows.rows)

      const defaultDeviceId = readNumberFromRecord(organizationRecord ?? {}, ["device_id", "deviceId"])
      setSyncDeviceId(defaultDeviceId !== null ? String(defaultDeviceId) : "")
    } catch (errorObject) {
      setError(errorObject instanceof Error ? errorObject.message : "Failed to load organization details.")
    } finally {
      setLoading(false)
    }
  }, [organizationId])

  React.useEffect(() => {
    void fetchOrganizationData()
  }, [fetchOrganizationData])

  const organizationName = React.useMemo(
    () => readStringFromRecord(organization ?? {}, ["org_name", "orgName", "name"]) ?? `Organization ${organizationId}`,
    [organization, organizationId]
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
          organization_name:
            readStringFromRecord(employee, ["organization_name", "organizationName", "org_name", "orgName"]) ??
            organizationName,
        }
      }),
    [allEmployees, employees, organizationName]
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

  const searchEmployees = React.useCallback<ServerSearchFn<AdminRecord>>(async (query, { page, limit, signal }) => {
    const token = readStoredToken()
    if (!token) throw new Error("Authentication required. Please log in again.")
    const result = await listEmployees(token, { page, limit, search: query }, { signal })
    return {
      items: result.rows,
      hasMore: result.totalPages !== null ? page < result.totalPages : result.rows.length >= limit,
    }
  }, [])

  const employeeColumns = React.useMemo(
    () =>
      resolveColumns(employeeDisplayRows, [
        "employee_no",
        "employee_number",
        "employee_name",
        "status",
        "organization_name",
        "assigned_at",
        "created_at",
        "email",
      ]),
    [employeeDisplayRows]
  )

  const filteredEmployeeRows = React.useMemo(() => {
    const normalizedSearch = employeeSearch.trim().toLowerCase()
    if (!normalizedSearch) {
      return employeeDisplayRows
    }

    return employeeDisplayRows.filter((employee) =>
      [
        readStringFromRecord(employee, ["employee_no", "employee_number", "employeeNumber"]),
        readStringFromRecord(employee, ["employee_name"]),
        readStringFromRecord(employee, ["organization_name"]),
        readStringFromRecord(employee, ["status"]),
      ]
        .filter(Boolean)
        .some((value) => value?.toLowerCase().includes(normalizedSearch))
    )
  }, [employeeDisplayRows, employeeSearch])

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
      await assignAccessOrganizationEmployees(token, organizationId, [selectedEmployeeId])
      setMessage("Employee assigned successfully.")
      setError(null)
      setAssignEmployeeOpen(false)
      setSelectedEmployeeId("")
      await fetchOrganizationData()
    } catch (errorObject) {
      setAssignEmployeeError(
        errorObject instanceof Error ? errorObject.message : "Failed to assign employee."
      )
    } finally {
      setAssigningEmployee(false)
    }
  }

  const requestRemoveEmployee = (employee: AdminRecord) => {
    setEmployeePendingRemoval(employee)
    setRemoveError(null)
    setRemoveConfirmOpen(true)
  }

  const onRemoveEmployee = async () => {
    const token = readStoredToken()
    if (!token) {
      setRemoveError("Authentication required. Please log in again.")
      return
    }

    if (!employeePendingRemoval) {
      setRemoveError("Select an employee to remove.")
      return
    }

    const employeeId = readNumberFromRecord(employeePendingRemoval, [
      "resolved_employee_id",
      "employee_id",
      "employeeId",
      "id",
    ])
    if (employeeId === null) {
      setRemoveError("This employee does not have a valid id.")
      return
    }

    setRemovingEmployeeId(String(employeeId))
    setRemoveError(null)
    try {
      await removeAccessOrganizationEmployee(token, organizationId, employeeId)
      setMessage("Employee removed from organization.")
      setError(null)
      setRemoveConfirmOpen(false)
      setEmployeePendingRemoval(null)
      await fetchOrganizationData()
    } catch (errorObject) {
      setRemoveError(errorObject instanceof Error ? errorObject.message : "Failed to remove employee.")
    } finally {
      setRemovingEmployeeId("")
    }
  }

  const onSyncToDevice = async () => {
    const token = readStoredToken()
    if (!token) {
      setError("Authentication required. Please log in again.")
      return
    }

    const deviceId = Number(syncDeviceId)
    if (!Number.isFinite(deviceId) || deviceId < 1) {
      setError("Select a valid device to push this organization to.")
      return
    }

    setSyncingToDevice(true)
    setError(null)
    try {
      await syncAccessOrganizationToDevice(token, organizationId, { device_id: deviceId })
      setMessage("Organization sync to device started successfully.")
    } catch (errorObject) {
      setError(errorObject instanceof Error ? errorObject.message : "Failed to sync organization to device.")
    } finally {
      setSyncingToDevice(false)
    }
  }

  const onSyncFromDevice = async () => {
    const token = readStoredToken()
    if (!token) {
      setError("Authentication required. Please log in again.")
      return
    }

    const deviceId = Number(syncDeviceId)
    if (!Number.isFinite(deviceId) || deviceId < 1) {
      setError("Select a valid device to pull organizations from.")
      return
    }

    setSyncingFromDevice(true)
    setError(null)
    try {
      await syncAccessOrganizationsFromDevice(token, deviceId)
      setMessage("Organizations synced from device successfully.")
      await fetchOrganizationData()
    } catch (errorObject) {
      setError(errorObject instanceof Error ? errorObject.message : "Failed to sync organizations from device.")
    } finally {
      setSyncingFromDevice(false)
    }
  }

  const employeeTableColumns = recordColumns(employeeColumns, (employee) => (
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
  ))

  return (
    <PageShell className="overflow-hidden" spacing="tight">
      <PageShellHeader
        title={organizationName}
        icon={Building2Icon}
        withTabs
        dense
        stats={[{ label: "Employees", value: employees.length }]}
        actions={
          <>
            <Link
              href="/dashboard/access-control/organizations"
              aria-label="Organizations"
              className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground transition hover:text-primary"
            >
              <ArrowLeftIcon className="h-4 w-4" />
              <span className="hidden @2xl/main:inline">Organizations</span>
            </Link>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              className="!size-8 !min-w-8 !p-0"
              onClick={() => void fetchOrganizationData()}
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
          { id: "employees", label: "Employees", count: employees.length },
        ]}
        active={activeTab}
        onChange={setActiveTab}
        ariaLabel="Access organization sections"
        idPrefix="access-organization"
        dense
      />

      {error && organization ? (
        <div role="alert" className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-700 sm:px-6 dark:border-rose-900/60 dark:bg-rose-950/25 dark:text-rose-300">
          {error}
        </div>
      ) : null}

      <PageShellBody idPrefix="access-organization" tabId={activeTab} flush>
        {!organization ? (
          <div className="px-4 py-5 sm:px-6 sm:py-6">
            {loading ? (
              <ProfileLoadingState label="Loading organization…" />
            ) : (
              <ProfileErrorState message={error ?? "Failed to load organization details."} onRetry={() => void fetchOrganizationData()} />
            )}
          </div>
        ) : null}

        {organization && activeTab === "details" ? (
          <div className="flex flex-col gap-6 px-4 py-5 sm:px-6 sm:py-6">
            <DetailList
              rows={[
                ...((() => {
                  const displayName = readStringFromRecord(organization ?? {}, ["name"])
                  return displayName && displayName !== organizationName
                    ? [["Display name", displayName] as [string, React.ReactNode]]
                    : []
                })()),
                ["Code", readStringFromRecord(organization ?? {}, ["org_code", "orgCode"])],
                ["Branch", readStringFromRecord(organization ?? {}, ["branch_name", "branchName"])],
                ["Department", readStringFromRecord(organization ?? {}, ["department_name", "departmentName"])],
                [
                  "Device",
                  readStringFromRecord(organization ?? {}, ["device_name", "deviceName"]) ??
                    stringifyValue(organization?.device_id ?? organization?.deviceId),
                ],
                ["Description", readStringFromRecord(organization ?? {}, ["description"])],
              ]}
            />

            <section aria-label="Device sync" className="flex flex-col gap-3">
              <div className="flex items-center gap-1">
                <h2 className="text-sm font-semibold text-foreground">Device sync</h2>
                <InfoTip label="About device sync">
                  Push this organization to one device or pull organization data from a device.
                </InfoTip>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                <FluentSelect
                  ariaLabel="Device"
                  className="w-full sm:w-72"
                  value={syncDeviceId}
                  onChange={setSyncDeviceId}
                  placeholder="Select device"
                  options={[
                    { value: "", label: "Select device" },
                    ...devices.flatMap((device) => {
                      const id = readNumberFromRecord(device, ["id", "device_id"])
                      if (id === null) return []
                      const name =
                        readStringFromRecord(device, ["device_name", "deviceName", "name"]) ?? `Device ${id}`
                      const code = readStringFromRecord(device, ["device_code", "deviceCode"])
                      return [{ value: String(id), label: code ? `${name} (${code})` : name }]
                    }),
                  ]}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void onSyncFromDevice()}
                    disabled={syncingFromDevice || !syncDeviceId}
                  >
                    <ArrowDownload16Regular data-icon="inline-start" className={syncingFromDevice ? "animate-pulse" : undefined} />
                    {syncingFromDevice ? "Pulling…" : "Pull from device"}
                  </Button>
                  <Button
                    type="button"
                    onClick={() => void onSyncToDevice()}
                    disabled={syncingToDevice || !syncDeviceId}
                  >
                    <ArrowUpload16Regular data-icon="inline-start" className={syncingToDevice ? "animate-pulse" : undefined} />
                    {syncingToDevice ? "Pushing…" : "Push to device"}
                  </Button>
                </div>
              </div>
            </section>
          </div>
        ) : null}

        {organization && activeTab === "employees" ? (
          <>
          <PageShellToolbar
            search={
              <FluentSearchBox
                size="small"
                aria-label="Search employees"
                className="w-full !max-w-none"
                placeholder="Number, name, organization or status…"
                value={employeeSearch}
                onChange={(_event, data) => setEmployeeSearch(data.value)}
              />
            }
            summary={filteredEmployeeRows.length === employees.length
              ? `${employees.length} ${employees.length === 1 ? "employee" : "employees"}`
              : `${filteredEmployeeRows.length} of ${employees.length} employees`}
            actions={[
              { id: "assign", label: "Assign employee", icon: <Add16Regular />, primary: true, onClick: () => setAssignEmployeeOpen(true) },
            ]}
          />
          <ResizableTable<AdminRecord>
            {...FLUSH_TABLE_PROPS}
            title="Assigned employees"
            data={filteredEmployeeRows}
            columns={employeeTableColumns}
            getRowId={(employee, index) =>
              String(readNumberFromRecord(employee, ["resolved_employee_id", "employee_id", "employeeId", "id"]) ?? `employee-${index}`)
            }
            loading={loading}
            itemsPerPage={25}
            storageKey="access-organization:employees"
            enableAnimations
            emptyContent={employeeSearch.trim() ? "No assigned employees matched your search." : "No employees assigned to this organization yet."}
            showToolbar={false}
            fillHeight
            pinFirstColumn
          />
          </>
        ) : null}
      </PageShellBody>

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
            value={selectedEmployeeId}
            onChange={(value) => setSelectedEmployeeId(value)}
            search={searchEmployees}
            getOptionValue={(employee) => String(readNumberFromRecord(employee, ["id", "employee_id", "employeeId"]) ?? "")}
            getOptionLabel={(employee) =>
              [
                readStringFromRecord(employee, ["first_name"]),
                readStringFromRecord(employee, ["middle_name"]),
                readStringFromRecord(employee, ["last_name"]),
              ]
                .filter(Boolean)
                .join(" ") ||
              readStringFromRecord(employee, ["full_name", "fullName", "display_name", "name"]) ||
              `Employee ${readNumberFromRecord(employee, ["id", "employee_id", "employeeId"]) ?? ""}`.trim()
            }
            getOptionDescription={(employee) =>
              readStringFromRecord(employee, ["employee_no", "employeeNo", "employee_number", "employeeNumber"])
            }
            getOptionDisabled={(employee) => {
              const employeeId = readNumberFromRecord(employee, ["id", "employee_id", "employeeId"])
              const employeeNo = readStringFromRecord(employee, ["employee_no", "employeeNo", "employee_number", "employeeNumber"])
              const assigned =
                (employeeId !== null && assignedEmployeeKeys.has(`id:${employeeId}`)) ||
                (employeeNo !== null && assignedEmployeeKeys.has(`no:${employeeNo}`))
              return assigned ? "Already in this organization" : false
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
            setEmployeePendingRemoval(null)
          }
        }}
      >
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove employee?</AlertDialogTitle>
            <AlertDialogDescription>
              {readStringFromRecord(employeePendingRemoval ?? {}, ["employee_name", "full_name", "name"]) ?? "The selected employee"}
              {" "}(employee no{" "}
              {readStringFromRecord(employeePendingRemoval ?? {}, [
                "resolved_employee_no",
                "employee_no",
                "employee_number",
                "employeeNumber",
              ]) ?? "-"}) will be removed from this access organization.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {removeError ? <p role="alert" className="text-sm text-destructive">{removeError}</p> : null}
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => {
                setRemoveConfirmOpen(false)
                setRemoveError(null)
                setEmployeePendingRemoval(null)
              }}
            >
              Cancel
            </AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              className="min-w-24"
              onClick={() => void onRemoveEmployee()}
              disabled={
                !employeePendingRemoval ||
                removingEmployeeId ===
                  String(
                    readNumberFromRecord(employeePendingRemoval ?? {}, [
                      "resolved_employee_id",
                      "employee_id",
                      "employeeId",
                      "id",
                    ]) ?? ""
                  )
              }
            >
              {removingEmployeeId &&
              removingEmployeeId ===
                String(
                  readNumberFromRecord(employeePendingRemoval ?? {}, [
                    "resolved_employee_id",
                    "employee_id",
                    "employeeId",
                    "id",
                  ]) ?? ""
                )
                ? "Removing…"
                : "Remove employee"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageShell>
  )
}
