import { expect, test } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

test("registers an external engagement through the Employees workspace", async ({ page }) => {
  const user = await installDashboardFixture(page, "company", [
    "data_scope:company",
    "external_workers:read",
    "external_workers:manage",
  ])
  let engagement: Record<string, unknown> | undefined
  await page.route("**/api/**", async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (path === "/api/external-workers" && request.method() === "POST") {
      engagement = { id: 41, ...request.postDataJSON(), updatedAt: "2026-12-18T08:00:00Z" }
      return route.fulfill({ status: 201, json: engagement })
    }
    if (path === "/api/external-workers")
      return route.fulfill({ json: { asOf: "2026-12-18", records: engagement ? [engagement] : [], headcount: engagement ? { CONSULTANT: 1 } : {} } })
    if (["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(path))
      return route.fulfill({ json: { data: user } })
    return route.fulfill({ json: { data: [] } })
  })
  await page.goto("/dashboard/employees/external-workers")
  await expect(page.getByText("No external worker engagements match this filter.")).toBeVisible()
  await page.getByRole("button", { name: "Add engagement" }).click()
  const drawer = page.getByRole("dialog")
  await drawer.getByLabel("Worker name").fill("Amina Example")
  await drawer.getByLabel("Worker type").selectOption("CONSULTANT")
  await drawer.getByLabel("Start date").fill("2026-12-01")
  await drawer.getByLabel("Facts supporting this classification").fill("Independent delivery of the signed inventory statement of work.")
  await drawer.getByRole("button", { name: "Save engagement" }).click()
  await expect(page.getByRole("row", { name: /Amina Example Consultant/ })).toBeVisible()
  expect(engagement).toMatchObject({
    fullName: "Amina Example",
    workerType: "CONSULTANT",
    startDate: "2026-12-01",
  })
})
