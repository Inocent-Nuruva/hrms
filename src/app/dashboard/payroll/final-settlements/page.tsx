import { Suspense } from "react"
import { FinalSettlementsView } from "@/components/dashboard/final-settlements/final-settlements-view"

export default function FinalSettlementsPage() {
  return <Suspense fallback={null}><FinalSettlementsView /></Suspense>
}
