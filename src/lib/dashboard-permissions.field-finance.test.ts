import { describe, expect, it } from "vitest"

import {
  canAccessDashboardRoute,
  hasFieldAccess,
  hasFinanceAccess,
} from "./dashboard-permissions"

const COMPANY_ADMIN_PERMISSIONS = [
  "company_dashboard:read",
  "company_data:read",
  "company_users:read",
  "employees:read",
  "roles:read",
]

describe("field and finance route access", () => {
  it("keeps Field management and team reviews behind their grants in Official Duty", () => {
    const root = "/dashboard/official-duty"
    const employee = ["data_scope:self", "field_visits:self-service-read"]
    expect(canAccessDashboardRoute(`${root}/my-field/visits`, employee, "employee")).toBe(true)
    expect(canAccessDashboardRoute(`${root}/field/visits`, employee, "employee")).toBe(false)
    expect(canAccessDashboardRoute(`${root}/team-activities`, employee, "employee")).toBe(false)
    expect(canAccessDashboardRoute(`${root}/field/visits`, ["field_visits:hr-read"], "admin")).toBe(true)
    expect(canAccessDashboardRoute(`${root}/field/parties`, ["field_visits:hr-read"], "admin")).toBe(false)
    expect(canAccessDashboardRoute(`${root}/team-activities`, ["work_activities:manager-review"], "admin")).toBe(true)
  })

  it("hides field operations without a field permission", () => {
    expect(
      canAccessDashboardRoute("/dashboard/field/overview", COMPANY_ADMIN_PERMISSIONS, "admin"),
    ).toBe(false)
    expect(hasFieldAccess(COMPANY_ADMIN_PERMISSIONS)).toBe(false)
  })

  it("shows field visits for field_visits:hr-read but not parties", () => {
    expect(
      canAccessDashboardRoute("/dashboard/field/visits", ["field_visits:hr-read"], "admin"),
    ).toBe(true)
    expect(
      canAccessDashboardRoute("/dashboard/field/visits", ["field_visits:hr-read"], "employee"),
    ).toBe(true)
    expect(
      canAccessDashboardRoute("/dashboard/field/parties", ["field_visits:hr-read"], "admin"),
    ).toBe(false)
    expect(
      canAccessDashboardRoute("/dashboard/field/parties", ["field_visits:config"], "admin"),
    ).toBe(true)
  })

  it("hides finance operations without a finance permission", () => {
    expect(
      canAccessDashboardRoute("/dashboard/finance/overview", COMPANY_ADMIN_PERMISSIONS, "admin"),
    ).toBe(false)
    expect(hasFinanceAccess(COMPANY_ADMIN_PERMISSIONS)).toBe(false)
  })

  it("shows finance applications for read, not products or accounts", () => {
    expect(
      canAccessDashboardRoute("/dashboard/finance/applications", ["employee_finance:applications-read"], "admin"),
    ).toBe(true)
    expect(
      canAccessDashboardRoute("/dashboard/finance/accounts", ["employee_finance:applications-read"], "employee"),
    ).toBe(false)
    expect(
      canAccessDashboardRoute("/dashboard/finance/accounts", ["employee_finance:accounts-read"], "admin"),
    ).toBe(true)
    expect(
      canAccessDashboardRoute("/dashboard/finance/products", ["employee_finance:applications-read"], "admin"),
    ).toBe(false)
    expect(
      canAccessDashboardRoute("/dashboard/finance/products", ["employee_finance:products"], "admin"),
    ).toBe(true)
  })

  it("gates each payroll page by its own permissions", () => {
    const setup = "/dashboard/payroll/setup"
    const enrollment = "/dashboard/payroll/enrollment"
    const activation = "/dashboard/payroll/activation"
    expect(canAccessDashboardRoute(setup, ["payroll:config-read"], "admin")).toBe(true)
    expect(canAccessDashboardRoute(enrollment, ["payroll:config-read"], "admin")).toBe(false)
    expect(canAccessDashboardRoute(activation, ["payroll:config-read"], "admin")).toBe(false)

    for (const permission of ["payroll:profiles-read", "payroll:profiles"]) {
      expect(canAccessDashboardRoute(enrollment, [permission], "admin")).toBe(true)
      expect(canAccessDashboardRoute(`${enrollment}/12`, [permission], "admin")).toBe(true)
      expect(canAccessDashboardRoute(setup, [permission], "admin")).toBe(false)
      expect(canAccessDashboardRoute(activation, [permission], "admin")).toBe(false)
    }

    for (const permission of ["payroll:activate", "payroll:periods-read"]) {
      expect(canAccessDashboardRoute(activation, [permission], "admin")).toBe(true)
      expect(canAccessDashboardRoute(enrollment, [permission], "admin")).toBe(false)
    }

    for (const permission of ["payroll:config-read", "payroll:profiles", "payroll:activate"]) {
      expect(canAccessDashboardRoute("/dashboard/payroll", [permission], "admin")).toBe(true)
    }

    expect(canAccessDashboardRoute(enrollment, COMPANY_ADMIN_PERMISSIONS, "admin")).toBe(false)
    expect(canAccessDashboardRoute(activation, COMPANY_ADMIN_PERMISSIONS, "admin")).toBe(false)
  })

  it("allows the record-scoped payroll approval queue without enrollment list access", () => {
    expect(canAccessDashboardRoute("/dashboard/payroll/approvals", [], "employee")).toBe(true)
    expect(canAccessDashboardRoute("/dashboard/payroll/approvals/12", [], "employee")).toBe(true)
    expect(canAccessDashboardRoute("/dashboard/payroll/enrollment/12", [], "employee")).toBe(false)
  })

  it("leaves personal field and finance available without operations permissions", () => {
    expect(canAccessDashboardRoute("/dashboard/me/field/visits", [], "employee")).toBe(true)
    expect(canAccessDashboardRoute("/dashboard/me/finance", [], "admin")).toBe(true)
    expect(canAccessDashboardRoute("/dashboard/me/finance/applications", [], "employee")).toBe(true)
    expect(canAccessDashboardRoute("/dashboard/me/finance/payroll", [], "employee")).toBe(true)
  })

  it("requires the own-payroll grant for personal salary detail routes", () => {
    for (const view of ["payslips", "earnings", "deductions", "history"]) {
      const path = `/dashboard/me/finance/${view}`
      expect(canAccessDashboardRoute(path, ["employee_finance:applications-self"], "employee")).toBe(false)
      expect(canAccessDashboardRoute(path, ["payroll:payslips-self"], "employee")).toBe(true)
    }
  })
})
