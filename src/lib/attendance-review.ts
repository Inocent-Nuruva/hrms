import {
  adminRequest,
  listHrAttendanceCorrectionApprovalRequests,
  listHrOvertimeRequests,
  listManagerOvertimeRequests,
} from "@/lib/admin-api"
import { hasPermission, SELF_SERVICE_REVIEW_ROUTE_PERMISSION } from "@/lib/dashboard-permissions"

const REVIEW_CHANGED = "attendance-review-changed"
const root = "/dashboard/attendance"

type QueueCounts = {
  schedule_requests?: number
  mobile_punches?: number
  punch_problems?: number
  unlinked_people?: number
}

/** Tells the To Review tabs to count again after something was decided. */
export function notifyAttendanceReviewChanged() {
  window.dispatchEvent(new Event(REVIEW_CHANGED))
}

export function onAttendanceReviewChanged(listener: () => void) {
  window.addEventListener(REVIEW_CHANGED, listener)
  return () => window.removeEventListener(REVIEW_CHANGED, listener)
}

/**
 * Items waiting for this person, by page. A queue that cannot be counted is
 * left out, so a failed count never reads as "nothing to do".
 */
export async function loadAttendanceReviewCounts({
  token,
  permissionLabels,
  employeeLinked,
}: {
  token: string
  permissionLabels: string[]
  employeeLinked: boolean
}): Promise<Record<string, number>> {
  const skip = Promise.resolve(undefined)
  const [queues, corrections, managerOvertime, hrOvertime] = await Promise.allSettled([
    adminRequest<QueueCounts>("/api/attendance/review/counts", { token, cacheTtlMs: 0 }),
    hasPermission(permissionLabels, SELF_SERVICE_REVIEW_ROUTE_PERMISSION)
      ? listHrAttendanceCorrectionApprovalRequests(token, { limit: 1 })
      : skip,
    employeeLinked ? listManagerOvertimeRequests(token) : skip,
    hasPermission(permissionLabels, "overtime_requests:hr-review") ? listHrOvertimeRequests(token) : skip,
  ])
  const waiting = queues.status === "fulfilled" ? queues.value : {}
  const overtime = [managerOvertime, hrOvertime].flatMap((result) => result.status === "fulfilled" ? result.value ?? [] : [])
  const overtimeFailed = managerOvertime.status === "rejected" || hrOvertime.status === "rejected"
  const counts: Record<string, number | null | undefined> = {
    [`${root}/correction-requests`]: corrections.status === "fulfilled" ? corrections.value?.total : undefined,
    [`${root}/schedule-change-requests`]: waiting.schedule_requests,
    [`${root}/overtime`]: overtimeFailed && !overtime.length ? undefined : new Set(overtime.map(({ id }) => String(id))).size,
    [`${root}/mobile-punches`]: waiting.mobile_punches,
    [`${root}/processing-exceptions`]: waiting.punch_problems,
    [`${root}/unmatched-logs`]: waiting.unlinked_people,
  }
  return Object.fromEntries(Object.entries(counts).filter((entry): entry is [string, number] => typeof entry[1] === "number"))
}
