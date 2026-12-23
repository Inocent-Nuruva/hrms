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

async function signIn(page: Page, { pendingContact = true, hr = false }: { pendingContact?: boolean; hr?: boolean } = {}) {
  let familyChanges = pendingContact ? [changes[0]] : []
  const sessionUser = hr ? {
    ...user,
    dashboardType: "admin",
    roles: ["HR_ADMIN"],
    permissions: [...permissions, "data_scope:company", "employees:update", "employee_family_contacts:read", "employee_family_contacts:update"],
  } : user
  const token = `${Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url")}.${Buffer.from(JSON.stringify({ sub: 90, scope: "company", userType: "COMPANY_USER", companyId: 10, companyMembershipId: 90, roles: sessionUser.roles, permissions: sessionUser.permissions, exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url")}.fixture`
  await page.context().addCookies([{ name: DASHBOARD_AUTH_COOKIE, value: "1", url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000" }])
  await page.addInitScript(({ token, user, permissions }) => {
    localStorage.setItem("ess.auth.tokens", JSON.stringify({ accessToken: token, refreshToken: "fixture" }))
    localStorage.setItem("ess.auth.user", JSON.stringify(user))
    localStorage.setItem("hrms.admin.accessToken", token)
    sessionStorage.setItem("hrms.dashboard.actorPermissions", JSON.stringify(permissions))
    sessionStorage.setItem("hrms.dashboard.accessMode", user.dashboardType)
    sessionStorage.setItem("hrms.dashboard.actorRoles", JSON.stringify(user.roles))
    sessionStorage.setItem("hrms.dashboard.scope", "company")
  }, { token, user: sessionUser, permissions: sessionUser.permissions })
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.includes("auth/me")) return route.fulfill({ json: { ...sessionUser, dashboard_type: sessionUser.dashboardType } })
    if (path.endsWith("/api/users/me")) return route.fulfill({ json: { ...sessionUser, employee } })
    if (path.endsWith("/api/employees/me")) return route.fulfill({ json: employee })
    if (hr && path.endsWith(`/api/employees/by-number/${encodeURIComponent(employee.employee_no)}`)) return route.fulfill({ json: employee })
    if (path.endsWith("/api/me/profile-records/changes")) return route.fulfill({ json: changes })
    if (path.endsWith("/api/me/family-contacts/8") && route.request().method() === "PATCH") {
      const body = route.request().postDataJSON()
      expect(body.designations).toEqual(["relative", "next_of_kin"])
      expect(body.is_primary_next_of_kin).toBe(true)
      familyChanges = [{ ...changes[0], requested_values: body }]
      return route.fulfill({ json: { status: "PENDING_HR" } })
    }
    if (path.endsWith("/family-contacts")) {
      return route.fulfill({ json: {
        contacts: [{ ...employee.relatives[0], designations: ["relative"], revision: "1" }],
        policy: { require_hr_approval: true, require_primary_next_of_kin: true, allow_multiple_designations: true, allow_address: true,
          address_required_for: [], national_id_required_for: [], documents_required_for: [] },
        requirements: { complete: false, missing: { next_of_kin: { label: "next of kin", count: 1 } } },
        capabilities: { create: true, update: true, remove: true, next_of_kin: true, emergency_contact: true, history: true },
        changes: familyChanges,
      } })
    }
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

    const sections = {
      Personal: "Family & Contacts",
      Employment: "Work schedule",
      Qualifications: "Experience Details",
      Financial: "Bank Accounts",
      Documents: null,
      Requests: "Record change history",
    }
    for (const [tab, section] of Object.entries(sections)) {
      await page.getByRole("tab", { name: new RegExp(`^${tab}`) }).click()
      await expect(page).toHaveURL(new RegExp(`tab=${tab.toLowerCase()}`))
      if (section) {
        const sectionTab = page.getByRole("tablist", { name: `${tab} records` }).getByRole("tab", { name: new RegExp(`^${section}`) })
        await sectionTab.click()
        await expect(sectionTab).toHaveAttribute("aria-selected", "true")
        await expect(page.locator("#self-profile-records-panel")).toBeVisible()
      }
      await expectNoSidewaysScroll(page)
      await page.screenshot({ path: `test-results/self-profile-${viewport.name}-${tab.toLowerCase()}.png`, fullPage: true })
    }
  })
}

test("records waiting for HR are locked and old links still land on the right tab", async ({ page }) => {
  await signIn(page)
  await page.goto("/dashboard/me/profile?tab=records&section=relatives", { waitUntil: "domcontentloaded", timeout: 120_000 })
  await expect(page.getByText("Neema Mushi")).toBeVisible({ timeout: 60_000 })
  await expect(page.getByText("Awaiting HR").first()).toBeVisible()
  await expect(page.getByRole("button", { name: "Edit Next of kin / relative" })).toHaveCount(0)
  const familyTab = page.getByRole("tablist", { name: "Personal records" }).getByRole("tab", { name: /^Family & Contacts/ })
  await expect(familyTab).toHaveAttribute("aria-selected", "true")
  await familyTab.press("ArrowLeft")
  await expect(page).toHaveURL(/tab=personal&section=addresses/)
  await expect(page.getByText(/1 new address record is waiting for HR approval/)).toBeVisible()
  await expect(page.getByText("Neema Mushi")).toHaveCount(0)
  await page.goBack()
  await expect(familyTab).toHaveAttribute("aria-selected", "true")

  await page.goto("/dashboard/me/profile?tab=records&section=bank_accounts", { waitUntil: "domcontentloaded" })
  await expect(page.getByText("CRDB Bank")).toBeVisible({ timeout: 60_000 })
  await page.getByRole("tablist", { name: "Financial records" }).getByRole("tab", { name: /^Tax and social security/ }).click()
  await expect(page.getByText("TIN-123-456-789")).toBeVisible()
  await expect(page.getByText("CRDB Bank")).toHaveCount(0)

  await page.goto("/dashboard/me/profile?tab=requests", { waitUntil: "domcontentloaded" })
  await expect(page.getByText("Name does not match your national ID.")).toBeVisible({ timeout: 60_000 })
})

test("assigns next of kin to an existing relative and displays the pending change", async ({ page }) => {
  await signIn(page, { pendingContact: false })
  await page.goto("/dashboard/me/profile?tab=personal&section=family-contacts", { waitUntil: "domcontentloaded" })
  const family = page.getByRole("region", { name: "Family & Contacts" })
  await expect(family.getByText("Neema Mushi")).toBeVisible({ timeout: 60_000 })
  await family.getByRole("button", { name: "Next of Kin", exact: true }).click()
  await expect(family.getByText("Neema Mushi")).toHaveCount(0)
  await family.getByRole("button", { name: "Add contact", exact: true }).click()
  await page.getByRole("combobox", { name: /^Use an existing contact/ }).click()
  await page.getByRole("combobox", { name: "Search Use an existing contact", exact: true }).fill("Neema")
  await page.getByRole("option", { name: /Neema Mushi/ }).click()
  await page.getByRole("checkbox", { name: "Next of Kin", exact: true }).check()
  await expect(page.getByRole("checkbox", { name: "Primary next of kin" })).toBeChecked()
  await page.getByRole("button", { name: "Submit for approval" }).click()
  await expect(family.getByText("Awaiting HR")).toBeVisible()
  await expect(family.getByText("Neema Mushi")).toHaveCount(0)
  await family.getByRole("button", { name: "Relatives", exact: true }).click()
  await expect(family.getByText("Neema Mushi")).toBeVisible()
})

test("opens the same family filters under Personal in HR Employee Details", async ({ page }) => {
  await signIn(page, { pendingContact: false, hr: true })
  await page.goto("/dashboard/employees/profile/ALL-0015?missing=next_of_kin", { waitUntil: "domcontentloaded" })
  const family = page.getByRole("region", { name: "Family & Contacts" })
  await expect(family.getByRole("button", { name: "Next of Kin", exact: true })).toHaveAttribute("aria-pressed", "true", { timeout: 60_000 })
  await family.getByRole("button", { name: "Relatives", exact: true }).click()
  await expect(family.getByText("Neema Mushi")).toBeVisible()
  await family.getByRole("button", { name: "Actions for Neema Mushi" }).click()
  await page.getByRole("menuitem", { name: "View contact" }).click()
  await expect(page.getByRole("dialog").getByText("Sister", { exact: false })).toBeVisible()
})

test("HR selects identification types and saves optional PDF copies", async ({ page }) => {
  await signIn(page, { hr: true })
  const pdf = Buffer.from("%PDF-1.4\n%%EOF")
  const pdfUpload = { fileSize: pdf.length, mimeType: "application/pdf", fileString: pdf.toString("base64") }
  const created: Array<Record<string, unknown>> = []
  const updated: Array<Record<string, unknown>> = []
  await page.route(`**/api/employees/by-number/${encodeURIComponent(employee.employee_no)}`, async (route) => {
    await route.fulfill({ json: {
      ...employee,
      identifications: employee.identifications.map((id) => id.id === 22
        ? { ...id, ...updated[0], file: undefined, has_pdf_copy: Boolean(updated[0]?.file) }
        : id),
    } })
  })
  await page.route("**/api/employees/15/identifications", async (route) => {
    if (route.request().method() !== "POST") return route.fallback()
    const body = route.request().postDataJSON() as Record<string, unknown>
    created.push(body)
    await route.fulfill({ status: 201, json: { id: 22 + created.length, ...body } })
  })
  await page.route("**/api/employees/15/identifications/22", async (route) => {
    if (route.request().method() !== "PATCH") return route.fallback()
    const body = route.request().postDataJSON() as Record<string, unknown>
    updated.push(body)
    await route.fulfill({ json: { id: 22, ...body } })
  })
  await page.route("**/api/employees/15/identifications/22/download", async (route) => {
    await route.fulfill({
      body: pdf,
      contentType: "application/pdf",
      headers: { "content-disposition": 'attachment; filename="identification-22.pdf"' },
    })
  })

  await page.goto("/dashboard/employees/profile/ALL-0015?missing=identifications", { waitUntil: "domcontentloaded", timeout: 120_000 })
  const ids = page.locator("#employee-profile-section-identifications")
  await ids.getByRole("button", { name: "Add", exact: true }).click()
  const add = page.getByRole("dialog")
  await add.getByRole("combobox", { name: "Identification Type" }).click()
  await expect(page.getByRole("listbox").getByRole("option")).toHaveText([
    "National ID", "Passport", "Tax ID (TIN)", "Social Security", "Driver's License",
    "Work Permit", "Work Permit Exemption", "Residence Permit", "Other",
  ])
  await page.getByRole("option", { name: "Tax ID (TIN)", exact: true }).click()
  await add.getByRole("textbox", { name: "Identification Number" }).fill("123456789")
  await add.getByRole("button", { name: "Add record" }).click()
  await expect.poll(() => created).toMatchObject([{ identification_type: "tax_id", identification_number: "123456789" }])
  expect(created[0]).not.toHaveProperty("file")
  await expect(add).toHaveCount(0)

  await ids.getByRole("button", { name: "Add", exact: true }).click()
  await add.getByRole("textbox", { name: "Identification Number" }).fill("NID-123")
  await add.getByLabel("ID copy (PDF, optional)").setInputFiles({
    name: "national-id.pdf", mimeType: "application/pdf", buffer: pdf,
  })
  await add.getByRole("button", { name: "Add record" }).click()
  await expect.poll(() => created[1]).toMatchObject({
    identification_type: "national_id", file: { ...pdfUpload, fileName: "national-id.pdf" },
  })
  await expect(add).toHaveCount(0)

  await ids.getByRole("button", { name: "Edit Identifications record 2" }).click()
  const edit = page.getByRole("dialog")
  const type = edit.getByRole("combobox", { name: "Identification Type" })
  await expect(type).toHaveText("Tax ID (TIN)")
  await type.click()
  await page.getByRole("option", { name: "Work Permit", exact: true }).click()
  await edit.getByLabel("ID copy (PDF, optional)").setInputFiles({
    name: "permit.pdf", mimeType: "application/pdf", buffer: pdf,
  })
  await edit.getByRole("button", { name: "Save changes" }).click()
  await expect.poll(() => updated).toMatchObject([{
    identification_type: "work_permit",
    file: { ...pdfUpload, fileName: "permit.pdf" },
  }])
  expect(updated[0]).not.toHaveProperty("expiry_date")
  const download = page.waitForEvent("download")
  await ids.getByRole("button", { name: "Download PDF for Identifications record 2" }).click()
  expect((await download).suggestedFilename()).toBe("identification-22.pdf")
})
