import { Suspense } from "react"

import { PayrollSetupView } from "@/components/dashboard/payroll-setup/payroll-setup-view"

export default function PensionSetupPage() {
  return (
    <Suspense fallback={null}>
      <PayrollSetupView />
    </Suspense>
  )
}
