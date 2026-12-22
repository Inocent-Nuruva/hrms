import { expect, test } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

test("shows collateral permissions and keeps a blocked permission visible", async ({ page }) => {
  const viewer = await installDashboardFixture(page, "company", ["employees:read", "company_users:read", "company_users:update"])
  const employee = {
    id: 17, employee_no: "EMP-0017", first_name: "Casey", last_name: "Example", employment_status: "ACTIVE",
    company_user_id: 88, company_user: { id: 88, user_id: 87, status: "active", user: { email: "casey@example.test" } },
  }
  let blocked = false
  const changes: unknown[] = []
  const key = "leave_balances:read-own"
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === "/api/employees/by-number/EMP-0017") {
      await route.fulfill({ json: employee })
    } else if (path === "/api/employees/17/account-access") {
      await route.fulfill({ json: { account: {
        revision: blocked ? "b".repeat(64) : "a".repeat(64), membership_id: 88, status: "active", can_edit: true,
        roles: [], role_catalog: [], direct_permissions: [], effective_permissions: blocked ? [] : [{ key, sources: [] }],
        block_options: [{ key, permission_id: 12, also_blocks: ["leave_balances:read"] }],
        blocks: blocked ? [{ key, permission_id: 12, reason: "Temporary leave access hold", denied_by: 99, denied_by_name: "Case Administrator", expires_at: null, active: true }] : [],
      } } })
    } else if (path === "/api/employees/17/account-access/permissions/12/block") {
      const change = route.request().postDataJSON()
      changes.push(change)
      blocked = change.blocked
      await route.fulfill({ json: { blocked } })
    } else if (["/api/auth/session", "/api/users/me"].includes(path)) {
      await route.fulfill({ json: { ...viewer, data: viewer } })
    } else {
      await route.fulfill({ json: { data: [] } })
    }
  })

  await page.goto("/dashboard/employees/profile/EMP-0017", { waitUntil: "domcontentloaded" })
  await page.getByRole("tab", { name: /^Account\b/ }).click({ timeout: 90_000 })
  await page.getByRole("searchbox", { name: "Find an effective permission" }).fill(key)
  await page.getByRole("button", { name: `Block ${key}` }).click()
  const dialog = page.getByRole("alertdialog")
  await expect(dialog).toContainText("leave_balances:read")
  await expect(dialog.getByRole("button", { name: "Block permission" })).toBeDisabled()
  await dialog.getByRole("textbox", { name: "Reason" }).fill("Temporary leave access hold")
  await dialog.getByRole("button", { name: "Block permission" }).click()
  const blocks = page.getByRole("region", { name: "Permission blocks" })
  await expect(blocks).toContainText("Case Administrator")
  await expect(blocks).toContainText("Temporary leave access hold")
  await blocks.getByRole("button", { name: "Unblock", exact: true }).click()
  await dialog.getByRole("textbox", { name: "Reason" }).fill("Hold resolved")
  await dialog.getByRole("button", { name: "Unblock permission" }).click()
  await expect(blocks).toHaveCount(0)
  await expect(page.getByRole("button", { name: `Block ${key}` })).toBeVisible()
  expect(changes).toEqual([
    { membership_id: 88, revision: "a".repeat(64), reason: "Temporary leave access hold", blocked: true },
    { membership_id: 88, revision: "b".repeat(64), reason: "Hold resolved", blocked: false },
  ])
})
