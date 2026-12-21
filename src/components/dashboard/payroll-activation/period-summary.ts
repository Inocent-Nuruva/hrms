import Decimal from "decimal.js"

import type { PayrollRun } from "@/lib/payroll-run-api"

type RunResult = PayrollRun["results"][number]

export type PeriodCurrencySummary = {
  currency: string
  employees: number
  earnings: string
  deductions: string
  netPay: string
  employerContributions: string
}

export type PaymentCurrencySummary = {
  currency: string
  paid: number
  pending: number
  failed: number
  paidAmount: string
  outstandingAmount: string
}

/** Aggregate the calculated results without rounding each employee's totals. */
export function summarizePeriodResults(results: readonly RunResult[]): PeriodCurrencySummary[] {
  const groups = new Map<string, {
    employees: Set<number>
    earnings: Decimal
    deductions: Decimal
    netPay: Decimal
    employerContributions: Decimal
  }>()

  for (const result of results) {
    const currency = result.currency || "TZS"
    let group = groups.get(currency)
    if (!group) {
      group = {
        employees: new Set(),
        earnings: new Decimal(0),
        deductions: new Decimal(0),
        netPay: new Decimal(0),
        employerContributions: new Decimal(0),
      }
      groups.set(currency, group)
    }
    group.employees.add(result.employeeId)
    group.earnings = group.earnings.plus(result.grossSalary)
    group.deductions = group.deductions.plus(result.totalDeductions)
    group.netPay = group.netPay.plus(result.netSalary)
    for (const line of result.lines) {
      if (line.category === "EMPLOYER_CONTRIBUTION")
        group.employerContributions = group.employerContributions.plus(line.amount)
    }
  }

  return [...groups].map(([currency, group]) => ({
    currency,
    employees: group.employees.size,
    earnings: group.earnings.toFixed(2),
    deductions: group.deductions.toFixed(2),
    netPay: group.netPay.toFixed(2),
    employerContributions: group.employerContributions.toFixed(2),
  }))
}

/** Payment totals stay separate by currency so a bank statement can be checked safely. */
export function summarizePaymentResults(results: readonly RunResult[]): PaymentCurrencySummary[] {
  const groups = new Map<string, {
    paid: number
    pending: number
    failed: number
    paidAmount: Decimal
    outstandingAmount: Decimal
  }>()

  for (const result of results) {
    const currency = result.currency || "TZS"
    let group = groups.get(currency)
    if (!group) {
      group = { paid: 0, pending: 0, failed: 0, paidAmount: new Decimal(0), outstandingAmount: new Decimal(0) }
      groups.set(currency, group)
    }
    if (result.paymentStatus === "PAID") {
      group.paid += 1
      group.paidAmount = group.paidAmount.plus(result.netSalary)
    } else {
      if (result.paymentStatus === "FAILED") group.failed += 1
      else group.pending += 1
      group.outstandingAmount = group.outstandingAmount.plus(result.netSalary)
    }
  }

  return [...groups].map(([currency, group]) => ({
    currency,
    paid: group.paid,
    pending: group.pending,
    failed: group.failed,
    paidAmount: group.paidAmount.toFixed(2),
    outstandingAmount: group.outstandingAmount.toFixed(2),
  }))
}
