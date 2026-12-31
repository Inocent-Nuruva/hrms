import { notFound } from "next/navigation"
import { OrganizationWorkforceView } from "@/components/dashboard/organization-workforce-view"

export const metadata = { title: "Organization workforce" }

export default async function OrganizationWorkforcePage({
  params,
}: {
  params: Promise<{ organizationId: string }>
}) {
  const { organizationId } = await params
  const id = Number(organizationId)
  if (!/^[1-9]\d{0,9}$/.test(organizationId) || id > 2_147_483_647) notFound()
  return <OrganizationWorkforceView organizationId={id} />
}
