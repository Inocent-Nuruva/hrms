"use client"

import { usePathname } from "next/navigation"

import { DashboardSectionTabs } from "@/components/dashboard/dashboard-section-tabs"
import { attendanceWorkspaceSectionTabGroups } from "@/lib/dashboard-sections"

export function AttendanceSectionTabs() {
  const pathname = usePathname() ?? ""
  const activePath = pathname === "/dashboard/attendance/punch-action"
    ? "/dashboard/attendance/attendance-history"
    : pathname
  const group = attendanceWorkspaceSectionTabGroups.find(({ items }) =>
    items.some(({ url }) => activePath === url || activePath.startsWith(`${url}/`)),
  )

  if (!group) return null

  return (
    <DashboardSectionTabs
      groups={[group]}
      activePath={activePath}
      ariaLabel={`${group.title} pages`}
    />
  )
}
