import { expect, test } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

test("reviews, approves and locks an attendance period from the attendance workspace", async ({ page }) => {
  const user = await installDashboardFixture(page, "company", ["attendance_processing:read", "attendance_processing:execute", "payroll:inputs-approve"])
  type Period = { id: number; start_date: string; end_date: string; status: string; snapshot_version: number }
  let period: Period | undefined
  let absenceConfirmed = false
  let handedOff = false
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
      const hasAbsence = period?.status === "UNDER_REVIEW" && !absenceConfirmed
      json = {
        period,
        blockers: hasAbsence ? [{ reason: "ABSENCE_TO_CONFIRM", count: 1 }] : [],
        actions: handedOff ? [{ id: 1, action: "payroll_handoff", created_at: "2026-02-01T10:00:00Z" }] : [],
        absences: hasAbsence ? [{ id: 17, employee_no: "EMP-17", employee_name: "Fixture Employee", attendance_date: "2026-01-20" }] : [],
      }
    }
    if (pathname === "/api/attendance/periods/42/absences/17/confirm") {
      expect(request.postDataJSON()).toEqual({ note: "Confirmed with the supervisor." })
      absenceConfirmed = true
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
    if (pathname === "/api/attendance/periods/42/payroll") json = [{ id: 9, name: "January payroll" }]
    if (pathname === "/api/attendance/periods/42/payroll/9" && request.method() === "POST") {
      handedOff = true
      json = { inserted: 1 }
    }
    await route.fulfill({ json })
  })

  await page.goto("/dashboard/attendance/periods", { waitUntil: "domcontentloaded", timeout: 120_000 })
  await expect(page.getByRole("heading", { name: "Attendance periods" })).toBeVisible()
  await expect(page.getByRole("columnheader", { name: "Period", exact: true })).toBeVisible()
  await expect(page.getByText("No attendance periods.")).toBeVisible()
  await page.getByRole("button", { name: "Create period" }).click()
  const form = page.getByRole("dialog", { name: "Create attendance period" })
  await form.getByLabel("Start date").fill("2026-01-01")
  await form.getByLabel("End date").fill("2026-01-31")
  await form.getByRole("button", { name: "Create period" }).click()
  const detail = page.getByRole("dialog", { name: /Jan 2026/ })
  await detail.getByRole("button", { name: "Start review" }).click()
  await expect(detail.getByText("Absences awaiting confirmation")).toBeVisible()
  await expect(detail.getByRole("button", { name: "Approve period" })).toBeDisabled()
  await detail.getByRole("textbox", { name: "Review note" }).fill("Confirmed with the supervisor.")
  await detail.getByRole("button", { name: "Confirm absence for Fixture Employee" }).click()
  await detail.getByRole("button", { name: "Approve period" }).click()
  await detail.getByRole("button", { name: "Lock attendance" }).click()
  await expect(detail.getByText("Locked", { exact: true })).toBeVisible()
  await expect(detail.getByRole("button", { name: "Download attendance register" })).toBeVisible()
  await detail.getByRole("combobox", { name: "Payroll period" }).click()
  await page.getByRole("option", { name: "January payroll" }).click()
  await detail.getByRole("button", { name: "Send to payroll" }).click()
  await expect(detail.getByRole("status")).toHaveText("Sent to payroll.")
  await detail.getByRole("button", { name: "Close", exact: true }).click()

  const row = page.getByRole("row").filter({ hasText: /Jan 2026/ })
  await expect(row.getByText("Locked", { exact: true })).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  const cards = page.getByRole("list", { name: "Attendance periods list" })
  await expect(cards.getByText("Locked", { exact: true })).toBeVisible()
  await cards.getByRole("button", { name: /View period/ }).click()
  await expect(detail.getByRole("heading", { name: "Reports" })).toBeVisible()
  expect(transitions).toEqual(["review", "approve", "lock"])
})
