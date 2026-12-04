import { Suspense } from "react"

import { PayrollEnrollmentView } from "@/components/dashboard/payroll-enrollment/payroll-enrollment-view"

export default function PayrollApprovalsPage() {
  return (
    <Suspense fallback={null}>
      <PayrollEnrollmentView approvalsOnly />
    </Suspense>
  )
}
