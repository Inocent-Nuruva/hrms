import { expect, test, type Page } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

// Layout checks for Payroll → Arrears & corrections with intercepted requests.
test.use({ serviceWorkers: "block" })

/** Set to a folder to save a screenshot of every tab and size. */
const SHOTS = process.env.ARREARS_SHOTS

const grants = [
  "payroll:arrears-read", "payroll:arrears-prepare", "payroll:arrears-generate", "payroll:arrears-approve",
  "payroll:runs-export", "payroll:deductions-read", "payroll:config",
]
const statuses = ["APPROVED", "SUBMITTED", "DRAFT", "REJECTED", "CANCELLED"]

const record = (id: number) => {
  const status = statuses[id % statuses.length]
  const settled = status === "APPROVED" ? (id % 2 ? "1250000.00" : "0.00") : "0.00"
  return {
    id, employee_name: `Example Person ${id}`, employee_no: `QA/${1000 + id}`, component_name: "Salary arrears",
    original_period: "January 2026", scheduled_period: "May 2026", source_module: id % 3 ? "SALARY_STRUCTURE" : "OVERTIME",
    source_reference: `COMPENSATION-${100 + id}`, currency: "TZS", original: "1500000.00", corrected: "4000000.00",
    previously_paid: "1500000.00", previously_adjusted: "0.00", amount: "2500000.00", posted: settled, settled,
    outstanding: status === "APPROVED" ? (Number(2500000) - Number(settled)).toFixed(2) : status === "SUBMITTED" || status === "DRAFT" ? "2500000.00" : "0.00",
    register_outstanding: "28750000.00", register_settled: "8750000.00", register_pending: 6, status, version: 1, prepared_by: 99,
    reason: "Approved salary revision applied late.", installment: null,
    approval_levels: status === "SUBMITTED" ? [{ name: "Payroll approver" }] : [],
    evidence: { title: "Salary revision letter", file_name: "revision.pdf", is_verified: false, uploaded_by: 99 },
    history: settled !== "0.00" ? [{ period_id: 55, period: "May 2026", amount: settled, paid: true }] : [],
    schedule: [],
  }
}

async function install(page: Page) {
  const user = await installDashboardFixture(page, "company", grants)
  const records = Array.from({ length: 30 }, (_, index) => record(index + 1))
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname
    if (["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(path)) return route.fulfill({ json: { ...user, data: user } })
    if (path === "/api/payroll/arrears") return route.fulfill({ json: records })
    if (path === "/api/payroll/arrears/overview") return route.fulfill({ json: [{ company_id: 1, company: "Example Ltd", rows: [
      { kind: "Arrears", currency: "TZS", outstanding: "28750000.00", settled: "8750000.00", pending: 6, suspended: 0, disputed: 0, completed: 3,
        current: "20000000.00", days_1_30: "5000000.00", days_31_60: "2500000.00", days_61_90: "1250000.00", over_90: "0.00" },
      { kind: "Recovery", currency: "TZS", outstanding: "1200000.00", settled: "300000.00", pending: 1, suspended: 1, disputed: 0, completed: 2,
        current: "1200000.00", days_1_30: "0.00", days_31_60: "0.00", days_61_90: "0.00", over_90: "0.00" },
    ] }] })
    if (/^\/api\/payroll\/arrears\/\d+\/history$/.test(path)) return route.fulfill({ json: [
      { id: 1, action: "payroll.arrears.submit", createdAt: "2026-05-01T10:15:00Z", summary: { reason: "Ready for review" } },
    ] })
    if (path === "/api/payroll/arrears/options") return route.fulfill({ json: {
      employees: [{ id: 1, label: "QA/1001 Example Person 1" }], periods: [{ id: 5, label: "Monthly · May 2026", historical: false }],
      components: [{ code: "ARREARS", name: "Salary arrears" }], compensation: [], recovery_categories: [], documents: [],
    } })
    if (path === "/api/payroll/arrears/historical-review") return route.fulfill({ json: Array.from({ length: 4 }, (_, index) => ({
      source: ["ATTENDANCE", "LEAVE", "OVERTIME"][index % 3], requestId: index + 1, employeeId: index + 1, employeeNumber: `QA/${1001 + index}`,
      sourceDate: "2026-01-15", periodCode: "2026-01", periodId: 3, reviewReason: "Approved after the payroll closed.",
    })) })
    if (path === "/api/payroll/arrears/jobs") return route.fulfill({ json: [
      { id: 1, employee: "Example Person 1", period: "May 2026", status: "COMPLETED", error: null, result: { arrears: 2, recoveries: 0, periods_to_review: [] } },
      { id: 2, employee: "Example Person 2", period: "May 2026", status: "FAILED", error: "No approved salary for January.", result: null },
    ] })
    if (path === "/api/payroll/statutory-corrections") return route.fulfill({ json: Array.from({ length: 6 }, (_, index) => ({
      id: index + 1, version: 1, prepared_by: 99, status: index % 2 ? "APPROVED" : "DRAFT", reason: "PAYE recalculated", employee_no: `QA/${1001 + index}`,
      employee_name: `Example Person ${index + 1}`, original_period: "January 2026", currency: "TZS", reference: `STAT-${index + 1}`,
      authority_reference: "TRA", jurisdiction: "TZ", scheme_code: "PAYE", employee_difference: "-125000.00", employer_difference: "0.00",
      prior_employee: "500000.00", corrected_employee: "375000.00", prior_employer: "0.00", corrected_employer: "0.00", paye_calculation: null,
      filing_reference: null, filed_on: null, reconciliation_reference: null, reconciled_on: null,
    })) })
    return route.fulfill({ json: { data: [], items: [], total: 0 } })
  })
}

const tabs: { view: string; name: string }[] = [
  { view: "", name: "Arrears" },
  { view: "statutory", name: "Statutory corrections" },
  { view: "balances", name: "Balances & aging" },
  { view: "source-corrections", name: "Source corrections" },
  { view: "jobs", name: "Generation jobs" },
]

async function sideways(page: Page) {
  return page.evaluate(() => {
    const pane = document.querySelector("[data-dashboard-scroll]") ?? document.scrollingElement!
    return Math.max(pane.scrollWidth - pane.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth)
  })
}

for (const [size, width, height] of [["phone", 375, 812], ["tablet", 768, 1024], ["desktop", 1280, 800]] as const) {
  test(`Arrears & corrections works on ${size} (${width}px)`, async ({ page }) => {
    test.setTimeout(600_000)
    await page.setViewportSize({ width, height })
    await install(page)
    const crashed: string[] = []
    page.on("console", (message) => { if (message.text().includes("boundary failure")) crashed.push(message.text()) })

    for (const tab of tabs) {
      await test.step(tab.name, async () => {
        await page.goto(`/dashboard/payroll/arrears${tab.view ? `?view=${tab.view}` : ""}`)
        await expect(page.getByRole("heading", { level: 1, name: "Arrears & corrections" })).toBeVisible({ timeout: 90_000 })
        await expect(page.getByRole("tab", { name: tab.name })).toHaveAttribute("aria-selected", "true")
        const items = size === "phone"
          ? page.locator("[data-dashboard-scroll] ul[aria-label$=' list'] > li")
          : page.locator("[data-dashboard-scroll] table tbody tr")
        await expect(items.first()).toBeVisible({ timeout: 30_000 })
        await page.waitForTimeout(400)
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/${size}-${tab.view || "register"}.png`, fullPage: false, animations: "disabled" })
        expect.soft(await sideways(page), `${tab.name}: page does not scroll sideways`).toBeLessThanOrEqual(0)
      })
    }

    await test.step("register: cards, tap targets, drawers", async () => {
      await page.goto("/dashboard/payroll/arrears")
      const cards = page.locator("[data-dashboard-scroll] dl").first().locator(":scope > div")
      await expect(cards).toHaveCount(4, { timeout: 90_000 })
      await expect(cards.first()).toContainText("TZS 28,750,000.00")
      const boxes = await cards.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect()).map(({ x, width }) => ({ x, width })))
      if (size === "phone") expect(new Set(boxes.map(({ x }) => Math.round(x))).size, "cards stack in one column").toBe(1)
      else expect(new Set(boxes.map(({ x }) => Math.round(x))).size, "cards sit side by side").toBeGreaterThan(1)

      // Buttons in the header, toolbar and rows are big enough to tap.
      const small = await page.locator("[data-dashboard-scroll] section button:visible").evaluateAll((nodes) => nodes
        .map((node) => ({ label: node.getAttribute("aria-label") ?? node.textContent?.trim(), box: node.getBoundingClientRect() }))
        .filter(({ box }) => box.height > 0 && box.height < 32)
        .map(({ label, box }) => `${label} (${Math.round(box.height)}px)`))
      // Touch sizes: phones and tablets. Desktop keeps the compact row buttons used across the app.
      if (size !== "desktop") expect.soft(small, "buttons shorter than 32px").toEqual([])

      // Status chips filter the list on the server.
      const listRequest = page.waitForRequest((request) => new URL(request.url()).pathname === "/api/payroll/arrears" &&
        new URL(request.url()).searchParams.get("status") === "SUBMITTED")
      await page.getByRole("group", { name: "Approval status" }).getByRole("button", { name: /Pending approval/ }).click()
      await listRequest

      await page.getByRole("button", { name: "View Salary arrears for Example Person 1", exact: true }).filter({ visible: true }).click()
      const details = page.getByRole("dialog")
      await expect(details.getByRole("heading", { name: "Approval history" })).toBeVisible()
      await expect(details.getByText("Ready for review")).toBeVisible()
      const drawerWidth = await details.evaluate((node) => node.getBoundingClientRect().width)
      if (size === "phone") expect(drawerWidth, "details drawer is full width").toBeGreaterThanOrEqual(width - 1)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${size}-details.png`, animations: "disabled" })
      await page.keyboard.press("Escape")
      await expect(details).toHaveCount(0)

      await page.getByRole("button", { name: "New arrears" }).first().click()
      const form = page.getByRole("dialog", { name: "New arrears" })
      await expect(form.getByText("Employee").first()).toBeVisible()
      await expect(form.getByRole("button", { name: "Create draft" })).toBeVisible()
      if (size === "phone") expect(await form.evaluate((node) => node.getBoundingClientRect().width), "form drawer is full width").toBeGreaterThanOrEqual(width - 1)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${size}-new.png`, animations: "disabled" })
      expect.soft(await sideways(page), "drawer open: page does not scroll sideways").toBeLessThanOrEqual(0)
    })

    expect(crashed, "error screens").toEqual([])
  })
}
