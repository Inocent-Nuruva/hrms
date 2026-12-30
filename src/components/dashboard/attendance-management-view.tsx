"use client"

/* eslint-disable @next/next/no-img-element -- This view renders authenticated blob selfies and generated QR data URLs. */

import { Input } from "@/components/ui/input"
import * as React from "react"
import Link from "next/link"
import dynamic from "next/dynamic"
import { useRouter } from "next/navigation"
import {
  CircleCheckIcon,
  InfoIcon,
  QrCodeIcon,
} from "lucide-react"
import {
  Add16Regular,
  ArrowSync20Regular,
  Building20Regular,
  Building24Color,
  Calendar20Regular,
  Calendar24Color,
  CalendarPeopleColor,
  CheckmarkCircle16Regular,
  ClockAlarm20Regular,
  Delete16Regular,
  Delete20Regular,
  Desktop20Regular,
  DeviceEq20Regular,
  DismissCircle16Regular,
  Edit16Regular,
  Edit20Color,
  Edit20Regular,
  Add20Regular,
  Location20Regular,
  LocationRipple20Regular,
  Wifi120Regular,
  QrCode20Regular,
  Phone20Regular,
  PhoneKey20Regular,
  Map20Regular,
  ShieldLock20Regular,
  CalendarClock16Regular,
  CalendarLtr20Regular,
  ArrowDownload16Regular,
  Info20Regular,
  LocationRipple24Color,
  ScanType24Color,
  Settings20Regular,
  Settings24Color,
  Wifi24Color,
} from "@fluentui/react-icons"
import { HolidayCatalogDrawer } from "@/components/dashboard/holiday-catalog-drawer"
import {
  Button,
  Badge,
  Field,
  InfoLabel,
  MessageBar,
  MessageBarBody,
  MessageBarTitle,
  TeachingPopover,
  TeachingPopoverBody,
  TeachingPopoverFooter,
  TeachingPopoverHeader,
  TeachingPopoverSurface,
  TeachingPopoverTitle,
  TeachingPopoverTrigger,
} from "@fluentui/react-components"
import { AppDrawer } from "@/components/ui/app-drawer"
import { PendingScheduledChanges, ScheduledChangesDrawer, useCanScheduleChanges } from "@/components/dashboard/scheduled-changes"
import { dateToday } from "@/lib/company-time"
import { PageShell, PageShellBody, PageShellField, PageShellHeader, PageShellTabs, type PageShellTab } from "@/components/dashboard/page-shell"
import { PageShellToolbar, type PageShellActiveFilter } from "@/components/dashboard/page-shell-toolbar"
import { FluentSearchBox } from "@/components/common/fluent-search-box"
import { IconBadge } from "@/components/ui/icon-badge"
import { formatStatusLabel, RecordStatusTag, type RecordTone } from "@/components/dashboard/employee-profile/profile-kit"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  buildFormDraftStorageKey,
  clearPersistedFormState,
  formatAdminValue,
  persistFormState,
  readPersistedFormState,
  readStoredCompanyName,
  RecordDetailsDialog,
} from "@/components/dashboard/admin-view-shared"
import { DatePickerPresets } from "@/components/ui/date-picker-presets"
import { FluentSelect } from "@/components/ui/fluent-select"
import type { AttendanceMapPoint } from "@/components/dashboard/attendance-location-map"
import { AttendanceMobileDeviceRegistrations } from "@/components/dashboard/attendance-mobile-device-registrations"
import { AttendanceRetentionGovernance } from "@/components/dashboard/attendance-retention-governance"
import { AttendanceSyncAlertReadiness } from "@/components/dashboard/attendance-sync-alert-readiness"
import { UmojaLoader } from "@/components/ui/umoja-loader"

const AttendanceLocationMap = dynamic(
  () => import("@/components/dashboard/attendance-location-map").then((module) => module.AttendanceLocationMap),
  { ssr: false, loading: () => <UmojaLoader variant="content" label="Loading location map" className="min-h-64" /> },
)
const AttendanceGeofenceMapEditor = dynamic(
  () => import("@/components/dashboard/attendance-location-map").then((module) => module.AttendanceGeofenceMapEditor),
  { ssr: false, loading: () => <UmojaLoader variant="content" label="Loading geofence map" className="min-h-72" /> },
)
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { ResizableTable } from "@/components/ui/resizable-table"
import {
  ATTENDANCE_TABLE_PROPS,
  AttendanceListError,
  attendanceExportAction,
  AttendancePageHead,
  downloadAttendanceCsv,
  AttendanceStatusBadge,
  AttendanceStatusCounters,
  buildStatusCounters,
  normalizeStatusKey,
} from "@/components/dashboard/attendance-ops-ui"
import { Textarea } from "@/components/ui/textarea"
import { useFluentToastState } from "@/components/ui/use-fluent-toast-state"

import {
  approveAttendanceMobilePunchOverride,
  rejectAttendanceMobilePunchOverride,
  createAttendanceResource,
  deleteAttendanceResourceById,
  activateAttendancePolicy,
  activateAttendanceGeofence,
  activateAttendanceWifiNetwork,
  issueAttendanceCheckpointQrToken,
  deactivateAttendanceGeofence,
  deactivateAttendanceWifiNetwork,
  getAttendanceResourceById,
  getAttendanceMobilePunchSelfie,
  listAttendanceCheckpoints,
  listAttendanceDeviceSyncLogsPage,
  listAttendanceDevices,
  listAttendanceGeofences,
  listAttendanceHolidayGroups,
  listAttendanceHolidays,
  listAttendanceMobilePunchesPage,
  listAttendancePolicies,
  listAttendanceWifiNetworks,
  listBranches,
  listEmployees,
  updateAttendanceResourceById,
  validateAttendanceGeofenceLocation,
  validateAttendanceWifiNetwork,
  type AdminRecord,
  type AttendanceCheckpointQrTokenResponse,
  type AttendanceResourceKey,
} from "@/lib/admin-api"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { canSeeDashboardPage } from "@/lib/forbidden-routes"
import { AttendanceSetupWizard } from "@/components/dashboard/attendance-setup-wizard"
import { AUTH_STORAGE_KEYS } from "@/utils/constants"

const TOKEN_STORAGE_KEY = "hrms.admin.accessToken"

type AttendanceSectionKey = AttendanceResourceKey

type FieldType = "text" | "number" | "boolean" | "select" | "password" | "json" | "date"
type FieldOption = string | { label: string; value: string }

type FieldConfig = {
  key: string
  label: string
  description?: string
  type: FieldType
  required?: boolean
  options?: FieldOption[]
  placeholder?: string
  readOnlyOnEdit?: boolean
  /** Pre-filled create value (string form state). */
  defaultValue?: string
  /** Send null when the input is blank, clearing an optional policy limit. */
  nullable?: boolean
}

/** Full attendance policy schema → POST/PATCH /api/attendance/config/policies */
const ATTENDANCE_POLICY_FIELDS: FieldConfig[] = [
  {
    key: "name",
    label: "Policy Name",
    description: "Name of this attendance policy.",
    type: "text",
    required: true,
    placeholder: "e.g Main Office Policy",
  },
  {
    key: "is_active",
    label: "Policy Is Active",
    description: "Usually leave No and use Activate after review. Only one policy is active per company.",
    type: "boolean",
    defaultValue: "false",
  },
  {
    key: "late_after_minutes",
    label: "Mark Late After (Minutes)",
    description: "Minutes after scheduled start before someone is considered late. A shift that sets its own value overrides this.",
    type: "number",
    placeholder: "e.g 10",
    defaultValue: "10",
  },
  {
    key: "half_day_after_minutes",
    label: "Mark Half Day After (Minutes)",
    description: "Minutes late after which the day counts as half day. A shift that sets its own value overrides this.",
    type: "number",
    placeholder: "e.g 240",
    defaultValue: "240",
  },
  {
    key: "absent_after_minutes",
    label: "Mark Absent After (Minutes)",
    description: "Minutes after the scheduled start and arrival grace before a no-show is marked absent. A shift can override this value.",
    type: "number",
    placeholder: "e.g 480",
    defaultValue: "480",
  },
  {
    key: "no_show_grace_minutes",
    label: "No-Show Grace After Shift (Minutes)",
    description: "Used when Mark Absent After is set to 0. Wait this long after the scheduled end before marking a no-show absent.",
    type: "number",
    defaultValue: "0",
  },
  {
    key: "missing_checkout_grace_minutes",
    label: "Missing Check-Out Grace After Shift (Minutes)",
    description: "Wait this long after the scheduled end before flagging a required check-out as missing. A shift’s explicit check-out window takes precedence.",
    type: "number",
  },
  {
    key: "grace_period_minutes",
    label: "Grace Period (Minutes)",
    description: "Extra minutes allowed before late rules apply. A shift that sets its own value overrides this.",
    type: "number",
    placeholder: "e.g 10",
    defaultValue: "10",
  },
  {
    key: "allow_early_checkin",
    label: "Allow Early Check-In",
    description: "Allow employees to check in before their scheduled shift start.",
    type: "boolean",
    defaultValue: "true",
  },
  {
    key: "allow_late_checkout",
    label: "Allow Late Check-Out",
    description: "Allow employees to check out after the scheduled shift end.",
    type: "boolean",
    defaultValue: "true",
  },
  {
    key: "auto_absent_if_no_checkin",
    label: "Auto-Mark Absent If No Check-In",
    description: "Automatically mark a scheduled employee absent when no check-in is recorded.",
    type: "boolean",
    defaultValue: "true",
  },
  {
    key: "ignore_missing_checkout_if_hours_valid",
    label: "Ignore Missing Check-Out If Hours Are Enough",
    description: "Do not flag a missing check-out when the recorded work duration already satisfies the shift.",
    type: "boolean",
    defaultValue: "true",
  },
  {
    key: "max_missing_punch_allowed",
    label: "Maximum Missing Punches Allowed",
    description: "Maximum missing check-in or check-out punches tolerated before the record needs attention.",
    type: "number",
    placeholder: "e.g 0",
    defaultValue: "0",
  },
  {
    key: "regularization_backdate_days",
    label: "Regularization Backdate Limit (Days)",
    description: "Maximum age of an attendance date employees may regularize. Leave blank for no configured limit.",
    type: "number",
    nullable: true,
    placeholder: "No limit",
  },
  {
    key: "regularization_monthly_request_limit",
    label: "Monthly Regularization Request Limit",
    description: "Maximum submitted requests for attendance dates in the same calendar month. Cancelled submissions still count. Leave blank for no configured limit.",
    type: "number",
    nullable: true,
    placeholder: "No limit",
  },
  {
    key: "regularization_reason_required",
    label: "Require a Reason for Regularization",
    description: "Require a non-empty reason before an attendance correction can be submitted.",
    type: "boolean",
    defaultValue: "false",
  },
  {
    key: "regularization_evidence_required",
    label: "Require Supporting Evidence for Regularization",
    description: "Require at least one private supporting document before an attendance correction can be submitted.",
    type: "boolean",
    defaultValue: "false",
  },
  {
    key: "regularization_eligible_statuses",
    label: "Eligible Attendance Statuses (JSON)",
    description: "Optional JSON array of current attendance statuses allowed for correction. Use null to leave eligibility unrestricted; include NO_SUMMARY to allow dates without a daily summary.",
    type: "json",
    nullable: true,
    placeholder: '["ABSENT", "MISSING_CHECK_IN", "NO_SUMMARY"]',
  },
  {
    key: "rounding_mode",
    label: "Rounding Mode",
    description: "How attendance minutes are rounded.",
    type: "select",
    options: ["NEAREST", "UP", "DOWN"],
    defaultValue: "NEAREST",
  },
  {
    key: "weekend_days",
    label: "Weekend Days",
    description: "Comma-separated day codes, for example SAT,SUN.",
    type: "text",
    placeholder: "e.g SAT,SUN",
    defaultValue: "SAT,SUN",
  },
  {
    key: "auto_mark_weekend_as_off",
    label: "Auto-Mark Weekends As Off Days",
    description: "Automatically classify configured weekend days as off days when no shift overrides them.",
    type: "boolean",
    defaultValue: "true",
  },
  {
    key: "holiday_policy_mode",
    label: "Holiday Policy Mode",
    description: "Choose how public holidays affect attendance and pay calculations.",
    type: "select",
    options: ["OFF", "PAID", "UNPAID", "OPTIONAL"],
    defaultValue: "OFF",
  },
  {
    key: "authentication_modes",
    label: "Allowed Check-In Methods",
    description: "Comma-separated methods employees may use, for example MOBILE_APP,WEB.",
    type: "text",
    placeholder: "e.g MOBILE_APP,WEB",
    defaultValue: "MOBILE_APP,WEB",
  },
  {
    key: "require_geo_fencing",
    label: "Require Geo-Fencing",
    description: "Require mobile attendance punches to occur inside an approved geofence.",
    type: "boolean",
    defaultValue: "false",
  },
  {
    key: "allow_multi_device_login",
    label: "Allow Multiple Device Login",
    description: "Allow the same employee account to remain signed in on more than one device. Attendance punches still require the single approved phone.",
    type: "boolean",
    defaultValue: "false",
  },
  {
    key: "allow_offline_punches",
    label: "Allow Offline Mobile Punches",
    description: "When enabled, encrypted device-queued punches within the age limit are submitted as pending manager-review exceptions. QR checkpoints remain online-only.",
    type: "boolean",
    defaultValue: "false",
  },
  {
    key: "offline_max_age_hours",
    label: "Maximum Offline Punch Age (Hours)",
    description: "Maximum time from device-captured punch to server receipt (1–72 hours). Offline punches are never auto-approved.",
    type: "number",
    defaultValue: "24",
  },
  {
    key: "allow_location_exception_override",
    label: "Allow Manager Review for Location Exceptions",
    description: "When enabled, employees may submit an exception with a reason for manager review when GPS or Wi-Fi validation fails.",
    type: "boolean",
    defaultValue: "false",
  },
  {
    key: "require_selfie_for_check_in",
    label: "Require Selfie for Browser Check-In",
    description: "Require a private selfie for browser attendance. Mobile attendance uses an approved personal phone and biometric prompt.",
    type: "boolean",
    defaultValue: "false",
  },
  {
    key: "require_selfie_for_check_out",
    label: "Require Selfie for Browser Check-Out",
    description: "Require a private selfie for browser attendance. Mobile attendance uses an approved personal phone and biometric prompt.",
    type: "boolean",
    defaultValue: "false",
  },
  {
    key: "auto_calculate_attendance",
    label: "Calculate Attendance Automatically",
    description: "Build scheduled entries and update attendance statuses on each processing run.",
    type: "boolean",
    defaultValue: "true",
  },
  {
    key: "requires_manager_approval_for_overtime",
    label: "Require Manager Approval For Overtime",
    description: "Require a manager to approve overtime before it is finalized.",
    type: "boolean",
    defaultValue: "false",
  },
  {
    key: "overtime_requires_approval",
    label: "Overtime Requires Approval",
    description: "Only count overtime entries that have passed the configured approval flow.",
    type: "boolean",
    defaultValue: "false",
  },
  {
    key: "overtime_auto_calculate",
    label: "Auto-Calculate Overtime",
    description: "Automatically calculate overtime from approved attendance and shift records.",
    type: "boolean",
    defaultValue: "true",
  },
  {
    key: "overtime_start_after_minutes",
    label: "Start Overtime After (Minutes)",
    description: "Minutes beyond the scheduled shift end before overtime starts accumulating.",
    type: "number",
    placeholder: "e.g 0",
    defaultValue: "0",
  },
  {
    key: "max_overtime_minutes_per_day",
    label: "Daily Overtime Limit (Minutes)",
    description: "Maximum overtime minutes that can be counted for one employee in a day; use 0 for no limit. Company-wide ceiling: a shift can only set a lower limit.",
    type: "number",
    placeholder: "e.g 0",
    defaultValue: "0",
  },
  {
    key: "max_overtime_minutes_per_month",
    label: "Monthly Overtime Limit (Minutes)",
    description: "Maximum overtime minutes that can be counted for one employee in a month; use 0 for no limit. Overtime pay rates are set in Payroll → Overtime policies.",
    type: "number",
    placeholder: "e.g 0",
    defaultValue: "0",
  },
]

const EAST_AFRICA_TIMEZONES = [
  "Africa/Dar_es_Salaam",
  "Africa/Nairobi",
  "Africa/Kampala",
  "Africa/Kigali",
  "Africa/Bujumbura",
  "Africa/Juba",
  "Africa/Mogadishu",
  "Africa/Addis_Ababa",
  "Africa/Djibouti",
  "Africa/Asmara",
  "Indian/Antananarivo",
]

const ROUTE_TO_SECTION: Record<string, AttendanceSectionKey> = {
  settings: "settings",
  policies: "policies",
  devices: "devices",
  checkpoints: "checkpoints",
  geofences: "geofences",
  "wifi-networks": "wifi-networks",
  "mobile-punches": "mobile-punches",
  "holiday-groups": "holiday-groups",
  holidays: "holidays",
  "device-sync-logs": "device-sync-logs",
}

const SECTION_FIELDS: Record<AttendanceSectionKey, FieldConfig[]> = {
  // settings + policies both hit POST/GET /api/attendance/config/policies
  settings: ATTENDANCE_POLICY_FIELDS,
  policies: ATTENDANCE_POLICY_FIELDS,
  devices: [
    {
      key: "device_name",
      label: "Device Name",
      description: "Friendly name for the terminal as admins will search for it later.",
      type: "text",
      placeholder: "e.g Main Gate Terminal",
    },
    {
      key: "device_code",
      label: "Device Code",
      description: "Short unique code used to quickly verify the created device record.",
      type: "text",
      placeholder: "e.g DAR-MAIN-01",
    },
    {
      key: "device_serial_number",
      label: "Serial Number",
      description: "Hardware serial number reported by the attendance device.",
      type: "text",
      placeholder: "e.g DS-K1T804AMF-00012345",
    },
    {
      key: "device_model",
      label: "Model",
      description: "Exact model name to make similar terminals easier to distinguish.",
      type: "text",
      placeholder: "e.g DS-K1T804AMF",
    },
    { key: "vendor_name", label: "Vendor Name", type: "text", required: true },
    { key: "ip_address", label: "IP Address", type: "text", required: true },
    { key: "port", label: "Port", type: "number", required: true },
    {
      key: "integration_type",
      label: "Integration Type",
      type: "select",
      required: true,
      options: [{ label: "Hikvision", value: "hikvision" }],
    },
    {
      key: "auth_type",
      label: "Auth Type",
      type: "select",
      required: true,
      options: [{ label: "Digest", value: "digest" }],
    },
    {
      key: "sync_mode",
      label: "Sync Mode",
      description: "Choose how this device exchanges attendance data with the system.",
      type: "select",
      required: true,
      options: ["PULL"],
    },
    { key: "status", label: "Status", type: "select", required: true, options: ["ACTIVE", "INACTIVE", "OFFLINE"] },
    {
      key: "branch_id",
      label: "Branch",
      description: "Select the branch where this attendance device is installed.",
      type: "number",
      required: true,
    },
    { key: "location_description", label: "Location Description", type: "text" },
    {
      key: "protocol",
      label: "Protocol",
      type: "select",
      required: true,
      options: [{ label: "HTTP", value: "http" }, { label: "HTTPS", value: "https" }, { label: "ISAPI (legacy HTTP)", value: "ISAPI" }],
    },
    { key: "api_username", label: "API Username", type: "text", required: true },
    { key: "api_password", label: "API Password", type: "password", required: true },
    {
      key: "timezone",
      label: "Timezone",
      type: "select",
      required: true,
      options: EAST_AFRICA_TIMEZONES,
      description: "Pick the closest East Africa timezone for this device location.",
    },
  ],
  checkpoints: [
    {
      key: "policy_set_id",
      label: "Attendance Policy",
      description: "Pick the attendance policy this checkpoint belongs to. Create and activate the policy first.",
      type: "number",
      required: true,
    },
    {
      key: "name",
      label: "Name",
      description: "Use a simple name staff and admins can recognize, such as Main Gate GPS or Office WiFi Check-In.",
      type: "text",
      required: true,
    },
    {
      key: "type",
      label: "Type",
      description: "Choose Device for machine-based punching, GPS for location-based punching, WiFi for office-network checks, or QR/Manual for special flows.",
      type: "select",
      required: true,
      options: ["DEVICE", "GPS", "WIFI", "QR", "MANUAL"],
    },
    {
      key: "device_id",
      label: "Device",
      description: "Required only when checkpoint type is Device.",
      type: "number",
    },
    {
      key: "geofence_id",
      label: "Geofence",
      description: "Required only when checkpoint type is GPS.",
      type: "number",
    },
    {
      key: "wifi_network_id",
      label: "WiFi Network",
      description: "Required only when checkpoint type is WiFi.",
      type: "number",
    },
    {
      key: "is_required",
      label: "Is Required",
      description: "Choose Yes if employees must satisfy this checkpoint for the punch to be accepted normally.",
      type: "boolean",
    },
    {
      key: "allow_override",
      label: "Allow Override",
      description: "Choose Yes if staff can still request an override reason when this checkpoint fails.",
      type: "boolean",
    },
    {
      key: "max_distance_meters",
      label: "Max Distance (meters)",
      description: "Use this only for GPS checkpoints. It defines how far from the geofence center is still acceptable.",
      type: "number",
    },
    {
      key: "strict_mode",
      label: "Strict Mode",
      description: "Choose Yes if you want this checkpoint enforced more tightly with less tolerance for mismatches.",
      type: "boolean",
    },
    {
      key: "status",
      label: "Status",
      description: "Set Active when this checkpoint is ready to be used in live attendance.",
      type: "select",
      options: ["ACTIVE", "INACTIVE"],
    },
  ],
  geofences: [
    {
      key: "branchId",
      label: "Branch",
      description: "Pick the branch this location belongs to, for example Head Office or Mwanza Branch.",
      type: "number",
    },
    {
      key: "name",
      label: "Name",
      description: "Give this location a simple name your team will recognize, such as Main Office Gate or Warehouse Yard.",
      type: "text",
      required: true,
      placeholder: "e.g Main Office",
    },
    {
      key: "description",
      label: "Description",
      description: "Optional note to explain what this geofence covers or when it should be used.",
      type: "text",
      placeholder: "e.g Staff can check in anywhere within the office compound",
    },
    {
      key: "type",
      label: "Type",
      description: "Choose Circle for one central point and a radius. Choose Polygon if you need to mark an irregular boundary on multiple corners.",
      type: "select",
      options: ["CIRCLE", "POLYGON"],
    },
    {
      key: "latitude",
      label: "Latitude",
      description: "The north/south map position of the location center. Use this together with longitude for circle geofences.",
      type: "number",
      placeholder: "e.g -6.7924",
    },
    {
      key: "longitude",
      label: "Longitude",
      description: "The east/west map position of the location center. Use this together with latitude for circle geofences.",
      type: "number",
      placeholder: "e.g 39.2083",
    },
    {
      key: "radiusMeters",
      label: "Radius Meters",
      description: "How far from the center point someone can be and still count as inside. Example: 100 means 100 meters.",
      type: "number",
      placeholder: "e.g 100",
    },
    {
      key: "allowedAccuracyMeters",
      label: "Allowed Accuracy Meters",
      description: "How much phone GPS error you want to allow. A slightly higher number is safer if staff check in outdoors with weak signal.",
      type: "number",
      placeholder: "e.g 20",
    },
    {
      key: "strictAccuracy",
      label: "Strict Accuracy",
      description: "Choose Yes only if you want the app to reject check-ins when location accuracy is poor.",
      type: "boolean",
    },
    {
      key: "polygonCoordinates",
      label: "Polygon Corner Points",
      description: "Use this only for Polygon type. Enter one corner per line in latitude,longitude format, going around the area boundary in order.",
      type: "text",
      placeholder: "-6.7924,39.2083\n-6.7920,39.2091\n-6.7931,39.2098",
    },
    {
      key: "status",
      label: "Status",
      description: "Set Active when this geofence is ready to be used for attendance. Use Inactive if you are still preparing it.",
      type: "select",
      options: ["ACTIVE", "INACTIVE"],
    },
  ],
  "wifi-networks": [
    { key: "branchId", label: "Branch", type: "number" },
    { key: "name", label: "Name", type: "text", required: true },
    { key: "description", label: "Description", type: "text" },
    { key: "ssid", label: "SSID", type: "text", required: true },
    { key: "bssid", label: "BSSID", type: "text" },
    {
      key: "allowedIpCidrs",
      label: "Allowed IP CIDRs",
      description: "Enter one CIDR block per line, for example office LAN or VPN ranges.",
      type: "text",
      placeholder: "192.168.1.0/24\n10.0.0.0/16",
    },
    {
      key: "securityType",
      label: "Security Type",
      type: "select",
      options: ["OPEN", "WPA", "WPA2", "WPA3", "ENTERPRISE", "UNKNOWN"],
    },
    { key: "requireSsidMatch", label: "Require SSID Match", type: "boolean" },
    { key: "requireBssidMatch", label: "Require BSSID Match", type: "boolean" },
    { key: "requireIpMatch", label: "Require IP Match", type: "boolean" },
    { key: "allowMobileAttendance", label: "Allow Mobile Attendance", type: "boolean" },
    { key: "status", label: "Status", type: "select", options: ["ACTIVE", "INACTIVE"] },
  ],
  "mobile-punches": [
    { key: "employeeId", label: "Employee ID", type: "number" },
    { key: "branchId", label: "Branch ID", type: "number" },
    { key: "punchType", label: "Punch Type", type: "select", options: ["CHECK_IN", "CHECK_OUT"] },
    {
      key: "validationStatus",
      label: "Validation Status",
      type: "select",
      options: ["APPROVED", "REJECTED", "PENDING_OVERRIDE", "OVERRIDE_APPROVED", "OVERRIDE_REJECTED"],
    },
    { key: "dateFrom", label: "Date From", type: "date", placeholder: "YYYY-MM-DD" },
    { key: "dateTo", label: "Date To", type: "date", placeholder: "YYYY-MM-DD" },
  ],
  "holiday-groups": [
    { key: "name", label: "Name", type: "text", required: true },
    { key: "description", label: "Description", type: "text" },
  ],
  holidays: [
    { key: "holiday_group_id", label: "Holiday Group", type: "select", required: true },
    { key: "name", label: "Name", type: "text", required: true },
    { key: "date", label: "Date", type: "date", required: true, placeholder: "YYYY-MM-DD" },
    { key: "type", label: "Type", type: "select", required: true, options: ["PUBLIC", "COMPANY", "RELIGIOUS", "OPTIONAL"] },
    { key: "is_provisional", label: "Date Is Estimated", type: "boolean" },
    { key: "is_paid", label: "Is Paid", type: "boolean" },
    { key: "affects_overtime", label: "Affects Overtime", type: "boolean" },
    { key: "counts_as_working_day", label: "Counts As Working Day", type: "boolean" },
    { key: "branch_id", label: "Branch ID", type: "number" },
  ],
  "device-sync-logs": [
    { key: "device_id", label: "Device ID", type: "number", required: true },
    { key: "sync_type", label: "Sync Type", type: "select", required: true, options: ["MANUAL", "AUTO", "WEBHOOK"] },
    { key: "status", label: "Status", type: "select", required: true, options: ["SUCCESS", "FAILED", "PARTIAL"] },
    { key: "started_at", label: "Started At", type: "text", placeholder: "ISO datetime" },
    { key: "completed_at", label: "Completed At", type: "text", placeholder: "ISO datetime" },
    { key: "records_received", label: "Records Received", type: "number" },
    { key: "records_processed", label: "Records Processed", type: "number" },
    { key: "failed_records", label: "Failed Records", type: "number" },
    { key: "error_message", label: "Error Message", type: "text" },
  ],
}

const READ_ONLY_SECTIONS = new Set<AttendanceSectionKey>([
  "device-sync-logs",
  "mobile-punches",
])

const COMPACT_SINGLE_COLUMN_FORM_SECTIONS = new Set<AttendanceSectionKey>([
  "holiday-groups",
  "holidays",
])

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

/** Rows per page for the paged sections (mobile punches, device sync logs). */
const PAGED_SECTION_SIZE = 50

type MobilePunchTab = "punches" | "map" | "phones" | "retention"

const MOBILE_PUNCH_COLUMN_LABELS: Record<string, string> = {
  employee_name: "Employee",
  attendanceDate: "Date",
  punchType: "Punch",
  validationStatus: "Status",
}
const PAGED_SECTIONS = new Set<AttendanceSectionKey>(["mobile-punches", "device-sync-logs"])

function listRowsForSection(key: AttendanceSectionKey, token: string, page = 1) {
  // Policies: do not send sortBy=created_at (API docs describe User fields; it can empty the list).
  if (key === "settings" || key === "policies") {
    return listAttendancePolicies(token, { page: 1, limit: 100 })
  }

  const params = { page: 1, limit: 50, sortBy: "created_at", sortOrder: "DESC" as const }

  if (key === "devices") return listAttendanceDevices(token, params)
  if (key === "checkpoints") return listAttendanceCheckpoints(token, params)
  if (key === "geofences") return listAttendanceGeofences(token, params)
  if (key === "wifi-networks") return listAttendanceWifiNetworks(token, params)
  // Large, growing logs: one page from the server instead of every page.
  if (key === "mobile-punches") {
    return listAttendanceMobilePunchesPage(token, { ...params, page, limit: PAGED_SECTION_SIZE })
  }
  if (key === "holiday-groups") return listAttendanceHolidayGroups(token, params)
  if (key === "holidays") return listAttendanceHolidays(token, params)
  return listAttendanceDeviceSyncLogsPage(token, { ...params, page, limit: PAGED_SECTION_SIZE })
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

function isAttendanceLocationActive(row: AdminRecord) {
  if (row.is_active === true || row.isActive === true) return true
  const status = readStringFromRecord(row, ["status"])?.toUpperCase()
  return status === "ACTIVE"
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

function buildAttendanceDeviceIdentity(row: AdminRecord, resolveBranchName?: (branchId: number | null) => string) {
  const branchId = readNumberFromRecord(row, ["branch_id", "branchId"])
  const branchName = resolveBranchName ? resolveBranchName(branchId) : null

  return {
    id: readNumberFromRecord(row, ["id", "device_id", "attendance_device_id"]),
    name: readStringFromRecord(row, ["device_name", "deviceName", "name", "title"]),
    code: readStringFromRecord(row, ["device_code", "deviceCode"]),
    serial: readStringFromRecord(row, ["device_serial_number", "deviceSerialNumber", "serial_no"]),
    model: readStringFromRecord(row, ["device_model", "deviceModel", "model"]),
    vendor: readStringFromRecord(row, ["vendor_name", "vendorName"]),
    integrationType: readStringFromRecord(row, ["integration_type", "integrationType"]),
    branchId,
    branchName: branchName && branchName !== "-" ? branchName : null,
    status: readStringFromRecord(row, ["status"]),
    ipAddress: readStringFromRecord(row, ["ip_address"]),
  }
}

function getAttendanceDeviceSearchText(row: AdminRecord, resolveBranchName?: (branchId: number | null) => string) {
  const identity = buildAttendanceDeviceIdentity(row, resolveBranchName)
  return [
    identity.id,
    identity.name,
    identity.code,
    identity.serial,
    identity.model,
    identity.vendor,
    identity.integrationType,
    identity.branchName,
    identity.status,
    identity.ipAddress,
  ]
    .filter((value) => value !== null && value !== undefined)
    .join(" ")
    .toLowerCase()
}

function formatAttendanceError(
  errorObject: unknown,
  section: AttendanceSectionKey,
  fallback: string
) {
  const fallbackMessage =
    errorObject instanceof Error && errorObject.message
      ? errorObject.message
      : fallback

  const status =
    typeof errorObject === "object" &&
    errorObject !== null &&
    "status" in errorObject &&
    typeof (errorObject as { status?: unknown }).status === "number"
      ? (errorObject as { status: number }).status
      : null

  if (
    status === 500 &&
    fallbackMessage.toLowerCase() === "internal server error"
  ) {
    return `Unable to load ${section.replaceAll("-", " ")} right now. The server returned an internal error (500).`
  }

  return fallbackMessage
}

function resolveVisibleColumns(section: AttendanceSectionKey, rows: AdminRecord[]) {
  const preferredBySection: Record<AttendanceSectionKey, string[]> = {
    settings: [
      "name",
      "is_active",
      "isActive",
      "grace_period_minutes",
      "gracePeriodMinutes",
      "late_after_minutes",
      "lateAfterMinutes",
      "auto_calculate_attendance",
      "autoCalculateAttendance",
      "require_geo_fencing",
      "requireGeoFencing",
    ],
    policies: [
      "name",
      "is_active",
      "isActive",
      "grace_period_minutes",
      "gracePeriodMinutes",
      "late_after_minutes",
      "lateAfterMinutes",
      "auto_calculate_attendance",
      "autoCalculateAttendance",
      "require_geo_fencing",
      "requireGeoFencing",
    ],
    devices: ["device_code", "device_serial_number", "device_model", "branch_id", "vendor_name", "integration_type", "status", "connection_health", "ip_address"],
    checkpoints: ["name", "type", "policy_set_id", "status"],
    geofences: ["name", "status", "type", "branchId"],
    "wifi-networks": ["name", "status", "ssid"],
    "mobile-punches": ["employee_name", "attendanceDate", "punchType", "validationStatus"],
    "holiday-groups": ["name", "status", "start_date", "end_date"],
    holidays: ["name", "date", "type", "branch_id"],
    "device-sync-logs": ["status", "records_synced", "created_at", "device_id"],
  }

  const preferred = preferredBySection[section] ?? ["name", "status", "type", "created_at"]
  const keySet = new Set<string>()
  rows.forEach((row) => Object.keys(row).forEach((key) => keySet.add(key)))
  if (section === "mobile-punches") {
    return preferred
  }
  // Prefer snake_case labels when both camelCase and snake_case exist.
  const ordered = preferred.filter((key) => keySet.has(key))
  const seenNormalized = new Set(
    ordered.map((key) => key.replace(/([A-Z])/g, "_$1").toLowerCase().replace(/^_/, ""))
  )
  const extras = Array.from(keySet)
    .filter((key) => {
      if (ordered.includes(key)) return false
      const normalized = key.replace(/([A-Z])/g, "_$1").toLowerCase().replace(/^_/, "")
      if (seenNormalized.has(normalized)) return false
      seenNormalized.add(normalized)
      return true
    })
    .sort((a, b) => a.localeCompare(b))
  // Always keep at least the preferred policy columns so an empty first paint
  // still has a stable table header before rows arrive.
  if (ordered.length === 0 && rows.length === 0 && (section === "policies" || section === "settings")) {
    return ["name", "is_active", "grace_period_minutes", "late_after_minutes"]
  }
  return [...ordered, ...extras].slice(0, Math.max(ordered.length, 6))
}

export function DeviceConfigurationDrawer({
  device, deviceId, onClose, onSaved,
}: {
  device: AdminRecord
  deviceId: string
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const fields = SECTION_FIELDS.devices
  const [values, setValues] = React.useState(() => buildEditState(fields, device))
  const [branches, setBranches] = React.useState<AdminRecord[]>([])
  const [branchesLoading, setBranchesLoading] = React.useState(true)
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState("")
  React.useEffect(() => {
    let current = true
    const token = readStoredToken()
    if (!token) return
    void listBranches(token, { page: 1, limit: 100 })
      .then((result) => { if (current) setBranches(result.rows) })
      .catch(() => { if (current) setError("Could not load branches. The current branch can still be kept.") })
      .finally(() => { if (current) setBranchesLoading(false) })
    return () => { current = false }
  }, [])

  async function save() {
    const token = readStoredToken()
    if (!token) { setError("Please sign in again."); return }
    setSaving(true)
    setError("")
    try {
      const original = buildEditState(fields, device)
      const changed = fields.filter((field) => values[field.key] !== original[field.key])
      if (changed.length === 0) { onClose(); return }
      const payload = toPayload(changed, values, true)
      for (const key of ["device_name", "device_code", "device_serial_number", "device_model", "location_description"]) {
        if (changed.some((field) => field.key === key) && !values[key].trim()) payload[key] = ""
      }
      const result = await updateAttendanceResourceById(token, "devices", deviceId, payload) as AdminRecord | null
      onSaved(["OFFLINE", "AUTHENTICATION_FAILED"].includes(String(result?.connection_health))
        ? "Settings saved. The device connection could not be verified."
        : "Device settings saved.")
    } catch (errorObject) {
      setError(errorObject instanceof Error ? errorObject.message : "Could not save device settings.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <AppDrawer
      open
      onOpenChange={(open) => { if (!open && !saving) onClose() }}
      title="Edit device settings"
      description="Update this device’s identity, network and communication settings."
      busy={saving}
      footer={<><Button appearance="secondary" disabled={saving} onClick={onClose}>Cancel</Button><Button appearance="primary" disabled={saving} onClick={() => void save()}>{saving ? "Saving…" : "Save settings"}</Button></>}
    >
      {error ? <p role="alert" className="mb-4 text-sm text-destructive">{error}</p> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map((field) => (
          <Field key={field.key} label={field.label} hint={field.type === "password" ? "Leave blank to keep the current password." : field.description}>
            <FieldInput
              field={field}
              value={values[field.key]}
              branches={branches}
              branchesLoading={branchesLoading}
              disabled={saving}
              onChange={(value) => setValues((current) => ({ ...current, [field.key]: value }))}
            />
          </Field>
        ))}
      </div>
    </AppDrawer>
  )
}

const DEVICE_COLUMN_LABELS: Record<string, string> = {
  device_name: "Device",
  device_code: "Code",
  device_serial_number: "Serial number",
  device_model: "Model",
  branch_id: "Branch",
  vendor_name: "Vendor",
  integration_type: "Integration",
  status: "Status",
  connection_health: "Connection",
  ip_address: "IP address",
}

const DEVICE_COLUMN_WIDTHS: Record<string, number> = {
  device_name: 240,
  status: 110,
  connection_health: 140,
  ip_address: 130,
}

function deviceConnectionTone(value: string): RecordTone {
  const key = value.toUpperCase()
  if (key === "ONLINE") return "success"
  if (key === "OFFLINE" || key === "AUTHENTICATION_FAILED") return "danger"
  return "neutral"
}

function getAttendanceDeviceLink(row: AdminRecord) {
  const deviceId = readNumberFromRecord(row, ["device_id", "deviceId", "attendance_device_id", "id"])
  if (deviceId === null) {
    return null
  }

  const deviceLabel =
    readStringFromRecord(row, ["device_name", "deviceName", "device_code", "device_serial_number", "vendor_name", "name"]) ??
    `Device ${deviceId}`

  const ipAddress = readStringFromRecord(row, ["ip_address"])
  const serial = readStringFromRecord(row, ["device_serial_number", "deviceSerialNumber", "serial_no"])
  const detailParts = [`ID ${deviceId}`]
  if (serial) {
    detailParts.push(serial)
  }
  if (ipAddress) {
    detailParts.push(ipAddress)
  }

  return {
    href: `/dashboard/access-control/devices/${deviceId}`,
    label: deviceLabel,
    detail: detailParts.join(" • "),
  }
}

function getSectionFormDescription(section: AttendanceSectionKey) {
  if (section === "geofences") {
    return "Use a geofence to mark where attendance is allowed. Choose Circle for a normal office or shop with one center point. Choose Polygon for a larger or irregular area. For Circle, fill latitude, longitude, and radius. For Polygon, enter one corner point per line and leave radius blank."
  }

  if (section === "wifi-networks") {
    return "Add the office WiFi details employees are allowed to use for attendance. This helps the system confirm that a punch came from an approved network."
  }

  if (section === "checkpoints") {
    return "Create checkpoints after your policies, geofences, and WiFi networks are ready. Choose one checkpoint type and only fill the matching source: Device, GPS geofence, or WiFi network."
  }

  return "Fill the fields and submit."
}

function getSectionSetupGuidance(section: AttendanceSectionKey) {
  if (section === "holidays") {
    return ["Attendance and Leave Management share this calendar. Company-wide holidays apply across branches. Assign a branch for a local holiday. The applicable leave policy determines whether the date counts as leave."]
  }
  if (section === "policies" || section === "settings") {
    return [
      "These rules apply to the active company.",
      "Create a policy first, then use Activate so only one policy is active company-wide.",
      "Timing order must be: Late After ≤ Half Day After ≤ Absent After.",
      "Weekend days use short codes like SAT,SUN. Check-in methods use values like MOBILE_APP,WEB.",
    ]
  }

  if (section === "geofences") {
    return [
      "Recommended order: Policies → Geofences/WiFi → Checkpoints.",
      "Use Circle for normal offices or branches with one center point.",
      "Use Polygon only when the allowed area has an irregular shape with multiple corners.",
      "Mobile punch validation currently works best with Circle geofences.",
    ]
  }

  if (section === "wifi-networks") {
    return [
      "Add office or branch WiFi networks before creating WiFi checkpoints.",
      "Turn on BSSID match only if you want the exact router access point to be enforced.",
      "Turn on IP match only when you have approved network CIDR ranges ready.",
    ]
  }

  if (section === "checkpoints") {
    return [
      "Create checkpoints only after the attendance policy already exists.",
      "Device type needs a device, GPS type needs a geofence, and WiFi type needs a WiFi network.",
      "QR and Manual checkpoints should not be linked to a device, geofence, or WiFi network.",
      "Max distance is only used for GPS checkpoints.",
    ]
  }

  return []
}

function validateAttendancePayload(section: AttendanceSectionKey, payload: AdminRecord) {
  if (section === "policies" || section === "settings") {
    const late = typeof payload.late_after_minutes === "number" ? payload.late_after_minutes : null
    const halfDay =
      typeof payload.half_day_after_minutes === "number" ? payload.half_day_after_minutes : null
    const absent =
      typeof payload.absent_after_minutes === "number" ? payload.absent_after_minutes : null

    if (
      late !== null &&
      halfDay !== null &&
      absent !== null &&
      !(late <= halfDay && halfDay <= absent)
    ) {
      throw new Error(
        "Policy timing must follow this order: Late After <= Half Day After <= Absent After."
      )
    }
  }

  if (section === "geofences") {
    const type = typeof payload.type === "string" ? payload.type : ""

    if (type === "CIRCLE") {
      if (
        typeof payload.latitude !== "number" ||
        typeof payload.longitude !== "number" ||
        typeof payload.radiusMeters !== "number"
      ) {
        throw new Error(
          "Circle geofences require latitude, longitude, and radius meters."
        )
      }

      if (payload.radiusMeters < 5) {
        throw new Error("Circle geofence radius must be at least 5 meters.")
      }

      delete payload.polygonCoordinates
    }

    if (type === "POLYGON") {
      const coordinates = Array.isArray(payload.polygonCoordinates)
        ? payload.polygonCoordinates
        : []

      if (coordinates.length < 3) {
        throw new Error(
          "Polygon geofences need at least 3 corner points."
        )
      }

      delete payload.latitude
      delete payload.longitude
      delete payload.radiusMeters
    }
  }

  if (section === "wifi-networks") {
    if (payload.requireBssidMatch === true && !String(payload.bssid ?? "").trim()) {
      throw new Error("BSSID is required when Require BSSID Match is set to Yes.")
    }

    if (payload.requireIpMatch === true) {
      const cidrs = Array.isArray(payload.allowedIpCidrs) ? payload.allowedIpCidrs : []
      if (!cidrs.length) {
        throw new Error(
          "Add at least one allowed IP CIDR when Require IP Match is set to Yes."
        )
      }
    }
  }

  if (section === "checkpoints") {
    const type = typeof payload.type === "string" ? payload.type : ""
    const hasDevice = typeof payload.device_id === "number"
    const hasGeofence = typeof payload.geofence_id === "number"
    const hasWifi = typeof payload.wifi_network_id === "number"

    if (type === "DEVICE") {
      if (!hasDevice) {
        throw new Error("Device checkpoints require a selected device.")
      }
      delete payload.geofence_id
      delete payload.wifi_network_id
      delete payload.max_distance_meters
    } else if (type === "GPS") {
      if (!hasGeofence) {
        throw new Error("GPS checkpoints require a selected geofence.")
      }
      delete payload.device_id
      delete payload.wifi_network_id
    } else if (type === "WIFI") {
      if (!hasWifi) {
        throw new Error("WiFi checkpoints require a selected WiFi network.")
      }
      delete payload.device_id
      delete payload.geofence_id
      delete payload.max_distance_meters
    } else if (type === "QR" || type === "MANUAL") {
      delete payload.device_id
      delete payload.geofence_id
      delete payload.wifi_network_id
      delete payload.max_distance_meters
    }

    if (type !== "GPS") {
      delete payload.max_distance_meters
    }
  }
}

function buildInitialState(fields: FieldConfig[]) {
  const initial: Record<string, string> = {}
  for (const field of fields) {
    if (field.defaultValue !== undefined) {
      initial[field.key] = field.defaultValue
      continue
    }

    if (field.type === "select" && field.options?.length === 1) {
      const onlyOption = field.options[0]
      initial[field.key] = typeof onlyOption === "string" ? onlyOption : onlyOption.value
      continue
    }

    if (field.type === "boolean") {
      initial[field.key] = "false"
      continue
    }

    initial[field.key] = ""
  }
  return initial
}

function readSafeAttendanceDraft(key: string, initial: Record<string, string>, fields: FieldConfig[]) {
  const values = readPersistedFormState(key, initial)
  for (const field of fields) if (field.type === "password") values[field.key] = ""
  return values
}

function buildEditState(fields: FieldConfig[], row: AdminRecord) {
  const next: Record<string, string> = {}

  for (const field of fields) {
    if (field.type === "password") {
      next[field.key] = ""
      continue
    }
    const value = row[field.key]

    if (value === null || value === undefined) {
      next[field.key] = ""
      continue
    }

    if (field.type === "json") {
      next[field.key] =
        typeof value === "string" ? value : JSON.stringify(value, null, 2)
      continue
    }

    if (field.key === "polygonCoordinates") {
      if (Array.isArray(value)) {
        next[field.key] = value
          .map((entry) => (typeof entry === "string" ? entry.trim() : ""))
          .filter(Boolean)
          .join("\n")
        continue
      }

      if (typeof value === "object" && value !== null) {
        const extracted = Array.isArray((value as { coordinates?: unknown }).coordinates)
          ? ((value as { coordinates: unknown[] }).coordinates
              .map((entry) => (typeof entry === "string" ? entry.trim() : ""))
              .filter(Boolean)
              .join("\n"))
          : ""
        next[field.key] = extracted
        continue
      }
    }

    if (field.key === "allowedIpCidrs" && Array.isArray(value)) {
      next[field.key] = value
        .map((entry) => (typeof entry === "string" ? entry.trim() : ""))
        .filter(Boolean)
        .join("\n")
      continue
    }

    if (typeof value === "boolean") {
      next[field.key] = value ? "true" : "false"
      continue
    }

    if (field.type === "date" && typeof value === "string" && value.trim()) {
      next[field.key] = value.trim().slice(0, 10)
      continue
    }

    next[field.key] = String(value)
  }

  return next
}

function toPayload(fields: FieldConfig[], values: Record<string, string>, editing = false) {
  const payload: AdminRecord = {}
  for (const field of fields) {
    const raw = values[field.key]
    const trimmed = raw.trim()

    if (!trimmed && field.nullable) {
      payload[field.key] = null
      continue
    }

    if (field.required && !trimmed && !(editing && field.type === "password")) {
      throw new Error(`${field.label} is required.`)
    }

    if (!trimmed) {
      continue
    }

    if (field.key === "polygonCoordinates") {
      const coordinates = raw
        .split(/\r?\n/)
        .map((entry) => entry.trim())
        .filter(Boolean)

      if (!coordinates.length) {
        continue
      }

      payload[field.key] = coordinates
      continue
    }

    if (field.key === "allowedIpCidrs") {
      const cidrs = raw
        .split(/\r?\n/)
        .map((entry) => entry.trim())
        .filter(Boolean)

      if (!cidrs.length) {
        continue
      }

      payload[field.key] = cidrs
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

    // Normalize calculation_time to HH:mm:ss for attendance policies API.
    if (field.key === "calculation_time") {
      if (/^\d{2}:\d{2}$/.test(trimmed)) {
        payload[field.key] = `${trimmed}:00`
        continue
      }
    }

    payload[field.key] = trimmed
  }
  return payload
}

function buildAttendanceLookupLabelMaps({
  companyName,
  employees,
  branches,
  policies,
  devices,
  geofences,
  wifiNetworks,
  holidayGroups,
}: {
  companyName: string | null
  employees: AdminRecord[]
  branches: AdminRecord[]
  policies: AdminRecord[]
  devices: AdminRecord[]
  geofences: AdminRecord[]
  wifiNetworks: AdminRecord[]
  holidayGroups: AdminRecord[]
}) {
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
    employee_id: toMap(employees, ["id", "employee_id", "employeeId"], (row, id) => {
      const employeeNo = readStringFromRecord(row, ["employee_no", "employeeNo"])
      const fullName =
        readStringFromRecord(row, ["employee_name", "employeeName", "full_name", "fullName", "display_name", "displayName", "name"]) ??
        [
          readStringFromRecord(row, ["first_name", "firstName", "preferred_name", "preferredName"]),
          readStringFromRecord(row, ["middle_name", "middleName"]),
          readStringFromRecord(row, ["last_name", "lastName"]),
        ]
          .filter(Boolean)
          .join(" ")
          .trim()
      return fullName ? (employeeNo ? `${fullName} (${employeeNo})` : fullName) : `Employee ${id}`
    }),
    employeeId: toMap(employees, ["id", "employee_id", "employeeId"], (row, id) => {
      const employeeNo = readStringFromRecord(row, ["employee_no", "employeeNo"])
      const fullName =
        readStringFromRecord(row, ["employee_name", "employeeName", "full_name", "fullName", "display_name", "displayName", "name"]) ??
        [
          readStringFromRecord(row, ["first_name", "firstName", "preferred_name", "preferredName"]),
          readStringFromRecord(row, ["middle_name", "middleName"]),
          readStringFromRecord(row, ["last_name", "lastName"]),
        ]
          .filter(Boolean)
          .join(" ")
          .trim()
      return fullName ? (employeeNo ? `${fullName} (${employeeNo})` : fullName) : `Employee ${id}`
    }),
    branch_id: toMap(branches, ["id", "branch_id"], (row, id) => {
      return readStringFromRecord(row, ["name", "title", "display_name"]) ?? `Branch ${id}`
    }),
    branchId: toMap(branches, ["id", "branch_id"], (row, id) => {
      return readStringFromRecord(row, ["name", "title", "display_name"]) ?? `Branch ${id}`
    }),
    geofence_id: toMap(geofences, ["id"], (row, id) => {
      return readStringFromRecord(row, ["name"]) ?? `Geofence ${id}`
    }),
    wifi_network_id: toMap(wifiNetworks, ["id", "wifi_network_id"], (row, id) => {
      return readStringFromRecord(row, ["name", "ssid"]) ?? `WiFi ${id}`
    }),
    policy_set_id: toMap(policies, ["id", "policy_set_id"], (row, id) => {
      return readStringFromRecord(row, ["name", "title"]) ?? `Policy ${id}`
    }),
    device_id: toMap(devices, ["id", "device_id", "attendance_device_id"], (row, id) => {
      const name = readStringFromRecord(row, ["device_name", "name", "vendor_name"]) ?? `Device ${id}`
      const code = readStringFromRecord(row, ["device_code", "deviceCode"])
      const serial = readStringFromRecord(row, ["device_serial_number", "deviceSerialNumber", "serial_no"])
      return code ? `${name} (${code})` : serial ? `${name} (${serial})` : name
    }),
    holiday_group_id: toMap(holidayGroups, ["id", "holiday_group_id"], (row, id) => {
      return readStringFromRecord(row, ["name", "title"]) ?? `Holiday Group ${id}`
    }),
  } satisfies Record<string, Map<string, string>>
}

function resolveAttendanceEmployeeName(
  row: AdminRecord,
  lookupMaps: Record<string, Map<string, string>>
) {
  const nameKeys = ["employee_name", "employeeName", "full_name", "fullName", "display_name", "displayName", "name"]
  const directName = readStringFromRecord(row, nameKeys)
  if (directName) return directName

  if (row.employee && typeof row.employee === "object" && !Array.isArray(row.employee)) {
    const employee = row.employee as AdminRecord
    const fullName = readStringFromRecord(employee, nameKeys) ?? [
      readStringFromRecord(employee, ["first_name", "firstName"]),
      readStringFromRecord(employee, ["middle_name", "middleName"]),
      readStringFromRecord(employee, ["last_name", "lastName"]),
    ].filter(Boolean).join(" ")
    if (fullName) return fullName
  }

  const employeeId = row.employeeId ?? row.employee_id
  if (typeof employeeId === "string" || typeof employeeId === "number") {
    return lookupMaps.employeeId?.get(String(employeeId)) ?? lookupMaps.employee_id?.get(String(employeeId))
  }
}

function resolveAttendanceCellValue(
  column: string,
  row: AdminRecord,
  lookupMaps: Record<string, Map<string, string>>
) {
  if (column === "employee_name") {
    const name = resolveAttendanceEmployeeName(row, lookupMaps)
    if (name) return name

    const rawEmployeeId = row.employeeId ?? row.employee_id
    if (typeof rawEmployeeId === "string" || typeof rawEmployeeId === "number") {
      return formatAdminValue(rawEmployeeId)
    }
  }

  const raw = row[column]
  const map = lookupMaps[column]
  if (map && (typeof raw === "string" || typeof raw === "number")) {
    return map.get(String(raw)) ?? formatAdminValue(raw)
  }
  return formatAdminValue(raw)
}

function buildAttendanceDetailTitle(
  section: AttendanceSectionKey,
  row: AdminRecord,
  lookupMaps: Record<string, Map<string, string>>
) {
  const direct =
    readStringFromRecord(row, [
      "name",
      "title",
      "device_name",
      "deviceName",
      "employee_name",
      "employeeName",
      "ssid",
    ]) ||
    (row.employeeId !== undefined ? String(resolveAttendanceCellValue("employee_name", row, lookupMaps)) : null) ||
    (row.device_id !== undefined ? String(resolveAttendanceCellValue("device_id", row, lookupMaps)) : null) ||
    null

  if (direct) {
    return direct
  }

  const id = readNumberFromRecord(row, ["id", "device_id", "attendance_device_id"])
  return `${section.replaceAll("-", " ")}${id !== null ? ` #${id}` : ""}`
}

function buildAttendanceDetailEntries(
  section: AttendanceSectionKey,
  row: AdminRecord,
  lookupMaps: Record<string, Map<string, string>>
) {
  const fields = SECTION_FIELDS[section]
  const seen = new Set<string>()
  const entries: Array<{ label: string; value: string }> = []

  for (const field of fields) {
    seen.add(field.key)
    if (field.type === "password") {
      continue
    }
    const raw = row[field.key]
    if (raw === undefined || raw === null) {
      continue
    }
    const value = String(resolveAttendanceCellValue(field.key, row, lookupMaps))
    if (!value || value === "-") {
      continue
    }
    entries.push({ label: field.label, value })
  }

  for (const key of ["status", "created_at", "updated_at", "description", "error_message", "remarks"]) {
    if (seen.has(key)) continue
    const raw = row[key]
    if (raw === undefined || raw === null) continue
    const value = String(resolveAttendanceCellValue(key, row, lookupMaps))
    if (!value || value === "-") continue
    entries.push({ label: prettifyLabel(key), value })
  }

  return entries
}

const ATTENDANCE_DETAIL_LABELS: Partial<Record<AttendanceSectionKey, string>> = {
  policies: "Policy",
  "holiday-groups": "Holiday group",
  holidays: "Holiday",
  geofences: "Geofence",
  "wifi-networks": "Wi-Fi network",
  checkpoints: "Checkpoint",
}

function formatAttendanceDetailValue(value: string) {
  if (!/^[A-Z][A-Z_\s-]*$/.test(value) || value.length < 3) return value
  if (value === "QR" || value === "GPS" || value === "WI-FI") return value
  return value
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function AttendanceDetailsContent({
  section,
  row,
  lookupMaps,
}: {
  section: AttendanceSectionKey
  row: AdminRecord | null
  lookupMaps: Record<string, Map<string, string>>
}) {
  const punchId = section === "mobile-punches" && row
    ? readNumberFromRecord(row, ["id", "mobile_punch_id", "mobilePunchId"])
    : null
  const [selfieUrl, setSelfieUrl] = React.useState<string | null>(null)
  const [selfieUnavailable, setSelfieUnavailable] = React.useState(false)
  React.useEffect(() => {
    if (punchId === null) {
      setSelfieUrl(null)
      setSelfieUnavailable(false)
      return
    }
    let objectUrl: string | null = null
    let cancelled = false
    const token = readStoredToken()
    if (!token) return
    setSelfieUnavailable(false)
    void getAttendanceMobilePunchSelfie(token, punchId)
      .then((blob) => {
        if (cancelled) return
        objectUrl = URL.createObjectURL(blob)
        setSelfieUrl(objectUrl)
      })
      .catch(() => {
        if (!cancelled) setSelfieUnavailable(true)
      })
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [punchId])

  if (!row) {
    return <p className="text-sm text-muted-foreground">No details are available for this attendance record.</p>
  }

  const entries = buildAttendanceDetailEntries(section, row, lookupMaps)
  const title = buildAttendanceDetailTitle(section, row, lookupMaps)
  const summaryCandidates = [
    row.status !== undefined ? { label: "Status", value: String(resolveAttendanceCellValue("status", row, lookupMaps)) } : null,
    row.employee_name !== undefined || row.employeeId !== undefined || row.employee_id !== undefined
      ? { label: "Employee", value: String(resolveAttendanceCellValue("employee_name", row, lookupMaps)) }
      : null,
    row.branch_id !== undefined || row.branchId !== undefined
      ? {
          label: "Branch",
          value:
            row.branch_id !== undefined
              ? String(resolveAttendanceCellValue("branch_id", row, lookupMaps))
              : String(resolveAttendanceCellValue("branchId", row, lookupMaps)),
        }
      : null,
    row.date !== undefined
      ? { label: "Date", value: String(resolveAttendanceCellValue("date", row, lookupMaps)) }
      : row.attendanceDate !== undefined
        ? { label: "Attendance Date", value: String(resolveAttendanceCellValue("attendanceDate", row, lookupMaps)) }
        : null,
    row.device_id !== undefined
      ? { label: "Device", value: String(resolveAttendanceCellValue("device_id", row, lookupMaps)) }
      : null,
    row.type !== undefined ? { label: "Type", value: String(resolveAttendanceCellValue("type", row, lookupMaps)) } : null,
  ].filter((entry): entry is { label: string; value: string } => Boolean(entry && entry.value && entry.value !== "-"))
  const summaryLabels = new Set(summaryCandidates.map((entry) => entry.label))
  const detailEntries = entries.filter((entry) => !summaryLabels.has(entry.label))
  const punchLatitude = section === "mobile-punches" ? readNumberFromRecord(row, ["latitude"]) : null
  const punchLongitude = section === "mobile-punches" ? readNumberFromRecord(row, ["longitude"]) : null
  const sectionLabel = ATTENDANCE_DETAIL_LABELS[section] ?? section.replaceAll("-", " ")
  const isSetupRecord = Boolean(ATTENDANCE_DETAIL_LABELS[section])
  const badgeEntry = summaryCandidates.find((entry) => entry.label === "Status") ??
    summaryCandidates.find((entry) => entry.label === "Type")
  const timestampLabels = new Set(["Created At", "Updated At"])
  const hiddenLabels = new Set(["Name", "Status", "Type"])
  const seenLabels = new Set<string>()
  const readableEntries = [...summaryCandidates, ...detailEntries]
    .filter((entry) => {
      if (hiddenLabels.has(entry.label) || timestampLabels.has(entry.label) || seenLabels.has(entry.label)) return false
      seenLabels.add(entry.label)
      return true
    })
    .map((entry) => ({ ...entry, value: formatAttendanceDetailValue(entry.value) }))
  const activityEntries = detailEntries
    .filter((entry) => timestampLabels.has(entry.label))
    .map((entry) => ({ ...entry, value: formatAttendanceDetailValue(entry.value) }))
  const detailIcon = (label: string) => {
    const normalized = label.toLowerCase()
    if (normalized.includes("date") || normalized.includes("created") || normalized.includes("updated")) {
      return <Calendar20Regular />
    }
    if (normalized.includes("company") || normalized.includes("branch") || normalized.includes("group")) {
      return <Building20Regular />
    }
    if (normalized.includes("device") || normalized.includes("network") || normalized.includes("ssid")) {
      return <Desktop20Regular />
    }
    return <Settings20Regular />
  }
  const heroIcon = section === "holidays"
    ? <Calendar24Color className="size-6" />
    : section === "holiday-groups"
      ? <CalendarPeopleColor className="size-6" />
      : section === "wifi-networks"
        ? <Wifi24Color className="size-6" />
        : section === "geofences"
          ? <LocationRipple24Color className="size-6" />
          : section === "checkpoints"
            ? <ScanType24Color className="size-6" />
            : section === "policies"
              ? <Settings24Color className="size-6" />
              : <Building24Color className="size-6" />

  return (
    <div className={section === "holidays" ? "space-y-3 pr-1" : "space-y-5 pr-1"}>
      <div className={section === "holidays" ? "flex flex-wrap items-start justify-between gap-3 border-b border-border/70 pb-3" : "flex flex-wrap items-start justify-between gap-4 border-b border-border/70 pb-4"}>
        <div className="flex min-w-0 items-start gap-3">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-muted/50 ring-1 ring-border/60">
            {heroIcon}
          </span>
          <div className="min-w-0">
            <h3 className={section === "holidays" ? "text-base font-semibold text-foreground" : "text-lg font-semibold text-foreground"}>{title}</h3>
            <p className={section === "holidays" ? "mt-0.5 text-xs text-muted-foreground" : "mt-0.5 text-sm text-muted-foreground"}>
              {isSetupRecord ? `${sectionLabel} configuration` : `Attendance ${sectionLabel} record`}
            </p>
          </div>
        </div>
        {badgeEntry ? (
          <span className="inline-flex items-center rounded-full border border-primary/25 bg-primary/5 px-2.5 py-1 text-xs font-semibold text-primary">
            {formatAttendanceDetailValue(badgeEntry.value)}
          </span>
        ) : null}
      </div>

      {readableEntries.length > 0 ? (
        <section>
          <h4 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            {sectionLabel} details
          </h4>
          <div className={section === "holidays" ? "mt-2 grid gap-x-4 gap-y-2 sm:grid-cols-2" : "mt-3 grid gap-x-8 gap-y-4 sm:grid-cols-2"}>
            {readableEntries.map((entry) => {
              const isBoolean = entry.value === "Yes" || entry.value === "No"
              return (
                <div key={`${entry.label}-${entry.value}`} className="flex min-w-0 items-start gap-2.5">
                  <span className="mt-0.5 text-primary">{detailIcon(entry.label)}</span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-muted-foreground">{entry.label}</p>
                    {isBoolean ? (
                      <span className={`mt-1 inline-flex items-center gap-1.5 text-sm font-semibold ${entry.value === "Yes" ? "text-emerald-700 dark:text-emerald-300" : "text-muted-foreground"}`}>
                        {entry.value === "Yes" ? <CheckmarkCircle16Regular /> : <DismissCircle16Regular />}
                        {entry.value}
                      </span>
                    ) : (
                      <p className="mt-0.5 break-words text-sm font-medium text-foreground">{entry.value}</p>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      ) : null}

      {punchLatitude !== null && punchLongitude !== null ? (
        <section className="grid gap-2">
          <h3 className="text-sm font-semibold">Punch location</h3>
          <AttendanceLocationMap
            center={{ latitude: punchLatitude, longitude: punchLongitude } satisfies AttendanceMapPoint}
            markers={[{ latitude: punchLatitude, longitude: punchLongitude }]}
            height={250}
          />
        </section>
      ) : null}

      {section === "mobile-punches" ? (
        <section className="grid gap-2">
          <h3 className="text-sm font-semibold">Attendance selfie</h3>
          {selfieUrl ? (
            <img src={selfieUrl} alt="Private attendance selfie for this punch" className="max-h-80 w-fit rounded-lg border border-border object-contain" />
          ) : selfieUnavailable ? (
            <p className="text-sm text-muted-foreground">No selfie is attached to this punch.</p>
          ) : (
            <p className="text-sm text-muted-foreground">Loading private selfie…</p>
          )}
        </section>
      ) : null}

      {activityEntries.length > 0 ? (
        <section className={section === "holidays" ? "border-t border-border/70 pt-3" : "border-t border-border/70 pt-4"}>
          <h4 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Record activity</h4>
          <div className={section === "holidays" ? "mt-2 grid gap-2 sm:grid-cols-2" : "mt-3 grid gap-4 sm:grid-cols-2"}>
            {activityEntries.map((entry) => (
              <div key={`${entry.label}-${entry.value}`} className="flex min-w-0 items-start gap-2.5">
                <span className="mt-0.5 text-primary"><ClockAlarm20Regular /></span>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-muted-foreground">{entry.label}</p>
                  <p className="mt-0.5 break-words text-sm font-medium text-foreground">{entry.value}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : readableEntries.length === 0 ? (
        <p className="text-sm text-muted-foreground">No readable details are available for this record.</p>
      ) : null}
    </div>
  )
}

function isAttendanceDateLikeColumn(column: string) {
  const normalized = column.trim().toLowerCase()
  return (
    normalized.includes("date") ||
    normalized.includes("time") ||
    normalized.includes("_at") ||
    normalized.endsWith("at")
  )
}

function isFieldDisabled(
  section: AttendanceSectionKey,
  fieldKey: string,
  values: Record<string, string>
) {
  if (section === "geofences") {
    const type = values.type ?? ""

    if (fieldKey === "polygonCoordinates") {
      return type !== "POLYGON"
    }

    if (fieldKey === "latitude" || fieldKey === "longitude" || fieldKey === "radiusMeters") {
      return type === "POLYGON"
    }
  }

  return false
}

function FieldInput({
  field,
  value,
  onChange,
  branches = [],
  policies = [],
  devices = [],
  geofences = [],
  wifiNetworks = [],
  holidayGroups = [],
  branchesLoading = false,
  policiesLoading = false,
  devicesLoading = false,
  geofencesLoading = false,
  wifiNetworksLoading = false,
  holidayGroupsLoading = false,
  disabled = false,
}: {
  field: FieldConfig
  value: string
  onChange: (next: string) => void
  branches?: AdminRecord[]
  policies?: AdminRecord[]
  devices?: AdminRecord[]
  geofences?: AdminRecord[]
  wifiNetworks?: AdminRecord[]
  holidayGroups?: AdminRecord[]
  branchesLoading?: boolean
  policiesLoading?: boolean
  devicesLoading?: boolean
  geofencesLoading?: boolean
  wifiNetworksLoading?: boolean
  holidayGroupsLoading?: boolean
  disabled?: boolean
}) {
  if (field.key === "branch_id" || field.key === "branchId") {
    const branchPlaceholder = branchesLoading ? "Loading branches..." : "Select branch"
    return (
      <FluentSelect
        ariaLabel={field.label}
        className="w-full"
        value={value}
        disabled={disabled}
        placeholder={branchPlaceholder}
        onChange={onChange}
        options={[
          { value: "", label: branchPlaceholder },
          ...branches.flatMap((branch) => {
            const id = readNumberFromRecord(branch, ["id", "branch_id"])
            if (id === null) {
              return []
            }
            return [{
              value: String(id),
              label: readStringFromRecord(branch, ["name", "title", "display_name"]) ?? `Branch ${id}`,
            }]
          }),
        ]}
      />
    )
  }

  if (field.key === "geofence_id") {
    const geofencePlaceholder = geofencesLoading ? "Loading geofences..." : "Select geofence"
    return (
      <FluentSelect
        ariaLabel={field.label}
        className="w-full"
        value={value}
        disabled={disabled}
        placeholder={geofencePlaceholder}
        onChange={onChange}
        options={[
          { value: "", label: geofencePlaceholder },
          ...geofences.flatMap((geofence) => {
            const id = readNumberFromRecord(geofence, ["id"])
            if (id === null) {
              return []
            }
            const name =
              readStringFromRecord(geofence, ["name"]) ?? `Geofence ${id}`
            const type = readStringFromRecord(geofence, ["type"])
            return [{
              value: String(id),
              label: type ? `${name} (${type})` : name,
            }]
          }),
        ]}
      />
    )
  }

  if (field.key === "wifi_network_id") {
    const wifiNetworkPlaceholder = wifiNetworksLoading ? "Loading WiFi networks..." : "Select WiFi network"
    return (
      <FluentSelect
        ariaLabel={field.label}
        className="w-full"
        value={value}
        disabled={disabled}
        placeholder={wifiNetworkPlaceholder}
        onChange={onChange}
        options={[
          { value: "", label: wifiNetworkPlaceholder },
          ...wifiNetworks.flatMap((network) => {
            const id = readNumberFromRecord(network, ["id", "wifi_network_id"])
            if (id === null) {
              return []
            }
            const ssid = readStringFromRecord(network, ["ssid"])
            const name = readStringFromRecord(network, ["name"]) ?? ssid ?? `WiFi ${id}`
            const bssid = readStringFromRecord(network, ["bssid"])
            return [{
              value: String(id),
              label: bssid ? `${name} (${bssid})` : name,
            }]
          }),
        ]}
      />
    )
  }

  if (field.key === "holiday_group_id") {
    const holidayGroupPlaceholder = holidayGroupsLoading ? "Loading holiday groups..." : "Select holiday group"
    return (
      <FluentSelect
        ariaLabel={field.label}
        className="w-full"
        value={value}
        disabled={disabled}
        placeholder={holidayGroupPlaceholder}
        onChange={onChange}
        options={[
          { value: "", label: holidayGroupPlaceholder },
          ...holidayGroups.flatMap((group) => {
            const id = readNumberFromRecord(group, ["id", "holiday_group_id"])
            if (id === null) {
              return []
            }
            const name = readStringFromRecord(group, ["name", "title"]) ?? `Holiday Group ${id}`
            return [{ value: String(id), label: name }]
          }),
        ]}
      />
    )
  }

  if (field.key === "policy_set_id") {
    const policyPlaceholder = policiesLoading ? "Loading attendance policies..." : "Select attendance policy"
    return (
      <FluentSelect
        ariaLabel={field.label}
        className="w-full"
        value={value}
        disabled={disabled}
        placeholder={policyPlaceholder}
        onChange={onChange}
        options={[
          { value: "", label: policyPlaceholder },
          ...policies.flatMap((policy) => {
            const id = readNumberFromRecord(policy, ["id", "policy_set_id"])
            if (id === null) {
              return []
            }
            const name = readStringFromRecord(policy, ["name", "title"]) ?? `Policy ${id}`
            const status = readStringFromRecord(policy, ["status"])
            return [{
              value: String(id),
              label: status ? `${name} (${status})` : name,
            }]
          }),
        ]}
      />
    )
  }

  if (field.key === "device_id") {
    const devicePlaceholder = devicesLoading ? "Loading devices..." : "Select device"
    return (
      <FluentSelect
        ariaLabel={field.label}
        className="w-full"
        value={value}
        disabled={disabled}
        placeholder={devicePlaceholder}
        onChange={onChange}
        options={[
          { value: "", label: devicePlaceholder },
          ...devices.flatMap((device) => {
            const id = readNumberFromRecord(device, ["id", "device_id", "attendance_device_id"])
            if (id === null) {
              return []
            }
            const name =
              readStringFromRecord(device, ["device_name", "name", "vendor_name"]) ?? `Device ${id}`
            const code = readStringFromRecord(device, ["device_code", "deviceCode"])
            const serial = readStringFromRecord(device, ["device_serial_number", "deviceSerialNumber", "serial_no"])
            return [{
              value: String(id),
              label: code ? `${name} (${code})` : serial ? `${name} (${serial})` : name,
            }]
          }),
        ]}
      />
    )
  }

  if (field.key === "wifi_ssid") {
    const wifiSsidPlaceholder = wifiNetworksLoading ? "Loading WiFi networks..." : "Select WiFi network"
    return (
      <FluentSelect
        ariaLabel={field.label}
        className="w-full"
        value={value}
        disabled={disabled}
        placeholder={wifiSsidPlaceholder}
        onChange={onChange}
        options={[
          { value: "", label: wifiSsidPlaceholder },
          ...wifiNetworks.flatMap((network) => {
            const ssid = readStringFromRecord(network, ["ssid"])
            if (!ssid) {
              return []
            }
            const name =
              readStringFromRecord(network, ["name"]) ?? ssid
            const bssid = readStringFromRecord(network, ["bssid"])
            return [{
              value: ssid,
              label: bssid ? `${name} (${ssid} • ${bssid})` : `${name} (${ssid})`,
            }]
          }),
        ]}
      />
    )
  }

  if (field.type === "select") {
    const selectPlaceholder = `Select ${field.label}`
    return (
      <FluentSelect
        ariaLabel={field.label}
        className="w-full"
        value={value}
        disabled={disabled}
        placeholder={selectPlaceholder}
        onChange={onChange}
        options={[
          { value: "", label: selectPlaceholder },
          ...(field.options ?? []).map((option) =>
            typeof option === "string" ? { label: option, value: option } : option
          ),
        ]}
      />
    )
  }

  if (field.type === "boolean") {
    const booleanPlaceholder = `Select ${field.label}`
    return (
      <FluentSelect
        ariaLabel={field.label}
        className="w-full"
        value={value}
        disabled={disabled}
        placeholder={booleanPlaceholder}
        onChange={onChange}
        options={[
          { value: "", label: booleanPlaceholder },
          { value: "true", label: "Yes" },
          { value: "false", label: "No" },
        ]}
      />
    )
  }

  if (field.type === "json") {
    return (
      <Textarea
        className={`min-h-16 w-full rounded-md border p-2 font-mono text-xs ${
          disabled
            ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
            : "border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-400"
        }`}
        value={value}
        disabled={disabled}
        placeholder={field.placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    )
  }

  if (field.type === "date") {
    return (
      <DatePickerPresets
        value={value}
        onChange={onChange}
        placeholder={field.placeholder || `Select ${field.label}`}
      />
    )
  }

  if (field.key === "allowedIpCidrs") {
    return (
      <Textarea
        className={`min-h-24 w-full rounded-md border p-3 font-mono text-sm leading-6 ${
          disabled
            ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
            : "border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-400"
        }`}
        value={value}
        disabled={disabled}
        readOnly={disabled}
        placeholder={field.placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    )
  }

  if (field.key === "polygonCoordinates") {
    return (
      <Textarea
        className={`min-h-24 w-full rounded-md border p-3 font-mono text-sm leading-6 ${
          disabled
            ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
            : "border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-400"
        }`}
        value={value}
        disabled={disabled}
        readOnly={disabled}
        placeholder={field.placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    )
  }

  return (
    <Input
      appearance="outline"
      className="w-full"
      type={field.type === "number" ? "number" : field.type === "password" ? "password" : "text"}
      value={value}
      disabled={disabled}
      readOnly={disabled}
      placeholder={field.placeholder}
      onChange={(_event, data) => onChange(data.value)}
    />
  )
}

function FieldLabel({ field }: { field: FieldConfig }) {
  return (
    <InfoLabel
      className="text-xs font-medium uppercase text-slate-600 dark:text-slate-100"
      info={field.description}
      required={field.required}
      size="small"
    >
      {field.label}
    </InfoLabel>
  )
}

function shouldShowField(
  section: AttendanceSectionKey,
  fieldKey: string,
  values: Record<string, string>
) {
  if (section !== "checkpoints") {
    return true
  }

  const type = values.type ?? ""

  if (fieldKey === "device_id") {
    return type === "DEVICE"
  }

  if (fieldKey === "geofence_id") {
    return type === "GPS"
  }

  if (fieldKey === "wifi_network_id") {
    return type === "WIFI"
  }

  if (fieldKey === "max_distance_meters") {
    return type === "GPS"
  }

  return true
}

export function AttendanceManagementView({ section }: { section: string }) {
  const actor = useDashboardActor()
  const router = useRouter()
  const activeSection = ROUTE_TO_SECTION[section] ?? "settings"
  const isDevicesSection = activeSection === "devices"
  const isDeviceSyncLogsSection = activeSection === "device-sync-logs"
  const isMobilePunchesSection = activeSection === "mobile-punches"
  const usesCompactSingleColumnForm = COMPACT_SINGLE_COLUMN_FORM_SECTIONS.has(activeSection)
  const canOpenAccessControlDevices =
    actor.ready &&
    canSeeDashboardPage(
      "/dashboard/access-control/devices",
      actor.permissionLabels,
      actor.accessMode
    )
  const isReadOnlySection = READ_ONLY_SECTIONS.has(activeSection)
  const canReadMobilePunches = canPerformPermission(actor.permissionLabels, {
    permissions: ["attendance_mobile_punches:read"],
    mode: "any",
  })
  const canReleaseMobileDevices = canPerformPermission(actor.permissionLabels, {
    permissions: ["attendance_mobile_punches:update"],
    mode: "any",
  })
  const canManageAttendanceRetention = canPerformPermission(actor.permissionLabels, {
    permissions: ["attendance_processing:update"],
    mode: "any",
  })
  const canReviewAttendancePurge = canPerformPermission(actor.permissionLabels, {
    permissions: ["attendance_processing:execute"],
    mode: "any",
  })
  const canReadAttendanceRetention = canPerformPermission(actor.permissionLabels, {
    permissions: ["attendance_processing:read"],
    mode: "any",
  })
  const canReadFieldLocations = canPerformPermission(actor.permissionLabels, {
    permissions: ["field_locations:read"],
    mode: "any",
  })
  const canTestAttendanceSyncAlerts = canPerformPermission(actor.permissionLabels, {
    permissions: ["access_control_sync:execute"],
    mode: "any",
  })
  const canReadAttendanceSyncAlerts = canPerformPermission(actor.permissionLabels, {
    permissions: ["attendance_device_sync_logs:read"],
    mode: "any",
  })
  const attendanceWritePrefix: Record<string, string> = {
    policies: "attendance_policies",
    settings: "attendance_policies",
    devices: "attendance_devices",
    checkpoints: "attendance_checkpoints",
    geofences: "attendance_geofences",
    "wifi-networks": "attendance_wifi_networks",
    "holiday-groups": "attendance_holiday_groups",
    holidays: "attendance_holidays",
  }
  const writePrefix = attendanceWritePrefix[activeSection]
  const canMutateSection =
    Boolean(writePrefix) &&
    canPerformPermission(actor.permissionLabels, {
      permissions: [`${writePrefix}:create`, `${writePrefix}:update`, `${writePrefix}:delete`],
      mode: "any",
    })
  const [rows, setRows] = React.useState<AdminRecord[]>([])
  const [sectionPage, setSectionPage] = React.useState(1)
  const [sectionTotal, setSectionTotal] = React.useState<number | null>(null)
  const [sectionTotalPages, setSectionTotalPages] = React.useState<number | null>(null)
  React.useEffect(() => {
    setSectionPage(1)
  }, [activeSection])
  const [branches, setBranches] = React.useState<AdminRecord[]>([])
  const [employees, setEmployees] = React.useState<AdminRecord[]>([])
  const [policies, setPolicies] = React.useState<AdminRecord[]>([])
  const [devices, setDevices] = React.useState<AdminRecord[]>([])
  const [geofences, setGeofences] = React.useState<AdminRecord[]>([])
  const [wifiNetworks, setWifiNetworks] = React.useState<AdminRecord[]>([])
  const [holidayGroups, setHolidayGroups] = React.useState<AdminRecord[]>([])
  const [branchesLoading, setBranchesLoading] = React.useState(false)
  const [policiesLoading, setPoliciesLoading] = React.useState(false)
  const [devicesLoading, setDevicesLoading] = React.useState(false)
  const [geofencesLoading, setGeofencesLoading] = React.useState(false)
  const [wifiNetworksLoading, setWifiNetworksLoading] = React.useState(false)
  const [holidayGroupsLoading, setHolidayGroupsLoading] = React.useState(false)
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [formError, setFormError] = React.useState<string | null>(null)
  const [message, setMessage] = React.useState<string | null>(null)

  useFluentToastState(message, setMessage, "success")

  const fields = React.useMemo(() => SECTION_FIELDS[activeSection], [activeSection])
  const initialCreateState = React.useMemo(() => buildInitialState(fields), [fields])
  const createDraftKey = React.useMemo(
    () => buildFormDraftStorageKey(`attendance:${activeSection}:create`),
    [activeSection]
  )
  const [createValues, setCreateValues] = React.useState<Record<string, string>>(() =>
    readSafeAttendanceDraft(createDraftKey, initialCreateState, fields)
  )
  const [editValues, setEditValues] = React.useState<Record<string, string>>(() => initialCreateState)
  const [editingId, setEditingId] = React.useState("")
  const [editingLoading, setEditingLoading] = React.useState(false)
  const [deletingId, setDeletingId] = React.useState("")
  const [deletingName, setDeletingName] = React.useState("")
  const [deleteConfirmation, setDeleteConfirmation] = React.useState("")
  const [activatingId, setActivatingId] = React.useState("")
  const [validateOpen, setValidateOpen] = React.useState(false)
  const [validateRow, setValidateRow] = React.useState<AdminRecord | null>(null)
  const [validateValues, setValidateValues] = React.useState<Record<string, string>>({})
  const [validateBusy, setValidateBusy] = React.useState(false)
  const [validateResult, setValidateResult] = React.useState<string | null>(null)
  const [createOpen, setCreateOpen] = React.useState(false)
  const [wifiScanMessage, setWifiScanMessage] = React.useState<string | null>(null)
  const [editOpen, setEditOpen] = React.useState(false)
  const [policyStartsOn, setPolicyStartsOn] = React.useState("")
  const [policyChangesOpen, setPolicyChangesOpen] = React.useState(false)
  const canSchedulePolicyChanges = useCanScheduleChanges("POLICY")
  const [deleteOpen, setDeleteOpen] = React.useState(false)
  const [detailsOpen, setDetailsOpen] = React.useState(false)
  const [selectedRow, setSelectedRow] = React.useState<AdminRecord | null>(null)
  const [checkpointQr, setCheckpointQr] = React.useState<AttendanceCheckpointQrTokenResponse | null>(null)
  const [checkpointQrBusy, setCheckpointQrBusy] = React.useState(false)
  const [mobilePunchReviewNote, setMobilePunchReviewNote] = React.useState("")
  const [mobilePunchActionBusy, setMobilePunchActionBusy] = React.useState<"" | "approve" | "reject">("")
  const [currentCompanyName, setCurrentCompanyName] = React.useState<string | null>(() =>
    readStoredCompanyName()
  )
  const [deviceSearch, setDeviceSearch] = React.useState("")
  const [deviceBranchFilter, setDeviceBranchFilter] = React.useState("all")
  const [deviceVendorFilter, setDeviceVendorFilter] = React.useState("all")
  const [deviceIntegrationFilter, setDeviceIntegrationFilter] = React.useState("all")
  const [, setFocusedDeviceFingerprint] = React.useState<{
    code?: string
    serial?: string
    model?: string
    vendor?: string
    branchId?: number
    integrationType?: string
    ipAddress?: string
  } | null>(null)

  React.useEffect(() => {
    setCreateValues(readSafeAttendanceDraft(createDraftKey, initialCreateState, fields))
    setEditValues(initialCreateState)
    setEditingId("")
    setEditingLoading(false)
    setDeletingId("")
    setDeletingName("")
    setDeleteConfirmation("")
    setActivatingId("")
    setValidateOpen(false)
    setValidateRow(null)
    setValidateValues({})
    setValidateBusy(false)
    setValidateResult(null)
    setSelectedRow(null)
    setDetailsOpen(false)
    setMobilePunchReviewNote("")
    setMobilePunchActionBusy("")
    setError(null)
    setFormError(null)
    setMessage(null)
    setDeviceSearch("")
    setDeviceBranchFilter("all")
    setDeviceVendorFilter("all")
    setDeviceIntegrationFilter("all")
    setFocusedDeviceFingerprint(null)
  }, [createDraftKey, initialCreateState, fields])

  React.useEffect(() => {
    const safeValues = { ...createValues }
    for (const field of fields) if (field.type === "password") delete safeValues[field.key]
    persistFormState(createDraftKey, safeValues)
  }, [createDraftKey, createValues, fields])

  const editDraftKey = React.useMemo(() => {
    return editingId ? buildFormDraftStorageKey(`attendance:${activeSection}:edit:${editingId}`) : ""
  }, [activeSection, editingId])

  React.useEffect(() => {
    if (!editDraftKey) {
      return
    }
    const safeValues = { ...editValues }
    for (const field of fields) if (field.type === "password") delete safeValues[field.key]
    persistFormState(editDraftKey, safeValues)
  }, [editDraftKey, editValues, fields])

  React.useEffect(() => {
    setCurrentCompanyName(readStoredCompanyName())
  }, [])

  const supportsEditDelete = activeSection !== "devices" && !isReadOnlySection && canMutateSection
  const supportsCreate = !isReadOnlySection && canMutateSection
  const canLoadPublicHolidays =
    activeSection === "holidays" &&
    canPerformPermission(actor.permissionLabels, {
      permissions: ["attendance_holidays:create", "holidays:create"],
      mode: "any",
    })
  const canDeleteLoadedHolidays = canPerformPermission(actor.permissionLabels, {
    permissions: ["attendance_holidays:delete", "holidays:delete"],
    mode: "any",
  })
  const [holidayCatalogOpen, setHolidayCatalogOpen] = React.useState(false)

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
      const result = await listRowsForSection(activeSection, token, sectionPage)
      setRows(Array.isArray(result.rows) ? result.rows : [])
      setSectionTotal("total" in result ? (result.total ?? null) : null)
      setSectionTotalPages("totalPages" in result ? (result.totalPages ?? null) : null)
      if (
        (activeSection === "policies" || activeSection === "settings") &&
        (!result.rows || result.rows.length === 0)
      ) {
        // Keep the table empty but make empty-state actionable (no silent failure).
        setMessage(null)
      }
    } catch (errorObject) {
      setRows([])
      setError(
        formatAttendanceError(
          errorObject,
          activeSection,
          "Failed to load attendance data."
        )
      )
    } finally {
      setLoading(false)
    }
  }, [activeSection, sectionPage])

  React.useEffect(() => {
    void fetchRows()
  }, [fetchRows])

  React.useEffect(() => {
    const needsEmployees = activeSection === "mobile-punches"
    if (!needsEmployees) {
      setEmployees([])
      return
    }

    const token = readStoredToken()
    if (!token) {
      setEmployees([])
      return
    }

    let cancelled = false

    const loadEmployees = async () => {
      try {
        const result = await listEmployees(token, {
          page: 1,
          limit: 200,
          sortBy: "created_at",
          sortOrder: "DESC",
        })
        if (!cancelled) {
          setEmployees(result.rows)
        }
      } catch {
        if (!cancelled) {
          setEmployees([])
        }
      } finally {
        // No-op: employee rows are only used for label lookups in this view.
      }
    }

    void loadEmployees()

    return () => {
      cancelled = true
    }
  }, [activeSection])

  React.useEffect(() => {
    const needsBranches = fields.some(
      (field) => field.key === "branch_id" || field.key === "branchId"
    )
    if (!needsBranches) {
      setBranches([])
      setBranchesLoading(false)
      return
    }

    const token = readStoredToken()
    if (!token) {
      setBranches([])
      return
    }

    let cancelled = false

    const loadBranches = async () => {
      setBranchesLoading(true)
      try {
        const result = await listBranches(token, {
          page: 1,
          limit: 100,
          sortBy: "created_at",
          sortOrder: "DESC",
        })
        if (!cancelled) {
          setBranches(result.rows)
        }
      } catch {
        if (!cancelled) {
          setBranches([])
        }
      } finally {
        if (!cancelled) {
          setBranchesLoading(false)
        }
      }
    }

    void loadBranches()

    return () => {
      cancelled = true
    }
  }, [fields])

  React.useEffect(() => {
    const needsCheckpointLookups = fields.some(
      (field) =>
        field.key === "policy_set_id" ||
        field.key === "device_id" ||
        field.key === "geofence_id" ||
        field.key === "wifi_network_id"
    )
    if (!needsCheckpointLookups) {
      setPolicies([])
      setDevices([])
      setGeofences([])
      setWifiNetworks([])
      setPoliciesLoading(false)
      setDevicesLoading(false)
      setGeofencesLoading(false)
      setWifiNetworksLoading(false)
      return
    }

    const token = readStoredToken()
    if (!token) {
      setPolicies([])
      setDevices([])
      setGeofences([])
      setWifiNetworks([])
      return
    }

    let cancelled = false

    const loadLookups = async () => {
      setPoliciesLoading(true)
      setDevicesLoading(true)
      setGeofencesLoading(true)
      setWifiNetworksLoading(true)
      try {
        const [policiesResult, devicesResult, geofencesResult, wifiResult] = await Promise.all([
          listAttendancePolicies(token, {
            page: 1,
            limit: 100,
          }),
          listAttendanceDevices(token, {
            page: 1,
            limit: 100,
            sortBy: "created_at",
            sortOrder: "DESC",
          }),
          listAttendanceGeofences(token, {
            page: 1,
            limit: 100,
            sortBy: "created_at",
            sortOrder: "DESC",
          }),
          listAttendanceWifiNetworks(token, {
            page: 1,
            limit: 100,
            sortBy: "created_at",
            sortOrder: "DESC",
          }),
        ])

        if (!cancelled) {
          setPolicies(policiesResult.rows)
          setDevices(devicesResult.rows)
          setGeofences(geofencesResult.rows)
          setWifiNetworks(wifiResult.rows)
        }
      } catch {
        if (!cancelled) {
          setPolicies([])
          setDevices([])
          setGeofences([])
          setWifiNetworks([])
        }
      } finally {
        if (!cancelled) {
          setPoliciesLoading(false)
          setDevicesLoading(false)
          setGeofencesLoading(false)
          setWifiNetworksLoading(false)
        }
      }
    }

    void loadLookups()

    return () => {
      cancelled = true
    }
  }, [fields])

  React.useEffect(() => {
    const needsHolidayGroups = fields.some((field) => field.key === "holiday_group_id")
    if (!needsHolidayGroups) {
      setHolidayGroups([])
      setHolidayGroupsLoading(false)
      return
    }

    const token = readStoredToken()
    if (!token) {
      setHolidayGroups([])
      return
    }

    let cancelled = false

    const loadHolidayGroups = async () => {
      setHolidayGroupsLoading(true)
      try {
        const result = await listAttendanceHolidayGroups(token, {
          page: 1,
          limit: 100,
          sortBy: "created_at",
          sortOrder: "DESC",
        })
        if (!cancelled) {
          setHolidayGroups(result.rows)
        }
      } catch {
        if (!cancelled) {
          setHolidayGroups([])
        }
      } finally {
        if (!cancelled) {
          setHolidayGroupsLoading(false)
        }
      }
    }

    void loadHolidayGroups()

    return () => {
      cancelled = true
    }
  }, [fields])

  const lookupMaps = React.useMemo(
    () =>
      buildAttendanceLookupLabelMaps({
        companyName: currentCompanyName,
        employees,
        branches,
        policies,
        devices,
        geofences,
        wifiNetworks,
        holidayGroups,
      }),
    [branches, currentCompanyName, devices, employees, geofences, holidayGroups, policies, wifiNetworks]
  )
  const resolveBranchName = React.useCallback(
    (branchId: number | null) => {
      if (branchId === null) {
        return "-"
      }
      return lookupMaps.branch_id?.get(String(branchId)) ?? lookupMaps.branchId?.get(String(branchId)) ?? `Branch ${branchId}`
    },
    [lookupMaps]
  )
  const [opsStatusFilter, setOpsStatusFilter] = React.useState("")
  const [mobilePunchTab, setMobilePunchTab] = React.useState<MobilePunchTab>("punches")
  React.useEffect(() => {
    setOpsStatusFilter("")
  }, [activeSection])
  const filteredRows = React.useMemo(() => {
    if (activeSection === "mobile-punches") {
      return rows.map((row) => {
        const name = resolveAttendanceEmployeeName(row, lookupMaps)
        return name ? { ...row, employee_name: name } : row
      })
    }
    if (activeSection !== "devices") {
      return rows
    }

    const normalizedSearch = deviceSearch.trim().toLowerCase()
    return rows.filter((row) => {
      const identity = buildAttendanceDeviceIdentity(row, resolveBranchName)
      if (deviceBranchFilter !== "all" && String(identity.branchId ?? "") !== deviceBranchFilter) {
        return false
      }
      if (deviceVendorFilter !== "all" && (identity.vendor ?? "").toLowerCase() !== deviceVendorFilter) {
        return false
      }
      if (
        deviceIntegrationFilter !== "all" &&
        (identity.integrationType ?? "").toLowerCase() !== deviceIntegrationFilter
      ) {
        return false
      }
      if (normalizedSearch && !getAttendanceDeviceSearchText(row, resolveBranchName).includes(normalizedSearch)) {
        return false
      }
      return true
    })
  }, [
    activeSection,
    deviceBranchFilter,
    deviceIntegrationFilter,
    deviceSearch,
    deviceVendorFilter,
    lookupMaps,
    resolveBranchName,
    rows,
  ])
  const columns = React.useMemo(
    () => resolveVisibleColumns(activeSection, filteredRows),
    [activeSection, filteredRows]
  )
  const showDeviceContextColumn = isDeviceSyncLogsSection
  // Devices lead with an identity column (name over code/model); export keeps `columns`.
  const tableColumnKeys = isDevicesSection
    ? ["device_name", ...columns.filter((column) => column !== "device_name")]
    : columns
  const sectionGuidance = React.useMemo(() => getSectionSetupGuidance(activeSection), [activeSection])
  const deviceVendorOptions = React.useMemo(
    () =>
      Array.from(
        new Set(
          rows
            .map((row) => buildAttendanceDeviceIdentity(row).vendor?.toLowerCase() ?? "")
            .filter(Boolean)
        )
      ).sort((a, b) => a.localeCompare(b)),
    [rows]
  )
  const deviceIntegrationOptions = React.useMemo(
    () =>
      Array.from(
        new Set(
          rows
            .map((row) => buildAttendanceDeviceIdentity(row).integrationType?.toLowerCase() ?? "")
            .filter(Boolean)
        )
      ).sort((a, b) => a.localeCompare(b)),
    [rows]
  )
  const activeDeviceFilterCount = React.useMemo(() => {
    let count = 0
    if (deviceBranchFilter !== "all") count += 1
    if (deviceVendorFilter !== "all") count += 1
    if (deviceIntegrationFilter !== "all") count += 1
    if (opsStatusFilter) count += 1
    return count
  }, [deviceBranchFilter, deviceIntegrationFilter, deviceVendorFilter, opsStatusFilter])
  const deviceStats = React.useMemo(() => {
    if (!isDevicesSection) return { online: 0, offline: 0 }
    let online = 0
    let offline = 0
    rows.forEach((row) => {
      const health = String(row.connection_health ?? "").toUpperCase()
      if (health === "ONLINE") online += 1
      else if (health === "OFFLINE" || health === "AUTHENTICATION_FAILED") offline += 1
    })
    return { online, offline }
  }, [isDevicesSection, rows])

  const onCreate = async () => {
    const token = readStoredToken()
    if (!token) {
      setFormError("Authentication required. Please log in again.")
      return
    }
    try {
      const payload = toPayload(fields, createValues)
      validateAttendancePayload(activeSection, payload)
      const created = await createAttendanceResource(token, activeSection, payload)
      if (activeSection === "devices") {
        const fingerprint = {
          code: typeof payload.device_code === "string" ? payload.device_code : undefined,
          serial:
            typeof payload.device_serial_number === "string" ? payload.device_serial_number : undefined,
          model: typeof payload.device_model === "string" ? payload.device_model : undefined,
          vendor: typeof payload.vendor_name === "string" ? payload.vendor_name : undefined,
          branchId: typeof payload.branch_id === "number" ? payload.branch_id : undefined,
          integrationType:
            typeof payload.integration_type === "string" ? payload.integration_type : undefined,
          ipAddress: typeof payload.ip_address === "string" ? payload.ip_address : undefined,
        }
        setFocusedDeviceFingerprint(fingerprint)
        const preferredSearchTerm =
          fingerprint.code ??
          fingerprint.serial ??
          fingerprint.ipAddress ??
          fingerprint.model ??
          fingerprint.vendor ??
          ""
        setDeviceSearch(preferredSearchTerm)
        setDeviceBranchFilter(
          typeof fingerprint.branchId === "number" ? String(fingerprint.branchId) : "all"
        )
        setDeviceVendorFilter(fingerprint.vendor ? fingerprint.vendor.toLowerCase() : "all")
        setDeviceIntegrationFilter(
          fingerprint.integrationType ? fingerprint.integrationType.toLowerCase() : "all"
        )
        const createdRecord = created && typeof created === "object" ? created as AdminRecord : null
        const health = createdRecord?.connection_health
        setMessage(
          health === "OFFLINE" || health === "AUTHENTICATION_FAILED"
            ? "Device saved, but the connection could not be verified. Open the device details to review the error."
            : preferredSearchTerm
            ? `Created successfully. Filtered the device list to help verify ${preferredSearchTerm}.`
            : "Created successfully."
        )
      } else {
        setMessage("Created successfully.")
      }
      setError(null)
      setFormError(null)
      setCreateOpen(false)
      clearPersistedFormState(createDraftKey)
      setCreateValues(initialCreateState)
      await fetchRows()
    } catch (errorObject) {
      setFormError(errorObject instanceof Error ? errorObject.message : "Create failed.")
    }
  }

  const isPoliciesSection = activeSection === "policies" || activeSection === "settings"
  const onEdit = async () => {
    if (!supportsEditDelete || activeSection === "device-sync-logs" || activeSection === "mobile-punches") return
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
      const payload = toPayload(fields, editValues, true)
      validateAttendancePayload(activeSection, payload)
      if (isPoliciesSection && policyStartsOn) payload.effective_on = policyStartsOn
      const saved = await updateAttendanceResourceById(token, activeSection, editingId.trim(), payload) as { scheduled_change?: { effective_on: string } } | null
      setMessage(saved?.scheduled_change
        ? `Scheduled. The new values start on ${saved.scheduled_change.effective_on}; the current ones stay until then.`
        : "Updated successfully.")
      setError(null)
      setFormError(null)
      setEditOpen(false)
      if (editDraftKey) {
        clearPersistedFormState(editDraftKey)
      }
      setEditValues(initialCreateState)
      setEditingId("")
      await fetchRows()
    } catch (errorObject) {
      setFormError(errorObject instanceof Error ? errorObject.message : "Update failed.")
    }
  }

  const onDelete = async () => {
    if (!supportsEditDelete || activeSection === "device-sync-logs" || activeSection === "mobile-punches") return
    const token = readStoredToken()
    if (!token) {
      setFormError("Authentication required. Please log in again.")
      return
    }
    if (!deletingId.trim() || deleteConfirmation.trim().toLocaleLowerCase() !== deletingName.trim().toLocaleLowerCase()) {
      setFormError("Type the displayed record name to confirm deletion.")
      return
    }
    try {
      await deleteAttendanceResourceById(token, activeSection, deletingId.trim())
      setMessage("Deleted successfully.")
      setError(null)
      setFormError(null)
      setDeleteOpen(false)
      setDeletingId("")
      setDeletingName("")
      setDeleteConfirmation("")
      await fetchRows()
    } catch (errorObject) {
      setFormError(errorObject instanceof Error ? errorObject.message : "Delete failed.")
    }
  }

  const onActivatePolicy = async (row: AdminRecord) => {
    if (activeSection !== "policies" && activeSection !== "settings") return

    const rowId = row.id
    if (rowId === null || rowId === undefined) {
      setFormError("This policy does not have an id to activate.")
      return
    }
    const recordId = rowId as string | number

    const token = readStoredToken()
    if (!token) {
      setFormError("Authentication required. Please log in again.")
      return
    }

    setActivatingId(String(recordId))
    try {
      await activateAttendancePolicy(token, recordId)
      setMessage("Policy activated successfully.")
      setError(null)
      setFormError(null)
      await fetchRows()
    } catch (errorObject) {
      setFormError(errorObject instanceof Error ? errorObject.message : "Activation failed.")
    } finally {
      setActivatingId("")
    }
  }

  const onActivateCheckpoint = async (row: AdminRecord) => {
    if (activeSection !== "checkpoints") return

    const rowId = row.id
    if (rowId === null || rowId === undefined) {
      setFormError("This checkpoint does not have an id to activate.")
      return
    }
    const recordId = rowId as string | number

    const token = readStoredToken()
    if (!token) {
      setFormError("Authentication required. Please log in again.")
      return
    }

    setActivatingId(String(recordId))
    try {
      await updateAttendanceResourceById(token, "checkpoints", recordId, {
        status: "ACTIVE",
      })
      setMessage("Checkpoint activated successfully.")
      setError(null)
      setFormError(null)
      await fetchRows()
    } catch (errorObject) {
      setFormError(errorObject instanceof Error ? errorObject.message : "Activation failed.")
    } finally {
      setActivatingId("")
    }
  }

  const onIssueCheckpointQr = async (row: AdminRecord) => {
    if (activeSection !== "checkpoints" || !row.id) return
    const token = readStoredToken()
    if (!token) {
      setFormError("Authentication required. Please log in again.")
      return
    }
    setCheckpointQrBusy(true)
    try {
      const result = await issueAttendanceCheckpointQrToken(token, row.id as string | number, 60)
      setCheckpointQr(result)
      setFormError(null)
      setMessage("A 60 second checkpoint QR code is ready.")
    } catch (errorObject) {
      setFormError(errorObject instanceof Error ? errorObject.message : "Could not generate checkpoint QR.")
    } finally {
      setCheckpointQrBusy(false)
    }
  }

  const onToggleLocation = async (row: AdminRecord, nextActive: boolean) => {
    if (activeSection !== "geofences" && activeSection !== "wifi-networks") return
    const recordId = row.id
    if (recordId === null || recordId === undefined) {
      setFormError("This record does not have an id.")
      return
    }
    const token = readStoredToken()
    if (!token) {
      setFormError("Authentication required. Please log in again.")
      return
    }
    setActivatingId(String(recordId))
    try {
      if (activeSection === "geofences") {
        if (nextActive) await activateAttendanceGeofence(token, recordId as string | number)
        else await deactivateAttendanceGeofence(token, recordId as string | number)
      } else if (nextActive) {
        await activateAttendanceWifiNetwork(token, recordId as string | number)
      } else {
        await deactivateAttendanceWifiNetwork(token, recordId as string | number)
      }
      setMessage(nextActive ? "Activated." : "Deactivated.")
      setError(null)
      setFormError(null)
      await fetchRows()
    } catch (errorObject) {
      setFormError(errorObject instanceof Error ? errorObject.message : "Could not update status.")
    } finally {
      setActivatingId("")
    }
  }

  const openValidateLocation = (row: AdminRecord) => {
    setValidateRow(row)
    setValidateResult(null)
    setFormError(null)
    if (activeSection === "wifi-networks") {
      setValidateValues({
        ssid: readStringFromRecord(row, ["ssid"]) ?? "",
        bssid: readStringFromRecord(row, ["bssid"]) ?? "",
        ipAddress: "",
      })
    } else {
      setValidateValues({
        latitude: String(readNumberFromRecord(row, ["latitude"]) ?? ""),
        longitude: String(readNumberFromRecord(row, ["longitude"]) ?? ""),
        accuracyMeters: String(readNumberFromRecord(row, ["allowedAccuracyMeters", "allowed_accuracy_meters"]) ?? ""),
      })
    }
    setValidateOpen(true)
  }

  const onValidateLocation = async () => {
    const token = readStoredToken()
    const recordId = validateRow?.id
    if (!token || recordId === null || recordId === undefined) return
    setValidateBusy(true)
    setValidateResult(null)
    setFormError(null)
    try {
      if (activeSection === "wifi-networks") {
        const payload = await validateAttendanceWifiNetwork(token, recordId as string | number, {
          ssid: validateValues.ssid?.trim() || undefined,
          bssid: validateValues.bssid?.trim() || undefined,
          ipAddress: validateValues.ipAddress?.trim() || undefined,
        })
        setValidateResult(JSON.stringify(payload ?? { ok: true }, null, 2))
        setMessage("Wi-Fi network validated.")
      } else {
        const latitude = Number(validateValues.latitude)
        const longitude = Number(validateValues.longitude)
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
          throw new Error("Latitude and longitude are required.")
        }
        const accuracy = Number(validateValues.accuracyMeters)
        const payload = await validateAttendanceGeofenceLocation(token, recordId as string | number, {
          latitude,
          longitude,
          ...(Number.isFinite(accuracy) ? { accuracyMeters: accuracy } : {}),
        })
        setValidateResult(JSON.stringify(payload ?? { ok: true }, null, 2))
        setMessage("Location checked against this geofence.")
      }
    } catch (errorObject) {
      setFormError(errorObject instanceof Error ? errorObject.message : "Validation failed.")
    } finally {
      setValidateBusy(false)
    }
  }

  const openEditDialog = (row: AdminRecord) => {
    const rowId = row.id
    if (rowId === null || rowId === undefined) {
      setFormError("This record does not have an id to update.")
      return
    }
    const recordId = rowId as string | number

    const token = readStoredToken()
    if (!token) {
      setFormError("Authentication required. Please log in again.")
      return
    }

    setEditingId(String(recordId))
    setPolicyStartsOn("")
    const initialEditState = buildEditState(fields, row)
    const initialDraftKey = buildFormDraftStorageKey(`attendance:${activeSection}:edit:${String(recordId)}`)
    setEditValues(readSafeAttendanceDraft(initialDraftKey, initialEditState, fields))
    setEditingLoading(true)
    setEditOpen(true)
    setFormError(null)
    setMessage(null)

    void (async () => {
      try {
        const latest = await getAttendanceResourceById(token, activeSection, recordId)
        const latestState = buildEditState(fields, latest ? { ...row, ...latest } : row)
        setEditValues(readSafeAttendanceDraft(initialDraftKey, latestState, fields))
      } catch {
        setEditValues(readSafeAttendanceDraft(initialDraftKey, initialEditState, fields))
      } finally {
        setEditingLoading(false)
      }
    })()
  }

  const openDeleteDialog = (row: AdminRecord) => {
    const rowId = row.id
    if (rowId === null || rowId === undefined) {
      setFormError("This record does not have an id to delete.")
      return
    }

    setDeletingId(String(rowId))
    const deviceIdentity = activeSection === "devices" ? buildAttendanceDeviceIdentity(row) : null
    const genericName = readStringFromRecord(row, [
      "name", "display_name", "displayName", "full_name", "fullName", "employee_name", "employeeName",
      "department_name", "departmentName", "branch_name", "branchName", "policy_name", "policyName",
      "checkpoint_name", "checkpointName", "holiday_name", "holidayName", "code", "device_code", "deviceCode",
    ])
    setDeletingName(
      deviceIdentity?.name ?? deviceIdentity?.code ?? deviceIdentity?.serial ?? deviceIdentity?.model ?? genericName ?? `${activeSection.replaceAll("-", " ")} record`
    )
    setDeleteConfirmation("")
    setDeleteOpen(true)
    setFormError(null)
  }

  const openDetailsDialog = (row: AdminRecord) => {
    setSelectedRow(row)
    setMobilePunchReviewNote("")
    setMobilePunchActionBusy("")
    setFormError(null)
    setDetailsOpen(true)
  }

  const selectedMobilePunchStatus =
    selectedRow && activeSection === "mobile-punches"
      ? (
          readStringFromRecord(selectedRow, [
            "validationStatus",
            "validation_status",
            "status",
          ]) ?? ""
        ).toUpperCase()
      : ""

  const canReviewMobilePunchOverride =
    activeSection === "mobile-punches" && selectedMobilePunchStatus === "PENDING_OVERRIDE"

  const handleMobilePunchOverrideAction = async (action: "approve" | "reject") => {
    if (!selectedRow || activeSection !== "mobile-punches") {
      return
    }

    const token = readStoredToken()
    if (!token) {
      setFormError("Authentication required. Please log in again.")
      return
    }

    const rowId = readNumberFromRecord(selectedRow, ["id", "mobile_punch_id", "mobilePunchId"])
    if (rowId === null) {
      setFormError("This mobile punch record does not have an id.")
      return
    }

    const reviewNote = mobilePunchReviewNote.trim()
    if (!reviewNote) {
      setFormError("Enter a review reason before approving or rejecting this override.")
      return
    }

    setMobilePunchActionBusy(action)
    setFormError(null)
    try {
      const payload = { reviewNote }
      if (action === "approve") {
        await approveAttendanceMobilePunchOverride(token, rowId, payload)
        setMessage("Mobile punch override approved.")
      } else {
        await rejectAttendanceMobilePunchOverride(token, rowId, payload)
        setMessage("Mobile punch override rejected.")
      }
      setError(null)
      setDetailsOpen(false)
      setSelectedRow(null)
      setMobilePunchReviewNote("")
      await fetchRows()
    } catch (errorObject) {
      setFormError(
        errorObject instanceof Error
          ? errorObject.message
          : `Failed to ${action} mobile punch override.`
      )
    } finally {
      setMobilePunchActionBusy("")
    }
  }

  const handleRowClick = (row: AdminRecord) => {
    if (activeSection === "devices") {
      const deviceLink = getAttendanceDeviceLink(row)
      if (deviceLink) {
        router.push(deviceLink.href)
        return
      }
    }

    openDetailsDialog(row)
  }

  const sectionDialogHeader = (mode: "Create" | "Edit") => {
    if (isDevicesSection && mode === "Create") {
      return { title: "Add device", description: undefined, headerAside: undefined }
    }
    const description = getSectionFormDescription(activeSection)
    const useInfoTooltip = activeSection === "geofences"

    return {
      title: `${mode} ${activeSection.replaceAll("-", " ")}`,
      description: useInfoTooltip ? undefined : description,
      headerAside: useInfoTooltip ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-border text-muted-foreground transition hover:text-foreground"
                aria-label={`About ${activeSection.replaceAll("-", " ")}`}
              />
            }
          >
            <InfoIcon className="h-3.5 w-3.5" />
          </TooltipTrigger>
          <TooltipContent side="top" align="start" className="max-w-80 text-left leading-relaxed">
            {description}
          </TooltipContent>
        </Tooltip>
      ) : undefined,
    }
  }

  const ATTENDANCE_SETUP_SECTIONS = new Set([
    "policies",
    "holiday-groups",
    "holidays",
    "geofences",
    "wifi-networks",
    "checkpoints",
  ])
  const sectionDisplayTitle = activeSection
    .replaceAll("-", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase())

  const isOpsSection = true
  const readOpsStatus = (row: AdminRecord) =>
    readStringFromRecord(
      row,
      isMobilePunchesSection
        ? ["validationStatus", "validation_status", "review_status", "reviewStatus", "status"]
        : ["review_status", "reviewStatus", "status", "sync_status", "syncStatus"],
    )
  const opsCounters = isOpsSection
    ? buildStatusCounters(isDevicesSection ? rows : filteredRows, readOpsStatus, {
        allLabel: isDevicesSection ? "All statuses" : undefined,
        order:
          activeSection === "mobile-punches"
            ? ["APPROVED", "PENDING_OVERRIDE", "REJECTED", "OVERRIDE_APPROVED", "OVERRIDE_REJECTED"]
            : activeSection === "device-sync-logs"
              ? ["SUCCESS", "FAILED"]
              : [],
      })
    : []
  const tableRows =
    isOpsSection && opsStatusFilter
      ? filteredRows.filter((row) => normalizeStatusKey(readOpsStatus(row)) === opsStatusFilter)
      : filteredRows

  const mobilePunchLocationMarkers = isMobilePunchesSection
    ? tableRows.flatMap((row) => {
        const latitude = readNumberFromRecord(row, ["latitude"])
        const longitude = readNumberFromRecord(row, ["longitude"])
        if (latitude === null || longitude === null) return []
        const employee = readStringFromRecord(row, ["employee_name", "employeeName"]) ?? "Attendance punch"
        const captured = readStringFromRecord(row, ["punchTime", "punch_time"]) ?? ""
        return [{ latitude, longitude, label: `${employee}${captured ? ` · ${captured}` : ""}` }]
      })
    : []
  const canSeeMobilePunchRetention = canManageAttendanceRetention || canReviewAttendancePurge || canReadFieldLocations
  const mobilePunchTabs: PageShellTab<MobilePunchTab>[] = [
    { id: "punches", label: "Punches", icon: Phone20Regular, count: sectionTotal ?? undefined },
    { id: "map", label: "Map", icon: Map20Regular, count: mobilePunchLocationMarkers.length },
    ...(canReadMobilePunches ? [{ id: "phones" as const, label: "Phones", icon: PhoneKey20Regular }] : []),
    ...(canSeeMobilePunchRetention ? [{ id: "retention" as const, label: "Retention", icon: ShieldLock20Regular }] : []),
  ]
  const activeMobilePunchTab: MobilePunchTab = mobilePunchTabs.some((tab) => tab.id === mobilePunchTab) ? mobilePunchTab : "punches"

  const sectionIcon =
    activeSection === "policies"
      ? Settings20Regular
      : activeSection === "holiday-groups" || activeSection === "holidays"
        ? CalendarLtr20Regular
        : activeSection === "geofences"
          ? LocationRipple20Regular
          : activeSection === "wifi-networks"
            ? Wifi120Regular
            : activeSection === "checkpoints"
              ? QrCode20Regular
              : activeSection === "mobile-punches"
                ? Phone20Regular
                : isDeviceSyncLogsSection
                  ? ArrowSync20Regular
                  : Location20Regular
  const exportRows = () =>
    downloadAttendanceCsv(
      `${activeSection}-${new Date().toISOString().slice(0, 10)}`,
      columns.map((column: string) => ({
        label: column.replaceAll("_", " "),
        value: (row: AdminRecord) =>
          column === "branch_id"
            ? resolveBranchName(readNumberFromRecord(row, ["branch_id", "branchId"]))
            : formatAdminValue(row[column]),
      })),
      tableRows,
    )

  const setupGuidanceControl = sectionGuidance.length ? (
    <TeachingPopover positioning="below-start">
      <TeachingPopoverTrigger>
        <Button
          appearance="subtle"
          size="small"
          icon={<Info20Regular />}
          className="!min-h-8 !min-w-8"
          aria-label="Setup guidance"
          title="Setup guidance"
        >
          <span className="hidden @4xl/main:inline">Setup guidance</span>
        </Button>
      </TeachingPopoverTrigger>
      <TeachingPopoverSurface>
        <TeachingPopoverHeader>Tips</TeachingPopoverHeader>
        <TeachingPopoverBody>
          <TeachingPopoverTitle>{sectionDisplayTitle} setup</TeachingPopoverTitle>
          <div className="grid gap-2 text-sm leading-relaxed">
            {sectionGuidance.map((line, index) => (
              <p key={`${activeSection}-guidance-${index}`}>{line}</p>
            ))}
          </div>
        </TeachingPopoverBody>
        <TeachingPopoverFooter primary="Got it" />
      </TeachingPopoverSurface>
    </TeachingPopover>
  ) : null

  const syncLogsGuide = (
    <TeachingPopover appearance="brand" positioning="below-start">
      <TeachingPopoverTrigger>
        <Button
          appearance="subtle"
          size="small"
          icon={<Info20Regular />}
          className="!min-h-8 !min-w-8"
          aria-label="About sync logs"
          title="About sync logs"
        >
          <span className="hidden @4xl/main:inline">About sync logs</span>
        </Button>
      </TeachingPopoverTrigger>
      <TeachingPopoverSurface className="!w-[min(26rem,calc(100vw-1.5rem))] !max-w-[26rem]">
        <TeachingPopoverHeader>Review guidance</TeachingPopoverHeader>
        <TeachingPopoverBody>
          <TeachingPopoverTitle>Device sync logs are read-only</TeachingPopoverTitle>
          <div className="grid gap-3 text-sm leading-relaxed">
            <p>
              Review sync failures, record counts, and timestamps here. Open the related
              device to retry sync, confirm connectivity and credentials, or inspect the
              employees assigned to that terminal.
            </p>
            {canOpenAccessControlDevices ? (
              <Link
                href="/dashboard/access-control/devices"
                className="font-semibold text-inherit underline underline-offset-4"
              >
                Go to devices
              </Link>
            ) : null}
          </div>
        </TeachingPopoverBody>
        <TeachingPopoverFooter primary="Got it" />
      </TeachingPopoverSurface>
    </TeachingPopover>
  )

  const scanCurrentWifi = React.useCallback(async () => {
    setWifiScanMessage(null)
    const connection = (navigator as Navigator & {
      connection?: { type?: string; ssid?: string; bssid?: string }
    }).connection
    const ssid = connection?.ssid?.trim()
    const bssid = connection?.bssid?.trim()
    if (ssid) {
      setCreateValues((current) => ({
        ...current,
        ssid,
        ...(bssid ? { bssid } : {}),
        name: current.name?.trim() ? current.name : ssid,
      }))
      setWifiScanMessage(`Found connected network “${ssid}”. Review the remaining settings before saving.`)
      return
    }
    setWifiScanMessage(
      "This browser cannot scan nearby Wi-Fi networks. Open this form on a supported managed device, or copy the SSID and BSSID from the device or router settings."
    )
  }, [])

  const wifiDetailsHelperControl = activeSection === "wifi-networks" && createOpen ? (
    <section className="[grid-column:1/-1] rounded-lg border border-border bg-muted/20 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Wifi24Color className="size-5" />
          <div>
            <h3 className="text-sm font-semibold">Find a Wi-Fi network</h3>
            <p className="text-xs text-muted-foreground">Search for the connected network and fill the SSID and BSSID when available.</p>
          </div>
        </div>
        <Button appearance="primary" onClick={() => void scanCurrentWifi()}>Search current Wi-Fi</Button>
      </div>
      {wifiScanMessage ? <p role="status" className="mt-3 text-sm text-muted-foreground">{wifiScanMessage}</p> : null}
      <p className="mt-2 text-xs text-muted-foreground">Nearby network scanning is restricted in most browsers. Confirm security type and allowed IP CIDRs from your router or network settings.</p>
    </section>
  ) : null

  const deviceFiltersActive = activeDeviceFilterCount > 0 || Boolean(deviceSearch.trim())
  const resetDeviceFilters = () => {
    setDeviceSearch("")
    setDeviceBranchFilter("all")
    setDeviceVendorFilter("all")
    setDeviceIntegrationFilter("all")
    setOpsStatusFilter("")
  }
  const deviceFilterField = (label: string, control: React.ReactNode) => (
    <PageShellField label={label}>{control}</PageShellField>
  )
  const deviceActiveFilters: PageShellActiveFilter[] = []
  if (isDevicesSection && opsStatusFilter) {
    deviceActiveFilters.push({
      key: "status",
      label: `Status: ${opsCounters.find((item) => item.key === opsStatusFilter)?.label ?? opsStatusFilter}`,
      clear: () => setOpsStatusFilter(""),
    })
  }
  if (isDevicesSection && deviceBranchFilter !== "all") {
    deviceActiveFilters.push({
      key: "branch",
      label: `Branch: ${resolveBranchName(Number(deviceBranchFilter))}`,
      clear: () => setDeviceBranchFilter("all"),
    })
  }
  if (isDevicesSection && deviceVendorFilter !== "all") {
    deviceActiveFilters.push({ key: "vendor", label: `Vendor: ${deviceVendorFilter}`, clear: () => setDeviceVendorFilter("all") })
  }
  if (isDevicesSection && deviceIntegrationFilter !== "all") {
    deviceActiveFilters.push({ key: "integration", label: `Integration: ${deviceIntegrationFilter}`, clear: () => setDeviceIntegrationFilter("all") })
  }
  const deviceFiltersControl =
    isDevicesSection ? (
      <PageShellToolbar
        search={
          <FluentSearchBox
            size="small"
            aria-label="Search devices"
            className="w-full !max-w-none"
            placeholder="Name, code, serial, IP…"
            value={deviceSearch}
            onChange={(_event, data) => setDeviceSearch(data.value)}
          />
        }
        summary={loading ? "Loading…" : `${tableRows.length} of ${rows.length} devices`}
        activeFilters={deviceActiveFilters}
        onClearFilters={resetDeviceFilters}
        actions={[
          {
            id: "export",
            label: "Export",
            icon: <ArrowDownload16Regular />,
            title: `Export ${tableRows.length} row${tableRows.length === 1 ? "" : "s"} to CSV`,
            disabled: loading || tableRows.length === 0,
            onClick: exportRows,
            showFrom: "wide",
          },
        ]}
        onRefresh={() => void fetchRows()}
        refreshing={loading}
        filters={<>
          {deviceFilterField("Status", (
            <FluentSelect
              ariaLabel="Status"
              size="small"
              className="w-full"
              value={opsStatusFilter}
              onChange={setOpsStatusFilter}
              options={opsCounters.map(({ key, label }) => ({ value: key, label }))}
            />
          ))}
          {deviceFilterField("Branch", (
            <FluentSelect
              ariaLabel="Branch"
              size="small"
              className="w-full"
              value={deviceBranchFilter}
              placeholder="All branches"
              onChange={setDeviceBranchFilter}
              options={[
                { value: "all", label: "All branches" },
                ...branches.flatMap((branch) => {
                  const branchId = readNumberFromRecord(branch, ["id", "branch_id"])
                  if (branchId === null) return []
                  return [{ value: String(branchId), label: resolveBranchName(branchId) }]
                }),
              ]}
            />
          ))}
          {deviceFilterField("Vendor", (
            <FluentSelect
              ariaLabel="Vendor"
              size="small"
              className="w-full"
              value={deviceVendorFilter}
              placeholder="All vendors"
              onChange={setDeviceVendorFilter}
              options={[
                { value: "all", label: "All vendors" },
                ...deviceVendorOptions.map((vendor) => ({ value: vendor, label: vendor })),
              ]}
            />
          ))}
          {deviceFilterField("Integration", (
            <FluentSelect
              ariaLabel="Integration"
              size="small"
              className="w-full"
              value={deviceIntegrationFilter}
              placeholder="All integrations"
              onChange={setDeviceIntegrationFilter}
              options={[
                { value: "all", label: "All integrations" },
                ...deviceIntegrationOptions.map((integration) => ({
                  value: integration,
                  label: integration,
                })),
              ]}
            />
          ))}
        </>}
      />
    ) : null

  const renderMissingPrerequisites = (
    values: Record<string, string>,
    closeDrawer: () => void,
  ) => {
    const missing: Array<{ href: string; label: string; action: string }> = []

    const needsBranch = fields.some(
      (field) => field.key === "branch_id" || field.key === "branchId",
    )
    if (needsBranch && !branchesLoading && branches.length === 0) {
      missing.push({
        href: "/dashboard/branches",
        label: "A branch has not been created yet.",
        action: "Create a branch",
      })
    }

    if (activeSection === "checkpoints") {
      if (!policiesLoading && policies.length === 0) {
        missing.push({
          href: "/dashboard/attendance/policies",
          label: "An attendance policy has not been created yet.",
          action: "Create an attendance policy",
        })
      }

      if (values.type === "DEVICE" && !devicesLoading && devices.length === 0) {
        missing.push({
          href: "/dashboard/attendance/devices",
          label: "No attendance device is available for this Device checkpoint.",
          action: "Create an attendance device",
        })
      }

      if (values.type === "GPS" && !geofencesLoading && geofences.length === 0) {
        missing.push({
          href: "/dashboard/attendance/geofences",
          label: "No geofence is available for this GPS checkpoint.",
          action: "Create a geofence",
        })
      }

      if (values.type === "WIFI" && !wifiNetworksLoading && wifiNetworks.length === 0) {
        missing.push({
          href: "/dashboard/attendance/wifi-networks",
          label: "No Wi-Fi network is available for this Wi-Fi checkpoint.",
          action: "Create a Wi-Fi network",
        })
      }
    }

    if (activeSection === "holidays" && !holidayGroupsLoading && holidayGroups.length === 0) {
      missing.push({
        href: "/dashboard/attendance/holiday-groups",
        label: "A holiday group has not been created yet.",
        action: "Create a holiday group",
      })
    }

    if (missing.length === 0) return null

    return (
      <MessageBar className="[grid-column:1/-1]" intent="warning" layout="multiline">
        <MessageBarBody>
          <MessageBarTitle>Complete setup first</MessageBarTitle>
          <div className="mt-1 grid gap-1.5">
            {missing.map((item) => (
              <p key={item.href}>
                {item.label}{" "}
                <Link
                  href={item.href}
                  className="font-semibold text-primary underline underline-offset-2"
                  onClick={closeDrawer}
                >
                  {item.action}
                </Link>
                .
              </p>
            ))}
          </div>
        </MessageBarBody>
      </MessageBar>
    )
  }

  return (
    <PageShell className={isDevicesSection ? "overflow-hidden" : undefined} spacing={isDevicesSection ? "tight" : "tight-top"}>
      {isDevicesSection ? (
        <PageShellHeader
          title="Devices"
          description="Attendance and access terminals."
          icon={DeviceEq20Regular}
          dense
          actions={supportsCreate ? (
            <Button
              type="button"
              appearance="primary"
              size="small"
              className="!min-h-8"
              icon={<Add16Regular />}
              onClick={() => setCreateOpen(true)}
            >
              Add device
            </Button>
          ) : null}
          stats={[
            { label: "Total", value: rows.length },
            { label: "Online", value: deviceStats.online, tone: "success" },
            { label: "Offline", value: deviceStats.offline, tone: deviceStats.offline > 0 ? "danger" : "default" },
          ]}
        />
      ) : null}
      {!isDevicesSection && (
        <AttendancePageHead
          title={sectionDisplayTitle}
          icon={sectionIcon}
          withTabs={isMobilePunchesSection}
          actions={
            <>
              {setupGuidanceControl}
              {activeSection === "policies" ? <AttendanceSetupWizard /> : null}
              {isDeviceSyncLogsSection ? syncLogsGuide : null}
              {canLoadPublicHolidays ? (
                <Button
                  type="button"
                  appearance="secondary"
                  size="small"
                  className="!min-h-8 !min-w-8"
                  icon={<ArrowDownload16Regular />}
                  onClick={() => setHolidayCatalogOpen(true)}
                  aria-label="Load public holidays"
                  title="Load public holidays"
                >
                  <span className="hidden @4xl/main:inline">Load public holidays</span>
                </Button>
              ) : null}
              {supportsCreate ? (
                <Button
                  type="button"
                  appearance="primary"
                  size="small"
                  className="!min-h-8"
                  icon={<Add16Regular />}
                  onClick={() => setCreateOpen(true)}
                  aria-label={`Create ${activeSection.replaceAll("-", " ")}`}
                >
                  Create
                </Button>
              ) : null}
            </>
          }
        />
      )}
      {isMobilePunchesSection ? (
        <PageShellTabs
          idPrefix="mobile-punches"
          ariaLabel="Mobile punch areas"
          tabs={mobilePunchTabs}
          active={activeMobilePunchTab}
          onChange={setMobilePunchTab}
          dense
        />
      ) : null}
      {/* Dialogs stay mounted at root so toolbar actions only open them. */}
      {canLoadPublicHolidays ? (
        <HolidayCatalogDrawer
          open={holidayCatalogOpen}
          onOpenChange={setHolidayCatalogOpen}
          canDelete={canDeleteLoadedHolidays}
          onChanged={fetchRows}
        />
      ) : null}
      {supportsCreate ? (
        <AppDrawer
          open={createOpen}
          onOpenChange={setCreateOpen}
          size={usesCompactSingleColumnForm ? "sm" : "md"}
          icon={<Add20Regular />}
          {...sectionDialogHeader("Create")}
          footer={
            <>
              <Button
                type="button"
                appearance="secondary"
                onClick={() => {
                  setCreateOpen(false)
                  setFormError(null)
                }}
              >
                Cancel
              </Button>
              <Button type="button" appearance="primary" onClick={() => void onCreate()}>
                Create
              </Button>
            </>
          }
        >
                  {formError ? <p className="mb-3 text-sm text-red-600">{formError}</p> : null}
                  <div
                    className={usesCompactSingleColumnForm
                      ? "grid grid-cols-1 content-start items-start gap-3"
                      : "grid grid-cols-1 content-start items-start gap-3 sm:grid-cols-2"}
                  >
                    {renderMissingPrerequisites(createValues, () => setCreateOpen(false))}
                    {wifiDetailsHelperControl}
                    {activeSection === "geofences" ? (
                      <AttendanceGeofenceMapEditor
                        type={createValues.type ?? "CIRCLE"}
                        latitude={createValues.latitude ?? ""}
                        longitude={createValues.longitude ?? ""}
                        radiusMeters={createValues.radiusMeters ?? "100"}
                        polygonCoordinates={createValues.polygonCoordinates ?? "[]"}
                        onChange={(next) => setCreateValues((previous) => ({ ...previous, ...next }))}
                      />
                    ) : null}
                    {fields
                      .filter((field) => shouldShowField(activeSection, field.key, createValues))
                      .map((field) => (
                      <Field
                        key={`create-${field.key}`}
                        className="w-full"
                        label={<FieldLabel field={field} />}
                      >
                        <FieldInput
                          field={field}
                          value={createValues[field.key] ?? ""}
                          branches={branches}
                          policies={policies}
                          devices={devices}
                          geofences={geofences}
                          wifiNetworks={wifiNetworks}
                          holidayGroups={holidayGroups}
                          branchesLoading={branchesLoading}
                          policiesLoading={policiesLoading}
                          devicesLoading={devicesLoading}
                          geofencesLoading={geofencesLoading}
                          wifiNetworksLoading={wifiNetworksLoading}
                          holidayGroupsLoading={holidayGroupsLoading}
                          disabled={isFieldDisabled(activeSection, field.key, createValues)}
                          onChange={(next) => setCreateValues((prev) => ({ ...prev, [field.key]: next }))}
                        />
                      </Field>
                    ))}
                  </div>
        </AppDrawer>
          ) : null}
          {policyChangesOpen ? (
            <ScheduledChangesDrawer kind="POLICY" onClose={() => { setPolicyChangesOpen(false); void fetchRows() }} />
          ) : null}
          <AppDrawer
            open={editOpen}
            onOpenChange={setEditOpen}
            size={usesCompactSingleColumnForm ? "sm" : "md"}
            icon={<Edit20Regular />}
            {...sectionDialogHeader("Edit")}
            footer={
              <>
                <Button
                  type="button"
                  appearance="secondary"
                  onClick={() => {
                    setEditOpen(false)
                    setFormError(null)
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  appearance="primary"
                  onClick={() => void onEdit()}
                  disabled={!supportsEditDelete}
                >
                  Update
                </Button>
              </>
            }
          >
              {formError ? <p className="mb-3 text-sm text-red-600">{formError}</p> : null}
              {editingLoading ? (
                <p className="mb-3 text-sm text-muted-foreground">Loading latest record details...</p>
              ) : null}
              <div
                className={usesCompactSingleColumnForm
                  ? "grid grid-cols-1 content-start items-start gap-3"
                  : "grid grid-cols-1 content-start items-start gap-3 sm:grid-cols-2"}
              >
                {isPoliciesSection && editingId ? (
                  <div className="grid gap-3 sm:col-span-2">
                    <PendingScheduledChanges kind="POLICY" configurationId={Number(editingId)} />
                    {canSchedulePolicyChanges ? (
                      <Field
                        label="Effective from"
                        hint={policyStartsOn > dateToday()
                          ? "The current values stay in use until this date. The name and active status can only change today."
                          : "Today. Choose a later date to schedule the change."}
                      >
                        <DatePickerPresets value={policyStartsOn} min={dateToday()} onChange={setPolicyStartsOn} placeholder="Today" />
                      </Field>
                    ) : null}
                  </div>
                ) : null}
                {renderMissingPrerequisites(editValues, () => setEditOpen(false))}
                {activeSection === "geofences" ? (
                  <AttendanceGeofenceMapEditor
                    type={editValues.type ?? "CIRCLE"}
                    latitude={editValues.latitude ?? ""}
                    longitude={editValues.longitude ?? ""}
                    radiusMeters={editValues.radiusMeters ?? "100"}
                    polygonCoordinates={editValues.polygonCoordinates ?? "[]"}
                    onChange={(next) => setEditValues((previous) => ({ ...previous, ...next }))}
                  />
                ) : null}
                {fields
                  .filter((field) => shouldShowField(activeSection, field.key, editValues))
                  .map((field) => (
                  <Field
                    key={`edit-${field.key}`}
                    className="w-full"
                    label={<FieldLabel field={field.type === "password" ? { ...field, required: false, description: "Leave blank to keep the existing password." } : field} />}
                  >
                    <FieldInput
                      field={field}
                      value={editValues[field.key] ?? ""}
                      branches={branches}
                      policies={policies}
                      devices={devices}
                      geofences={geofences}
                      wifiNetworks={wifiNetworks}
                      holidayGroups={holidayGroups}
                      branchesLoading={branchesLoading}
                      policiesLoading={policiesLoading}
                      devicesLoading={devicesLoading}
                      geofencesLoading={geofencesLoading}
                      wifiNetworksLoading={wifiNetworksLoading}
                      holidayGroupsLoading={holidayGroupsLoading}
                      disabled={Boolean(field.readOnlyOnEdit) || isFieldDisabled(activeSection, field.key, editValues)}
                      onChange={(next) => setEditValues((prev) => ({ ...prev, [field.key]: next }))}
                    />
                  </Field>
                ))}
              </div>
          </AppDrawer>
          <AlertDialog open={deleteOpen} onOpenChange={(open) => {
            setDeleteOpen(open)
            if (!open) {
              setDeleteConfirmation("")
              setDeletingName("")
            }
          }}>
            <AlertDialogContent className="max-w-md">
              <AlertDialogHeader>
                <AlertDialogTitle>Delete {activeSection.replaceAll("-", " ")}</AlertDialogTitle>
                <AlertDialogDescription>This will permanently remove the selected record. Type its name to confirm.</AlertDialogDescription>
              </AlertDialogHeader>
              {formError ? <p className="text-sm text-red-600">{formError}</p> : null}
              <div className="grid gap-2">
                <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700">
                  Name: {deletingName || "-"}
                </div>
                <Input
                  size="small"
                  aria-label={`Type ${deletingName} to confirm deletion`}
                  placeholder={`Type ${deletingName} to confirm`}
                  value={deleteConfirmation}
                  onChange={(event) => setDeleteConfirmation(event.target.value)}
                />
              </div>
              <AlertDialogFooter>
                <AlertDialogCancel onClick={() => setFormError(null)}>Cancel</AlertDialogCancel>
                <Button
                  type="button"
                  appearance="primary"
                  onClick={() => void onDelete()}
                  disabled={!supportsEditDelete || deleteConfirmation.trim().toLocaleLowerCase() !== deletingName.trim().toLocaleLowerCase()}
                  className="min-w-24 !bg-red-600 !text-white hover:!bg-red-700 disabled:opacity-50"
                >
                  Delete
                </Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <AppDrawer
            open={validateOpen}
            onOpenChange={(open) => {
              setValidateOpen(open)
              if (!open) {
                setValidateRow(null)
                setValidateResult(null)
                setValidateBusy(false)
              }
            }}
            size="sm"
            busy={validateBusy}
            icon={activeSection === "wifi-networks" ? <Wifi120Regular /> : <LocationRipple20Regular />}
            title={activeSection === "wifi-networks" ? "Validate Wi-Fi network" : "Validate geofence location"}
            description={
              activeSection === "wifi-networks"
                ? "Check whether this SSID, BSSID, or IP would be accepted for attendance."
                : "Check whether a point falls inside this geofence."
            }
            footer={
              <>
                <Button type="button" appearance="secondary" onClick={() => setValidateOpen(false)}>
                  Close
                </Button>
                <Button
                  type="button"
                  appearance="primary"
                  disabled={validateBusy}
                  onClick={() => void onValidateLocation()}
                >
                  {validateBusy ? "Checking…" : "Validate"}
                </Button>
              </>
            }
          >
              {formError ? <p className="mb-3 text-sm text-red-600">{formError}</p> : null}
              <div className="grid gap-2">
                {activeSection === "wifi-networks" ? (
                  <>
                    <label className="grid gap-1 text-sm">
                      <span>SSID</span>
                      <Input
                        value={validateValues.ssid ?? ""}
                        onChange={(event) =>
                          setValidateValues((current) => ({ ...current, ssid: event.target.value }))
                        }
                      />
                    </label>
                    <label className="grid gap-1 text-sm">
                      <span>BSSID</span>
                      <Input
                        value={validateValues.bssid ?? ""}
                        onChange={(event) =>
                          setValidateValues((current) => ({ ...current, bssid: event.target.value }))
                        }
                      />
                    </label>
                    <label className="grid gap-1 text-sm">
                      <span>IP address</span>
                      <Input
                        value={validateValues.ipAddress ?? ""}
                        onChange={(event) =>
                          setValidateValues((current) => ({ ...current, ipAddress: event.target.value }))
                        }
                      />
                    </label>
                  </>
                ) : (
                  <>
                    <label className="grid gap-1 text-sm">
                      <span>Latitude</span>
                      <Input
                        value={validateValues.latitude ?? ""}
                        onChange={(event) =>
                          setValidateValues((current) => ({ ...current, latitude: event.target.value }))
                        }
                      />
                    </label>
                    <label className="grid gap-1 text-sm">
                      <span>Longitude</span>
                      <Input
                        value={validateValues.longitude ?? ""}
                        onChange={(event) =>
                          setValidateValues((current) => ({ ...current, longitude: event.target.value }))
                        }
                      />
                    </label>
                    <label className="grid gap-1 text-sm">
                      <span>Accuracy meters</span>
                      <Input
                        value={validateValues.accuracyMeters ?? ""}
                        onChange={(event) =>
                          setValidateValues((current) => ({ ...current, accuracyMeters: event.target.value }))
                        }
                      />
                    </label>
                    <button
                      type="button"
                      className="justify-self-start rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                      onClick={() => {
                        if (!navigator.geolocation) {
                          setFormError("Location is not available in this browser.")
                          return
                        }
                        navigator.geolocation.getCurrentPosition(
                          (position) => {
                            setValidateValues((current) => ({
                              ...current,
                              latitude: String(position.coords.latitude),
                              longitude: String(position.coords.longitude),
                              accuracyMeters: String(position.coords.accuracy ?? current.accuracyMeters ?? ""),
                            }))
                          },
                          () => setFormError("Could not read your location."),
                        )
                      }}
                    >
                      Use my location
                    </button>
                  </>
                )}
                {validateResult ? (
                  <pre className="max-h-40 overflow-auto rounded-md border border-slate-200 bg-slate-50 p-2 text-[11px] leading-relaxed text-slate-700">
                    {validateResult}
                  </pre>
                ) : null}
              </div>
          </AppDrawer>
          <RecordDetailsDialog
            open={detailsOpen}
            onOpenChange={(open) => {
              setDetailsOpen(open)
              if (!open) {
                setMobilePunchReviewNote("")
                setMobilePunchActionBusy("")
                setCheckpointQr(null)
              }
            }}
            title={`${ATTENDANCE_DETAIL_LABELS[activeSection] ?? activeSection.replaceAll("-", " ")} details`}
            popupClassName={activeSection === "holidays" ? "sm:max-w-lg !p-4" : ATTENDANCE_SETUP_SECTIONS.has(activeSection) ? "sm:max-w-3xl" : undefined}
            description={
              canReviewMobilePunchOverride
                ? "Review the selected mobile punch override request and approve or reject it."
                : ATTENDANCE_SETUP_SECTIONS.has(activeSection)
                  ? `Review the selected ${(ATTENDANCE_DETAIL_LABELS[activeSection] ?? activeSection.replaceAll("-", " ")).toLowerCase()} configuration and record activity.`
                : "Review the selected attendance record in a readable operational summary."
            }
            row={selectedRow}
            content={
              <>
                <AttendanceDetailsContent section={activeSection} row={selectedRow} lookupMaps={lookupMaps} />
                {activeSection === "checkpoints" &&
                checkpointQr &&
                String(checkpointQr.checkpoint_id) === String(selectedRow?.id) ? (
                  <div className="mt-4 grid justify-items-center gap-3 rounded-xl border p-4 text-center">
                    <p className="text-sm font-medium">Rotating QR expires {new Date(checkpointQr.expires_at).toLocaleTimeString()}.</p>
                    <img className="size-64 max-w-full rounded bg-white p-2" src={checkpointQr.qr_image_data_url} alt="Short-lived attendance checkpoint QR code" />
                    <button
                      type="button"
                      className="rounded-md border px-3 py-1.5 text-sm font-medium"
                      onClick={() => void navigator.clipboard.writeText(checkpointQr.token)}
                    >
                      Copy QR token
                    </button>
                  </div>
                ) : null}
              </>
            }
            resolveLabel={(key) => key.replaceAll("_", " ")}
            resolveValue={(key, row) => resolveAttendanceCellValue(key, row, lookupMaps)}
            footer={
              canReviewMobilePunchOverride ? (
                <div className="flex w-full flex-col gap-3">
                  <label className="grid gap-1">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Review reason (required)
                    </span>
                    <Textarea
                      className="min-h-24"
                      placeholder="Explain why this override is approved or rejected"
                      value={mobilePunchReviewNote}
                      onChange={(event) => setMobilePunchReviewNote(event.target.value)}
                    />
                  </label>
                  <div className="flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      className="rounded-md border border-rose-300 px-3 py-1.5 text-sm font-medium text-rose-700 disabled:opacity-50"
                      disabled={Boolean(mobilePunchActionBusy) || !mobilePunchReviewNote.trim()}
                      onClick={() => void handleMobilePunchOverrideAction("reject")}
                    >
                      {mobilePunchActionBusy === "reject" ? "Rejecting..." : "Reject override"}
                    </button>
                    <button
                      type="button"
                      className="rounded-md bg-[var(--primary)] px-3 py-1.5 text-sm font-medium !text-white transition hover:brightness-95 disabled:opacity-50"
                      disabled={Boolean(mobilePunchActionBusy) || !mobilePunchReviewNote.trim()}
                      onClick={() => void handleMobilePunchOverrideAction("approve")}
                    >
                      {mobilePunchActionBusy === "approve" ? "Approving..." : "Approve override"}
                    </button>
                  </div>
                </div>
              ) : supportsEditDelete && selectedRow ? (
                <div className="flex w-full flex-wrap items-center justify-end gap-2">
                  {(activeSection === "policies" || activeSection === "settings") &&
                  !(selectedRow.is_active === true || selectedRow.isActive === true) ? (
                    <Button
                      appearance="primary"
                      icon={<CircleCheckIcon className="size-4" />}
                      disabled={activatingId === String(selectedRow.id)}
                      onClick={() => {
                        setDetailsOpen(false)
                        void onActivatePolicy(selectedRow)
                      }}
                    >
                      {activatingId === String(selectedRow.id) ? "Activating…" : "Activate"}
                    </Button>
                  ) : null}
                  {activeSection === "checkpoints" &&
                  readStringFromRecord(selectedRow, ["status"])?.toUpperCase() !== "ACTIVE" ? (
                    <Button
                      appearance="primary"
                      icon={<CircleCheckIcon className="size-4" />}
                      disabled={activatingId === String(selectedRow.id)}
                      onClick={() => {
                        setDetailsOpen(false)
                        void onActivateCheckpoint(selectedRow)
                      }}
                    >
                      {activatingId === String(selectedRow.id) ? "Activating…" : "Activate checkpoint"}
                    </Button>
                  ) : null}
                  {activeSection === "checkpoints" &&
                  readStringFromRecord(selectedRow, ["type"])?.toUpperCase() === "QR" &&
                  readStringFromRecord(selectedRow, ["status"])?.toUpperCase() === "ACTIVE" ? (
                    <Button
                      appearance="primary"
                      icon={<QrCodeIcon className="size-4" />}
                      disabled={checkpointQrBusy}
                      onClick={() => void onIssueCheckpointQr(selectedRow)}
                    >
                      {checkpointQrBusy ? "Generating QR…" : "Generate rotating QR"}
                    </Button>
                  ) : null}
                  {activeSection === "geofences" || activeSection === "wifi-networks" ? (
                    <>
                      <Button
                        appearance="secondary"
                        disabled={activatingId === String(selectedRow.id)}
                        onClick={() => {
                          setDetailsOpen(false)
                          void onToggleLocation(selectedRow, !isAttendanceLocationActive(selectedRow))
                        }}
                      >
                        {activatingId === String(selectedRow.id)
                          ? "Saving…"
                          : isAttendanceLocationActive(selectedRow)
                            ? "Deactivate"
                            : "Activate"}
                      </Button>
                      <Button
                        appearance="secondary"
                        onClick={() => {
                          setDetailsOpen(false)
                          openValidateLocation(selectedRow)
                        }}
                      >
                        Validate
                      </Button>
                    </>
                  ) : null}
                  <Button
                    appearance="secondary"
                    className="!min-w-28"
                    icon={<Edit20Color className="size-5" />}
                    onClick={() => {
                      setDetailsOpen(false)
                      openEditDialog(selectedRow)
                    }}
                  >
                    Edit
                  </Button>
                  <Button
                    appearance="secondary"
                    className="!min-w-28 !border-red-200 !text-red-700 hover:!bg-red-50 dark:!border-red-900 dark:!text-red-300 dark:hover:!bg-red-950/40"
                    icon={<Delete20Regular className="size-5 text-red-600 dark:text-red-400" />}
                    onClick={() => {
                      setDetailsOpen(false)
                      openDeleteDialog(selectedRow)
                    }}
                  >
                    Delete
                  </Button>
                </div>
              ) : null
            }
          />

      <PageShellBody
        flush
        idPrefix={isMobilePunchesSection ? "mobile-punches" : undefined}
        tabId={isMobilePunchesSection ? activeMobilePunchTab : undefined}
        className="flex min-w-0 flex-col"
      >
      {!isMobilePunchesSection || activeMobilePunchTab === "punches" ? <AttendanceListError>{error}</AttendanceListError> : null}
      {deviceFiltersControl}
      {isDeviceSyncLogsSection && canReadAttendanceSyncAlerts ? (
        <AttendanceSyncAlertReadiness
          token={readStoredToken()}
          canTest={canTestAttendanceSyncAlerts}
        />
      ) : null}

      {isMobilePunchesSection && activeMobilePunchTab === "map" ? (
        <div className="px-4 py-4 sm:px-6">
          {mobilePunchLocationMarkers.length ? (
            <AttendanceLocationMap center={mobilePunchLocationMarkers[0]} markers={mobilePunchLocationMarkers} height={460} />
          ) : (
            <div className="flex min-h-40 flex-col items-center justify-center gap-3 text-center">
              <IconBadge icon={Map20Regular} size="empty" tone="muted" />
              <p className="text-sm font-semibold text-foreground">No punch locations on this page</p>
            </div>
          )}
        </div>
      ) : null}

      {isMobilePunchesSection && activeMobilePunchTab === "phones" && canReadMobilePunches ? (
        <AttendanceMobileDeviceRegistrations
          token={readStoredToken()}
          canRelease={canReleaseMobileDevices}
        />
      ) : null}
      {isMobilePunchesSection && activeMobilePunchTab === "retention" && canSeeMobilePunchRetention ? (
        <AttendanceRetentionGovernance
          token={readStoredToken()}
          canManage={canManageAttendanceRetention}
          canReview={canReviewAttendancePurge}
          canViewLocation={canReadFieldLocations}
          canReadGovernance={canReadAttendanceRetention}
        />
      ) : null}

      {!isDevicesSection && !isMobilePunchesSection && opsCounters.length > 1 ? (
        <AttendanceStatusCounters items={opsCounters} value={opsStatusFilter} onChange={setOpsStatusFilter} />
      ) : null}

      {!isDevicesSection && (!isMobilePunchesSection || activeMobilePunchTab === "punches") ? (
        <PageShellToolbar
          filters={isMobilePunchesSection ? (
            <PageShellField label="Status">
              <FluentSelect
                ariaLabel="Punch status"
                size="small"
                value={opsStatusFilter}
                onChange={setOpsStatusFilter}
                options={opsCounters.map(({ key, label, count }) => ({ value: key, label: `${label} (${count})` }))}
              />
            </PageShellField>
          ) : undefined}
          activeFilters={isMobilePunchesSection && opsStatusFilter
            ? [{ key: "status", label: `Status: ${opsCounters.find(({ key }) => key === opsStatusFilter)?.label ?? opsStatusFilter}`, clear: () => setOpsStatusFilter("") }]
            : []}
          summary={loading
            ? "Loading…"
            : `${tableRows.length} ${isMobilePunchesSection ? (tableRows.length === 1 ? "punch" : "punches") : tableRows.length === 1 ? "record" : "records"}${sectionTotal != null && sectionTotal > rows.length ? ` on this page · ${sectionTotal} total` : ""}`}
          actions={[
            attendanceExportAction(exportRows, tableRows.length, loading),
            ...(isPoliciesSection && canSchedulePolicyChanges
              ? [{ id: "scheduled-changes", label: "Scheduled changes", icon: <CalendarClock16Regular />, onClick: () => setPolicyChangesOpen(true), showFrom: "wide" as const }]
              : []),
          ]}
          onRefresh={() => void fetchRows()}
          refreshing={loading}
        />
      ) : null}

      {!isMobilePunchesSection || activeMobilePunchTab === "punches" ? (
      <ResizableTable
        {...ATTENDANCE_TABLE_PROPS}
        title={sectionDisplayTitle || "Attendance"}
        data={tableRows}
        {...(PAGED_SECTIONS.has(activeSection)
          ? {
              itemsPerPage: PAGED_SECTION_SIZE,
              page: sectionPage,
              totalPages: sectionTotalPages,
              totalItems: sectionTotal,
              onPageChange: setSectionPage,
            }
          : {})}
        onRowSelect={(_, row) => {
          if (row) {
            handleRowClick(row)
          }
        }}
        columns={[
          ...tableColumnKeys.map((column: string) => ({
            key: column,
            label:
              isMobilePunchesSection
                ? MOBILE_PUNCH_COLUMN_LABELS[column] ?? formatStatusLabel(column)
              : isDevicesSection
                ? DEVICE_COLUMN_LABELS[column] ?? formatStatusLabel(column)
              : activeSection === "holidays" && column === "branch_id"
                ? "Branch"
                : activeSection === "holidays" && (column === "company_id" || column === "companyId")
                  ? "Company"
                : activeSection === "holidays" && column === "type"
                  ? "Holiday type"
                : column === "branch_id"
                ? "branch"
                : column === "company_id" || column === "companyId"
                  ? "company"
                : ATTENDANCE_SETUP_SECTIONS.has(activeSection)
                  ? column.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase())
                  : column.replaceAll("_", " "),
            defaultWidth: isMobilePunchesSection
              ? column === "employee_name" ? 240 : 140
              : isDevicesSection
              ? DEVICE_COLUMN_WIDTHS[column] ?? 140
              : activeSection === "holidays"
              ? column === "name" ? 280 : column === "company_id" || column === "companyId" ? 260 : 150
              : 75,
            sortable: true,
            render:
              isMobilePunchesSection && column === "employee_name"
                ? (row: AdminRecord) => {
                    const punchedAt = readStringFromRecord(row, ["punchTime", "punch_time"])
                    return (
                      <div className="flex min-w-0 items-center gap-2.5 py-0.5">
                        <IconBadge icon={Phone20Regular} size="sm" />
                        <div className="min-w-0">
                          <div className="truncate font-medium text-foreground">{readStringFromRecord(row, ["employee_name", "employeeName"]) ?? "—"}</div>
                          {punchedAt ? <div className="truncate text-xs text-muted-foreground">{formatAdminValue(punchedAt)}</div> : null}
                        </div>
                      </div>
                    )
                  }
              : isMobilePunchesSection && column === "punchType"
                ? (row: AdminRecord) => {
                    const value = readStringFromRecord(row, ["punchType", "punch_type"])
                    return value ? <span className="whitespace-nowrap">{formatStatusLabel(value)}</span> : <span className="text-muted-foreground">—</span>
                  }
              : isMobilePunchesSection && column === "validationStatus"
                ? (row: AdminRecord) => {
                    const value = readStringFromRecord(row, ["validationStatus", "validation_status"])
                    return value ? <RecordStatusTag status={value} /> : <span className="text-muted-foreground">—</span>
                  }
              : isDevicesSection && column === "device_name"
                ? (row: AdminRecord) => {
                    const identity = buildAttendanceDeviceIdentity(row)
                    const name = identity.name ?? identity.code ?? identity.serial ?? (identity.id != null ? `Device ${identity.id}` : "Device")
                    const detail = [identity.code, identity.model].filter((part) => part && part !== name).join(" · ")
                    return (
                      <div className="flex min-w-0 items-center gap-2.5 py-0.5">
                        <IconBadge icon={Desktop20Regular} size="sm" />
                        <div className="min-w-0">
                          <div className="truncate font-medium text-foreground">{name}</div>
                          {detail ? <div className="truncate text-xs text-muted-foreground">{detail}</div> : null}
                        </div>
                      </div>
                    )
                  }
              : isDevicesSection && (column === "status" || column === "connection_health")
                ? (row: AdminRecord) => {
                    const value = String(row[column] ?? "").trim()
                    if (!value) return <span className="text-muted-foreground">—</span>
                    return column === "connection_health"
                      ? <RecordStatusTag status={value} tone={deviceConnectionTone(value)} />
                      : <RecordStatusTag status={value} />
                  }
              : isOpsSection && (column === "status" || column === "review_status" || column === "sync_status")
                ? (row: AdminRecord) => <AttendanceStatusBadge status={row[column]} />
              : activeSection === "holidays" && column === "name"
                ? (row: AdminRecord) => (
                    <div className="flex items-center gap-2.5 py-1">
                      <Calendar20Regular aria-hidden="true" className="shrink-0 text-primary" />
                      <span className="font-medium text-foreground">{String(row.name ?? "Holiday")}</span>
                    </div>
                  )
                : activeSection === "holidays" && column === "type"
                  ? (row: AdminRecord) => (
                      <Badge appearance="tint" color={String(row.type).toUpperCase() === "RELIGIOUS" ? "informative" : "brand"}>
                        {String(row.type ?? "Other").toLowerCase().replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase())}
                      </Badge>
                    )
                : activeSection === "holidays" && column === "date"
                  ? (row: AdminRecord) => <span className="whitespace-nowrap tabular-nums text-foreground">{formatAdminValue(row.date)}</span>
                : activeSection === "holidays" && column === "affects_overtime"
                  ? (row: AdminRecord) => <Badge appearance="outline" color={row.affects_overtime === true ? "success" : "subtle"}>{row.affects_overtime === true ? "Yes" : "No"}</Badge>
                : activeSection === "holidays" && column === "branch_id"
                  ? (row: AdminRecord) => <span className="text-muted-foreground">{readNumberFromRecord(row, ["branch_id", "branchId"]) == null ? "Not specified" : resolveBranchName(readNumberFromRecord(row, ["branch_id", "branchId"]))}</span>
                : column === "branch_id"
                ? (row: AdminRecord) =>
                    resolveBranchName(readNumberFromRecord(row, ["branch_id", "branchId"]))
                : column === "company_id" || column === "companyId"
                  ? () => currentCompanyName ?? "Alliance Insurance Corporation Limited"
                : isAttendanceDateLikeColumn(column)
                  ? (row: AdminRecord) => formatAdminValue(row[column])
                : undefined,
          })),
          ...(showDeviceContextColumn ? [{ key: "related_device", label: "Device", defaultWidth: 75 }] : []),
          ...(supportsEditDelete ? [{ key: "actions", label: "Actions", defaultWidth: activeSection === "geofences" || activeSection === "wifi-networks" || activeSection === "policies" || activeSection === "settings" || activeSection === "checkpoints" ? 120 : 55, sortable: false, render: (row: AdminRecord) => (
            <div className="flex justify-end gap-1" onClick={e=>e.stopPropagation()}>
              {(activeSection === "policies" || activeSection === "settings") &&
              !(row.is_active === true || row.isActive === true) ? (
                <Button
                  type="button"
                  appearance="primary"
                  size="small"
                  icon={<CircleCheckIcon className="size-4" />}
                  aria-label="Activate attendance policy"
                  disabled={activatingId === String(row.id)}
                  onClick={() => void onActivatePolicy(row)}
                >
                  {activatingId === String(row.id) ? "Activating…" : "Activate"}
                </Button>
              ) : null}
              {activeSection === "checkpoints" &&
              readStringFromRecord(row, ["status"])?.toUpperCase() !== "ACTIVE" ? (
                <Button
                  type="button"
                  appearance="primary"
                  size="small"
                  icon={<CircleCheckIcon className="size-4" />}
                  aria-label="Activate attendance checkpoint"
                  disabled={activatingId === String(row.id)}
                  onClick={() => void onActivateCheckpoint(row)}
                >
                  {activatingId === String(row.id) ? "Activating…" : "Activate"}
                </Button>
              ) : null}
              {activeSection === "geofences" || activeSection === "wifi-networks" ? (
                <>
                  <button
                    type="button"
                    className="admin-table-icon-button"
                    disabled={activatingId === String(row.id)}
                    onClick={() => void onToggleLocation(row, !isAttendanceLocationActive(row))}
                  >
                    {activatingId === String(row.id)
                      ? "Saving…"
                      : isAttendanceLocationActive(row)
                        ? "Deactivate"
                        : "Activate"}
                  </button>
                  <button
                    type="button"
                    className="admin-table-icon-button"
                    onClick={() => openValidateLocation(row)}
                  >
                    Validate
                  </button>
                </>
              ) : null}
              <button className="admin-table-icon-button" aria-label="Edit" onClick={() => openEditDialog(row)}><Edit16Regular className="size-4 text-blue-600 dark:text-blue-400" /></button>
              <button className="admin-table-icon-button" data-variant="danger" aria-label="Delete" onClick={() => openDeleteDialog(row)}><Delete16Regular className="size-4 text-red-600 dark:text-red-400" /></button>
            </div>
          ) }] : []),
        ]}
        itemsPerPage={20}
        loading={loading}
        emptyContent={isMobilePunchesSection ? (
          <div className="flex min-h-32 flex-col items-center justify-center gap-3 whitespace-normal px-6 py-8 text-center">
            <IconBadge icon={Phone20Regular} size="empty" tone="muted" />
            <p className="text-sm font-semibold text-foreground">
              {opsStatusFilter ? "No punches match this status" : "No mobile punches yet"}
            </p>
          </div>
        ) : isDevicesSection ? (
          <div className="flex min-h-32 flex-col items-center justify-center gap-3 whitespace-normal px-6 py-8 text-center">
            <IconBadge icon={Desktop20Regular} size="empty" tone="muted" />
            <p className="text-sm font-semibold text-foreground">
              {deviceFiltersActive ? "No devices match these filters" : "No devices yet"}
            </p>
            {deviceFiltersActive ? (
              <Button type="button" appearance="secondary" size="small" onClick={resetDeviceFilters}>
                Reset filters
              </Button>
            ) : null}
          </div>
        ) : isDeviceSyncLogsSection ? (
          <div className="flex min-h-32 flex-col items-center justify-center gap-2 whitespace-normal px-6 py-8 text-center">
            <span className="inline-flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
              <ArrowSync20Regular />
            </span>
            <p className="text-sm font-semibold text-foreground">No sync activity yet</p>
            <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
              Sync attempts will appear here after a terminal exchanges workforce data.
            </p>
          </div>
        ) : ATTENDANCE_SETUP_SECTIONS.has(activeSection) ? (
          <div className="flex min-h-32 flex-col items-center justify-center gap-2 whitespace-normal px-6 py-8 text-center">
            <span className="inline-flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Settings20Regular />
            </span>
            <p className="text-sm font-semibold text-foreground">No {sectionDisplayTitle.toLowerCase()} configured</p>
            <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
              Create the first record to start configuring this part of attendance setup.
            </p>
          </div>
        ) : undefined}
        enableColumnVisibility={activeSection === "devices"}
        hiddenColumnKeys={activeSection === "devices" ? ["device_code"] : []}
        storageKey={`attendance-${activeSection}`}
      />
      ) : null}
      </PageShellBody>
    </PageShell>
  )
}
