import { expect, test } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

for (const canView of [true, false]) {
  test(`employee access history ${canView ? "shows paginated changes" : "is hidden from other viewers"}`, async ({ page }) => {
    const viewer = await installDashboardFixture(page, "company", ["employees:read", "company_users:read", ...(canView ? ["security_events:read"] : [])])
    const employee = {
      id: 17, employee_no: "EMP-0017", first_name: "Casey", last_name: "Example", employment_status: "ACTIVE",
      company_user_id: 88, company_user: { id: 88, user_id: 87, status: "active", user: { email: "casey@example.test" } },
    }
    const requested: string[] = []
    await page.route("**/api/**", async (route) => {
      const url = new URL(route.request().url())
      if (url.pathname === "/api/employees/by-number/EMP-0017") {
        await route.fulfill({ json: employee })
      } else if (url.pathname === "/api/employees/17/account-access") {
        await route.fulfill({ json: { account: {
          revision: "a".repeat(64), membership_id: 88, status: "active", can_edit: false, can_view_history: canView,
          roles: [{ role_id: 9, scope_type: "direct_reports" }], role_catalog: [{ id: 9, name: "REPORT_VIEWER", display_name: "Report viewer" }],
          direct_permissions: [], effective_permissions: [], blocks: [], block_options: [],
        } } })
      } else if (url.pathname === "/api/employees/17/account-access/history") {
        const number = Number(url.searchParams.get("page"))
        requested.push(String(number))
        await route.fulfill({ json: {
          data: [{
            id: number, event_type: number === 1 ? "ROLE_ASSIGNED" : "ROLE_REVOKED", occurred_at: "2026-12-20T11:12:13Z",
            actor_user_id: 1, actor_name: "Case Administrator", reason: "Temporary department coverage",
            old_values: null, new_values: { scope_type: "direct_reports" },
          }],
          meta: { currentPage: number, totalPages: 2, hasNextPage: number === 1, hasPreviousPage: number === 2 },
        } })
      } else if (["/api/auth/session", "/api/users/me"].includes(url.pathname)) {
        await route.fulfill({ json: { ...viewer, data: viewer } })
      } else {
        await route.fulfill({ json: { data: [] } })
      }
    })
    await page.goto("/dashboard/employees/profile/EMP-0017", { waitUntil: "domcontentloaded" })
    await page.getByRole("tab", { name: /^Account\b/ }).click({ timeout: 90_000 })
    await expect(page.getByText("Direct reports", { exact: true })).toBeVisible()
    await expect(page.getByText("View-only access")).toBeVisible()
    const history = page.getByRole("region", { name: "Access history" })
    if (canView) {
      await history.getByText("Role assigned or updated", { exact: true }).click()
      await expect(history).toContainText("Case Administrator")
      await expect(history).toContainText("Temporary department coverage")
      await expect(history).toContainText("direct_reports")
      await history.getByRole("button", { name: "Next" }).click()
      await expect(history).toContainText("Page 2 of 2")
      expect([...new Set(requested)]).toEqual(["1", "2"])
    } else {
      await expect(history).toHaveCount(0)
      expect(requested).toEqual([])
    }
  })
}
