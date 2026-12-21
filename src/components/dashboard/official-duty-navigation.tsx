"use client"

import { usePathname } from "next/navigation"
import { DashboardSectionTabs } from "@/components/dashboard/dashboard-section-tabs"
import { officialDutySectionTabGroups } from "@/lib/dashboard-sections"

const root = "/dashboard/official-duty"

export function OfficialDutyNavigation() {
  const path = usePathname()
  const activePath = path === root + "/team-activities" ? root + "/daily-activities"
    : path?.startsWith(root + "/field") || path?.startsWith(root + "/my-field") ? root + "/activities"
    : path

  return (
    <DashboardSectionTabs
      ariaLabel="Official Duty & Activities"
      groups={officialDutySectionTabGroups}
      activePath={activePath ?? undefined}
      hideOnPaths={[root]}
    />
  )
}
