"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { ProfileLoadingState } from "@/components/dashboard/employee-profile/profile-kit"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canPerformPermission, PAYROLL_ACTIVATION_ROUTE_PERMISSION, PAYROLL_CUTOVER_ROUTE_PERMISSION, PAYROLL_ENROLLMENT_ROUTE_PERMISSION, PAYROLL_OPENING_BALANCE_ROUTE_PERMISSION, PAYROLL_ROUTE_PERMISSION } from "@/lib/dashboard-permissions"

export default function PayrollPage() {
  const router = useRouter()
  const { ready, permissionLabels } = useDashboardActor()
  useEffect(() => {
    if (!ready) return
    const path = canPerformPermission(permissionLabels, PAYROLL_ROUTE_PERMISSION) ? "setup"
      : canPerformPermission(permissionLabels, PAYROLL_ENROLLMENT_ROUTE_PERMISSION) ? "enrollment"
      : canPerformPermission(permissionLabels, PAYROLL_ACTIVATION_ROUTE_PERMISSION) ? "activation"
      : canPerformPermission(permissionLabels, PAYROLL_OPENING_BALANCE_ROUTE_PERMISSION) ? "opening-balances"
      : canPerformPermission(permissionLabels, PAYROLL_CUTOVER_ROUTE_PERMISSION) ? "cutover"
      : "approvals"
    router.replace(`/dashboard/payroll/${path}`)
  }, [ready, permissionLabels, router])

  return <ProfileLoadingState label="Opening payroll…" />
}
