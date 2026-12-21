import { DashboardSectionRootRedirect } from "@/components/dashboard/dashboard-section-root-redirect"
import { attendanceLandingTabGroups } from "@/lib/dashboard-sections"

export default function AttendanceIndexPage() {
  return (
    <DashboardSectionRootRedirect
      groups={attendanceLandingTabGroups}
    />
  )
}
