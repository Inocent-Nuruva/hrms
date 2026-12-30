import { expect as baseExpect, test, type Page } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

const expect = baseExpect.configure({ timeout: 60_000 })
test.use({ navigationTimeout: 90_000 })

const record = {
  id: 17,
  employee_name: "Amina Salim",
  employee_no: "PAY-10",
  component_name: "Salary arrears",
  original_period: "January 2026",
  scheduled_period: "May 2026",
  source_module: "SALARY",
  source_reference: "COMPENSATION-170",
  currency: "TZS",
  original: "1500000.00",
  corrected: "1800000.00",
  previously_paid: "1500000.00",
  previously_adjusted: "0.00",
  amount: "300000.00",
  posted: "300000.00",
  settled: "200000.00",
  outstanding: "100000.00",
  register_outstanding: "100000.00",
  register_settled: "200000.00",
  register_pending: 0,
  status: "APPROVED",
  version: 2,
  history: [{ period_id: 55, period: "May 2026", amount: "200000.00", paid: true }],
}

async function mockArrears(page: Page, own: boolean) {
  const grants = own ? ["payroll:payslips-self"] : ["payroll:arrears-read", "payroll:arrears-prepare", "payroll:runs-export"]
  const user = await installDashboardFixture(page, own ? "employee" : "company", grants)
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname
    if (["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(path))
      return route.fulfill({ json: { ...user, data: user } })
    if (["/api/payroll/arrears", "/api/payroll/my-arrears"].includes(path))
      return route.fulfill({ json: [record] })
    if (path === "/api/payroll/arrears/overview")
      return route.fulfill({ json: [{ company_id: 1, rows: [{
        kind: "Arrears", currency: "TZS", outstanding: "100000.00", settled: "200000.00", pending: 3, suspended: 0,
        disputed: 0, completed: 5, current: "100000.00", days_1_30: "0.00", days_31_60: "0.00", days_61_90: "0.00", over_90: "0.00",
      }] }] })
    if (path === "/api/payroll/arrears/17/history")
      return route.fulfill({ json: [{ id: 1, action: "payroll.arrears.approve", createdAt: "2026-05-01T10:15:00Z" }] })
    if (path === "/api/payroll/arrears/export/csv")
      return route.fulfill({
        body: "Employee,Outstanding\r\nAmina Salim,100000.00",
        headers: {
          "Content-Type": "text/csv", "Content-Disposition": "attachment; filename=payroll-arrears.csv",
          "Access-Control-Expose-Headers": "Content-Disposition",
        },
      })
    return route.fulfill({ json: { data: [], items: [], total: 0 } })
  })
}

test("the payroll register shows source dates, approval history and a downloadable export", async ({ page }) => {
  await mockArrears(page, false)
  await page.goto("/dashboard/payroll/arrears", { waitUntil: "domcontentloaded" })
  await expect(page.getByRole("heading", { name: "Arrears & corrections" })).toBeVisible()
  await expect(page.getByRole("tab", { name: "Statutory corrections" })).toBeVisible()
  await expect(page.getByText("Pending approval").first()).toBeVisible()
  await expect(page.getByRole("row").filter({ hasText: "Amina Salim" })).toContainText("January 2026")
  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: "Export" }).click()
  await page.getByRole("menuitem", { name: "CSV" }).click()
  expect((await download).suggestedFilename()).toBe("payroll-arrears.csv")
  await page.getByRole("button", { name: "View Salary arrears for Amina Salim" }).filter({ visible: true }).click()
  const details = page.getByRole("dialog")
  await expect(details.getByText("COMPENSATION-170")).toBeVisible()
  await expect(details.getByRole("heading", { name: "Approval history" })).toBeVisible()
  await expect(details.getByRole("listitem").filter({ hasText: "May 2026" })).toContainText("TZS 200,000.00")
  await expect(details.getByRole("listitem").filter({ hasText: "May 2026" })).toContainText("Settled")
})

test("Attendance sends a verified closed-period earning correction directly to payroll", async ({ page }) => {
  test.setTimeout(240_000)
  const user = await installDashboardFixture(page, "company", [
    "self_service_requests:final_approve", "payroll:arrears-prepare", "payroll:arrears-read",
  ])
  const correction = {
    id: 42, employee_id: 125, employee_name: "Amina Salim",
    attendance_date: "2026-01-15", request_type: "CHECK_IN", status: "pending_hr_approval",
  }
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname
    if (["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(path)) return route.fulfill({ json: { ...user, data: user } })
    if (path.endsWith("/approvals/attendance-corrections")) return route.fulfill({ json: [correction] })
    if (path.endsWith("/approvals/attendance-corrections/42")) return route.fulfill({ json: correction })
    if (path === "/api/payroll/arrears/options") return route.fulfill({
      json: { documents: [{ id: 18, title: "Verified overtime", file_name: "overtime.pdf", is_verified: true }], recovery_categories: [] },
    })
    if (path === "/api/payroll/arrears/source-records") return route.fulfill({ status: 201, json: { id: 5, arrears_id: 20, recovery_id: null } })
    return route.fulfill({ json: { data: [], items: [], total: 0 } })
  })
  await page.goto("/dashboard/attendance/correction-requests?highlight=42", { waitUntil: "domcontentloaded" })
  await page.getByRole("button", { name: "Correct closed payroll" }).click({ timeout: 60000 })
  const drawer = page.getByRole("dialog", { name: "Correct closed payroll" })
  await drawer.getByLabel("Original payroll component code").fill("OVERTIME")
  await drawer.getByLabel("Corrected component total for the original payroll period").fill("7500.00")
  await drawer.getByRole("combobox", { name: "Verified correction evidence" }).selectOption("18")
  await drawer.getByLabel("Reason").fill("Verified approved overtime.")
  const submitted = page.waitForRequest("**/api/payroll/arrears/source-records")
  await drawer.getByRole("button", { name: "Send correction to Payroll" }).click()
  expect((await submitted).postDataJSON()).toEqual({
    source: "ATTENDANCE", employee_id: 125, work_date: "2026-01-15", earning_code: "OVERTIME",
    corrected: "7500.00", reason: "Verified approved overtime.", evidence_id: 18,
  })
  await expect(page.getByText("Arrears #20 is ready for payroll review.", { exact: true })).toBeVisible()
})

test("the employee sees their arrears and payment history on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockArrears(page, true)
  await page.goto("/dashboard/me/finance/arrears", { waitUntil: "domcontentloaded" })
  await expect(page.getByRole("heading", { name: "My arrears" })).toBeVisible()
  await expect(page.getByRole("button", { name: "New arrears" })).toHaveCount(0)
  await expect(page.getByRole("tablist", { name: "Arrears sections" })).toHaveCount(0)
  await page.getByRole("button", { name: "View Salary arrears for Amina Salim" }).filter({ visible: true }).click()
  const details = page.getByRole("dialog")
  await expect(details.getByRole("heading", { name: "Settlement history" })).toBeVisible()
  await expect(details.getByRole("listitem").filter({ hasText: "May 2026" })).toContainText("TZS 200,000.00")
  await expect(details.getByRole("heading", { name: "Approval history" })).toHaveCount(0)
})
