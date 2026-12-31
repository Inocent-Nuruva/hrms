import { redirect } from "next/navigation"

import {
  EmployeeRequestsView,
  type RequestsSelfTab,
} from "@/components/dashboard/employee-requests-view"

const ALLOWED_VIEWS = new Set<RequestsSelfTab>([
  "actions",
  "timeline",
  "documents",
  "profile-changes",
  "resignation",
])

interface SelfRequestsViewPageProps {
  params: Promise<{
    view: string
  }>
  searchParams: Promise<{ action_item?: string | string[] }>
}

export default async function SelfRequestsViewPage({ params, searchParams }: SelfRequestsViewPageProps) {
  const { view } = await params
  const normalized = view?.toLowerCase() as RequestsSelfTab
  if (normalized === "documents") {
    redirect("/dashboard/me/documents")
  }
  if (!ALLOWED_VIEWS.has(normalized)) {
    redirect("/dashboard/me/requests/actions")
  }
  const { action_item: requestedAction } = await searchParams
  const actionItemId = typeof requestedAction === "string" && /^[1-9]\d{0,9}$/.test(requestedAction) ? requestedAction : undefined
  return <EmployeeRequestsView activeTab={normalized} actionItemId={actionItemId} />
}
