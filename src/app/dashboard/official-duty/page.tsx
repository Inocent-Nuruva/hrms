import { DashboardSectionRootRedirect } from "@/components/dashboard/dashboard-section-root-redirect"
import { officialDutySectionTabGroups } from "@/lib/dashboard-sections"

export default function OfficialDutyPage() {
  return <DashboardSectionRootRedirect groups={officialDutySectionTabGroups} />
}
