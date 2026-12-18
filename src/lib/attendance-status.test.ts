import { expect, it } from "vitest"
import { primaryStatusLabel, readAttendanceDimensions } from "./attendance-status"

it.each(["IN_PROGRESS", "MISSING_CHECK_OUT"])("shows Present after check-in with punch status %s", (punchStatus) => {
  const row = readAttendanceDimensions({
    primary_status: "PRESENT",
    punch_status: punchStatus,
    check_in_at: "2026-12-18T05:13:45Z",
    is_provisional: true,
  })

  expect(row && primaryStatusLabel(row)).toBe("Present")
})

it("shows that a checkout-only record is provisional", () => {
  const row = readAttendanceDimensions({
    primaryStatus: "PRESENT",
    punchStatus: "MISSING_CHECK_IN",
    checkInAt: null,
    isProvisional: true,
  })

  expect(row && primaryStatusLabel(row)).toBe("Present (Provisional)")
})
