import { DashboardSectionTabs } from "@/components/dashboard/dashboard-section-tabs"
import { officialDutySectionTabGroups } from "@/lib/dashboard-sections"

export default function OfficialDutyLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0">
      <DashboardSectionTabs
        groups={officialDutySectionTabGroups}
        showGroupNavigation
        hideOnPaths={["/dashboard/official-duty"]}
      />
      <div className="min-w-0">{children}</div>
    </div>
  )
}
