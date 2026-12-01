import { AttendanceSectionTabs } from "@/components/dashboard/attendance-section-tabs"

/**
 * Attendance pages share the Employees frame: the module menu flush under the
 * top bar, then each page in a full-width `PageShell` (which supplies the
 * standard top and side spacing).
 */
export default function AttendanceLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="flex min-w-0 max-w-full flex-col gap-0">
      <AttendanceSectionTabs />
      <div className="min-w-0 max-w-full">{children}</div>
    </div>
  )
}
