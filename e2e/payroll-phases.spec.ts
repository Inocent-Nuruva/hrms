import { expect, test, type Page } from "@playwright/test"
import type { EnrollmentDetail, EnrollmentPreviewResult } from "../src/lib/payroll-enrollment-api"
import type { PayrollSettings, PayrollSetupStatus, SavePayrollSettingsInput } from "../src/lib/payroll-setup-api"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

test.use({ navigationTimeout: 120_000 })
const effectiveFrom = "2027-01-01"
const stamp = "2026-12-04T09:00:00.000Z"
const employee = {
  id: 125,
  employeeNumber: "AICL/125",
  fullName: "John Mwakalinga",
  companyName: "Alliance fixture",
  departmentName: "Information Technology",
  positionTitle: "Senior IT Officer",
  branchName: "Dar es Salaam HQ",
  employmentStatus: "active",
  hireDate: effectiveFrom,
}
const validation = {
  checkedAt: stamp,
  ready: true,
  errorCount: 0,
  warningCount: 0,
  checks: [
    { code: "BANK_VERIFIED", severity: "ERROR" as const, passed: true, message: "Bank account is verified." },
  ],
}
const simulation: EnrollmentPreviewResult = {
  enrollmentId: 17,
  ...validation,
  firstPeriod: { id: 4, name: "January 2027", startDate: effectiveFrom, endDate: "2027-01-31" },
  deductions: [{ code: "STAFF_LOAN", name: "Staff loan", amount: "100000.00", outstandingBalance: "1200000.00", source: "EMPLOYEE_FINANCE" }],
  preview: {
    grossPay: "2800000.00",
    taxableIncome: "2520000.00",
    totalDeductions: "1284000.00",
    netPay: "1516000.00",
    employerCost: "3192000.00",
    lines: [{ code: "STAFF_LOAN", name: "Staff loan", amount: "100000.00", category: "DEDUCTION" }],
    statutory: [],
  },
}

function detail(status: EnrollmentDetail["status"], canApprove = false): EnrollmentDetail {
  return {
    id: 17,
    status,
    version: status === "DRAFT" ? 1 : 2,
    employee,
    calendarId: 10,
    calendarName: "Standard Monthly Payroll",
    salaryStructureCode: "STR003",
    baseSalary: "2000000.00",
    currency: "TZS",
    effectiveFrom,
    effectiveTo: null,
    currentLevelOrder: status === "PENDING_APPROVAL" ? 1 : null,
    currentLevelName: status === "PENDING_APPROVAL" ? "Finance review" : null,
    validation: status === "DRAFT" ? null : validation,
    onHold: false,
    payrollHoldReason: null,
    createdByCompanyUserId: 19,
    submittedByCompanyUserId: status === "DRAFT" ? null : 19,
    submittedAt: status === "DRAFT" ? null : stamp,
    approvedAt: status === "SCHEDULED" ? stamp : null,
    activatedAt: null,
    updatedAt: stamp,
    gradeCode: "G04",
    paymentMethod: "BANK_TRANSFER",
    costCenter: "CC-IT",
    notes: null,
    rejectionReason: null,
    endReason: null,
    bankAccount: { id: 20, bankName: "Fixture bank", accountName: employee.fullName, accountNumberMasked: "••••4521", isPrimary: true, verificationStatus: "VERIFIED" },
    profile: { id: 25, payrollNumber: "AICL/125", taxpayerIdentificationNumber: "••••6789", taxResidencyCode: "RESIDENT",
      employmentTaxCategory: "PRIMARY_EMPLOYMENT", payrollHold: false, payrollHoldReason: null },
    memberships: [],
    salary: { compensationVersionId: 32, baseSalary: "2000000.00", breakdown: null },
    approvals: [{
      levelOrder: 1, name: "Finance review", approverLabel: "Finance Manager",
      state: status === "PENDING_APPROVAL" ? "CURRENT" : "WAITING", decision: null,
    }],
    history: [],
    canApprove,
    canEdit: status === "DRAFT",
    validationSummary: status === "DRAFT" ? null : validation,
  }
}

async function mockPayroll(page: Page, grants: string[], current: () => EnrollmentDetail, submit?: (version: number) => void) {
  const actor = await installDashboardFixture(page, "company", grants)
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    if (["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(path))
      return route.fulfill({ json: { ...actor, data: actor } })
    if (path === "/api/payroll/setup/status")
      return route.fulfill({ json: {
        complete: true, target_date: effectiveFrom, completed_steps: 8,
        steps: ["general", "calendars", "statutory", "components", "grades", "structures", "policies", "accounting"]
          .map((key) => ({ key, title: key, complete: true, issues: [], warnings: [], summary: {} })),
      } })
    if (path === "/api/payroll/enrollments/17") return route.fulfill({ json: current() })
    if (path === "/api/payroll/enrollments/approvals/mine") return route.fulfill({ json: current().canApprove ? [current()] : [] })
    if (path === "/api/payroll/enrollments/17/preview") return route.fulfill({ json: simulation })
    if (path === "/api/payroll/enrollments/17/submit" && submit) {
      submit(route.request().postDataJSON().expected_version as number)
      return route.fulfill({ json: current() })
    }
    if (path === "/api/payroll/activation/enrollments") return route.fulfill({ json: [current()] })
    if (path === "/api/payroll/enrollments/employee/125/options") return route.fulfill({ json: {
      employee,
      bankAccounts: [],
      compensationOptions: [{ id: 32, baseSalary: "2000000.00", currency: "TZS", salaryStructureCode: "STR003", effectiveFrom, effectiveTo: null }],
    } })
    if (path.startsWith("/api/payroll/setup/")) return route.fulfill({ json: [] })
    return route.fulfill({ json: { data: [] } })
  })
}

test("General settings opens for a company without payroll settings and supports saving, activation and changes", async ({ page }) => {
  await mockPayroll(page, ["payroll:config-read", "payroll:config"], () => detail("DRAFT"))
  const defaults = {
    countryCode: "TZ", jurisdictionCode: "TZ_MAINLAND", currency: "TZS", payrollFrequency: "MONTHLY",
    financialYearStartMonth: 1, paymentDay: 25, cutoffDay: 20, prorationMethod: "CALENDAR_DAYS",
    employerSector: null, decimalPrecision: 2, paymentMethod: "BANK_TRANSFER", negativeNetSalaryPolicy: "BLOCK_PAYROLL",
    payrollApprovalRequired: true, salaryStructureApprovalRequired: true, automaticEmployeeEnrollment: false,
  } satisfies Omit<PayrollSettings, "id" | "status" | "version" | "createdAt" | "updatedAt" | "activatedAt">
  let settings: PayrollSettings | null = null
  const writes: SavePayrollSettingsInput[] = []

  await page.route("**/api/payroll/setup/settings", async (route) => {
    if (route.request().method() === "GET") {
      return route.fulfill({ json: {
        configured: settings !== null,
        settings: settings ?? { ...defaults, id: null, companyId: 10, status: null, version: 0 },
        options: {
          jurisdictions: ["TZ_MAINLAND", "TZ_ZANZIBAR"], proration_methods: ["CALENDAR_DAYS", "WORKING_DAYS"],
          payment_methods: ["BANK_TRANSFER", "CASH"], negative_net_salary_policies: ["BLOCK_PAYROLL"], frequencies: ["MONTHLY"],
        },
      } })
    }
    const input = route.request().postDataJSON() as SavePayrollSettingsInput
    writes.push(input)
    settings = {
      ...defaults, id: 1, version: (settings?.version ?? 0) + 1, status: settings?.status ?? "DRAFT",
      createdAt: stamp, updatedAt: stamp, activatedAt: settings?.activatedAt ?? null,
      paymentDay: input.payment_day, employerSector: input.employer_sector,
    }
    return route.fulfill({ json: settings })
  })
  await page.route("**/api/payroll/setup/settings/activate", (route) => {
    if (!settings) return route.fulfill({ status: 400, json: { message: "Save the general settings first." } })
    settings = { ...settings, status: "ACTIVE", activatedAt: stamp, version: settings.version + 1 }
    return route.fulfill({ status: 201, json: settings })
  })

  await page.goto("/dashboard/payroll/setup", { waitUntil: "domcontentloaded" })
  await page.getByRole("tab", { name: /General/ }).click()
  await expect(page).toHaveURL(/\?step=general$/)
  await expect(page.getByRole("heading", { name: "Company and jurisdiction" })).toBeVisible()

  const paymentDay = page.getByRole("spinbutton", { name: "Payment day" })
  const save = page.getByRole("button", { name: /Save (suggested defaults|settings)/i })
  const activate = page.getByRole("button", { name: "Activate settings" })
  const sector = page.getByRole("combobox", { name: "Employer sector" })
  const saveChanges = () => Promise.all([
    page.waitForResponse((response) => response.url().endsWith("/api/payroll/setup/settings") && response.request().method() === "PUT"),
    save.click(),
  ])
  await expect(paymentDay).toHaveValue("25")
  await expect(activate).not.toBeVisible()
  await expect(save).toBeEnabled()
  await saveChanges()
  await expect(activate).toBeEnabled()
  expect(writes[0]).toMatchObject({ expected_version: 0, currency: "TZS", payment_day: 25, cutoff_day: 20 })

  await activate.click()
  await expect(page.getByText(/^Active since /)).toBeVisible()
  await page.reload({ waitUntil: "domcontentloaded" })
  await expect(page.getByText(/^Active since /)).toBeVisible()
  await paymentDay.fill("26")
  await sector.click()
  await page.getByRole("option", { name: "Private", exact: true }).click()
  await saveChanges()
  expect(writes[1]).toMatchObject({ expected_version: 2, payment_day: 26, employer_sector: "PRIVATE" })
  await page.reload({ waitUntil: "domcontentloaded" })
  await expect(paymentDay).toHaveValue("26")
  await expect(sector).toHaveText("Private")

  await sector.click()
  await page.getByRole("option", { name: "Not set", exact: true }).click()
  await saveChanges()
  expect(writes[2]).toMatchObject({ expected_version: 3, payment_day: 26, employer_sector: null })
  await page.reload({ waitUntil: "domcontentloaded" })
  await expect(paymentDay).toHaveValue("26")
  await expect(sector).toHaveText("Not set")
  await expect(save).toBeDisabled()
})

test("setup overview preserves checklist details and navigation across grid, list and table views", async ({ page }) => {
  await mockPayroll(page, ["payroll:config-read"], () => detail("DRAFT"))
  const stepTitles = [
    ["general", "General settings"],
    ["calendars", "Payroll calendars"],
    ["statutory", "Statutory configuration"],
    ["components", "Salary components"],
    ["grades", "Salary grades"],
    ["structures", "Salary structures"],
    ["policies", "Payroll policies"],
    ["accounting", "Accounting and approvals"],
  ] as const
  const issue = "Employer sector must be configured."
  const warning = "Review the statutory rates before approval."
  const setupStatus: PayrollSetupStatus = {
    complete: false,
    target_date: effectiveFrom,
    completed_steps: 7,
    steps: [...stepTitles].reverse().map(([key, title]) => ({
      key,
      title,
      complete: key !== "general",
      issues: key === "general" ? [issue] : [],
      warnings: key === "statutory" ? [warning] : [],
      summary: key === "general" ? { currency: "TZS" } : {},
    })),
  }
  await page.route("**/api/payroll/setup/status", (route) => route.fulfill({ json: setupStatus }))

  await page.goto("/dashboard/payroll/setup", { waitUntil: "domcontentloaded" })
  const viewPicker = page.getByRole("tablist", { name: "Payroll setup checklist view" })
  const grid = viewPicker.getByRole("tab", { name: "Grid view" })
  const list = viewPicker.getByRole("tab", { name: "List view" })
  const table = viewPicker.getByRole("tab", { name: "Table view" })
  const checklist = (role: "list" | "table") => page.getByRole(role, { name: "Payroll setup checklist", exact: true })
  async function expectChecklist(role: "list" | "table") {
    const records = checklist(role)
    const openActions = records.getByRole("button", { name: /^Open / })
    await expect(openActions).toHaveCount(stepTitles.length)
    expect(await openActions.evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label"))))
      .toEqual(stepTitles.map(([, title]) => `Open ${title}`))
    await expect(records.getByText(issue, { exact: true })).toBeVisible()
    await expect(records.getByText(warning, { exact: true })).toBeVisible()
    await expect(records.getByText(/TZS/)).toBeVisible()
  }

  await expect(grid).toHaveAttribute("aria-selected", "true")
  await expectChecklist("list")
  await list.click()
  await expect(list).toHaveAttribute("aria-selected", "true")
  await expectChecklist("list")
  await table.click()
  await expect(table).toHaveAttribute("aria-selected", "true")
  await expect(checklist("table").getByRole("row")).toHaveCount(stepTitles.length + 1)
  await expectChecklist("table")

  await checklist("table").getByRole("button", { name: "Open Payroll calendars" }).click()
  await expect(page).toHaveURL(/\?step=calendars$/)
  await expect(page.getByRole("heading", { name: "Payroll calendars", exact: true })).toBeVisible()
  await page.getByRole("tab", { name: "Overview", exact: true }).click()
  await expect(table).toHaveAttribute("aria-selected", "true")
  await page.reload({ waitUntil: "domcontentloaded" })
  await expect(table).toHaveAttribute("aria-selected", "true", { timeout: 60_000 })
  await expectChecklist("table")

  await page.setViewportSize({ width: 390, height: 844 })
  const scroll = await checklist("table").evaluate((element) => {
    const container = element.parentElement!
    return {
      tableScrolls: container.scrollWidth > container.clientWidth,
      pageScrollsHorizontally: document.documentElement.scrollWidth > window.innerWidth,
    }
  })
  expect(scroll).toEqual({ tableScrolls: true, pageScrollsHorizontally: false })
})

test("preparer verifies the dated setup and submits a simulated draft from the enrollment wizard", async ({ page }) => {
  let current = detail("DRAFT")
  let submittedVersion: number | undefined
  await mockPayroll(page, ["payroll:config-read", "payroll:profiles"], () => current, (version) => {
    submittedVersion = version
    current = detail("PENDING_APPROVAL")
  })
  await page.goto("/dashboard/payroll/setup", { waitUntil: "domcontentloaded" })
  await expect(page.getByText(/Company payroll configuration is complete for/)).toBeVisible()
  await expect(page.getByRole("list", { name: "Payroll setup checklist" }).getByRole("listitem")).toHaveCount(8)

  await page.goto("/dashboard/payroll/enrollment/17", { waitUntil: "domcontentloaded" })
  await expect(page.getByRole("navigation", { name: "Enrollment steps" }).getByRole("button")).toHaveCount(10, { timeout: 60_000 })
  await page.getByRole("button", { name: /Preview and validation/ }).click()
  await page.getByRole("button", { name: "Calculate preview" }).click()
  await expect(page.getByText("Net salary payable")).toBeVisible()
  await expect(page.getByText(/1,516,000/)).toBeVisible()
  await page.getByRole("navigation", { name: "Enrollment steps" }).getByRole("button", { name: /Review and approval/ }).click()
  await page.getByRole("button", { name: "Submit", exact: true }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Submit", exact: true }).click()
  await expect(page.getByText("Pending approval", { exact: true }).first()).toBeVisible()
  expect(submittedVersion).toBe(1)
})

test("assigned reviewer without payroll-profile permission can review the submitted simulation", async ({ page }) => {
  await mockPayroll(page, [], () => detail("PENDING_APPROVAL", true))
  await page.goto("/dashboard/payroll/approvals/17", { waitUntil: "domcontentloaded" })
  await expect(page.getByRole("button", { name: "Approve", exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Review salary simulation" }).click()
  await expect(page.getByText(/3,192,000/)).toBeVisible()
  await expect(page.getByText("Staff loan", { exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Save draft" })).toHaveCount(0)
})

test("activation shows a future approval as scheduled", async ({ page }) => {
  await mockPayroll(page, ["payroll:activate"], () => detail("SCHEDULED"))
  await page.goto("/dashboard/payroll/activation", { waitUntil: "domcontentloaded" })
  await expect(page.getByRole("heading", { name: "Payroll activation" })).toBeVisible()
  const row = page.getByRole("row").filter({ hasText: employee.fullName })
  await expect(row).toContainText("Scheduled")
})

test("an employee profile starts enrollment for the selected employee", async ({ page }) => {
  await mockPayroll(page, ["employees:read", "payroll:profiles", "payroll:config-read"], () => detail("DRAFT"))
  const profile = {
    id: employee.id, employee_no: employee.employeeNumber, first_name: "John",
    last_name: "Mwakalinga", employment_status: "active", hire_date: effectiveFrom,
  }
  let selectedEmployeeId: number | undefined
  await page.route("**/api/**", (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (path === "/api/employees") return route.fulfill({ json: { data: [profile] } })
    if (path === "/api/employees/125") return route.fulfill({ json: profile })
    if (path === "/api/payroll/enrollments/employee/125") return route.fulfill({ body: "" })
    if (path === "/api/payroll/enrollments" && request.method() === "POST") {
      selectedEmployeeId = request.postDataJSON().employee_id as number
      return route.fulfill({ status: 201, json: detail("DRAFT") })
    }
    return route.fallback()
  })
  await page.goto("/dashboard/employees/profile/AICL%2F125", { waitUntil: "domcontentloaded" })
  await expect(page.getByText("Not enrolled in payroll.")).toBeVisible({ timeout: 60_000 })
  await page.getByRole("button", { name: "Enroll employee", exact: true }).click()
  await page.getByRole("button", { name: "Create and open enrollment" }).click()
  await expect(page).toHaveURL(/\/dashboard\/payroll\/enrollment\/17$/, { timeout: 60_000 })
  expect(selectedEmployeeId).toBe(employee.id)
})
