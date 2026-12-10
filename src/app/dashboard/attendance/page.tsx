import { DashboardSectionRootRedirect } from "@/components/dashboard/dashboard-section-root-redirect"
import {
  attendanceSectionTabGroups,
  employeeAttendanceSectionTabGroups,
} from "@/lib/dashboard-sections"

export default function AttendanceIndexPage() {
  return (
    <DashboardSectionRootRedirect
      groups={[...attendanceSectionTabGroups, ...employeeAttendanceSectionTabGroups]}
    />
  )
}
