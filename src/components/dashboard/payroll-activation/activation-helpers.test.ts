import { describe, expect, it } from "vitest"

import type { EnrollmentSummary, ValidationCheck } from "@/lib/payroll-activation-api"

import {
  countEnrollments,
  groupChecks,
  isInternalHref,
  linesByCategory,
  readinessBadge,
  summaryOnHold,
} from "./activation-helpers"

function check(code: string, severity: ValidationCheck["severity"], passed: boolean): ValidationCheck {
  return { code, severity, passed, message: code }
}

function summary(
  status: EnrollmentSummary["status"],
  validation: EnrollmentSummary["validation"],
  extra: Record<string, unknown> = {},
): EnrollmentSummary {
  return {
    id: 1,
    status,
    version: 1,
    employee: {
      id: 1,
      employeeNumber: "E1",
      fullName: "A B",
      departmentName: null,
      positionTitle: null,
      employmentStatus: "ACTIVE",
      hireDate: null,
    },
    calendarId: 1,
    calendarName: "Monthly",
    salaryStructureCode: "S1",
    baseSalary: "1000.00",
    currency: "TZS",
    effectiveFrom: "2026-01-01",
    effectiveTo: null,
    currentLevelOrder: null,
    currentLevelName: null,
    validation,
    createdByCompanyUserId: null,
    submittedByCompanyUserId: null,
    submittedAt: null,
    approvedAt: null,
    activatedAt: null,
    updatedAt: "2026-01-01T00:00:00Z",
    ...extra,
  } as EnrollmentSummary
}

const at = "2026-12-01T00:00:00Z"

describe("readinessBadge", () => {
  it("labels missing, failing, warning and clean validations", () => {
    expect(readinessBadge(null)).toEqual({ label: "Not validated", tone: "neutral" })
    expect(readinessBadge({ ready: false, errorCount: 2, warningCount: 1 })).toEqual({ label: "2 errors", tone: "danger" })
    expect(readinessBadge({ ready: false, errorCount: 0, warningCount: 0 })).toEqual({ label: "1 error", tone: "danger" })
    expect(readinessBadge({ ready: true, errorCount: 0, warningCount: 1 })).toEqual({ label: "1 warning", tone: "warning" })
    expect(readinessBadge({ ready: true, errorCount: 0, warningCount: 0 })).toEqual({ label: "Ready", tone: "success" })
  })
})

describe("groupChecks", () => {
  it("splits failed errors, failed warnings and passed checks, keeping order", () => {
    const grouped = groupChecks([
      check("TIN", "ERROR", false),
      check("GRADE_BAND", "WARNING", false),
      check("SETUP_COMPLETE", "ERROR", true),
      check("PAYROLL_HOLD", "WARNING", true),
      check("BANK_ACCOUNT", "ERROR", false),
    ])
    expect(grouped.errors.map((item) => item.code)).toEqual(["TIN", "BANK_ACCOUNT"])
    expect(grouped.warnings.map((item) => item.code)).toEqual(["GRADE_BAND"])
    expect(grouped.passed.map((item) => item.code)).toEqual(["SETUP_COMPLETE", "PAYROLL_HOLD"])
  })

  it("handles no checks", () => {
    expect(groupChecks(undefined)).toEqual({ errors: [], warnings: [], passed: [] })
  })
})

describe("countEnrollments", () => {
  it("counts APPROVED and ACTIVE rows by validation state and ignores others", () => {
    const counts = countEnrollments([
      summary("APPROVED", null),
      summary("APPROVED", { ready: false, errorCount: 1, warningCount: 0, checkedAt: at }),
      summary("ACTIVE", { ready: true, errorCount: 0, warningCount: 2, checkedAt: at }),
      summary("ENDED", { ready: true, errorCount: 0, warningCount: 0, checkedAt: at }),
    ])
    expect(counts).toEqual({ approved: 2, active: 1, ready: 1, withErrors: 1, notValidated: 1 })
  })
})

describe("summaryOnHold", () => {
  it("reads a hold flag only when the server sends one", () => {
    expect(summaryOnHold(summary("ACTIVE", null))).toBeNull()
    expect(summaryOnHold(summary("ACTIVE", null, { onHold: true }))).toBe(true)
    expect(summaryOnHold(summary("ACTIVE", null, { payrollHold: false }))).toBe(false)
  })
})

describe("linesByCategory", () => {
  it("orders earnings, deductions, employer contributions and drops empty groups", () => {
    const groups = linesByCategory([
      { code: "NSSF_ER", name: "NSSF employer", category: "EMPLOYER_CONTRIBUTION", amount: "100" },
      { code: "BASIC", name: "Basic", category: "EARNING", amount: "1000" },
    ])
    expect(groups.map((group) => group.category)).toEqual(["EARNING", "EMPLOYER_CONTRIBUTION"])
  })
})

describe("isInternalHref", () => {
  it("accepts in-app paths only", () => {
    expect(isInternalHref("/dashboard/payroll/setup?step=structures")).toBe(true)
    expect(isInternalHref("//evil.example")).toBe(false)
    expect(isInternalHref("https://example.com")).toBe(false)
    expect(isInternalHref(undefined)).toBe(false)
  })
})
