import { expect, test } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

test("group HR filters the development dashboard and adopts a shared template", async ({ page }) => {
  const actor = await installDashboardFixture(page, "company", ["kpi:administer", "kpi:read", "kpi_reports:export", "data_scope:company"])
  let adopted = false
  await page.route("**/api/**", async route => {
    const { pathname, searchParams } = new URL(route.request().url())
    if (["/api/auth/session", "/api/auth/me", "/api/users/me"].includes(pathname)) return route.fulfill({ json: { ...actor, data: actor } })
    const companies = [{ companyId: 8, companyName: "Dar Services" }, { companyId: 9, companyName: "Arusha Operations" }]
    if (pathname === "/api/hr/development/scope") return route.fulfill({ json: companies })
    if (pathname === "/api/hr/development/overview") return route.fulfill({ json: {
      companies: companies.filter(company => !searchParams.has("companyId") || String(company.companyId) === searchParams.get("companyId"))
        .map(company => ({ ...company, sections: [{ title: "KPI overview", columns: ["Measure", "Value"], rows: [{ Measure: "Assigned", Value: 12 }] }] })),
    } })
    if (pathname === "/api/hr/development/templates") return route.fulfill({ json: { sources: [], destinations: [], templates: [{
      id: 27, name: "Service quality response", code: "GROUP-SERVICE", version: 1, kind: "KPI", sourceCompany: "Arusha Operations",
      adoptedCode: adopted ? "LOCAL-SERVICE" : null, withdrawnAt: null, canWithdraw: false,
    }] } })
    if (pathname === "/api/hr/development/templates/27/adoptions") {
      expect(route.request().postDataJSON()).toMatchObject({ code: "LOCAL-SERVICE" })
      adopted = true
      return route.fulfill({ status: 201, json: { code: "LOCAL-SERVICE", templateId: 31 } })
    }
    return route.fulfill({ json: [] })
  })
  await page.goto("/dashboard/development", { waitUntil: "commit", timeout: 90_000 })
  await expect(page.getByRole("heading", { name: "Dar Services" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Arusha Operations" })).toBeVisible()
  await page.getByRole("combobox", { name: "Company" }).selectOption("8")
  await page.getByRole("button", { name: "Apply filters" }).click()
  await expect(page.getByRole("heading", { name: "Arusha Operations" })).toHaveCount(0)
  await page.getByRole("button", { name: "Group templates" }).click()
  await page.getByRole("button", { name: "Adopt as local draft" }).click()
  await page.getByLabel("Local template code").fill("LOCAL-SERVICE")
  await page.getByRole("button", { name: "Create draft" }).click()
  await expect(page.getByText(/Adopted as LOCAL-SERVICE/)).toBeVisible()
})

test("group HR opens the dashboard and published templates from PostgreSQL", { tag: "@live-fixture" }, async ({ page }) => {
  const email = process.env.HRMS_LIVE_GROUP_HR_EMAIL
  const password = process.env.HRMS_LIVE_PERFORMANCE_PASSWORD
  test.skip(!email || !password, "Requires the disposable development database and API.")
  await page.goto("/login?next=/dashboard/development", { waitUntil: "commit", timeout: 90_000 })
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(email!, { timeout: 90_000 })
  await page.getByPlaceholder("Enter password", { exact: true }).fill(password!)
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await page.waitForURL(url => url.pathname.startsWith("/dashboard/"), { timeout: 90_000 })
  if (new URL(page.url()).pathname !== "/dashboard/development") await page.goto("/dashboard/development", { waitUntil: "commit" })
  await expect(page.getByRole("heading", { name: "Performance tz", exact: true })).toBeVisible({ timeout: 90_000 })
  await expect(page.getByRole("heading", { name: "Performance other", exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Group templates" }).click()
  await expect(page.getByRole("heading", { name: "Service quality response", exact: true }).first()).toBeVisible()
  await expect(page.getByRole("heading", { name: "Branch performance appraisal", exact: true })).toBeVisible()
})

test("training manager reviews a gap recommendation and previews the hours report", async ({ page }) => {
  const actor = await installDashboardFixture(page, "company", ["training:manage", "training:export"])
  let status = "GAP_REVIEW"
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url())
    if (["/api/auth/session", "/api/auth/me", "/api/users/me"].includes(url.pathname)) {
      return route.fulfill({ json: { ...actor, data: actor } })
    }
    if (url.pathname === "/api/hr/training/configuration") {
      return route.fulfill({ json: { programs: [], providers: [], budgets: [] } })
    }
    if (url.pathname === "/api/hr/training/calendar") return route.fulfill({ json: {
      rows: [], hasNext: url.searchParams.get("page") === "1",
    } })
    if (url.pathname === "/api/hr/training/needs") {
      return route.fulfill({ json: [{
        employeeId: 18, employeeName: "Asha Mushi", programId: 27, program: "Customer service clinic",
        sourceKey: "48:COMPETENCY:SERVICE", sourceType: "COMPETENCY", sourceCode: "SERVICE", status,
      }] })
    }
    if (url.pathname === "/api/hr/training/needs/decisions") {
      expect(route.request().postDataJSON()).toMatchObject({
        employeeId: 18, programId: 27, sourceKey: "48:COMPETENCY:SERVICE", decision: "APPROVED",
        reason: "Schedule focused service coaching.",
      })
      status = "APPROVED"
      return route.fulfill({ status: 201, json: { status } })
    }
    if (url.pathname === "/api/hr/training/report/json") {
      expect(url.searchParams.get("report")).toBe("hours")
      return route.fulfill({ json: {
        title: "Verified training hours", summary: ["1 employee with verified training time"], limitations: [],
        sections: [{ title: "Training hours by employee", columns: ["Employee", "Hours"], rows: [{ Employee: "Asha Mushi", Hours: 3 }] }],
      } })
    }
    return route.fulfill({ json: [] })
  })
  await page.goto("/dashboard/training", { waitUntil: "commit", timeout: 90000 })
  await page.getByRole("button", { name: "Next page" }).click()
  await expect(page.getByText("Page 2", { exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Next page" })).toBeDisabled()
  await page.getByText("Training needs and certificate renewals").click()
  await page.getByRole("button", { name: "Review recommendation" }).click()
  await page.getByRole("combobox", { name: "Decision" }).click()
  await page.getByRole("option", { name: "Approve recommendation" }).click()
  await page.getByLabel("Review reason").fill("Schedule focused service coaching.")
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expect(page.getByText(/Customer service clinic · approved/)).toBeVisible()
  await page.getByText("Management reports", { exact: true }).click()
  await page.getByLabel("Report", { exact: true }).selectOption("hours")
  await page.getByRole("button", { name: "Preview report" }).click()
  await expect(page.getByRole("table", { name: "Training hours by employee" }).getByRole("cell", { name: "3", exact: true })).toBeVisible()
})

test("training manager previews verified hours from PostgreSQL", { tag: "@live-fixture" }, async ({ page }) => {
  const email = process.env.HRMS_LIVE_TRAINING_MANAGER_EMAIL
  const password = process.env.HRMS_LIVE_PERFORMANCE_PASSWORD
  test.skip(!email || !password, "Requires the disposable development fixture and running API.")
  await page.goto("/login?next=/dashboard/training", { waitUntil: "commit", timeout: 90000 })
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(email!, { timeout: 90000 })
  await page.getByPlaceholder("Enter password", { exact: true }).fill(password!)
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await page.waitForURL((url) => url.pathname.startsWith("/dashboard/"), { timeout: 90000 })
  if (new URL(page.url()).pathname !== "/dashboard/training") {
    await page.goto("/dashboard/training", { waitUntil: "commit", timeout: 90000 })
  }
  await expect(page.getByRole("heading", { name: "Training and development" })).toBeVisible({ timeout: 90000 })
  const date = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10)
  await page.getByLabel("Calendar date").fill(date)
  await page.getByText("Management reports", { exact: true }).click()
  await page.getByLabel("Report", { exact: true }).selectOption("hours")
  await page.getByRole("button", { name: "Preview report" }).click()
  const employee = page.getByRole("row").filter({ hasText: "learner Test" })
  await expect(employee.getByRole("cell", { name: "3", exact: true })).toBeVisible()
})

test("employee signs in and views the training certificate and recognition from PostgreSQL", { tag: "@live-fixture" }, async ({ page }) => {
  const email = process.env.HRMS_LIVE_PERFORMANCE_EMAIL
  const password = process.env.HRMS_LIVE_PERFORMANCE_PASSWORD
  test.skip(!email || !password, "Requires the local PostgreSQL performance fixture and backend.")
  await page.goto("/login?next=/dashboard/me/training", { waitUntil: "commit", timeout: 90000 })
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(email!, { timeout: 90000 })
  await page.getByPlaceholder("Enter password", { exact: true }).fill(password!)
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await page.waitForURL((url) => url.pathname.startsWith("/dashboard/"), { timeout: 90000 })
  if (new URL(page.url()).pathname !== "/dashboard/me/training") {
    await page.goto("/dashboard/me/training", { waitUntil: "commit", timeout: 90000 })
  }
  await expect(page.getByRole("heading", { name: "My training" })).toBeVisible({ timeout: 90000 })
  const recentTraining = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10)
  await page.getByLabel("Calendar date").fill(recentTraining)
  await expect(page.getByRole("heading", { name: "Safe workplace orientation" })).toBeVisible()
  const [certificate] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /^Certificate/ }).click(),
  ])
  expect(certificate.suggestedFilename()).toMatch(/^TRN-\d+\.pdf$/)
  await page.goto("/dashboard/me/engagement", { waitUntil: "commit", timeout: 90000 })
  await expect(page.getByText("Customer service recognition", { exact: true })).toBeVisible({ timeout: 90000 })
  await page.goto("/dashboard/me/development", { waitUntil: "commit", timeout: 90000 })
  await expect(page.getByRole("heading", { name: "My development" })).toBeVisible({ timeout: 90000 })
  await expect(page.getByRole("link", { name: "Recognition, awards and rewards" })).toBeVisible()
  await expect(page.getByText(/\d+ visible engagement records/)).toBeVisible()
})

test("employee requests training from the calendar at mobile width", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const actor = await installDashboardFixture(page, "employee", [
    "training:own",
    "engagement:own",
  ])
  const year = new Date().getUTCFullYear() + 1
  const date = `${year}-02-08`
  let requested = false
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url())
    if (
      ["/api/auth/session", "/api/auth/me", "/api/users/me"].includes(
        url.pathname,
      )
    ) {
      return route.fulfill({ json: { ...actor, data: actor } })
    }
    if (url.pathname === "/api/hr/training/sessions/51/request") {
      requested = true
      return route.fulfill({
        status: 201,
        json: [{ id: 7, status: "REQUESTED" }],
      })
    }
    if (url.pathname === "/api/hr/training/my-calendar") {
      return route.fulfill({
        json: url.searchParams.get("from")?.startsWith(String(year))
          ? [
              {
                id: 51,
                status: "SCHEDULED",
                version: 1,
                startsAt: `${date}T09:00:00+03:00`,
                endsAt: `${date}T12:00:00+03:00`,
                venue: "Arusha Learning Centre",
                trainer: "Asha Mushi",
                program: { id: 5, title: "Customer service coaching" },
                participants: requested
                  ? [
                      {
                        id: 7,
                        employeeName: "Neema Mushi",
                        status: "REQUESTED",
                        version: 1,
                        certificates: [],
                      },
                    ]
                  : [],
              },
            ]
          : [],
      })
    }
    return route.fulfill({ json: [] })
  })
  await page.goto("/dashboard/me/training", {
    waitUntil: "commit",
    timeout: 90000,
  })
  await expect(page.getByRole("heading", { name: "My training" })).toBeVisible({
    timeout: 90000,
  })
  await page.getByLabel("Calendar date").fill(date)
  await expect(
    page.getByRole("heading", { name: "Customer service coaching" }),
  ).toBeVisible()
  await page.getByRole("button", { name: "Week", exact: true }).click()
  await expect(page.getByLabel("Week calendar")).toBeVisible()
  await page.getByRole("button", { name: "Request a place" }).click()
  await expect(page.getByText("Neema Mushi · requested")).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Request a place" }),
  ).toHaveCount(0)
})

test("employee sees recognition released to them and acknowledges it", async ({
  page,
}) => {
  const actor = await installDashboardFixture(page, "employee", [
    "engagement:own",
  ])
  let acknowledgedAt: string | undefined
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    if (["/api/auth/session", "/api/auth/me", "/api/users/me"].includes(path))
      return route.fulfill({ json: { ...actor, data: actor } })
    if (path === "/api/hr/engagement/cases/14/decisions") {
      expect(route.request().postDataJSON()).toMatchObject({
        action: "ACKNOWLEDGE",
        version: 4,
      })
      acknowledgedAt = new Date().toISOString()
      return route.fulfill({ status: 201, json: { id: 14, acknowledgedAt } })
    }
    if (path === "/api/hr/engagement/my-cases")
      return route.fulfill({
        json: {
          page: 1,
          total: 1,
          viewer: { employeeId: 23, companyMembershipId: 9 },
          rows: [
            {
              id: 14,
              status: "PUBLISHED",
              kind: "RECOGNITION",
              version: 4,
              title: "Excellent customer service",
              effectiveDate: "2026-12-11",
              recipients: [
                { employeeId: 23, employeeName: "Neema Mushi", acknowledgedAt },
              ],
            },
          ],
        },
      })
    return route.fulfill({ json: [] })
  })
  await page.goto("/dashboard/me/engagement", {
    waitUntil: "commit",
    timeout: 90000,
  })
  await expect(page.getByText("Excellent customer service")).toBeVisible({
    timeout: 90000,
  })
  await page.getByRole("button", { name: "Acknowledge" }).click()
  await expect(page.getByRole("button", { name: "Acknowledge" })).toHaveCount(0)
})
