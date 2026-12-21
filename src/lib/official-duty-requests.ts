import { getSessionSnapshot } from "@/lib/auth-session-store"

export type WorkFromHomeRequest = {
  id: number;
  employee_id: number;
  employee_name?: string | null;
  start_date: string;
  end_date: string;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  review_comment?: string | null;
  reviewed_at?: string | null;
  approval_stage?: string | null;
  waiting_on?: string | null;
  requested_days?: number;
  used_days?: number;
  unused_days?: number;
  cancelled_at?: string | null;
};

export function readWorkFromHomeRequests(value: unknown): WorkFromHomeRequest[] {
  if (Array.isArray(value)) return value as WorkFromHomeRequest[];
  if (typeof value !== "object" || value === null) return [];
  const record = value as Record<string, unknown>;
  const rows = Array.isArray(record.data) ? record.data : [];
  return rows as WorkFromHomeRequest[];
}

export function workFromHomeError(error: unknown) {
  if (
    error instanceof Error &&
    /databaseName|Cannot read properties of undefined/i.test(error.message)
  ) {
    return "Work-from-home requests are temporarily unavailable. Refresh in a moment.";
  }
  if (error instanceof Error && error.message) return error.message;
  return "The work-from-home request could not be completed.";
}

export function workFromHomeStatusLabel(request: WorkFromHomeRequest) {
  if (request.status === "CANCELLED") {
    return request.reviewed_at ? "returned to office" : "withdrawn";
  }
  return request.status.toLowerCase();
}

function inclusiveDays(start: string, end: string) {
  const startTime = Date.parse(`${start}T00:00:00Z`);
  const endTime = Date.parse(`${end}T00:00:00Z`);
  if (
    !Number.isFinite(startTime) ||
    !Number.isFinite(endTime) ||
    endTime < startTime
  )
    return 0;
  return Math.floor((endTime - startTime) / 86_400_000) + 1;
}

export function workFromHomeUsage(request: WorkFromHomeRequest) {
  const requested =
    request.requested_days ??
    inclusiveDays(request.start_date, request.end_date);
  if (request.status !== "CANCELLED")
    return { requested, used: null, unused: null };
  const cancellationDate =
    request.cancelled_at?.slice(0, 10) || new Date().toISOString().slice(0, 10);
  const usedEnd =
    cancellationDate < request.end_date ? cancellationDate : request.end_date;
  const used =
    cancellationDate < request.start_date
      ? 0
      : inclusiveDays(request.start_date, usedEnd);
  return {
    requested,
    used: request.used_days ?? used,
    unused: request.unused_days ?? Math.max(requested - used, 0),
  };
}

export function getOfficialDutySessionEmployeeId() {
  try {
    const user = getSessionSnapshot().user;
    if (!user) return null;
    const employee =
      typeof user.employee === "object" && user.employee !== null
        ? (user.employee as Record<string, unknown>)
        : null;
    const value = user.employeeId ?? user.employee_id ?? employee?.id;
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}
