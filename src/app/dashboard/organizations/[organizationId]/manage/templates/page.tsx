import { notFound } from "next/navigation"
import { PublishHrTemplates } from "@/components/dashboard/central-hr-template-workspace"

export const metadata = { title: "Publish HR templates" }

export default async function OrganizationTemplatesPage({
  params,
}: {
  params: Promise<{ organizationId: string }>
}) {
  const { organizationId } = await params
  const id = Number(organizationId)
  if (!/^[1-9]\d{0,9}$/.test(organizationId) || id > 2_147_483_647) notFound()
  return <PublishHrTemplates organizationId={id} />
}
