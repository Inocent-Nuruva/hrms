import type { AdminRecord } from "@/lib/admin-api"
import type { FinancePayrollOverview } from "@/lib/my-finance-api"

export type FinanceSetupStatus = "complete" | "incomplete" | "missing" | "not-applicable" | "unavailable"

export type FinanceSetupCheck = {
  key: string
  label: string
  status: FinanceSetupStatus
  detail: string
  countsTowardCompleteness: boolean
}

type SetupCheckGroups = {
  salary: FinanceSetupCheck[]
  payment: FinanceSetupCheck[]
  statutory: FinanceSetupCheck[]
}

function check(
  key: string,
  label: string,
  status: FinanceSetupStatus,
  detail: string,
  countsTowardCompleteness = false,
): FinanceSetupCheck {
  return { key, label, status, detail, countsTowardCompleteness }
}

function recordList(value: unknown): AdminRecord[] {
  return Array.isArray(value)
    ? value.filter((row): row is AdminRecord => Boolean(row && typeof row === "object" && !Array.isArray(row)))
    : []
}

function normalizedText(value: unknown) {
  return typeof value === "string" ? value.trim().toLowerCase() : ""
}

function recordDate(value: unknown) {
  return typeof value === "string" ? /^\d{4}-\d{2}-\d{2}/.exec(value)?.[0] : undefined
}

function isEffective(record: AdminRecord, day: string) {
  const from = recordDate(record.effective_from)
  const to = recordDate(record.effective_to)
  return (!from || from <= day) && (!to || to >= day)
}

function profileBankCheck(profile: AdminRecord | null | undefined, day: string) {
  const key = "profile-bank"
  const label = "Bank details on file"
  const banks = recordList(profile?.bank_accounts ?? profile?.bankAccounts)
    .filter((row) => normalizedText(row.verification_status) !== "archived")
  if (!banks.length) {
    return check(key, label, "unavailable", profile ? "No bank account shown in your profile." : "Your bank details are unavailable.")
  }
  const current = banks.filter((row) => isEffective(row, day))
  const verified = current.find((row) => normalizedText(row.verification_status) === "verified")
  const bankName = typeof verified?.bank_name === "string" ? verified.bank_name.trim() : ""
  return verified
    ? check(key, label, "complete", bankName ? `${bankName} · Verified` : "Verified account on file")
    : check(key, label, "incomplete", current.length ? "Verification pending" : "No currently effective account")
}

function profileIdCheck(
  profile: AdminRecord | null | undefined,
  day: string,
  type: "tax_id" | "social_security",
) {
  const taxId = type === "tax_id"
  const key = taxId ? "tax-id" : "social-security-id"
  const label = taxId ? "Tax identification on file" : "Social security identification on file"
  const records = recordList(profile?.identifications ?? profile?.identificationDocuments)
    .filter((row) => normalizedText(row.identification_type) === type)
  if (!records.length) {
    return check(key, label, "unavailable", profile ? "No matching ID is shown in your profile." : "Your identification records are unavailable.")
  }
  const current = records.filter((row) => {
    const issued = recordDate(row.issue_date)
    const expiry = recordDate(row.expiry_date)
    return (!issued || issued <= day) && (!expiry || expiry >= day)
  })
  return current.some((row) => row.is_verified === true)
    ? check(key, label, "complete", "Verified ID on file")
    : check(key, label, "incomplete", current.length ? "Verification pending" : "No currently valid ID")
}

export function getFinanceSetupChecks(
  overview: FinancePayrollOverview | null,
  profile: AdminRecord | null | undefined,
  day: string,
): SetupCheckGroups {
  const salary = overview?.payslip ?? overview?.estimate
  const knownStructure = overview?.estimate?.grossSalary != null
  const checks: SetupCheckGroups = {
    salary: [
      salary
        ? check("basic-salary", "Basic salary", "complete", "Basic salary is on file.", true)
        : overview
          ? check("basic-salary", "Basic salary", "missing", "No approved basic salary is available for this month.", true)
          : check("basic-salary", "Basic salary", "unavailable", "Basic salary could not be checked."),
      knownStructure
        ? check("salary-structure", "Salary structure", "complete", "A salary structure is available for the estimate.", true)
        : check("salary-structure", "Salary structure", "unavailable", "The assigned structure could not be verified."),
    ],
    payment: [
      check("payment-method", "Payment method", "unavailable", "Your configured payment method is unavailable."),
      check("payroll-bank", "Payroll bank account", "unavailable", "The account selected for payroll is unavailable."),
      profileBankCheck(profile, day),
    ],
    statutory: [
      profileIdCheck(profile, day, "tax_id"),
      profileIdCheck(profile, day, "social_security"),
      check("pension", "Pension membership", "unavailable", "Your applicable scheme and enrollment could not be verified."),
      check("health-insurance", "Health insurance", "unavailable", "Your eligibility and enrollment could not be verified."),
      check("statutory-applicability", "Other payroll requirements", "unavailable", "Your company's additional requirements are unavailable."),
    ],
  }

  if (profile !== null || salary) return checks

  const notApplicable = ({ key, label }: FinanceSetupCheck) =>
    check(key, label, "not-applicable", "No employee profile is linked to this account.")
  return {
    salary: checks.salary.map(notApplicable),
    payment: checks.payment.map(notApplicable),
    statutory: checks.statutory.map(notApplicable),
  }
}

export function getFinanceSetupSummary(checks: FinanceSetupCheck[]) {
  let complete = 0
  let incomplete = 0
  let missing = 0

  for (const item of checks) {
    if (!item.countsTowardCompleteness) continue
    if (item.status === "complete") complete++
    if (item.status === "incomplete") incomplete++
    if (item.status === "missing") missing++
  }

  const checked = complete + incomplete + missing
  return { percent: checked ? Math.round(100 * complete / checked) : null, complete, incomplete, missing, checked }
}
