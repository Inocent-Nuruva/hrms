"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { Clock3Icon } from "lucide-react"
import {
  Add16Regular,
  Add20Regular,
  CalendarCancel16Regular,
  CalendarCheckmark16Regular,
  CalendarClock16Regular,
  CalendarClock20Regular,
  Delete16Regular,
  Edit16Regular,
  Edit20Regular,
} from "@fluentui/react-icons"
import {
  Avatar,
  Button,
  Checkbox,
  Field,
  SpinButton,
  Switch,
  Tag,
  TagPicker,
  TagPickerControl,
  TagPickerGroup,
  TagPickerInput,
  TagPickerList,
  TagPickerOption,
  TeachingPopover,
  TeachingPopoverBody,
  TeachingPopoverFooter,
  TeachingPopoverHeader,
  TeachingPopoverSurface,
  TeachingPopoverTitle,
  TeachingPopoverTrigger,
} from "@fluentui/react-components"
import { Person20Regular } from "@fluentui/react-icons"
import { Info20Regular } from "@fluentui/react-icons"

import {
  buildFormDraftStorageKey,
  clearPersistedFormState,
  persistFormState,
  readPersistedFormState,
  readStoredCompanyName,
  RecordDetailList,
  RecordDetailsDialog,
} from "@/components/dashboard/admin-view-shared"
import { AppDrawer } from "@/components/ui/app-drawer"
import { FluentSearchBox } from "@/components/common/fluent-search-box"
import { PageShell, PageShellBody, PageShellField } from "@/components/dashboard/page-shell"
import { PageShellToolbar } from "@/components/dashboard/page-shell-toolbar"
import type { PageStat } from "@/components/ui/page-header"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { DatePickerPresets } from "@/components/ui/date-picker-presets"
import { FluentSelect } from "@/components/ui/fluent-select"
import { Input } from "@/components/ui/input"
import { ResizableTable } from "@/components/ui/resizable-table"
import {
  ATTENDANCE_TABLE_PROPS,
  AttendanceListError,
  AttendancePageHead,
  AttendanceStatusBadge,
  AttendanceStatusCounters,
  buildStatusCounters,
  normalizeStatusKey,
} from "@/components/dashboard/attendance-ops-ui"
import { Textarea } from "@/components/ui/textarea"
import { TimeInput } from "@/components/ui/time-input"
import { toast } from "@/components/ui/fluent-toast-store"
import { PendingScheduledChanges, ScheduledChangesDrawer, useCanScheduleChanges } from "@/components/dashboard/scheduled-changes"
import { RotationCycleEditor, WEEK_DAYS, WeekPatternEditor } from "@/components/dashboard/schedule-pattern-editor"
import { ShiftWeeklyScheduler } from "@/components/dashboard/shift-weekly-scheduler"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { hasPermission } from "@/lib/dashboard-permissions"
import {
  createShiftResource,
  createTimetableResource,
  deleteShiftResourceById,
  deleteTimetableResourceById,
  getCurrentAdmin,
  getShiftResourceById,
  getTimetableResourceById,
  listAttendanceHolidayGroups,
  listAttendancePolicies,
  listBranches,
  listDepartments,
  listAllEmployees,
  listLeaveRequests,
  listUsers,
  listShiftResources,
  listTimetableResources,
  patchShiftResourceById,
  patchTimetableResourceById,
  publishGeneratedSchedule,
  unpublishGeneratedSchedule,
  createGeneratedSchedulesBulk,
  type AdminRecord,
  type ShiftResourceKey,
  type TimetableResourceKey,
} from "@/lib/admin-api"
import { cn } from "@/lib/utils"
import { AUTH_STORAGE_KEYS } from "@/utils/constants"

type ScheduleSectionKey =
  | "shifts"
  | "shift-breaks"
  | "shift-schedules"
  | "timetables"
  | "timetable-days"
  | "timetable-shift-rules"
  | "timetable-holiday-rules"
  | "timetable-generated-schedules"
type ScheduleModuleKey = "shift" | "timetable"

const scheduleSectionGuides: Partial<Record<ScheduleSectionKey, { label: string; title: string; tips: string[] }>> = {
  shifts: {
    label: "Shift guide",
    title: "Create reusable shifts",
    tips: [
      "Enter the name, hours and work duration. Everything else is optional.",
      "Under Attendance rules and Overtime, leave a value blank to use the attendance policy. Fill it in only when this shift is different.",
      "Open a saved shift to add its breaks.",
    ],
  },
  timetables: {
    label: "Work schedule guide",
    title: "Build a work schedule",
    tips: [
      "Create the work schedule, then open it and choose the shift for each day.",
      "For a repeating cycle such as two days on and two off, choose the Rotational type and set each day of the cycle.",
      "Use Assignments to choose who follows it.",
    ],
  },
}

function ScheduleSectionGuide({ section }: { section: ScheduleSectionKey }) {
  const guide = scheduleSectionGuides[section]
  if (!guide) return null

  return (
    <TeachingPopover appearance="brand" positioning="below-start">
      <TeachingPopoverTrigger>
        <Button
          appearance="subtle"
          size="small"
          icon={<Info20Regular />}
          className="!h-8 !min-h-8 !min-w-8 shrink-0 !px-1.5"
          aria-label={guide.label}
          title={guide.label}
        >
          <span className="hidden @4xl/main:inline">{guide.label}</span>
        </Button>
      </TeachingPopoverTrigger>
      <TeachingPopoverSurface className="!w-[min(26rem,calc(100vw-1.5rem))] !max-w-[26rem]">
        <TeachingPopoverHeader>Quick guide</TeachingPopoverHeader>
        <TeachingPopoverBody>
          <TeachingPopoverTitle>{guide.title}</TeachingPopoverTitle>
          <div className="grid gap-2 text-sm leading-relaxed">
            {guide.tips.map((tip) => <p key={tip}>{tip}</p>)}
          </div>
        </TeachingPopoverBody>
        <TeachingPopoverFooter primary="Got it" />
      </TeachingPopoverSurface>
    </TeachingPopover>
  )
}

type FieldType =
  | "text"
  | "number"
  | "date"
  | "time"
  | "duration"
  | "working-intervals"
  | "boolean"
  | "select"
  | "textarea"
  | "multiselect"

type FieldConfig = {
  key: string
  label: string
  type: FieldType
  required?: boolean
  hidden?: boolean
  createOnly?: boolean
  editOnly?: boolean
  placeholder?: string
  helpText?: string
  autoFillLabelFromOption?: boolean
  /** Starts the create form with this value. */
  defaultValue?: string
  /** Shown only in the details, never in a form. */
  displayOnly?: boolean
  /** Folded away under this heading in the form. */
  group?: string
  /** A blank value is saved as empty instead of being left unchanged. */
  clearable?: boolean
  /** A blank value uses this attendance policy setting. */
  policyKey?: string
  options?: Array<{ label: string; value: string }>
}

type SectionConfig = {
  module: ScheduleModuleKey
  title: string
  noun: string
  moduleTitle: string
  description: string
  fields: FieldConfig[]
}

type LookupState = {
  branches: AdminRecord[]
  departments: AdminRecord[]
  employees: AdminRecord[]
  shifts: AdminRecord[]
  leaveRequests: AdminRecord[]
  timetables: AdminRecord[]
  holidayGroups: AdminRecord[]
  timetableShiftOptions: AdminRecord[]
}

const TOKEN_STORAGE_KEY = "hrms.admin.accessToken"

const SINGLE_COLUMN_SCHEDULE_FORMS = new Set<ScheduleSectionKey>([
  "shift-schedules",
  "timetables",
])

const STATUS_OPTIONS = [
  { label: "Active", value: "ACTIVE" },
  { label: "Inactive", value: "INACTIVE" },
]

const SHIFT_TYPE_OPTIONS = [
  { label: "Fixed", value: "FIXED" },
  { label: "Flexible", value: "FLEXIBLE" },
  { label: "Rotational", value: "ROTATIONAL" },
]

const BREAK_TYPE_OPTIONS = [
  { label: "Lunch", value: "LUNCH" },
  { label: "Tea", value: "TEA" },
  { label: "Rest", value: "REST" },
  { label: "Other", value: "OTHER" },
]

const TIMETABLE_TYPE_OPTIONS = [
  { label: "Fixed", value: "FIXED" },
  { label: "Flexible", value: "FLEXIBLE" },
  { label: "Rotational", value: "ROTATIONAL" },
]

const dayName = (value: unknown) =>
  WEEK_DAYS.find((day) => day.value === Number(value))?.label ?? `Day ${String(value)}`

const SHIFT_RULES = "Attendance rules"
const SHIFT_OVERTIME = "Overtime"
const SHIFT_PUNCHING = "Clocking in and out"
const MORE_DETAILS = "More details"

const HOLIDAY_ACTION_OPTIONS = [
  { label: "Off Day", value: "OFF_DAY" },
  { label: "Paid Holiday", value: "PAID_HOLIDAY" },
  { label: "Working Holiday", value: "WORKING_HOLIDAY" },
]

const SECTION_CONFIG: Record<ScheduleSectionKey, SectionConfig> = {
  shifts: {
    module: "shift",
    title: "Shifts",
    noun: "shift",
    moduleTitle: "Shift",
    description: "Working hours that schedules and rosters reuse.",
    fields: [
      { key: "name", label: "Shift Name", type: "text", required: true, placeholder: "Morning Shift" },
      { key: "status", label: "Status", type: "select", options: STATUS_OPTIONS, defaultValue: "ACTIVE" },
      { key: "start_time", label: "Start Time", type: "time", required: true },
      { key: "end_time", label: "End Time", type: "time", required: true, helpText: "An end at or before the start means the next day." },
      { key: "expected_work_minutes", label: "Expected Work Duration", type: "duration", required: true },
      { key: "minimum_work_minutes", label: "Minimum Work Duration", type: "duration", required: true },
      { key: "half_day_minutes", label: "Half Day Threshold", type: "duration", required: true },
      { key: "is_night_shift", label: "Night Shift", type: "boolean" },
      { key: "branch_id", label: "Branch", type: "select", clearable: true },
      { key: "department_id", label: "Department", type: "select", clearable: true },
      { key: "crosses_midnight", label: "Crosses Midnight", type: "boolean", hidden: true },
      { key: "grace_in_minutes", label: "Grace In", type: "duration", group: SHIFT_RULES, policyKey: "grace_period_minutes" },
      { key: "late_after_minutes", label: "Late After", type: "duration", group: SHIFT_RULES, policyKey: "late_after_minutes" },
      { key: "half_day_after_minutes", label: "Half Day After", type: "duration", group: SHIFT_RULES, policyKey: "half_day_after_minutes" },
      { key: "absent_after_minutes", label: "Absent After", type: "duration", group: SHIFT_RULES, policyKey: "absent_after_minutes" },
      { key: "auto_mark_absent", label: "Mark Absent Automatically", type: "boolean", group: SHIFT_RULES, policyKey: "auto_absent_if_no_checkin" },
      { key: "grace_out_minutes", label: "Grace Out", type: "duration", group: SHIFT_RULES },
      { key: "early_leave_after_minutes", label: "Early Leave After", type: "duration", group: SHIFT_RULES },
      { key: "allow_overtime", label: "Allow Overtime", type: "boolean", group: SHIFT_OVERTIME, policyKey: "allow_overtime" },
      { key: "max_overtime_minutes", label: "Max Overtime", type: "duration", group: SHIFT_OVERTIME, policyKey: "max_overtime_minutes_per_day" },
      { key: "overtime_start_after_minutes", label: "Overtime Starts After", type: "duration", group: SHIFT_OVERTIME, policyKey: "overtime_start_after_minutes" },
      { key: "overtime_requires_approval", label: "Overtime Requires Approval", type: "boolean", group: SHIFT_OVERTIME },
      { key: "allow_early_checkin", label: "Allow Early Check-In", type: "boolean", group: SHIFT_PUNCHING, policyKey: "allow_early_checkin" },
      { key: "allow_late_checkout", label: "Allow Late Checkout", type: "boolean", group: SHIFT_PUNCHING, policyKey: "allow_late_checkout" },
      { key: "check_in_before_minutes", label: "Check-in Opens Before Start (minutes)", type: "number", group: SHIFT_PUNCHING },
      { key: "check_in_after_minutes", label: "Check-in Closes After Start (minutes)", type: "number", group: SHIFT_PUNCHING },
      { key: "check_out_before_minutes", label: "Check-out Opens Before End (minutes)", type: "number", group: SHIFT_PUNCHING },
      { key: "check_out_after_minutes", label: "Check-out Closes After End (minutes)", type: "number", group: SHIFT_PUNCHING },
      { key: "requires_checkout", label: "Requires Checkout", type: "boolean", group: SHIFT_PUNCHING },
      { key: "allow_mobile_attendance", label: "Allow Mobile Attendance", type: "boolean", group: SHIFT_PUNCHING },
      { key: "allow_remote_attendance", label: "Allow Remote Attendance", type: "boolean", group: SHIFT_PUNCHING },
      { key: "require_geofence", label: "Require Geofence", type: "boolean", group: SHIFT_PUNCHING },
      { key: "require_biometric", label: "Require Biometric", type: "boolean", displayOnly: true },
      { key: "working_intervals", label: "Working intervals", type: "working-intervals", group: "Split shift" },
      { key: "code", label: "Shift Code", type: "text", required: true, placeholder: "MORNING", helpText: "Short unique code, filled from the name.", group: MORE_DETAILS },
      { key: "shift_type", label: "Shift Type", type: "select", required: true, options: SHIFT_TYPE_OPTIONS, defaultValue: "FIXED", group: MORE_DETAILS },
      { key: "description", label: "Description", type: "textarea", placeholder: "Optional note about this shift.", clearable: true, group: MORE_DETAILS },
    ],
  },
  "shift-breaks": {
    module: "shift",
    title: "Shift Breaks",
    noun: "break",
    moduleTitle: "Shift Management",
    description: "Manage break windows that belong to a shift.",
    fields: [
      { key: "shift_id", label: "Shift", type: "select", required: true },
      { key: "name", label: "Break Name", type: "text", required: true, placeholder: "Lunch Break" },
      { key: "break_type", label: "Break Type", type: "select", required: true, options: BREAK_TYPE_OPTIONS, autoFillLabelFromOption: true },
      { key: "start_time", label: "Start Time", type: "time", required: true },
      { key: "end_time", label: "End Time", type: "time", required: true },
      { key: "duration_minutes", label: "Break Duration", type: "duration", required: true },
      { key: "is_paid", label: "Paid Break", type: "boolean" },
      { key: "is_flexible", label: "Flexible Break", type: "boolean" },
    ],
  },
  "shift-schedules": {
    module: "shift",
    title: "Week calendar",
    noun: "day change",
    moduleTitle: "Schedules",
    description: "What each person works this week. A change here applies to that day only.",
    fields: [
      { key: "employee_id", label: "Employee", type: "select", required: true },
      { key: "employee_ids", label: "Employees", type: "multiselect", createOnly: true },
      { key: "schedule_date", label: "Date", type: "date", required: true },
      { key: "is_off_day", label: "Day Off", type: "boolean" },
      { key: "shift_id", label: "Shift", type: "select", helpText: "Not needed for a day off." },
      { key: "remarks", label: "Remarks", type: "textarea", clearable: true },
      { key: "override_shift_id", label: "Override Shift", type: "number", hidden: true, clearable: true },
      { key: "assigned_by", label: "Assigned By User Id", type: "number", hidden: true },
    ],
  },
  timetables: {
    module: "timetable",
    title: "Work Schedules",
    noun: "work schedule",
    moduleTitle: "Work schedule",
    description: "Which shift applies on each day of the week or rotation.",
    fields: [
      { key: "name", label: "Work Schedule Name", type: "text", required: true, placeholder: "Main Office Schedule" },
      { key: "timetable_type", label: "Schedule Type", type: "select", required: true, options: TIMETABLE_TYPE_OPTIONS, defaultValue: "FIXED", helpText: "Choose Rotational for a repeating cycle that does not follow the week." },
      { key: "branch_id", label: "Branch", type: "select", clearable: true },
      { key: "is_default", label: "Default Work Schedule", type: "boolean", helpText: "Used for everyone without their own assignment." },
      { key: "status", label: "Status", type: "select", options: STATUS_OPTIONS, defaultValue: "ACTIVE" },
      { key: "late_after_minutes", label: "Late After", type: "duration", group: SHIFT_RULES, policyKey: "late_after_minutes" },
      { key: "half_day_after_minutes", label: "Half Day After", type: "duration", group: SHIFT_RULES, policyKey: "half_day_after_minutes" },
      { key: "absent_after_minutes", label: "Absent After", type: "duration", group: SHIFT_RULES, policyKey: "absent_after_minutes" },
      { key: "max_overtime_minutes", label: "Max Overtime", type: "duration", group: SHIFT_RULES, policyKey: "max_overtime_minutes_per_day" },
      { key: "allow_early_checkin", label: "Allow Early Check-In", type: "boolean", group: SHIFT_RULES, policyKey: "allow_early_checkin" },
      { key: "allow_late_checkout", label: "Allow Late Checkout", type: "boolean", group: SHIFT_RULES, policyKey: "allow_late_checkout" },
      { key: "auto_absent_if_no_checkin", label: "Mark Absent When No Check-In", type: "boolean", group: SHIFT_RULES, policyKey: "auto_absent_if_no_checkin" },
      { key: "timezone", label: "Timezone", type: "text", required: true, placeholder: "Africa/Dar_es_Salaam", group: MORE_DETAILS },
      { key: "code", label: "Work Schedule Code", type: "text", required: true, placeholder: "MAIN-OFFICE", helpText: "Short unique code, filled from the name.", group: MORE_DETAILS },
      { key: "description", label: "Description", type: "textarea", clearable: true, group: MORE_DETAILS },
    ],
  },
  "timetable-days": {
    module: "timetable",
    title: "Timetable Days",
    noun: "day",
    moduleTitle: "Timetable Management",
    description: "Manage the day entries that belong to a timetable.",
    fields: [
      { key: "timetable_id", label: "Timetable", type: "select", required: true },
      { key: "default_shift_id", label: "Default Shift", type: "select", clearable: true },
      { key: "expected_check_in_time", label: "Expected Check-In Time", type: "time", clearable: true },
      { key: "expected_check_out_time", label: "Expected Check-Out Time", type: "time", clearable: true },
      { key: "flexible_start_from", label: "Flexible Start From", type: "time", clearable: true },
      { key: "flexible_start_to", label: "Flexible Start To", type: "time", clearable: true },
      { key: "minimum_work_minutes", label: "Minimum Work Duration", type: "duration" },
      { key: "break_minutes", label: "Break Duration", type: "duration" },
      { key: "is_working_day", label: "Working Day", type: "boolean" },
      { key: "allow_flexible_time", label: "Allow Flexible Time", type: "boolean" },
      { key: "overtime_allowed", label: "Overtime Allowed", type: "boolean" },
      { key: "break_required", label: "Break Required", type: "boolean" },
    ],
  },
  "timetable-shift-rules": {
    module: "timetable",
    title: "Timetable Shift Rules",
    noun: "shift choice",
    moduleTitle: "Timetable Management",
    description: "Manage rules that connect shifts to timetable days.",
    fields: [
      { key: "timetable_day_id", label: "Timetable Day", type: "select", required: true },
      { key: "shift_id", label: "Shift", type: "select", required: true },
      { key: "max_employees", label: "Max Employees (blank = no limit)", type: "number", clearable: true },
      { key: "priority_order", label: "Order in the list", type: "number" },
      { key: "is_primary", label: "Main choice for the day", type: "boolean" },
    ],
  },
  "timetable-holiday-rules": {
    module: "timetable",
    title: "Timetable Holiday Rules",
    noun: "holiday rule",
    moduleTitle: "Timetable Management",
    description: "Manage holiday behavior for each timetable.",
    fields: [
      { key: "timetable_id", label: "Timetable", type: "select", required: true },
      { key: "holiday_group_id", label: "Holiday Calendar", type: "select", required: true },
      { key: "action_type", label: "On these holidays", type: "select", required: true, options: HOLIDAY_ACTION_OPTIONS },
      { key: "apply_overtime_rules", label: "Apply Overtime Rules", type: "boolean" },
      { key: "auto_mark_offday", label: "Auto Mark Off Day", type: "boolean" },
    ],
  },
  "timetable-generated-schedules": {
    module: "timetable",
    title: "Rosters",
    noun: "roster day",
    moduleTitle: "Schedules",
    description: "Plan dates as drafts, then publish them.",
    fields: [
      { key: "employee_id", label: "Employee", type: "select", required: true },
      { key: "employee_ids", label: "Bulk Employees", type: "multiselect", createOnly: true, helpText: "Assign this shift/date to several employees in one atomic batch." },
      { key: "schedule_date", label: "Schedule Date", type: "date", required: true },
      { key: "timetable_day_shift_option_id", label: "Shift Choice", type: "select", helpText: "One of the shifts the work schedule offers on this weekday." },
      { key: "shift_id", label: "Shift", type: "select", helpText: "Use this when none of the shift choices fit." },
      { key: "timetable_id", label: "Work Schedule", type: "select", helpText: "Not needed with a shift choice." },
      { key: "is_off_day", label: "Off Day", type: "boolean" },
      { key: "remarks", label: "Remarks", type: "textarea" },
    ],
  },
}

const EMPTY_LOOKUPS: LookupState = {
  branches: [],
  departments: [],
  employees: [],
  shifts: [],
  leaveRequests: [],
  timetables: [],
  holidayGroups: [],
  timetableShiftOptions: [],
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

function resolveSection(section: string): ScheduleSectionKey {
  return (Object.keys(SECTION_CONFIG).includes(section) ? section : "shifts") as ScheduleSectionKey
}

function formatLoadError(errorObject: unknown, fallback: string) {
  if (errorObject instanceof Error && errorObject.message) {
    return errorObject.message
  }
  return fallback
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

function scheduleStatusTextClass(status: string) {
  const normalizedStatus = status.trim().toUpperCase()

  if (["ACTIVE", "APPROVED", "COMPLETED"].includes(normalizedStatus)) {
    return "text-emerald-700 dark:text-emerald-400"
  }

  if (["INACTIVE", "REJECTED", "CANCELLED", "FAILED"].includes(normalizedStatus)) {
    return "text-rose-700 dark:text-rose-400"
  }

  if (["PENDING", "DRAFT"].includes(normalizedStatus)) {
    return "text-amber-700 dark:text-amber-400"
  }

  return "text-muted-foreground"
}

function isIsoDateString(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) || /^\d{4}-\d{2}-\d{2}T/.test(value)
}

function currentLocalDateKey() {
  const today = new Date()
  const year = today.getFullYear()
  const month = String(today.getMonth() + 1).padStart(2, "0")
  const day = String(today.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function ensureShiftScheduleDateIsNotPast(value: unknown) {
  const scheduleDate = typeof value === "string" ? value.slice(0, 10) : ""
  if (scheduleDate && scheduleDate < currentLocalDateKey()) {
    throw new Error("Shift schedules cannot be created or changed for previous days.")
  }
}

function ensureDayHasShift(payload: AdminRecord) {
  if (!payload.shift_id && payload.is_off_day !== true) throw new Error("Choose a shift, or mark the day off.")
}

function ensureShiftScheduleCanBeRemoved(value: unknown) {
  const scheduleDate = typeof value === "string" ? value.slice(0, 10) : ""
  if (!scheduleDate || scheduleDate <= currentLocalDateKey()) {
    throw new Error("Only future shift schedules that have not started can be removed.")
  }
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
    if (!trimmed) {
      return "-"
    }
    if (isIsoDateString(trimmed)) {
      return formatDisplayDate(trimmed)
    }
    if (isTimeValue(trimmed)) {
      return formatDisplayTime(trimmed)
    }
    return trimmed
  }
  if (typeof value === "number" || typeof value === "boolean") return String(value)
  if (Array.isArray(value)) return value.length ? `${value.length} item(s)` : "-"
  if (typeof value === "object") return "Object"
  return "-"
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

function readNestedRecord(row: AdminRecord, keys: string[]) {
  for (const key of keys) {
    const value = row[key]
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return value as AdminRecord
    }
  }
  return null
}

function buildInitialValues(fields: FieldConfig[]) {
  return Object.fromEntries(fields.map((field) => [field.key, field.defaultValue ?? ""]))
}

function minutesToDurationParts(value: string) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0) {
    return { hours: "", minutes: "" }
  }
  const totalMinutes = Math.floor(parsed)
  return {
    hours: String(Math.floor(totalMinutes / 60)),
    minutes: String(totalMinutes % 60),
  }
}

function durationPartsToMinutes(hoursValue: string, minutesValue: string) {
  const trimmedHours = hoursValue.trim()
  const trimmedMinutes = minutesValue.trim()

  if (!trimmedHours && !trimmedMinutes) {
    return ""
  }

  const hours = trimmedHours ? Number(trimmedHours) : 0
  const minutes = trimmedMinutes ? Number(trimmedMinutes) : 0

  if (!Number.isFinite(hours) || hours < 0 || !Number.isFinite(minutes) || minutes < 0 || minutes > 59) {
    return ""
  }

  return String(hours * 60 + minutes)
}

function buildEditValues(fields: FieldConfig[], row: AdminRecord) {
  const values: Record<string, string> = {}
  for (const field of fields) {
    if (field.type === "working-intervals") {
      const intervals = row.working_intervals ?? row.workingIntervals
      values[field.key] = Array.isArray(intervals) ? JSON.stringify(intervals.map((interval) => ({
        start: shiftIntervalClock(interval.startMinute),
        end: shiftIntervalClock(interval.endMinute),
        startNextDay: interval.startMinute >= 1440,
        endNextDay: interval.endMinute >= 1440,
      }))) : ""
      continue
    }
    const value = row[field.key]
    if (value === null || value === undefined) {
      values[field.key] = ""
      continue
    }
    if (field.type === "boolean") {
      values[field.key] = value ? "true" : "false"
      continue
    }
    if (field.type === "multiselect") {
      values[field.key] = Array.isArray(value)
        ? value
            .map((entry) => (typeof entry === "number" || typeof entry === "string" ? String(entry) : ""))
            .filter(Boolean)
            .join(",")
        : ""
      continue
    }
    if (field.type === "date" && typeof value === "string" && value.trim()) {
      values[field.key] = value.trim().slice(0, 10)
      continue
    }
    values[field.key] = String(value)
  }
  return values
}

function resolveVisibleColumns(section: ScheduleSectionKey, rows: AdminRecord[]) {
  const preferredBySection: Partial<Record<ScheduleSectionKey, string[]>> = {
    timetables: ["name", "timetable_type", "branch_id", "is_default", "status"],
    "timetable-generated-schedules": ["employee_id", "schedule_date", "shift_id", "status"],
  }

  const preferred = preferredBySection[section] ?? ["name", "status", "created_at"]
  const keySet = new Set<string>()
  rows.forEach((row) => Object.keys(row).forEach((key) => keySet.add(key)))
  const ordered = preferred.filter((key) => keySet.has(key))
  return ordered
}

function buildScheduleLookupLabelMaps(lookups: LookupState, companyName: string | null) {
  const toMap = (rows: AdminRecord[], idKeys: string[], labelBuilder: (row: AdminRecord, id: number) => string) =>
    new Map<string, string>(
      rows
        .map((row) => {
          const id = readNumberFromRecord(row, idKeys)
          if (id === null) {
            return null
          }
          return [String(id), labelBuilder(row, id)] as const
        })
        .filter((entry): entry is readonly [string, string] => entry !== null)
    )

  return {
    company_id: new Map(companyName ? [["1", companyName]] : []),
    companyId: new Map(companyName ? [["1", companyName]] : []),
    branch_id: toMap(lookups.branches, ["id", "branch_id"], (row, id) => {
      return readStringFromRecord(row, ["name", "branch_name", "title"]) ?? `Branch ${id}`
    }),
    department_id: toMap(lookups.departments, ["id", "department_id"], (row, id) => {
      return readStringFromRecord(row, ["name", "department_name", "title"]) ?? `Department ${id}`
    }),
    employee_id: new Map(
      lookups.employees
        .map(resolveEmployeeLookupOption)
        .filter((option): option is { value: string; label: string } => option !== null)
        .map((option) => [option.value, option.label] as const)
    ),
    shift_id: toMap(lookups.shifts, ["id", "shift_id", "shiftId"], (row, id) => {
      return readStringFromRecord(row, ["name", "shift_name", "title"]) ?? `Shift ${id}`
    }),
    timetable_id: toMap(lookups.timetables, ["id", "timetable_id", "timetableId"], (row, id) => {
      return readStringFromRecord(row, ["name", "timetable_name", "title"]) ?? `Timetable ${id}`
    }),
    holiday_group_id: toMap(lookups.holidayGroups, ["id", "holiday_group_id"], (row, id) => {
      return readStringFromRecord(row, ["name", "group_name", "title"]) ?? `Holiday Group ${id}`
    }),
  } satisfies Record<string, Map<string, string>>
}

function resolveScheduleCellValue(
  column: string,
  row: AdminRecord,
  lookupMaps: Record<string, Map<string, string>>
) {
  const raw = row[column]
  const map = lookupMaps[column]
  if (map && (typeof raw === "string" || typeof raw === "number")) {
    return map.get(String(raw)) ?? stringifyValue(raw)
  }
  return stringifyValue(raw)
}

function formatMinutes(total: number) {
  const hours = Math.floor(total / 60)
  const minutes = total % 60
  return [hours || !minutes ? `${hours}h` : "", minutes ? `${minutes}m` : ""].filter(Boolean).join(" ")
}

function buildScheduleDetailTitle(section: ScheduleSectionKey, row: AdminRecord, lookupMaps: Record<string, Map<string, string>>) {
  const config = SECTION_CONFIG[section]
  const direct =
    readStringFromRecord(row, ["name", "title", "code"]) ||
    (row.employee_id !== undefined ? String(resolveScheduleCellValue("employee_id", row, lookupMaps)) : null) ||
    (row.shift_id !== undefined ? String(resolveScheduleCellValue("shift_id", row, lookupMaps)) : null) ||
    (row.timetable_id !== undefined ? String(resolveScheduleCellValue("timetable_id", row, lookupMaps)) : null)

  if (direct) return direct

  const id = resolveRowId(row, 0)
  return `${config.noun.charAt(0).toUpperCase()}${config.noun.slice(1)} ${id ? `#${String(id)}` : ""}`.trim()
}

function buildScheduleDetailEntries(
  section: ScheduleSectionKey,
  row: AdminRecord,
  lookupMaps: Record<string, Map<string, string>>
) {
  const config = SECTION_CONFIG[section]
  const seen = new Set<string>()
  const entries: Array<{ label: string; value: string }> = []

  for (const field of config.fields) {
    seen.add(field.key)
    const raw = row[field.key]
    if (raw === undefined || raw === null || field.hidden) {
      continue
    }
    const value = field.type === "duration" && typeof raw === "number"
      ? formatMinutes(raw)
      : typeof raw === "boolean"
        ? raw ? "Yes" : "No"
        : String(resolveScheduleCellValue(field.key, row, lookupMaps))
    if (!value || value === "-") {
      continue
    }
    entries.push({ label: field.label, value })
  }

  for (const key of ["status", "created_at", "updated_at", "remarks", "description"]) {
    if (seen.has(key)) continue
    const raw = row[key]
    if (raw === undefined || raw === null) continue
    const value = String(resolveScheduleCellValue(key, row, lookupMaps))
    if (!value || value === "-") continue
    entries.push({ label: prettifyLabel(key), value })
  }

  return entries
}

function ScheduleDetailsContent({
  section,
  row,
  lookupMaps,
  children,
}: {
  section: ScheduleSectionKey
  row: AdminRecord | null
  lookupMaps: Record<string, Map<string, string>>
  children?: React.ReactNode
}) {
  if (!row) {
    return <p className="text-sm text-muted-foreground">No details are available for this schedule record.</p>
  }

  const config = SECTION_CONFIG[section]
  const title = buildScheduleDetailTitle(section, row, lookupMaps)
  const entries = buildScheduleDetailEntries(section, row, lookupMaps)
  const statusValue =
    row.status !== undefined ? String(resolveScheduleCellValue("status", row, lookupMaps)) : ""

  const summaryFields = [
    row.employee_id !== undefined
      ? { label: "Employee", value: String(resolveScheduleCellValue("employee_id", row, lookupMaps)) }
      : null,
    row.shift_id !== undefined
      ? { label: "Shift", value: String(resolveScheduleCellValue("shift_id", row, lookupMaps)) }
      : null,
    row.timetable_id !== undefined
      ? { label: "Timetable", value: String(resolveScheduleCellValue("timetable_id", row, lookupMaps)) }
      : null,
    row.schedule_date !== undefined
      ? { label: "Schedule Date", value: String(resolveScheduleCellValue("schedule_date", row, lookupMaps)) }
      : null,
    row.effective_from !== undefined
      ? { label: "Effective From", value: String(resolveScheduleCellValue("effective_from", row, lookupMaps)) }
      : null,
  ].filter((entry): entry is { label: string; value: string } => Boolean(entry && entry.value && entry.value !== "-"))
  const summaryLabels = new Set(summaryFields.map((entry) => entry.label))
  const detailEntries = entries.filter((entry) => !summaryLabels.has(entry.label))

  return (
    <div className="max-h-[65vh] space-y-7 overflow-auto pr-1">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            {config.moduleTitle}
          </p>
          <p className="mt-1 text-xl font-semibold text-foreground">{title}</p>
          <p className="mt-1 text-sm text-muted-foreground">{config.description}</p>
        </div>
        {statusValue && statusValue !== "-" ? (
          <span className={cn("mr-7 text-sm font-semibold", scheduleStatusTextClass(statusValue))}>
            {statusValue}
          </span>
        ) : null}
      </div>

      {summaryFields.length > 0 ? (
        <RecordDetailList items={summaryFields.map((entry) => ({ ...entry, key: entry.label }))} />
      ) : null}

      {detailEntries.length > 0 ? (
        <RecordDetailList
          items={detailEntries.map((entry) => ({ ...entry, key: `${entry.label}-${entry.value}` }))}
        />
      ) : (
        <p className="text-sm text-muted-foreground">No readable details are available for this record.</p>
      )}
      {children}
    </div>
  )
}

type LabelMaps = Record<string, Map<string, string>>
type ChildSchedule = {
  section: ScheduleSectionKey
  parentKey: string
  label: string
  permission: string
  /** Rows are created somewhere else, so they are only edited here. */
  editOnly?: boolean
  title: (row: AdminRecord, labels: LabelMaps) => string
  description: (row: AdminRecord, labels: LabelMaps) => string
  nested?: ChildSchedule
}

const clockRange = (...times: unknown[]) => times.filter(Boolean).map((time) => String(time).slice(0, 5)).join(" – ")

const SHIFT_BREAKS: ChildSchedule = {
  section: "shift-breaks",
  parentKey: "shift_id",
  label: "Breaks",
  permission: "shift_breaks",
  title: (row) => String(row.name),
  description: (row) => `${clockRange(row.start_time, row.end_time)} · ${row.is_paid ? "paid" : "unpaid"}`,
}

const SCHEDULE_DAYS: ChildSchedule = {
  section: "timetable-days",
  parentKey: "timetable_id",
  label: "Day details",
  permission: "timetable_days",
  editOnly: true,
  title: (row) => dayName(row.day_of_week),
  description: (row, labels) => row.is_working_day
    ? labels.shift_id?.get(String(row.default_shift_id)) ?? (clockRange(row.expected_check_in_time, row.expected_check_out_time) || "Working day")
    : "Day off",
  nested: {
    section: "timetable-shift-rules",
    parentKey: "timetable_day_id",
    label: "Shift choices",
    permission: "timetable_days",
    title: (row, labels) => labels.shift_id?.get(String(row.shift_id)) ?? `Shift ${String(row.shift_id)}`,
    description: (row) => [row.is_primary ? "Main choice" : "", row.max_employees ? `Up to ${String(row.max_employees)} people` : "No limit"].filter(Boolean).join(" · "),
  },
}

const HOLIDAY_RULES: ChildSchedule = {
  section: "timetable-holiday-rules",
  parentKey: "timetable_id",
  label: "Holiday rules",
  permission: "timetable_holiday_rules",
  title: (row, labels) => labels.holiday_group_id?.get(String(row.holiday_group_id)) ?? `Holiday calendar ${String(row.holiday_group_id)}`,
  description: (row) => HOLIDAY_ACTION_OPTIONS.find(({ value }) => value === row.action_type)?.label ?? "",
}

function ScheduleChildEditor({ config, parentId, lookups, labels }: {
  config: ChildSchedule
  parentId: number
  lookups: LookupState
  labels: LabelMaps
}) {
  const item = SECTION_CONFIG[config.section].noun
  const { permissionLabels } = useDashboardActor()
  const canRead = hasPermission(permissionLabels, `${config.permission}:read`)
  const canCreate = !config.editOnly && hasPermission(permissionLabels, `${config.permission}:create`)
  const canEdit = hasPermission(permissionLabels, `${config.permission}:update`)
  const canDelete = !config.editOnly && hasPermission(permissionLabels, `${config.permission}:delete`)
  const fields = SECTION_CONFIG[config.section].fields
  const [rows, setRows] = React.useState<AdminRecord[]>()
  const [editing, setEditing] = React.useState<number | null>(null)
  const [deleting, setDeleting] = React.useState<number | null>(null)
  const [values, setValues] = React.useState<Record<string, string>>({})
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")

  const load = React.useCallback(async () => {
    const auth = readStoredToken()
    const filter = { key: config.parentKey, value: parentId }
    const found: AdminRecord[] = []
    for (let page = 1; ; page += 1) {
      const params = { page, limit: 100 }
      const result = SECTION_CONFIG[config.section].module === "shift"
        ? await listShiftResources(auth, config.section as ShiftResourceKey, params, filter)
        : await listTimetableResources(auth, config.section as TimetableResourceKey, params, filter)
      found.push(...result.rows)
      if (page < (result.totalPages ?? Infinity) && result.rows.length === params.limit) continue
      // Weeks read Monday first, while the stored number starts on Sunday.
      return config.section === "timetable-days"
        ? found.sort((left, right) => (Number(left.day_of_week) + 6) % 7 - (Number(right.day_of_week) + 6) % 7)
        : found
    }
  }, [config, parentId])

  React.useEffect(() => {
    if (!canRead) return
    let active = true
    void load().then((result) => { if (active) setRows(result) })
      .catch((failure: unknown) => { if (active) setError(failure instanceof Error ? failure.message : `Could not load ${config.label.toLowerCase()}.`) })
    return () => { active = false }
  }, [canRead, config.label, load])

  if (!canRead) return null

  async function mutate(operation: () => Promise<unknown>) {
    setBusy(true)
    setError("")
    try {
      await operation()
      setEditing(null)
      setDeleting(null)
      setRows(await load())
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : `Could not save this ${item}.`)
    } finally {
      setBusy(false)
    }
  }

  return <section className="space-y-3 rounded-lg border p-4" aria-label={config.label}>
    <div className="flex items-center justify-between gap-3">
      <h3 className="font-semibold">{config.label}</h3>
      {canCreate && <Button type="button" size="small" disabled={busy} onClick={() => {
        setDeleting(null); setEditing(0); setValues(buildInitialValues(fields))
      }}>Add {item}</Button>}
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {!rows && !error && <p role="status" className="text-sm text-muted-foreground">Loading {config.label.toLowerCase()}…</p>}
    {rows?.length === 0 && <p className="text-sm text-muted-foreground">{config.editOnly ? "Save the weekly pattern first." : "None yet."}</p>}
    {rows?.map((row) => {
      const id = Number(row.id)
      const title = config.title(row, labels)
      return <div key={id} className="flex flex-wrap items-center justify-between gap-3 border-t py-2 text-sm">
        <div><p className="font-medium">{title}</p><p className="text-muted-foreground">{config.description(row, labels)}</p></div>
        <div className="flex gap-2">
          {canEdit && <Button type="button" size="small" disabled={busy} aria-label={`Edit ${title}`} onClick={() => {
            setDeleting(null); setValues(buildEditValues(fields, row)); setEditing(id)
          }}>Edit</Button>}
          {canDelete && (deleting === id ? <>
            <Button type="button" size="small" disabled={busy} onClick={() => void mutate(() => deleteScheduleRow(readStoredToken(), config.section, id))}>Confirm removal</Button>
            <Button type="button" size="small" disabled={busy} onClick={() => setDeleting(null)}>Cancel</Button>
          </> : <Button type="button" size="small" disabled={busy} aria-label={`Remove ${title}`} onClick={() => { setEditing(null); setDeleting(id) }}>Remove</Button>)}
        </div>
        {config.nested && editing === id && <div className="w-full">
          <ScheduleChildEditor config={config.nested} parentId={id} lookups={lookups} labels={labels} />
        </div>}
      </div>
    })}
    {editing !== null && <form className="grid gap-3 border-t pt-3 md:grid-cols-2" onSubmit={(event) => {
      event.preventDefault()
      void mutate(async () => {
        const data = toPayload(fields, { ...values, [config.parentKey]: String(parentId) }, { sendCleared: Boolean(editing) })
        if (editing) await updateScheduleRow(readStoredToken(), config.section, editing, data)
        else await createScheduleRow(readStoredToken(), config.section, data)
      })
    }}>
      {fields.filter((field) => field.key !== config.parentKey).map((field) => <Field key={field.key} label={field.label} required={field.required}>
        <FormField field={field} value={values[field.key] ?? ""} lookups={lookups} onChange={(value) => setValues((current) => ({ ...current, [field.key]: value }))} />
      </Field>)}
      <div className="flex gap-2 md:col-span-2">
        <Button type="submit" appearance="primary" disabled={busy}>Save {item}</Button>
        <Button type="button" disabled={busy} onClick={() => setEditing(null)}>Cancel</Button>
      </div>
    </form>}
  </section>
}

/** What belongs to a shift or work schedule, edited on the record itself. */
function ScheduleChildren({ section, row, id, lookups, labels }: {
  section: ScheduleSectionKey
  row: AdminRecord
  id: number
  lookups: LookupState
  labels: LabelMaps
}) {
  const [weekVersion, setWeekVersion] = React.useState(0)
  if (section === "shifts") return <ScheduleChildEditor config={SHIFT_BREAKS} parentId={id} lookups={lookups} labels={labels} />
  if (section !== "timetables") return null
  const shifts = lookups.shifts
    .filter((shift) => shift.status !== "INACTIVE")
    .map((shift) => ({ value: String(shift.id), label: String(shift.name) }))
  return <>
    {row.timetable_type === "ROTATIONAL"
      ? <RotationCycleEditor timetableId={id} shifts={shifts} />
      : <>
        <WeekPatternEditor timetableId={id} shifts={shifts} onSaved={() => setWeekVersion((current) => current + 1)} />
        <ScheduleChildEditor key={weekVersion} config={SCHEDULE_DAYS} parentId={id} lookups={lookups} labels={labels} />
      </>}
    <ScheduleChildEditor config={HOLIDAY_RULES} parentId={id} lookups={lookups} labels={labels} />
  </>
}

function resolveRowId(row: AdminRecord, fallbackIndex: number) {
  const candidates = [
    row.id,
    row.shift_id,
    row.shiftId,
    row.timetable_id,
    row.timetableId,
    row.employee_timetable_id,
    row.employeeTimetableId,
    row.code,
    row.name,
  ]
  const match = candidates.find((value) => typeof value === "string" || typeof value === "number")
  return match ?? fallbackIndex
}

function slugifyScheduleCode(name: string) {
  const slug = name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
  return slug || "SHIFT"
}

function toPayload(
  fields: FieldConfig[],
  values: Record<string, string>,
  options: { currentUserId?: number | null; sendCleared?: boolean } = {}
) {
  const fieldKeys = new Set(fields.map((field) => field.key))
  const payload: AdminRecord = {}
  const nextValues = { ...values }
  const intervals = readWorkingIntervalDrafts(nextValues.working_intervals)
  if (fieldKeys.has("code") && !(nextValues.code ?? "").trim()) {
    nextValues.code = slugifyScheduleCode(nextValues.name ?? "")
  }

  for (const field of fields) {
    if (field.displayOnly) continue
    const raw = nextValues[field.key] ?? ""
    const trimmed = raw.trim()

    if (field.type === "working-intervals") {
      if (trimmed) {
        payload.working_intervals = intervals.length ? intervals.map((interval) => ({
          startMinute: shiftIntervalMinute(interval.start, interval.startNextDay),
          endMinute: shiftIntervalMinute(interval.end, interval.endNextDay),
        })) : null
      }
      continue
    }
    if (intervals.length && SHIFT_INTERVAL_COMPUTED_KEYS.has(field.key)) continue

    if (
      field.required &&
      !trimmed &&
      !(field.key === "employee_id" && fieldKeys.has("employee_ids") && (values.employee_ids ?? "").trim())
    ) {
      throw new Error(`${field.label} is required.`)
    }

    if (!trimmed) {
      if (options.sendCleared && (field.policyKey || field.clearable)) payload[field.key] = null
      continue
    }

    if (field.type === "number" || field.type === "duration") {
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

    if (field.type === "multiselect") {
      payload[field.key] = trimmed
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean)
      continue
    }

    payload[field.key] = field.key === "code" ? trimmed.slice(0, 50) : trimmed
  }

  if (fieldKeys.has("code")) {
    const code = typeof payload.code === "string" ? payload.code.trim() : ""
    payload.code = (code || slugifyScheduleCode(String(values.name ?? ""))).slice(0, 50)
  }

  if (fieldKeys.has("assigned_by") && typeof options.currentUserId === "number" && Number.isFinite(options.currentUserId)) {
    payload.assigned_by = options.currentUserId
  }

  return payload
}

async function listScheduleRows(token: string, section: ScheduleSectionKey) {
  const config = SECTION_CONFIG[section]
  if (config.module === "shift") {
    return listShiftResources(token, section as ShiftResourceKey, {
      page: 1,
      limit: 100,
    })
  }

  return listTimetableResources(token, section as TimetableResourceKey, {
    page: 1,
    limit: 100,
  })
}

async function listAllApprovedLeaveRequests(token: string) {
  const rows: AdminRecord[] = []
  const pageSize = 100
  for (let page = 1; page <= 50; page += 1) {
    const result = await listLeaveRequests(token, {
      page,
      limit: pageSize,
      status: "approved",
      sortBy: "start_date",
      sortOrder: "DESC",
    })
    rows.push(...result.rows)
    const reachedEnd = result.rows.length < pageSize
      || (result.totalPages !== null && page >= result.totalPages)
      || (result.total !== null && rows.length >= result.total)
    if (reachedEnd) break
  }
  return { rows }
}

async function getScheduleRow(token: string, section: ScheduleSectionKey, id: string | number) {
  const config = SECTION_CONFIG[section]
  return config.module === "shift"
    ? getShiftResourceById(token, section as ShiftResourceKey, id)
    : getTimetableResourceById(token, section as TimetableResourceKey, id)
}

async function createScheduleRow(token: string, section: ScheduleSectionKey, data: AdminRecord) {
  const config = SECTION_CONFIG[section]
  return config.module === "shift"
    ? createShiftResource(token, section as ShiftResourceKey, data)
    : createTimetableResource(token, section as TimetableResourceKey, data)
}

async function updateScheduleRow(
  token: string,
  section: ScheduleSectionKey,
  id: string | number,
  data: AdminRecord
) {
  const config = SECTION_CONFIG[section]
  return config.module === "shift"
    ? patchShiftResourceById(token, section as ShiftResourceKey, id, data)
    : patchTimetableResourceById(token, section as TimetableResourceKey, id, data)
}

async function deleteScheduleRow(token: string, section: ScheduleSectionKey, id: string | number) {
  const config = SECTION_CONFIG[section]
  return config.module === "shift"
    ? deleteShiftResourceById(token, section as ShiftResourceKey, id)
    : deleteTimetableResourceById(token, section as TimetableResourceKey, id)
}

function resolveEmployeeLookupOption(row: AdminRecord): { value: string; label: string } | null {
  const directNestedEmployee = readNestedRecord(row, ["employee", "user", "staff", "person"])
  const nestedEmployee = directNestedEmployee
    ? readNestedRecord(directNestedEmployee, ["user", "employee"]) ?? directNestedEmployee
    : null
  const id =
    readNumberFromRecord(row, ["id", "employee_id", "employeeId", "user_id", "userId", "staff_id", "staffId", "person_id", "personId"]) ??
    (nestedEmployee
      ? readNumberFromRecord(nestedEmployee, ["id", "employee_id", "employeeId", "user_id", "userId", "staff_id", "staffId", "person_id", "personId"])
      : null)
  if (id === null) return null

  const nameSource = nestedEmployee ?? row
  const fallbackName = [
    readStringFromRecord(nameSource, ["first_name", "firstName"]),
    readStringFromRecord(nameSource, ["middle_name", "middleName"]),
    readStringFromRecord(nameSource, ["last_name", "lastName"]),
  ]
    .filter((value): value is string => Boolean(value))
    .join(" ")
  const fullName =
    readStringFromRecord(row, ["full_name", "fullName", "display_name", "displayName", "name", "employee_name", "employeeName"]) ??
    (nestedEmployee
      ? readStringFromRecord(nestedEmployee, ["full_name", "fullName", "display_name", "displayName", "name", "employee_name", "employeeName"])
      : null) ??
    fallbackName
  const employeeNo =
    readStringFromRecord(row, ["employee_no", "employeeNo", "employee_number", "employee_code", "user_no", "staff_no", "staffNo", "code"]) ??
    (nestedEmployee
      ? readStringFromRecord(nestedEmployee, ["employee_no", "employeeNo", "employee_number", "employee_code", "user_no", "staff_no", "staffNo", "code"])
      : null)
  const label = fullName && employeeNo ? `${fullName} (${employeeNo})` : fullName || employeeNo || `Employee ${id}`
  return { value: String(id), label }
}

function mapLookupOptions(field: FieldConfig, lookups: LookupState) {
  if (field.options) {
    return field.options
  }

  const withLabel = (
    rows: AdminRecord[],
    idKeys: string[],
    labelBuilder: (row: AdminRecord, id: number) => string
  ) =>
    rows
      .map((row) => {
        const id = readNumberFromRecord(row, idKeys)
        if (id === null) {
          return null
        }
        return { value: String(id), label: labelBuilder(row, id) }
      })
      .filter((option): option is { value: string; label: string } => option !== null)

  switch (field.key) {
    case "branch_id":
      return withLabel(lookups.branches, ["id", "branch_id"], (row, id) => {
        return readStringFromRecord(row, ["name", "branch_name", "title"]) ?? `Branch ${id}`
      })
    case "department_id":
      return withLabel(lookups.departments, ["id", "department_id"], (row, id) => {
        return readStringFromRecord(row, ["name", "department_name", "title"]) ?? `Department ${id}`
      })
    case "employee_id":
    case "employee_ids":
      return lookups.employees
        .map(resolveEmployeeLookupOption)
        .filter((option): option is { value: string; label: string } => option !== null)
    case "shift_id":
    case "default_shift_id":
      return lookups.shifts
        .map((row) => {
          const nestedShift = readNestedRecord(row, ["shift"])
          const id =
            readNumberFromRecord(row, ["id", "shift_id", "shiftId"]) ??
            (nestedShift ? readNumberFromRecord(nestedShift, ["id", "shift_id", "shiftId"]) : null)
          if (id === null) {
            return null
          }
          const name =
            readStringFromRecord(row, ["name", "shift_name", "shiftName", "title"]) ??
            (nestedShift ? readStringFromRecord(nestedShift, ["name", "shift_name", "shiftName", "title"]) : null)
          const code =
            readStringFromRecord(row, ["code", "shift_code", "shiftCode"]) ??
            (nestedShift ? readStringFromRecord(nestedShift, ["code", "shift_code", "shiftCode"]) : null)
          return { value: String(id), label: code && name ? `${name} (${code})` : name || code || `Shift ${id}` }
        })
        .filter((option): option is { value: string; label: string } => option !== null)
    case "timetable_id":
      return withLabel(lookups.timetables, ["id", "timetable_id", "timetableId"], (row, id) => {
        const name = readStringFromRecord(row, ["name", "timetable_name", "timetableName"])
        const code = readStringFromRecord(row, ["code", "timetable_code", "timetableCode"])
        return code && name ? `${name} (${code})` : name || code || `Timetable ${id}`
      })
    case "holiday_group_id":
      return withLabel(lookups.holidayGroups, ["id", "holiday_group_id"], (row, id) => {
        return readStringFromRecord(row, ["name", "group_name", "title"]) ?? `Holiday Group ${id}`
      })
    case "timetable_day_shift_option_id":
      return withLabel(lookups.timetableShiftOptions, ["id", "timetable_day_shift_option_id"], (row, id) => {
        const shift = readNestedRecord(row, ["shift"])
        const name = shift ? readStringFromRecord(shift, ["name", "code"]) : null
        const day = readNestedRecord(row, ["timetable_day", "timetableDay"])
        const weekday = day ? day.day_of_week ?? day.dayOfWeek : undefined
        return `${name || `Shift choice ${id}`}${weekday === undefined ? "" : ` · ${dayName(weekday)}`}`
      })
    default:
      return []
  }
}

function TimeSelectField({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  return (
    <TimeInput
      aria-label="Select time"
      className="w-full"
      increment={5}
      placeholder="Select time"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}

/** A spin button reports arrow presses as a number and typed text as text. */
function spinValue(data: { value?: number | null; displayValue?: string }) {
  if (typeof data.value === "number") return data.value
  const typed = Number.parseInt(data.displayValue ?? "", 10)
  return Number.isNaN(typed) ? null : typed
}

function DurationSelectField({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const parts = React.useMemo(() => minutesToDurationParts(value), [value])
  const hours = parts.hours ? Number(parts.hours) : null
  const minutes = parts.minutes ? Number(parts.minutes) : null

  const updateDuration = (nextHours: number | null, nextMinutes: number | null) => {
    if (nextHours === null && nextMinutes === null) {
      onChange("")
      return
    }
    onChange(durationPartsToMinutes(String(nextHours ?? 0), String(nextMinutes ?? 0)))
  }

  return (
    <div className="grid grid-cols-2 gap-2" role="group" aria-label="Duration">
      <Field label="Hours">
        <SpinButton
          aria-label="Duration hours"
          min={0}
          max={24}
          step={1}
          value={hours}
          displayValue={hours === null ? "" : `${hours} hr`}
          placeholder="0 hr"
          onChange={(_event, data) => updateDuration(spinValue(data), minutes)}
        />
      </Field>
      <Field label="Minutes">
        <SpinButton
          aria-label="Duration minutes"
          min={0}
          max={59}
          step={5}
          value={minutes}
          displayValue={minutes === null ? "" : `${minutes} min`}
          placeholder="0 min"
          onChange={(_event, data) => updateDuration(hours, spinValue(data))}
        />
      </Field>
    </div>
  )
}

function FormField({
  field,
  value,
  onChange,
  lookups,
}: {
  field: FieldConfig
  value: string
  onChange: (value: string) => void
  lookups: LookupState
}) {
  const options = React.useMemo(() => mapLookupOptions(field, lookups), [field, lookups])

  if (field.type === "working-intervals") {
    return <ShiftWorkingIntervalsField value={value} onChange={onChange} />
  }

  if (field.key === "employee_ids") {
    return <EmployeeTagPicker value={value} options={options} onChange={onChange} />
  }

  if (field.type === "select" || options.length > 0) {
    return (
      <FluentSelect
        ariaLabel={field.label}
        className="w-full"
        value={value}
        onChange={onChange}
        placeholder={`Select ${field.label}`}
        options={[
          { value: "", label: `Select ${field.label}` },
          ...options,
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
        onChange={onChange}
        placeholder={field.policyKey ? "Use the policy" : `Select ${field.label}`}
        options={[
          { value: "", label: field.policyKey ? "Use the policy" : `Select ${field.label}` },
          { value: "true", label: "Yes" },
          { value: "false", label: "No" },
        ]}
      />
    )
  }

  if (field.type === "multiselect") {
    const selected = new Set(
      value
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean)
    )

    return (
      <div className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
        {options.length === 0 ? (
          <p className="text-sm text-slate-500">No options available yet.</p>
        ) : (
          options.map((option) => {
            const checked = selected.has(option.value)
            return (
              <div
                key={`${field.key}-${option.value}`}
                className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 transition hover:border-slate-300"
              >
                <Checkbox
                  checked={checked}
                  label={option.label}
                  onChange={(_event, data) => {
                    const next = new Set(selected)
                    if (data.checked === true) {
                      next.add(option.value)
                    } else {
                      next.delete(option.value)
                    }
                    onChange(Array.from(next).join(","))
                  }}
                />
              </div>
            )
          })
        )}
      </div>
    )
  }

  if (field.type === "textarea") {
    return (
      <Textarea
        className="min-h-24 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
        placeholder={field.placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    )
  }

  if (field.type === "date") {
    return <DatePickerPresets value={value} onChange={onChange} placeholder={`Select ${field.label}`} />
  }

  if (field.type === "time") {
    return <TimeSelectField value={value} onChange={onChange} />
  }

  if (field.type === "duration") {
    return <DurationSelectField value={value} onChange={onChange} />
  }

  return (
    <Input
      className="w-full"
      type={field.type}
      placeholder={field.placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}

const SHIFT_INTERVAL_COMPUTED_KEYS = new Set(["start_time", "end_time", "expected_work_minutes", "crosses_midnight"])

type WorkingIntervalDraft = { start: string; end: string; startNextDay: boolean; endNextDay: boolean }

function readWorkingIntervalDrafts(value?: string): WorkingIntervalDraft[] {
  return value ? JSON.parse(value) as WorkingIntervalDraft[] : []
}

function shiftIntervalClock(minutes: number) {
  const local = minutes % 1440
  return `${String(Math.floor(local / 60)).padStart(2, "0")}:${String(local % 60).padStart(2, "0")}`
}

function shiftIntervalMinute(time: string, nextDay: boolean) {
  if (!/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(time)) {
    throw new Error("Enter a start and end time for every working interval.")
  }
  const [hour, minute] = time.split(":").map(Number)
  return hour * 60 + minute + (nextDay ? 1440 : 0)
}

function ShiftWorkingIntervalsField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const intervals = readWorkingIntervalDrafts(value)
  return (
    <div className="grid gap-3">
      {intervals.map((interval, index) => {
        const update = (replacement: Partial<WorkingIntervalDraft>) => onChange(JSON.stringify(
          intervals.map((current, position) => position === index ? { ...current, ...replacement } : current)
        ))
        return (
          <fieldset key={index} className="grid grid-cols-2 gap-2 rounded-md border border-border p-3">
            <legend className="px-1 text-sm font-medium">Interval {index + 1}</legend>
            <label className="grid gap-1 text-sm">
              Start
              <Input type="time" value={interval.start} onChange={(event) => update({ start: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm">
              End
              <Input type="time" value={interval.end} onChange={(event) => update({ end: event.target.value })} />
            </label>
            <Checkbox label="Start next day" checked={interval.startNextDay} disabled={index === 0}
              onChange={(_, event) => update({ startNextDay: event.checked === true })} />
            <Checkbox label="End next day" checked={interval.endNextDay}
              onChange={(_, event) => update({ endNextDay: event.checked === true })} />
            <Button type="button" appearance="subtle" className="justify-self-start" onClick={() => onChange(JSON.stringify(intervals.filter((_, position) => position !== index)))}>
              Remove interval
            </Button>
          </fieldset>
        )
      })}
      <Button type="button" appearance="secondary" className="justify-self-start" disabled={intervals.length >= 12}
        onClick={() => onChange(JSON.stringify([...intervals, { start: "", end: "", startNextDay: false, endNextDay: false }]))}>
        Add working interval
      </Button>
    </div>
  )
}

function EmployeeTagPicker({
  value,
  options,
  onChange,
}: {
  value: string
  options: Array<{ value: string; label: string }>
  onChange: (value: string) => void
}) {
  const [query, setQuery] = React.useState("")
  const selectedOptions = React.useMemo(
    () => value.split(",").map((entry) => entry.trim()).filter(Boolean),
    [value],
  )
  const labelsByValue = React.useMemo(
    () => new Map(options.map((option) => [option.value, option.label])),
    [options],
  )
  const filteredOptions = React.useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()
    return options.filter(
      (option) =>
        !selectedOptions.includes(option.value) &&
        (!normalizedQuery || option.label.toLowerCase().includes(normalizedQuery)),
    )
  }, [options, query, selectedOptions])

  return (
    <TagPicker
      selectedOptions={selectedOptions}
      onOptionSelect={(_event, data) => {
        if (data.value === "__no-results") return
        onChange(data.selectedOptions.join(","))
        setQuery("")
      }}
    >
      <TagPickerControl className="w-full">
        <TagPickerGroup aria-label="Selected employees">
          {selectedOptions.map((employeeId) => {
            const label = labelsByValue.get(employeeId) ?? `Employee ${employeeId}`
            return (
              <Tag
                key={employeeId}
                value={employeeId}
                media={<Avatar name={label} icon={<Person20Regular />} size={20} />}
              >
                {label}
              </Tag>
            )
          })}
        </TagPickerGroup>
        <TagPickerInput
          aria-label="Search employees"
          placeholder={selectedOptions.length > 0 ? "Add another employee" : "Search employees"}
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
      </TagPickerControl>
      <TagPickerList>
        {filteredOptions.length > 0 ? (
          filteredOptions.map((option) => (
            <TagPickerOption
              key={option.value}
              value={option.value}
              text={option.label}
              media={<Avatar name={option.label} icon={<Person20Regular />} size={24} />}
            >
              {option.label}
            </TagPickerOption>
          ))
        ) : (
          <TagPickerOption value="__no-results">
            No employees found
          </TagPickerOption>
        )}
      </TagPickerList>
    </TagPicker>
  )
}

export function ScheduleManagementView({ section }: { section: string }) {
  const router = useRouter()
  const activeSection = React.useMemo(() => resolveSection(section), [section])
  const config = React.useMemo(() => SECTION_CONFIG[activeSection], [activeSection])
  const fields = React.useMemo(() => config.fields, [config.fields])
  const initialFormState = React.useMemo(() => buildInitialValues(fields), [fields])
  const createDraftKey = React.useMemo(
    () => buildFormDraftStorageKey(`schedule:${activeSection}:create`),
    [activeSection]
  )

  const [rows, setRows] = React.useState<AdminRecord[]>([])
  const [rosterVersion, setRosterVersion] = React.useState(0)
  const [lookups, setLookups] = React.useState<LookupState>(EMPTY_LOOKUPS)
  const [loading, setLoading] = React.useState(false)
  const [lookupLoading, setLookupLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [message, setMessage] = React.useState<string | null>(null)
  const [formError, setFormError] = React.useState<string | null>(null)
  const [lookupError, setLookupError] = React.useState<string | null>(null)
  const [currentUserId, setCurrentUserId] = React.useState<number | null>(null)
  const [createValues, setCreateValues] = React.useState<Record<string, string>>(() =>
    readPersistedFormState(createDraftKey, initialFormState)
  )
  const [editValues, setEditValues] = React.useState<Record<string, string>>(() => initialFormState)
  const [scheduleAssignmentMode, setScheduleAssignmentMode] = React.useState<"single" | "bulk">("single")
  const [editingId, setEditingId] = React.useState("")
  const [deletingId, setDeletingId] = React.useState("")
  const [clearingAssignedShift, setClearingAssignedShift] = React.useState<{
    employeeId: string
    date: string
  } | null>(null)
  const [createOpen, setCreateOpen] = React.useState(false)
  const [editOpen, setEditOpen] = React.useState(false)
  const [deleteOpen, setDeleteOpen] = React.useState(false)
  const [detailsOpen, setDetailsOpen] = React.useState(false)
  const [selectedRow, setSelectedRow] = React.useState<AdminRecord | null>(null)
  const [startsOn, setStartsOn] = React.useState("")
  const [changesOpen, setChangesOpen] = React.useState(false)
  const [policy, setPolicy] = React.useState<AdminRecord | null>(null)
  const [managementSearch, setManagementSearch] = React.useState("")
  const [managementFilter, setManagementFilter] = React.useState("ALL")
  const [currentCompanyName, setCurrentCompanyName] = React.useState<string | null>(() =>
    readStoredCompanyName()
  )

  React.useEffect(() => {
    if (error) toast.error(error)
  }, [error])

  React.useEffect(() => {
    if (message) toast.success(message)
  }, [message])

  React.useEffect(() => {
    if (formError) toast.error(formError)
  }, [formError])

  React.useEffect(() => {
    if (lookupError) toast.warning(lookupError)
  }, [lookupError])

  React.useEffect(() => {
    setCreateValues(readPersistedFormState(createDraftKey, initialFormState))
    setEditValues(initialFormState)
    setEditingId("")
    setDeletingId("")
    setClearingAssignedShift(null)
    setSelectedRow(null)
    setDetailsOpen(false)
    setError(null)
    setMessage(null)
    setFormError(null)
    setLookupError(null)
    setCurrentUserId(null)
    setManagementSearch("")
    setManagementFilter("ALL")
    setScheduleAssignmentMode("single")
  }, [activeSection, createDraftKey, initialFormState])

  React.useEffect(() => {
    persistFormState(createDraftKey, createValues)
  }, [createDraftKey, createValues])

  React.useEffect(() => {
    setCurrentCompanyName(readStoredCompanyName())
  }, [])

  React.useEffect(() => {
    const token = readStoredToken()
    if (!token || !fields.some((field) => field.key === "assigned_by")) {
      return
    }

    let cancelled = false

    const loadCurrentUser = async () => {
      try {
        const user = await getCurrentAdmin(token)
        if (cancelled) {
          return
        }
        const nextUserId = user
          ? readNumberFromRecord(user, ["id", "user_id", "userId", "admin_id", "adminId"])
          : null
        setCurrentUserId(nextUserId)
        if (nextUserId !== null) {
          setCreateValues((current) => ({ ...current, assigned_by: String(nextUserId) }))
        }
      } catch {
        if (!cancelled) {
          setCurrentUserId(null)
        }
      }
    }

    void loadCurrentUser()

    return () => {
      cancelled = true
    }
  }, [fields])

  React.useEffect(() => {
    const token = readStoredToken()
    if (!token) {
      setLookups(EMPTY_LOOKUPS)
      return
    }

    let cancelled = false

    const needed = new Set(fields.map((field) => field.key))
    if (activeSection === "timetables") ["shift_id", "holiday_group_id"].forEach((key) => needed.add(key))

    const loadLookups = async () => {
      setLookupLoading(true)
      setLookupError(null)
      try {
        const [
          branchesResult,
          departmentsResult,
          employeesResult,
          shiftsResult,
          leaveRequestsResult,
          timetablesResult,
          holidayGroupsResult,
          timetableShiftOptionsResult,
        ] = await Promise.allSettled([
          needed.has("branch_id")
            ? listBranches(token, { page: 1, limit: 100 })
            : Promise.resolve({ rows: [] }),
          needed.has("department_id") || activeSection === "shift-schedules"
            ? listDepartments(token, { page: 1, limit: 100 })
            : Promise.resolve({ rows: [] }),
          needed.has("employee_id")
            ? listAllEmployees(token, {}, { pageSize: 100, maxPages: 50 }).then(async (rows) => {
              if (rows.length > 0) {
                return { rows }
              }
              const fallback = await listUsers(token, { page: 1, limit: 100, sortBy: "created_at", sortOrder: "DESC" })
              return { rows: fallback.rows }
            })
            : Promise.resolve({ rows: [] }),
          needed.has("shift_id")
            ? listShiftResources(token, "shifts", { page: 1, limit: 100, sortBy: "created_at", sortOrder: "DESC" })
            : Promise.resolve({ rows: [] }),
          activeSection === "shift-schedules"
            ? listAllApprovedLeaveRequests(token)
            : Promise.resolve({ rows: [] }),
          needed.has("timetable_id")
            ? listTimetableResources(token, "timetables", {
              page: 1,
              limit: 100,
              sortBy: "created_at",
              sortOrder: "DESC",
            })
            : Promise.resolve({ rows: [] }),
          needed.has("holiday_group_id")
            ? listAttendanceHolidayGroups(token, { page: 1, limit: 100, sortBy: "created_at", sortOrder: "DESC" })
            : Promise.resolve({ rows: [] }),
          needed.has("timetable_day_shift_option_id")
            ? listTimetableResources(token, "timetable-shift-rules", { page: 1, limit: 500 })
            : Promise.resolve({ rows: [] }),
        ])

        if (cancelled) return

        const failedLookups: string[] = []
        const resolveRows = (result: PromiseSettledResult<{ rows: AdminRecord[] }>, label: string) => {
          if (result.status === "fulfilled") {
            return result.value.rows
          }
          failedLookups.push(label)
          return []
        }

        setLookups({
          branches: resolveRows(branchesResult, "branches"),
          departments: resolveRows(departmentsResult, "departments"),
          employees: resolveRows(employeesResult, "employees"),
          shifts: resolveRows(shiftsResult, "shifts"),
          leaveRequests: resolveRows(leaveRequestsResult, "approved leave"),
          timetables: resolveRows(timetablesResult, "timetables"),
          holidayGroups: resolveRows(holidayGroupsResult, "holiday groups"),
          timetableShiftOptions: resolveRows(timetableShiftOptionsResult, "shift choices"),
        })

        if (failedLookups.length > 0) {
          setLookupError(`Some form options could not be loaded right now: ${failedLookups.join(", ")}.`)
        }
      } catch {
        if (cancelled) return
        setLookups(EMPTY_LOOKUPS)
        setLookupError("The form options could not be loaded right now.")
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
  }, [activeSection, fields])

  // Shows what applies while a rule is blank. Without access to policies the form still works.
  React.useEffect(() => {
    if (!fields.some((field) => field.policyKey)) return
    let active = true
    listAttendancePolicies(readStoredToken(), { is_active: true }).then(({ rows }) => {
      if (!active) return
      const policies = rows.filter((row) => (row.is_active ?? row.isActive) !== false)
      setPolicy(policies.sort((left, right) => Number(left.id) - Number(right.id))[0] ?? null)
    }).catch(() => undefined)
    return () => { active = false }
  }, [fields])

  const fetchRows = React.useCallback(async () => {
    const token = readStoredToken()
    if (!token) {
      setRows([])
      setError("Authentication required. Please log in again.")
      return
    }

    if (activeSection === "shift-schedules") {
      setError(null)
      setRosterVersion((version) => version + 1)
      return
    }

    setLoading(true)
    setError(null)
    try {
      const result = await listScheduleRows(token, activeSection)
      setRows(result.rows)
    } catch (errorObject) {
      setRows([])
      setError(formatLoadError(errorObject, `Failed to load ${config.title.toLowerCase()}.`))
    } finally {
      setLoading(false)
    }
  }, [activeSection, config.title])

  React.useEffect(() => {
    void fetchRows()
  }, [fetchRows])

  const columns = React.useMemo(() => resolveVisibleColumns(activeSection, rows), [activeSection, rows])
  const lookupMaps = React.useMemo(
    () => buildScheduleLookupLabelMaps(lookups, currentCompanyName),
    [currentCompanyName, lookups]
  )
  const enhancedShiftList = activeSection === "shifts" || activeSection === "timetables"
  const filteredManagementRows = React.useMemo(() => {
    if (!enhancedShiftList) return rows
    const query = managementSearch.trim().toLowerCase()
    return rows.filter((row) => {
      const status = readStringFromRecord(row, ["status"])?.toUpperCase() || "ACTIVE"
      if (managementFilter !== "ALL" && status !== managementFilter) return false
      if (!query) return true
      return Object.values(row)
        .filter((value) => ["string", "number"].includes(typeof value))
        .some((value) => String(value).toLowerCase().includes(query))
    })
  }, [enhancedShiftList, managementFilter, managementSearch, rows])
  const activeStatusCount = React.useMemo(
    () => rows.filter((row) => (readStringFromRecord(row, ["status"])?.toUpperCase() || "ACTIVE") === "ACTIVE").length,
    [rows]
  )
  const nightShiftCount = React.useMemo(
    () => rows.filter((row) => row.is_night_shift === true || row.isNightShift === true).length,
    [rows]
  )
  // Defined before tableColumns so the actions column can reference it safely.
  const openEdit = React.useCallback(async (id: string, overrides?: Record<string, string>) => {
    const token = readStoredToken()
    if (!token) {
      setFormError("Authentication required. Please log in again.")
      return
    }

    try {
      const record = await getScheduleRow(token, activeSection, id)
      if (!record) {
        throw new Error("This record could not be loaded.")
      }
      setEditingId(id)
      setStartsOn("")
      const initialEditState = buildEditValues(fields, record)
      if (activeSection === "shift-schedules" && initialEditState.override_shift_id) {
        // One shift per day: an older override becomes the day's shift.
        initialEditState.shift_id = initialEditState.override_shift_id
        initialEditState.override_shift_id = ""
      }
      const initialEditDraftKey = buildFormDraftStorageKey(`schedule:${activeSection}:edit:${id}`)
      clearPersistedFormState(initialEditDraftKey)
      setEditValues({ ...initialEditState, ...overrides })
      setFormError(null)
      setEditOpen(true)
    } catch (errorObject) {
      setFormError(formatLoadError(errorObject, "Could not load this record for editing."))
    }
  }, [activeSection, fields])

  const openCreate = React.useCallback((prefill?: {
    employeeId?: string
    employeeIds?: string[]
    scheduleDate?: string
    shiftId?: string
  }) => {
    setFormError(null)
    setScheduleAssignmentMode(prefill?.employeeIds?.length ? "bulk" : "single")
    setCreateValues((current) => ({
      ...current,
      ...("timezone" in current && !current.timezone
        ? { timezone: String(rows[0]?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone) }
        : {}),
      ...(prefill?.employeeId ? { employee_id: prefill.employeeId, employee_ids: "" } : {}),
      ...(prefill?.employeeIds?.length ? { employee_id: "", employee_ids: prefill.employeeIds.join(",") } : {}),
      ...(prefill?.scheduleDate ? { schedule_date: prefill.scheduleDate } : {}),
      ...(prefill?.shiftId ? { shift_id: prefill.shiftId, override_shift_id: "", is_off_day: "false" } : {}),
    }))
    setCreateOpen(true)
  }, [rows])

  const tableColumns = React.useMemo(
    () => {
      const actionColumn = {
        key: "actions",
        label: "Actions",
        defaultWidth: 82,
        sortable: false,
        render: (row: AdminRecord) => {
          const rowId = String(resolveRowId(row, -1))
          if (activeSection === "timetable-generated-schedules" && readStringFromRecord(row, ["status"]) === "PUBLISHED") {
            return <span className="text-[10px] font-semibold uppercase text-emerald-700 dark:text-emerald-400">Published</span>
          }
          return (
            <div className="flex justify-end gap-1" onClick={(event) => event.stopPropagation()}>
              <button
                className="admin-table-icon-button"
                type="button"
                aria-label={activeSection === "shifts" ? "Edit shift" : "Edit"}
                title="Edit"
                onClick={() => {
                  void openEdit(rowId)
                }}
              >
                <Edit16Regular className="h-3.5 w-3.5" />
              </button>
              <button
                className="admin-table-icon-button"
                data-variant="danger"
                type="button"
                aria-label={activeSection === "shifts" ? "Delete shift" : "Delete"}
                title="Delete"
                onClick={() => {
                  setDeletingId(rowId)
                  setDeleteOpen(true)
                }}
              >
                <Delete16Regular className="h-3.5 w-3.5" />
              </button>
            </div>
          )
        },
      }

      if (activeSection === "shifts") {
        return [
          {
            key: "name",
            label: "Shift",
            defaultWidth: 245,
            sortable: true,
            render: (row: AdminRecord) => {
              const name = readStringFromRecord(row, ["name", "shift_name", "shiftName"]) || "Unnamed shift"
              const code = readStringFromRecord(row, ["code"])
              const description = readStringFromRecord(row, ["description"])
              return (
                <div className="flex min-w-0 items-center gap-2.5 py-1">
                  <span className="h-8 w-1 shrink-0 bg-primary" aria-hidden />
                  <span className="min-w-0">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-foreground">{name}</span>
                      {code ? (
                        <span className="shrink-0 bg-muted px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">
                          {code}
                        </span>
                      ) : null}
                    </span>
                    {description ? <span className="mt-0.5 block truncate text-[10px] text-muted-foreground">{description}</span> : null}
                  </span>
                </div>
              )
            },
          },
          {
            key: "schedule_summary",
            label: "Working hours",
            defaultWidth: 190,
            sortable: true,
            sortValue: (row: AdminRecord) => readStringFromRecord(row, ["start_time", "startTime"]),
            render: (row: AdminRecord) => {
              const start = readStringFromRecord(row, ["start_time", "startTime"])
              const end = readStringFromRecord(row, ["end_time", "endTime"])
              const expectedMinutes = readNumberFromRecord(row, ["expected_work_minutes", "expectedWorkMinutes"])
              const duration = expectedMinutes !== null
                ? `${Math.floor(expectedMinutes / 60)}h ${expectedMinutes % 60 ? `${expectedMinutes % 60}m` : ""}`.trim()
                : null
              return (
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-foreground">
                    <Clock3Icon className="size-3.5 text-primary" />
                    {start ? formatDisplayTime(start) : "—"} <span className="text-muted-foreground">–</span> {end ? formatDisplayTime(end) : "—"}
                  </span>
                  {duration ? <span className="mt-0.5 block text-[10px] text-muted-foreground">{duration} expected</span> : null}
                </span>
              )
            },
          },
          {
            key: "shift_type",
            label: "Type",
            defaultWidth: 115,
            sortable: true,
            render: (row: AdminRecord) => {
              const type = readStringFromRecord(row, ["shift_type", "shiftType"]) || "FIXED"
              return (
                <span className="inline-flex bg-primary/8 px-2 py-1 text-[10px] font-semibold text-primary">
                  {prettifyLabel(type)}
                </span>
              )
            },
          },
          {
            key: "scope",
            label: "Availability",
            defaultWidth: 185,
            sortable: false,
            render: (row: AdminRecord) => {
              const branchId = row.branch_id ?? row.branchId
              const departmentId = row.department_id ?? row.departmentId
              const branch = branchId !== null && branchId !== undefined
                ? lookupMaps.branch_id?.get(String(branchId))
                : null
              const department = departmentId !== null && departmentId !== undefined
                ? lookupMaps.department_id?.get(String(departmentId))
                : null
              return (
                <span className="min-w-0">
                  <span className="block truncate text-xs font-medium text-foreground">{department || branch || "All employees"}</span>
                  <span className="mt-0.5 block truncate text-[10px] text-muted-foreground">
                    {department && branch ? branch : department ? "Department shift" : branch ? "Branch shift" : "Company-wide"}
                  </span>
                </span>
              )
            },
          },
          {
            key: "status",
            label: "Status",
            defaultWidth: 105,
            sortable: true,
            render: (row: AdminRecord) => {
              const status = readStringFromRecord(row, ["status"])?.toUpperCase() || "ACTIVE"
              return (
                <span className={cn("text-[10px] font-semibold", scheduleStatusTextClass(status))}>
                  {prettifyLabel(status)}
                </span>
              )
            },
          },
          actionColumn,
        ]
      }

      return [
        ...columns.map((column) => ({
          key: column,
          label: fields.find((field) => field.key === column)?.label ?? prettifyLabel(column),
          defaultWidth: column === "name" ? 180 : column === "status" ? 90 : 150,
          sortable: true,
          render: (row: AdminRecord) => {
            const value = resolveScheduleCellValue(column, row, lookupMaps)
            if (column === "timetable_type") return prettifyLabel(String(value).toLowerCase())
            if (column === "branch_id" && value === "-") return "All branches"
            if (column === "is_default" || column === "is_off_day") return row[column] ? "Yes" : "No"
            if (column !== "status") return value

            const status = String(value || "ACTIVE").toUpperCase()
            return (
              <span className={cn(
                "inline-flex items-center gap-1.5 text-[10px] font-semibold",
                scheduleStatusTextClass(status)
              )}>
                <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
                {prettifyLabel(status.toLowerCase())}
              </span>
            )
          },
        })),
        actionColumn,
      ]
    },
    [activeSection, columns, fields, lookupMaps, openEdit]
  )

  const onCreate = async () => {
    const token = readStoredToken()
    if (!token) {
      setFormError("Authentication required. Please log in again.")
      return
    }

    try {
      const payload = toPayload(fields, createValues, { currentUserId })
      if (activeSection === "shift-schedules") {
        ensureShiftScheduleDateIsNotPast(payload.schedule_date)
        ensureDayHasShift(payload)
        const bulkEmployeeIds = Array.isArray(payload.employee_ids)
          ? payload.employee_ids.map((entry) => String(entry).trim()).filter(Boolean)
          : []
        const singleEmployeeId =
          typeof payload.employee_id === "string" || typeof payload.employee_id === "number"
            ? String(payload.employee_id).trim()
            : ""
        const targetEmployeeIds = bulkEmployeeIds.length > 0
          ? bulkEmployeeIds
          : singleEmployeeId
            ? [singleEmployeeId]
            : []

        if (targetEmployeeIds.length === 0) {
          throw new Error("Choose at least one employee.")
        }

        const basePayload = { ...payload }
        delete basePayload.employee_ids
        await Promise.all(
          targetEmployeeIds.map((employeeId) =>
            createScheduleRow(token, activeSection, {
              ...basePayload,
              employee_id: employeeId,
            })
          )
        )
        setMessage(
          targetEmployeeIds.length > 1
            ? `Saved for ${targetEmployeeIds.length} employees.`
            : "Created successfully."
        )
      } else if (activeSection === "timetable-generated-schedules") {
        const bulkEmployeeIds = Array.isArray(payload.employee_ids)
          ? payload.employee_ids.map((entry) => String(entry).trim()).filter(Boolean)
          : []
        if (bulkEmployeeIds.length > 0) {
          const basePayload = { ...payload }
          delete basePayload.employee_ids
          await createGeneratedSchedulesBulk(token, bulkEmployeeIds.map((employeeId) => ({ ...basePayload, employee_id: employeeId })))
          setMessage(`Created ${bulkEmployeeIds.length} schedule drafts successfully.`)
        } else {
          await createScheduleRow(token, activeSection, payload)
          setMessage("Schedule draft created successfully.")
        }
      } else {
        const created = await createScheduleRow(token, activeSection, payload) as AdminRecord | null
        if (activeSection === "timetables" && created?.id) {
          setMessage("Created. Now choose the shift for each day.")
          openDetailsDialog(await getScheduleRow(token, activeSection, String(created.id)) ?? created)
        } else {
          setMessage("Created successfully.")
        }
      }
      setFormError(null)
      setCreateOpen(false)
      clearPersistedFormState(createDraftKey)
      setCreateValues(initialFormState)
      setScheduleAssignmentMode("single")
      await fetchRows()
      router.refresh()
    } catch (errorObject) {
      setFormError(formatLoadError(errorObject, "Could not create this record."))
    }
  }

  const onEdit = async () => {
    const token = readStoredToken()
    if (!token) {
      setFormError("Authentication required. Please log in again.")
      return
    }

    try {
      const payload = toPayload(fields, editValues, { currentUserId, sendCleared: true })
      if (activeSection === "shift-schedules") {
        ensureShiftScheduleDateIsNotPast(payload.schedule_date)
        ensureDayHasShift(payload)
      }
      if (scheduledKind && startsOn) payload.effective_on = startsOn
      const saved = await updateScheduleRow(token, activeSection, editingId, payload) as { scheduled_change?: { effective_on: string } } | null
      setMessage(saved?.scheduled_change
        ? `Scheduled. The new values start on ${formatDisplayDate(saved.scheduled_change.effective_on)}; the current ones stay until then.`
        : "Updated successfully.")
      setFormError(null)
      setEditOpen(false)
      setEditValues(initialFormState)
      setEditingId("")
      await fetchRows()
      router.refresh()
    } catch (errorObject) {
      setFormError(formatLoadError(errorObject, "Could not update this record."))
    }
  }

  const onDelete = async () => {
    const token = readStoredToken()
    if (!token) {
      setFormError("Authentication required. Please log in again.")
      return
    }

    try {
      if (activeSection === "shift-schedules" && clearingAssignedShift) {
        ensureShiftScheduleCanBeRemoved(clearingAssignedShift.date)
        await createScheduleRow(token, activeSection, {
          employee_id: clearingAssignedShift.employeeId,
          schedule_date: clearingAssignedShift.date,
          is_off_day: true,
          ...(currentUserId ? { assigned_by: currentUserId } : {}),
        })
        setMessage("Marked as a day off.")
      } else {
        await deleteScheduleRow(token, activeSection, deletingId)
        setMessage(activeSection === "shift-schedules" ? "Day change removed. The normal schedule applies again." : "Deleted successfully.")
      }
      setFormError(null)
      setDeleteOpen(false)
      setDeletingId("")
      setClearingAssignedShift(null)
      await fetchRows()
      router.refresh()
    } catch (errorObject) {
      setFormError(formatLoadError(errorObject, "Could not delete this record."))
    }
  }

  const renderForm = (
    values: Record<string, string>,
    onChange: React.Dispatch<React.SetStateAction<Record<string, string>>>,
    mode: "create" | "edit"
  ) => {
    const isScheduleCreate = activeSection === "shift-schedules" && mode === "create"
    const usesSingleColumnForm = SINGLE_COLUMN_SCHEDULE_FORMS.has(activeSection)
    const grid = cn("grid items-start gap-4", !usesSingleColumnForm && "md:grid-cols-2")
    const groups = [...new Set(fields.flatMap((field) => field.group ? [field.group] : []))]

    return (
      <div className="space-y-4">
      {mode === "edit" && scheduledKind ? (
        <>
          <PendingScheduledChanges kind={scheduledKind} configurationId={Number(editingId)} />
          {canScheduleChanges ? (
            <Field
              label="Effective from"
              hint={startsOn && startsOn > currentLocalDateKey()
                ? "The current values stay in use until this date. Name, code, location and status can only change today."
                : "Today. Choose a later date to schedule the change."}
            >
              <DatePickerPresets value={startsOn} min={currentLocalDateKey()} onChange={setStartsOn} placeholder="Today" />
            </Field>
          ) : null}
        </>
      ) : null}
      <div className={grid}>
        {isScheduleCreate ? (
          <Field
            className="md:col-span-2"
            label="Who"
          >
            <div className="flex min-h-10 items-center gap-3 border-b border-border pb-3">
              <Switch
                checked={scheduleAssignmentMode === "bulk"}
                label={scheduleAssignmentMode === "bulk" ? "Several employees" : "One employee"}
                onChange={(_event, data) => {
                  const nextMode = data.checked ? "bulk" : "single"
                  setScheduleAssignmentMode(nextMode)
                  onChange((current) => ({
                    ...current,
                    employee_id: nextMode === "bulk" ? "" : current.employee_id,
                    employee_ids: nextMode === "single" ? "" : current.employee_ids,
                  }))
                }}
              />
            </div>
          </Field>
        ) : null}
        {fields.filter((field) => !field.group).map(renderField)}
        {lookupLoading ? (
          <p className={cn("text-xs text-slate-500", !usesSingleColumnForm && "md:col-span-2")}>
            Loading available options…
          </p>
        ) : null}
      </div>
      {groups.map((group) => {
        const grouped = fields.filter((field) => field.group === group)
        const fromPolicy = grouped.filter((field) => field.policyKey)
        const own = fromPolicy.filter((field) => values[field.key]?.trim()).length
        return (
          <details key={group} className="rounded-md border border-border">
            <summary className="cursor-pointer px-3 py-2 text-sm font-medium">
              {group}
              {fromPolicy.length ? (
                <span className="ml-2 font-normal text-muted-foreground">
                  {own ? `${own} different from the policy setting` : "Uses the policy"}
                </span>
              ) : null}
            </summary>
            <div className={cn(grid, "border-t border-border p-3")}>{grouped.map(renderField)}</div>
          </details>
        )
      })}
      </div>
    )

    function renderField(field: FieldConfig) {
          if (
            field.hidden ||
            field.displayOnly ||
            (SHIFT_INTERVAL_COMPUTED_KEYS.has(field.key) && readWorkingIntervalDrafts(values.working_intervals).length > 0) ||
            (field.createOnly && mode !== "create") ||
            (field.editOnly && mode !== "edit") ||
            (isScheduleCreate && field.key === "employee_id" && scheduleAssignmentMode === "bulk") ||
            (isScheduleCreate && field.key === "employee_ids" && scheduleAssignmentMode === "single")
          ) {
            return null
          }

          return (
        <Field
          key={field.key}
          className={!usesSingleColumnForm && (field.type === "textarea" || field.type === "multiselect" || field.type === "working-intervals") ? "md:col-span-2" : undefined}
          label={field.label}
          required={field.required}
          hint={field.policyKey ? policyHint(field, values[field.key] ?? "", () => onChange((current) => ({ ...current, [field.key]: "" }))) : field.helpText}
        >
          <FormField
            field={field}
            value={values[field.key] ?? ""}
            lookups={lookups}
            onChange={(nextValue) =>
              onChange((current) => {
                const nextState: Record<string, string> = {
                  ...current,
                  [field.key]: nextValue,
                }

                if (field.key === "start_time" || field.key === "end_time") {
                  nextState.crosses_midnight = nextState.start_time && nextState.end_time
                    ? String(nextState.end_time.slice(0, 5) <= nextState.start_time.slice(0, 5))
                    : ""
                }

                if (field.key === "name") {
                  const suggestedCode = slugifyScheduleCode(nextValue)
                  const currentCode = current.code?.trim() ?? ""
                  const previousSuggestedCode = slugifyScheduleCode(current.name ?? "")
                  if (suggestedCode && (!currentCode || currentCode === previousSuggestedCode)) {
                    nextState.code = suggestedCode
                  }
                }

                if (field.key === "break_type" && field.autoFillLabelFromOption) {
                  const selectedOption = (field.options ?? []).find((option) => option.value === nextValue)
                  const suggestedName = selectedOption
                    ? `${selectedOption.label.trim()} Break`
                    : ""
                  const currentName = current.name?.trim() ?? ""
                  const currentBreakType = current.break_type?.trim() ?? ""
                  const previousOption = (field.options ?? []).find((option) => option.value === currentBreakType)
                  const previousSuggestedName = previousOption
                    ? `${previousOption.label.trim()} Break`
                    : ""

                  if (suggestedName && (!currentName || currentName === previousSuggestedName)) {
                    nextState.name = suggestedName
                  }
                }

                return nextState
              })
            }
          />
        </Field>
          )
    }
  }

  /** Says what the policy gives while a rule is blank, and offers the way back to it. */
  const policyHint = (field: FieldConfig, value: string, clear: () => void) => {
    const key = field.policyKey ?? ""
    const raw = policy?.[key] ?? policy?.[key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase())]
    const setting = typeof raw === "boolean" ? (raw ? "yes" : "no") : typeof raw === "number" ? formatMinutes(raw) : ""
    if (!value.trim()) return `Uses the policy${setting ? `: ${setting}` : ""}`
    return (
      <>
        Different from the policy.{" "}
        <button type="button" className="font-medium text-primary hover:underline" onClick={clear}>
          Use the policy{setting ? ` (${setting})` : ""}
        </button>
      </>
    )
  }

  const openDetailsDialog = (row: AdminRecord) => {
    setSelectedRow(row)
    setDetailsOpen(true)
  }

  const scheduledKind = activeSection === "shifts" ? "SHIFT" : activeSection === "timetables" ? "WORK_SCHEDULE" : null
  const canScheduleChanges = useCanScheduleChanges(scheduledKind ?? "SHIFT") && scheduledKind !== null

  const [scheduleStatusFilter, setScheduleStatusFilter] = React.useState("")
  React.useEffect(() => {
    setScheduleStatusFilter("")
  }, [activeSection])
  const scheduleBaseRows = enhancedShiftList ? filteredManagementRows : rows
  const readScheduleStatus = (row: AdminRecord) => readStringFromRecord(row, ["status"])
  const scheduleCounters = buildStatusCounters(scheduleBaseRows, readScheduleStatus, { order: [] })
  const scheduleTableRows = scheduleStatusFilter
    ? scheduleBaseRows.filter((row) => normalizeStatusKey(readScheduleStatus(row)) === scheduleStatusFilter)
    : scheduleBaseRows
  const scheduleTableColumns = tableColumns.map((column) =>
    column.key === "status" && !column.render
      ? { ...column, render: (row: AdminRecord) => <AttendanceStatusBadge status={readScheduleStatus(row)} /> }
      : column,
  )
  const headStats: PageStat[] | undefined = enhancedShiftList
    ? [
        { label: "Total", value: rows.length },
        { label: "Active", value: activeStatusCount, tone: "success" as const },
        ...(activeSection === "shifts" ? [{ label: "Night", value: nightShiftCount, tone: "info" as const }] : []),
      ]
    : undefined
  const managementFilterOptions = [
    { value: "ALL", label: "All statuses" },
    { value: "ACTIVE", label: "Active" },
    { value: "INACTIVE", label: "Inactive" },
  ]

  const refreshRows = () => {
    setMessage(null)
    void fetchRows()
  }
  const draftSchedules = activeSection === "timetable-generated-schedules"
    ? rows.filter((row) => readStringFromRecord(row, ["status"]) === "DRAFT")
    : []
  const publishedSchedules = activeSection === "timetable-generated-schedules"
    ? rows.filter((row) => readStringFromRecord(row, ["status"]) === "PUBLISHED")
    : []
  const publishDrafts = () => {
    const token = readStoredToken()
    void Promise.allSettled(draftSchedules.map((row) => publishGeneratedSchedule(token, String(row.id))))
      .then((results) => {
        const published = results.filter((result) => result.status === "fulfilled").length
        const failed = results.length - published
        setMessage(`Published ${published} schedule${published === 1 ? "" : "s"}${failed ? `; ${failed} failed` : ""}.`)
        void fetchRows()
      })
  }
  const unpublishPublished = () => {
    const token = readStoredToken()
    void Promise.allSettled(publishedSchedules.map((row) => unpublishGeneratedSchedule(token, String(row.id))))
      .then((results) => {
        const count = results.filter((result) => result.status === "fulfilled").length
        setMessage(`Unpublished ${count} schedule${count === 1 ? "" : "s"}.`)
        void fetchRows()
      })
  }

  return (
    <PageShell spacing="tight-top">
      <AttendancePageHead
        title={config.title}
        description={config.description}
        icon={CalendarClock20Regular}
        stats={headStats}
        actions={
          <>
            <ScheduleSectionGuide section={activeSection} />
            <Button
              appearance="primary"
              size="small"
              className="!min-h-8"
              type="button"
              icon={<Add16Regular />}
              onClick={() => openCreate()}
              aria-label={`Add ${config.noun}`}
            >
              Add
            </Button>
          </>
        }
      />
      {activeSection === "timetable-generated-schedules" && scheduleCounters.length > 1 ? (
        <AttendanceStatusCounters items={scheduleCounters} value={scheduleStatusFilter} onChange={setScheduleStatusFilter} />
      ) : null}
      {activeSection !== "shift-schedules" ? (
        <PageShellToolbar
          search={enhancedShiftList ? (
            <FluentSearchBox
              size="small"
              className="w-full !max-w-none"
              value={managementSearch}
              onChange={(_event, data) => setManagementSearch(data.value)}
              placeholder={`Search ${config.title.toLowerCase()}`}
              aria-label={`Search ${config.title.toLowerCase()}`}
            />
          ) : undefined}
          filters={enhancedShiftList ? (
            <PageShellField label="Status">
              <FluentSelect
                ariaLabel={`Filter ${config.title.toLowerCase()}`}
                size="small"
                value={managementFilter}
                onChange={(value) => setManagementFilter(value || "ALL")}
                options={managementFilterOptions}
              />
            </PageShellField>
          ) : undefined}
          activeFilters={enhancedShiftList && managementFilter !== "ALL"
            ? [{
                key: "management",
                label: `Status: ${managementFilterOptions.find((option) => option.value === managementFilter)?.label ?? managementFilter}`,
                clear: () => setManagementFilter("ALL"),
              }]
            : []}
          summary={loading && rows.length === 0
            ? "Loading…"
            : scheduleTableRows.length === rows.length
              ? `${rows.length} ${rows.length === 1 ? "record" : "records"}`
              : `${scheduleTableRows.length} of ${rows.length} records`}
          actions={[
            ...(draftSchedules.length
              ? [{ id: "publish", label: `Publish drafts (${draftSchedules.length})`, icon: <CalendarCheckmark16Regular />, onClick: publishDrafts, disabled: loading, showFrom: "wide" as const }]
              : []),
            ...(publishedSchedules.length
              ? [{ id: "unpublish", label: `Unpublish published (${publishedSchedules.length})`, icon: <CalendarCancel16Regular />, onClick: unpublishPublished, disabled: loading, showFrom: "wide" as const }]
              : []),
            ...(canScheduleChanges
              ? [{ id: "scheduled-changes", label: "Scheduled changes", icon: <CalendarClock16Regular />, onClick: () => setChangesOpen(true), showFrom: "wide" as const }]
              : []),
          ]}
          onRefresh={refreshRows}
          refreshing={loading}
        />
      ) : null}
      <AttendanceListError>{error}</AttendanceListError>
      <PageShellBody flush>
      {activeSection === "shift-schedules" ? (
        <ShiftWeeklyScheduler
          version={rosterVersion}
          employees={lookups.employees}
          departments={lookups.departments}
          shifts={lookups.shifts}
          leaveRequests={lookups.leaveRequests}
          loading={lookupLoading}
          onCreate={openCreate}
          onEdit={openEdit}
          onRemove={(id) => {
            setFormError(null)
            setClearingAssignedShift(null)
            setDeletingId(id)
            setDeleteOpen(true)
          }}
          onClearAssigned={(employeeId, date) => {
            setFormError(null)
            setDeletingId("")
            setClearingAssignedShift({ employeeId, date })
            setDeleteOpen(true)
          }}
          onRefresh={refreshRows}
        />
      ) : (
        <ResizableTable
          {...ATTENDANCE_TABLE_PROPS}
          title={config.title}
          data={scheduleTableRows}
          columns={scheduleTableColumns}
          loading={loading}
          itemsPerPage={20}
          storageKey={`schedule-${activeSection}`}
          onRowSelect={(_, row) => {
            if (row) {
              openDetailsDialog(row)
            }
          }}
        />
      )}
      </PageShellBody>

      <RecordDetailsDialog
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
        title={`${config.noun.charAt(0).toUpperCase()}${config.noun.slice(1)} details`}
        row={selectedRow}
        content={<ScheduleDetailsContent section={activeSection} row={selectedRow} lookupMaps={lookupMaps}>
          {detailsOpen && typeof selectedRow?.id === "number" && <ScheduleChildren
            key={`${activeSection}-${selectedRow.id}`}
            section={activeSection}
            row={selectedRow}
            id={selectedRow.id}
            lookups={lookups}
            labels={lookupMaps}
          />}
        </ScheduleDetailsContent>}
        resolveLabel={(key) => prettifyLabel(key)}
        resolveValue={(key, row) => resolveScheduleCellValue(key, row, lookupMaps)}
        footer={selectedRow ? (
          <div className="flex w-full flex-wrap justify-end gap-2">
            <Button
              appearance="secondary"
              icon={<Edit16Regular className="h-3.5 w-3.5" />}
              onClick={() => {
                const rowId = String(resolveRowId(selectedRow, -1))
                setDetailsOpen(false)
                void openEdit(rowId)
              }}
            >
              Edit
            </Button>
            <Button
              appearance="primary"
              className="!bg-red-600 !text-white hover:!bg-red-700"
              icon={<Delete16Regular className="h-3.5 w-3.5" />}
              onClick={() => {
                const rowId = String(resolveRowId(selectedRow, -1))
                setDetailsOpen(false)
                setDeletingId(rowId)
                setDeleteOpen(true)
              }}
            >
              Delete
            </Button>
          </div>
        ) : null}
      />

      <AppDrawer
        open={createOpen}
        onOpenChange={setCreateOpen}
        size={SINGLE_COLUMN_SCHEDULE_FORMS.has(activeSection) ? "sm" : "md"}
        icon={<Add20Regular />}
        title={`Add ${config.noun}`}
        footer={
          <>
            <Button type="button" appearance="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="button" appearance="primary" onClick={() => void onCreate()}>
              Save
            </Button>
          </>
        }
      >
        {renderForm(createValues, setCreateValues, "create")}
      </AppDrawer>

      <AppDrawer
        open={editOpen}
        onOpenChange={setEditOpen}
        size={SINGLE_COLUMN_SCHEDULE_FORMS.has(activeSection) ? "sm" : "md"}
        icon={<Edit20Regular />}
        title={`Edit ${config.noun}`}
        footer={
          <>
            <Button type="button" appearance="secondary" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="button" appearance="primary" onClick={() => void onEdit()}>
              Save
            </Button>
          </>
        }
      >
        {renderForm(editValues, setEditValues, "edit")}
      </AppDrawer>

      <AlertDialog
        open={deleteOpen}
        onOpenChange={(open) => {
          setDeleteOpen(open)
          if (!open) setClearingAssignedShift(null)
        }}
      >
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>{activeSection === "shift-schedules" ? clearingAssignedShift ? "Mark this day off?" : "Remove this day change?" : `Delete this ${config.noun}?`}</AlertDialogTitle>
            <AlertDialogDescription>
              {activeSection === "shift-schedules"
                ? clearingAssignedShift
                  ? "Only this day changes. The person’s normal schedule stays the same."
                  : "The person’s normal schedule applies again on this day."
                : "This cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <Button
              type="button"
              appearance="primary"
              className="min-w-24 !bg-red-600 !text-white hover:!bg-red-700"
              onClick={() => void onDelete()}
            >
              {activeSection === "shift-schedules" ? "Remove" : "Delete"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {changesOpen && scheduledKind ? (
        <ScheduledChangesDrawer kind={scheduledKind} onClose={() => { setChangesOpen(false); void fetchRows() }} />
      ) : null}
    </PageShell>
  )
}
