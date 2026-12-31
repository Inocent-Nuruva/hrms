import { expect, test } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

test("opens the organization pilot, filters companies, and exports the displayed company set", async ({
  page,
}) => {
  const user = await installDashboardFixture(page, "company", [
    "scheduled_reports:read",
  ])
  const organization = {
    id: 41,
    name: "Example group",
    canViewWorkforceReport: true,
    canManageAppointments: false,
  }
  const companies = [
    { id: 17, name: "North office" },
    { id: 18, name: "South office" },
  ]
  const metrics = {
    closingHeadcount: 4,
    joiners: 1,
    completedExits: 0,
    attendanceDays: 32,
    presentDays: 31,
    approvedLeaveRequests: 2,
  }
  let revoked = false
  const exportedCompanyIds: (string | null)[] = []
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url())
    if (
      ["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(
        url.pathname,
      )
    ) {
      return route.fulfill({ json: { ...user, data: user } })
    }
    if (url.pathname === "/api/organizations")
      return route.fulfill({ json: revoked ? [] : [organization] })
    if (url.pathname === "/api/organizations/41/companies") {
      return route.fulfill({
        json: companies.map((company) => ({
          ...company,
          slug: `fixture-${company.id}`,
          canEnter: company.id === 17,
        })),
      })
    }
    if (url.pathname === "/api/organizations/41/workforce-report/export/csv") {
      exportedCompanyIds.push(url.searchParams.get("company_ids"))
      return revoked
        ? route.fulfill({
            status: 403,
            json: { message: "Appointment revoked" },
          })
        : route.fulfill({
            contentType: "text/csv; charset=utf-8",
            body: "Company,Headcount\nSouth office,4\n",
          })
    }
    if (url.pathname === "/api/organizations/41/workforce-report") {
      if (revoked)
        return route.fulfill({
          status: 403,
          json: { message: "Appointment revoked" },
        })
      if (url.searchParams.get("date_from") === "2024-11-01")
        return route.fulfill({
          status: 400,
          json: { message: "Select a reporting period within 366 days." },
        })
      const ids = url.searchParams.get("company_ids")?.split(",").map(Number)
      const rows = companies
        .filter(({ id }) => !ids || ids.includes(id))
        .map((company) => ({
          ...company,
          legalName: company.name,
          canEnter: company.id === 17,
          ...metrics,
        }))
      return route.fulfill({
        json: {
          organization,
          period: {
            from: url.searchParams.get("date_from"),
            to: url.searchParams.get("date_to"),
          },
          generatedAt: "2026-12-30T13:00:00.000Z",
          availableCompanies: companies,
          rows,
          totals: Object.fromEntries(
            Object.entries(metrics).map(([key, value]) => [
              key,
              value * rows.length,
            ]),
          ),
        },
      })
    }
    return route.fulfill({ json: { data: [] } })
  })

  await page.goto("/dashboard/organizations/41/workforce")
  await page.getByRole("button", { name: /account menu/i }).click()
  await page.getByRole("menuitem", { name: "Example group" }).click()
  await page.getByRole("link", { name: "Workforce overview" }).click()
  await expect(
    page.getByRole("heading", { name: "Organization workforce", exact: true }),
  ).toBeVisible()
  const table = page.getByRole("table", { name: "Workforce by company" })
  await expect(
    page.getByRole("link", { name: "Company report schedules" }),
  ).toHaveAttribute("href", "/dashboard/operations/scheduled-reporting")
  await expect(table.getByText("North office", { exact: true })).toBeVisible()
  await expect(
    table.getByRole("link", { name: "Open North office dashboard" }),
  ).toHaveAttribute("href", "/dashboard")
  await expect(
    table.getByRole("button", { name: "Open South office dashboard" }),
  ).toHaveCount(0)
  await expect(
    table.getByRole("row", { name: /Selected companies total 8 2 0 64 62 4/ }),
  ).toBeVisible()

  await page.getByLabel("From", { exact: true }).fill("2024-11-01")
  await page.getByRole("button", { name: "Apply filters" }).click()
  await expect(
    page.getByText("Select a reporting period within 366 days."),
  ).toBeVisible()
  await expect(
    page.getByRole("form", { name: "Workforce report filters" }),
  ).toBeVisible()
  await page.getByLabel("From", { exact: true }).fill("2026-11-01")
  await page.getByLabel("Through", { exact: true }).fill("2026-11-30")
  await page.getByRole("button", { name: "Apply filters" }).click()
  await page
    .getByRole("button", { name: "Companies All authorized companies" })
    .click()
  await page.getByRole("menuitemcheckbox", { name: "North office" }).click()
  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: "Apply filters" }).click()
  await expect(table.getByText("North office", { exact: true })).toHaveCount(0)
  await expect(
    page.getByRole("link", { name: "Company report schedules" }),
  ).toHaveCount(0)
  await expect(
    table.getByRole("row", { name: /Selected companies total 4 1 0 32 31 2/ }),
  ).toBeVisible()
  await page.getByRole("button", { name: "Export", exact: true }).click()
  const download = page.waitForEvent("download")
  await page.getByRole("menuitem", { name: "CSV", exact: true }).click()
  expect((await download).suggestedFilename()).toBe(
    "workforce-41-2026-11-01-2026-11-30.csv",
  )
  expect(exportedCompanyIds).toEqual(["18"])

  revoked = true
  await page.getByRole("button", { name: "Export", exact: true }).click()
  await page.getByRole("menuitem", { name: "CSV", exact: true }).click()
  await expect(
    page.getByRole("alert").filter({ hasText: "Report access changed." }),
  ).toBeVisible()
  await expect(table).toHaveCount(0)
  await page.getByRole("button", { name: "Apply filters" }).click()
  await expect(
    page.getByRole("alert").filter({ hasText: "This report is unavailable" }),
  ).toBeVisible()
  await expect(table).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: "Export", exact: true }),
  ).toBeDisabled()
  await page.reload()
  await expect(
    page.getByRole("alert").filter({ hasText: "This report is unavailable" }),
  ).toBeVisible()
  await expect(
    page.getByRole("form", { name: "Workforce report filters" }),
  ).toHaveCount(0)
})
