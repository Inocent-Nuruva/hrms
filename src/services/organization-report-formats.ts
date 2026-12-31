export const organizationReportFormats = [
  ["csv", "CSV", "text/csv"],
  ["xlsx", "Excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  ["pdf", "PDF", "application/pdf"],
] as const

export type OrganizationReportFormat = (typeof organizationReportFormats)[number][0]

export function organizationReportContentType(format: OrganizationReportFormat) {
  return organizationReportFormats.find(([value]) => value === format)![2]
}
