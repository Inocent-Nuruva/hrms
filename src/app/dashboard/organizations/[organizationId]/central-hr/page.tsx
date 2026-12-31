import { notFound } from "next/navigation"
import { CentralHrWorkspace } from "@/components/dashboard/central-hr-workspace"

export const metadata = { title: "Central HR workspace" }

export default async function CentralHrPage({
  params,
}: {
  params: Promise<{ organizationId: string }>
}) {
  const { organizationId } = await params
  const id = Number(organizationId)
  if (!/^[1-9]\d{0,9}$/.test(organizationId) || id > 2_147_483_647) notFound()
  return <CentralHrWorkspace organizationId={id} />
}
