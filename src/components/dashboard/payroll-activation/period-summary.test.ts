import { describe, expect, it } from "vitest"

import type { PayrollRun } from "@/lib/payroll-run-api"
import { summarizePaymentResults, summarizePeriodResults } from "./period-summary"

type RunResult = PayrollRun["results"][number]

function result(employeeId: number, currency: string, gross: string, deductions: string, net: string, contribution: string): RunResult {
  return {
    employeeId,
    currency,
    basicSalary: gross,
    grossSalary: gross,
    totalDeductions: deductions,
    netSalary: net,
    lines: [{ category: "EMPLOYER_CONTRIBUTION", code: "PENSION_EMPLOYER", label: "Employer pension", amount: contribution }],
    journal: [],
    recoveries: [],
  }
}

describe("summarizePeriodResults", () => {
  it("totals a period's earnings, deductions, net pay and employees", () => {
    const summary = summarizePeriodResults([
      result(1, "TZS", "1180000.10", "180000.05", "1000000.05", "50000.25"),
      result(2, "TZS", "1372000.20", "372000.10", "1000000.10", "60000.35"),
    ])
    expect(summary).toEqual([{
      currency: "TZS",
      employees: 2,
      earnings: "2552000.30",
      deductions: "552000.15",
      netPay: "2000000.15",
      employerContributions: "110000.60",
    }])
  })

  it("keeps currencies separate and counts each employee once per currency", () => {
    const summary = summarizePeriodResults([
      result(1, "TZS", "10.00", "2.00", "8.00", "1.00"),
      result(1, "TZS", "5.00", "1.00", "4.00", "0.50"),
      result(2, "USD", "20.00", "3.00", "17.00", "2.00"),
    ])
    expect(summary.map(({ currency, employees, earnings }) => ({ currency, employees, earnings }))).toEqual([
      { currency: "TZS", employees: 1, earnings: "15.00" },
      { currency: "USD", employees: 1, earnings: "20.00" },
    ])
  })
})

describe("summarizePaymentResults", () => {
  it("separates confirmed and outstanding payments by currency", () => {
    const paid = { ...result(1, "TZS", "100.00", "10.00", "90.00", "5.00"), paymentStatus: "PAID" as const }
    const pending = { ...result(2, "TZS", "80.00", "10.00", "70.00", "4.00"), paymentStatus: "PENDING" as const }
    const failed = { ...result(3, "TZS", "60.00", "10.00", "50.00", "3.00"), paymentStatus: "FAILED" as const }
    const usd = { ...result(4, "USD", "20.00", "2.00", "18.00", "1.00"), paymentStatus: "PAID" as const }
    expect(summarizePaymentResults([paid, pending, failed, usd])).toEqual([
      { currency: "TZS", paid: 1, pending: 1, failed: 1, paidAmount: "90.00", outstandingAmount: "120.00" },
      { currency: "USD", paid: 1, pending: 0, failed: 0, paidAmount: "18.00", outstandingAmount: "0.00" },
    ])
  })
})
