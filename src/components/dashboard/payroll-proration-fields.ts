import { formatFinanceDate, formatFinanceMoney, type FinancePayrollProration } from "@/lib/my-finance-api"

const methods: Record<FinancePayrollProration["method"], string> = {
  CALENDAR_DAYS: "Calendar days",
  WORKING_DAYS: "Working days",
  FIXED_30_DAYS: "Fixed 30 days",
}

export function payrollProrationFields(proration: FinancePayrollProration, currency: string) {
  const dateRange = (start: string, end: string) => `${formatFinanceDate(start)} – ${formatFinanceDate(end)}`
  return [
    { label: "Full monthly basic salary", value: formatFinanceMoney(proration.monthlyBasicSalary, currency) },
    { label: "Payroll period", value: dateRange(proration.periodStart, proration.periodEnd) },
    { label: "Hire date", value: formatFinanceDate(proration.hireDate) },
    { label: "Eligible dates", value: dateRange(proration.payableFrom, proration.payableTo) },
    { label: "Total payroll period days", value: String(proration.periodDays) },
    { label: "Eligible payable days", value: String(proration.eligibleDays) },
    ...(proration.frequency === "WEEKLY" || proration.frequency === "FORTNIGHTLY"
      ? [{ label: "Proration method", value: "Calendar days in each wage month" }]
      : [
          { label: "Proration", value: `${proration.percentage}%` },
          { label: "Proration method", value: `${methods[proration.method]} · Divisor ${proration.divisor}` },
        ]),
  ]
}
