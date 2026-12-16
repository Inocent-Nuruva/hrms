import { describe, expect, it } from "vitest"

import { addDays, companyPeriod, companyTimestamp } from "./company-time"

describe("company time", () => {
  it("converts company-local times to timestamps", () => {
    expect(companyTimestamp("2026-12-15", "18:00", "Africa/Dar_es_Salaam")).toBe("2026-12-15T15:00:00Z")
    expect(companyTimestamp("2026-07-01", "09:00", "Europe/London")).toBe("2026-07-01T08:00:00Z")
    expect(companyTimestamp("2026-12-01", "09:00", "Europe/London")).toBe("2026-12-01T09:00:00Z")
  })

  it("ends on the next day when the end is not after the start", () => {
    expect(companyPeriod("2026-12-31", "22:00", "06:00", "UTC")).toEqual({
      starts_at: "2026-12-31T22:00:00Z",
      ends_at: "2027-01-01T06:00:00Z",
    })
  })

  it("adds days across months", () => {
    expect(addDays("2026-02-27", 2)).toBe("2026-03-01")
  })
})
