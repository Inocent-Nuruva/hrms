import { notFound } from "next/navigation"
import { OrganizationPortfolioWorkspace } from "@/components/dashboard/organization-portfolio-workspace"

export const metadata = { title: "Group reporting and imports" }

export default async function OrganizationPortfolioPage({ params }: { params: Promise<{ organizationId: string }> }) {
  const { organizationId } = await params
  const id = Number(organizationId)
  if (!/^[1-9]\d{0,9}$/.test(organizationId) || id > 2_147_483_647) notFound()
  return <OrganizationPortfolioWorkspace organizationId={id} />
}
