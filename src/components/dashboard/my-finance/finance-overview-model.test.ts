import { describe, expect, it } from "vitest"

import type { FinancePayrollOverview } from "@/lib/my-finance-api"

import { getFinanceSetupChecks, getFinanceSetupSummary } from "./finance-overview-model"

const day = "2026-12-05"
const emptyOverview: FinancePayrollOverview = { month: "2026-12", payslip: null, estimate: null }
const zeroEstimate: NonNullable<FinancePayrollOverview["estimate"]> = {
  period: emptyOverview.month,
  currency: "TZS",
  basicSalary: "0.00",
  grossSalary: "0.00",
  netSalary: null,
  totalDeductions: null,
  employerContributions: null,
  lines: [],
}

describe("finance setup completeness", () => {
  it("counts configured zero and a resolved structure with no published payslip", () => {
    const checks = getFinanceSetupChecks({ ...emptyOverview, estimate: zeroEstimate }, {}, day)

    expect(checks.salary.map(({ status }) => status)).toEqual(["complete", "complete"])
    expect(getFinanceSetupSummary(Object.values(checks).flat())).toEqual({
      percent: 100, complete: 2, incomplete: 0, missing: 0, checked: 2,
    })
  })

  it("does not use a payslip's gross amount as proof of the current structure", () => {
    const checks = getFinanceSetupChecks({
      ...emptyOverview,
      payslip: {
        id: 1,
        reference: "statement",
        period: emptyOverview.month,
        currency: "TZS",
        basicSalary: "0.00",
        grossSalary: "0.00",
        netSalary: "0.00",
        totalDeductions: "0.00",
        employerContributions: "0.00",
        lines: [],
        paymentStatus: "PENDING",
        paymentDate: null,
        publishedAt: "2026-12-05T10:00:00Z",
      },
    }, {}, day)

    expect(checks.salary.map(({ status }) => status)).toEqual(["complete", "unavailable"])
    expect(getFinanceSetupSummary(Object.values(checks).flat()).checked).toBe(1)
  })

  it("distinguishes a missing approved salary from unavailable payroll information", () => {
    const missing = getFinanceSetupChecks(emptyOverview, {}, day)
    const unavailable = getFinanceSetupChecks(null, undefined, day)

    expect(missing.salary.map(({ status }) => status)).toEqual(["missing", "unavailable"])
    expect(getFinanceSetupSummary(Object.values(missing).flat())).toMatchObject({ percent: 0, checked: 1, missing: 1 })
    expect(getFinanceSetupSummary(Object.values(unavailable).flat())).toMatchObject({ percent: null, checked: 0, missing: 0 })
  })

  it("shows bank and ID verification without adding these records to the score or revealing identifiers", () => {
    const checks = getFinanceSetupChecks({ ...emptyOverview, estimate: zeroEstimate }, {
      bank_accounts: [
        { verification_status: "VERIFIED", effective_from: "2026-12-06" },
        { verification_status: "PENDING", account_number: "private-account" },
      ],
      identifications: [
        { identification_type: "tax_id", is_verified: true, expiry_date: "2026-12-04", identification_number: "private-tax" },
        { identification_type: "social_security", is_verified: true, identification_number: "private-pension" },
      ],
    }, day)

    expect(checks.payment.map(({ status }) => status)).toEqual(["unavailable", "unavailable", "incomplete"])
    expect(checks.statutory.map(({ status }) => status)).toEqual(["incomplete", "complete", "unavailable", "unavailable", "unavailable"])
    expect(getFinanceSetupSummary(Object.values(checks).flat())).toMatchObject({ percent: 100, checked: 2, incomplete: 0 })
    expect(JSON.stringify(checks)).not.toContain("private-")
  })

  it("uses not applicable only when the employee profile link is confirmed absent without payroll evidence", () => {
    const notApplicable = getFinanceSetupChecks(null, null, day)
    const contradictory = getFinanceSetupChecks({ ...emptyOverview, estimate: zeroEstimate }, null, day)

    expect(Object.values(notApplicable).flat().every((item) => item.status === "not-applicable")).toBe(true)
    expect(getFinanceSetupSummary(Object.values(notApplicable).flat()).percent).toBeNull()
    expect(contradictory.salary[0].status).toBe("complete")
    expect(contradictory.payment[0].status).toBe("unavailable")
  })
})
