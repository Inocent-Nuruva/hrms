import { redirect } from "next/navigation"

import { FinanceSelfView } from "@/components/dashboard/finance-self-view"
import { MyFinanceWorkspace } from "@/components/dashboard/my-finance/my-finance-workspace"

interface SelfFinanceViewPageProps {
  params: Promise<{
    view: string
  }>
}

export default async function SelfFinanceViewPage({ params }: SelfFinanceViewPageProps) {
  const { view } = await params
  const normalized = view?.toLowerCase() ?? ""

  switch (normalized) {
    case "loans":
      return <FinanceSelfView />
    case "applications":
      redirect("/dashboard/me/finance/loans")
    case "payslips":
    case "earnings":
    case "deductions":
    case "history":
      return <MyFinanceWorkspace view={normalized} />
    default:
      redirect("/dashboard/me/finance")
  }
}
