import { OpeningImport } from "@/components/dashboard/payroll-opening-balances/opening-import"

export default async function Page({searchParams}:{searchParams:Promise<{batch?:string}>}) {
  const {batch} = await searchParams
  return <OpeningImport batchId={Number(batch) || 0} />
}
