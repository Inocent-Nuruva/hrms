import { expect, test } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

test("previews role changes before saving the linked membership", async ({ page }) => {
  const viewer = await installDashboardFixture(page, "company", ["employees:read", "company_users:read", "company_users:update"])
  const calls: unknown[] = []
  const employee = {
    id: 17, employee_no: "EMP-0017", first_name: "Casey", last_name: "Example", employment_status: "ACTIVE",
    company_user_id: 88, company_user: { id: 88, user_id: 87, status: "active", user: { email: "casey@example.test" } },
  }
  const catalog = [
    { id: 6, name: "EMPLOYEE", display_name: "Employee", default_scope_type: "self" },
    { id: 9, name: "REPORT_VIEWER", display_name: "Report viewer", default_scope_type: "department" },
  ]
  let saved = false
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === "/api/employees/by-number/EMP-0017") {
      await route.fulfill({ json: employee })
    } else if (path === "/api/employees/17/account-access") {
      await route.fulfill({ json: { account: {
        revision: saved ? "b".repeat(64) : "a".repeat(64), membership_id: 88, status: "active", can_edit: true,
        roles: saved ? [{ role_id: 6 }, { role_id: 9 }] : [{ role_id: 6 }], role_catalog: catalog, direct_permissions: [],
        effective_permissions: saved ? [{ key: "reports:read", sources: [{ via: "role", role_id: 9, role_display_name: "Report viewer", valid_to: "2027-01-01", grant: { scopes: ["department"] } }] }] : [],
      } } })
    } else if (path === "/api/employees/17/account-access/roles") {
      const request = route.request().postDataJSON()
      calls.push(request)
      saved = !request.preview
      await route.fulfill({ json: { gained: ["reports:read"], lost: [], conflicts: [{ rule: "review", severity: "warning", roles: ["EMPLOYEE", "REPORT_VIEWER"], message: "Review overlapping duties." }] } })
    } else if (["/api/auth/session", "/api/users/me"].includes(path)) {
      await route.fulfill({ json: { ...viewer, data: viewer } })
    } else {
      await route.fulfill({ json: { data: [] } })
    }
  })

  await page.goto("/dashboard/employees/profile/EMP-0017", { waitUntil: "domcontentloaded" })
  await page.getByRole("tab", { name: /^Account\b/ }).click({ timeout: 90_000 })
  await expect(page.getByRole("checkbox", { name: "Employee", exact: true })).toBeChecked()
  await page.getByRole("checkbox", { name: "Report viewer", exact: true }).check()
  await page.getByRole("button", { name: "Preview role changes" }).click()
  const preview = page.getByLabel("Role change preview")
  await expect(preview).toContainText("reports:read")
  await expect(preview).toContainText("Review overlapping duties.")
  expect(calls).toEqual([{ membership_id: 88, revision: "a".repeat(64), assignments: [{ role_id: 9 }], remove_role_ids: [], preview: true }])
  await expect(preview.getByRole("button", { name: "Save role changes" })).toBeDisabled()
  await preview.getByRole("textbox", { name: "Reason for the role changes" }).fill("Department reporting coverage")
  await preview.getByRole("button", { name: "Save role changes" }).click()
  await expect(page.getByText("Role changes saved.")).toBeVisible()
  await page.getByRole("searchbox", { name: "Find an effective permission" }).fill("reports")
  await expect(page.getByText("reports:read", { exact: true })).toBeVisible()
  await expect(page.getByText("Report viewer · Departments · Until 2027-01-01")).toBeVisible()
  expect(calls).toHaveLength(2)
  expect(calls[1]).toMatchObject({ preview: false, reason: "Department reporting coverage" })
})
