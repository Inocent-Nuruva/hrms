"use client"

import * as React from "react"
import Decimal from "decimal.js"
import { useRouter } from "next/navigation"
import { BanknoteIcon, CalendarDaysIcon, ChartNoAxesColumnIcon, CreditCardIcon, FileTextIcon, LandmarkIcon, ReceiptIcon, SettingsIcon, WalletIcon } from "lucide-react"

import { ProfileErrorState, ProfileLoadingState } from "@/components/dashboard/employee-profile/profile-kit"
import { ProfileCompletenessBar, ProfileGroupCard, ProfileOverviewGrid, type ProfileGroupCardSection } from "@/components/dashboard/employee-profile/profile-record-views"
import { SelfServiceStack } from "@/components/dashboard/self-service/self-service-page"
import { getCurrentEmployee } from "@/lib/admin-api"
import { formatFinanceDate, formatFinanceMoney, formatFinancePeriod, myFinanceApi, type FinancePayrollOverview, type FinancePayslip, type FinanceSalaryLineCategory } from "@/lib/my-finance-api"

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
  const history = await myFinanceApi.history(token, Number(month.slice(0, 4)), signal)
    .then((result) => result.statements.filter((statement) => statement.period <= month), () => null)

  return {
    month,
    current: overview,
    latest: latest.status === "fulfilled" ? latest.value.items[0] ?? null : overview?.payslip ?? null,
    latestAvailable: latest.status === "fulfilled" || Boolean(overview?.payslip),
    history,
    setup,
    error: current.status === "rejected" && profile !== null ? "Current salary information could not be loaded." : null,
  }
}

function value(key: string, label: string, text: string): ProfileGroupCardSection {
  return { key, label, value: text }
}

function breakdown(sections: ProfileGroupCardSection[]) {
  const available = sections.filter((section) => section.value !== UNAVAILABLE)
  if (available.length === sections.length) return available
  return [...available, value("unavailable", available.length ? "Other amounts" : "Breakdown", UNAVAILABLE)]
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

function ytdSections(statements: FinancePayslip[] | null): ProfileGroupCardSection[] {
  if (!statements?.length) return [value("published", "Statements", statements ? "None published this year" : UNAVAILABLE)]
  const totals = new Map<string, { gross: Decimal; net: Decimal; deductions: Decimal }>()
  for (const row of statements) {
    const previous = totals.get(row.currency) ?? { gross: new Decimal(0), net: new Decimal(0), deductions: new Decimal(0) }
    totals.set(row.currency, {
      gross: previous.gross.plus(row.grossSalary),
      net: previous.net.plus(row.netSalary),
      deductions: previous.deductions.plus(row.totalDeductions),
    })
  }
  return [...totals].flatMap(([currency, total]) => [
    value(`${currency}-gross`, "Gross", formatFinanceMoney(total.gross.toFixed(2), currency)),
    value(`${currency}-net`, "Net", formatFinanceMoney(total.net.toFixed(2), currency)),
    value(`${currency}-deductions`, "Deductions", formatFinanceMoney(total.deductions.toFixed(2), currency)),
  ])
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
  const amount = (...categories: FinanceSalaryLineCategory[]) => {
    const lines = salary?.lines.filter((line) => categories.includes(line.category)) ?? []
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
        <ProfileGroupCard label="Salary overview" description={month} icon={BanknoteIcon} status="summary"
          onOpen={() => router.push(`${FINANCE}/earnings`)} footerText={source}
          sections={[value("basic", "Basic salary", money(salary?.basicSalary)), value("gross", "Gross salary", money(salary?.grossSalary)), value("net", "Net salary", money(salary?.netSalary))]} />
        <ProfileGroupCard label="Earnings & allowances" description="Additional earnings this period" icon={WalletIcon} status="summary"
          onOpen={() => router.push(`${FINANCE}/earnings`)} footerText="View earnings"
          sections={breakdown([value("allowances", "Allowances", amount("ALLOWANCE")), value("bonuses", "Bonuses", amount("BONUS")), value("overtime", "Overtime", amount("OVERTIME")), value("adjustments", "Arrears & adjustments", amount("ARREARS", "ADJUSTMENT"))])} />
        <ProfileGroupCard label="Deductions & contributions" description="Employee and employer amounts" icon={ReceiptIcon} status="summary"
          onOpen={() => router.push(`${FINANCE}/deductions`)} footerText="View deductions"
          sections={breakdown([value("total", "Total deductions", money(salary?.totalDeductions)), value("tax", "PAYE", amount("PAYE")), value("pension", "Pension", amount("PENSION")), value("health", "Health insurance", amount("HEALTH_INSURANCE")), value("statutory", "Other statutory", amount("OTHER_STATUTORY")), value("employer", "Employer", money(salary?.employerContributions))])} />
        <ProfileGroupCard label="Loans & advances" description="Salary deductions for staff finance" icon={CreditCardIcon} status="summary"
          onOpen={() => router.push(`${FINANCE}/loans`)} footerText="View loans & advances"
          sections={breakdown([value("loans", "Loans", amount("LOAN")), value("advances", "Salary advances", amount("SALARY_ADVANCE"))])} />
        <ProfileGroupCard label="Latest payslip" description={latest ? formatFinancePeriod(latest.period) : "Published payroll and payment"}
          icon={FileTextIcon} status="summary" onOpen={() => router.push(`${FINANCE}/payslips`)} footerText="View payslips"
          sections={latest ? [value("net", "Net salary", formatFinanceMoney(latest.netSalary, latest.currency)), value("status", "Payment", paymentStatus), value("date", "Payment date", latest.paymentDate ? formatFinanceDate(latest.paymentDate) : UNAVAILABLE)]
            : [value("status", "Status", data.latestAvailable ? "No published payslip" : UNAVAILABLE)]} />
        <ProfileGroupCard label="Year-to-date" description={`Published payroll in ${data.month.slice(0, 4)}`} icon={ChartNoAxesColumnIcon} status="summary"
          onOpen={() => router.push(`${FINANCE}/history`)} footerText="View salary history" sections={ytdSections(data.history)} />
      </ProfileOverviewGrid>

      <ProfileOverviewGrid label="Finance setup sections" equalRows>
        <ProfileGroupCard label="Salary setup" description="Effective compensation and salary structure" icon={SettingsIcon}
          status={salaryStatus} sections={setupSections(setup.salary)} />
        <ProfileGroupCard label="Bank & payment" description="Bank records and payroll payment setup" icon={LandmarkIcon}
          status={paymentSetupStatus} sections={setupSections(setup.payment)} onOpen={noEmployee ? undefined : () => router.push(PROFILE_FINANCIAL)} />
        <ProfileGroupCard label="Tax & contributions" description="Identification and statutory registration" icon={CalendarDaysIcon}
          status={statutoryStatus} sections={setupSections(setup.statutory)} onOpen={noEmployee ? undefined : () => router.push(PROFILE_FINANCIAL)} />
      </ProfileOverviewGrid>
    </SelfServiceStack>
  )
}
