import { expect, test, type Page } from "@playwright/test"
import { readFile } from "node:fs/promises"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

// Every standardized self-service page against a mocked API: the shared
// header renders, nothing scrolls sideways, and each page's key content shows.
// Screenshots: test-results/self-service-<device>-<page>.png

test.use({ video: "off" })

const employee = {
  id: 15,
  company_id: 17,
  company_user_id: 33,
  employee_no: "ALL-0015",
  first_name: "Asha",
  last_name: "Mushi",
  employment_status: "active",
  employment_type: "permanent",
  hire_date: "2024-02-01",
  company: { name: "Alliance Ltd" },
  primary_branch: { name: "Dar es Salaam HQ", city: "Dar es Salaam" },
  primary_department: { name: "Finance" },
  primary_position: { name: "Senior Accountant" },
  manager: { first_name: "John", last_name: "Kweka", employee_no: "ALL-0002" },
  direct_reports: [{ id: 21, first_name: "Neema", last_name: "Mollel", employee_no: "ALL-0021", employment_status: "active" }],
  departments: [{ id: 6, is_primary: true, department: { name: "Finance", code: "FIN", branch: { name: "Dar es Salaam HQ" } } }],
  position_assignments: [{ id: 5, position: { name: "Senior Accountant" }, status: "active", is_primary: true, start_date: "2024-02-01" }],
}

async function mockApi(page: Page, scope: "company" | "employee" = "company") {
  const user = await installDashboardFixture(page, scope, [
    "team_attendance:read",
    "manager_recommendations:submit",
    "manager_dashboard:read",
  ], false)
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    let json: unknown = { data: [] }
    if (["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(path)) json = { ...user, data: user, employee }
    else if (path === "/api/employees/me") json = employee
    else if (path === "/api/me/insights")
      json = {
        attendance: { from_date: "2026-10-31", to_date: "2026-11-29", total_days: 20, present_days: 15, absent_days: 1, half_days: 2, late_days: 3, leave_days: 2 },
        leave: { approved: 4, returned_for_correction: 1, pending_total: 3, draft: 1 },
      }
    else if (path === "/api/me/requests")
      json = {
        data: [
          { id: 1, title: "Annual leave 2–6 Dec", source_module: "leave", status: "PENDING", updated_at: "2026-11-28T09:00:00Z" },
          { id: 2, title: "Address change", source_module: "profile", status: "APPROVED", updated_at: "2026-11-10T09:00:00Z" },
          { id: 3, title: "Attendance correction 3 Oct", source_module: "attendance", status: "REJECTED", updated_at: "2026-10-04T09:00:00Z" },
        ],
      }
    else if (path === "/api/me/documents")
      json = { data: [{ id: 9, title: "National ID copy", document_type_code: "ID", expiry_date: "2026-12-10", created_at: "2026-05-01T00:00:00Z" }] }
    else if (path.startsWith("/api/me/profile-change-requests"))
      json = path.endsWith("/history")
        ? { data: [{ id: 1, action: "SUBMITTED", created_at: "2026-11-20T08:00:00Z" }, { id: 2, action: "REJECTED", comment: "Name does not match ID", created_at: "2026-11-21T08:00:00Z" }] }
        : /\/\d+$/.test(path)
          ? { id: 70, request_type: "PERSONAL_INFORMATION", status: "REJECTED", rejection_reason: "Name does not match ID", items: [{ id: 1, field_label: "Last name", old_value: "Mushi", new_value: "Mushi-Kweka" }] }
          : { data: [
              { id: 70, reference_number: "PCR-0070", request_type: "PERSONAL_INFORMATION", status: "REJECTED", rejection_reason: "Name does not match ID", created_at: "2026-11-20T08:00:00Z" },
              { id: 71, reference_number: "PCR-0071", request_type: "CONTACT_INFORMATION", status: "SUBMITTED", created_at: "2026-11-25T08:00:00Z" },
            ] }
    else if (path === "/api/me/offboarding") json = { data: [] }
    else if (path === "/api/employment-contracts/me")
      json = [
        { id: 3, version: 2, referenceNo: "EC-0003", title: "Permanent employment contract", contractType: "PERMANENT", startDate: "2024-02-01", endDate: null, status: "SIGNED", validity: "ACTIVE" },
        { id: 2, version: 1, referenceNo: "EC-0002", title: "Probation contract", contractType: "FIXED_TERM", startDate: "2023-08-01", endDate: "2024-01-31", status: "SUPERSEDED", validity: "SUPERSEDED" },
      ]
    else if (path === "/api/manager/team/attendance")
      json = { scope: { type: "department", department_id: 6 }, data: [
        { id: 1, department_id: 6, employee_name: "Neema Mollel", employee_no: "ALL-0021", date: "2026-11-29", status: "PRESENT", check_in_at: "2026-11-29T05:02:00Z", check_out_at: "2026-11-29T14:01:00Z" },
        { id: 2, department_id: 6, employee_name: "Baraka Said", employee_no: "ALL-0030", date: "2026-11-29", status: "LATE", late_minutes: 22, check_in_at: "2026-11-29T05:22:00Z" },
        { id: 3, department_id: 6, employee_name: "Zawadi Ally", employee_no: "ALL-0031", date: "2026-11-29", status: "ABSENT" },
        { id: 4, department_id: 7, employee_name: "Outside Department", employee_no: "ALL-0070", date: "2026-11-29", status: "LATE" },
      ] }
    else if (path === "/api/me/team/recommendations/options")
      json = { employees: [{ id: 21, name: "Neema Mollel (ALL-0021)" }], departments: [], branches: [] }
    else if (path === "/api/me/team/recommendations")
      json = { data: [{ id: 51, employee_id: 21, employee: "Neema Mollel", recommendation_type: "PROMOTION", rationale: "Led the audit and coached two analysts.", proposal: { proposed_position_title: "Senior analyst" }, status: "RETURNED", feedback: "Add the delivery results.", submitted_at: "2026-11-01T12:00:00Z", submitted_by: "Asha Mushi", revises_id: null, proposed_effective_date: null, reviewed_at: null }] }
    await route.fulfill({ json })
  })
}

const PAGES: Array<{ name: string; path: string; heading: string; content: string }> = [
  { name: "insights", path: "/dashboard/me/insights", heading: "My insights", content: "Recorded days" },
  { name: "organization", path: "/dashboard/me/organization", heading: "My organization", content: "Reporting line" },
  { name: "timeline", path: "/dashboard/me/requests/timeline", heading: "My request history", content: "Annual leave 2–6 Dec" },
  { name: "documents", path: "/dashboard/me/requests/documents", heading: "My documents", content: "National ID copy" },
  { name: "profile-changes", path: "/dashboard/me/requests/profile-changes", heading: "My profile changes", content: "Name does not match ID" },
  { name: "resignation", path: "/dashboard/me/requests/resignation", heading: "My resignation", content: "Submit your resignation" },
  { name: "contracts", path: "/dashboard/me/contracts", heading: "My contracts", content: "Permanent employment contract" },
  { name: "team-attendance", path: "/dashboard/me/team/attendance", heading: "My team attendance", content: "Neema Mollel" },
  { name: "recommendations", path: "/dashboard/me/team/recommendations", heading: "My team recommendations", content: "Add the delivery results." },
]

for (const [device, width, height] of [
  ["desktop", 1440, 900],
  ["tablet", 820, 1180],
  ["phone", 390, 844],
] as const) {
  test(`self-service pages share the profile layout (${device})`, async ({ page }) => {
    test.setTimeout(1_200_000)
    await page.setViewportSize({ width, height })
    await mockApi(page)
    for (const target of PAGES) {
      await page.goto(target.path, { waitUntil: "domcontentloaded", timeout: 300_000 })
      await expect(page.getByRole("heading", { level: 1, name: target.heading, exact: true }), target.name).toBeVisible({ timeout: 60_000 })
      await expect(page.getByText(target.content).first(), target.name).toBeVisible({ timeout: 30_000 })
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow, `${target.name} scrolls sideways`).toBeLessThanOrEqual(1)
      await page.screenshot({ path: `test-results/self-service-${device}-${target.name}.png`, fullPage: true })
    }
  })
}

test("profile change detail shows requested values, HR reason and history", async ({ page }) => {
  await mockApi(page)
  await page.goto("/dashboard/me/requests/profile-changes", { waitUntil: "domcontentloaded", timeout: 300_000 })
  await expect(page.getByText("PCR-0070")).toBeVisible({ timeout: 120_000 })
  await page.getByRole("button", { name: "View" }).first().click()
  const panel = page.getByRole("dialog")
  await expect(panel.getByText("Mushi-Kweka")).toBeVisible({ timeout: 30_000 })
  await expect(panel.getByText("Name does not match ID").first()).toBeVisible()
  await expect(panel.getByText("Approval history")).toBeVisible()
})

test("team attendance scopes counts, search and exports and preserves the card view", async ({ page }) => {
  await mockApi(page, "employee")
  await page.goto("/dashboard/me/team/attendance", { waitUntil: "domcontentloaded", timeout: 300_000 })
  await expect(page.getByText("Baraka Said").first()).toBeVisible({ timeout: 60_000 })
  const lateFilter = page.getByRole("group", { name: "Filter by attendance status" }).getByRole("button", { name: /^Late/ })
  await expect(lateFilter).toHaveText(/Late\s*1/)
  await expect(page.getByText("Outside Department")).toHaveCount(0)
  await page.getByRole("button", { name: "Open search", exact: true }).last().click()
  const search = page.getByPlaceholder("Search records")
  await search.fill("Outside Department")
  const exportButton = page.getByRole("button", { name: "Export CSV" })
  await expect(exportButton).toBeDisabled()
  await search.clear()

  await lateFilter.click()
  await expect(page.getByText("Neema Mollel")).toHaveCount(0)
  await page.getByRole("tab", { name: "Card view" }).click()
  await expect(page.getByText("Baraka Said").first()).toBeVisible()
  const [download] = await Promise.all([page.waitForEvent("download"), exportButton.click()])
  const csv = await readFile(await download.path(), "utf8")
  expect(csv).toContain("Baraka Said")
  expect(csv).not.toMatch(/Outside Department|Neema Mollel/)
})
