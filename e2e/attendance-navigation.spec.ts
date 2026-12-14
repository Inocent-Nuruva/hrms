import { readFile } from "node:fs/promises"
import { expect, test, type Page } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

async function mockAttendanceNavigation(page: Page, scope: "company" | "employee", grants: string[]) {
  const user = await installDashboardFixture(page, scope, grants)
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname
    const identity = ["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(path)
    return route.fulfill({ json: identity ? { ...user, data: user } : { data: [], items: [], total: 0 } })
  })
}

test("attendance navigation keeps shifts, timetables and the correction queue separate", async ({ page }) => {
  await mockAttendanceNavigation(page, "company", [
    "attendance_summaries:read", "attendance_policies:read", "attendance_processing:read",
    "shifts:read", "shift_schedules:read", "shift_assignments:read", "shift_breaks:read",
    "timetables:read", "employee_timetables:read", "timetable_days:read", "self_service_requests:final_approve",
  ])
  const attendance = "/dashboard/attendance"
  await page.goto(attendance)
  await expect(page).toHaveURL(`${attendance}/daily-summaries`)
  const sidebar = page.locator('[data-sidebar="sidebar"]:visible').first()
  await expect(sidebar.getByText("Attendance Operations", { exact: true })).toBeVisible()
  await expect(page.getByRole("tablist", { name: "Workspace areas" })).toHaveCount(0)

  await sidebar.getByText("Shift Management", { exact: true }).click()
  await expect(page).toHaveURL(`${attendance}/shifts`)
  const shiftTabs = page.getByRole("tablist", { name: "Shift Management pages" })
  await expect(shiftTabs).toMatchAriaSnapshot(`
    - tablist "Shift Management pages":
      - /children: equal
      - tab "Shifts" [selected]
      - tab "Shift Schedules"
      - tab "Shift Assignments"
  `)
  await page.getByRole("button", { name: "More pages", exact: true }).click()
  const more = page.getByRole("menu")
  await expect(more.getByRole("menuitem", { name: "Rotation Rules" })).toHaveCount(0)
  await more.getByRole("menuitem", { name: "Shift Breaks" }).click()
  await expect(page).toHaveURL(`${attendance}/shift-breaks`)
  await expect(page.getByRole("button", { name: "More pages, Shift Breaks selected" })).toBeVisible()

  await sidebar.getByText("Timetable Management", { exact: true }).click()
  await expect(page).toHaveURL(`${attendance}/timetables`)
  const timetableTabs = page.getByRole("tablist", { name: "Timetable Management pages" })
  await expect(timetableTabs).toMatchAriaSnapshot(`
    - tablist "Timetable Management pages":
      - /children: equal
      - tab "Timetables" [selected]
      - tab "Employee Timetables"
      - tab "Generated Schedules"
  `)
  await page.getByRole("button", { name: "More pages", exact: true }).click()
  await more.getByRole("menuitem", { name: "Timetable Days" }).click()
  await expect(page).toHaveURL(`${attendance}/timetable-days`)

  await sidebar.getByText("To do", { exact: true }).click()
  await sidebar.getByText("Correction Requests", { exact: true }).click()
  await expect(page).toHaveURL(`${attendance}/correction-requests`)
  await expect(page.getByRole("tablist", { name: /Attendance.*pages/ })).toHaveCount(0)
  await expect(sidebar.getByRole("button", { name: "Attendance", exact: true })).not.toHaveAttribute("data-active-category", "true")
})

test("employee attendance opens personal tabs on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockAttendanceNavigation(page, "employee", ["attendance_summaries:read", "shift_change_requests:read"])
  await page.goto("/dashboard/attendance")
  await expect(page).toHaveURL("/dashboard/attendance/attendance-history")
  const tabs = page.getByRole("tablist", { name: "My Attendance pages" })
  await expect(tabs).toMatchAriaSnapshot(`
    - tablist "My Attendance pages":
      - /children: equal
      - tab "My Attendance History" [selected]
      - tab "My Schedule"
      - tab "My Schedule Requests"
      - tab "My Attendance Correction Requests"
  `)
  await page.getByRole("button", { name: "Open navigation" }).click()
  const sidebar = page.locator('[data-sidebar="sidebar"]:visible').first()
  await expect(sidebar.getByText("Attendance", { exact: true })).toBeVisible()
  await expect(sidebar.getByText("Shift Management", { exact: true })).toHaveCount(0)
  await expect(sidebar.getByText("Timetable Management", { exact: true })).toHaveCount(0)
})

test("mobile punch review displays the employee name from the punch record", async ({ page }) => {
  await mockAttendanceNavigation(page, "company", ["attendance_mobile_punches:read"])
  await page.route("**/api/attendance/mobile-punches?*", (route) =>
    route.fulfill({
      json: {
        items: [{
          id: 71,
          employeeId: 128,
          employee: { id: 128, first_name: "Amina", middle_name: "Salim", last_name: "Mushi" },
          attendanceDate: "2026-11-16",
          punchTime: "2026-11-16T12:15:00.000Z",
          punchType: "CHECK_IN",
          validationStatus: "APPROVED",
        }],
        meta: { page: 1, limit: 50, total: 1, totalPages: 1 },
      },
    }),
  )

  await page.goto("/dashboard/attendance/mobile-punches")
  const name = "Amina Salim Mushi"
  const employeeCell = page.getByRole("cell", { name: new RegExp(name) })
  await expect(employeeCell).toBeVisible()

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export", exact: true }).click(),
  ])
  expect(await readFile(await download.path(), "utf8")).toContain(name)

  await employeeCell.click()
  await expect(page.getByRole("dialog").getByText(name, { exact: true }).first()).toBeVisible()
})

async function attendanceWorkspace(page: Page, operator: boolean) {
  const grants = ["attendance_processing:read", "team_attendance:read"]
  if (operator) grants.push("attendance_processing:execute")
  const user = await installDashboardFixture(page, "company", grants)
  const today = new Date().toISOString().slice(0, 10)
  const exception = {
    id: 71, employee_name: "Example employee", employee_no: "QA/0001",
    exception_type: "MISSING_CHECK_OUT", status: "OPEN", attendance_date: today,
    message: "End punch missing", resolution_note: "",
  }
  const remote = {
    id: 42, employee_id: 128, employee_name: "Example employee",
    start_date: today, end_date: today, reason: "Test remote work", status: "PENDING",
  }
  await page.route("**/api/**", async route => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    let json: unknown = { data: [] }
    if (["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(path)) json = { ...user, data: user }
    if (path === "/api/attendance/processing/exceptions") json = { data: [exception], meta: { totalPages: 1, totalItems: 1 } }
    if (path === "/api/attendance/processing/exceptions/71" && request.method() === "PATCH") {
      Object.assign(exception, request.postDataJSON())
      json = exception
    }
    if (path === "/api/attendance/work-from-home/requests") json = [remote]
    if (path === "/api/attendance/work-from-home/requests/42/review" && request.method() === "PATCH") {
      remote.status = request.postDataJSON().decision === "APPROVE" ? "APPROVED" : "REJECTED"
      json = remote
    }
    await route.fulfill({ json })
  })
}

for (const [layout, width, height] of [["desktop", 1366, 900], ["mobile", 390, 844]] as const) {
  test(`opens the Today bookmark and reviews remote work and exceptions on ${layout}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await attendanceWorkspace(page, true)
    await page.goto("/dashboard/attendance/today")
    await expect(page).toHaveURL(/\/dashboard\/attendance\/attendance-history(?:[?#]|$)/)
    await page.goto("/dashboard/attendance/work-from-home-requests")
    await expect(page).toHaveURL(/\/official-duty\/activities\?type=WORK_FROM_HOME&view=team$/)
    await expect(page.getByRole("button", { name: /Test remote work/ })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.getByRole("tablist", { name: "Official Duty & Activities" }).getByRole("tab", { name: "Approvals" }).click()
    await expect(page.getByRole("heading", { name: "Awaiting approval", exact: true })).toBeVisible()
    await page.getByRole("button", { name: /Test remote work/ }).click()
    await page.getByRole("dialog", { name: "Work from Home" }).getByRole("button", { name: "Approve", exact: true }).click()
    const review = page.waitForRequest(r => r.method() === "PATCH" && r.url().endsWith("/42/review"))
    await page.getByRole("dialog", { name: "Approve activity" }).getByRole("button", { name: "Approve", exact: true }).click()
    expect((await review).postDataJSON()).toMatchObject({ decision: "APPROVE" })
    await expect(page.getByText("No requests awaiting approval").filter({ visible: true })).toBeVisible()
    await page.goto("/dashboard/attendance/processing-exceptions")
    await page.getByText("Example employee", { exact: true }).first().click()
    const detail = page.getByRole("dialog")
    await expect(detail.getByText("Processing exception details", { exact: true })).toBeVisible()
    await detail.getByRole("textbox", { name: "Resolution note", exact: true }).fill("Reviewed test record")
    const saved = page.waitForRequest(r => r.method() === "PATCH" && r.url().endsWith("/processing/exceptions/71"))
    await detail.getByRole("button", { name: "Save exception status" }).click()
    expect((await saved).postDataJSON()).toMatchObject({ resolution_note: "Reviewed test record" })
  })
}

test("attendance readers can inspect company requests and exceptions", async ({ page }) => {
  await attendanceWorkspace(page, false)
  await page.goto("/dashboard/attendance/work-from-home-requests")
  await expect(page.getByRole("tablist", { name: "Official Duty & Activities" }).getByRole("tab", { name: "Approvals" })).toHaveCount(0)
  await page.getByRole("button", { name: /Test remote work/ }).click()
  await expect(page.getByRole("dialog", { name: "Work from Home" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Approve", exact: true })).toHaveCount(0)
  await page.goto("/dashboard/attendance/processing-exceptions")
  await page.getByText("Example employee", { exact: true }).first().click()
  await expect(page.getByRole("dialog")).toBeVisible()
  await expect(page.getByRole("button", { name: "Save exception status" })).toHaveCount(0)
})

test("an employee with older session data can view and create their remote-work requests", async ({ page }) => {
  const user = await installDashboardFixture(page, "employee", [])
  const own = { id: 45, employee_id: 781, start_date: "2031-05-12", end_date: "2031-05-12", reason: "Own remote-work request", status: "PENDING" }
  const requests = [own]
  await page.route("**/api/**", async route => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    let json: unknown = { data: [] }
    if (["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(path)) json = { ...user, data: user }
    if (path.endsWith("/work-from-home/requests/mine")) json = requests
    if (path.endsWith("/work-from-home/requests") && request.method() === "POST") {
      const created = { ...own, ...request.postDataJSON(), id: 46 }
      requests.push(created)
      json = created
    }
    await route.fulfill({ json })
  })
  await page.goto("/dashboard/attendance/work-from-home-requests")
  await page.getByRole("button", { name: new RegExp(own.reason) }).click()
  await expect(page.getByRole("button", { name: "Withdraw request" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Approve", exact: true })).toHaveCount(0)
  await page.getByRole("dialog", { name: "Work from Home" }).getByRole("button", { name: "Close", exact: true }).last().click()
  await page.getByRole("button", { name: "New request" }).click()
  const form = page.getByRole("dialog", { name: "New activity request" })
  await form.getByRole("combobox", { name: "Activity type" }).click()
  await expect(page.getByRole("listbox").getByRole("option")).toHaveText(["Work from Home"])
  await page.getByRole("option", { name: "Work from Home" }).click()
  for (const name of ["Start date", "End date"]) {
    await form.getByLabel(name, { exact: true }).click()
    await page.locator('[aria-current="date"]').getByRole("button").click()
  }
  await form.getByRole("textbox", { name: "Reason" }).fill("Prepare a report from home")
  const submission = page.waitForRequest((request) => request.method() === "POST" && request.url().endsWith("/work-from-home/requests"))
  await form.getByRole("button", { name: "Submit request" }).click()
  expect((await submission).postDataJSON()).toMatchObject({ reason: "Prepare a report from home" })
  await expect(page.getByRole("button", { name: /Prepare a report from home/ })).toBeVisible()
})
