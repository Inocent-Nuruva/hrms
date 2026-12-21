import { expect, test, type Page } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

const payrollPath = "/api/payroll/final-settlements"
const detailPath = "/api/offboarding/requests/48/final-settlement"
const exit = {
  id: 48, reference: "OFF-048", employee_name: "John Mwakalinga", employee_no: "DSM-125",
  type: "layoff", status: "ready_for_finalization", last_working_date: "2027-02-15",
}
const version = {
  id: 61, case_id: 48, reference: "EXIT-48-1", version: 3, revision: 1,
  route: "OFF_CYCLE", status: "APPROVED", currency: "TZS", net_amount: "3184000.00", run_id: null,
  exit_date: exit.last_working_date, due_date: exit.last_working_date,
  calculation: { grossSalary: "3984000.00", totalDeductions: "800000.00", lines: [
    { code: "EXIT_SEVERANCE", amount: "1750000.00", label: "Severance pay", category: "OTHER_EARNING" },
  ] },
  inputs: { lines: [{ title: "Severance pay", reference: "ELRA section 43" }], decision: {
    historical_leave: { method: "RECONSTRUCTED", work_days: 30, taken_days: 4, carry_days: 6, encashed_days: 1 },
    prior_payroll: { reference: "RUN-15-125", net: "1000000.00", cash_paid: "900000.00", transferred: "100000.00" },
  } },
}

async function mockRegister(page: Page, permissions: string[], started = false, retirement = false) {
  const actor = await installDashboardFixture(page, "company", permissions)
  const requestCase = retirement ? { ...exit, type: "retirement" } : exit
  const documents = retirement ? [
    { id: 2, document_type: "PENSION_CLAIM", title: "Claim evidence" },
    { id: 3, document_type: "SIGNED_SERVICE_CERTIFICATE", title: "Signed certificate" },
  ] : []
  let current = started ? version : null
  let posted: unknown
  let pensionReferral: Record<string, unknown> | null = null
  let certificateDelivery: Record<string, unknown> | null = null
  let payments: Record<string, unknown>[] = []
  await page.route("**/api/**", async (interception) => {
    const request = interception.request()
    const path = new URL(request.url()).pathname
    if (["/api/auth/session", "/api/auth/me", "/api/users/me"].includes(path)) {
      return interception.fulfill({ json: { ...actor, data: actor, companyWidePermissions: permissions } })
    }
    if (path === `${payrollPath}/cases`) return interception.fulfill({ json: [requestCase] })
    if (path === `${payrollPath}/filter-options`) return interception.fulfill({ json: {
      branches: [{ id: 7, label: "Dar es Salaam" }], departments: [], periods: [{ id: 9, label: "February 2027" }],
    } })
    if (path === payrollPath) return interception.fulfill({ json: current ? [{ ...current, ...{
      employee_name: exit.employee_name, employee_no: exit.employee_no, paid: "0.00",
    } }] : [] })
    if (path === `${detailPath}/${version.id}/payments`) {
      const body = request.postDataJSON()
      posted = body
      current = { ...version, status: "IN_PAYMENT", version: 4 }
      payments = [{ ...body, id: 12, reverses_id: null }]
      return interception.fulfill({ status: 201, json: { settlement: current, payments } })
    }
    if (path === `${detailPath}/pension-referral`) {
      const body = request.postDataJSON()
      posted = body
      pensionReferral = { ...body, version: 1 }
      return interception.fulfill({ status: 201, json: pensionReferral })
    }
    if (path === `${detailPath}/service-certificate-delivery`) {
      const body = request.postDataJSON()
      posted = body
      certificateDelivery = body
      return interception.fulfill({ status: 201, json: certificateDelivery })
    }
    if (path === detailPath) {
      if (request.method() === "POST") {
        posted = request.postDataJSON()
        current = { ...version, status: "DRAFT", version: 1 }
        return interception.fulfill({ status: 201, json: current })
      }
      return interception.fulfill({ json: {
        case_id: exit.id, case_type: requestCase.type, exit_date: exit.last_working_date, versions: current ? [current] : [], payments,
        documents, pension_referral: pensionReferral, service_certificate_delivery: certificateDelivery,
        outstanding_held_wages: retirement ? [{
          id: 34, period_id: 9, period: "February 2027", reference: "HOLD-FIXTURE-48", currency: "TZS", outstanding: "50000.00",
        }] : [],
        periods: [{ id: 9, label: "February 2027", payment_date: "2027-02-25" }],
      } })
    }
    return interception.fulfill({ json: [] })
  })
  return () => posted
}

test("a preparer opens a case and saves a draft due on the last working day", async ({ page }) => {
  const posted = await mockRegister(page, ["payroll:exit-settlement-read", "payroll:exit-settlement-prepare"])
  await page.goto("/dashboard/payroll/final-settlements?case=48", { waitUntil: "domcontentloaded" })
  await page.getByRole("button", { name: "Prepare settlement", exact: true }).click()
  const drawer = page.getByRole("dialog", { name: "Prepare final settlement" })
  await expect(drawer.getByLabel("Payment due")).toHaveValue(exit.last_working_date)
  await drawer.getByLabel("Payment route").selectOption("OFF_CYCLE")
  await drawer.getByLabel("Employment decision and evidence reference").fill("Redundancy consultation minutes HR-2027-12")
  await drawer.getByRole("button", { name: "Save draft" }).click()
  await expect(page.getByRole("button", { name: "Submit", exact: true })).toBeVisible()
  expect(posted()).toMatchObject({ period_id: 9, due_date: exit.last_working_date, route: "OFF_CYCLE", reason: "REDUNDANCY" })
})

test("Treasury records partial payment evidence from the settlement drawer", async ({ page }) => {
  const posted = await mockRegister(page, ["payroll:exit-settlement-read", "payroll:exit-settlement-pay"], true)
  await page.goto("/dashboard/payroll/final-settlements?case=48", { waitUntil: "domcontentloaded" })
  await page.getByRole("button", { name: "Record payment evidence" }).click()
  const drawer = page.getByRole("dialog", { name: "Payment evidence" })
  await drawer.getByLabel("Evidence date").fill("2027-02-15")
  await drawer.getByLabel("Confirmed amount").fill("100000.00")
  await drawer.getByLabel("Bank or payment evidence reference").fill("DSM-BANK-993")
  await drawer.getByLabel("Evidence location or receipt reference").fill("Statement 3, line 19")
  await drawer.getByRole("button", { name: "Record evidence" }).click()
  await expect(page.getByText(/DSM-BANK-993/)).toBeVisible()
  expect(posted()).toMatchObject({ kind: "PAYMENT", amount: "100000.00", reference: "DSM-BANK-993" })
  await expect(page.getByRole("button", { name: "Approve", exact: true })).toHaveCount(0)
})

test("a read-only user can inspect a settlement on a phone and filter by branch", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockRegister(page, ["payroll:exit-settlement-read"], true)
  await page.goto("/dashboard/payroll/final-settlements?case=48", { waitUntil: "domcontentloaded" })
  await expect(page.getByRole("heading", { name: "Final settlements" })).toBeVisible()
  await expect(page.getByText("Severance pay", { exact: true })).toBeVisible()
  await expect(page.getByText("Reconstructed", { exact: true })).toBeVisible()
  await expect(page.getByText("Unpaid wages carried into this settlement", { exact: true })).toBeVisible()
  await expect(page.getByText("RUN-15-125", { exact: true })).toBeVisible()
  const filtered = page.waitForRequest((request) => new URL(request.url()).searchParams.get("branch") === "7")
  await page.getByLabel("Branch", { exact: true }).selectOption("7")
  await filtered
  await expect(page.getByRole("button", { name: "Statement", exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Record payment evidence" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Export Excel" })).toHaveCount(0)
})

test("retirement reviewers link claim documents and record signed certificate delivery", async ({ page }) => {
  const posted = await mockRegister(page, [
    "payroll:exit-settlement-read", "payroll:exit-settlement-prepare", "payroll:exit-settlement-approve",
  ], true, true)
  await page.goto("/dashboard/payroll/final-settlements?case=48", { waitUntil: "domcontentloaded" })
  await expect(page.getByText(/HOLD-FIXTURE-48.*50,000/)).toBeVisible()
  await page.getByRole("button", { name: "Record referral" }).click()
  const pension = page.getByRole("dialog", { name: "External pension referral" })
  const claimDocuments = pension.getByLabel("Link documents from the offboarding case")
  await expect(claimDocuments.getByRole("option", { name: "Signed certificate" })).toHaveCount(0)
  await claimDocuments.selectOption("2")
  await pension.getByLabel("Pension referral reference").fill("NSSF-TEST-48")
  await pension.getByLabel("Date submitted or updated").fill("2027-02-15")
  await pension.getByLabel("Next follow-up date").fill("2027-02-18")
  await pension.getByLabel("Handoff or follow-up evidence").fill("Fictional fund handoff")
  await pension.getByRole("button", { name: "Save referral" }).click()
  await expect(page.getByText(/NSSF-TEST-48/)).toBeVisible()
  expect(posted()).toMatchObject({ status: "REFERRED", scheme: "NSSF", document_ids: [2] })

  await page.getByRole("button", { name: "Record certificate delivery" }).click()
  const certificate = page.getByRole("dialog", { name: "Record certificate delivery" })
  await certificate.getByLabel("Signed service certificate").selectOption("3")
  await certificate.getByLabel("Signed on").fill("2027-02-14")
  await certificate.getByLabel("Delivered on").fill("2027-02-15")
  await certificate.getByLabel("Delivery receipt or acknowledgement reference").fill("DEL-TEST-48")
  await certificate.getByRole("button", { name: "Save delivery evidence" }).click()
  await expect(page.getByText(/DEL-TEST-48/)).toBeVisible()
  expect(posted()).toEqual({
    document_id: 3, signed_on: "2027-02-14", delivered_on: "2027-02-15", delivery_reference: "DEL-TEST-48",
  })
})
