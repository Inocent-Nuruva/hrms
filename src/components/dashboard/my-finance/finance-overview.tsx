"use client"

import * as React from "react"
import Decimal from "decimal.js"
import { useRouter } from "next/navigation"
import { BuildingBank20Regular, Calendar20Regular, DataBarVertical20Regular, DocumentText20Regular, Money20Regular, Payment20Regular, Receipt20Regular, Settings20Regular, Wallet20Regular } from "@fluentui/react-icons"

import { ProfileErrorState, ProfileLoadingState } from "@/components/dashboard/employee-profile/profile-kit"
import { ProfileCompletenessBar, ProfileGroupCard, ProfileOverviewGrid, type ProfileGroupCardSection } from "@/components/dashboard/employee-profile/profile-record-views"
import { SelfServiceStack } from "@/components/dashboard/self-service/self-service-page"
import { getCurrentEmployee } from "@/lib/admin-api"
import { formatFinanceDate, formatFinanceMoney, formatFinancePeriod, formatPayslipPeriod, myFinanceApi, type FinancePayrollOverview, type FinancePayslip, type FinanceSalaryLineCategory } from "@/lib/my-finance-api"

import { getFinanceSetupChecks, getFinanceSetupSummary, type FinanceSetupCheck, type FinanceSetupStatus } from "./finance-overview-model"

const FINANCE = "/dashboard/me/finance"
const PROFILE_FINANCIAL = "/dashboard/me/profile?tab=financial"
const UNAVAILABLE = "Unavailable"
const PAYROLL_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Dar_es_Salaam", year: "numeric", month: "2-digit", day: "2-digit",
})

type OverviewData = {
  month: string
  current: FinancePayrollOverview | null
  latest: FinancePayslip | null
  latestAvailable: boolean
  history: FinancePayslip[] | null
  payrollTotals?: {currency:string;net:string|null}[]
  setup: ReturnType<typeof getFinanceSetupChecks>
  error: string | null
}

async function loadFinanceOverview(token: string, signal: AbortSignal): Promise<OverviewData> {
  const day = PAYROLL_DAY.format(new Date())
  const [current, latest, employee] = await Promise.allSettled([
    myFinanceApi.overview(token, signal),
    myFinanceApi.listPayslips(token, { limit: 1 }, signal),
    getCurrentEmployee(token),
  ] as const)
  const overview = current.status === "fulfilled" ? current.value : null
  const month = overview?.month ?? day.slice(0, 7)
  const profileError: unknown = employee.status === "rejected" ? employee.reason : undefined
  const missingProfile = profileError instanceof Error && "status" in profileError && profileError.status === 404
  const profile = employee.status === "fulfilled" ? employee.value : missingProfile ? null : undefined
  const setup = getFinanceSetupChecks(overview, profile, day)
  const history = await myFinanceApi.history(token, Number(month.slice(0, 4)), signal).catch(() => null)

  return {
    month,
    current: overview,
    latest: latest.status === "fulfilled" ? latest.value.items[0] ?? null : overview?.payslip ?? null,
    latestAvailable: latest.status === "fulfilled" || Boolean(overview?.payslip),
    history:history?.statements.filter((statement) => statement.period<=month) ?? null,
    payrollTotals:history?.totals,
    setup,
    error: current.status === "rejected" && profile !== null ? "Current salary information could not be loaded." : null,
  }
}

function value(key: string, label: string, text: string): ProfileGroupCardSection {
  return { key, label, value: text }
}

function breakdown(sections: ProfileGroupCardSection[]) {
  const available = sections.filter((section) => section.value !== UNAVAILABLE)
  return available.length ? available : [{ key: "unavailable", label: "Breakdown unavailable" }]
}

function groupStatus(checks: FinanceSetupCheck[]): FinanceSetupStatus {
  if (checks.some((check) => check.status === "missing")) return "missing"
  if (checks.some((check) => check.status === "incomplete")) return "incomplete"
  if (checks.some((check) => check.status === "unavailable")) return "unavailable"
  if (checks.some((check) => check.status === "complete")) return "complete"
  return checks.every((check) => check.status === "not-applicable") ? "not-applicable" : "unavailable"
}

function setupSections(checks: FinanceSetupCheck[]): ProfileGroupCardSection[] {
  return checks.filter((check) => check.status !== "not-applicable").map((check) => value(check.key, check.label, check.detail))
}

function ytdSection(statements: FinancePayslip[] | null, totals?: OverviewData["payrollTotals"]): ProfileGroupCardSection {
  if (totals) {
    if (totals.length>1) return {key:"currencies",label:"Currencies",count:totals.length}
    const total = totals[0]
    return total?.net!=null ? value("net","Net",formatFinanceMoney(total.net,total.currency)) :
      {key:"processed",label:total ? "Net total unavailable" : "No processed payroll this year"}
  }
  if (!statements?.length) {
    return { key: "published", label: statements ? "No published statements this year" : "Statements unavailable" }
  }
  const currencies = new Set(statements.map((statement) => statement.currency))
  if (currencies.size > 1) {
    return { key: "currencies", label: "Currencies", count: currencies.size }
  }
  const net = statements.reduce((total, statement) => total.plus(statement.netSalary), new Decimal(0))
  return value("net", "Net", formatFinanceMoney(net.toFixed(2), statements[0].currency))
}

export function FinanceOverview({ token }: { token: string }) {
  const router = useRouter()
  const [data, setData] = React.useState<OverviewData | null>(null)
  const [attempt, retry] = React.useReducer((count) => count + 1, 0)

  React.useEffect(() => {
    const request = new AbortController()
    void loadFinanceOverview(token, request.signal).then((result) => {
      if (!request.signal.aborted) setData(result)
    })
    return () => request.abort()
  }, [token, attempt])

  if (!data) return <ProfileLoadingState label="Loading finance overview…" />

  const { current, latest, setup } = data
  const month = formatFinancePeriod(data.month)
  const salary = current?.payslip ?? current?.estimate
  const published = Boolean(current?.payslip)
  const source = published ? "Published payroll" : current?.estimate ? "Salary estimate" : "Salary unavailable"
  const money = (amount: string | null | undefined) => salary && amount != null ? formatFinanceMoney(amount, salary.currency) : UNAVAILABLE
  const amount = (category: FinanceSalaryLineCategory) => {
    const lines = salary?.lines.filter((line) => line.category === category) ?? []
    if (!salary || (!published && !lines.length)) return UNAVAILABLE
    return money(lines.reduce((sum, line) => sum.plus(line.amount), new Decimal(0)).toFixed(2))
  }
  const checks = [...setup.salary, ...setup.payment, ...setup.statutory]
  const completeness = getFinanceSetupSummary(checks)
  const noEmployee = checks.every((check) => check.status === "not-applicable")
  const salaryStatus = groupStatus(setup.salary)
  const paymentSetupStatus = groupStatus(setup.payment)
  const statutoryStatus = groupStatus(setup.statutory)
  const statuses = [salaryStatus, paymentSetupStatus, statutoryStatus]
  const sectionCount = (status: FinanceSetupStatus) => statuses.filter((item) => item === status).length
  const setupSummary = [
    `${sectionCount("complete")} complete`,
    `${sectionCount("incomplete")} incomplete`,
    `${sectionCount("missing")} missing`,
    ...(["unavailable", "not-applicable"] as const).flatMap((status) => {
      const count = sectionCount(status)
      return count ? [`${count} ${status.replace("-", " ")}`] : []
    }),
  ].join(" · ")
  const paymentStatus = latest?.paymentStatus === "PAID" ? "Paid"
    : latest?.paymentStatus === "FAILED" ? "Payment failed" : "Awaiting payment"

  return (
    <SelfServiceStack>
      <div className="flex flex-col gap-4">
        <ProfileCompletenessBar
          title="Finance completeness"
          percent={completeness.percent}
          missingCount={completeness.missing}
          detail={noEmployee ? "Not applicable without an employee profile."
            : completeness.checked ? `Based on ${completeness.checked} confirmed payroll ${completeness.checked === 1 ? "check" : "checks"}.`
            : "No applicable payroll checks could be confirmed."}
          summary={setupSummary}
        />
        {data.error ? <ProfileErrorState message={data.error} onRetry={() => { setData(null); retry() }} /> : null}
      </div>

      <ProfileOverviewGrid label="Finance overview sections" equalRows>
        <ProfileGroupCard label="Salary overview" description={month} icon={Money20Regular} status="summary"
          onOpen={() => router.push(`${FINANCE}/earnings`)} footerText={source}
          sections={[value("basic", "Basic", money(salary?.basicSalary)), value("gross", "Gross", money(salary?.grossSalary)), value("net", "Net", money(salary?.netSalary))]} />
        <ProfileGroupCard label="Earnings & allowances" description="Additional earnings this period" icon={Wallet20Regular} status="summary"
          onOpen={() => router.push(`${FINANCE}/earnings`)} footerText="View earnings"
          sections={breakdown([value("allowances", "Allowances", amount("ALLOWANCE")), value("bonuses", "Bonuses", amount("BONUS"))])} />
        <ProfileGroupCard label="Deductions & contributions" description="Employee and employer amounts" icon={Receipt20Regular} status="summary"
          onOpen={() => router.push(`${FINANCE}/deductions`)} footerText="View deductions"
          sections={breakdown([value("total", "Total deductions", money(salary?.totalDeductions)), value("employer", "Employer", money(salary?.employerContributions))])} />
        <ProfileGroupCard label="Loans & advances" description="Salary deductions for staff finance" icon={Payment20Regular} status="summary"
          onOpen={() => router.push(`${FINANCE}/loans`)} footerText="View loans & advances"
          sections={breakdown([value("loans", "Loans", amount("LOAN")), value("advances", "Salary advances", amount("SALARY_ADVANCE"))])} />
        <ProfileGroupCard label="Latest payslip" description={latest ? formatPayslipPeriod(latest) : "Published payroll and payment"}
          icon={DocumentText20Regular} status="summary" onOpen={() => router.push(`${FINANCE}/payslips`)} footerText="View payslips"
          sections={latest ? [
            value("status", "Payment", paymentStatus),
            ...(latest.paymentDate ? [value("date", "Payment date", formatFinanceDate(latest.paymentDate))] : []),
          ]
            : [{ key: "status", label: data.latestAvailable ? "No published payslip" : "Payslip unavailable" }]} />
        <ProfileGroupCard label="Year-to-date" description={`Published payroll in ${data.month.slice(0, 4)}`} icon={DataBarVertical20Regular} status="summary"
          onOpen={() => router.push(`${FINANCE}/history`)} footerText="View salary history" sections={[ytdSection(data.history,data.payrollTotals)]} />

        <ProfileGroupCard label="Salary setup" description="Compensation and salary structure" icon={Settings20Regular}
          status={salaryStatus} sections={setupSections(setup.salary)} />
        <ProfileGroupCard label="Bank & payment" description="Bank details on file" icon={BuildingBank20Regular}
          status={paymentSetupStatus} sections={setupSections(setup.payment.filter((check) => check.key === "profile-bank"))}
          onOpen={noEmployee ? undefined : () => router.push(PROFILE_FINANCIAL)} />
        <ProfileGroupCard label="Tax & contributions" description="Statutory identification on file" icon={Calendar20Regular}
          status={statutoryStatus} sections={setupSections(setup.statutory.filter((check) => check.key === "tax-id" || check.key === "social-security-id"))}
          onOpen={noEmployee ? undefined : () => router.push(PROFILE_FINANCIAL)} />
      </ProfileOverviewGrid>
    </SelfServiceStack>
  )
}
