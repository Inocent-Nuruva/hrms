"use client"

import * as React from "react"
import Decimal from "decimal.js"

import { ProfileErrorState, ProfileInfoCard, ProfileLoadingState, ProfileNotice } from "@/components/dashboard/employee-profile/profile-kit"
import { RecordFieldGrid } from "@/components/dashboard/employee-profile/profile-record-views"
import { SetupTable, type SetupColumn } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { formatFinanceDate, formatFinanceMoney, formatPayslipPeriod, myFinanceApi, type FinancePayrollHistory, type FinancePayslip, type FinanceSalaryLineCategory } from "@/lib/my-finance-api"

import { FinancePaymentTag } from "./payslips-view"
import { MyPayeCertificates } from "../payroll-paye-certificates"

const payrollMonthFormat = new Intl.DateTimeFormat("en", {
  timeZone: "Africa/Dar_es_Salaam", year: "numeric", month: "2-digit",
})
const CATEGORY_LABELS: Record<FinanceSalaryLineCategory, string> = {
  BASIC: "Basic salary", ALLOWANCE: "Allowances", BONUS: "Bonuses and incentives", OVERTIME: "Overtime", ARREARS: "Arrears",
  ADJUSTMENT: "Adjustments", OTHER_EARNING: "Other earnings", PAYE: "PAYE", PENSION: "Pension", HEALTH_INSURANCE: "Health insurance",
  OTHER_STATUTORY: "Other statutory deductions", LOAN: "Loan deductions", SALARY_ADVANCE: "Salary advance deductions",
  OTHER_DEDUCTION: "Other deductions", EMPLOYER_CONTRIBUTION: "Employer contributions", NON_CASH_BENEFIT: "Benefits in kind",
}

function currentPayrollMonth() {
  const parts = payrollMonthFormat.formatToParts(new Date())
  const year = parts.find((part) => part.type === "year")?.value
  const month = parts.find((part) => part.type === "month")?.value
  return `${year}-${month}`
}

type YearBasis = "calendar" | "financial"
type HistoryWithRange = FinancePayrollHistory & { from?: string; to?: string }
type HistoryResult = { token: string; year: number; revision: number; basis: YearBasis } &
  ({ data: HistoryWithRange; error?: never } | { error: string; data?: never })

export function MyFinanceHistory({ token }: { token: string }) {
  const currentMonth = currentPayrollMonth()
  const currentYear = Number(currentMonth.slice(0, 4))
  const [year, setYear] = React.useState(currentYear)
  const [draftYear, setDraftYear] = React.useState(String(currentYear))
  const [basis, setBasis] = React.useState<YearBasis>("calendar")
  const [revision, setRevision] = React.useState(0)
  const [fieldError, setFieldError] = React.useState<string | null>(null)
  const [loaded, setLoaded] = React.useState<HistoryResult | null>(null)
  const result = loaded?.token === token && loaded.year === year && loaded.revision === revision && loaded.basis === basis ? loaded : null

  React.useEffect(() => {
    const abort = new AbortController()
    myFinanceApi.history(token, year, abort.signal, basis === "calendar" ? undefined : basis).then(
      (data) => { if (!abort.signal.aborted) setLoaded({ token, year, revision, basis, data }) },
      (cause: unknown) => {
        if (!abort.signal.aborted) setLoaded({ token, year, revision, basis, error: cause instanceof Error && cause.message ? cause.message : "Salary history could not be loaded." })
      },
    )
    return () => abort.abort()
  }, [basis, revision, token, year])

  function applyYear(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!/^\d{4}$/.test(draftYear) || Number(draftYear) < 1900 || Number(draftYear) > 2199) {
      setFieldError("Enter a payroll year from 1900 to 2199.")
      return
    }
    setYear(Number(draftYear))
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <ProfileInfoCard title="Salary history">
        <form className="flex flex-wrap items-end gap-3" onSubmit={applyYear}>
          <div className="w-full max-w-40">
            <FormField label="Payroll year" error={fieldError}>
              <Input inputMode="numeric" value={draftYear} maxLength={4} onChange={(_event, data) => { setDraftYear(data.value); setFieldError(null) }} />
            </FormField>
          </div>
          <FormField label="Year type">
            <select className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={basis} onChange={(event) => setBasis(event.target.value === "financial" ? "financial" : "calendar")}>
              <option value="calendar">Calendar year</option>
              <option value="financial">Company financial year</option>
            </select>
          </FormField>
          <Button appearance="primary" type="submit">Show year</Button>
        </form>
      </ProfileInfoCard>
      <MyPayeCertificates token={token} />
      {!result ? <ProfileLoadingState label="Loading salary history…" />
        : result.error ? <ProfileErrorState message={result.error} onRetry={() => setRevision((value) => value + 1)} />
        : result.data ? <HistoryContent history={result.data} currentMonth={currentMonth} /> : null}
    </div>
  )
}

function HistoryContent({ history, currentMonth }: { history: HistoryWithRange; currentMonth: string }) {
  const statementsByCurrency = new Map<string, FinancePayslip[]>()
  const yearToDate = history.from && history.to
    ? currentMonth >= history.from.slice(0, 7) && currentMonth <= history.to.slice(0, 7)
    : history.year === Number(currentMonth.slice(0, 4))
  for (const statement of history.statements) {
    const rows = statementsByCurrency.get(statement.currency) ?? []
    rows.push(statement)
    statementsByCurrency.set(statement.currency, rows)
  }
  const openingByCurrency = new Map(history.opening?.map((opening) => [opening.currency, opening]))
  const totalsByCurrency = new Map(history.totals?.map((total) => [total.currency,total]))
  for (const currency of openingByCurrency.keys()) if (!statementsByCurrency.has(currency)) statementsByCurrency.set(currency, [])
  for (const currency of totalsByCurrency.keys()) if (!statementsByCurrency.has(currency)) statementsByCurrency.set(currency, [])

  const columns: SetupColumn<FinancePayslip>[] = [
    { key: "period", header: "Period", cell: (row) => formatPayslipPeriod(row) },
    { key: "basic", header: "Basic salary", numeric: true, cell: (row) => formatFinanceMoney(row.basicSalary, row.currency) },
    { key: "allowances", header: "Allowances", numeric: true, cell: (row) => lineTotal(row, ["ALLOWANCE"]) },
    { key: "bonuses", header: "Bonuses & incentives", numeric: true, cell: (row) => lineTotal(row, ["BONUS"]) },
    { key: "adjustments", header: "Arrears & adjustments", numeric: true, cell: (row) => lineTotal(row, ["ARREARS", "ADJUSTMENT"]) },
    { key: "gross", header: "Gross salary", numeric: true, cell: (row) => formatFinanceMoney(row.grossSalary, row.currency) },
    { key: "deductions", header: "Deductions", numeric: true, cell: (row) => formatFinanceMoney(row.totalDeductions, row.currency) },
    { key: "net", header: "Net salary", numeric: true, cell: (row) => formatFinanceMoney(row.netSalary, row.currency) },
    { key: "payment", header: "Payment", cell: (row) => <FinancePaymentTag status={row.paymentStatus} /> },
  ]
  const adjustmentColumns: SetupColumn<FinancePayrollHistory["adjustments"][number]>[] = [
    { key: "date", header: "Effective date", cell: (row) => formatFinanceDate(row.effectiveFrom) },
    { key: "basic", header: "Basic salary", numeric: true, cell: (row) => formatFinanceMoney(row.basicSalary, row.currency) },
  ]

  return (
    <>
      {statementsByCurrency.size ? [...statementsByCurrency.entries()].map(([currency, statements]) => {
        const ordered = statements.toSorted((a, b) => a.period.localeCompare(b.period) || a.id - b.id)
        const applicable = yearToDate ? ordered.filter((row) => row.period <= currentMonth) : ordered
        const chartTitle = `Gross and net salary (${currency})`
        const breakdown = componentCategoryTotals(applicable, currency)
        const opening = openingByCurrency.get(currency)
        const total = totalsByCurrency.get(currency)
        return <section key={currency} aria-label={`Published salary history in ${currency}`} className="flex min-w-0 flex-col gap-4">
          {applicable.length || opening || total ? <ProfileInfoCard title={`${yearToDate ? "Year-to-date" : "Annual"} ${opening || total ? "payroll" : "published"} totals (${currency})`}
            description={total?.partialOpening ? "A historical opening balance crosses the selected reporting dates."
              : total?.openingEntries ? "Includes locked opening balances and processed payroll."
              : opening ? "Includes approved opening payroll balances and released payslips." : undefined}>
            <RecordFieldGrid fields={total ? [
              {label:"Gross salary",value:total.gross ? formatFinanceMoney(total.gross,currency) : "—"},
              {label:"Deductions",value:total.deductions ? formatFinanceMoney(total.deductions,currency) : "—"},
              {label:"Net salary",value:total.net ? formatFinanceMoney(total.net,currency) : "—"},
              {label:"Employer contributions",value:total.employer_contributions ? formatFinanceMoney(total.employer_contributions,currency) : "—"},
            ] : publishedTotals(applicable, currency, opening)} />
          </ProfileInfoCard> : null}
          {ordered.length > 0 && <>
            <SalaryTrend rows={ordered} currency={currency} label={chartTitle} />
            <SetupTable rows={ordered.toReversed()} columns={columns} rowKey={(row) => row.id} ariaLabel={`Salary history in ${currency}`} tableClassName="!min-w-[64rem]" />
          </>}
          {breakdown.length ? <ProfileInfoCard title={`Earnings and deductions breakdown (${currency})`}
            description="Totals by category from the published payslip lines above.">
            <RecordFieldGrid fields={breakdown} />
          </ProfileInfoCard> : null}
        </section>
      }) : <ProfileNotice tone="info">No published payslips for {history.year}.</ProfileNotice>}

      <ProfileInfoCard title="Salary adjustments" description="Approved basic salary amounts by effective date.">
        {history.adjustments.length ? <SetupTable
          rows={history.adjustments} columns={adjustmentColumns}
          rowKey={(row) => `${row.effectiveFrom}-${row.currency}-${row.basicSalary}`} ariaLabel="Salary adjustments" tableClassName="!min-w-[20rem]"
        /> : <p className="text-sm text-muted-foreground">No approved salary adjustments for {history.year}.</p>}
      </ProfileInfoCard>
    </>
  )
}

function publishedTotals(rows: FinancePayslip[], currency: string, opening?: NonNullable<FinancePayrollHistory["opening"]>[number]) {
  const sum = (field: "grossSalary" | "totalDeductions" | "netSalary" | "employerContributions", amount = "0") =>
    rows.reduce((total, row) => total.plus(row[field]), new Decimal(amount)).toFixed(2)
  return [
    { label: "Gross salary", value: formatFinanceMoney(sum("grossSalary", opening?.gross), currency) },
    { label: "Deductions", value: formatFinanceMoney(sum("totalDeductions", opening?.deductions), currency) },
    { label: "Net salary", value: formatFinanceMoney(sum("netSalary", opening?.net), currency) },
    { label: "Employer contributions", value: formatFinanceMoney(sum("employerContributions", opening?.employerContributions), currency) },
  ]
}

function lineTotal(row: FinancePayslip, categories: FinanceSalaryLineCategory[]) {
  const lines = row.lines.filter((line) => categories.includes(line.category))
  const total = lines.length ? lines.reduce((sum, line) => sum.plus(line.amount), new Decimal(0)).toFixed(2) : null
  return formatFinanceMoney(total, row.currency)
}

function componentCategoryTotals(rows: FinancePayslip[], currency: string) {
  const totals = new Map<FinanceSalaryLineCategory, Decimal>()
  for (const row of rows) {
    for (const line of row.lines) {
      totals.set(line.category, (totals.get(line.category) ?? new Decimal(0)).plus(line.amount))
    }
  }
  return (Object.keys(CATEGORY_LABELS) as FinanceSalaryLineCategory[]).flatMap((category) => {
    const value = totals.get(category)
    return value ? [{ label: CATEGORY_LABELS[category], value: formatFinanceMoney(value.toFixed(2), currency) }] : []
  })
}

function SalaryTrend({ rows, currency, label }: { rows: FinancePayslip[]; currency: string; label: string }) {
  const values = rows.flatMap((row) => [Number(row.grossSalary), Number(row.netSalary)])
  const min = Math.min(0, ...values)
  const max = Math.max(0, ...values)
  const span = max - min || 1

  return (
    <figure aria-label={label} className="space-y-3 rounded-lg border border-border bg-background px-3 py-4">
      <figcaption className="space-y-2">
        <p className="text-sm font-semibold text-foreground">{label}</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-primary" aria-hidden="true" />Gross salary</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-emerald-600" aria-hidden="true" />Net salary</span>
        </div>
      </figcaption>
      <ul className="space-y-3">
        {rows.map((row) => (
          <li key={row.id} className="grid gap-1 text-xs sm:grid-cols-[8rem_minmax(0,1fr)]">
            <span className="font-medium">{formatPayslipPeriod(row)}</span>
            <div className="flex flex-col gap-1.5">
              {([
                { name: "Gross salary", amount: row.grossSalary, color: "bg-primary" },
                { name: "Net salary", amount: row.netSalary, color: "bg-emerald-600" },
              ]).map(({ name, amount, color }) => {
                const value = Number(amount)
                return <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2" key={name}>
                  <div className="relative h-2 overflow-hidden rounded bg-muted" aria-hidden="true">
                    <span className={`absolute inset-y-0 rounded ${color}`} style={{
                      left: `${(Math.min(0, value) - min) / span * 100}%`,
                      width: `${Math.abs(value) / span * 100}%`,
                    }} />
                  </div>
                  <span className="tabular-nums"><span className="sr-only">{name} </span>{formatFinanceMoney(amount, currency)}</span>
                </div>
              })}
            </div>
          </li>
        ))}
      </ul>
    </figure>
  )
}
