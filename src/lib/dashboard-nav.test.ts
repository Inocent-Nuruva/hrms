import { describe, expect, it } from "vitest"

import { canShowKpiNavigationRoute, mergeUniqueNavItems, selfServiceHomeFor } from "./dashboard-nav"
import { canSeeDashboardPage } from "./forbidden-routes"

describe("mixed employee helper navigation", () => {
  it("matches KPI navigation to KPI permissions, not role names", () => {
    // Grants per system role from migration 1798100700000.
    const grants: Record<string, string[]> = {
      COMPANY_ADMIN: ["kpi:administer", "kpi:manage", "kpi:read", "kpi_assignments:read"],
      HR_ADMIN: ["kpi:administer", "kpi:manage", "kpi:read", "kpi_assignments:read"],
      MANAGER: ["kpi:manage", "kpi:read", "kpi_assignments:read"],
      VIEWER: ["kpi:read", "kpi_assignments:read"],
      EMPLOYEE: ["kpi:self-service"],
    }
    const see = (url: string, role: string, scope: "company" | "platform" = "company") =>
      canShowKpiNavigationRoute(url, ["IGNORED"], scope, grants[role])
    for (const role of ["COMPANY_ADMIN", "HR_ADMIN"]) {
      expect(see("/dashboard/kpi", role)).toBe(true)
      expect(see("/dashboard/kpi/reviews", role)).toBe(true)
      expect(see("/dashboard/kpi/evaluations", role)).toBe(true)
      expect(see("/dashboard/kpi/evaluation-cycles", role)).toBe(true)
      expect(see("/dashboard/kpi/analytics", role)).toBe(true)
      expect(see("/dashboard/kpi/reports", role)).toBe(true)
      expect(see("/dashboard/me/kpi/reports", role)).toBe(false)
      expect(see("/dashboard/me/kpi", role)).toBe(true)
    }
    expect(see("/dashboard/kpi/scorecards", "MANAGER")).toBe(true)
    expect(see("/dashboard/kpi/reviews", "MANAGER")).toBe(true)
    expect(see("/dashboard/kpi/evaluations", "MANAGER")).toBe(true)
    expect(see("/dashboard/kpi/evaluation-cycles", "MANAGER")).toBe(false)
    expect(see("/dashboard/kpi/analytics", "VIEWER")).toBe(true)
    expect(see("/dashboard/kpi/reviews", "VIEWER")).toBe(false)
    expect(see("/dashboard/kpi/evaluations", "VIEWER")).toBe(false)
    expect(see("/dashboard/me/evaluations", "VIEWER")).toBe(false)
    expect(see("/dashboard/me/kpi", "EMPLOYEE")).toBe(true)
    expect(see("/dashboard/me/kpi/reports", "EMPLOYEE")).toBe(true)
    expect(see("/dashboard/kpi", "EMPLOYEE")).toBe(false)
    expect(canShowKpiNavigationRoute("/dashboard/kpi", ["COMPANY_ADMIN"], "company", [])).toBe(false)
    expect(canShowKpiNavigationRoute("/dashboard/kpi", ["TEST"], "company", ["kpi_assignments:read"])).toBe(true)
    expect(canShowKpiNavigationRoute("/dashboard/kpi/assignments", ["TEST"], "company", ["kpi_assignments:read", "kpi_assignments:create"])).toBe(true)
    expect(canShowKpiNavigationRoute("/dashboard/kpi/reviews", ["TEST"], "company", ["kpi_assignments:read"])).toBe(false)
    expect(canShowKpiNavigationRoute("/dashboard/kpi/create", ["TEST"], "company", ["kpi_definitions:create"])).toBe(true)
    expect(canShowKpiNavigationRoute("/dashboard/kpi/create", ["TEST"], "company", ["kpi:manage"])).toBe(true)
    expect(see("/dashboard/kpi", "COMPANY_ADMIN", "platform")).toBe(false)
    expect(canShowKpiNavigationRoute("/dashboard/leave-management", [], "company")).toBe(true)
  })
  it("keeps personal routes visible to company users in an admin shell", () => {
    const permissions: string[] = []
    const options = { scope: "company" as const }
    expect(canSeeDashboardPage("/dashboard/me/probation", permissions, "admin", options)).toBe(true)
    expect(canSeeDashboardPage("/dashboard/me/leave/requests", permissions, "admin", options)).toBe(true)
  })

  it("does not expose company employee self-service to platform operators", () => {
    expect(
      canSeeDashboardPage("/dashboard/me/profile", [], "admin", {
        scope: "platform",
      }),
    ).toBe(false)
  })

  it("puts My links ahead of granted admin routes and does not drop either", () => {
    const merged = mergeUniqueNavItems(
      [
        { title: "My Leave", url: "/dashboard/me/leave/requests" },
        { title: "My Probation", url: "/dashboard/me/probation" },
      ],
      [
        { title: "Attendance", url: "/dashboard/attendance" },
        { title: "My Leave", url: "/dashboard/me/leave/requests" },
      ],
    )
    expect(merged.map((item) => item.title)).toEqual([
      "My Leave",
      "My Probation",
      "Attendance",
    ])
  })

  it("maps HR modules back to the matching My page instead of the dashboard", () => {
    expect(selfServiceHomeFor("/dashboard/probation/cases")).toBe("/dashboard/me/probation")
    expect(selfServiceHomeFor("/dashboard/leave-management/requests")).toBe(
      "/dashboard/me/leave/requests",
    )
    expect(selfServiceHomeFor("/dashboard/finance/servicing")).toBe("/dashboard/me/finance/applications")
    // Payroll pages are HR-only; there is no matching My page.
    expect(selfServiceHomeFor("/dashboard/payroll/setup")).toBeNull()
    expect(selfServiceHomeFor("/dashboard/payroll/enrollment")).toBeNull()
    expect(selfServiceHomeFor("/dashboard/payroll/enrollment/12")).toBeNull()
    expect(selfServiceHomeFor("/dashboard/payroll/activation")).toBeNull()
    expect(selfServiceHomeFor("/dashboard/field/visits")).toBe("/dashboard/official-duty/my-field/visits")
    expect(selfServiceHomeFor("/dashboard/official-duty/team-activities")).toBe("/dashboard/official-duty/daily-activities")
    expect(selfServiceHomeFor("/dashboard/attendance/policies")).toBe("/dashboard/attendance/attendance-history")
    expect(selfServiceHomeFor("/dashboard/me/insights")).toBe("/dashboard/me/insights")
    expect(selfServiceHomeFor("/dashboard/to-do")).toBe("/dashboard/to-do")
  })
})
