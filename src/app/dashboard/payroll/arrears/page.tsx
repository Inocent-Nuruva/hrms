import { PayrollArrearsView } from "@/components/dashboard/payroll-arrears-view"

export default async function PayrollArrearsPage({ searchParams }: {
  searchParams: Promise<{ view?: string | string[] }>
}) {
  const { view } = await searchParams
  return <PayrollArrearsView initialStatutory={view === "statutory"} />
}
