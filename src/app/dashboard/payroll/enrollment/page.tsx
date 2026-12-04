import { Suspense } from "react"

import { PayrollEnrollmentView } from "@/components/dashboard/payroll-enrollment/payroll-enrollment-view"

export default function PayrollEnrollmentPage() {
  return (
    <Suspense fallback={null}>
      <PayrollEnrollmentView />
    </Suspense>
  )
}
