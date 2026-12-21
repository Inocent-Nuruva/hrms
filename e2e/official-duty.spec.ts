import { expect, test } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

test("opens existing Business Trips in Official Duty from legacy links", async ({ page }) => {
  await page.setViewportSize({ width: 834, height: 1112 })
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
    await expect(page.getByRole("heading", { name: "Activity requests", exact: true }).first()).toBeVisible({ timeout: 45_000 })
    await expect(page.getByRole("button", { name: "Arusha client meeting" })).toBeVisible()
    await expect(page.getByRole("button", { name: "New request" })).toBeVisible()
  }
  await page.getByRole("button", { name: "New request" }).click()
  const form = page.getByRole("dialog", { name: "New activity request" })
  await form.getByRole("combobox", { name: "Activity type" }).click()
  await expect(page.getByRole("listbox").getByRole("option")).toHaveText(["Business Trip", "Field Visit", "Training", "Conference", "Work from Home"])
  await page.getByRole("option", { name: "Field Visit", exact: true }).click()
  await expect(form.getByRole("combobox", { name: "Visit start time", exact: true })).toBeVisible()
  await expect(form.getByRole("combobox", { name: "Visit end time", exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(834)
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
  await expect(page.getByRole("heading", { name: "My Field Visits", exact: true }).first()).toBeVisible({ timeout: 45_000 })

  await page.goto("/dashboard/official-duty/field/visits", { waitUntil: "domcontentloaded", timeout: 90_000 })
  await expect(page.getByRole("heading", { name: "Field visits", exact: true }).first()).toBeVisible({ timeout: 45_000 })
  await page.getByRole("combobox", { name: "Field records" }).click()
  await page.getByRole("option", { name: "Weekly calendar" }).click()
  await expect(page.getByRole("heading", { name: "Team weekly calendar" })).toBeVisible()
  await page.getByRole("button", { name: "Field tools", exact: true }).click()
  await page.getByRole("menuitem", { name: "Visit map", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Visit map", exact: true })).toBeVisible({ timeout: 45_000 })
})

test("scopes requests and reviews existing field plans once in the approvals queue", async ({ page }) => {
  const user = await installDashboardFixture(page, "company", [
    "attendance_business_trips:read", "attendance_business_trips:approve",
    "field_visits:manager-read", "field_visits:manager-review", "field_visits:config",
    "work_activities:manager-read", "work_activities:manager-review",
  ])
  const visitDate = "2031-05-12"
  const own = { id: 1, employee_id: 19, start_date: visitDate, end_date: visitDate, reason: "My duty request", status: "approved" }
  const plan = { id: 38, employeeId: 35, visitDate, status: "SUBMITTED", managedFromDuty: false, planSummary: "Existing visit plan", items: [{ id: 7, purpose: "Client follow-up" }] }
  const linked = { id: 4, employee_id: 35, start_date: visitDate, end_date: visitDate, reason: plan.planSummary, status: "submitted", activity_type: "FIELD_VISIT", field_managed: true, field_plan_id: plan.id }
  const report = { id: 6, employeeId: 35, employeeSnapshot: { full_name: "Team member" }, activityDate: visitDate, status: "SUBMITTED", entries: [{ id: 9, title: "Daily activity", description: "Prepared the field visit", status: "COMPLETED" }] }
  await page.route("**/api/**", async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    let json: unknown = { data: [] }
    if (["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(url.pathname)) json = { ...user, data: user }
    if (url.pathname === "/api/employees/me") json = { data: { id: 19 } }
    if (url.pathname === "/api/official-duty/activities") json = { data: url.searchParams.has("employee_id") ? [own] : [own, linked] }
    if (url.pathname === "/api/manager/field-visits/plans") json = plan.status === "SUBMITTED" ? [plan] : []
    if (url.pathname === `/api/manager/field-visits/plans/${plan.id}/review`) {
      plan.status = "RETURNED"
      json = plan
    }
    if (url.pathname === "/api/manager/activities/pending-reviews") json = report.status === "SUBMITTED" ? [report] : []
    if (url.pathname === `/api/manager/activities/reports/${report.id}`) json = report
    if (url.pathname === `/api/manager/activities/reports/${report.id}/review`) {
      report.status = "APPROVED"
      json = report
    }
    await route.fulfill({ json })
  })

  await page.goto("/dashboard/official-duty", { waitUntil: "domcontentloaded", timeout: 90_000 })
  const workspace = page.getByRole("tablist", { name: "Official Duty & Activities" })
  await expect(workspace.getByRole("tab")).toHaveCount(3, { timeout: 45_000 })
  await expect(workspace.getByRole("tab", { name: "Approvals", exact: true })).toBeVisible()
  await expect(workspace.getByRole("tab", { name: "Daily Reports", exact: true })).toBeVisible()
  await expect(workspace.getByRole("tab", { name: "Requests" })).toHaveAttribute("aria-selected", "true")
  await expect(page.getByRole("button", { name: /My duty request/ })).toBeVisible()
  await expect(page.getByRole("button", { name: /Existing visit plan/ })).toHaveCount(0)
  await page.getByRole("button", { name: "Manage", exact: true }).click()
  await expect(page.getByRole("menuitem", { name: "Field parties" })).toBeVisible()
  await page.keyboard.press("Escape")
  await page.getByRole("combobox", { name: "Request scope" }).click()
  await page.getByRole("option", { name: "Team Requests" }).click()
  await expect(page.getByRole("button", { name: /Existing visit plan/ })).toBeVisible()
  await expect(page.getByRole("button", { name: /My duty request/ })).toHaveCount(0)
  await page.getByRole("searchbox", { name: "Search activity requests" }).fill("no matching visits")
  await expect(page.getByRole("button", { name: /Existing visit plan/ })).toHaveCount(0)
  await page.getByRole("searchbox", { name: "Search activity requests" }).clear()

  await page.getByRole("tab", { name: "Card view" }).click()
  await expect(page.getByRole("tab", { name: "Card view" })).toHaveAttribute("aria-selected", "true")
  await expect(page.getByRole("button", { name: /Existing visit plan/ })).toBeVisible()
  await workspace.getByRole("tab", { name: "Approvals" }).click()
  await expect(page.getByRole("heading", { name: "Awaiting approval", exact: true })).toBeVisible({ timeout: 45_000 })
  const planRow = page.getByRole("button", { name: /Existing visit plan/ })
  await expect(planRow).toHaveCount(1)
  await planRow.click()
  const planDrawer = page.getByRole("dialog", { name: "Field Visit" })
  await expect(planDrawer.getByText("Client follow-up")).toBeVisible()
  await planDrawer.getByRole("button", { name: "Return for changes" }).click()
  const review = page.getByRole("dialog", { name: "Return for changes" })
  await review.getByRole("textbox", { name: "Review comments" }).fill("Confirm the client visit time")
  const recorded = page.waitForRequest((request) => request.method() === "POST" && request.url().endsWith(`/plans/${plan.id}/review`))
  await review.getByRole("button", { name: "Return for changes" }).click()
  expect((await recorded).postDataJSON()).toMatchObject({ decision: "RETURN", comments: "Confirm the client visit time" })
  await expect(planRow).toHaveCount(0)

  await workspace.getByRole("tab", { name: "Daily Reports" }).click()
  await page.getByRole("link", { name: "Team Reports", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Team daily reports", exact: true })).toBeVisible({ timeout: 45_000 })
  await expect(workspace.getByRole("tab", { name: "Daily Reports" })).toHaveAttribute("aria-selected", "true")
  await page.getByRole("button", { name: "Team member" }).click()
  const reportDrawer = page.getByRole("dialog", { name: "Team member" })
  await expect(reportDrawer.getByText("Prepared the field visit")).toBeVisible()
  await reportDrawer.getByRole("textbox", { name: "Manager review comments" }).fill("Reviewed the daily report")
  const reportReview = page.waitForRequest((request) => request.method() === "POST" && request.url().endsWith(`/activities/reports/${report.id}/review`))
  await reportDrawer.getByRole("button", { name: "Approve report" }).click()
  expect((await reportReview).postDataJSON()).toMatchObject({ decision: "APPROVE", comments: "Reviewed the daily report" })
})
