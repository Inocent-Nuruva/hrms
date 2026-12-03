import { expect, test } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

test("opens existing Business Trips in Official Duty from both old links", async ({ page }) => {
  const user = await installDashboardFixture(page, "company", [
    "attendance_business_trips:read",
    "attendance_business_trips:create",
  ])
  const trip = {
    id: 15,
    employee_id: 19,
    start_date: "2031-04-07",
    end_date: "2031-04-08",
    reason: "Arusha client meeting",
    status: "approved",
  }
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    if (["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(path)) {
      return route.fulfill({ json: { ...user, data: user } })
    }
    if (path === "/api/official-duty/activities") {
      return route.fulfill({ json: { data: [trip] } })
    }
    if (path === "/api/employees/me") {
      return route.fulfill({ json: { data: { id: 19, employee_no: "E-19", first_name: "Test", last_name: "Employee" } } })
    }
    return route.fulfill({ json: { data: [] } })
  })

  for (const path of [
    "/dashboard/official-duty/business-trips",
    "/dashboard/leave-management/business-trips",
    "/dashboard/attendance/business-trips",
  ]) {
    await page.goto(path, { waitUntil: "domcontentloaded", timeout: 90_000 })
    await expect(page).toHaveURL(/\/dashboard\/official-duty\/activities\?type=BUSINESS_TRIP$/)
    await expect(page.getByRole("heading", { name: "Activity requests", exact: true }).first()).toBeVisible()
    await expect(page.getByText(/Arusha client meeting/)).toBeVisible()
    await expect(page.getByRole("button", { name: "New activity" })).toBeVisible()
  }
  await page.getByRole("button", { name: "New activity" }).click()
  const form = page.getByRole("dialog", { name: "New activity request" })
  const activityType = form.getByLabel("Activity type")
  await expect(activityType.locator("option")).toHaveText(["Business Trip", "Field Visit", "Training", "Conference"])
  await activityType.selectOption("FIELD_VISIT")
  await form.getByRole("button", { name: "Next: Dates" }).click()
  await expect(form.getByRole("combobox", { name: "Visit start time", exact: true })).toBeVisible()
  await expect(form.getByRole("combobox", { name: "Visit end time", exact: true })).toBeVisible()
})

test("opens personal and managed field visits in the same Official Duty workspace", async ({ page }) => {
  const user = await installDashboardFixture(page, "company", [
    "field_visits:self-service-read",
    "field_visits:hr-read",
    "attendance_business_trips:read",
  ])
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname
    const session = ["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(path)
    return route.fulfill({ json: session ? { ...user, data: user } : { data: [] } })
  })

  const redirects = [
    ["/dashboard/field/visits?visit=7", "/dashboard/official-duty/field/visits?visit=7"],
    ["/dashboard/activities/reviews?report=9", "/dashboard/official-duty/team-activities?report=9"],
    ["/dashboard/me/activities/reports?report=9", "/dashboard/official-duty/daily-activities?report=9"],
    ["/dashboard/attendance/work-from-home-requests", "/dashboard/official-duty/work-from-home"],
  ]
  for (const [oldPath, destination] of redirects) {
    const response = await page.request.get(oldPath, { maxRedirects: 0 })
    expect(response.status()).toBe(307)
    expect(response.headers().location).toBe(destination)
  }

  await page.goto("/dashboard/me/field/visits", { waitUntil: "domcontentloaded", timeout: 90_000 })
  await expect(page).toHaveURL(/\/dashboard\/official-duty\/my-field\/visits$/)
  await expect(page.getByRole("heading", { name: "My Field Visits", exact: true }).first()).toBeVisible()

  await page.goto("/dashboard/official-duty/field/visits", { waitUntil: "domcontentloaded", timeout: 90_000 })
  await expect(page.getByRole("heading", { name: "Field visits", exact: true }).first()).toBeVisible()
})
