import { describe, expect, it } from "vitest"
import { kpiNumericCodeFromName } from "./kpi-identifier"
import { validateKpiDefinition } from "./kpi-definition-validation"

describe("KPI code generation", () => {
  it("creates a stable five-digit code from a name and accepts it as a KPI definition", () => {
    const code = kpiNumericCodeFromName("IT tickets resolved")
    expect(code).toMatch(/^\d{5}$/)
    expect(kpiNumericCodeFromName("IT tickets resolved")).toBe(code)
    expect(validateKpiDefinition({ code, name: "IT tickets resolved", category: "IT", measurementType: "numeric", direction: "higher", frequency: "monthly" })).toBeNull()
  })

  it("keeps existing letter-led KPI identifiers valid", () => {
    expect(validateKpiDefinition({ code: "OLD_KPI", name: "Existing KPI", category: "IT", measurementType: "numeric", direction: "higher", frequency: "monthly" })).toBeNull()
  })
})
