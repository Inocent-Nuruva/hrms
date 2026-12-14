import { redirect } from "next/navigation"

import { AccessControlActivityClient } from "@/components/dashboard/access-control-activity-client"
import { AccessControlManagementClient } from "@/components/dashboard/access-control-management-client"
import { AttendanceManagementClient } from "@/components/dashboard/attendance-management-client"

interface AccessControlViewPageProps {
  params: Promise<{
    view: string
  }>
}

export default async function AccessControlViewPage({
  params,
}: AccessControlViewPageProps) {
  const { view } = await params
  const normalized = view?.toLowerCase()

  const redirectMap: Record<string, string> = {
    doors: "/dashboard/access-control/devices",
    roles: "/dashboard/roles",
    permissions: "/dashboard/permissions",
  }

  if (redirectMap[normalized]) {
    redirect(redirectMap[normalized])
  }

  if (normalized === "devices") {
    return <AttendanceManagementClient section="devices" />
  }

  if (
    ["access-credentials", "audit-logs", "device-command-logs", "hikvision-sync-logs"].includes(
      normalized
    )
  ) {
    return <AccessControlActivityClient section={normalized} moduleTitle="Access Control" />
  }

  if (normalized === "templates" || normalized === "organizations" || normalized === "groups" || normalized === "week-plans") {
    return <AccessControlManagementClient section={normalized} moduleTitle="Access Control" />
  }

  redirect("/dashboard/access-control")
}
