import { expect, test } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

test.use({ navigationTimeout: 180_000 })

test("employee profile uses server access decisions and omits masked numbers on edit", async ({ page }) => {
  const viewer = await installDashboardFixture(page, "company", ["employees:read", "employees:update"])
  const edits: unknown[] = []
  const employee = {
    id: 17,
    employee_no: "EMP-0017",
    first_name: "Casey",
    last_name: "Example",
    employment_status: "ACTIVE",
    company_user_id: 88,
    company_user: { id: 88, user_id: 87, status: "active", user: { email: "casey@example.test" } },
    account_actions: { can_unlink: true, can_deactivate: false },
    identifications: [{
      id: 42, identification_type: "other", identification_number: "••••4321",
      identification_number_masked: true, issuing_authority: "Original authority", has_pdf_copy: false,
    }],
  }
  await page.route("**/api/**", async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (path === "/api/employees/by-number/EMP-0017") {
      await route.fulfill({ json: employee })
    } else if (path === "/api/employees/17/identifications/42" && request.method() === "PATCH") {
      edits.push(request.postDataJSON())
      await route.fulfill({ json: employee.identifications[0] })
    } else if (path === "/api/employees/17/company-user" && request.method() === "DELETE") {
      await route.fulfill({ status: 403, json: { message: "Your access has changed. Refresh and try again." } })
    } else if (["/api/auth/session", "/api/users/me"].includes(path)) {
      await route.fulfill({ json: { ...viewer, data: viewer } })
    } else {
      await route.fulfill({ json: { data: [] } })
    }
  })

  await page.goto("/dashboard/employees/profile/EMP-0017", { waitUntil: "domcontentloaded" })
  await page.getByRole("tab", { name: /^Account\b/ }).click({ timeout: 90_000 })
  await expect(page.getByRole("button", { name: "Unlink employee", exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Deactivate company access" })).toHaveCount(0)
  await page.getByRole("button", { name: "Unlink employee", exact: true }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Unlink employee", exact: true }).click()
  await expect(page.getByRole("alertdialog").getByRole("alert")).toContainText("Your access has changed")
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click()

  await page.getByRole("tab", { name: /^Personal\b/ }).click()
  await page.getByRole("tab", { name: /^Identifications\b/ }).click()
  await expect(page.getByText("••••4321").first()).toBeVisible()
  await expect(page.getByRole("button", { name: /Download PDF/ })).toHaveCount(0)
  await page.getByRole("button", { name: /^Edit Identifications record/ }).click()
  await page.getByRole("dialog").getByRole("combobox", { name: "Primary Identification" }).click()
  await page.getByRole("option", { name: "Yes", exact: true }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Save changes" }).click()
  await expect.poll(() => edits).toEqual([{ is_primary: true }])
})
