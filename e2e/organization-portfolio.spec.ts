import { expect, test } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

test("runs group payroll, creates a delivery schedule and routes a company CSV", async ({ page }) => {
  test.setTimeout(180_000)
  await installDashboardFixture(page, "company", ["employees:create", "employee_import:read-history", "employee_import:execute"])
  const base = "/api/organizations/41/portfolio"
  const batch = "IMPORT-20261231-A1B2C3"
  const companies = [
    { id: 17, name: "North office", slug: "north-office", payroll: true, schedule_payroll: true, schedule_workforce: true, intake: true },
    { id: 18, name: "South office", slug: "south-office", payroll: false, schedule_payroll: false, schedule_workforce: true, intake: true },
  ]
  const totals = { currency: "TZS", gross_pay: "125.70", deductions: "25.70", net_pay: "100.00", employer_cost: "140.00", cash_due: "100.00", confirmed_cash: "75.00" }
  const preview = { intake_id: "2c300886-6ab4-49a7-a60f-6b4d47cc0a68", company_id: 17, company_name: "North office", batch_id: batch, status: "PREVIEW_READY", rows: 1, ready_rows: 1, expires_at: "2026-12-31T20:00:00Z" }
  const schedule = { id: 12, title: "Monthly workforce", report_kind: "WORKFORCE", company_ids: [17, 18], active: true, frequency: "MONTHLY", next_run_at: "2027-01-01T05:00:00Z", timezone: "Africa/Dar_es_Salaam", approval_reference: "HR-001" }
  let hasSchedule = false
  let hasPreview = false
  let batchRequested = false

  await page.route("**/api/**", async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.pathname === "/api/organizations") return route.fulfill({ json: [{ id: 41, name: "Example group", canUseCentralHr: true }] })
    if (url.pathname === base) return route.fulfill({ json: companies })
    if (url.pathname === `${base}/payroll`) {
      expect(url.searchParams.get("company_ids")).toBe("17")
      return route.fulfill({ json: { totals: [totals], rows: [{ ...totals, company_id: 17, company_name: "North office", period_start: "2026-11-01", period_end: "2026-11-30" }] } })
    }
    if (url.pathname === `${base}/payroll/export`) {
      expect(url.searchParams.get("format")).toBe("xlsx")
      return route.fulfill({ contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", body: "fixture" })
    }
    if (url.pathname === `${base}/configuration/defaults`) {
      return route.fulfill({ json: { revision: 0, settings: {}, approval_reference: null } })
    }
    if (url.pathname === `${base}/configuration/preview`) {
      const payload = req.postDataJSON()
      expect(payload.rows).toEqual([{ company_slug: "north-office", settings: { attendance_queue_retention_days: 42 } }])
      return route.fulfill({ status: 201, json: {
        rows: [{ ...payload.rows[0], company_name: "North office", expected: { attendance_queue_retention_days: 30 } }],
      } })
    }
    if (url.pathname === `${base}/configuration/apply`) {
      expect(req.postDataJSON()).toMatchObject({ approval_reference: "OPS-42", rows: [{ expected: { attendance_queue_retention_days: 30 } }] })
      return route.fulfill({ status: 201, json: { changed_companies: 1 } })
    }
    if (url.pathname === `${base}/schedules` && req.method() === "POST") {
      expect(req.postDataJSON()).toMatchObject({ company_ids: [17, 18], report_kind: "WORKFORCE", recipient_emails: ["finance@example.test"] })
      hasSchedule = true
      return route.fulfill({ status: 201, json: schedule })
    }
    if (url.pathname === `${base}/schedules`) return route.fulfill({ json: hasSchedule ? [schedule] : [] })
    if (url.pathname === `${base}/deliveries`) return route.fulfill({ json: hasSchedule ? [{ ...schedule, id: 42, period_from: "2026-12-01", period_to: "2026-12-31" }] : [] })
    if (url.pathname === `${base}/deliveries/42/download`) return route.fulfill({ contentType: "text/csv", body: "company,employees\nNorth office,2\n" })
    if (url.pathname === `${base}/imports`) return route.fulfill({ json: hasPreview ? [preview] : [] })
    if (url.pathname === `${base}/imports/preview`) {
      expect(req.headers()["content-type"]).toMatch(/^multipart\/form-data; boundary=/)
      expect(req.headers()["idempotency-key"]).toMatch(/^[a-f0-9-]{36}$/)
      expect(req.postData()).toContain("north-office,Casey")
      hasPreview = true
      return route.fulfill({ status: 201, json: { intake_id: preview.intake_id, previews: [preview] } })
    }
    if (url.pathname === `/api/employees/import/${batch}/preview`) {
      batchRequested = true
      return route.fulfill({ json: { batchId: batch, status: "PREVIEW_READY", rows: [], totalRows: 1, rowsReadyForImport: 1 } })
    }
    if (url.pathname === `/api/employees/import/${batch}/result`) return route.fulfill({ json: { batchId: batch, status: "PREVIEW_READY", totalRows: 1, rows: [] } })
    if (url.pathname === "/api/employees/import/history") return route.fulfill({ json: [] })
    return route.fulfill({ json: {} })
  })

  await page.goto("/dashboard/organizations/41/portfolio")
  await expect(page.getByRole("heading", { name: "Group reporting and imports" })).toBeVisible({ timeout: 90_000 })
  await page.getByRole("checkbox", { name: "North office" }).check()
  await expect(page.getByRole("checkbox", { name: "South office" })).toHaveCount(0)
  await page.getByLabel("Period from").fill("2026-11-01")
  await page.getByLabel("Period to").fill("2026-11-30")
  await page.getByRole("button", { name: "Run group payroll" }).click()
  await expect(page.getByRole("table", { name: "Group payroll totals by currency" })).toContainText("125.70")
  const [excelDownload] = await Promise.all([
    page.waitForEvent("download", { timeout: 45_000 }),
    page.getByRole("button", { name: "Download payroll Excel", exact: true }).click(),
  ])
  expect(excelDownload.suggestedFilename()).toMatch(/\.xlsx$/)

  await page.getByRole("tab", { name: "Scheduled reports" }).click()
  await page.getByRole("checkbox", { name: "North office" }).check()
  await page.getByRole("checkbox", { name: "South office" }).check()
  await page.getByLabel("Report name").fill("Monthly workforce")
  await page.getByLabel("Frequency").selectOption("MONTHLY")
  await page.getByLabel("Timezone").fill("Africa/Dar_es_Salaam")
  await page.getByLabel("Approval reference").fill("HR-001")
  await page.getByLabel("Additional recipient emails").fill("finance@example.test")
  await page.getByRole("button", { name: "Create schedule" }).click()
  await expect(page.getByRole("table", { name: "My group report schedules" })).toContainText("Monthly workforce")
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 45_000 }),
    page.getByRole("button", { name: "Download Monthly workforce", exact: true }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/^group-workforce.*\.csv$/)

  await page.getByRole("tab", { name: "Configuration imports" }).click()
  await page.getByLabel("Configuration JSON").setInputFiles({
    name: "company-settings.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ rows: [{ company_slug: "north-office", settings: { attendance_queue_retention_days: 42 } }] })),
  })
  await page.getByRole("button", { name: "Preview file" }).click()
  await expect(page.getByRole("heading", { name: "Review company changes" })).toBeVisible()
  await expect(page.getByRole("row", { name: /North office.*30.*42/ })).toBeVisible()
  await page.getByLabel("Approval reference").fill("OPS-42")
  await page.getByRole("button", { name: "Apply reviewed settings" }).click()
  await expect(page.getByRole("status").filter({ hasText: "Settings saved for 1 company." })).toBeVisible()

  await page.getByRole("tab", { name: "Employee imports" }).click()
  await page.getByLabel("Employee CSV").setInputFiles({ name: "group.csv", mimeType: "text/csv", buffer: Buffer.from("company_slug,First Name\nnorth-office,Casey\n") })
  await page.getByRole("button", { name: "Create company previews" }).click()
  await expect(page.getByRole("table", { name: "New company previews" })).toContainText("1 of 1")
  await page.getByRole("button", { name: "Open North office preview" }).click()
  await expect(page).toHaveURL(new RegExp(`/dashboard/employees/registration\\?batch=${batch}$`), { timeout: 90_000 })
  await expect.poll(() => batchRequested, { timeout: 60_000 }).toBe(true)
  await expect(page.getByRole("button", { name: "Review for approval" })).toBeVisible()
})
