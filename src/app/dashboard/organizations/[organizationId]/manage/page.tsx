import { notFound } from "next/navigation"
import { OrganizationManagementView } from "@/components/dashboard/organization-management-view"

export const metadata = { title: "Manage organization" }

export default async function OrganizationManagementPage({
  params,
}: {
  params: Promise<{ organizationId: string }>
}) {
  const { organizationId } = await params
  const id = Number(organizationId)
  if (!/^[1-9]\d{0,9}$/.test(organizationId) || id > 2_147_483_647) notFound()
  return <OrganizationManagementView organizationId={id} />
}
