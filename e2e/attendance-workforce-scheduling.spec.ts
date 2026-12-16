import { expect, test } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

test("saves a shift change that starts on a later date", async ({ page }) => {
  const user = await installDashboardFixture(page, "company", ["shifts:read", "shifts:update"])
  const shift = { id: 1, name: "Office shift", code: "OFFICE", shift_type: "FIXED", start_time: "08:00:00", end_time: "17:00:00", status: "ACTIVE", expected_work_minutes: 480, minimum_work_minutes: 420, half_day_minutes: 240, is_night_shift: false, crosses_midnight: false }
  let change: Record<string, unknown> | undefined
  await page.route("**/api/**", async (route) => {
    const request = route.request()
    const endpoint = new URL(request.url()).pathname
    if (["/api/auth/session", "/api/auth/me", "/api/users/me"].includes(endpoint)) {
      return route.fulfill({ json: { ...user, data: user } })
    }
    if (endpoint.endsWith("/shifts/1") && request.method() === "PATCH") {
      change = request.postDataJSON()
      return route.fulfill({ json: { ...shift, scheduled_change: { id: "3", effective_on: change!.effective_on } } })
    }
    if (endpoint.endsWith("/shifts/1")) return route.fulfill({ json: shift })
    if (endpoint.endsWith("/shifts")) return route.fulfill({ json: { data: [shift], meta: { page: 1, totalItems: 1, totalPages: 1 } } })
    if (endpoint === "/api/attendance/configuration-versions/SHIFT") return route.fulfill({ json: {
      options: [{ id: 1, name: "Office shift" }],
      scheduled: change ? [{ id: "3", configuration_id: 1, name: "Office shift", effective_on: change.effective_on, changed_fields: { start_time: "09:00" }, pending: true }] : [],
    } })
    return route.fulfill({ json: { data: [] } })
  })
  await page.goto("/dashboard/attendance/shifts", { waitUntil: "domcontentloaded" })
  await page.getByRole("button", { name: "Edit shift" }).click()
  const form = page.getByRole("dialog").filter({ hasText: "Effective from" })
  await expect(form).toBeVisible()
  await expect(form.getByRole("textbox", { name: /Shift Name/ })).toHaveValue("Office shift")
  await form.getByLabel("Today", { exact: true }).click()
  await page.getByRole("button", { name: /^Go to (the )?next month/i }).click()
  await page.getByRole("button", { name: /^15, / }).click()
  await form.getByRole("button", { name: /^(Save|Update)/ }).click()
  await expect.poll(() => change?.effective_on).toMatch(/^\d{4}-\d{2}-15$/)
  await expect(page.getByText("Scheduled changes").first()).toBeVisible()
})

test("publishes an adjusted rest day only within a returned rotation scope", async ({ page }) => {
  const user = await installDashboardFixture(page, "company", ["shift_schedules:read", "shift_schedules:update"])
  const original = "2027-01-09"
  const replacement = "2027-01-16"
  const path = "/api/attendance/rest-day-rotations"
  const criteria = {
    scope_type: "DEPARTMENT",
    scope_id: 8,
    month: "2027-01",
    minimum_staff: 1,
    rest_days_per_employee: 1,
    week_interval: 1,
    weekdays: [6],
  }
  const initial = { employee_id: 4, date: original }
  const allocation = { employee_id: 4, date: replacement }
  let published = false
  let submitted = false
  let approved = false
  await page.route("**/api/**", async (route) => {
    const request = route.request()
    const pathname = new URL(request.url()).pathname
    let json: unknown = { data: [] }
    if (["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(pathname)) {
      json = { ...user, data: user }
    } else if (pathname === `${path}/scopes`) {
      json = [{ id: 8, name: "Operations", type: "DEPARTMENT" }]
    } else if (pathname === `${path}/preview`) {
      expect(request.postDataJSON()).toEqual(criteria)
      json = {
        employees: [{ id: 4, name: "Operations Employee", dates: [original, replacement] }],
        staff: [original, replacement].map((date) => ({
          date, working: 2, remote: 1, officialDuty: 0, leave: 0, resting: 0,
        })),
        assignments: [initial],
      }
    } else if (pathname === `${path}/proposals`) {
      if (request.method() === "POST") {
        expect(request.postDataJSON()).toEqual({ ...criteria, assignments: [allocation] })
        submitted = true
      }
      const proposal = { id: 7, scope_name: "Operations", month: "2027-01-01", status: published ? "PUBLISHED" : approved ? "APPROVED" : "PENDING", payload: { assignments: [allocation] } }
      json = request.method() === "POST" ? proposal : submitted ? [proposal] : []
    } else if (pathname === `${path}/proposals/7/publish`) {
      expect(approved).toBe(true)
      published = true
      json = { id: 1 }
    } else if (pathname === path) {
      const rotation = { id: 1, department: "Operations", month: "2027-01-01", minimum_staff: 1, assignments: [allocation] }
      json = published ? [rotation] : []
    }
    await route.fulfill({ json })
  })

  await page.goto("/dashboard/attendance/rest-day-rotations", { waitUntil: "domcontentloaded" })
  const scope = page.getByLabel("Scope")
  await expect(scope.getByRole("option", { name: "Operations · department" })).toBeAttached()
  await expect(scope.getByRole("option", { name: "Company", exact: true })).toHaveCount(0)
  await scope.selectOption("DEPARTMENT:8")
  await page.getByLabel("Month").fill("2027-01")
  await page.getByRole("button", { name: "Preview rotation" }).click()
  await expect(page.getByText("1 remote").first()).toBeVisible()
  await page.getByLabel(original, { exact: true }).uncheck()
  const submit = page.getByRole("button", { name: "Submit for approval" })
  await expect(submit).toBeDisabled()
  await page.getByLabel(replacement, { exact: true }).check()
  await submit.click()
  await expect(page.getByText("Rest-day rotation submitted for approval.")).toBeVisible()
  await expect(page.getByRole("button", { name: "Publish rotation" })).toHaveCount(0)
  approved = true
  await page.reload()
  await page.getByText("Operations · 2027-01 · approved").click()
  await page.getByRole("button", { name: "Publish rotation" }).click()
  await expect(page.getByText("Rest-day rotation published.")).toBeVisible()
  await expect(page.getByText("Operations · 2027-01 · 1 allocations")).toBeVisible()
})

test("reconciles a legacy assignment through the shared scheduling API", async ({ page }) => {
  const user = await installDashboardFixture(page, "company", ["shift_assignments:read", "shift_assignments:update"])
  const path = "/api/attendance/assignments"
  let endsOn: string | null = null
  await page.route("**/api/**", async (route) => {
    const request = route.request()
    const pathname = new URL(request.url()).pathname
    let json: unknown = { data: [] }
    if (["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(pathname)) {
      json = { ...user, data: user }
    } else if (pathname === `${path}/options`) {
      json = { BRANCH: [], DEPARTMENT: [], GROUP: [], EMPLOYEE: [], shifts: [], policies: [], timetables: [] }
    } else if (pathname === `${path}/conflicts`) {
      json = endsOn ? [] : [{
        origin: "SHIFT_ASSIGNMENT", preferred_id: 1, overlapping_id: 2,
        employee_name: "Shift Employee", shared_dates: "[2027-02-01,2027-03-01)",
      }]
    } else if (pathname === `${path}/SHIFT_ASSIGNMENT/2/reconcile`) {
      expect(request.method()).toBe("PATCH")
      expect(request.postDataJSON()).toEqual({
        action: "END", effective_to: "2027-01-31", reason: "Confirmed correct assignment with HR.",
      })
      endsOn = "2027-01-31"
      json = { id: 2 }
    } else if (pathname === path) {
      json = [{
        id: 2, origin: "SHIFT_ASSIGNMENT", scope_type: "EMPLOYEE", scope_name: "Shift Employee",
        shift_name: "Office shift", timetable_name: null, policy_name: null,
        effective_from: "2027-01-01", effective_to: endsOn, reason: "Direct shift assignment",
      }]
    }
    await route.fulfill({ json })
  })

  await page.goto("/dashboard/attendance/scope-assignments", { waitUntil: "domcontentloaded" })
  await page.getByRole("button", { name: "Review overlaps" }).click()
  await page.getByRole("button", { name: "Review assignment 2" }).click()
  const drawer = page.getByRole("dialog", { name: "End schedule assignment" })
  await drawer.getByLabel("Last active date", { exact: true }).fill("2027-01-31")
  await drawer.getByLabel("Reason").fill("Confirmed correct assignment with HR.")
  await drawer.getByRole("button", { name: "Save change" }).click()
  await expect(page.getByText("Assignment end date saved.")).toBeVisible()
  await expect(page.getByRole("cell", { name: "2027-01-01 to 2027-01-31", exact: true })).toBeVisible()
})
