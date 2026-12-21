import { Suspense } from "react"
import { OpeningObligations } from "@/components/dashboard/payroll-opening-balances/opening-obligations"

export default function OpeningObligationsPage() {
  return <Suspense fallback={null}><OpeningObligations /></Suspense>
}
