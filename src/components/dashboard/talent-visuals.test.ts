import { describe, expect, it } from "vitest"

import { employeeLabel } from "./talent-visuals"

describe("employeeLabel", () => {
  it("joins the name parts returned with a movement employee", () => {
    expect(employeeLabel({
      employeeId: 42,
      employee: { first_name: "Taylor", middle_name: "Rose", last_name: "Test" },
    })).toBe("Taylor Rose Test")
  })

  it("uses the employee snapshot name before falling back to an id", () => {
    expect(
      employeeLabel({
        employeeId: 42,
        employeeSnapshot: { full_name: "Inocent Nuruva" },
      }),
    ).toBe("Inocent Nuruva")
  })

  it("supports snake-case employee snapshots returned by older endpoints", () => {
    expect(
      employeeLabel({
        employee_id: 42,
        employee_snapshot: { fullName: "Emmy Malekela" },
      }),
    ).toBe("Emmy Malekela")
  })
})
