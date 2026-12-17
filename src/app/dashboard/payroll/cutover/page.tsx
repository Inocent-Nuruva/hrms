import { Suspense } from "react"
import { PayrollCutoverWorkspace } from "@/components/dashboard/payroll-setup/payroll-cutover-workspace"

export default function PayrollCutoverPage() {
  return <Suspense fallback={null}><PayrollCutoverWorkspace /></Suspense>
}
