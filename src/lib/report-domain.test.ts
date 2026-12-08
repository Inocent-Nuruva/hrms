import { describe, expect, it } from "vitest"
import { reportBelongsToDomain } from "./report-domain"

describe("report domain grouping", () => {
  it("keeps attendance reports separate from other operational reports", () => {
    expect(reportBelongsToDomain("Attendance Reports", "attendance")).toBe(true)
    expect(reportBelongsToDomain("Attendance Reports", "other")).toBe(false)
    expect(reportBelongsToDomain("Payroll Reports", "attendance")).toBe(false)
    expect(reportBelongsToDomain("Payroll Reports", "other")).toBe(true)
  })

  it("retains uncategorized reports and the unfiltered view", () => {
    expect(reportBelongsToDomain(null, "other")).toBe(true)
    expect(reportBelongsToDomain("Attendance Reports", "all")).toBe(true)
  })
})
