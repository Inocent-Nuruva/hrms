import { test, type Page } from "@playwright/test"
import { DASHBOARD_AUTH_COOKIE } from "../../src/lib/dashboard-permissions"

export async function installDashboardFixture(
  page: Page,
  scope: "platform" | "company" | "employee",
  grants: string[],
  includeLegacyToken = true,
  options: { employeeLinked?: boolean; preserveSwitchedSession?: boolean } = {},
) {
  const { employeeLinked, preserveSwitchedSession = false } = options
  const platform = scope === "platform"
  const employee = scope === "employee"
  const user = {
    id: 31,
    fullName: "UAT tester",
    email: "tester@example.test",
    scope: platform ? "platform" : "company",
    userType: platform ? "OWNER" : "COMPANY_USER",
    roles: platform
      ? [
          grants.includes("companies:delete")
            ? "SUPER_ADMIN"
            : "PLATFORM_ADMINISTRATOR",
        ]
      : [employee ? "EMPLOYEE" : "HR"],
    permissions: platform
      ? grants
      : [
          ...(employee
            ? ["data_scope:self"]
            : ["data_scope:company", "company_dashboard:read"]),
          ...grants,
        ],
    ...(platform ? {} : { companyId: 17, companyMembershipId: 33 }),
    dashboardType: employee ? "employee" : "admin",
    ...(employeeLinked === undefined ? {} : { employeeLinked, employeeId: employeeLinked ? "7" : undefined }),
    accessContextResolved: true,
  }
  const tokenPayload = {
    ...user,
    sub: user.id,
    membershipId: user.companyMembershipId,
    exp: Math.floor(Date.now() / 1000) + 3600,
  }
  const token = `eyJhbGciOiJub25lIn0.${Buffer.from(JSON.stringify(tokenPayload)).toString("base64url")}.fixture`
  await page.context().addCookies([
    {
      name: DASHBOARD_AUTH_COOKIE,
      value: "1",
      url: test.info().project.use.baseURL!,
    },
  ])
  await page.addInitScript(
    ({ user, token, includeLegacyToken, preserveSwitchedSession }) => {
      if (
        preserveSwitchedSession &&
        sessionStorage.getItem("hrms.test.session-initialized")
      )
        return
      if (preserveSwitchedSession)
        sessionStorage.setItem("hrms.test.session-initialized", "1")
      localStorage.setItem(
        "hrms.auth.session.v1",
        JSON.stringify({
          tokens: { accessToken: token, refreshToken: "fixture" },
          user,
          credentialVersion: "test-fixture",
        })
      )
      if (includeLegacyToken)
        localStorage.setItem("hrms.admin.accessToken", token)
      localStorage.setItem("ess.auth.user", JSON.stringify(user))
      sessionStorage.setItem(
        "hrms.dashboard.actorPermissions",
        JSON.stringify(user.permissions)
      )
    },
    { user, token, includeLegacyToken, preserveSwitchedSession }
  )

  return user
}
