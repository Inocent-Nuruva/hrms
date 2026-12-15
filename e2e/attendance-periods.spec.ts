import { expect, test } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

test("reviews, approves and locks an attendance period from the attendance workspace", async ({ page }) => {
  const user = await installDashboardFixture(page, "company", ["attendance_processing:read", "attendance_processing:execute"])
  type Period = { id: number; start_date: string; end_date: string; status: string; snapshot_version: number }
  let period: Period | undefined
  const transitions: string[] = []
  await page.route("**/api/**", async (route) => {
    const request = route.request()
    const pathname = new URL(request.url()).pathname
    let json: unknown = { data: [] }
    if (["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(pathname)) json = { ...user, data: user }
    if (pathname === "/api/attendance/periods") {
      if (request.method() === "POST") {
        const { start_date, end_date } = request.postDataJSON()
        period = { id: 42, start_date, end_date, status: "OPEN", snapshot_version: 0 }
        json = period
      } else json = period ? [period] : []
    }
    if (pathname === "/api/attendance/periods/42") {
      json = { period, blockers: [], actions: [], absences: [] }
    }
    if (pathname === "/api/attendance/periods/42/transition" && period) {
      const { action } = request.postDataJSON()
      transitions.push(action)
      period = {
        ...period,
        status: action === "review" ? "UNDER_REVIEW" : action === "approve" ? "APPROVED" : "LOCKED",
        snapshot_version: action === "review" ? 0 : 1,
      }
      json = period
    }
    await route.fulfill({ json })
  })

  await page.goto("/dashboard/attendance/periods", { waitUntil: "domcontentloaded", timeout: 120_000 })
  await expect(page.getByRole("heading", { name: "Attendance periods" })).toBeVisible()
  await page.getByRole("button", { name: "Create period" }).click()
  const form = page.getByRole("dialog", { name: "Create attendance period" })
  await form.getByLabel("Start date").fill("2026-01-01")
  await form.getByLabel("End date").fill("2026-01-31")
  await form.getByRole("button", { name: "Create period" }).click()
  await page.getByRole("button", { name: "Start review" }).click()
  await page.getByRole("button", { name: "Approve period" }).click()
  await page.getByRole("button", { name: "Lock attendance" }).click()
  await expect(page.getByRole("heading", { name: "locked", exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Download attendance register" })).toBeVisible()
  expect(transitions).toEqual(["review", "approve", "lock"])
})
