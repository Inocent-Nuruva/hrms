import { redirect } from "next/navigation"
import { NotificationsView } from "@/components/dashboard/notifications-view"
import { UnifiedReportsView } from "@/components/dashboard/unified-reports-view"
import { ScheduledReportingView } from "@/components/dashboard/scheduled-reporting-view"
import { RecruitmentView } from "@/components/dashboard/recruitment-view"
import { DashboardSectionTabs } from "@/components/dashboard/dashboard-section-tabs"
import { employeeSectionTabGroups } from "@/lib/dashboard-sections"
import { MovementOperationsView } from "@/components/dashboard/movement-operations-view"

const ALLOWED_VIEWS = new Set([
  "promotion",
  "recruitment",
  "payroll",
  "reports",
  "scheduled-reporting",
  "notifications",
  "broadcast",
])

interface OperationsViewPageProps {
  params: Promise<{
    view: string
  }>
}

export default async function OperationsViewPage({
  params,
}: OperationsViewPageProps) {
  const { view } = await params
  const normalized = view?.toLowerCase()

  if (!ALLOWED_VIEWS.has(normalized)) {
    redirect("/dashboard/operations/reports")
  }

  if (normalized === "promotion") {
    return <MovementOperationsView activeTab="cases" />
  }

  if (normalized === "payroll") {
    // The legacy payroll workspace was replaced by Payroll → Setup.
    redirect("/dashboard/payroll/setup")
  }

  if (normalized === "recruitment") {
    // Recruitment is part of Employees → Joining & onboarding, so it keeps the
    // same section menu as Invite, Registration, Onboarding and Contracts.
    return (
      <div className="flex min-w-0 max-w-full flex-col gap-0">
        <DashboardSectionTabs groups={employeeSectionTabGroups} />
        <div className="min-w-0 max-w-full">
          <RecruitmentView />
        </div>
      </div>
    )
  }

  if (normalized === "reports") {
    return <UnifiedReportsView />
  }

  if (normalized === "scheduled-reporting") {
    return <ScheduledReportingView />
  }

  if (normalized === "notifications") {
    return <NotificationsView />
  }

  if (normalized === "broadcast") {
    redirect("/dashboard/operations/broadcasts")
  }

  return null
}
