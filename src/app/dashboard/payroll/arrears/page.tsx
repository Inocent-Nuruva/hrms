import { PayrollArrearsView } from "@/components/dashboard/payroll-arrears-view"

export default async function PayrollArrearsPage({ searchParams }: {
  searchParams: Promise<{ view?: string | string[] }>
}) {
  const { view } = await searchParams
  return <PayrollArrearsView initialView={typeof view === "string" ? view : undefined} />
}
