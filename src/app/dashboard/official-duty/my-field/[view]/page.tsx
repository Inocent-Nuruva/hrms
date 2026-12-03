import { redirect } from "next/navigation"

import {
  FieldSelfView,
  type FieldSelfTab,
} from "@/components/dashboard/field-self-view"

const ALLOWED_VIEWS = new Set<FieldSelfTab>(["visits", "plans", "follow-ups"])

interface SelfFieldViewPageProps {
  params: Promise<{
    view: string
  }>
  searchParams: Promise<{ plan?: string }>
}

export default async function SelfFieldViewPage({ params, searchParams }: SelfFieldViewPageProps) {
  const [{ view }, { plan }] = await Promise.all([params, searchParams])
  const normalized = view?.toLowerCase() as FieldSelfTab
  if (!ALLOWED_VIEWS.has(normalized)) {
    redirect("/dashboard/official-duty/my-field/visits")
  }
  return <FieldSelfView activeTab={normalized} planFilter={/^\d+$/.test(plan ?? "") ? plan : undefined} />
}
