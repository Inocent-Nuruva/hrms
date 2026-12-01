import {
  allDashboardSectionTabGroups,
  managementKpiSectionTabGroups,
  personalKpiSectionTabGroups,
  notificationSectionTabGroups,
  toDoQueues,
} from "@/lib/dashboard-sections"

const groups = [
  ...allDashboardSectionTabGroups(),
  ...managementKpiSectionTabGroups,
  ...personalKpiSectionTabGroups,
  ...notificationSectionTabGroups,
]
const tabs = new Map(
  [...groups.flatMap((group) => group.items), ...toDoQueues].map(
    (item) => [item.url, item.title] as const,
  ),
)
const sections = new Set(
  "access-control activities analytics attendance banks branches companies contracts default-avatars definitions departments devices edit employees evaluation-cycles evaluation-templates evaluations field finance forms-feedback groups help identity-audit insights kpi leave leave-management letter-templates location-privacy me movements new offboarding onboarding operations organization organizations overview payroll positions probation profile promotion recommendations reports requests reviews scorecard-templates scorecards scoring-policies settings sms smtp structure team to-do today users roles permissions".split(
    " ",
  ),
)
function label(part: string) {
  return part === "me"
    ? "My workspace"
    : part
        .replace(/-/g, " ")
        .replace(/\b(kpi|sms|smtp)\b/gi, (s) => s.toUpperCase())
        .replace(/^./, (s) => s.toUpperCase())
}
export function workspacePageTitle(path: string) {
  const parts = path.split("/").slice(2).filter(Boolean)
  const names = parts.map(part => sections.has(part) ? label(part) : "Details")
  const known = tabs.get(path)
  const labels = known ? [names[0], known] : names
  return [...new Set(labels.filter(Boolean))].join(" · ") || "Dashboard"
}
