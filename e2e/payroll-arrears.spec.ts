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
  await expect(page.getByRole("heading", { name: "Arrears & recovery" })).toBeVisible()
  await expect(page.getByRole("row").filter({ hasText: "Amina Salim" })).toContainText("January 2026")
  const download = page.waitForEvent("download")
  await page.getByLabel("Export register").selectOption("csv")
  expect((await download).suggestedFilename()).toBe("payroll-arrears.csv")
  await page.getByRole("button", { name: "Salary arrears", exact: true }).click()
  const details = page.getByRole("dialog")
  await expect(details.getByText("COMPENSATION-170")).toBeVisible()
  await expect(details.getByRole("heading", { name: "Approval history" })).toBeVisible()
  await expect(details.getByText("May 2026 · TZS 200,000.00 · Settled")).toBeVisible()
})

test("the employee sees their arrears and payment history on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockArrears(page, true)
  await page.goto("/dashboard/me/finance/arrears", { waitUntil: "domcontentloaded" })
  await expect(page.getByRole("heading", { name: "My arrears" })).toBeVisible()
  await expect(page.getByRole("button", { name: "New arrears" })).toHaveCount(0)
  await page.getByRole("button", { name: "Salary arrears", exact: true }).click()
  const details = page.getByRole("dialog")
  await expect(details.getByRole("heading", { name: "Settlement history" })).toBeVisible()
  await expect(details.getByText("May 2026 · TZS 200,000.00 · Settled")).toBeVisible()
  await expect(details.getByRole("heading", { name: "Approval history" })).toHaveCount(0)
})
