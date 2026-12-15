"use client"

import { WeekPlanSchedule } from "./week-plan-schedule"

import { Input } from "@/components/ui/input"
import { FluentLoadingIndicator } from "@/components/common/FluentLoadingIndicator"
import * as React from "react"
import Link from "next/link"
import {
  ArrowDownload16Regular,
  ArrowUpload16Regular,
  DataUsage16Regular,
  Delete16Regular,
  Edit16Regular,
  Eye16Regular,
  History16Regular,
  Info16Regular,
  Add16Regular,
  Building20Regular,
  CalendarLtr20Regular,
  Document20Regular,
  PeopleTeam20Regular,
} from "@fluentui/react-icons"
import {
  ActivityIcon,
  DoorOpenIcon,
  HistoryIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { PageShell, PageShellField, PageShellHeader } from "@/components/dashboard/page-shell"
import { PageShellToolbar, type PageShellActiveFilter } from "@/components/dashboard/page-shell-toolbar"
import { FluentSearchBox } from "@/components/common/fluent-search-box"
import {
  ProfileErrorState,
  ProfileLoadingState,
  ProfileNotice,
  RecordStatusTag,
} from "@/components/dashboard/employee-profile/profile-kit"
import { FluentSelect } from "@/components/ui/fluent-select"
import { ResizableTable } from "@/components/ui/resizable-table"
import { Textarea } from "@/components/ui/textarea"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { useFluentToastState } from "@/components/ui/use-fluent-toast-state"
import {
  createAccessControlResource,
  createAccessScheduleTemplate,
  deleteAccessControlResourceById,
  deleteAccessScheduleTemplate,
  getAccessControlResourceById,
  getAccessScheduleTemplate,
  listAttendanceDevices,
  listAccessControlResources,
  scheduleDeployment, type ScheduleDeploymentState,
  listAccessScheduleTemplates,
  listBranches,
  listDepartments,
  syncAccessScheduleTemplateToDevice,
  syncAccessScheduleTemplatesFromDevice,
  syncAccessControlDeviceWeekPlans,
  syncAccessWeekPlanToDevice,
  previewAccessScheduleImpact,
  type AccessScheduleImpact,
  type AccessControlResourceKey,
  type AdminRecord,
  updateAccessControlResourceById,
  updateAccessScheduleTemplate,
} from "@/lib/admin-api"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { canSeeDashboardPage } from "@/lib/forbidden-routes"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { useForbiddenRouteGuard } from "@/hooks/use-forbidden-route-guard"
import { useDebouncedValue } from "@/hooks/use-debounced-value"
import { AUTH_STORAGE_KEYS } from "@/utils/constants"
import { readStoredCompanyName } from "@/components/dashboard/admin-view-shared"

export type AccessControlSectionKey = "templates" | "organizations" | "groups" | "week-plans"
type FieldType = "text" | "number" | "boolean" | "select" | "json"

type FieldConfig = {
  key: string
  label: string
  type: FieldType
  required?: boolean
  options?: string[]
  placeholder?: string
}

const TOKEN_STORAGE_KEY = "hrms.admin.accessToken"
const WEEK_PLAN_NAME_KEYS = ["name", "plan_name", "planName"]

const ROUTE_TO_RESOURCE: Record<AccessControlSectionKey, AccessControlResourceKey> = {
  templates: "schedule-templates",
  organizations: "organizations",
  groups: "groups",
  "week-plans": "week-plans",
}

const SECTION_PERMISSION_PREFIX: Record<AccessControlSectionKey, string> = {
  templates: "access_schedule_templates",
  organizations: "access_organizations",
  groups: "access_groups",
  "week-plans": "access_schedule_templates",
}

const SECTION_TITLES: Record<AccessControlSectionKey, string> = {
  templates: "Templates",
  organizations: "Organization",
  groups: "Groups",
  "week-plans": "Week Plans",
}

/** Page header copy and the singular noun used in drawer titles and buttons. */
const TEMPLATE_STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  { value: "ACTIVE", label: "Active" },
  { value: "INACTIVE", label: "Inactive" },
]
const TEMPLATE_TYPE_OPTIONS = [
  { value: "", label: "All types" },
  { value: "DOOR", label: "Door" },
  { value: "ATTENDANCE", label: "Attendance" },
  { value: "MIXED", label: "Mixed" },
]

const SECTION_META: Record<AccessControlSectionKey, { heading: string; description: string; noun: string }> = {
  templates: { heading: "Schedule templates", description: "Door and attendance schedules assigned to devices.", noun: "template" },
  organizations: { heading: "Organizations", description: "Organization units mirrored on access devices.", noun: "organization" },
  groups: { heading: "Access groups", description: "Groups that link people to devices and schedules.", noun: "group" },
  "week-plans": { heading: "Week plans", description: "Weekly time windows used by schedule templates.", noun: "week plan" },
}

const STATUS_COLUMN_KEYS = new Set(["status", "sync_status", "syncStatus"])

const ROW_ICON_BUTTON =
  "inline-flex size-8 items-center justify-center rounded-md border border-transparent text-muted-foreground transition-colors hover:border-border hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40"

const DANGER_BUTTON =
  "inline-flex h-8 items-center justify-center rounded-md bg-rose-600 px-3 text-sm font-medium text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"

/** Form label in the drawer style; the asterisk stays out of the accessible name. */
function FormField({ label, required, wide, children }: {
  label: string
  required?: boolean
  wide?: boolean
  children: React.ReactNode
}) {
  return (
    <label className={cn("flex min-w-0 flex-col gap-1.5", wide && "@md/drawer:col-span-2")}>
      <span className="text-sm font-medium text-foreground">
        {label}
        {required ? <span aria-hidden="true" className="text-destructive"> *</span> : null}
      </span>
      {children}
    </label>
  )
}

function InfoTip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger
        type="button"
        className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        aria-label={label}
      >
        <Info16Regular className="size-4" />
      </TooltipTrigger>
      <TooltipContent side="bottom" align="start">{children}</TooltipContent>
    </Tooltip>
  )
}

const DOOR_FIELDS: FieldConfig[] = [
  { key: "door_no", label: "Door Number", type: "number", required: true },
  { key: "door_name", label: "Door Name", type: "text", required: true },
  { key: "branch_id", label: "Branch", type: "number" },
  { key: "magnetic_type", label: "Magnetic Type", type: "text" },
  { key: "open_button_type", label: "Open Button Type", type: "text" },
  { key: "open_duration", label: "Open Duration", type: "number" },
  { key: "disabled_open_duration", label: "Disabled Open Duration", type: "number" },
  { key: "magnetic_alarm_timeout", label: "Magnetic Alarm Timeout", type: "number" },
  { key: "enable_leader_card", label: "Enable Leader Card", type: "boolean" },
  { key: "leader_card_mode", label: "Leader Card Mode", type: "text" },
  { key: "leader_card_open_duration", label: "Leader Card Open Duration", type: "number" },
  { key: "remote_control_pw_status", label: "Remote Control Password Status", type: "boolean" },
  { key: "sync_status", label: "Sync Status", type: "select", options: ["PENDING", "SYNCED", "FAILED"] },
  { key: "metadata", label: "Metadata", type: "json", placeholder: "{\"floor\":\"Ground\"}" },
]

const SECTION_FIELDS: Record<AccessControlSectionKey, FieldConfig[]> = {
  templates: [
    { key: "device_id", label: "Device", type: "number", required: true },
    { key: "template_name", label: "Template Name", type: "text", required: true },
    { key: "hikvision_template_no", label: "Hikvision Template No", type: "text", required: true },
    { key: "week_plan_id", label: "Week Plan", type: "number", required: true },
    { key: "hikvision_week_plan_no", label: "Hikvision Week Plan No", type: "text", required: true },
    { key: "branch_id", label: "Branch", type: "number" },
    { key: "holiday_group_no", label: "Holiday Group No", type: "text" },
    {
      key: "schedule_type",
      label: "Schedule Type",
      type: "select",
      options: ["DOOR", "ATTENDANCE", "MIXED"],
      required: true,
    },
    { key: "status", label: "Status", type: "select", options: ["ACTIVE", "INACTIVE"], required: true },
    { key: "metadata", label: "Metadata", type: "json", placeholder: "{}" },
  ],
  organizations: [
    { key: "org_name", label: "Organization Name", type: "text", required: true },
    { key: "name", label: "Display Name", type: "text" },
    { key: "org_code", label: "Organization Code", type: "text" },
    { key: "description", label: "Description", type: "text" },
    { key: "branch_id", label: "Branch", type: "number" },
    { key: "department_id", label: "Department", type: "number" },
    { key: "device_id", label: "Device", type: "number" },
    { key: "parent_id", label: "Parent Organization", type: "number" },
    { key: "hikvision_org_index", label: "Hikvision Org Index", type: "text" },
    { key: "hikvision_group_no", label: "Hikvision Group No", type: "text" },
    { key: "metadata", label: "Metadata", type: "json", placeholder: "{\"site\":\"HQ\"}" },
  ],
  groups: [
    { key: "group_name", label: "Group Name", type: "text", required: true },
    { key: "name", label: "Display Name", type: "text" },
    { key: "group_code", label: "Group Code", type: "text" },
    { key: "description", label: "Description", type: "text" },
    { key: "device_id", label: "Device", type: "number" },
    { key: "branch_id", label: "Branch", type: "number" },
    { key: "status", label: "Status", type: "select", options: ["ACTIVE", "INACTIVE"] },
    { key: "metadata", label: "Metadata", type: "json", placeholder: "{\"members\":10}" },
  ],
  "week-plans": [
    { key: "device_id", label: "Device", type: "number", required: true },
    { key: "hikvision_plan_no", label: "Hikvision Plan No", type: "text", required: true },
    { key: "name", label: "Plan Name", type: "text" },
    { key: "branch_id", label: "Branch", type: "number" },
    { key: "enable", label: "Enabled", type: "boolean" },
    { key: "description", label: "Description", type: "text" },
    {
      key: "segments",
      label: "Segments",
      type: "json",
      placeholder:
        '[{"week":"Monday","segment_no":1,"TimeSegment":{"beginTime":"08:00:00","endTime":"17:00:00"}}]',
    },
    { key: "metadata", label: "Metadata", type: "json", placeholder: "{\"source\":\"HQ\"}" },
  ],
}

const DOOR_FIELD_ALIASES: Record<string, string[]> = {
  door_no: ["doorNo"],
  door_name: ["doorName"],
  branch_id: ["branchId"],
  magnetic_type: ["magneticType"],
  open_button_type: ["openButtonType"],
  open_duration: ["openDuration"],
  disabled_open_duration: ["disabledOpenDuration"],
  magnetic_alarm_timeout: ["magneticAlarmTimeout"],
  enable_leader_card: ["enableLeaderCard"],
  leader_card_mode: ["leaderCardMode"],
  leader_card_open_duration: ["leaderCardOpenDuration"],
  remote_control_pw_status: ["remoteControlPwStatus"],
  sync_status: ["syncStatus"],
  metadata: ["metadataExtras"],
}

const FIELD_VALUE_ALIASES: Record<AccessControlSectionKey, Record<string, string[]>> = {
  templates: {
    device_id: ["deviceId"],
    template_name: ["templateName"],
    hikvision_template_no: ["hikvisionTemplateNo"],
    week_plan_id: ["weekPlanId"],
    hikvision_week_plan_no: ["hikvisionWeekPlanNo"],
    branch_id: ["branchId"],
    holiday_group_no: ["holidayGroupNo"],
    schedule_type: ["scheduleType"],
    metadata: ["metadataExtras"],
  },
  organizations: {
    org_name: ["orgName"],
    org_code: ["orgCode"],
    branch_id: ["branchId"],
    department_id: ["departmentId"],
    device_id: ["deviceId"],
    parent_id: ["parentId"],
    hikvision_org_index: ["hikvisionOrgIndex"],
    hikvision_group_no: ["hikvisionGroupNo"],
    metadata: ["metadataExtras"],
  },
  groups: {
    group_name: ["groupName"],
    group_code: ["groupCode"],
    device_id: ["deviceId"],
    branch_id: ["branchId"],
    metadata: ["metadataExtras"],
  },
  "week-plans": {
    device_id: ["deviceId"],
    hikvision_plan_no: ["hikvisionPlanNo", "hikvision_week_plan_no"],
    branch_id: ["branchId"],
    metadata: ["metadataExtras"],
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

function buildInitialState(fields: FieldConfig[]) {
  const initial: Record<string, string> = {}
  for (const field of fields) {
    initial[field.key] = ""
  }
  return initial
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

function readFieldValue(
  row: AdminRecord,
  field: FieldConfig,
  aliases: Record<string, string[]>
) {
  const candidateKeys = [field.key, ...(aliases[field.key] ?? [])]
  for (const candidateKey of candidateKeys) {
    const value = row[candidateKey]
    if (value !== null && value !== undefined) {
      return value
    }
  }
  return undefined
}

function buildEditState(
  fields: FieldConfig[],
  row: AdminRecord,
  aliases: Record<string, string[]>
) {
  const next: Record<string, string> = {}
  for (const field of fields) {
    const value = readFieldValue(row, field, aliases)
    if (value === null || value === undefined) {
      next[field.key] = ""
      continue
    }
    if (field.type === "json") {
      next[field.key] = typeof value === "string" ? value : JSON.stringify(value, null, 2)
      continue
    }
    if (typeof value === "boolean") {
      next[field.key] = value ? "true" : "false"
      continue
    }
    next[field.key] = String(value)
  }
  return next
}

function toPayload(fields: FieldConfig[], values: Record<string, string>) {
  const payload: AdminRecord = {}
  for (const field of fields) {
    const raw = values[field.key]
    const trimmed = raw.trim()

    if (field.required && !trimmed) {
      throw new Error(`${field.label} is required.`)
    }

    if (!trimmed) {
      continue
    }

    if (field.type === "number") {
      const parsed = Number(trimmed)
      if (!Number.isFinite(parsed)) {
        throw new Error(`${field.label} must be a valid number.`)
      }
      payload[field.key] = parsed
      continue
    }

    if (field.type === "boolean") {
      if (trimmed !== "true" && trimmed !== "false") {
        throw new Error(`${field.label} must be Yes or No.`)
      }
      payload[field.key] = trimmed === "true"
      continue
    }

    if (field.type === "json") {
      payload[field.key] = JSON.parse(trimmed)
      continue
    }

    payload[field.key] = trimmed
  }
  return payload
}

export function DeviceDoorEditor({ deviceId, deviceName, door, canReadBranches, onClose, onSaved }: {
  deviceId: string
  deviceName: string
  door?: AdminRecord
  canReadBranches: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const [initialValues] = React.useState(() =>
    door ? buildEditState(DOOR_FIELDS, door, DOOR_FIELD_ALIASES) : buildInitialState(DOOR_FIELDS),
  )
  const [values, setValues] = React.useState(initialValues)
  const [branches, setBranches] = React.useState<AdminRecord[]>([])
  const [branchesLoading, setBranchesLoading] = React.useState(canReadBranches)
  const [branchError, setBranchError] = React.useState("")
  const [error, setError] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const fields = DOOR_FIELDS.filter((field) => field.key !== "branch_id" || canReadBranches)

  React.useEffect(() => {
    const token = readStoredToken()
    if (!canReadBranches || !token) return
    let active = true
    void listBranches(token, { page: 1, limit: 100, sortBy: "created_at", sortOrder: "DESC" })
      .then(({ rows }) => { if (active) setBranches(rows) })
      .catch(() => { if (active) setBranchError("Could not load branch choices.") })
      .finally(() => { if (active) setBranchesLoading(false) })
    return () => { active = false }
  }, [canReadBranches])

  async function save() {
    const token = readStoredToken()
    if (!token) { setError("Please sign in again."); return }
    setBusy(true)
    setError("")
    try {
      const edited = fields.filter((field) => !door || values[field.key] !== initialValues[field.key])
      if (edited.length === 0) { onClose(); return }
      const payload = toPayload(edited, values)
      if (door) {
        if (edited.some((field) => field.key === "branch_id") && !values.branch_id) payload.branch_id = null
        await updateAccessControlResourceById(token, "doors", String(door.id), payload, deviceId)
      } else {
        await createAccessControlResource(token, "doors", { ...payload, device_id: Number(deviceId) })
      }
      onSaved()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the door.")
    } finally { setBusy(false) }
  }

  return <AppDrawer open busy={busy} onOpenChange={(open) => { if (!open && !busy) onClose() }}
    icon={door ? <PencilIcon /> : <DoorOpenIcon />}
    title={door ? "Edit door" : "Add door"} description={deviceName} footer={
      <><Button type="button" variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button type="button" disabled={busy} onClick={() => void save()}>Save door</Button></>
    }>
    {error || branchError ? (
      <div className="mb-4 flex flex-col gap-2">
        {error && <ProfileNotice tone="danger">{error}</ProfileNotice>}
        {branchError && <ProfileNotice tone="danger">{branchError}</ProfileNotice>}
      </div>
    ) : null}
    <div className="grid gap-4 @md/drawer:grid-cols-2">
      {fields.map((field) =>
        <FormField key={field.key} label={field.label} required={field.required} wide={field.type === "json"}>
          <FieldInput field={field} value={values[field.key]} branches={branches} lookupLoading={branchesLoading} onChange={(value) => setValues((current) => ({ ...current, [field.key]: value }))} />
        </FormField>
      )}
    </div>
  </AppDrawer>
}

export function DeviceDoorConfiguration({ door }: { door: AdminRecord }) {
  const fields = [
    ...DOOR_FIELDS.filter(({ key }) => !["door_name", "door_no", "metadata"].includes(key)),
    { key: "last_synced_at", label: "Last synced" },
    { key: "created_at", label: "Created" },
    { key: "updated_at", label: "Updated" },
  ]
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold text-foreground">Saved configuration</h3>
      <dl className="grid gap-3 text-sm @md/drawer:grid-cols-2">
        {fields.map(({ key, label }) => {
          const value = door[key] ?? (DOOR_FIELD_ALIASES[key] ?? []).map((alias) => door[alias]).find((item) => item != null)
          if (value == null || value === "") return null
          return (
            <div key={key} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="break-words text-foreground">{typeof value === "boolean" ? (value ? "Yes" : "No") : stringifyValue(value)}</dd>
            </div>
          )
        })}
      </dl>
      {door.metadata != null && (
        <details className="border-t border-border pt-3 text-sm">
          <summary className="cursor-pointer font-medium text-foreground">Metadata</summary>
          <pre className="mt-2 whitespace-pre-wrap break-words rounded-md bg-muted/40 p-2 text-xs">{JSON.stringify(door.metadata, null, 2)}</pre>
        </details>
      )}
    </section>
  )
}

function prettifyLabel(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replaceAll("_", " ")
    .replaceAll("-", " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

function isIsoDateString(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) || /^\d{4}-\d{2}-\d{2}T/.test(value)
}

function isTimeValue(value: string) {
  return /^\d{2}:\d{2}(:\d{2})?$/.test(value)
}

function formatDisplayDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(date)
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date)
}

function formatDisplayTime(value: string) {
  const [hours, minutes] = value.split(":")
  const hourNumber = Number(hours)
  const minuteNumber = Number(minutes)
  if (!Number.isInteger(hourNumber) || !Number.isInteger(minuteNumber)) {
    return value
  }

  const date = new Date()
  date.setHours(hourNumber, minuteNumber, 0, 0)
  return new Intl.DateTimeFormat("en-GB", {
    hour: "numeric",
    minute: "2-digit",
  }).format(date)
}

function stringifyValue(value: unknown): string {
  if (value === null || value === undefined) return "-"
  if (typeof value === "string") {
    const trimmed = value.trim()
    if (!trimmed) return "-"
    if (isIsoDateString(trimmed)) {
      return formatDisplayDate(trimmed)
    }
    if (isTimeValue(trimmed)) {
      return formatDisplayTime(trimmed)
    }
    if (
      !trimmed.includes(" ") &&
      !trimmed.includes("/") &&
      !trimmed.includes(":") &&
      !trimmed.includes(".") &&
      /[A-Z]/.test(trimmed) &&
      /[a-z]/.test(trimmed)
    ) {
      return prettifyLabel(trimmed)
    }
    return trimmed
  }
  if (typeof value === "number" || typeof value === "boolean") return String(value)
  if (Array.isArray(value)) return value.length ? `${value.length} item(s)` : "-"
  if (typeof value === "object") return "Object"
  return "-"
}

function resolveVisibleColumns(rows: AdminRecord[], section?: AccessControlSectionKey) {
  const preferred =
    section === "templates"
      ? [
          "template_name",
          "templateName",
          "hikvision_template_no",
          "hikvisionTemplateNo",
          "schedule_type",
          "scheduleType",
          "status",
          "device_id",
          "deviceId",
          "week_plan_id",
          "weekPlanId",
          "hikvision_week_plan_no",
          "hikvisionWeekPlanNo",
          "branch_id",
          "branchId",
          "holiday_group_no",
          "holidayGroupNo",
          "id",
        ]
      : [
          "id",
          "door_name",
          "doorName",
          "door_no",
          "doorNo",
          "group_name",
          "groupName",
          "org_name",
          "orgName",
          "template_name",
          "templateName",
          "name",
          "group_code",
          "groupCode",
          "org_code",
          "orgCode",
          "hikvision_template_no",
          "hikvisionTemplateNo",
          "status",
          "description",
          "device_id",
          "deviceId",
          "branch_id",
          "branchId",
          "company_id",
          "companyId",
          "created_at",
          "updated_at",
        ]
  const keySet = new Set<string>()
  rows.forEach((row) => Object.keys(row).forEach((key) => keySet.add(key)))
  if (section === "week-plans" && rows.length > 0) {
    WEEK_PLAN_NAME_KEYS.forEach((key) => keySet.delete(key))
    keySet.add("name")
  }
  const ordered = preferred.filter((key) => keySet.has(key))
  const extras = Array.from(keySet).filter((key) => !ordered.includes(key)).sort((a, b) => a.localeCompare(b))
  const columns = [...ordered, ...extras].slice(0, 8)
  return section === "groups" ? columns.filter((key) => key !== "description") : columns
}

function getAccessControlColumnLabel(key: string) {
  if (key === "company_id" || key === "companyId") return "Company"
  if (key === "branch_id" || key === "branchId") return "Branch"
  if (key === "device_id" || key === "deviceId") return "Device"
  if (key === "department_id" || key === "departmentId") return "Department"
  if (key === "parent_id" || key === "parentId") return "Parent Organization"
  if (key === "week_plan_id" || key === "weekPlanId") return "Week Plan"
  if (key === "hikvision_template_no" || key === "hikvisionTemplateNo") return "Hik Template #"
  if (key === "hikvision_week_plan_no" || key === "hikvisionWeekPlanNo") return "Hik Week Plan #"
  if (key === "schedule_type" || key === "scheduleType") return "Type"
  if (key === "template_name" || key === "templateName") return "Template"
  if (key === "holiday_group_no" || key === "holidayGroupNo") return "Holiday Group"
  if (key === "enable") return "Enabled"

  return prettifyLabel ? prettifyLabel(key) : key.replace(/_/g, " ").slice(0, 12)
}

function emptyTemplateCreateValues() {
  return {
    device_id: "",
    template_name: "",
    hikvision_template_no: "",
    week_plan_id: "",
    hikvision_week_plan_no: "",
    branch_id: "",
    holiday_group_no: "",
    schedule_type: "DOOR",
    status: "ACTIVE",
    metadata: "{}",
  }
}

function resolveWeekPlanHikvisionNo(plan: AdminRecord | null | undefined) {
  if (!plan) return ""
  return (
    readStringFromRecord(plan, [
      "hikvision_plan_no",
      "hikvisionPlanNo",
      "hikvision_week_plan_no",
      "hikvisionWeekPlanNo",
      "plan_no",
      "planNo",
    ]) ?? ""
  )
}

export function resolveWeekPlanName(plan: AdminRecord, hikNo = resolveWeekPlanHikvisionNo(plan)) {
  const planNo = hikNo || readNumberFromRecord(plan, ["id", "week_plan_id", "weekPlanId"])
  return readStringFromRecord(plan, WEEK_PLAN_NAME_KEYS) ??
    (planNo === null ? "Week Plan" : `Week Plan ${planNo}`)
}

function resolveRowId(row: AdminRecord, fallbackIndex: number) {
  const candidates = [
    row.id,
    row.door_id,
    row.doorId,
    row.organization_id,
    row.organizationId,
    row.group_id,
    row.groupId,
    row.template_id,
    row.templateId,
    row.code,
  ]
  const match = candidates.find((value) => typeof value === "string" || typeof value === "number")
  return match ?? fallbackIndex
}

function toLookupMap(
  rows: AdminRecord[],
  idKeys: string[],
  labelResolver: (row: AdminRecord, id: number) => string
) {
  const map = new Map<number, string>()
  for (const row of rows) {
    const id = readNumberFromRecord(row, idKeys)
    if (id === null || map.has(id)) continue
    map.set(id, labelResolver(row, id))
  }
  return map
}

function formatLoadError(errorObject: unknown, fallback: string) {
  if (errorObject instanceof Error && errorObject.message) {
    return errorObject.message
  }
  return fallback
}

function FieldInput({
  field,
  value,
  onChange,
  branches = [],
  departments = [],
  devices = [],
  organizations = [],
  weekPlans = [],
  lookupLoading = false,
  onWeekPlanSelected,
}: {
  field: FieldConfig
  value: string
  onChange: (next: string) => void
  branches?: AdminRecord[]
  departments?: AdminRecord[]
  devices?: AdminRecord[]
  organizations?: AdminRecord[]
  weekPlans?: AdminRecord[]
  lookupLoading?: boolean
  onWeekPlanSelected?: (plan: AdminRecord | null) => void
}) {
  if (field.key === "branch_id") {
    const emptyLabel = lookupLoading ? "Loading branches..." : "Select branch"
    return (
      <FluentSelect
        ariaLabel={field.label}
        className="w-full"
        value={value}
        placeholder={emptyLabel}
        onChange={onChange}
        options={[
          { value: "", label: emptyLabel },
          ...branches.flatMap((branch) => {
            const id = readNumberFromRecord(branch, ["id", "branch_id"])
            if (id === null) return []
            return [{
              value: String(id),
              label: readStringFromRecord(branch, ["name", "title", "display_name"]) ?? `Branch ${id}`,
            }]
          }),
        ]}
      />
    )
  }

  if (field.key === "department_id") {
    const emptyLabel = lookupLoading ? "Loading departments..." : "Select department"
    return (
      <FluentSelect
        ariaLabel={field.label}
        className="w-full"
        value={value}
        placeholder={emptyLabel}
        onChange={onChange}
        options={[
          { value: "", label: emptyLabel },
          ...departments.flatMap((department) => {
            const id = readNumberFromRecord(department, ["id", "department_id"])
            if (id === null) return []
            return [{
              value: String(id),
              label: readStringFromRecord(department, ["name", "title", "display_name"]) ?? `Department ${id}`,
            }]
          }),
        ]}
      />
    )
  }

  if (field.key === "device_id") {
    const emptyLabel = lookupLoading ? "Loading devices..." : "Select device"
    return (
      <FluentSelect
        ariaLabel={field.label}
        className="w-full"
        value={value}
        placeholder={emptyLabel}
        onChange={onChange}
        options={[
          { value: "", label: emptyLabel },
          ...devices.flatMap((device) => {
            const id = readNumberFromRecord(device, ["id", "device_id"])
            if (id === null) return []
            const name =
              readStringFromRecord(device, ["device_name", "deviceName", "name"]) ??
              `Device ${id}`
            const code = readStringFromRecord(device, ["device_code", "deviceCode"])
            return [{
              value: String(id),
              label: code ? `${name} (${code})` : name,
            }]
          }),
        ]}
      />
    )
  }

  if (field.key === "parent_id") {
    const emptyLabel = lookupLoading ? "Loading organizations..." : "Select parent organization"
    return (
      <FluentSelect
        ariaLabel={field.label}
        className="w-full"
        value={value}
        placeholder={emptyLabel}
        onChange={onChange}
        options={[
          { value: "", label: emptyLabel },
          ...organizations.flatMap((organization) => {
            const id = readNumberFromRecord(organization, ["id", "organization_id", "organizationId"])
            if (id === null) return []
            return [{
              value: String(id),
              label: readStringFromRecord(organization, ["org_name", "orgName", "name"]) ?? `Organization ${id}`,
            }]
          }),
        ]}
      />
    )
  }

  if (field.key === "week_plan_id") {
    const emptyLabel = lookupLoading ? "Loading week plans..." : "Select week plan"
    return (
      <FluentSelect
        ariaLabel={field.label}
        className="w-full"
        value={value}
        placeholder={emptyLabel}
        onChange={(next) => {
          onChange(next)
          if (!onWeekPlanSelected) return
          if (!next.trim()) {
            onWeekPlanSelected(null)
            return
          }
          const selected =
            weekPlans.find((plan) => {
              const id = readNumberFromRecord(plan, ["id", "week_plan_id", "weekPlanId"])
              return id !== null && String(id) === next
            }) ?? null
          onWeekPlanSelected(selected)
        }}
        options={[
          { value: "", label: emptyLabel },
          ...weekPlans.flatMap((plan) => {
            const id = readNumberFromRecord(plan, ["id", "week_plan_id", "weekPlanId"])
            if (id === null) return []
            const hikNo = resolveWeekPlanHikvisionNo(plan)
            const name = resolveWeekPlanName(plan, hikNo)
            return [{
              value: String(id),
              label: hikNo ? `${name} (#${hikNo})` : name,
            }]
          }),
        ]}
      />
    )
  }

  if (field.type === "select") {
    return (
      <FluentSelect
        ariaLabel={field.label}
        className="w-full"
        value={value}
        placeholder={`Select ${field.label}`}
        onChange={onChange}
        options={[
          { value: "", label: `Select ${field.label}` },
          ...(field.options ?? []).map((option) => ({ value: option, label: option })),
        ]}
      />
    )
  }

  if (field.type === "boolean") {
    return (
      <FluentSelect
        ariaLabel={field.label}
        className="w-full"
        value={value}
        placeholder={`Select ${field.label}`}
        onChange={onChange}
        options={[
          { value: "", label: `Select ${field.label}` },
          { value: "true", label: "Yes" },
          { value: "false", label: "No" },
        ]}
      />
    )
  }

  if (field.type === "json") {
    return (
      <Textarea
        className="min-h-20 w-full font-mono text-xs"
        value={value}
        placeholder={field.placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    )
  }

  return (
    <Input
      type={field.type === "number" ? "number" : "text"}
      value={value}
      placeholder={field.placeholder}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}

export function AccessControlManagementView({
  section: activeSection,
}: {
  section: AccessControlSectionKey
  /** Kept for API compatibility; the section menu above the page names the module. */
  moduleTitle?: string
}) {
  const actor = useDashboardActor()
  const [currentCompanyName, setCurrentCompanyName] = React.useState<string | null>(() =>
    readStoredCompanyName()
  )
  const sectionPath = `/dashboard/access-control/${activeSection}`
  const canAccess =
    actor.ready &&
    canSeeDashboardPage(sectionPath, actor.permissionLabels, actor.accessMode)
  useForbiddenRouteGuard(canAccess)
  const resource = ROUTE_TO_RESOURCE[activeSection]
  const fields = React.useMemo(() => SECTION_FIELDS[activeSection], [activeSection])
  const fieldAliases = React.useMemo(() => FIELD_VALUE_ALIASES[activeSection], [activeSection])
  const title = SECTION_TITLES[activeSection]
  const meta = SECTION_META[activeSection]

  const [rows, setRows] = React.useState<AdminRecord[]>([])
  const [branches, setBranches] = React.useState<AdminRecord[]>([])
  const [departments, setDepartments] = React.useState<AdminRecord[]>([])
  const [devices, setDevices] = React.useState<AdminRecord[]>([])
  const [organizations, setOrganizations] = React.useState<AdminRecord[]>([])
  const [weekPlans, setWeekPlans] = React.useState<AdminRecord[]>([])
  const [lookupLoading, setLookupLoading] = React.useState(false)
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [formError, setFormError] = React.useState<string | null>(null)
  const [message, setMessage] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)

  useFluentToastState(message, setMessage, "success")
  const [createValues, setCreateValues] = React.useState<Record<string, string>>(() =>
    activeSection === "templates" ? emptyTemplateCreateValues() : buildInitialState(fields)
  )
  const [editValues, setEditValues] = React.useState<Record<string, string>>(() => buildInitialState(fields))
  const [editingId, setEditingId] = React.useState("")
  const [deletingId, setDeletingId] = React.useState("")
  const [deletingName, setDeletingName] = React.useState("")
  const [deleteConfirmation, setDeleteConfirmation] = React.useState("")
  const [createOpen, setCreateOpen] = React.useState(false)
  const [editOpen, setEditOpen] = React.useState(false)
  const [deleteOpen, setDeleteOpen] = React.useState(false)
  const [templateSearch, setTemplateSearch] = React.useState("")
  const debouncedTemplateSearch = useDebouncedValue(templateSearch, 350)
  const [templateStatusFilter, setTemplateStatusFilter] = React.useState("")
  const [templateTypeFilter, setTemplateTypeFilter] = React.useState("")
  const [syncFromDeviceId, setSyncFromDeviceId] = React.useState("")
  const [syncToOpen, setSyncToOpen] = React.useState(false)
  const [syncToRecordId, setSyncToRecordId] = React.useState("")
  const [syncToDeviceId, setSyncToDeviceId] = React.useState("")
  const [syncing, setSyncing] = React.useState(false)
  const [impactOpen, setImpactOpen] = React.useState(false)
  const [historyId, setHistoryId] = React.useState<string | null>(null)
  const [scheduleDetails, setScheduleDetails] = React.useState<AdminRecord | null>(null)
  const [historyError, setHistoryError] = React.useState("")
  const [deployment, setDeployment] = React.useState<ScheduleDeploymentState | null>(null)
  const [deploymentBusy, setDeploymentBusy] = React.useState(false)
  const [deploymentError, setDeploymentError] = React.useState("")
  const isWeekPlan = activeSection === "week-plans"
  const history: AdminRecord[] = Array.isArray(scheduleDetails?.revisions) ? scheduleDetails.revisions : []
  const canDeploySchedule = actor.ready && ["access_control_sync:execute","data_scope:company",activeSection === "templates" ? "access_schedule_templates:update" : "access_week_plans:update"].every(permission => canPerformPermission(actor.permissionLabels, permission))
  React.useEffect(() => {
    const token = readStoredToken()
    if (!historyId || !token || (activeSection !== "templates" && activeSection !== "week-plans")) return
    let active = true
    setScheduleDetails(null)
    setHistoryError("")
    setDeployment(null)
    setDeploymentError("")
    if (canDeploySchedule) {
      scheduleDeployment(token, activeSection === "templates" ? "template" : "week-plan", historyId)
        .then(state => { if (active && token === readStoredToken()) setDeployment(state) })
        .catch((error: Error) => { if (active) setDeploymentError(error.message) })
    }
    const detail = activeSection === "templates" ? getAccessScheduleTemplate(token, historyId) : getAccessControlResourceById(token, "week-plans", historyId)
    detail.then(record => {
      if (!active || token !== readStoredToken()) return
      if (record) setScheduleDetails(record)
      else setHistoryError("Schedule details could not be found.")
    }).catch((error: Error) => { if (active) setHistoryError(error.message) })
    return () => { active = false }
  }, [historyId, activeSection, canDeploySchedule])
  async function toggleDeployment() {
    const token = readStoredToken()
    const revision = Number(history[0]?.revision)
    if (!token || !historyId || !deployment || !canDeploySchedule || !revision) return
    setDeploymentBusy(true)
    setDeploymentError("")
    try {
      const state = await scheduleDeployment(token, activeSection === "templates" ? "template" : "week-plan", historyId, {enabled:!deployment.enabled,revision})
      if (token === readStoredToken()) setDeployment(state)
    } catch (error) { setDeploymentError(error instanceof Error ? error.message : "Could not change deployment settings.") }
    finally { setDeploymentBusy(false) }
  }
  const [impact, setImpact] = React.useState<AccessScheduleImpact | null>(null)
  const [impactLoading, setImpactLoading] = React.useState(false)
  const [impactError, setImpactError] = React.useState<string | null>(null)

  React.useEffect(() => {
    setCreateValues(activeSection === "templates" ? emptyTemplateCreateValues() : buildInitialState(fields))
    setEditValues(buildInitialState(fields))
    setEditingId("")
    setDeletingId("")
    setDeletingName("")
    setDeleteConfirmation("")
    setError(null)
    setFormError(null)
    setMessage(null)
    setTemplateSearch("")
    setTemplateStatusFilter("")
    setTemplateTypeFilter("")
    setSyncFromDeviceId("")
    setSyncToOpen(false)
    setSyncToRecordId("")
    setSyncToDeviceId("")
  }, [activeSection, fields])

  React.useEffect(() => {
    const neededKeys = new Set(fields.map((field) => field.key))
    const needsLookups =
      neededKeys.has("branch_id") ||
      neededKeys.has("department_id") ||
      neededKeys.has("device_id") ||
      neededKeys.has("parent_id") ||
      neededKeys.has("week_plan_id")

    if (!needsLookups) {
      setBranches([])
      setDepartments([])
      setDevices([])
      setOrganizations([])
      setWeekPlans([])
      setLookupLoading(false)
      return
    }

    const token = readStoredToken()
    if (!token) {
      setBranches([])
      setDepartments([])
      setDevices([])
      setOrganizations([])
      setWeekPlans([])
      return
    }

    let cancelled = false

    const loadLookups = async () => {
      setLookupLoading(true)
      try {
        const [
          branchesResult,
          departmentsResult,
          devicesResult,
          organizationsResult,
          weekPlansResult,
        ] = await Promise.all([
          neededKeys.has("branch_id")
            ? listBranches(token, { page: 1, limit: 100, sortBy: "created_at", sortOrder: "DESC" })
            : Promise.resolve({ rows: [] }),
          neededKeys.has("department_id")
            ? listDepartments(token, { page: 1, limit: 100, sortBy: "created_at", sortOrder: "DESC" })
            : Promise.resolve({ rows: [] }),
          neededKeys.has("device_id")
            ? listAttendanceDevices(token, { page: 1, limit: 100, sortBy: "created_at", sortOrder: "DESC" })
            : Promise.resolve({ rows: [] }),
          neededKeys.has("parent_id")
            ? listAccessControlResources(token, "organizations", {
                page: 1,
                limit: 100,
                sortBy: "created_at",
                sortOrder: "DESC",
              })
            : Promise.resolve({ rows: [] }),
          neededKeys.has("week_plan_id")
            ? listAccessControlResources(token, "week-plans", {
                page: 1,
                limit: 100,
                sortBy: "created_at",
                sortOrder: "DESC",
              })
            : Promise.resolve({ rows: [] }),
        ])

        if (cancelled) return

        setBranches(branchesResult.rows)
        setDepartments(departmentsResult.rows)
        setDevices(devicesResult.rows)
        setOrganizations(organizationsResult.rows)
        setWeekPlans(weekPlansResult.rows)
      } catch {
        if (cancelled) return
        setBranches([])
        setDepartments([])
        setDevices([])
        setOrganizations([])
        setWeekPlans([])
      } finally {
        if (!cancelled) {
          setLookupLoading(false)
        }
      }
    }

    void loadLookups()

    return () => {
      cancelled = true
    }
  }, [fields])

  const fetchRows = React.useCallback(async () => {
    const token = readStoredToken()
    if (!token) {
      setRows([])
      setError("Authentication required. Please log in again.")
      return
    }

    setLoading(true)
    setError(null)
    try {
      if (activeSection === "templates") {
        const result = await listAccessScheduleTemplates(token, {
          page: 1,
          limit: 100,
          sortBy: "created_at",
          sortOrder: "DESC",
          search: debouncedTemplateSearch.trim() || undefined,
          status: templateStatusFilter || undefined,
          schedule_type: templateTypeFilter || undefined,
        })
        setRows(result.rows)
      } else if (activeSection === "week-plans") {
        const result = await listAccessControlResources(token, resource, {
          page: 1,
          limit: 100,
          sortBy: "created_at",
          sortOrder: "DESC",
          search: debouncedTemplateSearch.trim() || undefined,
        })
        setRows(result.rows)
      } else {
        const result = await listAccessControlResources(token, resource, {
          page: 1,
          limit: 100,
          sortBy: "created_at",
          sortOrder: "DESC",
        })
        setRows(result.rows)
      }
    } catch (errorObject) {
      setRows([])
      setError(formatLoadError(errorObject, `Failed to load ${title.toLowerCase()}.`))
    } finally {
      setLoading(false)
    }
  }, [activeSection, debouncedTemplateSearch, resource, templateStatusFilter, templateTypeFilter, title])

  React.useEffect(() => {
    if (!canAccess) return
    void fetchRows()
  }, [canAccess, fetchRows])

  React.useEffect(() => {
    setCurrentCompanyName(readStoredCompanyName())
  }, [])

  const columns = React.useMemo(() => resolveVisibleColumns(rows, activeSection), [activeSection, rows])
  const branchNameById = React.useMemo(
    () =>
      toLookupMap(branches, ["id", "branch_id"], (row, id) =>
        readStringFromRecord(row, ["name", "title", "display_name", "branch_name"]) ?? `Branch ${id}`
      ),
    [branches]
  )
  const departmentNameById = React.useMemo(
    () =>
      toLookupMap(departments, ["id", "department_id"], (row, id) =>
        readStringFromRecord(row, ["name", "title", "display_name", "department_name"]) ?? `Department ${id}`
      ),
    [departments]
  )
  const deviceNameById = React.useMemo(
    () =>
      toLookupMap(devices, ["id", "device_id"], (row, id) => {
        const name = readStringFromRecord(row, ["device_name", "deviceName", "name"]) ?? `Device ${id}`
        const code = readStringFromRecord(row, ["device_code", "deviceCode"])
        return code ? `${name} (${code})` : name
      }),
    [devices]
  )
  const organizationNameById = React.useMemo(
    () =>
      toLookupMap(organizations, ["id", "organization_id", "organizationId"], (row, id) =>
        readStringFromRecord(row, ["org_name", "orgName", "name"]) ?? `Organization ${id}`
      ),
    [organizations]
  )
  const weekPlanNameById = React.useMemo(
    () =>
      toLookupMap(weekPlans, ["id", "week_plan_id", "weekPlanId"], (row) => {
        const hikNo = resolveWeekPlanHikvisionNo(row)
        const name = resolveWeekPlanName(row, hikNo)
        return hikNo ? `${name} (#${hikNo})` : name
      }),
    [weekPlans]
  )

  const applyWeekPlanAutoFill = React.useCallback(
    (setter: React.Dispatch<React.SetStateAction<Record<string, string>>>, plan: AdminRecord | null) => {
      const hikNo = resolveWeekPlanHikvisionNo(plan)
      if (!hikNo) return
      setter((prev) => ({
        ...prev,
        hikvision_week_plan_no: prev.hikvision_week_plan_no?.trim() ? prev.hikvision_week_plan_no : hikNo,
      }))
    },
    []
  )

  const resolveDisplayValue = React.useCallback(
    (row: AdminRecord, column: string) => {
      const companyId =
        column === "company_id" || column === "companyId"
          ? readNumberFromRecord(row, [column])
          : null
      if (companyId !== null) {
        return (
          currentCompanyName ??
          readStringFromRecord(row, ["company_name", "companyName", "name", "display_name"]) ??
          `Company ${companyId}`
        )
      }

      const branchId =
        column === "branch_id" || column === "branchId"
          ? readNumberFromRecord(row, [column])
          : null
      if (branchId !== null) {
        return branchNameById.get(branchId) ?? `Branch ${branchId}`
      }

      const departmentId =
        column === "department_id" || column === "departmentId"
          ? readNumberFromRecord(row, [column])
          : null
      if (departmentId !== null) {
        return departmentNameById.get(departmentId) ?? `Department ${departmentId}`
      }

      const deviceId =
        column === "device_id" || column === "deviceId"
          ? readNumberFromRecord(row, [column])
          : null
      if (deviceId !== null) {
        return deviceNameById.get(deviceId) ?? `Device ${deviceId}`
      }

      const parentId =
        column === "parent_id" || column === "parentId"
          ? readNumberFromRecord(row, [column])
          : null
      if (parentId !== null) {
        return organizationNameById.get(parentId) ?? `Organization ${parentId}`
      }

      const weekPlanId =
        column === "week_plan_id" || column === "weekPlanId"
          ? readNumberFromRecord(row, [column])
          : null
      if (weekPlanId !== null) {
        return weekPlanNameById.get(weekPlanId) ?? `Week Plan ${weekPlanId}`
      }

      return stringifyValue(row[column])
    },
    [
      branchNameById,
      currentCompanyName,
      departmentNameById,
      deviceNameById,
      organizationNameById,
      weekPlanNameById,
    ]
  )

  const onCreate = async () => {
    if (!canCreate) {
      setFormError(`Missing permission: ${SECTION_PERMISSION_PREFIX[activeSection]}:create`)
      return
    }
    const token = readStoredToken()
    if (!token) {
      setFormError("Authentication required. Please log in again.")
      return
    }
    try {
      const payload = toPayload(fields, createValues)
      if (activeSection === "templates") {
        if (!payload.metadata || typeof payload.metadata !== "object") {
          payload.metadata = {}
        }
        await createAccessScheduleTemplate(token, payload)
      } else {
        await createAccessControlResource(token, resource, payload)
      }
      setMessage("Created successfully.")
      setCreateOpen(false)
      setCreateValues(activeSection === "templates" ? emptyTemplateCreateValues() : buildInitialState(fields))
      setFormError(null)
      await fetchRows()
    } catch (errorObject) {
      setFormError(errorObject instanceof Error ? errorObject.message : "Create failed.")
    }
  }

  const onEdit = async () => {
    if (!canUpdate) {
      setFormError(`Missing permission: ${SECTION_PERMISSION_PREFIX[activeSection]}:update`)
      return
    }
    const token = readStoredToken()
    if (!token) {
      setFormError("Authentication required. Please log in again.")
      return
    }
    if (!editingId.trim()) {
      setFormError("Provide record id to update.")
      return
    }
    try {
      const payload = toPayload(fields, editValues)
      if (activeSection === "templates") {
        await updateAccessScheduleTemplate(token, editingId.trim(), payload)
      } else {
        await updateAccessControlResourceById(token, resource, editingId.trim(), payload)
      }
      setMessage("Updated successfully.")
      setEditOpen(false)
      setFormError(null)
      await fetchRows()
    } catch (errorObject) {
      setFormError(errorObject instanceof Error ? errorObject.message : "Update failed.")
    }
  }

  const onDelete = async () => {
    if (!canDelete) {
      setFormError(`Missing permission: ${SECTION_PERMISSION_PREFIX[activeSection]}:delete`)
      return
    }
    const token = readStoredToken()
    if (!token) {
      setFormError("Authentication required. Please log in again.")
      return
    }
    if (!deletingId.trim()) {
      setFormError("Provide record id to delete.")
      return
    }
    try {
      if (activeSection === "templates") {
        await deleteAccessScheduleTemplate(token, deletingId.trim())
      } else {
        await deleteAccessControlResourceById(token, resource, deletingId.trim())
      }
      setMessage("Deleted successfully.")
      setDeleteOpen(false)
      setDeletingId("")
      setDeletingName("")
      setDeleteConfirmation("")
      setFormError(null)
      await fetchRows()
    } catch (errorObject) {
      setFormError(errorObject instanceof Error ? errorObject.message : "Delete failed.")
    }
  }

  const openSyncToDevice = (row: AdminRecord, fallbackIndex: number) => {
    const rowId = String(resolveRowId(row, fallbackIndex))
    const deviceId = readNumberFromRecord(row, ["device_id", "deviceId"])
    setSyncToRecordId(rowId)
    setSyncToDeviceId(deviceId !== null ? String(deviceId) : "")
    setFormError(null)
    setSyncToOpen(true)
  }

  const onSyncResourceToDevice = async () => {
    const token = readStoredToken()
    if (!token) {
      setFormError("Authentication required. Please log in again.")
      return
    }
    if (!syncToRecordId.trim()) {
      setFormError(activeSection === "week-plans" ? "Week plan id is missing." : "Template id is missing.")
      return
    }
    const deviceId = Number(syncToDeviceId)
    if (!Number.isFinite(deviceId) || deviceId < 1) {
      setFormError("Select a valid device to sync to.")
      return
    }
    setSyncing(true)
    setFormError(null)
    try {
      const response = activeSection === "week-plans"
        ? await syncAccessWeekPlanToDevice(token, syncToRecordId.trim(), { device_id: deviceId })
        : await syncAccessScheduleTemplateToDevice(token, syncToRecordId.trim(), { device_id: deviceId })
      const result = response as { ok?: boolean; message?: string } | null
      if (result?.ok !== true) throw new Error(result?.message || "Device read-back could not confirm the schedule.")
      setMessage(result.message || "Schedule verified on the device.")
      setSyncToOpen(false)
      setSyncToRecordId("")
      setSyncToDeviceId("")
      await fetchRows()
    } catch (errorObject) {
      setFormError(errorObject instanceof Error ? errorObject.message : "Sync to device failed.")
    } finally {
      setSyncing(false)
    }
  }

  const [pullOpen, setPullOpen] = React.useState(false)
  const [pullError, setPullError] = React.useState<string | null>(null)
  const onSyncResourcesFromDevice = async () => {
    const token = readStoredToken()
    if (!token) {
      setPullError("Authentication required. Please log in again.")
      return
    }
    const deviceId = Number(syncFromDeviceId)
    if (!Number.isFinite(deviceId) || deviceId < 1) {
      setPullError(activeSection === "week-plans" ? "Select a device to pull week plans from." : "Select a device to pull templates from.")
      return
    }
    setSyncing(true)
    setPullError(null)
    try {
      const response = activeSection === "week-plans"
        ? await syncAccessControlDeviceWeekPlans(token, deviceId)
        : await syncAccessScheduleTemplatesFromDevice(token, deviceId)
      if (response && typeof response === "object" && Number((response as AdminRecord).failed ?? 0) > 0) {
        throw new Error("Some device records could not be imported. Review the synchronization results.")
      }
      setMessage(activeSection === "week-plans" ? "Week plans synced from device." : "Templates synced from device.")
      setPullOpen(false)
      await fetchRows()
    } catch (errorObject) {
      setPullError(errorObject instanceof Error ? errorObject.message : "Sync from device failed.")
    } finally {
      setSyncing(false)
    }
  }

  const openImpact = async (row: AdminRecord, index: number) => {
    const token = readStoredToken()
    setImpactOpen(true)
    setImpact(null)
    setImpactError(null)
    if (!token) { setImpactError("Authentication required."); return }
    setImpactLoading(true)
    try { setImpact(await previewAccessScheduleImpact(token, activeSection === "week-plans" ? "week-plan" : "template", resolveRowId(row, index))) }
    catch (errorObject) { setImpactError(errorObject instanceof Error ? errorObject.message : "Unable to load configuration impact.") }
    finally { setImpactLoading(false) }
  }

  const openEditDialog = (row: AdminRecord, fallbackIndex: number) => {
    const rowId = resolveRowId(row, fallbackIndex)
    setEditingId(String(rowId))
    setEditOpen(true)
    setFormError(null)
    setEditValues(buildEditState(fields, row, fieldAliases))

    const token = readStoredToken()
    if (!token) {
      setEditValues(buildEditState(fields, row, fieldAliases))
      return
    }

    void (async () => {
      try {
        const latest =
          activeSection === "templates"
            ? await getAccessScheduleTemplate(token, rowId)
            : await getAccessControlResourceById(token, resource, rowId)
        setEditValues(buildEditState(fields, latest ? { ...row, ...latest } : row, fieldAliases))
      } catch {
        setEditValues(buildEditState(fields, row, fieldAliases))
      }
    })()
  }

  const openDeleteDialog = (row: AdminRecord, fallbackIndex: number) => {
    setDeletingId(String(resolveRowId(row, fallbackIndex)))
    const nameKeys: Record<AccessControlSectionKey, string[]> = {
      templates: ["template_name", "templateName", "name"],
      organizations: ["org_name", "orgName", "name", "display_name"],
      groups: ["group_name", "groupName", "name"],
      "week-plans": ["name", "plan_name", "planName", "hikvision_plan_no", "hikvisionPlanNo"],
    }
    setDeletingName(readStringFromRecord(row, nameKeys[activeSection]) ?? `${title} record`)
    setDeleteConfirmation("")
    setDeleteOpen(true)
    setFormError(null)
  }

  const canCreate =
    actor.ready &&
    canPerformPermission(actor.permissionLabels, `${SECTION_PERMISSION_PREFIX[activeSection]}:create`)
  const canUpdate =
    actor.ready &&
    canPerformPermission(actor.permissionLabels, `${SECTION_PERMISSION_PREFIX[activeSection]}:update`)
  const canDelete =
    actor.ready &&
    canPerformPermission(actor.permissionLabels, `${SECTION_PERMISSION_PREFIX[activeSection]}:delete`)

  const runSaving = async (action: () => Promise<void>) => {
    setSaving(true)
    try {
      await action()
    } finally {
      setSaving(false)
    }
  }

  const headerStats = React.useMemo(() => {
    const pending = loading && rows.length === 0
    const stats: NonNullable<React.ComponentProps<typeof PageShellHeader>["stats"]> = [
      { label: "Total", value: pending ? "—" : rows.length },
    ]
    if (activeSection === "week-plans") {
      stats.push({ label: "Enabled", value: pending ? "—" : rows.filter((row) => row.enable === true).length, tone: "success" })
    } else if (rows.some((row) => typeof row.status === "string")) {
      stats.push({
        label: "Active",
        value: rows.filter((row) => typeof row.status === "string" && row.status.toUpperCase() === "ACTIVE").length,
        tone: "success",
      })
    }
    return stats
  }, [activeSection, loading, rows])
  // Same icons as the Access Control menu tabs.
  const sectionIcon = {
    groups: PeopleTeam20Regular,
    organizations: Building20Regular,
    templates: Document20Regular,
    "week-plans": CalendarLtr20Regular,
  }[activeSection]

  if (!canAccess) return null

  const isSchedule = activeSection === "templates" || isWeekPlan
  const deviceOptions = (withCode: boolean) =>
    devices.flatMap((device) => {
      const id = readNumberFromRecord(device, ["id", "device_id"])
      if (id === null) return []
      const name = readStringFromRecord(device, ["device_name", "deviceName", "name"]) ?? `Device ${id}`
      const code = withCode ? readStringFromRecord(device, ["device_code", "deviceCode"]) : null
      return [{ value: String(id), label: code ? `${name} (${code})` : name }]
    })
  const renderFields = (
    prefix: string,
    values: Record<string, string>,
    setter: React.Dispatch<React.SetStateAction<Record<string, string>>>,
  ) => (
    <div className="grid gap-4 @md/drawer:grid-cols-2">
      {fields.map((field) => (
        <FormField
          key={`${prefix}-${field.key}`}
          label={field.label}
          required={field.required}
          wide={field.type === "json" || field.key === "description"}
        >
          <FieldInput
            field={field}
            value={values[field.key] ?? ""}
            branches={branches}
            departments={departments}
            devices={devices}
            organizations={organizations}
            weekPlans={weekPlans}
            lookupLoading={lookupLoading}
            onWeekPlanSelected={
              activeSection === "templates"
                ? (plan) => applyWeekPlanAutoFill(setter, plan)
                : undefined
            }
            onChange={(next) => setter((prev) => ({ ...prev, [field.key]: next }))}
          />
        </FormField>
      ))}
    </div>
  )

  const activeFilters: PageShellActiveFilter[] = []
  if (activeSection === "templates" && templateStatusFilter) {
    activeFilters.push({
      key: "status",
      label: `Status: ${TEMPLATE_STATUS_OPTIONS.find((option) => option.value === templateStatusFilter)?.label ?? templateStatusFilter}`,
      clear: () => setTemplateStatusFilter(""),
    })
  }
  if (activeSection === "templates" && templateTypeFilter) {
    activeFilters.push({
      key: "type",
      label: `Type: ${TEMPLATE_TYPE_OPTIONS.find((option) => option.value === templateTypeFilter)?.label ?? templateTypeFilter}`,
      clear: () => setTemplateTypeFilter(""),
    })
  }

  return (
    <PageShell className="overflow-hidden" spacing="tight">
      <PageShellHeader
        title={meta.heading}
        description={meta.description}
        icon={sectionIcon}
        dense
        stats={headerStats.length > 1 ? headerStats : undefined}
        actions={
          canCreate ? (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setFormError(null)
                setCreateValues(
                  activeSection === "templates" ? emptyTemplateCreateValues() : buildInitialState(fields)
                )
                setCreateOpen(true)
              }}
            >
              <Add16Regular data-icon="inline-start" />
              Add {meta.noun}
            </Button>
          ) : null
        }
      />

      {error ? (
        <div role="alert" className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700 sm:px-6 dark:border-rose-900/60 dark:bg-rose-950/25 dark:text-rose-300">
          {error}
        </div>
      ) : null}

      <PageShellToolbar
        search={
          isSchedule ? (
            <FluentSearchBox
              size="small"
              className="w-full !max-w-none"
              aria-label={isWeekPlan ? "Search week plans" : "Search templates"}
              placeholder={isWeekPlan ? "Search week plans…" : "Search templates…"}
              value={templateSearch}
              onChange={(_event, data) => setTemplateSearch(data.value)}
            />
          ) : undefined
        }
        filters={
          activeSection === "templates" ? (
            <>
              <PageShellField label="Status">
                <FluentSelect
                  ariaLabel="Filter by status"
                  size="small"
                  value={templateStatusFilter}
                  placeholder="All statuses"
                  onChange={setTemplateStatusFilter}
                  options={TEMPLATE_STATUS_OPTIONS}
                />
              </PageShellField>
              <PageShellField label="Type">
                <FluentSelect
                  ariaLabel="Filter by schedule type"
                  size="small"
                  value={templateTypeFilter}
                  placeholder="All types"
                  onChange={setTemplateTypeFilter}
                  options={TEMPLATE_TYPE_OPTIONS}
                />
              </PageShellField>
            </>
          ) : undefined
        }
        activeFilters={activeFilters}
        onClearFilters={() => {
          setTemplateStatusFilter("")
          setTemplateTypeFilter("")
        }}
        summary={loading && rows.length === 0 ? "Loading…" : `${rows.length} ${rows.length === 1 ? meta.noun : `${meta.noun}s`}`}
        actions={[
          ...(isSchedule
            ? [{
                id: "pull",
                label: "Pull from device",
                icon: syncing ? <FluentLoadingIndicator className="h-3.5 w-3.5 animate-spin" /> : <ArrowDownload16Regular />,
                title: isWeekPlan ? "Pull week plans from device" : "Pull templates from device",
                disabled: syncing,
                showFrom: "medium" as const,
                onClick: () => {
                  setPullError(null)
                  setPullOpen(true)
                },
              }]
            : []),
        ]}
        onRefresh={() => void fetchRows()}
        refreshing={loading}
      />

      {isSchedule ? (
        <AppDrawer
          open={pullOpen}
          onOpenChange={setPullOpen}
          size="sm"
          busy={syncing}
          icon={<ArrowDownload16Regular />}
          title={isWeekPlan ? "Pull week plans from device" : "Pull templates from device"}
          footer={
            <>
              <Button type="button" variant="outline" disabled={syncing} onClick={() => setPullOpen(false)}>
                Cancel
              </Button>
              <Button type="button" disabled={syncing || !syncFromDeviceId} onClick={() => void onSyncResourcesFromDevice()}>
                {syncing ? "Pulling…" : "Pull from device"}
              </Button>
            </>
          }
        >
          {pullError ? <div className="mb-4"><ProfileNotice tone="danger">{pullError}</ProfileNotice></div> : null}
          <FormField label="Device" required>
            <FluentSelect
              ariaLabel="Device to pull from"
              value={syncFromDeviceId}
              placeholder="Select a device"
              onChange={setSyncFromDeviceId}
              options={deviceOptions(false)}
            />
          </FormField>
        </AppDrawer>
      ) : null}

      <ResizableTable
        title={title}
        data={rows || []}
        columns={[
          ...columns.map((key, index) => {
            const weekPlanName = activeSection === "week-plans" && key === "name"
              ? resolveWeekPlanName
              : undefined
            return {
              key,
              label: getAccessControlColumnLabel(key),
              defaultWidth: index === 0 ? 200 : STATUS_COLUMN_KEYS.has(key) || key === "enable" ? 110 : 130,
              sortable: true,
              sortValue: weekPlanName,
              render: weekPlanName ?? ((row: AdminRecord) => {
                const value = row[key]
                if (STATUS_COLUMN_KEYS.has(key) && typeof value === "string" && value.trim()) {
                  return <RecordStatusTag status={value} />
                }
                if (key === "enable" && typeof value === "boolean") {
                  return <RecordStatusTag status={value ? "active" : "inactive"} label={value ? "Enabled" : "Disabled"} />
                }
                return resolveDisplayValue(row, key)
              }),
            }
          }),
          {
            key: "actions",
            label: "Actions",
            defaultWidth: isSchedule ? 184 : 112,
            sortable: false,
            render: (row: AdminRecord) => (
              <div className="flex items-center justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
                {activeSection === "groups" || activeSection === "organizations" ? (
                  <Link
                    href={`/dashboard/access-control/${activeSection}/${resolveRowId(row, rows.indexOf(row))}`}
                    className={ROW_ICON_BUTTON}
                    aria-label="View details"
                    title="View details"
                  >
                    <Eye16Regular className="size-4" />
                  </Link>
                ) : null}
                {isSchedule && (
                  <button
                    type="button"
                    className={ROW_ICON_BUTTON}
                    aria-label={isWeekPlan ? "View week plan" : "Schedule history"}
                    title={isWeekPlan ? "View week plan" : "Schedule history"}
                    onClick={() => setHistoryId(String(resolveRowId(row, rows.indexOf(row))))}
                  >
                    {isWeekPlan ? <Eye16Regular className="size-4" /> : <History16Regular className="size-4" />}
                  </button>
                )}
                {isSchedule && canUpdate ? (
                  <button
                    type="button"
                    className={ROW_ICON_BUTTON}
                    aria-label={
                      activeSection === "week-plans"
                        ? "Sync week plan to device"
                        : "Sync template to device"
                    }
                    title="Sync to device"
                    onClick={() => openSyncToDevice(row, rows.indexOf(row))}
                    disabled={syncing}
                  >
                    <ArrowUpload16Regular className="size-4" />
                  </button>
                ) : null}
                {isSchedule && ["access_schedule_templates:read", "access_groups:read", "data_scope:company"].every((permission) => canPerformPermission(actor.permissionLabels, permission)) ? (
                  <button type="button" className={ROW_ICON_BUTTON} aria-label="Preview configuration impact" title="Preview configuration impact" onClick={() => void openImpact(row, rows.indexOf(row))}><DataUsage16Regular className="size-4" /></button>
                ) : null}
                {canUpdate ? (
                  <button
                    type="button"
                    className={cn(ROW_ICON_BUTTON, "hover:border-primary/20 hover:bg-primary/10 hover:text-primary")}
                    aria-label="Edit"
                    title="Edit"
                    onClick={() => openEditDialog(row, rows.indexOf(row))}
                  >
                    <Edit16Regular className="size-4" />
                  </button>
                ) : null}
                {canDelete ? (
                  <button
                    type="button"
                    className={cn(ROW_ICON_BUTTON, "hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 dark:hover:border-rose-900/60 dark:hover:bg-rose-950/30 dark:hover:text-rose-300")}
                    data-variant="danger"
                    aria-label="Delete"
                    title="Delete"
                    onClick={() => openDeleteDialog(row, rows.indexOf(row))}
                  >
                    <Delete16Regular className="size-4" />
                  </button>
                ) : null}
              </div>
            ),
          },
        ]}
        itemsPerPage={20}
        loading={loading}
        showExport={false}
        enableColumnVisibility
        hiddenColumnKeys={["id"]}
        storageKey={`access-${activeSection}`}
        compact
        modern
        fluent
        emptyContent={`No ${meta.noun}s yet.`}
        showToolbar={false}
        fillHeight
        pinFirstColumn
        className="[&>div:last-child]:mb-2 [&>div:last-child:not(:has(table))]:px-4 sm:[&>div:last-child:not(:has(table))]:px-6"
        frameClassName="rounded-none border-0 shadow-none"
      />

      <AppDrawer
        open={createOpen}
        onOpenChange={setCreateOpen}
        size="md"
        busy={saving}
        icon={<PlusIcon />}
        title={`Add ${meta.noun}`}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => {
                setCreateOpen(false)
                setFormError(null)
              }}
            >
              Cancel
            </Button>
            <Button type="button" disabled={saving} onClick={() => void runSaving(onCreate)}>
              {saving ? "Creating…" : "Create"}
            </Button>
          </>
        }
      >
        {formError ? <div className="mb-4"><ProfileNotice tone="danger">{formError}</ProfileNotice></div> : null}
        {renderFields("create", createValues, setCreateValues)}
      </AppDrawer>

      <AppDrawer
        open={editOpen}
        onOpenChange={setEditOpen}
        size="md"
        busy={saving}
        icon={<PencilIcon />}
        title={`Edit ${meta.noun}`}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => {
                setEditOpen(false)
                setFormError(null)
              }}
            >
              Cancel
            </Button>
            <Button type="button" disabled={saving} onClick={() => void runSaving(onEdit)}>
              {saving ? "Saving…" : "Save changes"}
            </Button>
          </>
        }
      >
        {formError ? <div className="mb-4"><ProfileNotice tone="danger">{formError}</ProfileNotice></div> : null}
        {renderFields("edit", editValues, setEditValues)}
      </AppDrawer>

      <AppDrawer
        open={deleteOpen}
        onOpenChange={(open) => {
          setDeleteOpen(open)
          if (!open) {
            setDeleteConfirmation("")
            setDeletingName("")
          }
        }}
        size="sm"
        busy={saving}
        icon={<Trash2Icon />}
        title={`Delete ${meta.noun}`}
        description="This permanently removes the record. Type its name to confirm."
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => {
                setDeleteOpen(false)
                setFormError(null)
                setDeleteConfirmation("")
              }}
            >
              Cancel
            </Button>
            <button
              type="button"
              onClick={() => void runSaving(onDelete)}
              className={DANGER_BUTTON}
              disabled={saving || deleteConfirmation.trim().toLocaleLowerCase() !== deletingName.trim().toLocaleLowerCase()}
            >
              {saving ? "Deleting…" : "Delete"}
            </button>
          </>
        }
      >
        {formError ? <div className="mb-4"><ProfileNotice tone="danger">{formError}</ProfileNotice></div> : null}
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            Name: <span className="font-medium text-foreground">{deletingName || "-"}</span>
          </p>
          <Input
            aria-label={`Type ${deletingName} to confirm deletion`}
            placeholder={`Type ${deletingName} to confirm`}
            value={deleteConfirmation}
            onChange={(event) => setDeleteConfirmation(event.target.value)}
          />
        </div>
      </AppDrawer>

      <AppDrawer
        open={historyId !== null}
        onOpenChange={open => { if (!open) setHistoryId(null) }}
        size="md"
        icon={<HistoryIcon />}
        title={isWeekPlan ? (scheduleDetails ? resolveWeekPlanName(scheduleDetails) : "Week plan") : "Schedule history"}
        footer={<Button type="button" variant="outline" onClick={() => setHistoryId(null)}>Close</Button>}
      >
        <div className="flex flex-col gap-6">
          {isWeekPlan && scheduleDetails && (
            <WeekPlanSchedule segments={scheduleDetails.segments} enabled={scheduleDetails.enable} />
          )}
          {deployment && canDeploySchedule && (
            <section className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-foreground">Automatic deployment</h3>
                <RecordStatusTag status={deployment.enabled ? "active" : "inactive"} label={deployment.enabled ? "On" : "Off"} />
                <InfoTip label="About automatic deployment">Pushes each saved revision to the assigned device.</InfoTip>
              </div>
              {deployment.result || deployment.verified_revision > 0 ? (
                <p className="text-sm text-muted-foreground">
                  {deployment.result}
                  {deployment.verified_revision > 0 ? `${deployment.result ? " · " : ""}Last verified revision ${deployment.verified_revision}` : ""}
                </p>
              ) : null}
              <div>
                <Button type="button" variant="outline" size="sm" disabled={deploymentBusy || !history.length} onClick={() => void toggleDeployment()}>
                  {deployment.enabled ? "Pause automatic deployment" : "Deploy this and future revisions automatically"}
                </Button>
              </div>
            </section>
          )}
          {deploymentError && <ProfileNotice tone="danger">{deploymentError}</ProfileNotice>}
          {historyError ? <ProfileErrorState message={historyError} /> : !scheduleDetails ? (
            <ProfileLoadingState label={isWeekPlan ? "Loading week plan…" : "Loading history…"} rows={2} />
          ) : (
            <section className="flex flex-col gap-2">
              <div className="flex items-center gap-1">
                <h3 className="text-sm font-semibold text-foreground">Revisions</h3>
                <InfoTip label="About revisions">Latest 20 saved revisions, newest first.</InfoTip>
              </div>
              {history.length === 0 && <p className="text-sm text-muted-foreground">No revisions recorded.</p>}
              {history.length > 0 && (
                <ul className="divide-y divide-border border-y border-border">
                  {history.map((row) => {
                    const configuration = (row.configuration ?? {}) as AdminRecord
                    const fields = Object.entries(configuration).filter(([key]) => !isWeekPlan || key !== "segments")
                    return (
                      <li key={String(row.revision)}>
                        <details className="py-2.5">
                          <summary className="cursor-pointer text-sm font-medium text-foreground">Revision {String(row.revision)} · <span className="font-normal text-muted-foreground">{new Date(String(row.recorded_at)).toLocaleString()}</span></summary>
                          <dl className="mt-3 grid gap-3 text-sm @md/drawer:grid-cols-2">
                            {fields.map(([key, value]) => (
                              <div key={key} className="min-w-0">
                                <dt className="text-xs capitalize text-muted-foreground">{key.replaceAll("_", " ")}</dt>
                                <dd className="break-words text-foreground">{Array.isArray(value) ? value.map(item => Array.isArray(item) ? item.join(" · ") : String(item)).join(", ") || "None" : String(value ?? "None")}</dd>
                              </div>
                            ))}
                          </dl>
                          {isWeekPlan && Array.isArray(configuration.segments) && (
                            <div className="mt-3">
                              <WeekPlanSchedule segments={configuration.segments} enabled={configuration.enable} />
                            </div>
                          )}
                        </details>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          )}
        </div>
      </AppDrawer>
      <AppDrawer
        open={impactOpen}
        onOpenChange={setImpactOpen}
        size="md"
        icon={<ActivityIcon />}
        title="Configuration impact"
        description={impact?.name}
        footer={<Button type="button" variant="outline" onClick={() => setImpactOpen(false)}>Close</Button>}
      >
        <div className="flex flex-col gap-4">
          {impactLoading ? <ProfileLoadingState label="Loading impact…" rows={2} /> : null}
          {impactError ? <ProfileErrorState message={impactError} /> : null}
          {impact ? (
            <>
              {impact.warning ? <ProfileNotice tone="warning">{impact.warning}</ProfileNotice> : null}
              <dl className="grid gap-4 text-sm">
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">Devices ({impact.devices.length})</dt>
                  <dd className="break-words text-foreground">{impact.devices.map((device) => device.name).join(", ") || "None"}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">Groups ({impact.groups.length})</dt>
                  <dd className="break-words text-foreground">{impact.groups.map((group) => group.name).join(", ") || "None"}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">Linked employees</dt>
                  <dd className="tabular-nums text-foreground">{impact.linked_employee_count}</dd>
                </div>
              </dl>
            </>
          ) : null}
        </div>
      </AppDrawer>

      <AppDrawer
        open={syncToOpen}
        onOpenChange={setSyncToOpen}
        size="sm"
        icon={<ArrowUpload16Regular />}
        title={activeSection === "week-plans" ? "Sync week plan to device" : "Sync template to device"}
        description={
          activeSection === "week-plans"
            ? `Push week plan #${syncToRecordId || "—"} to a Hikvision device.`
            : `Push schedule template #${syncToRecordId || "—"} to a Hikvision device.`
        }
        busy={syncing}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setSyncToOpen(false)
                setFormError(null)
              }}
              disabled={syncing}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void onSyncResourceToDevice()}
              disabled={syncing || !syncToDeviceId}
            >
              {syncing ? <FluentLoadingIndicator className="h-3.5 w-3.5 animate-spin" /> : <ArrowUpload16Regular data-icon="inline-start" />}
              {syncing ? "Syncing…" : "Sync to device"}
            </Button>
          </>
        }
      >
        {formError ? <div className="mb-4"><ProfileNotice tone="danger">{formError}</ProfileNotice></div> : null}
        <FormField label="Device" required>
          <FluentSelect
            ariaLabel="Device"
            className="w-full"
            value={syncToDeviceId}
            placeholder="Select device"
            onChange={setSyncToDeviceId}
            options={[{ value: "", label: "Select device" }, ...deviceOptions(true)]}
          />
        </FormField>
      </AppDrawer>
    </PageShell>
  )
}
