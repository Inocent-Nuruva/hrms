import { Suspense } from "react"

import { PayrollActivationView } from "@/components/dashboard/payroll-activation/payroll-activation-view"

export default function PayrollActivationPage() {
  return (
    <Suspense fallback={null}>
      <PayrollActivationView />
    </Suspense>
  )
}
