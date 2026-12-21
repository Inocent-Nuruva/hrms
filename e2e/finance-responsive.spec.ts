import { expect, test } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

test("finance pages and row actions stay usable as the viewport narrows", async ({ page }) => {
  test.setTimeout(240_000)
  const actor = await installDashboardFixture(page, "company", [
    "employee_finance:products", "employee_finance:applications-read", "employee_finance:accounts-read",
    "employee_finance:reports", "employee_finance:settlements", "employee_finance:templates", "employee_finance:integrations",
  ])
  const reference = "COMPANY_FINANCE_REFERENCE_WITHOUT_SPACES_FOR_THE_2027_PAYROLL_IMPORT"
  const data: Record<string, unknown> = {
    "/api/employee-finance/products": [{ id: 1, name: reference, status: "ACTIVE", productType: "STAFF_LOAN", minimumAmount: "100000.00" }],
    "/api/employee-finance/applications": [{ id: 1, employeeName: "Finance employee", purpose: reference, requestedAmount: "100000.00" }],
    "/api/finance/employee-finance/accounts": [{ id: 1, accountNo: reference, outstandingBalance: "100000.00" }],
    "/api/finance/employee-finance/deferments/pending": [{ id: 1, accountId: 1, reason: reference, originalDueDate: "2027-01-25" }],
    "/api/employee-finance/integrations/logs": [{
      id: 1, channel: "BANK", operation: "PAYMENT", mode: "DIRECT", environment: "TEST",
      status: "FAILED", error: reference, createdAt: "2027-01-01T09:00:00Z", recordCount: 8, totalAmount: "800000.00",
    }],
  }
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname
    const actorPath = ["/api/auth/me", "/api/users/me", "/api/auth/session"].includes(path)
    return route.fulfill({ json: actorPath ? { ...actor, data: actor } : (data[path] ?? { data: [] }) })
  })

  const sections = [
    ["overview", "Staff loans and advances"], ["products", "Finance products"], ["applications", "Applications"],
    ["accounts", "Finance accounts"], ["servicing", "Loan servicing"], ["reports", "Finance reports"],
    ["settings", "Loan settings"], ["integrations", "Bank, ERP, and loan migration"],
  ]
  for (const [route, label] of sections) {
    await page.goto(`/dashboard/finance/${route}`, { waitUntil: "domcontentloaded" })
    const heading = page.getByRole("heading", { name: label, exact: true, level: 1 })
    await expect(heading).toBeVisible({ timeout: 60_000 })
    const section = heading.locator("xpath=ancestor::section[1]")
    for (const [width, height] of [[1600, 1000], [1280, 800], [768, 1024], [360, 740]]) {
      await page.setViewportSize({ width, height })
      await expect.poll(() => section.evaluate((element) => element.scrollWidth - element.clientWidth), { message: `${label} at ${width}px` }).toBeLessThanOrEqual(1)
    }

    if (route === "servicing") {
      const table = page.getByRole("table", { name: "Deferment requests" })
      await expect(table.getByText(reference)).toBeVisible()
      await table.getByRole("button", { name: "Approve", exact: true }).click()
      const drawer = page.getByRole("dialog", { name: "Approve Deferment" })
      await expect(drawer.getByRole("button", { name: "Confirm" })).toBeInViewport()
      expect((await drawer.boundingBox())?.width).toBeCloseTo(360, 0)
    }
    if (route === "integrations") {
      const tab = page.getByRole("tab", { name: "Bank, ERP & migration", exact: true })
      await expect(tab).toHaveAttribute("aria-selected", "true")
      await expect(tab).toBeInViewport({ ratio: 0.95 })
      const table = page.getByRole("table", { name: "Transmission log" })
      await expect(table.getByText(reference)).toBeVisible()
      const retry = table.getByRole("button", { name: "Retry" })
      await retry.scrollIntoViewIfNeeded()
      await expect(retry).toBeInViewport()
      const region = page.getByRole("region", { name: "Transmission log scroll area" })
      expect(await region.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0)
    }
  }
})
