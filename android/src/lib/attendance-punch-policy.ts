export function canQueueAttendancePunch(policy: Record<string, unknown>, error: unknown, qrToken: unknown) {
  if (policy.allow_mobile_punches === false || policy.allow_offline_punches !== true || qrToken) return false;
  return error instanceof TypeError ||
    (error instanceof Error && /network request failed|failed to fetch|network error/i.test(error.message));
}
