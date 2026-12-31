import { expect, test } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

test("manages the organization from the directory and handles a revoked admin appointment", async ({
  page,
}) => {
  const user = await installDashboardFixture(page, "company", [
    "dashboard:management",
  ])
  let authorized = true
  let profile = {
    id: 41,
    name: "Example group",
    slug: "example-group",
    status: "active",
    version: "version-1",
    legal_name: "",
    registration_number: "",
    address: "",
    contact_phone: "",
    contact_email: "",
    workforce_reporting_enabled: false,
  }
  const companies = [
    { id: 17, name: "North office", slug: "north-office", canEnter: true },
    { id: 18, name: "South office", slug: "south-office", canEnter: false },
  ]
  const candidate = {
    id: 71,
    name: "Jordan Example",
    email: "jordan@example.test",
  }
  const appointment = {
    id: 50,
    user_id: candidate.id,
    user_name: candidate.name,
    role: "CENTRAL_HR",
    all_companies: false,
    company_ids: [18],
    valid_from: "2026-01-01",
    valid_to: null,
    revoked_at: null,
  }
  let granted = false
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url())
    const method = route.request().method()
    if (
      ["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(
        url.pathname
      )
    ) {
      return route.fulfill({ json: { ...user, data: user } })
    }
    if (url.pathname === "/api/organizations") {
      return route.fulfill({
        json: [
          {
            id: profile.id,
            name: profile.name,
            canManageAppointments: authorized,
          },
        ],
      })
    }
    if (
      url.pathname === "/api/organizations/41/companies" &&
      method === "GET"
    ) {
      return route.fulfill({ json: companies })
    }
    if (
      url.pathname.startsWith("/api/organizations/") &&
      (!authorized || url.pathname.startsWith("/api/organizations/42/"))
    ) {
      return route.fulfill({
        status: 403,
        json: { message: "Organization access is required" },
      })
    }
    if (url.pathname === "/api/organizations/41/profile") {
      if (method === "PATCH") {
        const body = route.request().postDataJSON()
        expect(body).toEqual({
          version: "version-1",
          name: "Example group updated",
          legal_name: "Example Group Ltd",
          address: "",
          contact_phone: "",
          contact_email: "",
          registration_number: "",
        })
        profile = { ...profile, ...body, version: "version-2" }
      }
      return route.fulfill({ json: profile })
    }
    if (url.pathname === "/api/organizations/41/workforce-settings" && method === "PATCH") {
      expect(route.request().postDataJSON()).toEqual({ version: "version-2", enabled: true, reason: "Pilot approval" })
      profile = { ...profile, workforce_reporting_enabled: true, version: "version-3" }
      return route.fulfill({ json: profile })
    }
    if (url.pathname === "/api/organizations/41/companies") {
      expect(route.request().postDataJSON()).toMatchObject({
        company_name: "New employer",
        admin_email: "local@example.test",
      })
      const added = {
        id: 19,
        name: "New employer",
        slug: "new-employer",
        canEnter: false,
      }
      companies.push(added)
      return route.fulfill({ status: 201, json: added })
    }
    if (url.pathname === "/api/organizations/41/appointment-candidates") {
      expect(url.searchParams.get("search")).toBe("Jordan")
      return route.fulfill({ json: [candidate] })
    }
    if (url.pathname === "/api/organizations/41/appointments") {
      if (method === "GET")
        return route.fulfill({ json: granted ? [appointment] : [] })
      expect(route.request().postDataJSON()).toEqual({
        user_id: 71,
        role: "CENTRAL_HR",
        all_companies: false,
        company_ids: [18],
        reason: "Approved pilot access",
      })
      granted = true
      return route.fulfill({ status: 201, json: appointment })
    }
    if (url.pathname === "/api/organizations/41/appointments/50/revoke") {
      expect(route.request().postDataJSON()).toEqual({ reason: "End of pilot" })
      return route.fulfill({
        status: 201,
        json: { id: 50, revoked_at: "2026-12-31T12:00:00.000Z" },
      })
    }
    return route.fulfill({ json: { data: [] } })
  })

  await page.goto("/dashboard/organizations/41/manage")
  await page.getByRole("button", { name: /account menu/i }).click()
  await page.getByRole("menuitem", { name: "Example group" }).click()
  await page.getByRole("link", { name: "Manage organization" }).click()
  await expect(
    page.getByRole("heading", { name: "Example group", exact: true })
  ).toBeVisible()
  await expect(
    page.getByRole("row", { name: /South office.*No membership/ })
  ).toBeVisible()

  await page
    .getByLabel("Organization name", { exact: true })
    .fill("Example group updated")
  await page.getByLabel("Legal name", { exact: true }).fill("Example Group Ltd")
  await page.getByRole("button", { name: "Save profile" }).click()
  await expect(
    page.getByRole("heading", { name: "Example group updated" })
  ).toBeVisible()
  await page.getByLabel("Approval reference or reason").fill("Pilot approval")
  await page.getByRole("button", { name: "Enable workforce reporting" }).click()
  await expect(page.getByRole("button", { name: "Pause workforce reporting" })).toBeVisible()

  await page.getByRole("button", { name: "Add company" }).click()
  const companyForm = page.getByRole("dialog", { name: "Add company" })
  await companyForm
    .getByLabel("Company name", { exact: true })
    .fill("New employer")
  await companyForm.getByLabel("Administrator first name").fill("Local")
  await companyForm.getByLabel("Administrator last name").fill("Admin")
  await companyForm.getByLabel("Administrator email").fill("local@example.test")
  await companyForm.getByLabel("Administrator phone").fill("+255700000001")
  await companyForm.getByLabel("Initial password").fill("FixtureOnly!9")
  await companyForm.getByRole("button", { name: "Create company" }).click()
  await expect(
    page.getByRole("row", { name: /New employer.*No membership/ })
  ).toBeVisible()

  await page.getByRole("button", { name: "Appoint Central HR" }).click()
  const grantForm = page.getByRole("dialog", { name: "Appoint Central HR" })
  await grantForm.getByLabel("Find a company member").fill("Jordan")
  await grantForm.getByRole("button", { name: "Search" }).click()
  await grantForm.getByRole("radio", { name: /Jordan Example/ }).check()
  await grantForm.getByRole("checkbox", { name: "South office" }).check()
  await grantForm
    .getByLabel("Reason for appointment")
    .fill("Approved pilot access")
  await grantForm.getByRole("button", { name: "Grant appointment" }).click()
  const appointmentRow = page.getByRole("row", {
    name: /Jordan Example.*South office/,
  })
  await expect(appointmentRow).toBeVisible()

  await appointmentRow.getByRole("button", { name: "Revoke" }).click()
  const revokeForm = page.getByRole("dialog", {
    name: "Revoke Central HR appointment",
  })
  await revokeForm.getByLabel("Reason for revocation").fill("End of pilot")
  await revokeForm.getByRole("button", { name: "Revoke appointment" }).click()
  await expect(
    appointmentRow.getByText("Revoked", { exact: true })
  ).toBeVisible()

  authorized = false
  const accessError = page
    .getByRole("alert")
    .filter({ hasText: "Organization access is required" })
  await page.getByRole("button", { name: "Save profile" }).click()
  await expect(accessError).toBeVisible()
  await expect(
    page.getByRole("heading", { name: "Organization profile" })
  ).toHaveCount(0)
  await page.goto("/dashboard/organizations/42/manage")
  await expect(accessError).toBeVisible()
  await expect(page.getByRole("button", { name: "Add company" })).toHaveCount(0)
  await page.getByRole("button", { name: /account menu/i }).click()
  await page.getByRole("menuitem", { name: "Example group updated" }).click()
  const directory = page.getByRole("dialog", { name: "Example group updated" })
  await expect(directory).toBeVisible()
  await expect(
    directory.getByRole("link", { name: "Manage organization" })
  ).toHaveCount(0)
})
