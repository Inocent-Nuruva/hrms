export type OperationalReportDomain = "all" | "attendance" | "other"

export function reportBelongsToDomain(category: unknown, domain: OperationalReportDomain) {
  if (domain === "all") return true
  const isAttendance = /\battendance\b/i.test(String(category ?? ""))
  return domain === "attendance" ? isAttendance : !isAttendance
}
