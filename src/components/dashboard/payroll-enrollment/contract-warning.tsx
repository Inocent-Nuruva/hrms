"use client"

import Link from "next/link"

import { formatDate } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canAccessDashboardRoute, canPerformPermission } from "@/lib/dashboard-permissions"
import type { PayrollContractWarning } from "@/lib/payroll-enrollment-api"

export function ContractWarningLink({ href }: { href: string }) {
  const actor = useDashboardActor()
  if (!canPerformPermission(actor.permissionLabels, "employment_contracts:manage") ||
      !canAccessDashboardRoute(href.split("?")[0], actor.permissionLabels, actor.accessMode)) return null

  return (
    <Link
      href={href}
      className="text-sm font-medium text-primary underline underline-offset-2"
      onClick={(event) => event.stopPropagation()}
    >
      Review employment contracts
    </Link>
  )
}

export function ContractWarningNotice({ warning }: { warning: PayrollContractWarning | null | undefined }) {
  if (!warning) return null

  return (
    <div className="space-y-1 whitespace-normal text-sm">
      <p className="font-semibold text-amber-700 dark:text-amber-300">{warning.title}</p>
      <p>{warning.message}</p>
      <p className="text-xs text-muted-foreground">
        Payroll dates {formatDate(warning.periodStart)} to {formatDate(warning.periodEnd)}
      </p>
      <ContractWarningLink href={warning.fixHref} />
    </div>
  )
}
