import { expect, test, type Locator, type Page } from "@playwright/test"
import type { EnrollmentDetail, EnrollmentPreviewResult } from "../src/lib/payroll-enrollment-api"
import type { FinancePayrollOverview, FinancePayslip } from "../src/lib/my-finance-api"
import type { PeriodReadiness } from "../src/lib/payroll-activation-api"
import type { PayrollReconciliation, PayrollRun } from "../src/lib/payroll-run-api"
import type { PayrollCalendar, PayrollPeriod, PayrollSettings, PayrollSetupStatus, SavePayrollSettingsInput, StatutoryScheme, StatutorySchemeVersion, UpdatePayrollPeriodDatesInput } from "../src/lib/payroll-setup-api"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

test.use({ navigationTimeout: 120_000 })

test("Finance validates and stages an opening obligations file", async ({ page }) => {
  await mockPayroll(page, ["payroll:accounting"], () => detail("ACTIVE"))
  const control = { kind: "HOLD", currency: "TZS", count: 1, amount: "50.00" }
  const uploaded = { reference: "OBLIGATIONS-FIXTURE", go_live_on: "2026-11-01", source_evidence: "Fictional approved register",
    lines: [{ kind: "HOLD", source_reference: "LEGACY-HOLD", currency: "TZS", amount: "50.00", source_on: "2026-10-31" }], controls: [control] }
  let staged = false
  const batch = { id: 79, reference: uploaded.reference, go_live_on: uploaded.go_live_on, source_evidence: uploaded.source_evidence,
    prepared_by: 1, status: "STAGED", controls: [control] }
  await page.route("**/api/opening-balances/obligations", (route) => route.fulfill({ json: { membership_id: 1, batches: staged ? [batch] : [], periods: [], accounts: [] } }))
  await page.route("**/api/opening-balances/obligations/validate", (route) => {
    expect(route.request().postDataJSON()).toEqual(uploaded)
    return route.fulfill({ status: 201, json: { issues: [], totals: [control] } })
  })
  await page.route("**/api/opening-balances/obligations/batches", (route) => {
    staged = true
    return route.fulfill({ status: 201, json: { id: 79, status: "STAGED" } })
  })
  await page.route("**/api/opening-balances/obligations/batches/79", (route) => route.fulfill({ json: { batch,
    lines: [{ id: 81, detail: uploaded.lines[0], remittances: [] }], next_after_id: null } }))
  await page.route("**/api/opening-balances/obligations/batches/79/evidence", (route) => route.fulfill({ json: { batch, lines: uploaded.lines } }))
  await page.goto("/dashboard/payroll/opening-balances", { waitUntil: "domcontentloaded" })
  await page.getByRole("link", { name: "Opening obligations", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Opening obligations" })).toBeVisible({ timeout: 45_000 })
  await expect(page.getByRole("button", { name: "Send for review" })).toBeDisabled()
  await page.getByLabel("Opening obligations JSON file").setInputFiles({ name: "obligations.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(uploaded)) })
  await page.getByRole("button", { name: "Validate file" }).click()
  await expect(page.getByText("obligations.json matches the control totals.")).toBeVisible()
  await page.getByRole("button", { name: "Send for review" }).click()
  await expect(page.getByRole("button", { name: "OBLIGATIONS-FIXTURE · Awaiting review" })).toBeVisible()
  await expect(page.getByRole("cell", { name: /^LEGACY-HOLD/ })).toBeVisible()
  await expect(page.getByRole("button", { name: "Approve and post" })).toHaveCount(0)
  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: "Download reconciliation evidence" }).click()
  expect((await download).suggestedFilename()).toBe("payroll-opening-obligations-79.json")
})

test("Payroll configures the payslip template and release policy", async ({ page }) => {
  await mockPayroll(page, ["payroll:config", "payroll:payslips"], () => detail("ACTIVE"))
  let policy = { title: "Payslip", version: 0, layout: "DETAILED", footer: null, showPaymentDetails: true,
    protectPdf: false, releaseMode: "ON_LOCK", releaseDelayDays: 0, notifyEmail: false, notifySms: false }
  await page.route("**/api/payroll/payslip-issuance", (route) => route.fulfill({ json: { policy, items: [], next_before_id: null } }))
  await page.route("**/api/payroll/payslip-issuance/policy", (route) => {
    const body = route.request().postDataJSON()
    policy = { ...policy, title: body.title, version: 1, protectPdf: body.protect_pdf, releaseMode: body.release_mode }
    return route.fulfill({ json: policy })
  })
  await page.goto("/dashboard/payroll/setup", { waitUntil: "domcontentloaded" })
  await page.getByRole("button", { name: "Payslip issuance", exact: true }).click()
  const drawer = page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "Payslip issuance", exact: true }) })
  await drawer.getByRole("button", { name: "Template and release policy" }).click()
  await drawer.getByLabel("Statement title").fill("Finance salary statement")
  await drawer.getByLabel("Default release").selectOption("MANUAL")
  await drawer.getByLabel("Require a password on PDFs").check()
  const request = page.waitForRequest((req) => req.url().endsWith("/payslip-issuance/policy") && req.method() === "PUT")
  await drawer.getByRole("button", { name: "Save payslip policy" }).click()
  expect((await request).postDataJSON()).toMatchObject({ title: "Finance salary statement", release_mode: "MANUAL", protect_pdf: true })
  await expect(drawer.getByLabel("Statement title")).toHaveValue("Finance salary statement")
})

test("My Finance shows statement YTD and downloads a password-protected payslip", async ({ page }) => {
  await installMyFinanceFixture(page)
  const id = 647
  const row = {
    id, reference: "ISSUE-PROTECTED", period: "2026-11", currency: "TZS", basicSalary: "1000000.00", grossSalary: "1000000.00",
    netSalary: "900000.00", totalDeductions: "100000.00", employerContributions: "50000.00", lines: [], paymentStatus: "PENDING",
    paymentDate: null, publishedAt: "2026-12-01T06:00:00.000Z", releasedAt: "2026-12-01T09:00:00.000Z", issuanceRevision: 2,
    template: { title: "Salary statement", layout: "COMPACT", version: 2, protectPdf: true },
    ytd: [{ basis: "CALENDAR", from: "2026-01-01", through: "2026-11-30", statements: 6, gross: "6000000.00", taxable: null,
      paye: "600000.00", employeeContributions: "0.00", net: "5400000.00" }],
  }
  const password = "FictionalPasswordCode123"
  await page.route(/\/api\/me\/finance\/payslips(?:\?.*)?$/, (route) => route.fulfill({ json: { items: [row], page: 1, limit: 15, total: 1 } }))
  await page.route(`**/api/me/finance/payslips/${id}`, (route) => route.fulfill({ json: row }))
  await page.route("**/api/me/finance/payslips/pdf-password/reset", (route) => route.fulfill({ status: 201, json: { password } }))
  await page.route(`**/api/me/finance/payslips/${id}/download`, (route) => route.fulfill({ status: 201,
    headers: { "content-type": "application/pdf", "content-disposition": 'attachment; filename="protected-statement.pdf"',
      "access-control-expose-headers": "Content-Disposition" }, body: "%PDF-1.7\nfixture" }))
  await page.goto("/dashboard/me/finance/payslips", { waitUntil: "domcontentloaded" })
  await page.getByRole("button", { name: "View payslip for November 2026" }).click()
  const drawer = page.getByRole("dialog", { name: /Salary statement/ })
  await expect(drawer.getByText("Calendar year to date", { exact: true })).toBeVisible()
  await expect(drawer.getByText(/5,400,000/)).toBeVisible()
  await drawer.getByRole("button", { name: "Generate a new PDF password" }).click()
  await drawer.getByRole("button", { name: "Confirm new password" }).click()
  await expect(drawer.getByLabel("Enter your payslip PDF password")).toHaveValue(password)
  const started = page.waitForRequest((req) => req.url().endsWith(`/payslips/${id}/download`))
  const download = page.waitForEvent("download")
  await drawer.getByRole("button", { name: "Download PDF" }).click()
  const request = await started
  expect(request.method()).toBe("POST")
  expect(request.postDataJSON()).toEqual({ password })
  expect((await download).suggestedFilename()).toBe("protected-statement.pdf")
})

test("Finance previews and exports payroll for two authorized companies", async ({ page }) => {
  await mockPayroll(page, ["analytics:reports", "analytics:exports", "payroll:runs-read", "payroll:runs-export"], () => detail("ACTIVE"))
  await page.route("**/api/analytics/payroll-reporting/companies", (route) => route.fulfill({ json: [
    { id: 10, name: "Fixture Mainland", financial_year_start_month: 1, can_export: true },
    { id: 12, name: "Fixture Zanzibar", financial_year_start_month: 7, can_export: true },
  ] }))
  await page.route("**/api/analytics/payroll-reporting/preview", (route) => route.fulfill({ json: {
    page: 1, has_more: false, totals: [{ company: null, currency: "TZS", gross_pay: "1200.00", cash_difference: "600.00" }],
    rows: [{ company: "Fixture Mainland", currency: "TZS", reference: "RUN-101", gross_pay: "1000.00" },
      { company: "Fixture Zanzibar", currency: "TZS", reference: "REPORT-EXIT", gross_pay: "200.00" }],
  } }))
  await page.route("**/api/analytics/payroll-reporting/export", (route) => route.fulfill({
    status: 201, headers: { "content-type": "text/csv", "content-disposition": 'attachment; filename="fixture-payroll.csv"', "access-control-expose-headers": "Content-Disposition" },
    body: "company,currency\nFixture Mainland,TZS\nFixture Zanzibar,TZS",
  }))
  await page.goto("/dashboard/operations/reports?tab=other", { waitUntil: "domcontentloaded" })
  await page.getByRole("tab", { name: "Payroll reporting", exact: true }).click()
  await page.getByRole("checkbox", { name: /Fixture Zanzibar/ }).check()
  const preview = page.waitForRequest((req) => req.url().endsWith("/payroll-reporting/preview"))
  await page.getByRole("button", { name: "Run payroll report" }).click()
  expect((await preview).postDataJSON()).toMatchObject({ company_ids: [10, 12], view: "REGISTER" })
  await expect(page.getByRole("table", { name: "Payroll totals by company and currency" })).toContainText("1200.00")
  await expect(page.getByRole("table", { name: "Payroll register", exact: true })).toContainText("REPORT-EXIT")
  const downloaded = page.waitForEvent("download")
  await page.getByRole("button", { name: "Download CSV" }).click()
  expect((await downloaded).suggestedFilename()).toBe("fixture-payroll.csv")
})

test("deduction workspace records a beneficiary remittance against a collected amount", async ({ page }) => {
  await mockPayroll(page, ["payroll:deductions-read", "payroll:payments-confirm"], () => detail("ACTIVE"))
  const payable = {
    id: 31, employee_no: "DEDUCTION-01", component_code: "UNION", currency: "TZS", amount: "150.00",
    payee_name: "Fixture beneficiary", payee_reference: "FIXTURE-01", due_date: "2026-12-15", collected: true,
    remitted: "0.00", refunded: "0.00", outstanding: "150.00",
  }
  await page.route("**/api/payroll/deduction-categories", (route) => route.fulfill({ json: [] }))
  await page.route(/\/api\/payroll\/employee-deductions(?:\?.*)?$/, (route) => route.fulfill({ json: [] }))
  await page.route("**/api/payroll/deduction-controls", (route) => route.fulfill({ json: { aggregate_percent: "50", protected_net: "100", currency: "TZS" } }))
  await page.route("**/api/payroll/deduction-remittances", (route) => route.request().method() === "POST"
    ? route.fulfill({ status: 201, json: { id: 81 } })
    : route.fulfill({ json: { components: [], payees: [], payables: [payable], journal: [] } }))
  await page.goto("/dashboard/payroll/deductions")
  await page.getByText("Limits, beneficiaries and remittances", { exact: true }).click()
  await page.getByText("Record beneficiary payment", { exact: true }).click()
  await page.getByLabel("Beneficiary", { exact: true }).selectOption({ label: "Fixture beneficiary · FIXTURE-01 · TZS" })
  await page.getByRole("checkbox", { name: "DEDUCTION-01 · UNION" }).check()
  await page.getByLabel("Amount for DEDUCTION-01 UNION").fill("125.00")
  await page.getByLabel("Payment date").fill("2026-12-12")
  await page.getByLabel("Bank or receipt reference").fill("FIXTURE-REMITTANCE")
  await page.getByLabel("Payment evidence").fill("Matched bank statement line")
  const sent = page.waitForRequest((request) => request.url().endsWith("/api/payroll/deduction-remittances") && request.method() === "POST")
  await page.getByRole("button", { name: "Record remittance", exact: true }).click()
  expect((await sent).postDataJSON()).toEqual({ paid_on: "2026-12-12", reference: "FIXTURE-REMITTANCE", evidence: "Matched bank statement line", items: [{ payable_id: 31, amount: "125.00" }] })
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible()
})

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
  // Keep the dev connection available for hydration while the test owns navigation.
  await page.routeWebSocket(/\/_next\/hmr(?:\?|$)/, (route) => {
    route.connectToServer().onMessage((message) => {
      if (typeof message === "string" && /"type"\s*:\s*"(reloadPage|serverComponentChanges|staticParamsChanged|addedPage|removedPage|middlewareChanges|restart)"/.test(message)) return
      route.send(message)
    })
  })
  const actor = await installDashboardFixture(page, "company", grants)
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    if (/\/api\/payroll\/employees\/\d+\/source-data$/.test(path)) return route.fulfill({ json: {
      taxDetails: [], memberships: [], schemes: [], maskedTin: null,
      payrollNumber: employee.employeeNumber, externalPayrollNumber: null,
    } })
    if (path === "/api/auth/session")
      return route.fulfill({ json: { ...actor, companyWidePermissions: grants } })
    if (["/api/users/me", "/api/auth/me"].includes(path))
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
  return actor
}

test("Payroll setup approver can approve their own statutory version", async ({ page }) => {
  const actor = await mockPayroll(page, ["payroll:config-read", "payroll:setup-approve"], () => detail("DRAFT"))
  let version: StatutorySchemeVersion = {
    id: 55, schemeId: 9, version: 1, versionNumber: 1, status: "PENDING_APPROVAL",
    effectiveFrom, effectiveTo: null, createdAt: stamp, updatedAt: stamp,
    calculationMethod: "PERCENTAGE", calculationBase: "GROSS", employeeRate: "10", employerRate: "10",
    baseCeiling: null, contributionFrequency: "MONTHLY", applicability: "ALL_EMPLOYEES",
    eligibilityRules: null, deductBeforePaye: true, membershipNumberRequired: false,
    generatesLiability: true, legalReference: null, changeReason: null, requiresVerification: true,
    createdByCompanyUserId: actor.companyMembershipId!, submittedByCompanyUserId: actor.companyMembershipId!,
    submittedAt: stamp, approvedByCompanyUserId: null, approvedAt: null, rejectionReason: null, taxBands: [],
  }
  const scheme: Omit<StatutoryScheme, "versions"> = {
    id: 9, code: "PENSION", name: "Workplace pension", schemeType: "PENSION", jurisdictionCode: "TZ_MAINLAND",
    employeeComponentCode: null, employerComponentCode: null, isActive: false, description: null,
    current_version_id: null, pending_version_id: version.id, version: 1, createdAt: stamp, updatedAt: stamp,
  }
  await page.route("**/api/payroll/setup/statutory/schemes", (route) =>
    route.fulfill({ json: [{ ...scheme, versions: [version] }] })
  )
  await page.route("**/api/payroll/setup/statutory/versions/55/approve", (route) => {
    expect(route.request().postDataJSON()).toEqual({ rates_verified: true })
    version = { ...version, status: "APPROVED", approvedAt: stamp }
    return route.fulfill({ status: 201, json: version })
  })
  await page.goto("/dashboard/payroll/setup?step=statutory", { waitUntil: "domcontentloaded" })
  await page.getByRole("row", { name: /Workplace pension/ }).click({ timeout: 60_000 })
  await page.getByRole("button", { name: "Approve", exact: true }).click()
  const approval = page.getByRole("dialog", { name: "Approve PENSION version 1" })
  await expect(approval.getByRole("button", { name: "Approve version" })).toBeDisabled()
  await approval.getByRole("checkbox", { name: /I have verified/ }).check()
  await approval.getByRole("button", { name: "Approve version" }).click()
  await expect(approval).not.toBeVisible()
})

test("General settings opens for a company without payroll settings and supports saving, activation and changes", async ({ page }) => {
  await mockPayroll(page, ["payroll:config-read", "payroll:config"], () => detail("DRAFT"))
  const defaults = {
    countryCode: "TZ", jurisdictionCode: "TZ_MAINLAND", currency: "TZS", payrollFrequency: "MONTHLY",
    financialYearStartMonth: 1, paymentDay: 25, cutoffDay: 20, prorationMethod: "CALENDAR_DAYS",
    weeklyPaymentDay: 5, weeklyCutoffDay: 3, fortnightlyPaymentDay: 12, fortnightlyCutoffDay: 10,
    employerSector: null, decimalPrecision: 2, paymentMethod: "BANK_TRANSFER", negativeNetSalaryPolicy: "BLOCK_PAYROLL",
    payrollApprovalRequired: true, salaryStructureApprovalRequired: true, automaticEmployeeEnrollment: false, allowSelfApproval: false,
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
      paymentDay: input.payment_day, employerSector: input.employer_sector, allowSelfApproval: input.allow_self_approval,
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

  const paymentDay = page.getByRole("spinbutton", { name: /^Monthly payment day\b/ })
  const save = page.getByRole("button", { name: /Save (suggested defaults|settings)/i })
  const activate = page.getByRole("button", { name: "Activate settings" })
  const sector = page.getByRole("combobox", { name: "Employer sector" })
  const selfApproval = page.getByRole("switch", { name: "Allow self-approval" })
  const saveChanges = () => Promise.all([
    page.waitForResponse((response) => response.url().endsWith("/api/payroll/setup/settings") && response.request().method() === "PUT"),
    save.click(),
  ])
  await expect(paymentDay).toHaveValue("25")
  await expect(selfApproval).not.toBeChecked()
  await expect(activate).not.toBeVisible()
  await expect(save).toBeEnabled()
  await saveChanges()
  await expect(activate).toBeEnabled()
  expect(writes[0]).toMatchObject({ expected_version: 0, currency: "TZS", payment_day: 25, cutoff_day: 20, allow_self_approval: false })

  await activate.click()
  await expect(page.getByText(/^Active since /)).toBeVisible()
  await page.reload({ waitUntil: "domcontentloaded" })
  await expect(page.getByText(/^Active since /)).toBeVisible({ timeout: 60_000 })
  await paymentDay.fill("26")
  await selfApproval.check()
  await sector.click()
  await page.getByRole("option", { name: "Private", exact: true }).click()
  await saveChanges()
  expect(writes[1]).toMatchObject({ expected_version: 2, payment_day: 26, employer_sector: "PRIVATE", allow_self_approval: true })
  await page.reload({ waitUntil: "domcontentloaded" })
  await expect(paymentDay).toHaveValue("26", { timeout: 60_000 })
  await expect(sector).toHaveText("Private")
  await expect(selfApproval).toBeChecked()

  await selfApproval.uncheck()
  await sector.click()
  await page.getByRole("option", { name: "Not set", exact: true }).click()
  await saveChanges()
  expect(writes[2]).toMatchObject({ expected_version: 3, payment_day: 26, employer_sector: null, allow_self_approval: false })
  await page.reload({ waitUntil: "domcontentloaded" })
  await expect(paymentDay).toHaveValue("26", { timeout: 60_000 })
  await expect(sector).toHaveText("Not set")
  await expect(selfApproval).not.toBeChecked()
  await expect(save).toBeDisabled()
})

test("setup overview uses compact equal cards and preserves details in list and table views", async ({ page }) => {
  await mockPayroll(page, ["payroll:config-read"], () => detail("DRAFT"))
  const calendarName = "Alliance Monthly Calendar"
  const stepTitles = [
    ["general", "General settings", { currency: "TZS", payment_day: 26, cutoff_day: 20 }, "TZS"],
    ["calendars", "Payroll calendars", { calendars: 3, active: 2, periods: 24, selected_calendar: calendarName, target_period: "January 2027" }, "January 2027"],
    ["statutory", "Statutory configuration", { schemes: 18, approved_effective: 15, pending_approval: 3 }, "15"],
    ["components", "Salary components", { active: 34, earnings: 22, deductions: 10, employer_contributions: 2 }, "34"],
    ["grades", "Salary grades", { active: 12 }, "12"],
    ["structures", "Salary structures", { structures: 17, active: 14, pending_approval: 3 }, "14"],
    ["policies", "Payroll policies", { configured: 11, total: 11 }, "11"],
    ["accounting", "Accounting and approvals", { mapped_components: 34, unmapped_components: 0, approval_levels: 2 }, "34"],
  ] as const
  // Shortcut cards after the eight steps; Arrears policy needs payroll:config, which this user lacks.
  const extraTitles = ["PAYE", "Pension"]
  const issue = "Select the correct employer sector in General settings so payroll can apply the appropriate pension scheme before employee enrollment."
  const warning = "Review the statutory rates against the authorised schedule and confirm the effective date before approving them for production payroll."
  const setupStatus: PayrollSetupStatus = {
    complete: false,
    target_date: effectiveFrom,
    completed_steps: 7,
    steps: [...stepTitles].reverse().map(([key, title, summary]) => ({
      key,
      title,
      complete: key !== "general",
      issues: key === "general" ? [issue] : [],
      warnings: key === "statutory" ? [warning] : [],
      summary,
    })),
  }
  await page.route("**/api/payroll/setup/status", (route) => route.fulfill({ json: setupStatus }))

  await page.goto("/dashboard/payroll/setup", { waitUntil: "domcontentloaded" })
  const viewPicker = page.getByRole("tablist", { name: "Payroll setup checklist view" })
  const grid = viewPicker.getByRole("tab", { name: "Grid view" })
  const list = viewPicker.getByRole("tab", { name: "List view" })
  const table = viewPicker.getByRole("tab", { name: "Table view" })
  const compactChecklist = page.getByRole("region", { name: "Payroll setup checklist", exact: true })
  const cards = compactChecklist.locator(":scope > button")
  const chipSelector = ":scope > div:nth-child(2) > span"
  const payrollDate = page.getByText("Payroll date", { exact: true }).locator("..").locator("input")
  const checklist = (role: "list" | "table") => page.getByRole(role, { name: "Payroll setup checklist", exact: true })
  async function expectDetailedChecklist(role: "list" | "table") {
    const records = checklist(role)
    const openActions = records.getByRole("button", { name: /^Open / })
    await expect(openActions).toHaveCount(stepTitles.length + extraTitles.length)
    expect(await openActions.evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label"))))
      .toEqual([...stepTitles.map(([, title]) => `Open ${title}`), ...extraTitles.map((title) => `Open ${title}`)])
    await expect(records.getByText(issue, { exact: true })).toBeVisible()
    await expect(records.getByText(warning, { exact: true })).toBeVisible()
    await expect(records.getByText(/TZS/)).toBeVisible()
    await expect(records).toContainText(calendarName)
  }

  await expect(grid).toHaveAttribute("aria-selected", "true")
  await expect(cards).toHaveCount(stepTitles.length + extraTitles.length)
  for (const [offset, title] of extraTitles.entries()) {
    await expect(cards.nth(stepTitles.length + offset)).toHaveAccessibleName(new RegExp(`^${title}(?:\\s|$)`))
  }
  await expect(payrollDate).toHaveValue(/2027/)
  const originalPayrollDate = await payrollDate.inputValue()
  for (const [index, [key, title, , summaryValue]] of stepTitles.entries()) {
    const card = cards.nth(index)
    await expect(card).toHaveAccessibleName(new RegExp(`^${index + 1}\\. ${title}(?:\\s|$)`))
    await expect(card.getByText(`${index + 1}. ${title}`, { exact: true })).toBeVisible()
    await expect(card.getByText(new RegExp(`\\b${summaryValue}\\b`))).toBeVisible()
    const status = key === "general" ? "Needs attention" : key === "statutory" ? "Complete with warnings" : "Complete"
    await expect(card.getByText(status, { exact: true })).toBeVisible()
  }
  await expect(compactChecklist).not.toContainText(issue)
  await expect(compactChecklist).not.toContainText(warning)
  await expect(compactChecklist).not.toContainText(calendarName)
  await expect(cards.nth(0).locator(chipSelector).first()).toHaveText(/^Issues\s*1$/)
  await expect(cards.nth(2).locator(chipSelector).first()).toHaveText(/^Warnings\s*1$/)

  for (const { width, height, columns } of [
    { width: 1440, height: 900, columns: 3 },
    { width: 820, height: 1180, columns: 2 },
    { width: 390, height: 844, columns: 1 },
  ]) {
    await page.setViewportSize({ width, height })
    const layout = await compactChecklist.evaluate((element) => {
      const boxes = Array.from(element.children, (card) => card.getBoundingClientRect())
      return {
        columns: getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/).length,
        widths: boxes.map(({ width }) => width),
        heights: boxes.map(({ height }) => height),
        pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
      }
    })
    expect(layout.columns).toBe(columns)
    expect(Math.max(...layout.widths) - Math.min(...layout.widths)).toBeLessThanOrEqual(1)
    expect(Math.max(...layout.heights) - Math.min(...layout.heights)).toBeLessThanOrEqual(1)
    expect(layout.pageOverflow).toBeLessThanOrEqual(1)
  }
  expect(await cards.evaluateAll((buttons, selector) => buttons.map((button) =>
    button.querySelectorAll(selector).length,
  ), chipSelector)).toEqual([2, 1, 2, 1, 1, 1, 1, 1, 0, 0])

  await page.setViewportSize({ width: 1440, height: 900 })
  await compactChecklist.screenshot({ path: test.info().outputPath("payroll-setup-overview.png") })
  await compactChecklist.getByRole("button", { name: /^2\. Payroll calendars/ }).click()
  await expect(page).toHaveURL(/\?step=calendars$/)
  await expect(page.getByRole("heading", { name: "Payroll calendars", exact: true })).toBeVisible()
  await page.getByRole("tab", { name: "Overview", exact: true }).click()
  await expect(grid).toHaveAttribute("aria-selected", "true")
  await expect(payrollDate).toHaveValue(originalPayrollDate)

  await list.click()
  await expect(list).toHaveAttribute("aria-selected", "true")
  await expectDetailedChecklist("list")
  await table.click()
  await expect(table).toHaveAttribute("aria-selected", "true")
  await expect(checklist("table").getByRole("row")).toHaveCount(stepTitles.length + extraTitles.length + 1)
  await expectDetailedChecklist("table")

  await checklist("table").getByRole("button", { name: "Open Payroll calendars" }).click()
  await expect(page).toHaveURL(/\?step=calendars$/)
  await expect(page.getByRole("heading", { name: "Payroll calendars", exact: true })).toBeVisible()
  await page.getByRole("tab", { name: "Overview", exact: true }).click()
  await expect(table).toHaveAttribute("aria-selected", "true")
  await page.reload({ waitUntil: "domcontentloaded" })
  await expect(table).toHaveAttribute("aria-selected", "true", { timeout: 60_000 })
  await expectDetailedChecklist("table")
  await expect(payrollDate).toHaveValue(originalPayrollDate)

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
  await expect(page.getByText(/Company payroll configuration is complete for/)).toBeVisible({ timeout: 60_000 })
  await expect(page.getByRole("region", { name: "Payroll setup checklist" }).locator(":scope > button")).toHaveCount(10)

  await page.goto("/dashboard/payroll/enrollment/17", { waitUntil: "domcontentloaded" })
  await expect(page.getByRole("navigation", { name: "Enrollment steps" }).getByRole("button")).toHaveCount(10, { timeout: 60_000 })
  await page.getByRole("button", { name: /Statutory information/ }).click()
  const taxId = page.getByRole("textbox", { name: "Verified tax ID (TIN)" })
  await expect(taxId).toHaveValue("••••6789")
  await expect(taxId).toHaveAttribute("readonly", "")
  await expect(page.getByRole("link", { name: "Open employee identifications" })).toHaveAttribute("href", "/dashboard/employees/profile/AICL%2F125?missing=identifications")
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

test("payroll calendar keeps locked periods read-only and resets scheduled period dates", async ({ page }) => {
  await mockPayroll(page, ["payroll:config-read", "payroll:config"], () => detail("DRAFT"))
  const calendar: PayrollCalendar = {
    id: 10, version: 5, createdAt: stamp, updatedAt: stamp, code: "MONTHLY", name: "Monthly payroll 2027",
    frequency: "MONTHLY", startDate: effectiveFrom, endDate: "2027-02-28", paymentDay: 25, cutoffDay: 20,
    nonWorkingDayRule: "PREVIOUS_WORKING_DAY", monthRules: [], status: "ACTIVE", isDefault: true,
    number_of_periods: 2, period_status_counts: { LOCKED: 1, SCHEDULED: 1 },
  }
  const locked: PayrollPeriod = {
    id: 100, calendarId: calendar.id, version: 2, createdAt: stamp, updatedAt: stamp, sequence: 1,
    code: "2027-01", name: "January 2027", startDate: effectiveFrom, endDate: "2027-01-31",
    cutoffDate: "2027-01-20", paymentDate: "2027-01-25", status: "LOCKED", dateAdjustments: [],
    datesOverridden: false, overrideReason: null, overriddenAt: null,
  }
  let scheduled: PayrollPeriod = {
    ...locked, id: 101, version: 3, sequence: 2, code: "2027-02", name: "February 2027",
    startDate: "2027-02-01", endDate: "2027-02-28", cutoffDate: "2027-02-19", paymentDate: "2027-02-24",
    status: "SCHEDULED", datesOverridden: true, overrideReason: "Bank closure", overriddenAt: stamp,
  }
  let resetRequest: UpdatePayrollPeriodDatesInput | undefined
  await page.route("**/api/payroll/setup/calendars", (route) => route.fulfill({ json: [calendar] }))
  await page.route("**/api/payroll/setup/calendars/10/periods", (route) => route.fulfill({ json: [locked, scheduled] }))
  await page.route("**/api/payroll/setup/calendars/10/periods/101/dates", async (route) => {
    resetRequest = route.request().postDataJSON() as UpdatePayrollPeriodDatesInput
    scheduled = { ...scheduled, version: 4, paymentDate: "2027-02-25", datesOverridden: false, overrideReason: null, overriddenAt: null }
    await route.fulfill({ json: scheduled })
  })

  await page.goto("/dashboard/payroll/setup?step=calendars", { waitUntil: "domcontentloaded" })
  const calendarTable = page.getByRole("table", { name: "Payroll calendars" })
  await calendarTable.getByRole("row", { name: /Monthly payroll 2027/ }).click()
  const periodTable = page.getByRole("table", { name: "Payroll periods" })
  await expect(periodTable.getByRole("columnheader", { name: "Dates", exact: true })).toBeVisible()
  const lockedRow = periodTable.getByRole("row", { name: /January 2027/ })
  await expect(lockedRow).toBeVisible()
  await expect(lockedRow).not.toHaveAttribute("tabindex", "0")
  const scheduledRow = periodTable.getByRole("row", { name: /February 2027/ })
  await expect(scheduledRow).toHaveAttribute("tabindex", "0")
  await scheduledRow.press("Enter")
  const editor = page.getByRole("dialog", { name: "February 2027 dates" })
  await expect(editor.getByRole("textbox", { name: /Reason/ })).toHaveValue("Bank closure")
  await editor.getByRole("button", { name: "Use calendar rules" }).click()
  await expect(editor).not.toBeVisible()
  await expect(scheduledRow).not.toContainText("Dates set by HR")
  expect(resetRequest).toEqual({ expected_version: 3, reset: true })
})

test("earnings setup sends a dated change for review in the existing component drawer", async ({ page }) => {
  test.setTimeout(240_000)
  await mockPayroll(page, ["payroll:config-read", "payroll:config"], () => detail("DRAFT"))
  const component = {
    id: 1, code: "TRANSPORT", name: "Transport allowance", category: "EARNING", calculationMethod: "FIXED_AMOUNT",
    defaultAmount: "50000", frequency: "MONTHLY", includeInGross: true, includeInPaye: true, includeInPension: true,
    includeInSdl: true, includeInWcf: true, allowEmployeeOverride: true, prorate: true, showOnPayslip: true,
    status: "ACTIVE", displayOrder: 1, version: 1,
  }
  await page.route("**/api/payroll/setup/components", (route) => route.fulfill({ json: [component] }))
  await page.route("**/api/payroll/setup/statutory/schemes", (route) => route.fulfill({ json: [] }))
  await page.route("**/api/payroll/setup/components/1", (route) => route.fulfill({
    json: { ...component, pendingRule: { id: 9, status: "PENDING", effectiveFrom, settings: { ...component, defaultAmount: "60000" } } },
  }))
  await page.goto("/dashboard/payroll/setup?step=components", { waitUntil: "domcontentloaded" })
  await page.getByRole("row", { name: /Transport allowance/ }).click({ timeout: 60000 })
  await page.getByLabel("Effective from").fill(effectiveFrom)
  await page.getByLabel("Default amount").fill("60000")
  const saved = page.waitForRequest((request) => request.url().endsWith("/components/1") && request.method() === "PUT")
  await page.getByRole("button", { name: "Send for approval" }).click()
  expect((await saved).postDataJSON()).toMatchObject({ code: "TRANSPORT", effective_from: effectiveFrom, default_amount: "60000" })
  await expect(page.getByRole("row", { name: /Transport allowance.*Pending/i })).toBeVisible()
})

test("payroll imports approved earnings as drafts from the period drawer", async ({ page }) => {
  test.setTimeout(240_000)
  await mockPayroll(page, ["payroll:periods-read", "payroll:runs-read", "payroll:inputs"], () => detail("ACTIVE"))
  const period: PeriodReadiness = {
    id: 4, calendarId: 10, sequence: 1, name: "January 2027", status: "OPEN", version: 3,
    startDate: effectiveFrom, endDate: "2027-01-31", cutoffDate: "2027-01-21", paymentDate: "2027-01-25",
    openedAt: stamp, ready: true, blockingIssues: [], setup: { complete: true, incompleteSteps: [] },
    totals: { activeEnrollments: 1, ready: 1, withErrors: 0, withWarnings: 0, onHold: 0, awaitingActivation: 0, activeEmployeesNotEnrolled: 0 },
    employees: [], notEnrolled: [],
  }
  await page.route(/\/api\/payroll\/activation\/periods(?:\?.*)?$/, (route) => route.fulfill({ json: [period] }))
  await page.route("**/api/payroll/activation/periods/4/readiness", (route) => route.fulfill({ json: period }))
  await page.route("**/api/payroll/runs/periods/4", (route) => route.fulfill({ json: null }))
  await page.route("**/api/payroll/runs/periods/4/import-earnings", (route) => {
    expect(route.request().postDataJSON()).toEqual({
      source: "SALES", entries: [{ employee_id: 125, component_code: "COMMISSION", amount: "85000", source_reference: "SALES-125" }],
    })
    return route.fulfill({ status: 201, json: { created: [1], existing: [] } })
  })
  await page.goto("/dashboard/payroll/activation?tab=periods", { waitUntil: "domcontentloaded" })
  await page.getByRole("row").filter({ hasText: period.name }).click({ timeout: 60_000 })
  const dialog = page.getByRole("dialog", { name: period.name })
  await dialog.getByText("Import approved earnings", { exact: true }).click()
  await dialog.getByLabel("Source code").fill("SALES")
  await dialog.getByLabel("Approved earnings rows").fill("125,COMMISSION,85000,SALES-125")
  await dialog.getByRole("button", { name: "Import as drafts" }).click()
  await expect(dialog.getByText("1 payroll drafts created. 0 already imported.")).toBeVisible()
})

test("populated payroll setup tables stay aligned across desktop, laptop, tablet and phone", async ({ page }) => {
  test.setTimeout(240_000)
  await mockPayroll(page, ["payroll:config-read", "payroll:config"], () => detail("DRAFT"))
  const longName = "Regional compensation and payroll for finance and operations employees"
  const reference = "REGIONAL_COMPENSATION_AND_PAYROLL_REFERENCE_WITHOUT_SPACES"
  const grade = {
    id: 1, code: "G08", name: longName, currency: "TZS", minimumAmount: "350000.00",
    midpointAmount: "600000.00", maximumAmount: "2500000.00", status: "ACTIVE",
  }
  const account = { id: 1, code: reference, name: longName, accountType: "EXPENSE", status: "ACTIVE" }
  const fixture: Record<string, unknown> = {
    settings: {
      configured: true,
      settings: { jurisdictionCode: "TZ_MAINLAND" },
      options: { jurisdictions: ["TZ_MAINLAND", "TZ_ZANZIBAR"] },
    },
    calendars: [{
      id: 1, code: "MONTHLY", name: longName, frequency: "MONTHLY", startDate: effectiveFrom, endDate: "2027-12-31",
      paymentDay: 25, cutoffDay: 20, status: "ACTIVE", isDefault: true, number_of_periods: 12,
    }],
    "statutory/schemes": [{
      id: 1, code: "NSSF", name: longName, schemeType: "PENSION", jurisdictionCode: "TZ_MAINLAND", isActive: true, current_version_id: 2,
      versions: [{ id: 2, versionNumber: 1, status: "APPROVED", effectiveFrom, calculationMethod: "PERCENTAGE", calculationBase: "PENSIONABLE", employeeRate: "15.25", employerRate: "20.50" }],
    }],
    components: [{
      id: 1, code: "TRANSPORT", name: longName, category: "EARNING", calculationMethod: "EMPLOYEE_SPECIFIC",
      includeInGross: true, includeInPaye: true, includeInPension: true, includeInSdl: true, includeInWcf: true,
      allowEmployeeOverride: true, prorate: true, showOnPayslip: true, status: "ACTIVE", displayOrder: 1,
    }],
    grades: [grade],
    "salary-structures": [{
      id: 1, code: "STR003", name: longName, salaryGrade: grade, currency: "TZS", versionNumber: 1, effectiveFrom,
      minimumBasic: "900000.00", maximumBasic: "2500000.00", status: "ACTIVE", is_current: true, component_count: 14,
    }],
    policies: [{
      definition: { key: "SICK_LEAVE", label: "Sick leave", description: longName, treatments: [{ value: "PAID", label: longName }], defaultTreatment: "PAID" },
      policy: { treatment: "PAID", effectiveFrom, isActive: true },
    }],
    "gl-accounts": [account],
    "accounting-mappings": { mappings: [{ componentId: 1, debitAccount: account, creditAccount: account }] },
    "approval-workflows/EMPLOYEE_ENROLLMENT": null,
    "approval-workflows/ARREARS": null,
    "approval-workflows/RECOVERY": null,
    "approval-workflows/PAYROLL_RUN": {
      id: 1, version: 1, isActive: true,
      levels: [{ id: 1, level_order: 1, name: "Review", approver_type: "ROLE", role_id: 6, company_user_id: null }],
    },
    "approval-workflows/approver-options": { roles: [{ id: 6, name: "PAYROLL_REVIEWER", display_name: "Payroll Reviewer", can_review_run: true }], users: [] },
  }
  await page.route("**/api/payroll/setup/**", async (route) => {
    const key = new URL(route.request().url()).pathname.split("/api/payroll/setup/")[1]
    if (!Object.hasOwn(fixture, key)) return route.fallback()
    return route.fulfill({ json: fixture[key] })
  })

  const steps = [
    ["2. Calendars", "Payroll calendars"],
    ["3. Statutory", "Statutory schemes"],
    ["Pension", "Pension schemes"],
    ["4. Components", "Earnings components"],
    ["5. Grades", "Salary grades"],
    ["6. Structures", "Salary structures"],
    ["7. Policies", "Payroll policies"],
    ["8. Accounting & approvals", "GL posting rules"],
    ["8. Accounting & approvals", "GL accounts"],
  ]
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto("/dashboard/payroll/setup?step=accounting", { waitUntil: "domcontentloaded" })
  const rail = page.getByRole("tablist", { name: "Payroll setup steps" })
  const accounting = rail.getByRole("tab", { name: "8. Accounting & approvals" })
  await expect(accounting).toHaveAttribute("aria-selected", "true", { timeout: 60_000 })
  await expect(page.getByRole("combobox", { name: "Reviewer" })).toHaveText(/Payroll Reviewer/)
  await expect(page.getByRole("combobox", { name: "Approver" })).toHaveText("Unassigned")
  await expect.poll(() => accounting.evaluate((tab) => tab.getBoundingClientRect().right <= tab.parentElement!.getBoundingClientRect().right + 1)).toBe(true)

  for (const [width, height] of [[360, 740], [768, 1024], [1280, 800], [1600, 1000]]) {
    await page.setViewportSize({ width, height })

    for (const [tab, tableName] of steps) {
      await rail.getByRole("tab", { name: tab, exact: true }).click()
      const table = page.getByRole("table", { name: tableName, exact: true })
      await expect(table.getByRole("row").nth(1)).toBeVisible()
      const measurements = await table.evaluate((element: HTMLTableElement) => {
        const region = element.parentElement!
        const panel = element.closest<HTMLElement>('[role="tabpanel"]')!
        const header = element.tHead!.rows[0].cells
        const range = document.createRange()
        const clipped = Array.from(element.tBodies[0].rows).flatMap((row) => Array.from(row.cells).flatMap((cell, index) => {
          const bounds = cell.getBoundingClientRect()
          const heading = header[index].getBoundingClientRect()
          if (Math.abs(bounds.left - heading.left) > 1 || Math.abs(bounds.width - heading.width) > 1) return ["misaligned header"]
          const nodes = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT)
          for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
            if (!node.textContent?.trim() || node.parentElement?.getAttribute("aria-hidden") === "true") continue
            range.selectNodeContents(node)
            if ([...range.getClientRects()].some((rect) => rect.width > 0 && (rect.left < bounds.left - 1 || rect.right > bounds.right + 1))) {
              return [node.textContent]
            }
          }
          return []
        }))
        return { clipped, tableOverflow: region.scrollWidth - region.clientWidth, pageOverflow: panel.scrollWidth - panel.clientWidth }
      })
      expect(measurements.clipped, `${width}px ${tableName}`).toEqual([])
      expect(measurements.pageOverflow, `${width}px ${tableName}`).toBeLessThanOrEqual(1)
      if (width === 360 && tableName === "Salary structures") {
        expect(measurements.tableOverflow).toBeGreaterThan(0)
        const scrollArea = page.getByRole("region", { name: "Salary structures scroll area" })
        await scrollArea.focus()
        await page.keyboard.press("ArrowRight")
        await expect.poll(() => scrollArea.evaluate((region) => region.scrollLeft)).toBeGreaterThan(0)
      }
      if (width === 1600) expect(measurements.tableOverflow, tableName).toBeLessThanOrEqual(1)
    }

    await rail.getByRole("tab", { name: "2. Calendars" }).click()
    await page.getByRole("button", { name: "New calendar" }).click()
    const drawer = page.getByRole("dialog", { name: "New payroll calendar" })
    await expect(drawer).toBeVisible()
    await drawer.getByRole("button", { name: "Add month rule" }).click()
    const month = drawer.getByRole("combobox", { name: "Month", exact: true })
    await month.click()
    await expect(page.getByRole("option", { name: "December", exact: true })).toBeVisible()
    await page.keyboard.press("Escape")
    const body = drawer.locator('[data-slot="app-drawer-body"]')
    expect(await body.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1)
    if (width === 360) expect((await drawer.boundingBox())?.width).toBeCloseTo(width, 0)
    await expect(drawer.getByRole("button", { name: "Create calendar" })).toBeInViewport()
    await drawer.getByRole("button", { name: "Cancel", exact: true }).click()
    await expect(drawer).toBeHidden()
  }
})

test("assigned reviewer can review their submitted simulation when self-approval is allowed", async ({ page }) => {
  let enrollment = detail("PENDING_APPROVAL", true)
  const actor = await mockPayroll(page, [], () => enrollment)
  enrollment = {
    ...enrollment,
    createdByCompanyUserId: actor.companyMembershipId ?? null,
    submittedByCompanyUserId: actor.companyMembershipId ?? null,
  }
  await page.goto("/dashboard/payroll/approvals/17", { waitUntil: "domcontentloaded" })
  await expect(page.getByText(/self-approval is allowed/i)).toBeVisible({ timeout: 60_000 })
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

test("HR records a reason when overriding the assigned payroll review and Treasury records wage evidence", async ({ page }) => {
  const actor = await mockPayroll(page, ["payroll:periods-read", "payroll:runs-read", "payroll:runs-export",
    "payroll:payments-confirm", "payroll:workflow-manage", "payroll:workflow-override"], () => detail("ACTIVE"))
  const period: PeriodReadiness = {
    id: 4, calendarId: 10, sequence: 1, name: "January 2027", status: "PROCESSING", version: 3,
    startDate: effectiveFrom, endDate: "2027-01-31", cutoffDate: "2027-01-21", paymentDate: "2027-01-25", openedAt: stamp,
    ready: false, blockingIssues: [], setup: { complete: true, incompleteSteps: [] },
    totals: { activeEnrollments: 1, ready: 1, withErrors: 0, withWarnings: 0, onHold: 0, awaitingActivation: 0, activeEmployeesNotEnrolled: 0 },
    employees: [{ employee, enrollmentId: 17, status: "ACTIVE", ready: true, errorCount: 0, warningCount: 0, onHold: false, firstError: null, contractWarning: null }],
    notEnrolled: [],
  }
  const batch: PayrollRun & { workflow: NonNullable<PayrollRun["workflow"]> } = {
    id: 16, version: 7, preparedBy: actor.companyMembershipId ?? 19, status: "CALCULATED",
    results: [{
      employeeId: employee.id, currency: "TZS", basicSalary: "1400000.00", grossSalary: "1550000.00",
      netSalary: "1495000.00", totalDeductions: "55000.00",
      proration: {
        method: "CALENDAR_DAYS", periodStart: period.startDate, periodEnd: period.endDate,
        hireDate: "2027-01-04", payableFrom: "2027-01-04", payableTo: period.endDate,
        monthlyBasicSalary: "1550000.00", periodDays: 31, eligibleDays: 28, divisor: 31, percentage: "90.32",
      },
      lines: [
        { category: "BASIC", code: "BASIC", label: "Basic salary", amount: "1400000.00" },
        { category: "ALLOWANCE", code: "TRANSPORT", label: "Transport allowance", amount: "150000.00" },
        { category: "PAYE", code: "PAYE", label: "Income tax", amount: "55000.00" },
      ],
      journal: [], recoveries: [],
    }],
    workflow: { levels: [{ levelOrder: 1, name: "Review" }], canReview: false, canApprove: false, canOverride: true, canLock: false, overrides: [] },
  }
  await page.route(/\/api\/payroll\/activation\/periods(?:\?.*)?$/, (route) => route.fulfill({ json: [period] }))
  await page.route("**/api/payroll/activation/periods/4/readiness", (route) => route.fulfill({ json: period }))
  await page.route("**/api/payroll/runs/periods/4", (route) => route.fulfill({ json: batch }))
  await page.route("**/api/payroll/runs/periods/4/report.xlsx", (route) => route.fulfill({
    body: "report file",
    headers: {
      "access-control-expose-headers": "Content-Disposition",
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": 'attachment; filename="payroll-2027-01-01-period-4.xlsx"',
    },
  }))
  const wageRelease = {
    id: 7, employee_id: employee.id, employee_name: employee.fullName,
    period_id: 4, period_name: period.name, effective_from: period.startDate, effective_to: period.endDate,
    source_hold_id: 5, source_hold_reference: "NOV-HOLD", run_id: null, evidence_id: null,
    entry_mode: "AMOUNT", status: "APPROVED", value: "150000.00", currency: "TZS", reference: "JAN-RELEASE",
    reason: "Approved release", authority_reference: "AUTH-5", posted_amount: "150000.00", paid_amount: "0.00",
    outstanding: null, available_to_release: null, direct_release: true, receipts: [] as Record<string, unknown>[],
  }
  await page.route("**/api/payroll/runs/periods/4/wage-adjustments", (route) => route.fulfill({ json: [wageRelease] }))
  await page.route("**/api/payroll/runs/periods/4/wage-adjustments/7/receipts", (route) => {
    const receipt = route.request().postDataJSON()
    expect(receipt).toMatchObject({ reference: "TREASURY-FIXTURE-7", amount: "150000.00", failed: false })
    wageRelease.paid_amount = receipt.amount
    wageRelease.receipts = [{ ...receipt, id: 100, reverses_id: null }]
    return route.fulfill({ status: 201, json: wageRelease })
  })
  await page.route("**/api/payroll/runs/periods/4/wage-adjustments.xlsx", (route) => route.fulfill({
    body: "wage reports",
    headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  }))
  await page.route("**/api/payroll/runs/periods/4/override", (route) => {
    const { reason } = route.request().postDataJSON() as { reason: string }
    batch.version++
    const override = { actorCompanyUserId: batch.preparedBy, at: stamp, id: 1, reason, stage: "Review", version: 7 }
    batch.workflow.levels[0].decision = { companyUserId: batch.preparedBy, at: stamp, overrideReason: reason }
    batch.workflow.overrides.push(override)
    batch.workflow.canOverride = false
    batch.workflow.canLock = true
    return route.fulfill({ status: 201, json: batch })
  })

  await page.goto("/dashboard/payroll/activation?tab=periods", { waitUntil: "domcontentloaded" })
  await page.getByRole("row").filter({ hasText: period.name }).click({ timeout: 60_000 })
  const dialog = page.getByRole("dialog", { name: period.name })
  await dialog.getByRole("tab", { name: "Reconciliation" }).click()
  await expect(dialog.getByRole("tabpanel", { name: "Reconciliation" })).toContainText("Reconciliation is available after payroll is locked.")
  await dialog.getByRole("tab", { name: "Overview" }).click()
  await expect(page.getByText("Total employees", { exact: true }).locator("..")).toContainText("1")
  await expect(page.getByText("Total earnings", { exact: true }).locator("..")).toContainText("1,550,000")
  await expect(page.getByText("Total deductions", { exact: true }).locator("..")).toContainText("55,000")
  await expect(page.getByText("Net pay", { exact: true }).locator("..")).toContainText("1,495,000")
  const [report] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download Excel report" }).click(),
  ])
  expect(report.suggestedFilename()).toBe("payroll-2027-01-01-period-4.xlsx")
  await dialog.getByRole("button", { name: "Salary holds and releases" }).click()
  const wages = page.getByRole("dialog", { name: "Salary holds and releases" })
  await expect(wages.getByText(/Original hold NOV-HOLD/)).toBeVisible()
  await wages.getByRole("textbox", { name: "Search adjustments" }).fill("missing reference")
  await expect(wages.getByText("No wage adjustments match your filters.")).toBeVisible()
  await wages.getByRole("textbox", { name: "Search adjustments" }).fill("nov-hold")
  await expect(wages.getByText(/Original hold NOV-HOLD/)).toBeVisible()
  await expect(wages.getByRole("button", { name: "Approve", exact: true })).toHaveCount(0)
  await wages.getByRole("button", { name: "Record Treasury evidence" }).click()
  await wages.getByLabel("Receipt date").fill("2027-01-25")
  await wages.getByLabel("Evidence reference").fill("TREASURY-FIXTURE-7")
  await wages.getByRole("spinbutton", { name: /Receipt amount/ }).fill("150000.00")
  await wages.getByLabel("Payment evidence").fill("Fixture bank statement")
  await wages.getByRole("button", { name: "Save evidence" }).click()
  await expect(wages.getByText(/TREASURY-FIXTURE-7/)).toBeVisible()
  const wageReport = page.waitForEvent("download")
  await wages.getByRole("button", { name: "Download wage adjustment reports" }).click()
  expect((await wageReport).suggestedFilename()).toBe("payroll-wage-adjustments-4.xlsx")
  await wages.getByLabel("Close", { exact: true }).click()
  await expect(page.getByRole("button", { name: "Lock payroll and prepare payslips" })).toHaveCount(0)
  await page.getByRole("button", { name: "Override review" }).click()
  const confirm = dialog.getByRole("button", { name: "Confirm override" })
  await expect(confirm).toBeDisabled()
  await dialog.getByRole("textbox", { name: "Reason" }).fill("The assigned reviewer is unavailable.")
  const [overrideRequest] = await Promise.all([
    page.waitForRequest("**/api/payroll/runs/periods/4/override"),
    confirm.click(),
  ])
  expect(overrideRequest.postDataJSON()).toEqual({ expected_version: 7, stage: "Review", reason: "The assigned reviewer is unavailable." })
  await expect(page.getByRole("button", { name: "Lock payroll and prepare payslips" })).toBeVisible()
  await page.getByText("Override history", { exact: true }).click()
  await expect(page.getByText("The assigned reviewer is unavailable.", { exact: true })).toBeVisible()
})

test("payroll run readers see salary reconciliation for the selected locked or closed period", async ({ page }) => {
  await mockPayroll(page, ["payroll:periods-read", "payroll:runs-read"], () => detail("ACTIVE"))
  const january: PeriodReadiness = {
    id: 4, calendarId: 10, sequence: 1, name: "January 2027", status: "CLOSED", version: 5,
    startDate: effectiveFrom, endDate: "2027-01-31", cutoffDate: "2027-01-21", paymentDate: "2027-01-25",
    openedAt: stamp, ready: true, blockingIssues: [], setup: { complete: true, incompleteSteps: [] },
    totals: { activeEnrollments: 1, ready: 1, withErrors: 0, withWarnings: 0, onHold: 0, awaitingActivation: 0, activeEmployeesNotEnrolled: 0 },
    employees: [], notEnrolled: [],
  }
  const february: PeriodReadiness = {
    ...january, id: 5, sequence: 2, name: "February 2027", status: "LOCKED", version: 4,
    startDate: "2027-02-01", endDate: "2027-02-28", cutoffDate: "2027-02-21", paymentDate: "2027-02-25",
  }
  const salary: PayrollRun["results"][number] = {
    employeeId: employee.id, currency: "TZS", basicSalary: "100.00", grossSalary: "100.00", netSalary: "100.00",
    totalDeductions: "0.00", lines: [], journal: [], recoveries: [],
  }
  const januaryRun: PayrollRun = {
    id: 16, status: "LOCKED", version: 4, preparedBy: 19,
    reportContext: { source: "CURRENT_RECORD_BACKFILL", legacyIdentities: { [employee.id]: { name: employee.fullName, number: employee.employeeNumber } } },
    results: [{ ...salary, paymentStatus: "PAID", paymentDate: january.paymentDate, paymentReference: "JAN-125",
      settlementStatus: "PENDING", confirmedAmount: "0.00", outstandingAmount: "100.00" }],
  }
  const februaryRun: PayrollRun = {
    id: 17, status: "LOCKED", version: 4, preparedBy: 19,
    results: [{ ...salary, report: { identity: { name: employee.fullName, number: employee.employeeNumber } },
      settlementStatus: "PARTIAL", confirmedAmount: "60.00", outstandingAmount: "40.00" }],
  }
  await page.route(/\/api\/payroll\/activation\/periods(?:\?.*)?$/, (route) => route.fulfill({ json: [january, february] }))
  for (const [period, batch] of [[january, januaryRun], [february, februaryRun]] as const) {
    await page.route(`**/api/payroll/activation/periods/${period.id}/readiness`, (route) => route.fulfill({ json: period }))
    await page.route(`**/api/payroll/runs/periods/${period.id}`, (route) => route.fulfill({ json: batch }))
  }
  const ledgerRequests: string[] = []
  await page.route("**/api/payroll/runs/periods/*/reconciliation", (route) => {
    ledgerRequests.push(route.request().url())
    return route.fulfill({ status: 403, json: { message: "Permission required" } })
  })

  await page.goto("/dashboard/payroll/activation?tab=periods", { waitUntil: "domcontentloaded" })
  await page.getByRole("row", { name: /January 2027/ }).click({ timeout: 60_000 })
  const januaryDrawer = page.getByRole("dialog", { name: january.name })
  await expect(januaryDrawer.getByText("Total employees", { exact: true })).toBeVisible()
  await expect(januaryDrawer.getByRole("button", { name: "Download Excel report" })).toHaveCount(0)
  await januaryDrawer.getByRole("tab", { name: "Reconciliation" }).click()
  const januarySalary = januaryDrawer.getByRole("table", { name: "Salary payments" }).getByRole("row", { name: new RegExp(employee.fullName) })
  await expect(januarySalary).toContainText("Reported paid")
  await expect(januarySalary).toContainText("JAN-125")
  await expect(januaryDrawer.getByRole("button", { name: "Bank statements" })).toHaveCount(0)
  await expect(januarySalary.getByRole("button")).toHaveCount(0)
  await januaryDrawer.locator('[data-slot="app-drawer-footer"]').getByRole("button", { name: "Close", exact: true }).click()

  await page.getByRole("row", { name: /February 2027/ }).click()
  const februaryDrawer = page.getByRole("dialog", { name: february.name })
  await februaryDrawer.getByRole("tab", { name: "Reconciliation" }).click()
  const februarySalary = februaryDrawer.getByRole("table", { name: "Salary payments" }).getByRole("row", { name: new RegExp(employee.fullName) })
  await expect(februarySalary).toContainText("Partially paid")
  await expect(februarySalary).toContainText("TZS 40.00")
  await expect(februarySalary).not.toContainText("JAN-125")
  expect(ledgerRequests).toEqual([])
})

test("Finance allocates a bank statement and Treasury records a salary batch submission", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 })
  await mockPayroll(page, ["payroll:periods-read", "payroll:runs-read", "payroll:payments-confirm"], () => detail("ACTIVE"))
  const period: PeriodReadiness = {
    id: 4, calendarId: 10, sequence: 1, name: "January 2027", status: "LOCKED", version: 4,
    startDate: effectiveFrom, endDate: "2027-01-31", cutoffDate: "2027-01-21", paymentDate: "2027-01-25",
    openedAt: stamp, ready: true, blockingIssues: [], setup: { complete: true, incompleteSteps: [] },
    totals: { activeEnrollments: 1, ready: 1, withErrors: 0, withWarnings: 0, onHold: 0, awaitingActivation: 0, activeEmployeesNotEnrolled: 0 },
    employees: [], notEnrolled: [],
  }
  const ledger: PayrollReconciliation = { balances: [{
    target: "salary:125", label: employee.fullName, employeeId: employee.id, currency: "TZS",
    due: "100.00", settled: "0.00", outstanding: "100.00", status: "PENDING", history: [],
  }], statements: [] }
  await page.route(/\/api\/payroll\/activation\/periods(?:\?.*)?$/, (route) => route.fulfill({ json: [period] }))
  await page.route("**/api/payroll/activation/periods/4/readiness", (route) => route.fulfill({ json: period }))
  await page.route("**/api/payroll/runs/periods/4", (route) => route.fulfill({ json: {
    id: 16, version: 4, preparedBy: 19, status: "LOCKED", reportContext: { source: "CALCULATION" },
    results: [{ employeeId: employee.id, publishedPayslipId: 90, currency: "TZS", basicSalary: "100.00",
      grossSalary: "100.00", netSalary: "100.00", totalDeductions: "0.00",
      settlementStatus: ledger.balances[0].status, lines: [], journal: [], recoveries: [] }],
  } }))
  await page.route("**/api/payroll/runs/periods/4/reconciliation", (route) => route.fulfill({ json: ledger }))
  const csv = "payroll_number,currency,amount,payment_date,transaction_reference\nAICL/125,TZS,100.00,2027-01-25,BANK-125"
  await page.route("**/api/payroll/runs/periods/4/statements", (route) => {
    expect(route.request().postDataJSON()).toEqual({ source: "Operating account", file_name: "salary.csv", csv })
    ledger.statements.push({
      id: 99, source: "Operating account", fileName: "salary.csv",
      rows: [{ lineNumber: 2, payrollNumber: "AICL/125", date: period.paymentDate, currency: "TZS", amount: "100.00",
        reference: "BANK-125", recorded: false, suggestedTarget: "salary:125" }],
    })
    return route.fulfill({ status: 201, json: { imported: true, records: 1 } })
  })
  await page.route("**/api/payroll/runs/periods/4/settlements", (route) => {
    expect(route.request().postDataJSON()).toEqual({
      target: "salary:125", currency: "TZS", kind: "SETTLEMENT", statement_id: 99, line_number: 2,
    })
    ledger.statements[0].rows[0].recorded = true
    Object.assign(ledger.balances[0], { status: "PAID", settled: "100.00", outstanding: "0.00" })
    return route.fulfill({ status: 201, json: { recorded: true } })
  })
  const bankBatch = {
    id: 49, funding_id: 31, reference: "PAY-FIXTURE-49", status: "RELEASED", currency: "TZS",
    value_date: period.paymentDate, total: "200.00", confirmed_amount: "0.00", unconfirmed_amount: "200.00",
    line_count: 1, funding_label: "Fixture operating account", funding_mask: "••••3434", cash_account: "BANK",
    file_hash: "f".repeat(64), bank_reference: null as string | null,
  }
  await page.route("**/api/payroll/payments/funding-accounts", (route) => route.fulfill({ json: { accounts: [], cash_accounts: [] } }))
  await page.route("**/api/payroll/payments/periods/4", (route) => route.fulfill({ json: {
    due_on: period.paymentDate, obligations: [], batches: [bankBatch], events: [],
    lines: [{ id: 7, batch_id: bankBatch.id, employee_name: "Synthetic payee", account_mask: "••••1200",
      amount: "200.00", paid: "0.00", line_reference: "PAY-FIXTURE-49-0001", state: "PENDING", retry_of: null }],
  } }))
  await page.route("**/api/payroll/payments/batches/49/file", (route) => route.fulfill({
    body: "line_reference,amount\r\nPAY-FIXTURE-49-0001,200.00\r\n",
    headers: { "content-type": "text/csv", "content-disposition": 'attachment; filename="PAY-FIXTURE-49.csv"' },
  }))
  await page.route("**/api/payroll/payments/batches/49/submitted", (route) => {
    expect(route.request().postDataJSON()).toEqual({
      bank_reference: "BANK-UPLOAD-49", evidence: "Fixture portal acknowledgement", file_hash: "f".repeat(64),
    })
    Object.assign(bankBatch, { status: "SUBMITTED", bank_reference: "BANK-UPLOAD-49" })
    return route.fulfill({ status: 201, json: { id: 49, version: 4 } })
  })

  await page.goto("/dashboard/payroll/activation?tab=periods", { waitUntil: "domcontentloaded" })
  await page.getByRole("row").filter({ hasText: period.name }).click({ timeout: 60_000 })
  const drawer = page.getByRole("dialog", { name: period.name })
  await drawer.getByRole("tab", { name: "Reconciliation" }).click()
  const reconciliation = drawer.getByRole("tabpanel", { name: "Reconciliation" })
  await expect(reconciliation.getByRole("row").filter({ hasText: employee.fullName })).toContainText("Pending")
  await reconciliation.getByRole("button", { name: "Bank statements" }).click()
  await reconciliation.getByRole("textbox", { name: "Bank account identifier" }).fill("Operating account")
  await reconciliation.locator('input[type="file"]').setInputFiles({ name: "salary.csv", mimeType: "text/csv", buffer: Buffer.from(csv) })
  await reconciliation.getByRole("button", { name: "Import statement" }).click()
  await reconciliation.getByRole("row").filter({ hasText: "BANK-125" }).getByRole("button", { name: "Review match" }).click()
  await page.getByRole("dialog", { name: "Allocate bank transaction" }).getByRole("button", { name: "Confirm allocation" }).click()
  await expect(reconciliation.getByRole("row").filter({ hasText: "BANK-125" })).toContainText("Allocated")
  await reconciliation.getByRole("button", { name: "Salaries" }).click()
  await expect(reconciliation.getByRole("row").filter({ hasText: employee.fullName })).toContainText("Verified")
  await drawer.getByRole("tab", { name: "Overview" }).click()
  await drawer.getByRole("button", { name: "Salary payment batches" }).click()
  const batches = page.getByRole("dialog", { name: "Salary payment batches" })
  await expect(batches.getByText(/0 of 1 paid/)).toBeVisible()
  const download = page.waitForEvent("download")
  await batches.getByRole("button", { name: "Download bank file" }).click()
  expect((await download).suggestedFilename()).toBe("PAY-FIXTURE-49.csv")
  await batches.getByRole("button", { name: "Record bank submission" }).click()
  await batches.getByLabel(/Bank reference/).fill("BANK-UPLOAD-49")
  await batches.getByLabel(/Bank evidence/).fill("Fixture portal acknowledgement")
  await batches.getByRole("button", { name: "Save bank evidence" }).click()
  await expect(batches.getByText(/BANK-UPLOAD-49/)).toBeVisible()
  await expect(batches.getByText(/0 of 1 paid/)).toBeVisible()
})

test("Finance inspects the payroll ledger and downloads a queued ERP journal", async ({ page }) => {
  await mockPayroll(page, ["payroll:periods-read", "payroll:runs-read", "payroll:accounting"], () => detail("ACTIVE"))
  const period: PeriodReadiness = {
    id: 4, calendarId: 10, sequence: 1, name: "January 2027", status: "LOCKED", version: 4,
    startDate: effectiveFrom, endDate: "2027-01-31", cutoffDate: "2027-01-21", paymentDate: "2027-01-25",
    openedAt: stamp, ready: true, blockingIssues: [], setup: { complete: true, incompleteSteps: [] },
    totals: { activeEnrollments: 1, ready: 1, withErrors: 0, withWarnings: 0, onHold: 0, awaitingActivation: 0, activeEmployeesNotEnrolled: 0 },
    employees: [], notEnrolled: [],
  }
  const journal = { id: 16, reference: "RUN-16", description: "Payroll accrual", posting_on: period.endDate,
    source_on: period.endDate, source_kind: "RUN", source_key: "16", currency: "TZS", total: "800000.00" }
  await page.route(/\/api\/payroll\/activation\/periods(?:\?.*)?$/, (route) => route.fulfill({ json: [period] }))
  await page.route("**/api/payroll/activation/periods/4/readiness", (route) => route.fulfill({ json: period }))
  await page.route("**/api/payroll/runs/periods/4", (route) => route.fulfill({ json: {
    id: 16, version: 4, preparedBy: 19, status: "LOCKED", results: [],
  } }))
  await page.route("**/api/payroll/ledger", (route) => route.fulfill({ json: {
    starts_on: period.startDate, month: period.startDate,
    periods: [{ month_start: period.startDate, closed_at: null }],
    accounts: [], pending: [], drafts: [], journals: [journal],
    balances: [{ account_id: 3, code: "SALARY_PAYABLE", name: "Salary Payable", account_type: "LIABILITY",
      currency: "TZS", opening: "0.00", debit: "0.00", credit: "800000.00", closing: "-800000.00" }],
    destinations: [{ id: 2, code: "FIXTURE", label: "Fixture ERP", account_map: {}, cost_centre_map: {} }],
    deliveries: [{ id: 12, journal_id: journal.id, destination_id: 2, status: "READY", attempts: 0 }],
  } }))
  await page.route("**/api/payroll/ledger/journals/16", (route) => route.fulfill({ json: {
    ...journal,
    lines: [{ account_id: 3, account_code: "SALARY_PAYABLE", account_name: "Salary Payable",
      debit: "0.00", credit: "800000.00", cost_centre: "OPS", sequence: 1 }],
  } }))
  await page.route("**/api/payroll/ledger/erp/deliveries/12/file?format=csv", (route) => route.fulfill({
    body: "journal_key,currency\r\nHRMS-1-16,TZS\r\n",
    headers: { "content-type": "text/csv", "content-disposition": 'attachment; filename="payroll-ledger-12.csv"' },
  }))
  await page.goto("/dashboard/payroll/activation?tab=periods", { waitUntil: "domcontentloaded" })
  await page.getByRole("row").filter({ hasText: period.name }).click({ timeout: 60_000 })
  await page.getByRole("dialog", { name: period.name }).getByRole("button", { name: "Open payroll ledger" }).click()
  const ledger = page.getByRole("dialog", { name: "Payroll accounting ledger" })
  await expect(ledger.getByRole("table", { name: "Payroll trial balance" })).toContainText("SALARY_PAYABLE")
  await ledger.getByRole("button", { name: "View journal" }).click()
  await expect(ledger.getByText(/Credit.*800,000.*OPS/)).toBeVisible()
  await ledger.getByRole("button", { name: "ERP export" }).click()
  const download = page.waitForEvent("download")
  await ledger.getByRole("button", { name: "Download CSV" }).click()
  expect((await download).suggestedFilename()).toBe("payroll-ledger-12.csv")
})

test("the salary and payroll tab starts enrollment without leaving the employee profile", async ({ page }) => {
  await mockPayroll(page, ["employees:read", "employee_salary:read", "payroll:profiles", "payroll:config-read", "payroll:inputs"], () => detail("DRAFT"))
  const profile = {
    id: employee.id, employee_no: employee.employeeNumber, first_name: "John",
    last_name: "Mwakalinga", employment_status: "active", hire_date: effectiveFrom,
  }
  let selectedEmployeeId: number | undefined
  let submittedBenefit: Record<string, unknown> | undefined
  let membership: { id: number; schemeCode: string; membershipNumber: string; effectiveFrom: string; effectiveTo: null; verificationReference: string | null; exceptionReference: null; verifiedAt: string | null; version: number } | null = null
  await page.route("**/api/**", (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (path === `/api/employees/by-number/${encodeURIComponent(profile.employee_no)}`) return route.fulfill({ json: profile })
    if (path === "/api/payroll/employees/125/source-data") return route.fulfill({ json: {
      taxDetails: [], memberships: membership ? [membership] : [], schemes: [{ code: "NSSF", name: "National Social Security Fund" }],
      maskedTin: "••••6789", payrollNumber: employee.employeeNumber, externalPayrollNumber: null,
    } })
    if (path === "/api/payroll/employees/125/source-data/memberships" && request.method() === "POST") {
      const body = request.postDataJSON()
      expect(body).toMatchObject({ scheme_code: "NSSF", membership_number: "NSSF-125" })
      membership = { id: 18, schemeCode: body.scheme_code, membershipNumber: "••••-125", effectiveFrom: body.effective_from, effectiveTo: null, verificationReference: null, exceptionReference: null, verifiedAt: null, version: 1 }
      return route.fulfill({ status: 201, json: membership })
    }
    if (path === "/api/payroll/employees/125/source-data/memberships/18/verify" && request.method() === "POST" && membership) {
      const body = request.postDataJSON()
      expect(body).toMatchObject({ expected_version: 1, verification_reference: "Confirmed membership" })
      membership = { ...membership, verificationReference: body.verification_reference, verifiedAt: stamp, version: 2 }
      return route.fulfill({ status: 201, json: membership })
    }
    if (path === "/api/payroll/enrollments/employee/125/workspace")
      return route.fulfill({ json: { active: null, pending: null, ended: null } })
    if (path === "/api/payroll/employees/125/components") {
      if (request.method() === "POST") {
        submittedBenefit = request.postDataJSON() as Record<string, unknown>
        return route.fulfill({ status: 201, json: { id: 42 } })
      }
      return route.fulfill({ json: { drafts: [], current: [], latest: [], history: [], previous: [], total: 0, pageSize: 20,
        components: [{ code: "MEDICAL", name: "Medical insurance", category: "EMPLOYER_CONTRIBUTION", sections: ["BENEFIT"], percentage: false }],
        today: effectiveFrom } })
    }
    if (path === "/api/payroll/runs/employees/125/inputs")
      return route.fulfill({ json: { periods: [], sourcePeriods: [], inputs: [], components: [] } })
    if (path === "/api/payroll/employees/125/salary")
      return route.fulfill({ json: {
        as_of: effectiveFrom, compensation: null, pending_compensation: null,
        scheduled_compensation: [], salary_structure: null, breakdown: null,
        warnings: [], history: [], history_total: 0, history_page_size: 20,
      } })
    if (path === "/api/payroll/enrollments" && request.method() === "POST") {
      selectedEmployeeId = request.postDataJSON().employee_id as number
      return route.fulfill({ status: 201, json: detail("DRAFT") })
    }
    return route.fallback()
  })
  await page.goto("/dashboard/employees/profile/AICL%2F125", { waitUntil: "domcontentloaded" })
  await page.getByRole("tab", { name: "Salary & Payroll", exact: true }).click({ timeout: 60_000 })
  await expect(page.getByRole("heading", { name: "Tax Details", exact: true })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Statutory Memberships", exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Add membership", exact: true }).click()
  await page.getByRole("combobox", { name: /^Scheme/ }).click()
  await page.getByRole("option", { name: /NSSF/ }).click()
  await page.getByRole("textbox", { name: "Membership number", exact: true }).fill("NSSF-125")
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await page.getByRole("button", { name: "Verify membership", exact: true }).click()
  await page.getByRole("textbox", { name: /^Verification reference/ }).fill("Confirmed membership")
  await page.getByRole("button", { name: "Confirm verification", exact: true }).click()
  await expect(page.getByText("NSSF · ••••-125 · Verified", { exact: true })).toBeVisible()
  for (const section of ["Salary Overview", "Salary Structure", "Earnings & Allowances", "Deductions & Contributions",
    "Employee Benefits", "Loans & Salary Advances", "Payroll Enrollment", "Salary Adjustments", "Salary & Payroll History"])
    await expect(page.getByRole("heading", { name: section, exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Add benefit" }).click()
  const benefit = page.getByRole("dialog", { name: "Add benefit" })
  await benefit.getByRole("combobox", { name: "Payroll component" }).click()
  await page.getByRole("option", { name: "Medical insurance" }).click()
  await benefit.getByRole("textbox", { name: "Monthly amount" }).fill("75000")
  await benefit.getByRole("textbox", { name: "Authorization reference" }).fill("BEN-17")
  await benefit.getByRole("textbox", { name: "Eligibility and reason" }).fill("Approved medical cover")
  await benefit.getByRole("button", { name: "Send for review" }).click()
  await expect(benefit).toBeHidden()
  expect(submittedBenefit).toMatchObject({
    component_code: "MEDICAL", section: "BENEFIT", amount: "75000", reference: "BEN-17", effective_from: effectiveFrom,
  })
  await expect(page.getByText("Not enrolled in payroll.")).toBeVisible({ timeout: 60_000 })
  await page.getByRole("button", { name: "Enroll employee", exact: true }).click()
  await page.getByRole("button", { name: "Create and open enrollment" }).click()
  await expect(page.getByRole("dialog", { name: "Payroll enrollment" })).toBeVisible()
  await expect(page).toHaveURL(/\/dashboard\/employees\/profile\/AICL%2F125$/)
  expect(selectedEmployeeId).toBe(employee.id)
})

test("the salary and payroll tab is hidden without payroll access", async ({ page }) => {
  await mockPayroll(page, ["employees:read"], () => detail("DRAFT"))
  const profile = {
    id: employee.id, employee_no: employee.employeeNumber, first_name: "John",
    last_name: "Mwakalinga", employment_status: "active", hire_date: effectiveFrom,
  }
  const salaryRequests: string[] = []
  page.on("request", (request) => {
    if (/\/api\/payroll\/(employees|enrollments)/.test(request.url())) salaryRequests.push(request.url())
  })
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === `/api/employees/by-number/${encodeURIComponent(profile.employee_no)}`) return route.fulfill({ json: profile })
    return route.fallback()
  })
  await page.goto("/dashboard/employees/profile/AICL%2F125#payroll-compensation", { waitUntil: "domcontentloaded" })
  await expect(page.getByRole("heading", { name: employee.fullName, exact: true })).toBeVisible({ timeout: 60_000 })
  await expect(page.getByRole("tab", { name: "Overview", exact: true })).toBeVisible({ timeout: 60_000 })
  await expect(page.getByRole("tab", { name: "Salary & Payroll", exact: true })).toHaveCount(0)
  expect(salaryRequests).toEqual([])
})

test("salary adjustment drafts show the legacy structure issue and preview automatically on save", async ({ page }) => {
  await mockPayroll(page, ["employees:read", "employee_salary:read", "employee_movements:read", "employee_movements:create"], () => detail("DRAFT"))
  const profile = {
    id: employee.id, employee_no: employee.employeeNumber, first_name: "John",
    last_name: "Mwakalinga", employment_status: "active", hire_date: effectiveFrom,
  }
  const compensation = {
    id: 32, status: "ACTIVE", baseSalary: "2000000.00", currency: "TZS", salaryStructureCode: "STD-MONTHLY",
    effectiveFrom, effectiveTo: null, componentOverrides: null, approval: {},
  }
  const structure = {
    id: 3, code: "STR003", name: "Senior Officer Salary Structure", status: "ACTIVE", currency: "TZS",
    versionNumber: 1, effectiveFrom: "2026-01-01", effectiveTo: null, lines: [],
  }
  const conflict = "An active movement already exists for this employee on the effective date."
  const previews: Record<string, unknown>[] = []
  const writes: { method: string; body: Record<string, unknown> }[] = []
  let draft: Record<string, unknown> | null = null

  await page.route("**/api/**", (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (path === `/api/employees/by-number/${encodeURIComponent(profile.employee_no)}`) return route.fulfill({ json: profile })
    if (path === "/api/payroll/employees/125/salary") return route.fulfill({ json: {
      as_of: effectiveFrom, compensation, pending_compensation: null, scheduled_compensation: [],
      salary_structure: null, breakdown: null, warnings: ["SALARY_STRUCTURE_NOT_EFFECTIVE"],
      history: [], history_total: 0, history_page_size: 20,
    } })
    if (path === "/api/payroll/setup/salary-structures") return route.fulfill({ json: [structure] })
    if (path === "/api/payroll/setup/salary-structures/3") return route.fulfill({ json: structure })
    if (path === "/api/payroll/employees/125/salary/preview") {
      previews.push(request.postDataJSON() as Record<string, unknown>)
      return route.fulfill({ json: {
        currency: "TZS", breakdown: { gross_pay: "3100000.00", total_deductions: "650000.00", net_pay: "2450000.00" },
      } })
    }
    if ((path === "/api/employee-movements" && request.method() === "POST") ||
      (path === "/api/employee-movements/48" && request.method() === "PATCH")) {
      const body = request.postDataJSON() as { salary_revision: { base_salary: string }; effective_date: string; title: string; reason: string }
      writes.push({ method: request.method(), body })
      if (writes.length === 1) return route.fulfill({ status: 409, json: { message: conflict } })
      draft = {
        id: 48, title: body.title, reason: body.reason, movementType: "SALARY_REVISION", status: "DRAFT", effectiveDate: body.effective_date,
        changes: [{ field: "BASE_SALARY", oldValue: { amount: compensation.baseSalary }, newValue: {
          ...body.salary_revision, amount: body.salary_revision.base_salary,
        } }],
      }
      return route.fulfill({ status: request.method() === "POST" ? 201 : 200, json: draft })
    }
    if (path === "/api/employee-movements/48" && draft) return route.fulfill({ json: draft })
    if (path === "/api/employee-movements/48/salary-documents") return route.fulfill({ json: [] })
    if (path === "/api/employee-movements") return route.fulfill({ json: { data: draft ? [draft] : [] } })
    return route.fallback()
  })

  await page.goto("/dashboard/employees/profile/AICL%2F125", { waitUntil: "domcontentloaded" })
  await page.getByRole("tab", { name: "Salary & Payroll", exact: true }).click({ timeout: 60_000 })
  await page.getByRole("button", { name: "New adjustment" }).click()
  const drawer = page.getByRole("dialog", { name: "New salary adjustment" })
  await expect(drawer.getByText(/STD-MONTHLY has no approved version/)).toBeVisible()
  await expect(drawer.getByRole("button", { name: "Save draft" })).toBeDisabled()
  await drawer.getByRole("combobox", { name: "Salary structure" }).click()
  await page.getByRole("option", { name: /STR003/ }).click()
  await drawer.getByRole("textbox", { name: "Title" }).fill("Salary review")
  await drawer.getByRole("textbox", { name: "Reason" }).fill("Annual adjustment")
  await drawer.getByRole("textbox", { name: "Proposed basic salary" }).fill("2,200,000.00")
  await drawer.getByRole("button", { name: "Save draft" }).click()
  await expect(drawer.getByRole("alert")).toHaveText(conflict)
  await expect(drawer.getByText(/Estimated net/)).toBeVisible()
  expect(previews).toHaveLength(1)
  expect(writes[0]?.body).toMatchObject({
    employee_id: employee.id, salary_revision: { salary_structure_code: "STR003", base_salary: "2200000.00", currency: "TZS" },
  })
  await drawer.getByRole("button", { name: "Save draft" }).click()
  const review = page.getByRole("dialog", { name: "Salary review" })
  await expect(review.getByRole("button", { name: "Edit draft" })).toBeVisible()
  expect(previews).toHaveLength(1)
  await review.getByRole("button", { name: "Edit draft" }).click()
  const edit = page.getByRole("dialog", { name: "Edit salary adjustment" })
  await edit.getByRole("textbox", { name: "Proposed basic salary" }).fill("2300000")
  await edit.getByRole("button", { name: "Save draft" }).click()
  await expect(review.getByText(/2,300,000/)).toBeVisible()
  expect(previews).toHaveLength(2)
  expect(writes[2]).toMatchObject({ method: "PATCH", body: { salary_revision: { base_salary: "2300000" } } })
  await expect(page).toHaveURL(/\/dashboard\/employees\/profile\/AICL%2F125$/)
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
    if (pathname === "/api/payroll/my-deductions" || pathname === "/api/payroll/my-final-settlements") {
      return route.fulfill({ json: [] })
    }
    if (pathname === "/api/me/finance/payroll/overview") return route.fulfill({ json: overview })
    if (pathname === "/api/me/finance/payslips") {
      const payment = searchParams.get("payment_status")
      const items = statements.filter((row) => !payment || row.paymentStatus === payment)
      return route.fulfill({ json: { items, page: 1, limit: 15, total: items.length } })
    }
    if (pathname === "/api/me/finance/payslips/17") return route.fulfill({ json: {
      ...paid,
      wageAdjustment: { hold: { id: 11, amount: "125000.00", reference: "APR-HOLD" }, releases: [], payable: "1600000.00" },
      wagePayment: { confirmedPayroll: "1600000.00", heldBalance: "125000.00", confirmedReleases: {} },
    } })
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
      const footers = Array.from(element.children, (child) => {
        const footer = child.lastElementChild!
        const preceding = footer.previousElementSibling!
        return {
          gap: footer.getBoundingClientRect().top - preceding.getBoundingClientRect().bottom,
          hasIcon: Boolean(footer.querySelector("svg")),
        }
      })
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
          spacing: parseFloat(cardStyles.rowGap),
        },
        widths: boxes.map(({ width }) => width),
        heights: boxes.map(({ height }) => height),
        footers,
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
  function expectEqualCards(layout: Awaited<ReturnType<typeof measureGrid>>, columns: number) {
    expect(layout.columns).toBe(columns)
    expect(Math.max(...layout.widths) - Math.min(...layout.widths)).toBeLessThanOrEqual(1)
    expect(Math.max(...layout.heights) - Math.min(...layout.heights)).toBeLessThanOrEqual(1)
    expect(layout.pageOverflow).toBeLessThanOrEqual(1)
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
    for (const footer of layout.footers) expect(footer).toEqual({ gap: layout.card.spacing, hasIcon: true })
    profileLayouts.set(width, layout)
    if (width === 1440) await profileGrid.locator("..").screenshot({ path: test.info().outputPath("profile-overview.png") })
  }

  await page.goto("/dashboard/me/finance", { waitUntil: "domcontentloaded" })
  const financeGrid = page.getByRole("region", { name: "Finance overview sections" })
  const financeProgress = page.getByRole("progressbar", { name: "Finance completeness" })
  const financeCards = financeGrid.locator(":scope > *")
  const financeCard = (name: string) => financeCards.filter({ has: page.getByText(name, { exact: true }) })
  const orderedTitles = [
    "Salary overview", "Earnings & allowances", "Deductions & contributions", "Loans & advances",
    "Latest payslip", "Year-to-date", "Salary setup", "Bank & payment", "Tax & contributions",
  ]
  await expect(financeCards).toHaveCount(orderedTitles.length, { timeout: 60_000 })
  for (const [index, title] of orderedTitles.entries()) {
    await expect(financeCards.nth(index).getByText(title, { exact: true })).toBeVisible()
  }
  await expect(financeProgress).toBeVisible()
  expect(await measureProgress(financeProgress)).toEqual(expectedProgress)
  for (const { width, height, columns } of viewports) {
    await page.setViewportSize({ width, height })
    const reference = profileLayouts.get(width)!
    const layout = await measureGrid(financeGrid)
    expectEqualCards(layout, columns)
    expect(layout.gap).toBe(reference.gap)
    expect(layout.card).toEqual(reference.card)
    expect(Math.abs(layout.width - reference.width)).toBeLessThanOrEqual(1)
    for (const footer of layout.footers) expect(footer).toEqual({ gap: reference.card.spacing, hasIcon: true })
    if (columns === 3) {
      expect(Math.max(...layout.heights)).toBeLessThanOrEqual(Math.max(...reference.heights) + 1)
    }
    if (width === 1440) await financeGrid.locator("..").screenshot({ path: test.info().outputPath("finance-overview.png") })
  }

  const salary = financeCard("Salary overview")
  await expect(financeGrid.getByText("Salary estimate", { exact: true })).toBeVisible()
  for (const label of ["Basic", "Gross", "Net"]) {
    await expect(salary.getByText(label, { exact: true })).toBeVisible()
  }
  const latestPayslip = financeCard("Latest payslip")
  await expect(latestPayslip.getByText(/^(No published payslips?|None published)$/i)).toBeVisible()
  const salarySetup = financeCard("Salary setup")
  const bankSetup = financeCard("Bank & payment")
  const statutorySetup = financeCard("Tax & contributions")
  await expect(salarySetup.getByText("Complete", { exact: true })).toBeVisible()
  await expect(bankSetup.getByText(/CRDB Bank.*Verified/)).toBeVisible()
  await expect(statutorySetup.getByText("Verified", { exact: true })).toHaveCount(2)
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
  const earnings = financeCard("Earnings & allowances")
  const deductions = financeCard("Deductions & contributions")
  for (const label of ["Allowances", "Bonuses"]) {
    await expect(earnings.getByText(label, { exact: true })).toBeVisible()
  }
  for (const label of ["Total deductions", "Employer"]) {
    await expect(deductions.getByText(label, { exact: true })).toBeVisible()
  }
  for (const card of [earnings, deductions]) {
    await expect(card.getByText(/^TZS\s+0\.00$/)).toHaveCount(2)
    await expect(card.getByText(/^TZS\s+\d/)).toHaveCount(2)
  }
  await expect(latestPayslip.getByText("Payment", { exact: true })).toBeVisible()
  await expect(latestPayslip.getByText("Payment date", { exact: true })).toBeVisible()
  await expect(latestPayslip.getByText("Paid", { exact: true })).toBeVisible()
  await expect(latestPayslip.getByText(/(?:Apr(?:il)?\s+25,?|25\s+Apr(?:il)?)\s+2026/)).toBeVisible()
  await expect(latestPayslip.getByText(/^TZS\s+\d/)).toHaveCount(0)
  const yearToDate = financeCard("Year-to-date")
  await expect(yearToDate.getByText("Net", { exact: true })).toBeVisible()
  await expect(yearToDate.getByText(/^TZS\s+2,000,000\.00$/)).toBeVisible()
  await expect(yearToDate.getByText(/^TZS\s+\d/)).toHaveCount(1)
  await expect(financeCards).toHaveCount(orderedTitles.length)
  for (const { width, height, columns } of viewports) {
    await page.setViewportSize({ width, height })
    expectEqualCards(await measureGrid(financeGrid), columns)
  }
  await earnings.click()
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
  for (const card of [salarySetup, bankSetup, statutorySetup]) {
    await expect(card.getByText("Not applicable", { exact: true })).toBeVisible({ timeout: 60_000 })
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
  await expect(tabs.getByRole("tab")).toHaveCount(7)
  for (const name of ["Overview", "Payslips", "Earnings & Allowances", "Deductions & Contributions", "Arrears", "Loans & Advances", "Salary History"]) {
    await expect(tabs.getByRole("tab", { name, exact: true })).toBeVisible()
  }
  const overviewGrid = page.getByRole("region", { name: "Finance overview sections" })
  const salaryOverview = overviewGrid.getByRole("button", { name: /^Salary overview/ })
  await expect(salaryOverview.getByText("Salary estimate", { exact: true })).toBeVisible()
  await expect(salaryOverview.getByText("Unavailable", { exact: true })).toHaveCount(2)
  finance.publishOverview()
  await page.reload({ waitUntil: "domcontentloaded" })
  await expect(salaryOverview.getByText("Published payroll", { exact: true })).toBeVisible()
  await expect(salaryOverview.getByText(/1,725,000/)).toBeVisible()
  const yearToDate = overviewGrid.getByRole("button", { name: /^Year-to-date/ })
  await expect(yearToDate.getByText(/Currencies\s*2/)).toBeVisible()
  await expect(yearToDate.getByText(/^(?:TZS|USD)\s+\d/)).toHaveCount(0)

  async function openSection(name: string, section: string) {
    await tabs.getByRole("tab", { name, exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`/dashboard/me/finance/${section}$`), { timeout: 60_000 })
  }

  await openSection("Earnings & Allowances", "earnings")
  await expect(page.getByRole("table", { name: "Earnings for this period" }).getByText("Housing allowance")).toBeVisible()
  await openSection("Deductions & Contributions", "deductions")
  await expect(page.getByRole("region", { name: "Deduction notices" })).toContainText("You have no deduction notices.")
  await expect(page.getByRole("table", { name: "Employer contributions" }).getByText("Employer pension")).toBeVisible()

  await openSection("Payslips", "payslips")
  const payslips = page.getByRole("table", { name: "My payslips" })
  await expect(payslips.getByText(finance.pendingReference)).toBeVisible()
  const filters = page.getByRole("form", { name: "Payslip filters" })
  await expect(filters).toBeVisible()
  for (const { width, height, columns } of [
    { width: 1440, height: 900, columns: 3 },
    { width: 820, height: 1180, columns: 2 },
    { width: 390, height: 844, columns: 1 },
  ]) {
    await page.setViewportSize({ width, height })
    const layout = await filters.evaluate((form) => ({
      columns: getComputedStyle(form).gridTemplateColumns.trim().split(/\s+/).length,
      pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
      fields: Array.from(form.querySelectorAll(":scope > .hrms-form-field"), (field) => {
        const label = field.querySelector("label")?.textContent?.trim()
        const control = field.querySelector(".fui-Input, .fui-SearchBox, .fui-Dropdown")
        if (!control) throw new Error(`No control found for ${label}`)
        const cell = field.getBoundingClientRect()
        const shell = control.getBoundingClientRect()
        return { label, cellWidth: cell.width, controlWidth: shell.width, offset: shell.left - cell.left }
      }),
    }))
    expect(layout.columns).toBe(columns)
    expect(layout.pageOverflow).toBeLessThanOrEqual(1)
    expect(layout.fields.map(({ label }) => label)).toEqual(["Search payslips", "Year", "Month", "From date", "To date", "Payment status"])
    const cellWidths = layout.fields.map(({ cellWidth }) => cellWidth)
    expect(Math.max(...cellWidths) - Math.min(...cellWidths)).toBeLessThanOrEqual(1)
    for (const { label, cellWidth, controlWidth, offset } of layout.fields) {
      expect(controlWidth, `${label} control width at ${width}px`).toBeGreaterThan(0)
      expect(Math.abs(controlWidth - cellWidth), `${label} should fill its cell at ${width}px`).toBeLessThanOrEqual(1)
      expect(Math.abs(offset), `${label} should align with its cell at ${width}px`).toBeLessThanOrEqual(1)
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await filters.locator("..").screenshot({ path: test.info().outputPath("payslip-filters.png") })
  await filters.getByRole("combobox", { name: "Payment status" }).click()
  await page.getByRole("option", { name: "Paid", exact: true }).click()
  const filterRequest = page.waitForRequest((request) => new URL(request.url()).searchParams.get("payment_status") === "PAID")
  await filters.getByRole("button", { name: "Apply filters" }).click()
  await filterRequest
  await expect(payslips.getByText(finance.pendingReference)).toHaveCount(0)
  await payslips.getByRole("button", { name: "View payslip for April 2026" }).click()
  const slip = page.getByRole("dialog", { name: /Payslip · April 2026/ })
  await expect(slip.getByText("Housing allowance")).toBeVisible()
  await expect(slip.getByText("Confirmed payroll payments", { exact: true }).locator("..")).toContainText(/1,600,000/)
  await expect(slip.getByText("Current held balance", { exact: true }).locator("..")).toContainText(/125,000/)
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
