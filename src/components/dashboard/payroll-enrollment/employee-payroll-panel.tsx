"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { ProfileErrorState, ProfileInfoCard } from "@/components/dashboard/employee-profile/profile-kit"
import { PayrollEmployeeSalaryDialog } from "@/components/dashboard/payroll-employee-salary-dialog"
import { formatDate, formatMoney, useSetupData } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { Button } from "@/components/ui/button"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { payrollEnrollmentApi } from "@/lib/payroll-enrollment-api"
import { payrollSetupApi } from "@/lib/payroll-setup-api"
import { EnrollEmployeesDrawer } from "./enroll-employees-drawer"
import { EnrollmentStatusTag, OnHoldTag, enrollmentUrl, useEnrollmentPermissions } from "./payroll-enrollment-kit"

export function EmployeePayrollPanel({ employeeId, employeeName }: { employeeId: number; employeeName: string }) {
  const router = useRouter()
  const permissions = useEnrollmentPermissions()
  const actor = useDashboardActor()
  const has = (permission: string) => canPerformPermission(actor.permissionLabels, permission)
  const readSalary = actor.ready && (has("employee_salary:read") || permissions.canRead)
  const [creating, setCreating] = React.useState(false)
  const [salaryOpen, setSalaryOpen] = React.useState(false)
  const current = useSetupData((token) => payrollEnrollmentApi.forEmployee(token, employeeId), permissions.ready && permissions.canRead, String(employeeId))
  const enrollment = current.data
  const previewId = enrollment && ["ACTIVE", "SCHEDULED"].includes(enrollment.status) ? enrollment.id : null
  const preview = useSetupData((token) => payrollEnrollmentApi.preview(token, previewId!), !!previewId, String(previewId))
  const structures = useSetupData((token) => payrollSetupApi.listStructures(token, "all"), salaryOpen)
  if (!permissions.canRead && !readSalary) return null
  const amounts = preview.data?.preview
  const canStart = permissions.canWrite && !current.loading && !current.error && (!enrollment || enrollment.status === "ACTIVE")

  return (
    <ProfileInfoCard title="Payroll & compensation" actions={
      <div className="flex flex-wrap gap-2">
        {readSalary ? <Button appearance="secondary" onClick={() => setSalaryOpen(true)}>Salary record</Button> : null}
        {enrollment ? <Button appearance="secondary" onClick={() => router.push(enrollmentUrl(enrollment.id))}>
          {["DRAFT", "RETURNED", "REJECTED"].includes(enrollment.status) && permissions.canWrite ? "Resume enrollment" : "View enrollment"}
        </Button> : null}
        {canStart ? <Button appearance="primary" onClick={() => setCreating(true)}>
          {enrollment ? "Prepare replacement" : "Enroll employee"}
        </Button> : null}
      </div>
    }>
      {permissions.canRead ? current.error ? (
        <ProfileErrorState message={current.error} onRetry={() => void current.reload()} />
      ) : current.loading ? <p className="text-sm text-muted-foreground">Loading payroll enrollment…</p>
        : !enrollment ? <p className="text-sm text-muted-foreground">Not enrolled in payroll.</p>
        : <>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <EnrollmentStatusTag status={enrollment.status} />
            <OnHoldTag record={enrollment} />
            <span>{enrollment.calendarName} · {formatDate(enrollment.effectiveFrom)}</span>
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            {[
              ["Basic salary", enrollment.baseSalary],
              ["Estimated gross", amounts?.grossPay],
              ["Estimated net", amounts?.netPay],
              ["Estimated employer cost", amounts?.employerCost],
            ].filter(([, amount]) => amount != null).map(([label, amount]) => (
              <div key={label}><dt className="text-muted-foreground">{label}</dt>
                <dd className="font-semibold tabular-nums">{formatMoney(amount!, enrollment.currency)}</dd>
              </div>
            ))}
          </dl>
        </> : null}
      {creating ? <EnrollEmployeesDrawer employee={{ id: employeeId, name: employeeName }}
        onClose={() => setCreating(false)}
        onCreated={(id) => { setCreating(false); router.push(enrollmentUrl(id)) }}
        onBulkDone={() => void current.reload()} /> : null}
      {salaryOpen ? <PayrollEmployeeSalaryDialog open drawer employeeId={String(employeeId)} employeeLabel={employeeName}
        onOpenChange={setSalaryOpen} structures={structures.data ?? []}
        canEdit={has("employee_salary:assign")} canStartRevision={has("employee_movements:create")}
        canApprove={has("payroll:salary-approve")} onChanged={() => void current.reload()} /> : null}
    </ProfileInfoCard>
  )
}
