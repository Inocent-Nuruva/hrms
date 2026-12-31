"use client"

import Link from "next/link"
import { CompanyLegalForm } from "@/components/dashboard/contracts/contract-settings"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { readAccessToken } from "@/lib/contracts-api"
import {
  canPerformPermission,
  canAccessDashboardRoute,
  EMPLOYMENT_CONTRACT_MANAGE_PERMISSION,
} from "@/lib/dashboard-permissions"

const structure = [
  { label: "Branches", url: "/dashboard/branches" },
  { label: "Departments", url: "/dashboard/departments" },
  { label: "Positions", url: "/dashboard/positions" },
  { label: "Employee numbering", url: "/dashboard/structure/numbering" },
]

export default function CompanyProfilePage() {
  const actor = useDashboardActor()
  if (!actor.ready) return null

  const permissions = actor.companyWidePermissionLabels ?? []
  const canEdit = canPerformPermission(permissions, EMPLOYMENT_CONTRACT_MANAGE_PERMISSION)
  if (!canEdit)
    return <p className="p-4 text-sm">Company profile requires company-wide permission.</p>

  const token = readAccessToken()
  if (!token) return null
  return (
    <section className="grid gap-4 p-4 sm:p-6">
      <h1 className="text-xl font-semibold">Company profile</h1>
      <div className="flex flex-wrap gap-3">
        {structure
          .filter(({ url }) =>
            canAccessDashboardRoute(url, actor.permissionLabels, actor.accessMode),
          )
          .map(({ label, url }) => (
            <Link
              key={url}
              href={url}
              className="rounded-md border px-3 py-2 text-sm hover:bg-muted"
            >
              {label}
            </Link>
          ))}
      </div>
      <CompanyLegalForm key={token} token={token} canEdit={canEdit} profileOnly />
    </section>
  )
}
