import { expect, test } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

test("payroll tabs render their own records without repeated list requests", async ({
  page,
}) => {
  const user = await installDashboardFixture(page, "company", [
    "payroll:runs-read",
    "payroll:inputs-read",
    "payroll:profiles-read",
    "payroll:periods-read",
    "payroll:config-read",
  ])
  const fixtures: Record<string, Record<string, unknown>> = {
    "/api/payroll/runs": {
      id: 41,
      run_no: "PR-41",
      run_type: "REGULAR",
      status: "PENDING",
    },
    "/api/payroll/inputs": {
      id: 9,
      employee_id: 1,
      component_code: "TEST-INPUT",
      amount: "100",
      status: "DRAFT",
    },
    "/api/payroll/employees/profiles": {
      id: 3,
      employee_id: 1,
      payroll_number: "PN-1",
      payroll_enabled: true,
    },
    "/api/payroll/configuration/periods": {
      id: 8,
      name: "August 2026",
      month: 8,
      year: 2026,
    },
    "/api/payroll/configuration/components": {
      id: 2,
      code: "BASIC",
      name: "Test basic pay",
    },
  }
  const hits = new Map<string, number>()
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    if (["/api/users/me", "/api/auth/session", "/api/auth/me"].includes(path)) {
      return route.fulfill({ json: { ...user, data: user } })
    }
    const row = fixtures[path]
    if (row) hits.set(path, (hits.get(path) ?? 0) + 1)
    return route.fulfill({
      json: {
        data: row ? [row] : [],
        meta: { page: 1, limit: 20, total: row ? 1 : 0, totalPages: 1 },
      },
    })
  })

  await page.goto("/dashboard/operations/payroll", {
    waitUntil: "domcontentloaded",
    timeout: 90_000,
  })
  const sections = page.getByRole("tablist", {
    name: "Payroll sections",
    exact: true,
  })
  await expect(sections).toBeVisible({ timeout: 90_000 })
  for (const [tab, expected] of [
    ["Runs", "PR-41"],
    ["Inputs", "TEST-INPUT"],
    ["Profiles", "PN-1"],
    ["Periods", "August 2026"],
    ["Configuration", "Test basic pay"],
  ]) {
    await sections.getByRole("tab", { name: tab, exact: true }).click()
    if (tab === "Configuration") {
      await page.getByRole("tab", { name: "Components", exact: true }).click()
    }
    await expect(
      page.getByText(expected, { exact: true }).first(),
    ).toBeVisible()
  }
  // Observe the settled page too, so an idle refetch loop can fail the check.
  await page.waitForTimeout(2000)
  for (const path of Object.keys(fixtures)) {
    expect(hits.get(path) ?? 0, path).toBeGreaterThan(0)
    expect(hits.get(path), path).toBeLessThanOrEqual(8)
  }
})
