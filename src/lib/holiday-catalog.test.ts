import { describe, expect, it } from "vitest"
import { defaultHolidayImportYear, HOLIDAY_IMPORT_COUNTRIES, holidayImportCountryLabel } from "./holiday-catalog"

describe("holiday catalog helpers", () => {
  it("opens on the current year until October, then on next year", () => {
    expect(defaultHolidayImportYear(new Date(2026, 9, 31))).toBe(2026)
    expect(defaultHolidayImportYear(new Date(2026, 10, 1))).toBe(2027)
    expect(defaultHolidayImportYear(new Date(2026, 11, 23))).toBe(2027)
  })

  it("labels known countries and keeps unknown codes readable", () => {
    expect(HOLIDAY_IMPORT_COUNTRIES[0]).toEqual({ code: "TZ", label: "Tanzania" })
    expect(holidayImportCountryLabel("KE")).toBe("Kenya")
    expect(holidayImportCountryLabel("XX")).toBe("XX")
  })
})
