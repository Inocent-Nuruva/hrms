import { OpeningEmployee } from "@/components/dashboard/payroll-opening-balances/opening-employee"

export default async function Page({params}:{params:Promise<{batch:string;employee:string}>}) {
  const {batch,employee} = await params
  return <OpeningEmployee batchId={Number(batch)} employeeId={Number(employee)} />
}
