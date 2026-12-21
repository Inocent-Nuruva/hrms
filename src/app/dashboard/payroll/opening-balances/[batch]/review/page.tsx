import { OpeningReview } from "@/components/dashboard/payroll-opening-balances/opening-review"

export default async function Page({params}:{params:Promise<{batch:string}>}) {
  const {batch} = await params
  return <OpeningReview batchId={Number(batch)} />
}
