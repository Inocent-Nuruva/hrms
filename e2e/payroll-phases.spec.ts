import { expect, test, type Locator, type Page } from "@playwright/test"
import type { EnrollmentDetail, EnrollmentPreviewResult } from "../src/lib/payroll-enrollment-api"
import type { FinancePayrollOverview, FinancePayslip } from "../src/lib/my-finance-api"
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

async function installMyFinanceFixture(page: Page, employeeProfile?: Record<string, unknown>) {
  const grants = ["payroll:payslips-self", "employee_finance:applications-self"]
  if (employeeProfile) grants.push("employees:read")
  const actor = await installDashboardFixture(page, "employee", grants)
  let selfEmployee: Record<string, unknown> | null | undefined = employeeProfile ? {
    ...employeeProfile,
    user_id: actor.id,
    company_id: actor.companyId,
    company_user_id: actor.companyMembershipId,
    company_user: {
      id: actor.companyMembershipId,
      user_id: actor.id,
      user: { id: actor.id, email: actor.email },
    },
  } : undefined
  const paid: FinancePayslip = {
    id: 17, reference: "PS-2026-04", period: "2026-04", currency: "TZS",
    basicSalary: "2000000.00", grossSalary: "2300000.00", netSalary: "1725000.00", totalDeductions: "575000.00",
    employerContributions: "230000.00", paymentStatus: "PAID", paymentDate: "2026-04-25", publishedAt: "2026-04-24T09:00:00Z",
    lines: [
      { category: "BASIC", code: "BASIC", label: "Basic salary", amount: "2000000.00" },
      { category: "ALLOWANCE", code: "HOUSE", label: "Housing allowance", amount: "300000.00" },
      { category: "PAYE", code: "PAYE", label: "PAYE", amount: "575000.00" },
      { category: "EMPLOYER_CONTRIBUTION", code: "NSSF_ER", label: "Employer pension", amount: "230000.00" },
    ],
  }
  const pending: FinancePayslip = {
    ...paid, id: 18, reference: "PS-2026-03", period: "2026-03", currency: "USD", basicSalary: "600.00",
    grossSalary: "630.00", netSalary: "590.00", totalDeductions: "40.00", employerContributions: "20.00", paymentStatus: "PENDING", paymentDate: null,
    lines: [{ category: "BASIC", code: "BASIC", label: "Basic salary", amount: "600.00" }],
  }
  let overview: FinancePayrollOverview = {
    month: paid.period, payslip: null,
    estimate: { period: paid.period, currency: paid.currency, basicSalary: paid.basicSalary,
      grossSalary: selfEmployee ? paid.grossSalary : null,
      netSalary: null, totalDeductions: null, employerContributions: null, lines: paid.lines.slice(0, selfEmployee ? 2 : 1) },
  }
  let statements = selfEmployee ? [] : [paid, pending]
  let documentAuthorized = false

  await page.route("**/api/**", async (route) => {
    const request = route.request()
    const { pathname, searchParams } = new URL(request.url())
    if (pathname === "/api/employees/me" && selfEmployee === null) {
      return route.fulfill({ status: 404, json: { message: "Employee profile not found" } })
    }
    if (pathname === "/api/employees/me" && selfEmployee) return route.fulfill({ json: selfEmployee })
    if (["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(pathname)) {
      const user = selfEmployee ? { ...actor, employee: selfEmployee } : actor
      return route.fulfill({ json: { ...user, data: user } })
    }
    if (pathname.startsWith("/api/me/finance/") && selfEmployee === null) {
      return route.fulfill({ status: 403, json: { message: "An employee profile is required" } })
    }
    if (pathname === "/api/me/finance/payroll/overview") return route.fulfill({ json: overview })
    if (pathname === "/api/me/finance/payslips") {
      const payment = searchParams.get("payment_status")
      const items = statements.filter((row) => !payment || row.paymentStatus === payment)
      return route.fulfill({ json: { items, page: 1, limit: 15, total: items.length } })
    }
    if (pathname === "/api/me/finance/payslips/17") return route.fulfill({ json: paid })
    if (pathname === "/api/me/finance/payslips/17/download") {
      documentAuthorized = Boolean((await request.headerValue("authorization"))?.startsWith("Bearer "))
      return route.fulfill({ body: "%PDF-1.4\n", contentType: "application/pdf", headers: {
        "Content-Disposition": 'attachment; filename="PS-2026-04.pdf"',
        "Access-Control-Expose-Headers": "Content-Disposition",
      } })
    }
    if (pathname === "/api/me/finance/payroll/history") {
      const year = Number(searchParams.get("year"))
      return route.fulfill({ json: { year, statements: year === 2026 ? statements : [], adjustments: year === 2026 && !selfEmployee
        ? [{ effectiveFrom: "2026-04-01", basicSalary: "2000000.00", currency: "TZS" }] : [] } })
    }
    return route.fulfill({ json: { data: [] } })
  })

  return {
    pendingReference: pending.reference,
    publishOverview: () => { overview = { ...overview, estimate: null, payslip: paid } },
    publishBasicOnly: () => {
      const basicOnly = {
        ...paid,
        grossSalary: paid.basicSalary,
        netSalary: paid.basicSalary,
        totalDeductions: "0.00",
        employerContributions: "0.00",
        lines: paid.lines.slice(0, 1),
      }
      statements = [basicOnly]
      overview = { ...overview, estimate: null, payslip: basicOnly }
    },
    showMissingSalaryAndPendingBank: (bankAccount: Record<string, unknown>) => {
      if (!selfEmployee) throw new Error("An employee fixture is required")
      selfEmployee = { ...selfEmployee, bank_accounts: [{ ...bankAccount, verification_status: "pending" }] }
      statements = []
      overview = { ...overview, estimate: null, payslip: null }
    },
    unlinkEmployee: () => { selfEmployee = null },
    documentAuthorized: () => documentAuthorized,
  }
}

test("My Finance Overview matches the employee profile across desktop, tablet and phone", async ({ page }) => {
  test.setTimeout(240_000)
  const bankAccount = {
    id: 30, bank_name: "CRDB Bank", account_name: "Asha Mushi",
    account_number: "****4321", account_currency: "TZS", is_primary: true, verification_status: "verified",
  }
  const taxNumber = "TIN-123-456-789"
  const pensionNumber = "PEN-123-456"
  const finance = await installMyFinanceFixture(page, {
    id: 24,
    employee_no: "ALL-0024",
    first_name: "Asha",
    last_name: "Mushi",
    gender: "female",
    employment_status: "active",
    employment_type: "permanent",
    hire_date: "2024-02-01",
    company: { name: "Alliance Ltd" },
    primary_branch: { name: "Dar es Salaam HQ" },
    primary_department: { name: "Finance" },
    primary_position: { name: "Senior Accountant" },
    addresses: [],
    bank_accounts: [bankAccount],
    identifications: [
      { id: 21, identification_type: "tax_id", identification_number: taxNumber, is_verified: true },
      { id: 22, identification_type: "social_security", identification_number: pensionNumber, is_verified: true },
    ],
  })
  const viewports = [
    { width: 1440, height: 900, columns: 3 },
    { width: 820, height: 1180, columns: 2 },
    { width: 390, height: 844, columns: 1 },
  ]
  function measureGrid(grid: Locator) {
    return grid.evaluate((element) => {
      const styles = getComputedStyle(element)
      const card = element.children[0]
      const cardStyles = getComputedStyle(card)
      const boxes = Array.from(element.children, (child) => child.getBoundingClientRect())
      return {
        width: element.getBoundingClientRect().width,
        columns: styles.gridTemplateColumns.trim().split(/\s+/).length,
        gap: styles.gap,
        card: {
          padding: cardStyles.padding,
          borderWidth: cardStyles.borderTopWidth,
          radius: cardStyles.borderRadius,
          shadow: cardStyles.boxShadow,
          background: cardStyles.backgroundColor,
          fontSize: cardStyles.fontSize,
        },
        widths: boxes.map(({ width }) => width),
        heights: boxes.map(({ height }) => height),
        pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
      }
    })
  }
  function measureProgress(progress: Locator) {
    return progress.evaluate((element) => {
      const styles = getComputedStyle(element)
      return { height: styles.height, radius: styles.borderRadius, background: styles.backgroundColor }
    })
  }
  const borderColor = (card: Locator) => card.evaluate((element) => getComputedStyle(element).borderTopColor)

  await page.goto("/dashboard/me/profile", { waitUntil: "domcontentloaded" })
  const profileGrid = page.getByRole("region", { name: "Profile overview sections" })
  const profileProgress = page.getByRole("progressbar", { name: "Profile completeness" })
  await expect(profileGrid.locator(":scope > *")).toHaveCount(6, { timeout: 60_000 })
  await expect(profileProgress).toBeVisible()
  const expectedProgress = await measureProgress(profileProgress)
  const profileLayouts = new Map<number, Awaited<ReturnType<typeof measureGrid>>>()
  for (const { width, height, columns } of viewports) {
    await page.setViewportSize({ width, height })
    const layout = await measureGrid(profileGrid)
    expect(layout.columns).toBe(columns)
    expect(layout.pageOverflow).toBeLessThanOrEqual(1)
    profileLayouts.set(width, layout)
    if (width === 1440) await profileGrid.screenshot({ path: test.info().outputPath("profile-overview.png") })
  }

  await page.goto("/dashboard/me/finance", { waitUntil: "domcontentloaded" })
  const financeGrid = page.getByRole("region", { name: "Finance overview sections" })
  const financeProgress = page.getByRole("progressbar", { name: "Finance completeness" })
  const financeCards = financeGrid.locator(":scope > *")
  await expect(financeCards).toHaveCount(6, { timeout: 60_000 })
  await expect(financeProgress).toBeVisible()
  expect(await measureProgress(financeProgress)).toEqual(expectedProgress)
  for (const { width, height, columns } of viewports) {
    await page.setViewportSize({ width, height })
    const layout = await measureGrid(financeGrid)
    const reference = profileLayouts.get(width)!
    expect(layout.columns).toBe(columns)
    expect(layout.gap).toBe(reference.gap)
    expect(layout.card).toEqual(reference.card)
    expect(Math.abs(layout.width - reference.width)).toBeLessThanOrEqual(1)
    expect(Math.max(...layout.widths) - Math.min(...layout.widths)).toBeLessThanOrEqual(1)
    expect(Math.max(...layout.heights) - Math.min(...layout.heights)).toBeLessThanOrEqual(1)
    expect(layout.pageOverflow).toBeLessThanOrEqual(1)
    if (width === 1440) await financeGrid.screenshot({ path: test.info().outputPath("finance-overview.png") })
  }

  await expect(financeGrid.getByText("Salary estimate", { exact: true })).toBeVisible()
  const latestPayslip = financeGrid.getByRole("button", { name: /^Latest payslip/ })
  await expect(latestPayslip.getByText(/^(No published payslips?|None published)$/i)).toBeVisible()
  const setupGrid = page.getByRole("region", { name: "Finance setup sections" })
  const setupCard = (name: string) => setupGrid.locator(":scope > *").filter({ has: page.getByText(name, { exact: true }) })
  const salarySetup = setupCard("Salary setup")
  const bankSetup = setupCard("Bank & payment")
  const statutorySetup = setupCard("Tax & contributions")
  await expect(salarySetup.getByText("Complete", { exact: true })).toBeVisible()
  await expect(bankSetup.getByText(/CRDB Bank.*Verified/)).toBeVisible()
  await expect(statutorySetup.getByText("Verified ID on file", { exact: true })).toHaveCount(2)
  for (const identifier of [bankAccount.account_number.slice(-4), taxNumber, pensionNumber]) {
    await expect(page.locator("body")).not.toContainText(identifier)
  }
  const neutralBorder = await borderColor(latestPayslip)
  const completeBorder = await borderColor(salarySetup)
  expect(completeBorder).not.toBe(neutralBorder)
  const completenessBeforePublication = await financeProgress.getAttribute("aria-valuenow")
  expect(completenessBeforePublication).toBe("100")
  finance.publishBasicOnly()
  await page.reload({ waitUntil: "domcontentloaded" })
  await expect(financeGrid.getByText("Published payroll", { exact: true })).toBeVisible({ timeout: 60_000 })
  await expect(financeProgress).toHaveAttribute("aria-valuenow", completenessBeforePublication!)
  for (const title of ["Earnings & allowances", "Deductions & contributions"]) {
    const card = financeCards.filter({ has: page.getByText(title, { exact: true }) })
    await expect(card.getByText(/TZS\s+0\.00/).first()).toBeVisible()
  }
  expect((await measureGrid(financeGrid)).pageOverflow).toBeLessThanOrEqual(1)
  await financeGrid.getByText("Earnings & allowances", { exact: true }).click()
  await expect(page).toHaveURL(/\/dashboard\/me\/finance\/earnings$/, { timeout: 60_000 })

  finance.showMissingSalaryAndPendingBank(bankAccount)
  await page.goto("/dashboard/me/finance", { waitUntil: "domcontentloaded" })
  await expect(salarySetup.getByText("Missing information", { exact: true })).toBeVisible({ timeout: 60_000 })
  await expect(bankSetup.getByText("Incomplete", { exact: true })).toBeVisible()
  await expect(bankSetup.getByText("Verification pending", { exact: true })).toBeVisible()
  await expect(financeProgress).toHaveAttribute("aria-valuenow", "0")
  const missingBorder = await borderColor(salarySetup)
  const incompleteBorder = await borderColor(bankSetup)
  expect(new Set([neutralBorder, completeBorder, missingBorder, incompleteBorder]).size).toBe(4)

  finance.unlinkEmployee()
  await page.reload({ waitUntil: "domcontentloaded" })
  await expect(setupGrid.getByText("Not applicable", { exact: true })).toHaveCount(3, { timeout: 60_000 })
  for (const card of [salarySetup, bankSetup, statutorySetup]) {
    expect(await borderColor(card)).toBe(neutralBorder)
  }
  await expect(financeProgress).not.toHaveAttribute("aria-valuenow", /\d+/)
})

test("My Finance distinguishes estimates from published pay and downloads only authenticated payslips", async ({ page }) => {
  test.setTimeout(240_000)
  const finance = await installMyFinanceFixture(page)
  await page.goto("/dashboard/me/finance", { waitUntil: "domcontentloaded" })
  await expect(page.getByRole("heading", { name: "My Finance" })).toBeVisible()
  const tabs = page.getByRole("tablist", { name: "My Finance sections" })
  await expect(tabs.getByRole("tab")).toHaveCount(6)
  for (const name of ["Overview", "Payslips", "Earnings & Allowances", "Deductions & Contributions", "Loans & Advances", "Salary History"]) {
    await expect(tabs.getByRole("tab", { name, exact: true })).toBeVisible()
  }
  const salaryOverview = page.getByRole("region", { name: "Finance overview sections" })
    .getByRole("button", { name: /^Salary overview/ })
  await expect(salaryOverview.getByText("Salary estimate", { exact: true })).toBeVisible()
  await expect(salaryOverview.getByText("Unavailable", { exact: true })).toHaveCount(2)
  finance.publishOverview()
  await page.reload({ waitUntil: "domcontentloaded" })
  await expect(salaryOverview.getByText("Published payroll", { exact: true })).toBeVisible()
  await expect(salaryOverview.getByText(/1,725,000/)).toBeVisible()

  async function openSection(name: string, section: string) {
    await tabs.getByRole("tab", { name, exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`/dashboard/me/finance/${section}$`), { timeout: 60_000 })
  }

  await openSection("Earnings & Allowances", "earnings")
  await expect(page.getByRole("table", { name: "Earnings for this period" }).getByText("Housing allowance")).toBeVisible()
  await openSection("Deductions & Contributions", "deductions")
  await expect(page.getByRole("table", { name: "Employer contributions" }).getByText("Employer pension")).toBeVisible()

  await openSection("Payslips", "payslips")
  const payslips = page.getByRole("table", { name: "My payslips" })
  await expect(payslips.getByText(finance.pendingReference)).toBeVisible()
  await page.getByRole("combobox", { name: "Payment status" }).click()
  await page.getByRole("option", { name: "Paid", exact: true }).click()
  const filterRequest = page.waitForRequest((request) => new URL(request.url()).searchParams.get("payment_status") === "PAID")
  await page.getByRole("button", { name: "Apply filters" }).click()
  await filterRequest
  await expect(payslips.getByText(finance.pendingReference)).toHaveCount(0)
  await payslips.getByRole("button", { name: "View payslip for April 2026" }).click()
  const slip = page.getByRole("dialog", { name: /Payslip · April 2026/ })
  await expect(slip.getByText("Housing allowance")).toBeVisible()
  const downloaded = page.waitForEvent("download")
  await slip.getByRole("button", { name: "Download PDF" }).click()
  expect((await downloaded).suggestedFilename()).toBe("PS-2026-04.pdf")
  expect(finance.documentAuthorized()).toBe(true)
  await expect(slip.getByRole("button", { name: "Download PDF" })).toBeEnabled()
  await slip.getByRole("button", { name: "Close", exact: true }).click()
  await expect(slip).not.toBeVisible()
})

test("My Finance shows salary history on mobile and preserves the loans bookmark", async ({ page }) => {
  test.setTimeout(240_000)
  await installMyFinanceFixture(page)
  await page.goto("/dashboard/me/finance/history", { waitUntil: "domcontentloaded" })
  await expect(page.getByRole("tab", { name: "Salary History", exact: true })).toHaveAttribute("aria-selected", "true")
  await page.getByRole("textbox", { name: "Payroll year" }).fill("2026")
  await page.getByRole("button", { name: "Show year" }).click()
  const chart = page.getByRole("figure", { name: "Gross and net salary (TZS)" })
  await expect(chart.getByText(/2,300,000/)).toBeVisible()
  await expect(page.getByRole("figure", { name: "Gross and net salary (USD)" })).toBeVisible()
  await expect(page.getByRole("table", { name: "Salary adjustments" }).getByText(/2,000,000/)).toBeVisible()

  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  const historyTable = page.getByRole("table", { name: "Salary history in TZS" })
  await expect.poll(() => historyTable.evaluate((table) => {
    const scrollArea = table.parentElement
    return Boolean(scrollArea && getComputedStyle(scrollArea).overflowX === "auto" && scrollArea.scrollWidth > scrollArea.clientWidth)
  })).toBe(true)
  await historyTable.getByRole("columnheader", { name: "Period", exact: true }).scrollIntoViewIfNeeded()
  await page.screenshot({ path: test.info().outputPath("my-finance-mobile.png"), fullPage: true })

  await page.goto("/dashboard/me/finance/applications", { waitUntil: "domcontentloaded" })
  await expect(page).toHaveURL(/\/dashboard\/me\/finance\/loans$/, { timeout: 60_000 })
  await expect(page.getByRole("heading", { name: "My loans & advances" })).toBeVisible()
})
