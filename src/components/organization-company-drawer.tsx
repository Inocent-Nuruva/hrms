"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import {
  listOrganizationCompanies,
  type AuthorizedOrganization,
  type OrganizationCompany,
} from "@/services/organization-access"

export function OrganizationCompanyDrawer({
  organization,
  token,
  activeCompanyId,
  switching,
  onClose,
  onEnter,
}: {
  organization: AuthorizedOrganization
  token: string
  activeCompanyId?: number
  switching: boolean
  onClose: () => void
  onEnter: (companyId: number) => void
}) {
  const [companies, setCompanies] = useState<OrganizationCompany[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    listOrganizationCompanies(token, organization.id, controller.signal).then(
      (result) => { if (!controller.signal.aborted) setCompanies(result) },
      (failure: unknown) => {
        if (!controller.signal.aborted) {
          setError(failure instanceof Error ? failure.message : "Could not load the company directory.")
        }
      },
    )
    return () => controller.abort()
  }, [organization.id, token])

  return (
    <AppDrawer open onOpenChange={(open) => { if (!open) onClose() }} title={organization.name} description="Company directory" busy={switching}>
      {organization.canManageAppointments ? (
        <Link
          href={`/dashboard/organizations/${organization.id}/manage`}
          className="mb-4 mr-2 inline-flex rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted"
          onClick={onClose}
        >
          Manage organization
        </Link>
      ) : null}
      {organization.canViewWorkforceReport ? (
        <Link
          href={`/dashboard/organizations/${organization.id}/workforce`}
          className="mb-4 inline-flex rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted"
          onClick={onClose}
        >
          Workforce overview
        </Link>
      ) : null}
      {organization.canUseCentralHr ? (
        <Link
          href={`/dashboard/organizations/${organization.id}/central-hr`}
          className="mb-4 mr-2 inline-flex rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted"
          onClick={onClose}
        >
          Central HR workspace
        </Link>
      ) : null}
      {organization.canUseCentralHr ? (
        <Link
          href={`/dashboard/organizations/${organization.id}/portfolio`}
          className="mb-4 mr-2 inline-flex rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted"
          onClick={onClose}
        >
          Group reporting and imports
        </Link>
      ) : null}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {!error && companies === null ? <p role="status" className="text-sm text-muted-foreground">Loading companies…</p> : null}
      {companies?.length === 0 ? <p className="text-sm text-muted-foreground">No companies are available in this directory.</p> : null}
      {companies?.length ? (
        <ul className="divide-y divide-border">
          {companies.map((company) => (
            <li key={company.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span className="text-sm font-medium">{company.name}</span>
              {company.id === activeCompanyId ? (
                <span className="text-sm text-muted-foreground">Active company</span>
              ) : company.canEnter ? (
                <Button variant="outline" disabled={switching} onClick={() => onEnter(company.id)}>
                  Switch company
                </Button>
              ) : (
                <span className="text-sm text-muted-foreground">Directory access</span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </AppDrawer>
  )
}
