import { redirect } from "next/navigation"

import { AttendanceActivityClient } from "@/components/dashboard/attendance-activity-client"
import { AttendanceManagementClient } from "@/components/dashboard/attendance-management-client"
import { HrAttendanceCorrectionApprovalsView } from "@/components/dashboard/hr-attendance-correction-approvals-view"
import { ScheduleManagementClient } from "@/components/dashboard/schedule-management-client"
import { AttendanceExemptionsClient } from "@/components/dashboard/attendance-exemptions-client"
import { OvertimeRequestsPanel } from "@/components/dashboard/overtime-requests-panel"
import { AttendancePeriodsView } from "@/components/dashboard/attendance-periods-view"
import { AttendancePunchImportView } from "@/components/dashboard/attendance-punch-import-view"
import { AttendanceScopeAssignmentsView } from "@/components/dashboard/attendance-scope-assignments-view"
import { AttendanceRestDayRotationView } from "@/components/dashboard/attendance-rest-day-rotation-view"
import { AttendanceScheduleRequestsView } from "@/components/dashboard/attendance-schedule-requests-view"
import { AttendanceOverviewView } from "@/components/dashboard/attendance-overview-view"
import { AttendanceConfigurationVersionsView } from "@/components/dashboard/attendance-configuration-versions-view"
import { WorkforceWorkingTimeView } from "@/components/dashboard/workforce-working-time-view"

const ALLOWED_VIEWS = new Set([
  "settings",
  "policies",
  "devices",
  "checkpoints",
  "holiday-groups",
  "geofences",
  "wifi-networks",
  "mobile-punches",
  "doors",
  "templates",
  "organizations",
  "groups",
  "holidays",
  "device-sync-logs",
  "daily-summaries",
  "overview",
  "configuration-versions",
  "working-time",
  "processing-exceptions",
  "recalculation-jobs",
  "unmatched-logs",
  "today",
  "punch-action",
  "attendance-history",
  "schedule-preview",
  "corrections",
  "correction-requests",
  "overtime",
  "shifts",
  "shift-breaks",
  "shift-assignments",
  "shift-schedules",
  "timetable-generated-schedules",
  "shift-rotation-groups",
  "shift-rotation-rules",
  "timetables",
  "timetable-days",
  "timetable-shift-rules",
  "timetable-holiday-rules",
  "timetable-rotations",
  "timetable-rotation-rules",
  "employee-timetables",
  "work-from-home-requests",
  "exemptions",
  "periods",
  "punch-imports",
  "scope-assignments",
  "rest-day-rotations",
  "schedule-change-requests",
  "my-schedule-requests",
])

const ACCESS_CONTROL_ATTENDANCE_VIEWS = new Set([
  "devices",
  "doors",
  "templates",
  "organizations",
  "groups",
])

const SCHEDULE_ATTENDANCE_VIEWS = new Set([
  "shifts",
  "shift-breaks",
  "shift-assignments",
  "shift-schedules",
  "timetable-generated-schedules",
  "shift-rotation-groups",
  "shift-rotation-rules",
  "timetables",
  "timetable-days",
  "timetable-shift-rules",
  "timetable-holiday-rules",
  "timetable-rotations",
  "timetable-rotation-rules",
  "employee-timetables",
])

const ACTIVITY_ATTENDANCE_VIEWS = new Set([
  "daily-summaries",
  "processing-exceptions",
  "recalculation-jobs",
  "unmatched-logs",
  "today",
  "punch-action",
  "attendance-history",
  "schedule-preview",
  "corrections",
])

interface AttendanceViewPageProps {
  params: Promise<{
    view: string
  }>
  searchParams?: Promise<{ tab?: string; device_id?: string | string[] }>
}

export default async function AttendanceViewPage({ params, searchParams }: AttendanceViewPageProps) {
  const { view } = await params
  const sp = await searchParams || {}
  const normalized = view?.toLowerCase()

  if (ACCESS_CONTROL_ATTENDANCE_VIEWS.has(normalized)) {
    redirect(`/dashboard/access-control/${normalized}`)
  }

  if (normalized === "biometric-access") {
    const devicesPath = "/dashboard/access-control/devices"
    const deviceId = sp.device_id
    redirect(
      typeof deviceId === "string" && /^[1-9]\d*$/.test(deviceId) && Number.isSafeInteger(Number(deviceId))
        ? `${devicesPath}/${deviceId}?tab=biometric-access`
        : devicesPath,
    )
  }

  // Business trips live under Leave Management now.
  if (normalized === "business-trips") {
    redirect("/dashboard/official-duty/business-trips")
  }

  // Punch history is covered by attendance history.
  if (normalized === "punch-history") {
    redirect("/dashboard/attendance/attendance-history")
  }

  // Today is presented as the live hero inside Attendance History so personal
  // attendance has one focused workspace instead of a duplicate Overview tab.
  if (normalized === "today") {
    redirect("/dashboard/attendance/attendance-history")
  }

  if (normalized === "settings") {
    redirect("/dashboard/attendance/policies")
  }

  // Today's Attendance was folded into Daily Summaries; keep old links working.
  if (normalized === "operations-today") {
    redirect("/dashboard/attendance/daily-summaries")
  }

  if (!ALLOWED_VIEWS.has(normalized)) {
    redirect("/dashboard/attendance")
  }

  if (normalized === "correction-requests") {
    return <HrAttendanceCorrectionApprovalsView />
  }

  if (normalized === "overtime") {
    return <OvertimeRequestsPanel />
  }

  if (normalized === "work-from-home-requests") {
    redirect("/dashboard/official-duty/work-from-home")
  }

  if (normalized === "exemptions") {
    return <AttendanceExemptionsClient />
  }

  if (normalized === "periods") return <AttendancePeriodsView />
  if (normalized === "overview") return <AttendanceOverviewView />
  if (normalized === "configuration-versions") return <AttendanceConfigurationVersionsView />
  if (normalized === "working-time") return <WorkforceWorkingTimeView />
  if (normalized === "punch-imports") return <AttendancePunchImportView />
  if (normalized === "scope-assignments") return <AttendanceScopeAssignmentsView />
  if (normalized === "rest-day-rotations") return <AttendanceRestDayRotationView />
  if (normalized === "schedule-change-requests") return <AttendanceScheduleRequestsView mine={false} />
  if (normalized === "my-schedule-requests") return <AttendanceScheduleRequestsView mine />

  if (SCHEDULE_ATTENDANCE_VIEWS.has(normalized)) {
    return <ScheduleManagementClient section={normalized} />
  }

  if (ACTIVITY_ATTENDANCE_VIEWS.has(normalized)) {
    const tab = sp.tab || normalized;
    return <AttendanceActivityClient section={tab} />
  }

  return <AttendanceManagementClient section={normalized} />
}
