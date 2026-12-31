import { expect, test } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

test("monitors two companies, uses a company template, and opens a review in the owning company", async ({
  page,
}) => {
  test.setTimeout(240_000)
  const user = await installDashboardFixture(
    page,
    "company",
    ["employees:read"],
    true,
    { preserveSwitchedSession: true }
  )
  const companies = [
    { id: 17, name: "North office", slug: "north-office", canEnter: true },
    { id: 18, name: "South office", slug: "south-office", canEnter: true },
  ]
  const areas = ["kpi", "recruitment", "training", "recognition"]
  const template = {
    id: 25,
    area: "training",
    code: "TEAM-INDUCTION",
    version: 1,
    title: "Group induction",
    content: "Review shared workplace guidance.",
    approval_reference: "GROUP-HR-7",
  }
  const local = {
    ...template,
    revision: 1,
    title_override: null,
    content_override: "Review local induction guidance.",
    approval_reference: "SOUTH-HR-7",
  }
  let selectedCompany = 17
  let adopted = false
  let access = true
  let requestedSearch = ""
  let submittedVersion = 0
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url())
    if (
      ["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(
        url.pathname
      )
    ) {
      const selected = { ...user, companyId: selectedCompany }
      return route.fulfill({ json: { ...selected, data: selected } })
    }
    if (url.pathname === "/api/auth/switch-company") {
      const body = route.request().postDataJSON()
      expect(body).toEqual({ company_id: 18 })
      selectedCompany = 18
      const selected = {
        ...user,
        companyId: selectedCompany,
        companyMembershipId: 34,
      }
      const payload = {
        ...selected,
        sub: selected.id,
        membershipId: 34,
        exp: Math.floor(Date.now() / 1000) + 3600,
      }
      return route.fulfill({
        json: {
          access_token: `eyJhbGciOiJub25lIn0.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.fixture`,
          refresh_token: "company-switch-fixture",
          company_id: 18,
          scope: "company",
          dashboard_type: "admin",
          user: selected,
        },
      })
    }
    if (url.pathname === "/api/organizations")
      return route.fulfill({
        json: [
          {
            id: 41,
            name: "Example group",
            canUseCentralHr: access,
            canManageAppointments: true,
          },
        ],
      })
    if (url.pathname === "/api/organizations/41/companies")
      return route.fulfill({ json: companies })
    if (
      url.pathname.startsWith("/api/organizations/41/central-hr") &&
      !access
    ) {
      return route.fulfill({
        status: 403,
        json: { message: "Organization access is required" },
      })
    }
    if (url.pathname === "/api/organizations/41/central-hr")
      return route.fulfill({
        json: {
          name: "Example group",
          companies,
          visibility: areas.map((area) => ({ area, companyIds: [17, 18] })),
          counts: areas.flatMap((area) =>
            companies.map(({ id }) => ({
              companyId: id,
              area,
              status: "active",
              count: id === 17 ? 2 : 4,
            }))
          ),
        },
      })
    if (url.pathname === "/api/organizations/41/central-hr/report") {
      expect(url.searchParams.get("area")).toBe("training")
      expect(url.searchParams.get("date_from")).toBe("2026-11-01")
      expect(url.searchParams.get("date_to")).toBe("2026-11-30")
      return route.fulfill({ json: { page: 1, hasMore: false, rows: [{
        id: 21, companyId: 17, company: "North office", title: "Staff induction", status: "SCHEDULED", createdOn: "2026-11-12",
      }] } })
    }
    if (url.pathname === "/api/organizations/41/central-hr/employees") {
      requestedSearch = url.searchParams.get("search") ?? ""
      const filteredCompany = Number(url.searchParams.get("company_id"))
      return route.fulfill({
        json: {
          page: 1,
          hasMore: false,
          rows: companies
            .filter(({ id }) => !filteredCompany || id === filteredCompany)
            .map(({ id }) => ({
              id,
              companyId: id,
              employeeNo: `EMP-${id}`,
              name: id === 17 ? "Casey North" : "Casey South",
              status: "active",
              department: "HR",
              position: "Officer",
              branch: null,
            })),
        },
      })
    }
    if (url.pathname === "/api/organizations/41/central-hr/templates") {
      return route.fulfill({
        json: {
          templates: [template],
          adoptions: adopted ? [local] : [],
          canAdopt: ["training"],
        },
      })
    }
    if (
      url.pathname === "/api/organizations/41/central-hr/companies/18/templates"
    ) {
      const body = route.request().postDataJSON()
      expect(body).toEqual({
        version_id: 25,
        revision: 0,
        approval_reference: "SOUTH-HR-7",
        content_override: "Review local induction guidance.",
      })
      submittedVersion = body.version_id
      adopted = true
      return route.fulfill({ json: { version_id: 25, revision: 1 } })
    }
    if (url.pathname === "/api/organizations/41/central-hr/approvals") {
      return route.fulfill({
        json: {
          page: 1,
          hasMore: false,
          rows: [
            {
              id: 80,
              companyId: 18,
              area: "leave",
              kind: "LEAVE_REQUEST",
              reference: "25",
              priority: "HIGH",
              dueAt: null,
            },
          ],
        },
      })
    }
    return route.fulfill({ json: { data: [] } })
  })

  await page.goto("/dashboard/organizations/41/central-hr")
  await page.getByRole("button", { name: /account menu/i }).click()
  await page.getByRole("menuitem", { name: "Example group" }).click()
  await page.getByRole("link", { name: "Central HR workspace" }).click()
  await expect(
    page.getByRole("heading", { name: "Central HR workspace" })
  ).toBeVisible()
  const kpis = page.getByRole("region", { name: "KPIs", exact: true })
  await expect(kpis.getByText("Active 6")).toBeVisible()
  await expect(
    page
      .getByRole("region", { name: "Training", exact: true })
      .getByText("Active 6")
  ).toBeVisible()

  await page.getByRole("button", { name: "Detailed reports" }).click()
  await page.getByLabel("Report area").selectOption("training")
  await page.getByLabel("Created from (UTC)").fill("2026-11-01")
  await page.getByLabel("Created through (UTC)").fill("2026-11-30")
  await page.getByRole("button", { name: "Run report" }).click()
  await expect(page.getByRole("row", { name: /North office.*Staff induction/ })).toBeVisible()

  await page.getByRole("button", { name: "Employee directory" }).click()
  await expect(page.getByRole("row", { name: /Casey North/ })).toBeVisible()
  await expect(page.getByRole("row", { name: /Casey South/ })).toBeVisible()
  await page.getByLabel("Company", { exact: true }).selectOption("18")
  await page.getByLabel("Employee name or number").fill("Casey")
  await page.getByRole("button", { name: "Search", exact: true }).click()
  await expect(page.getByRole("row", { name: /Casey South/ })).toBeVisible()
  await expect(page.getByRole("row", { name: /Casey North/ })).toHaveCount(0)
  await expect.poll(() => requestedSearch).toBe("Casey")

  await page.getByRole("button", { name: "Shared templates" }).click()
  await page.getByRole("button", { name: "Adopt for company" }).click()
  const drawer = page
    .getByRole("dialog")
    .filter({ hasText: "Company template" })
  await drawer
    .getByLabel("Company content override (optional)")
    .fill("Review local induction guidance.")
  await drawer.getByLabel("Company approval reference").fill("SOUTH-HR-7")
  await drawer.getByRole("button", { name: "Save company version" }).click()
  await expect(page.getByText("Company template saved.")).toBeVisible()
  await expect(
    page.getByText("Company override", { exact: true })
  ).toBeVisible()
  expect(submittedVersion).toBe(25)

  await page.getByRole("button", { name: "Approvals inbox" }).click()
  const review = page.getByRole("row", { name: /Leave.*South office/ })
  await review.getByRole("button", { name: "Open company review" }).click()
  await expect(page).toHaveURL(
    /\/dashboard\/me\/requests\/actions\?action_item=80$/,
    { timeout: 65_000 }
  )
  expect(selectedCompany).toBe(18)
  await expect(page.getByRole("heading", { name: "My requests" })).toBeVisible({
    timeout: 45_000,
  })
  await expect
    .poll(() =>
      page.evaluate(() => {
        const stored = window.localStorage.getItem("hrms.auth.session.v1")
        return stored ? JSON.parse(stored).user?.companyId : null
      })
    )
    .toBe(18)

  access = false
  await page.goto("/dashboard/organizations/41/central-hr")
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Organization access is required" })
  ).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Employee directory" })
  ).toHaveCount(0)
})

test("publishes an HR template version with its approval reference", async ({
  page,
}) => {
  const user = await installDashboardFixture(page, "company", [
    "dashboard:management",
  ])
  const template = {
    area: "training",
    code: "INDUCTION",
    title: "Induction checklist",
    content: "Review first-week tasks.",
    approval_reference: "GROUP-HR-8",
  }
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url())
    if (
      ["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(pathname)
    ) {
      return route.fulfill({ json: { ...user, data: user } })
    }
    if (pathname === "/api/organizations/41/hr-templates") {
      if (route.request().method() === "GET") return route.fulfill({ json: [] })
      expect(route.request().postDataJSON()).toEqual(template)
      return route.fulfill({
        status: 201,
        json: { ...template, id: 28, version: 1 },
      })
    }
    return route.fulfill({ json: { data: [] } })
  })

  await page.goto("/dashboard/organizations/41/manage/templates")
  await page.getByRole("combobox", { name: "Area" }).selectOption("training")
  await page.getByLabel("Template code").fill("INDUCTION")
  await page.getByLabel("Title", { exact: true }).fill("Induction checklist")
  await page.getByLabel("Template content").fill("Review first-week tasks.")
  await page.getByLabel("Organization approval reference").fill("GROUP-HR-8")
  await page
    .getByRole("button", { name: "Publish version", exact: true })
    .click()
  await expect(page.getByText("INDUCTION version 1 published.")).toBeVisible()
  await expect(page.getByText(/Induction checklist.*Version 1/)).toBeVisible()
})
