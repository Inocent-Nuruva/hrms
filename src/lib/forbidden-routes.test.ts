import { afterEach, describe, expect, it, vi } from "vitest"

import { canAccessDashboardRoute } from "./dashboard-permissions"
import {
  canOpenUsersAdminPage,
  canSeeDashboardPage,
  confirmPlatformRoute,
  firstVisibleSiblingOrHome,
  isRememberedForbiddenRoute,
  rememberForbiddenRoute,
} from "./forbidden-routes"

describe("forbidden route memory", () => {
  it("allows a company admin to open the personal dashboard route", () => {
    expect(canAccessDashboardRoute("/dashboard/me", [], "admin")).toBe(true)
    expect(canSeeDashboardPage("/dashboard/me", [], "admin", { scope: "company" })).toBe(true)
    expect(canSeeDashboardPage("/dashboard/me", [], "admin", { scope: "platform" })).toBe(false)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function stubSession() {
    const store = new Map<string, string>()
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value)
        },
        removeItem: (key: string) => {
          store.delete(key)
        },
        clear: () => store.clear(),
      },
      dispatchEvent: () => true,
    })
  }

  it("keeps Forms & Feedback visible despite a previously remembered denial", () => {
    stubSession()
    window.sessionStorage.setItem("hrms.forbiddenRoutes.v3", JSON.stringify(["/dashboard/forms-feedback"]))
    expect(canSeeDashboardPage("/dashboard/forms-feedback", ["forms_feedback:manage"], "admin")).toBe(true)
    rememberForbiddenRoute("/dashboard/forms-feedback")
    expect(isRememberedForbiddenRoute("/dashboard/forms-feedback")).toBe(false)
    expect(canSeeDashboardPage("/dashboard/forms-feedback", [], "employee")).toBe(true)
  })

  it("hides only the tab that failed, not sibling tabs", () => {
    stubSession()
    expect(canSeeDashboardPage("/dashboard/structure/grades", ["employee_grades:read"], "admin")).toBe(true)
    rememberForbiddenRoute("/dashboard/structure/grades")
    expect(isRememberedForbiddenRoute("/dashboard/structure/grades")).toBe(true)
    expect(isRememberedForbiddenRoute("/dashboard/structure/cost-centers")).toBe(false)
    expect(canSeeDashboardPage("/dashboard/structure/grades", ["employee_grades:read"], "admin")).toBe(false)
    expect(
      canSeeDashboardPage("/dashboard/structure/cost-centers", ["cost_centers:read"], "admin"),
    ).toBe(true)
  })

  it("still hides operations routes that lack JWT grants", () => {
    expect(canAccessDashboardRoute("/dashboard/field/overview", ["employees:read"], "admin")).toBe(false)
    expect(canSeeDashboardPage("/dashboard/sms/overview", ["employees:read"], "admin")).toBe(false)
    expect(canSeeDashboardPage("/dashboard/sms", ["employees:read"], "admin")).toBe(false)
  })

  it("opens the first SMS tab from the section root instead of the dashboard", () => {
    expect(firstVisibleSiblingOrHome("/dashboard/sms", ["sms:logs-read"], "admin")).toBe(
      "/dashboard/sms/overview",
    )
    expect(canSeeDashboardPage("/dashboard/sms", ["sms:logs-read"], "admin")).toBe(true)
    expect(
      firstVisibleSiblingOrHome(
        "/dashboard/sms",
        ["sms:settings-read", "sms:logs-read", "companies:read"],
        "admin",
      ),
    ).toBe("/dashboard/sms/overview")
    expect(
      canSeeDashboardPage("/dashboard/sms/overview", ["sms:settings-read"], "admin"),
    ).toBe(true)
    expect(
      canSeeDashboardPage("/dashboard/sms/platform", ["sms:settings-read", "companies:read"], "admin"),
    ).toBe(false)
  })

  it("does not hide company SMS after an API permission error", () => {
    stubSession()
    rememberForbiddenRoute("/dashboard/sms")
    rememberForbiddenRoute("/dashboard/sms/overview")
    rememberForbiddenRoute("/dashboard/sms/registry")
    rememberForbiddenRoute("/dashboard/sms/logs")
    expect(isRememberedForbiddenRoute("/dashboard/sms/overview")).toBe(false)
    expect(canSeeDashboardPage("/dashboard/sms/overview", ["sms:logs-read"], "admin")).toBe(true)
    expect(canSeeDashboardPage("/dashboard/sms", ["sms:logs-read"], "admin")).toBe(true)
  })

  it("sends a forbidden tab to the next visible sibling", () => {
    stubSession()
    rememberForbiddenRoute("/dashboard/structure/grades")
    expect(
      firstVisibleSiblingOrHome("/dashboard/structure/grades", ["cost_centers:read"], "admin"),
    ).toBe("/dashboard/structure/cost-centers")
  })

  it("does not hide My pages after an API permission error", () => {
    stubSession()
    rememberForbiddenRoute("/dashboard/me/probation")
    rememberForbiddenRoute("/dashboard/me/leave/requests")
    rememberForbiddenRoute("/dashboard/attendance/today")
    expect(isRememberedForbiddenRoute("/dashboard/me/probation")).toBe(false)
    expect(isRememberedForbiddenRoute("/dashboard/me/leave/requests")).toBe(false)
    expect(isRememberedForbiddenRoute("/dashboard/attendance/today")).toBe(false)
    expect(firstVisibleSiblingOrHome("/dashboard/probation/overview", [], "employee")).toBe(
      "/dashboard/me/probation",
    )
  })

  it("shows self-service in company admin navigation but not platform navigation", () => {
    expect(canSeeDashboardPage("/dashboard/attendance/today", [], "admin", { scope: "company" })).toBe(true)
    expect(canSeeDashboardPage("/dashboard/attendance/today", [], "admin", { scope: "platform" })).toBe(false)
  })

  it("shows self-service tabs in the admin shell when the actor is a manager", () => {
    const options = {
      homeDashboardKind: "manager" as const,
      roleNames: ["MANAGER"],
      scope: "company" as const,
    }
    expect(
      canSeeDashboardPage(
        "/dashboard/me/activities/today",
        ["work_activities:self-service-read"],
        "admin",
        options,
      ),
    ).toBe(true)
    expect(
      canSeeDashboardPage(
        "/dashboard/me/activities/reports",
        ["manager_team:read"],
        "admin",
        options,
      ),
    ).toBe(true)
  })

  it("exposes My team to probation reviewers in either shell and preserves the HR page grants", () => {
    for (const mode of ["employee", "admin"] as const) {
      expect(canAccessDashboardRoute("/dashboard/probation/team", ["probation_reviews:manager-review"], mode)).toBe(true)
      expect(canAccessDashboardRoute("/dashboard/probation/team", ["data_scope:self"], mode)).toBe(false)
      expect(canAccessDashboardRoute("/dashboard/probation/letter-templates", ["probation_reviews:manager-review"], mode)).toBe(false)
    }
  })

  it("keeps employee-mode probation redirects inside the My shell", () => {
    expect(canAccessDashboardRoute("/dashboard/probation/cases", ["probation:read"], "employee")).toBe(false)
    expect(
      firstVisibleSiblingOrHome("/dashboard/probation/cases", ["probation:read"], "employee"),
    ).toBe("/dashboard/me/probation")
  })

  it("shows permission-granted HR routes in employee navigation", () => {
    expect(canAccessDashboardRoute("/dashboard/employees/all", ["employees:read"], "employee")).toBe(true)
    expect(canSeeDashboardPage("/dashboard/employees/all", ["employees:read"], "employee")).toBe(true)
    expect(canSeeDashboardPage("/dashboard/companies", ["employees:read"], "employee")).toBe(false)
  })

  it("opens Business Trips from the Official Duty section with a trip permission", () => {
    expect(
      firstVisibleSiblingOrHome(
        "/dashboard/official-duty",
        ["attendance_business_trips:approve"],
        "employee",
      ),
    ).toBe("/dashboard/official-duty/activities")
  })

  it("redirects restricted self-service manager routes to a safe fallback", () => {
    expect(firstVisibleSiblingOrHome("/dashboard/me/team/overview", [], "employee")).toBe(
      "/dashboard/me/profile",
    )
  })

  it("keeps admin-shell fallbacks out of personal self-service routes", () => {
    expect(firstVisibleSiblingOrHome("/dashboard/operations/payroll", [], "admin")).toBe(
      "/dashboard",
    )
    expect(firstVisibleSiblingOrHome("/dashboard/probation/team", [], "admin")).toBe(
      "/dashboard",
    )
  })

  it("does not hide Reports after an analytics permission error", () => {
    stubSession()
    rememberForbiddenRoute("/dashboard/operations/reports")
    expect(isRememberedForbiddenRoute("/dashboard/operations/reports")).toBe(false)
    expect(
      canSeeDashboardPage("/dashboard/operations/reports", ["attendance_summaries:read"], "admin"),
    ).toBe(true)
  })

  it("lets a self-scoped employee open shared Reports for personal KPI reports", () => {
    expect(canAccessDashboardRoute("/dashboard/operations/reports", ["data_scope:self"], "employee")).toBe(true)
    expect(canSeeDashboardPage("/dashboard/operations/reports?tab=kpi", ["data_scope:self"], "employee", { scope: "company", roleNames: ["EMPLOYEE"] })).toBe(true)
    expect(canAccessDashboardRoute("/dashboard/operations/scheduled-reporting", ["data_scope:self"], "employee")).toBe(false)
  })

  it("recognizes manager self-service access to the manager insights route", () => {
    expect(canAccessDashboardRoute("/dashboard/insights/manager", ["manager_self_service:read"], "employee")).toBe(true)
    expect(canAccessDashboardRoute("/dashboard/insights/manager", [], "employee")).toBe(false)
  })

  it("hides Companies until GET /api/companies is confirmed", () => {
    stubSession()
    expect(
      canSeeDashboardPage("/dashboard/companies", ["companies:read"], "admin"),
    ).toBe(false)
    confirmPlatformRoute("/dashboard/companies")
    expect(
      canSeeDashboardPage("/dashboard/companies", ["companies:read"], "admin"),
    ).toBe(true)
  })

  it("hides the Structure nav item when no child page is usable", () => {
    stubSession()
    expect(
      canSeeDashboardPage(
        "/dashboard/structure",
        ["cost_centers:read", "employee_grades:read"],
        "admin",
      ),
    ).toBe(true)
    rememberForbiddenRoute("/dashboard/structure/cost-centers")
    rememberForbiddenRoute("/dashboard/structure/grades")
    expect(canSeeDashboardPage("/dashboard/structure", ["employee_numbering:read"], "admin")).toBe(true)
    expect(canSeeDashboardPage("/dashboard/structure", ["cost_centers:read"], "admin")).toBe(false)
  })

  it("keeps Companies hidden after a platform-scope 403", () => {
    stubSession()
    confirmPlatformRoute("/dashboard/companies")
    rememberForbiddenRoute("/dashboard/companies")
    expect(
      canSeeDashboardPage("/dashboard/companies", ["companies:read"], "admin"),
    ).toBe(false)
  })
})

describe("canOpenUsersAdminPage", () => {
  it("opens for platform scope and for company_users:read holders, never by role name", () => {
    expect(canOpenUsersAdminPage({ scope: "platform" })).toBe(true)
    expect(canOpenUsersAdminPage({ scope: "company", permissionLabels: ["company_users:read"] })).toBe(true)
    expect(canOpenUsersAdminPage({ scope: "company", permissionLabels: ["users:read"] })).toBe(false)
    expect(canOpenUsersAdminPage({ scope: "company", permissionLabels: [] })).toBe(false)
  })
})
