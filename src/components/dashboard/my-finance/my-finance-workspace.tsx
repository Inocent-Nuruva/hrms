"use client"

import * as React from "react"
import { CircleDollarSignIcon, WalletIcon } from "lucide-react"

import { ProfileErrorState, ProfileLoadingState, ProfileNotice } from "@/components/dashboard/employee-profile/profile-kit"
import { ProfileRecordEmpty, ProfileSectionHeader, RecordTag } from "@/components/dashboard/employee-profile/profile-record-views"
import { SelfServicePage } from "@/components/dashboard/self-service/self-service-page"
import { SetupTable } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { getServerSessionSnapshot, getSessionSnapshot, subscribeSession } from "@/lib/auth-session-store"
import { FINANCE_EARNING_CATEGORIES, formatFinanceMoney, formatFinancePeriod, myFinanceApi, type FinancePayrollOverview, type FinanceSalaryLine } from "@/lib/my-finance-api"
import { ApiError } from "@/lib/request-json"

import { FinanceOverview } from "./finance-overview"
import { MyFinancePayslips } from "./payslips-view"
import { MyFinanceHistory } from "./salary-history-view"
import { DeductionNotices } from "./deduction-notices"
import { MyFinalSettlements } from "./my-final-settlements"

type MonthlyFinanceView = "earnings" | "deductions"
type FinanceView = MonthlyFinanceView | "overview" | "payslips" | "history"
type SalaryCategory = FinanceSalaryLine["category"]

const titles: Record<FinanceView, string> = {
  overview: "My Finance",
  earnings: "Earnings & Allowances",
  deductions: "Deductions & Contributions",
  payslips: "Payslips",
  history: "Salary History",
}

const categories: Record<SalaryCategory, string> = {
  BASIC: "Basic salary",
  ALLOWANCE: "Allowances",
  BONUS: "Bonuses & incentives",
  OVERTIME: "Overtime",
  ARREARS: "Arrears",
  ADJUSTMENT: "Adjustments",
  OTHER_EARNING: "Other earnings",
  NON_CASH_BENEFIT: "Benefits in kind",
  PAYE: "PAYE",
  PENSION: "Pension",
  HEALTH_INSURANCE: "Health insurance",
  OTHER_STATUTORY: "Other statutory deductions",
  LOAN: "Loans",
  SALARY_ADVANCE: "Salary advances",
  OTHER_DEDUCTION: "Other deductions",
  EMPLOYER_CONTRIBUTION: "Employer contributions",
}

const deductions: SalaryCategory[] = ["PAYE", "PENSION", "HEALTH_INSURANCE", "OTHER_STATUTORY", "LOAN", "SALARY_ADVANCE", "OTHER_DEDUCTION"]

function SalaryLines({ title, lines, currency, empty }: {
  title: string
  lines: FinanceSalaryLine[]
  currency: string
  empty: string
}) {
  return (
    <section className="min-w-0">
      <ProfileSectionHeader title={title} />
      {lines.length ? (
        <SetupTable
          ariaLabel={title}
          rows={lines.map((line, index) => ({ ...line, key: `${line.category}:${line.code}:${index}` }))}
          rowKey={(line) => line.key}
          columns={[
            { key: "item", header: "Item", className: "min-w-24 font-medium", cell: (line) => line.label },
            { key: "category", header: "Category", className: "min-w-24", cell: (line) => categories[line.category] },
            { key: "amount", header: "Amount", numeric: true, cell: (line) => formatFinanceMoney(line.amount, currency) },
          ]}
        />
      ) : <p className="rounded-lg border border-dashed border-border px-4 py-5 text-sm text-muted-foreground">{empty}</p>}
    </section>
  )
}

function MonthlyFinance({ token, view }: { token: string; view: MonthlyFinanceView }) {
  const [data, setData] = React.useState<FinancePayrollOverview | null>(null)
  const [error, setError] = React.useState<Error | null>(null)
  const [attempt, retry] = React.useReducer((count) => count + 1, 0)

  React.useEffect(() => {
    const request = new AbortController()
    void myFinanceApi.overview(token, request.signal)
      .then((result) => { if (!request.signal.aborted) setData(result) })
      .catch((cause: unknown) => {
        if (!request.signal.aborted) setError(cause instanceof Error ? cause : new Error("Salary information could not be loaded."))
      })
    return () => request.abort()
  }, [token, attempt])

  if (error instanceof ApiError && error.statusCode === 403) {
    return <ProfileErrorState message="Salary information requires a company employee profile with access to personal payroll." />
  }
  if (error) {
    return <ProfileErrorState message={error.message} onRetry={() => { setError(null); retry() }} />
  }
  if (!data) return <ProfileLoadingState label="Loading salary information…" />

  const salary = data.payslip ?? data.estimate
  const month = formatFinancePeriod(data.month)
  if (!salary) {
    return (
      <ProfileRecordEmpty
        title="salary information"
        message={`There is no published payslip or effective salary assignment for ${month}.`}
      />
    )
  }
  const published = data.payslip !== null

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <section aria-label="Payroll period" className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-semibold">{month}</h2>
          <RecordTag tone={published ? "success" : "warning"}>{published ? "Published payroll" : "Salary estimate"}</RecordTag>
        </div>
      </section>
      {published ? null : (
        <ProfileNotice tone="info">
          Based on your effective salary and the payroll inputs available today. Final amounts and payment details appear after payroll is published.
        </ProfileNotice>
      )}
      {view === "earnings" ? (
        <>
          <SalaryLines title="Earnings for this period" lines={salary.lines.filter((line) => FINANCE_EARNING_CATEGORIES.has(line.category))}
            currency={salary.currency} empty="There are no itemized earnings for this period." />
          {salary.lines.some((line) => line.category === "NON_CASH_BENEFIT") ? (
            <SalaryLines title="Benefits in kind" lines={salary.lines.filter((line) => line.category === "NON_CASH_BENEFIT")}
              currency={salary.currency} empty="There are no itemized benefits for this period." />
          ) : null}
        </>
      ) : (
        <>
          <SalaryLines title="Employee deductions" lines={salary.lines.filter((line) => deductions.includes(line.category))}
            currency={salary.currency} empty="There are no itemized deductions for this period." />
          <SalaryLines title="Employer contributions" lines={salary.lines.filter((line) => line.category === "EMPLOYER_CONTRIBUTION")}
            currency={salary.currency} empty="There are no itemized employer contributions for this period." />
        </>
      )}
    </div>
  )
}

export function MyFinanceWorkspace({ view }: { view: FinanceView }) {
  const actor = useDashboardActor()
  const session = React.useSyncExternalStore(subscribeSession, getSessionSnapshot, getServerSessionSnapshot)
  const token = session.tokens?.accessToken
  const sessionKey = `${session.subject}:${session.companyId}:${session.credentialVersion}`

  return (
    <SelfServicePage surface={view === "overview" ? "card" : "plain"} icon={view === "overview" ? WalletIcon : CircleDollarSignIcon} title={titles[view]}>
      {!actor.ready ? <ProfileLoadingState label="Loading My Finance…" />
        : !token || !session.companyId ? <ProfileErrorState message="Select a company where you have an employee profile to open My Finance." />
        : view === "payslips" ? <div key={sessionKey} className="space-y-6">
            <MyFinalSettlements token={token} />
            <MyFinancePayslips token={token} />
          </div>
        : view === "history" ? <MyFinanceHistory key={sessionKey} token={token} />
        : view === "overview" ? <FinanceOverview key={sessionKey} token={token} />
        : <div key={sessionKey} className="space-y-6">
            {view === "deductions" ? <DeductionNotices token={token} /> : null}
            <MonthlyFinance token={token} view={view} />
          </div>}
    </SelfServicePage>
  )
}
