import { expect, test } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

test("opens the scoped classification report and exports the selected date", async ({ page }) => {
  const user = await installDashboardFixture(page, "company", ["employment_classification:reports"])
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === "/api/employees/classification/summary") {
      return route.fulfill({ json: {
        as_of: url.searchParams.get("as_of") ?? "2026-12-18",
        counts: {
          records: 3, employed: 2, contract_expiring: 1, contract_expired: 0,
          probation_due: null, permit_expiring: null,
        },
        groups: { employee_category: { REGULAR: 2 }, working_arrangement: { PART_TIME: 1, FULL_TIME: 1 } },
      } })
    }
    if (["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(url.pathname))
      return route.fulfill({ json: { data: user } })
    return route.fulfill({ json: { data: [] } })
  })
  await page.goto("/dashboard/employees/classification")
  await expect(page.getByRole("heading", { name: "Employment classification", exact: true })).toBeVisible()
  await expect(page.getByText("Regular Employee", { exact: true })).toBeVisible()
  const datedRequest = page.waitForRequest((request) =>
    new URL(request.url()).searchParams.get("as_of") === "2026-11-30",
  )
  await page.getByLabel("Reporting date", { exact: true }).fill("2026-11-30")
  await datedRequest
  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: "Download CSV" }).click()
  expect((await download).suggestedFilename()).toBe("employment-classification-2026-11-30.csv")
})
