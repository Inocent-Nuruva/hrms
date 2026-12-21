import { DashboardSectionTabs } from "@/components/dashboard/dashboard-section-tabs"
import { selfFinanceSectionTabGroups } from "@/lib/dashboard-sections"

export default function SelfFinanceLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-col">
      <DashboardSectionTabs groups={selfFinanceSectionTabGroups} ariaLabel="My Finance sections" />
      <div className="min-w-0">{children}</div>
    </div>
  )
}
