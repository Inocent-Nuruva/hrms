import { expect, test, type Page } from "@playwright/test"
import { DASHBOARD_AUTH_COOKIE } from "../src/lib/dashboard-permissions"

// Self-service profile (/dashboard/me/profile) against a mocked API: every tab
// renders, the page never scrolls sideways, and records waiting for HR are
// locked. Screenshots go to test-results/self-profile-*.png.

test.use({ video: "off" })

const permissions = ["data_scope:self", "employees:read", "notifications:read"]
const user = {
  id: 90,
  email: "asha@example.test",
  first_name: "Asha",
  last_name: "Mushi",
  fullName: "Asha Mushi",
  roles: ["EMPLOYEE"],
  permissions,
  scope: "company",
  companyId: 10,
  company_id: 10,
  dashboardType: "employee",
  accessContextResolved: true,
}

const employee = {
  id: 15,
  company_id: 10,
  company_user_id: 90,
  user_id: 90,
  employee_no: "ALL-0015",
  first_name: "Asha",
  last_name: "Mushi",
  gender: "female",
  date_of_birth: "1993-04-12",
  marital_status: "single",
  nationality: "Tanzanian",
  employment_status: "active",
  employment_type: "permanent",
  hire_date: "2024-02-01",
  probation_end_date: "2024-08-01",
  company: { name: "Alliance Ltd" },
  primary_branch: { name: "Dar es Salaam HQ" },
  primary_department: { name: "Finance" },
  primary_position: { name: "Senior Accountant" },
  manager: { first_name: "John", last_name: "Kweka" },
  company_user: { id: 90, user_id: 90, user: { id: 90, email: "asha@example.test", first_name: "Asha", last_name: "Mushi" } },
  contacts: [{ id: 3, contact_type: "personal", phone_number: "+255 700 000 001", email: "asha.personal@example.test", is_primary: true }],
  addresses: [],
  relatives: [{ id: 8, full_name: "Neema Mushi", relationship: "sister", phone: "+255 700 000 002" }],
  identifications: [
    { id: 21, identification_type: "national_id", identification_number: "19930412-00001-00001-12", expiry_date: "2026-12-10" },
    { id: 22, identification_type: "tax_id", identification_number: "TIN-123-456-789" },
  ],
  bank_accounts: [{ id: 30, bank_name: "CRDB Bank", account_name: "Asha Mushi", account_number: "****4321", account_currency: "TZS", is_primary: true, verification_status: "verified" }],
  academic_qualifications: [{ id: 41, degree_or_certificate: "BCom Accounting", institution_name: "University of Dar es Salaam", field_of_study: "Accounting", end_date: "2016-11-30" }],
  professional_qualifications: [{ id: 42, programme_name: "CPA (T)", issuing_organization: "NBAA", issue_date: "2019-06-01" }],
  experience_details: [],
  documents: [],
  position_assignments: [{ id: 5, position: { name: "Senior Accountant" }, status: "active", is_primary: true, start_date: "2024-02-01" }],
  departments: [{ id: 6, is_primary: true, department: { name: "Finance", code: "FIN", branch: { name: "Dar es Salaam HQ" } } }],
}

const changes = [
  { id: 1, record_type: "relative", record_label: "Next of kin", record_id: 8, action: "UPDATE", status: "PENDING_HR", requested_values: { phone: "+255 700 000 009" }, before: { phone: "+255 700 000 002" }, created_at: "2026-11-29T09:00:00Z" },
  { id: 2, record_type: "address", record_label: "Address", record_id: null, action: "CREATE", status: "PENDING_HR", requested_values: { city: "Arusha" }, created_at: "2026-11-29T10:00:00Z" },
]

const profileRequests = [
  { id: 70, reference_number: "PCR-0070", request_type: "PERSONAL_INFORMATION", status: "REJECTED", rejection_reason: "Name does not match your national ID.", created_at: "2026-11-20T08:00:00Z" },
]

async function signIn(page: Page) {
  const token = `${Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url")}.${Buffer.from(JSON.stringify({ sub: 90, scope: "company", userType: "COMPANY_USER", companyId: 10, companyMembershipId: 90, roles: user.roles, permissions, exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url")}.fixture`
  await page.context().addCookies([{ name: DASHBOARD_AUTH_COOKIE, value: "1", url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000" }])
  await page.addInitScript(({ token, user, permissions }) => {
    localStorage.setItem("ess.auth.tokens", JSON.stringify({ accessToken: token, refreshToken: "fixture" }))
    localStorage.setItem("ess.auth.user", JSON.stringify(user))
    localStorage.setItem("hrms.admin.accessToken", token)
    sessionStorage.setItem("hrms.dashboard.actorPermissions", JSON.stringify(permissions))
    sessionStorage.setItem("hrms.dashboard.accessMode", "employee")
    sessionStorage.setItem("hrms.dashboard.actorRoles", JSON.stringify(["EMPLOYEE"]))
    sessionStorage.setItem("hrms.dashboard.scope", "company")
  }, { token, user, permissions })
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.includes("auth/me")) return route.fulfill({ json: { ...user, dashboard_type: "employee" } })
    if (path.endsWith("/api/users/me")) return route.fulfill({ json: { ...user, employee } })
    if (path.endsWith("/api/employees/me")) return route.fulfill({ json: employee })
    if (path.endsWith("/api/me/profile-records/changes")) return route.fulfill({ json: changes })
    if (path.includes("/api/me/profile-update-requests")) {
      return route.fulfill({ json: { data: profileRequests, meta: { page: 1, limit: 20, total: 1 } } })
    }
    return route.fulfill({ json: { data: [] } })
  })
}

async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow, "page scrolls sideways").toBeLessThanOrEqual(1)
}

const viewports = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "tablet", width: 820, height: 1180 },
  { name: "phone", width: 390, height: 844 },
]

for (const viewport of viewports) {
  test(`self profile tabs render without sideways scroll (${viewport.name})`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height })
    await signIn(page)
    await page.goto("/dashboard/me/profile", { waitUntil: "domcontentloaded", timeout: 120_000 })
    await expect(page.getByRole("heading", { name: "Asha Mushi" })).toBeVisible({ timeout: 60_000 })
    await expect(page.getByText("Profile completeness")).toBeVisible()
    await expectNoSidewaysScroll(page)
    await page.screenshot({ path: `test-results/self-profile-${viewport.name}-overview.png`, fullPage: true })

    for (const tab of ["Personal", "Employment", "Qualifications", "Financial", "Documents", "Requests"]) {
      await page.getByRole("tab", { name: new RegExp(`^${tab}`) }).click()
      await expect(page).toHaveURL(new RegExp(`tab=${tab.toLowerCase()}`))
      await page.waitForTimeout(300)
      await expectNoSidewaysScroll(page)
      await page.screenshot({ path: `test-results/self-profile-${viewport.name}-${tab.toLowerCase()}.png`, fullPage: true })
    }
  })
}

test("records waiting for HR are locked and old links still land on the right tab", async ({ page }) => {
  await signIn(page)
  await page.goto("/dashboard/me/profile?tab=personal", { waitUntil: "domcontentloaded", timeout: 120_000 })
  await expect(page.getByText("Neema Mushi")).toBeVisible({ timeout: 60_000 })
  await expect(page.getByText("Awaiting HR").first()).toBeVisible()
  await expect(page.getByRole("button", { name: "Edit Next of kin / relative" })).toHaveCount(0)
  await expect(page.getByText(/1 new address record is waiting for HR approval/)).toBeVisible()

  await page.goto("/dashboard/me/profile?tab=records&section=bank_accounts", { waitUntil: "domcontentloaded" })
  await expect(page.getByText("CRDB Bank")).toBeVisible({ timeout: 60_000 })
  await expect(page.getByText("TIN-123-456-789")).toBeVisible()

  await page.goto("/dashboard/me/profile?tab=requests", { waitUntil: "domcontentloaded" })
  await expect(page.getByText("Name does not match your national ID.")).toBeVisible({ timeout: 60_000 })
})
