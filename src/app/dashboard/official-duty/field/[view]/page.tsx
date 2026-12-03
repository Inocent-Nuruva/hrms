import { redirect } from "next/navigation"

import {
  FieldOperationsView,
  type FieldOpsTab,
} from "@/components/dashboard/field-operations-view"

const ALLOWED_VIEWS = new Set<FieldOpsTab>([
  "overview",
  "visits",
  "map",
  "parties",
  "setup",
])

interface FieldViewPageProps {
  params: Promise<{
    view: string
  }>
  searchParams: Promise<{ plan?: string }>
}

export default async function FieldViewPage({ params, searchParams }: FieldViewPageProps) {
  const [{ view }, { plan }] = await Promise.all([params, searchParams])
  const normalized = view?.toLowerCase() as FieldOpsTab
  if (!ALLOWED_VIEWS.has(normalized)) {
    redirect("/dashboard/official-duty/field")
  }
  return <FieldOperationsView activeTab={normalized} planFilter={/^\d+$/.test(plan ?? "") ? plan : undefined} />
}
