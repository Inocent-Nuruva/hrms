import { describe, expect, it } from "vitest"

import { readRoleNamesFromUnknown } from "./dashboard-permissions"
import {
  canSeeHrLeaveRequestsQueue,
  isHumanResourcesEmployeeRecord,
  resolveHomeDashboardKind,
  showsPersonalRoutesAlongsideWorkRoutes,
} from "./dashboard-home"

describe("isHumanResourcesEmployeeRecord", () => {
  it("recognizes a direct employee department", () => {
    expect(
      isHumanResourcesEmployeeRecord({
        employee_no: "AICL/00035",
        primary_department: { name: "Human Resources" },
      }),
    ).toBe(true)
  })

  it("recognizes the nested employee dashboard envelope", () => {
    expect(
      isHumanResourcesEmployeeRecord({
        data: {
          employee: {
            primary_department: { name: "Human Resources" },
          },
        },
      }),
    ).toBe(true)
  })

  it("does not infer HR from an unrelated position label", () => {
    expect(
      isHumanResourcesEmployeeRecord({
        primary_department: { name: "Administration" },
        primary_position: { name: "Human Resources Officer" },
      }),
    ).toBe(false)
  })
})

describe("resolveHomeDashboardKind", () => {
  it("sends platform scope to the platform operations dashboard", () => {
    expect(
      resolveHomeDashboardKind({
        accessMode: "admin",
        scope: "platform",
        permissionLabels: ["companies:read"],
        roleNames: ["SUPER_ADMIN"],
      }),
    ).toBe("platform")
  })

  it("sends an HR dashboard holder to the HR dashboard even with company-dashboard access", () => {
    expect(
      resolveHomeDashboardKind({
        accessMode: "admin",
        permissionLabels: ["company_dashboard:read", "dashboards:read", "dashboard:hr"],
        roleNames: ["HR_ADMIN"],
      }),
    ).toBe("hr")
  })

  it("ignores role-name text: an HR-sounding custom role without grants is an employee", () => {
    expect(
      resolveHomeDashboardKind({
        accessMode: "employee",
        permissionLabels: [],
        roleNames: ["Manager - Head of Department - HR Manager"],
      }),
    ).toBe("employee")
  })

  it("uses an explicit HR dashboard grant before the employee fallback", () => {
    expect(
      resolveHomeDashboardKind({
        accessMode: "employee",
        permissionLabels: ["analytics:dashboards-hr"],
        roleNames: ["COMPANY_USER"],
      }),
    ).toBe("hr")
  })

  it("sends a line manager without the company overview to the manager dashboard", () => {
    expect(
      resolveHomeDashboardKind({
        accessMode: "admin",
        permissionLabels: ["manager_team:read"],
        roleNames: ["Custom Team Lead"],
      }),
    ).toBe("manager")
  })

  it("sends management dashboard holders to the management dashboard", () => {
    expect(
      resolveHomeDashboardKind({
        accessMode: "admin",
        permissionLabels: ["company_dashboard:read", "dashboard:management"],
        roleNames: ["VIEWER"],
      }),
    ).toBe("management")
  })

  it("sends company admin (HR + management dashboards) to the company overview", () => {
    expect(
      resolveHomeDashboardKind({
        accessMode: "admin",
        permissionLabels: [
          "company_dashboard:read",
          "dashboard:hr",
          "dashboard:management",
          "dashboard:manager",
          "analytics:dashboards-sales-field",
        ],
        roleNames: ["COMPANY_ADMIN"],
      }),
    ).toBe("company")
  })

  it("uses the sales-field dashboard grant", () => {
    expect(
      resolveHomeDashboardKind({
        accessMode: "admin",
        permissionLabels: ["analytics:dashboards-sales-field"],
        roleNames: ["COMPANY_USER"],
      }),
    ).toBe("sales-field")
  })

  it("prefers an explicit company dashboard assignment over manager scope grants", () => {
    expect(
      resolveHomeDashboardKind({
        accessMode: "admin",
        permissionLabels: ["company_dashboard:read", "manager_self_service:read"],
        roleNames: [],
      }),
    ).toBe("company")
  })

  it("prefers a company dashboard assignment over department-scoped manager inference", () => {
    expect(
      resolveHomeDashboardKind({
        accessMode: "admin",
        permissionLabels: ["company_dashboard:read", "data_scope:department"],
        roleNames: [],
      }),
    ).toBe("company")
  })

  it("lets an explicit company dashboard assignment override manager grants", () => {
    expect(
      resolveHomeDashboardKind({
        accessMode: "admin",
        permissionLabels: ["company_dashboard:read", "dashboard:manager", "manager_team:read"],
        roleNames: ["MANAGER"],
      }),
    ).toBe("company")
  })

  it("reads role names from the user record and JWT-shaped payload", () => {
    expect(
      readRoleNamesFromUnknown({
        roles: [{ name: "HR_ADMIN", display_name: "HR Admin" }],
      }),
    ).toEqual(["HR_ADMIN"])
  })

  it("keeps employees on the self-service home", () => {
    expect(
      resolveHomeDashboardKind({
        accessMode: "employee",
        permissionLabels: [],
        roleNames: ["COMPANY_USER"],
      }),
    ).toBe("employee")
  })

  it("does not let the company overview grant replace the employee home dashboard", () => {
    expect(
      resolveHomeDashboardKind({
        accessMode: "employee",
        permissionLabels: ["company_dashboard:read", "data_scope:department"],
        roleNames: ["COMPANY_USER"],
      }),
    ).toBe("employee")
  })

  it("gives employee-shell team leads the manager home from their team grant", () => {
    expect(
      resolveHomeDashboardKind({
        accessMode: "employee",
        permissionLabels: ["manager_team:read"],
        roleNames: ["Anything"],
      }),
    ).toBe("manager")
  })
})

describe("canSeeHrLeaveRequestsQueue", () => {
  it("shows the company leave queue to HR", () => {
    expect(
      canSeeHrLeaveRequestsQueue({
        accessMode: "admin",
        permissionLabels: ["leave_requests:read", "leave_requests:approve", "dashboard:hr"],
        roleNames: ["HR_ADMIN"],
      }),
    ).toBe(true)
  })

  it("hides the company leave queue from company admin", () => {
    expect(
      canSeeHrLeaveRequestsQueue({
        accessMode: "admin",
        permissionLabels: ["leave_requests:read", "leave_requests:approve", "company_dashboard:read"],
        roleNames: ["COMPANY_ADMIN"],
      }),
    ).toBe(false)
  })

  it("shows leave oversight to a company administrator with a dedicated grant", () => {
    expect(
      canSeeHrLeaveRequestsQueue({
        accessMode: "admin",
        homeDashboardKind: "company",
        scope: "company",
        permissionLabels: ["leave_requests:read", "leave_requests:record-return"],
        roleNames: ["COMPANY_ADMIN"],
      }),
    ).toBe(true)
  })

  it("uses an explicit home kind when department detection upgraded the person to HR", () => {
    expect(
      canSeeHrLeaveRequestsQueue({
        homeDashboardKind: "hr",
        accessMode: "employee",
        permissionLabels: ["leave_requests:approve"],
        roleNames: ["COMPANY_USER"],
      }),
    ).toBe(true)
  })
})

describe("showsPersonalRoutesAlongsideWorkRoutes", () => {
  it("keeps personal routes available to HR and managers", () => {
    expect(showsPersonalRoutesAlongsideWorkRoutes("hr")).toBe(true)
    expect(showsPersonalRoutesAlongsideWorkRoutes("manager")).toBe(true)
  })

  it("keeps personal routes when the identity only exposes manager permissions", () => {
    expect(
      showsPersonalRoutesAlongsideWorkRoutes("company", ["manager_team:read"]),
    ).toBe(true)
  })

  it("does not add the personal group to company operations", () => {
    expect(showsPersonalRoutesAlongsideWorkRoutes("company")).toBe(false)
  })
})
