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
  await page.route("**/socket.io/**", (route) => route.abort())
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
  await page.goto("/dashboard/attendance/daily-summaries", { waitUntil: "domcontentloaded", timeout: 120_000 })
  await expect(page.getByRole("heading", { name: "Daily Attendance" })).toBeVisible({ timeout: 120_000 })
  const toolbar = page.locator("div.border-b.border-border").filter({ has: page.getByRole("button", { name: /^Filters/ }) }).first()
  await expect(toolbar.getByRole("button", { name: /^Export/ })).toBeVisible()
  return { calls, toolbar, releaseRefresh }
}

test("date range lives in Filters, shows as a removable chip and drives the list", async ({ page }) => {
  const { calls, toolbar } = await openDailyAttendance(page)
  const today = localToday()
  const month = today.slice(0, 8)

  await expect(toolbar.getByPlaceholder("From date")).toHaveCount(0)
  await toolbar.getByRole("button", { name: /^Filters/ }).click()
  const panel = page.getByRole("dialog", { name: "Filters" })
  await expect(panel.getByText("From date", { exact: true })).toBeVisible()
  await expect(panel.getByText("To date", { exact: true })).toBeVisible()

  await panel.getByPlaceholder("From date").click()
  await page.getByRole("gridcell", { name: /^10\b/ }).first().click()
  await panel.getByPlaceholder("To date").click()
  await page.getByRole("gridcell", { name: /^15\b/ }).first().click()
  await panel.getByRole("button", { name: "Apply" }).click()

  await expect(toolbar.getByRole("button", { name: /^Filters\s*·\s*1$/ })).toBeVisible()
  const chip = toolbar.getByRole("button", { name: /^Remove filter Dates: 10 \w{3} \d{4} – 15 \w{3} \d{4}$/ })
  await expect(chip).toBeVisible()
  await expect.poll(() => calls.list.at(-1)?.get("from_date")).toBe(`${month}10`)
  expect(calls.list.at(-1)?.get("to_date")).toBe(`${month}15`)
  await expect(page.getByRole("button", { name: /^All records/ })).toBeVisible()

  await chip.click()
  await expect(chip).toHaveCount(0)
  await expect(toolbar.getByRole("button", { name: /^Filters$/ })).toBeVisible()
  await expect.poll(() => calls.list.at(-1)?.get("from_date")).toBe(today)
  expect(calls.list.at(-1)?.get("to_date")).toBe(today)
  await expect(page.getByRole("button", { name: /^All employees/ })).toBeVisible()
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

test("rebuild submits the selected date range and refreshes the list", async ({ page }) => {
  const { calls, toolbar, releaseRefresh } = await openDailyAttendance(page)
  await toolbar.getByRole("button", { name: "More actions" }).click()
  await page.getByRole("menuitem", { name: "Rebuild a date range…" }).click()
  const drawer = page.getByRole("dialog", { name: "Rebuild daily summaries" })
  await drawer.getByPlaceholder("Select start date").click()
  await page.getByRole("gridcell", { name: /^10\b/ }).first().click()
  await drawer.getByPlaceholder("Select end date").click()
  await page.getByRole("gridcell", { name: /^12\b/ }).first().click()

  expect(calls.refresh).toHaveLength(0)
  await drawer.getByRole("button", { name: "Start rebuild" }).click()
  await expect(drawer.getByRole("button", { name: "Starting…" })).toBeDisabled()
  const month = localToday().slice(0, 7)
  await expect.poll(() => calls.refresh.at(-1)).toMatchObject({
    start_date: `${month}-10`,
    end_date: `${month}-12`,
    mode: "from_raw_logs",
    execution_mode: "background",
  })

  const listCallsBefore = calls.list.length
  releaseRefresh()
  await expect(drawer).toBeHidden()
  await expect.poll(() => calls.list.length).toBeGreaterThan(listCallsBefore)
})

test("date range is the only rebuild action on desktop, tablet and phone", async ({ page }) => {
  const { toolbar } = await openDailyAttendance(page)
  for (const width of [1700, 1100, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(toolbar.getByRole("button", { name: /^(Today|Rebuild today|Process today)$/i })).toHaveCount(0)
    await toolbar.getByRole("button", { name: "More actions" }).click()
    await expect(page.getByRole("menuitem", { name: "Rebuild a date range…" })).toBeVisible()
    await expect(page.getByRole("menuitem", { name: /^(Rebuild today|Process today)$/i })).toHaveCount(0)
    if (width === 390) {
      await expect(page.getByRole("menuitem", { name: "Excel (.xlsx)" })).toBeVisible()
      await expect(page.getByRole("menuitem", { name: "Import punches" })).toBeVisible()
    }
    await page.keyboard.press("Escape")
  }
})
