import { expect, test } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

test("linked HR users can open their own dashboard", async ({ page }) => {
  const user = await installDashboardFixture(page, "company", ["employees:read"], true, { employeeLinked: true })
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    if (["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(path)) {
      return route.fulfill({ json: { ...user, data: user } })
    }
    if (path === "/api/me/dashboard") {
      return route.fulfill({ json: { data: {
        user: { id: 31, first_name: "UAT", last_name: "tester", email: user.email },
        employee: { id: 7, employee_no: "EMP-7", first_name: "UAT", last_name: "tester", employment_status: "active" },
      } } })
    }
    return route.fulfill({ json: { data: [], items: [], total: 0 } })
  })

  await page.goto("/dashboard/settings", { waitUntil: "domcontentloaded" })
  const myDashboard = page.getByText("My dashboard", { exact: true })
  await expect(myDashboard).toBeVisible()
  await myDashboard.click()
  await expect(page).toHaveURL(/\/dashboard\/me$/)
  await page
    .getByRole("dialog", { name: "Complete your profile" })
    .getByRole("button", { name: "Finish later" })
    .click()
  await expect(page.getByRole("button", { name: "Customize employee overview" })).toBeVisible()
})
