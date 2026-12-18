import { expect, test, type Page } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

const GRANTS = [
  "attendance_summaries:read",
  "attendance_processing:read",
  "attendance_processing:execute",
  "attendance_recalculation:execute",
]

function localToday() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
}

async function openDailyAttendance(page: Page, width = 1700) {
  await page.setViewportSize({ width, height: 900 })
  const user = await installDashboardFixture(page, "company", GRANTS)
  const calls = { list: [] as URLSearchParams[], downloads: [] as URLSearchParams[], refresh: [] as Record<string, unknown>[] }
  let releaseRefresh: () => void = () => undefined
  const refreshGate = new Promise<void>((resolve) => { releaseRefresh = resolve })
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname
    if (["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(path)) return route.fulfill({ json: { ...user, data: user } })
    if (path.endsWith("/daily-summaries/status-counts")) {
      return route.fulfill({ json: { total: 6, counts: {}, dimensions: { primary: { PRESENT: 4, ABSENT: 2 }, punch: {}, arrival: { LATE: 1 }, departure: {} } } })
    }
    if (path.endsWith("/attendance/daily-summaries")) calls.list.push(url.searchParams)
    if (path.endsWith("/attendance/reports/download")) {
      calls.downloads.push(url.searchParams)
      return route.fulfill({ body: "Employee,Status\n", headers: { "content-type": "text/csv", "content-disposition": 'attachment; filename="server-name.csv"' } })
    }
    if (path.endsWith("/attendance/daily-summaries/refresh")) {
      calls.refresh.push(route.request().postDataJSON() as Record<string, unknown>)
      await refreshGate
      return route.fulfill({ json: { job: null, executionResult: { employeeCount: 6, daysComputed: 6, summariesUpserted: 2 } } })
    }
    return route.fulfill({ json: { data: [], items: [], total: 0 } })
  })
  await page.goto("/dashboard/attendance/daily-summaries", { waitUntil: "domcontentloaded" })
  await expect(page.getByRole("heading", { name: "Daily Attendance" })).toBeVisible({ timeout: 120_000 })
  const toolbar = page.locator("div.border-b.border-border").filter({ has: page.getByRole("button", { name: /^Filters/ }) }).first()
  await expect(toolbar.getByRole("button", { name: /^Export/ })).toBeVisible()
  return { calls, toolbar, releaseRefresh }
}

test("date lives in Filters, shows as a removable chip and drives the list", async ({ page }) => {
  const { calls, toolbar } = await openDailyAttendance(page)
  const today = localToday()

  await expect(toolbar.getByPlaceholder("Attendance date")).toHaveCount(0)
  await toolbar.getByRole("button", { name: /^Filters/ }).click()
  const panel = page.getByRole("dialog", { name: "Filters" })
  await expect(panel.getByText("Date", { exact: true })).toBeVisible()
  await panel.getByPlaceholder("Attendance date").click()
  const day = today.slice(8) === "15" ? "14" : "15"
  await page.getByRole("gridcell", { name: new RegExp(`^${Number(day)}\\b`) }).first().click()
  await panel.getByRole("button", { name: "Apply" }).click()

  const picked = `${today.slice(0, 8)}${day}`
  await expect(toolbar.getByRole("button", { name: /^Filters\s*·\s*1$/ })).toBeVisible()
  const chip = toolbar.getByRole("button", { name: /^Remove filter Date: \d{1,2} \w{3} \d{4}$/ })
  await expect(chip).toBeVisible()
  await expect.poll(() => calls.list.at(-1)?.get("from_date")).toBe(picked)
  expect(calls.list.at(-1)?.get("to_date")).toBe(picked)

  await chip.click()
  await expect(chip).toHaveCount(0)
  await expect(toolbar.getByRole("button", { name: /^Filters$/ })).toBeVisible()
  await expect.poll(() => calls.list.at(-1)?.get("from_date")).toBe(today)
})

test("export menu downloads with the current filters and a dated, status-named file", async ({ page }) => {
  const { calls, toolbar } = await openDailyAttendance(page)
  await page.getByRole("button", { name: /^Present\b/ }).first().click()
  await expect.poll(() => calls.list.at(-1)?.get("primary_status")).toBe("PRESENT")

  await toolbar.getByRole("button", { name: /^Export/ }).click()
  await expect(page.getByRole("menuitem", { name: "Excel (.xlsx)" })).toBeVisible()
  await expect(page.getByRole("menuitem", { name: "PDF (.pdf)" })).toBeVisible()
  const download = page.waitForEvent("download")
  await page.getByRole("menuitem", { name: "CSV (.csv)" }).click()

  expect((await download).suggestedFilename()).toBe(`attendance_${localToday()}_present.csv`)
  const query = calls.downloads.at(-1)!
  expect(query.get("format")).toBe("csv")
  expect(query.get("primary_status")).toBe("PRESENT")
  expect(query.get("from_date")).toBe(localToday())
  await expect(page.locator(".fui-ToastTitle", { hasText: `Downloaded attendance_${localToday()}_present.csv` })).toBeVisible()
})

test("rebuild today asks first, then runs for today, reports and refreshes", async ({ page }) => {
  const { calls, toolbar, releaseRefresh } = await openDailyAttendance(page)
  const rebuild = toolbar.getByRole("button", { name: "Rebuild today" })
  const process = toolbar.getByRole("button", { name: "Process today" })

  await rebuild.click()
  const dialog = page.getByRole("alertdialog", { name: "Rebuild today's attendance?" })
  await expect(dialog).toContainText("Existing computed records for")
  await expect(dialog).toContainText("will be regenerated from punches.")
  await dialog.getByRole("button", { name: "Cancel" }).click()
  expect(calls.refresh).toHaveLength(0)

  await rebuild.click()
  await page.getByRole("alertdialog", { name: "Rebuild today's attendance?" }).getByRole("button", { name: "Rebuild" }).click()
  await expect(toolbar.getByRole("button", { name: "Processing…" })).toBeDisabled()
  await expect(process).toBeDisabled()
  expect(calls.refresh.at(-1)).toMatchObject({
    start_date: localToday(),
    end_date: localToday(),
    mode: "from_raw_logs",
    execution_mode: "immediate",
  })

  const listCallsBefore = calls.list.length
  releaseRefresh()
  await expect(page.locator(".fui-ToastTitle", { hasText: /6 records processed for .* · 2 changed\./ })).toBeVisible()
  await expect(rebuild).toBeEnabled()
  await expect.poll(() => calls.list.length).toBeGreaterThan(listCallsBefore)
})

test("process today runs without a prompt and ignores the date chosen in Filters", async ({ page }) => {
  const { calls, toolbar, releaseRefresh } = await openDailyAttendance(page)
  releaseRefresh()
  await toolbar.getByRole("button", { name: "Process today" }).click()
  await expect(page.locator(".fui-ToastTitle", { hasText: /6 records processed for/ })).toBeVisible()
  expect(calls.refresh.at(-1)).toMatchObject({ start_date: localToday(), end_date: localToday(), mode: "summaries_only" })
})

test("today actions share one dropdown on tablets and the ⋯ menu on phones", async ({ page }) => {
  const { toolbar } = await openDailyAttendance(page, 1100)
  await expect(toolbar.getByRole("button", { name: "Rebuild today" })).toHaveCount(0)
  await toolbar.getByRole("button", { name: /^Today/ }).click()
  await expect(page.getByRole("menuitem", { name: "Rebuild today" })).toBeVisible()
  await expect(page.getByRole("menuitem", { name: "Process today" })).toBeVisible()
  await page.keyboard.press("Escape")

  const heights = await toolbar.getByRole("button").evaluateAll((buttons) =>
    buttons.filter((button) => button.checkVisibility() && button.getBoundingClientRect().height > 0 && !button.getAttribute("aria-label")?.startsWith("Remove filter"))
      .map((button) => button.getBoundingClientRect().height),
  )
  expect(new Set(heights)).toEqual(new Set([32]))

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(toolbar.getByRole("button", { name: /^Today/ })).toHaveCount(0)
  await toolbar.getByRole("button", { name: "More actions" }).click()
  await expect(page.getByRole("menuitem", { name: "Excel (.xlsx)" })).toBeVisible()
  await expect(page.getByRole("menuitem", { name: "Rebuild today" })).toBeVisible()
  await expect(page.getByRole("menuitem", { name: "Import punches" })).toBeVisible()
})
