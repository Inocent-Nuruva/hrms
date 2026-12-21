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
  const label = "Profile bank"
  const banks = recordList(profile?.bank_accounts ?? profile?.bankAccounts)
    .filter((row) => normalizedText(row.verification_status) !== "archived")
  if (!banks.length) {
    return check(key, label, "unavailable", profile ? "No account on file" : "Unavailable")
  }
  const current = banks.filter((row) => isEffective(row, day))
  const verified = current.find((row) => normalizedText(row.verification_status) === "verified")
  const bankName = typeof verified?.bank_name === "string" ? verified.bank_name.trim() : ""
  return verified
    ? check(key, label, "complete", bankName ? `${bankName} · Verified` : "Verified")
    : check(key, label, "incomplete", current.length ? "Verification pending" : "No active account")
}

function profileIdCheck(
  profile: AdminRecord | null | undefined,
  day: string,
  type: "tax_id" | "social_security",
) {
  const taxId = type === "tax_id"
  const key = taxId ? "tax-id" : "social-security-id"
  const label = taxId ? "Tax ID" : "Social security ID"
  const records = recordList(profile?.identifications ?? profile?.identificationDocuments)
    .filter((row) => normalizedText(row.identification_type) === type)
  if (!records.length) {
    return check(key, label, "unavailable", profile ? "No ID on file" : "Unavailable")
  }
  const current = records.filter((row) => {
    const issued = recordDate(row.issue_date)
    const expiry = recordDate(row.expiry_date)
    return (!issued || issued <= day) && (!expiry || expiry >= day)
  })
  return current.some((row) => row.is_verified === true)
    ? check(key, label, "complete", "Verified")
    : check(key, label, "incomplete", current.length ? "Verification pending" : "No valid ID")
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
        ? check("basic-salary", "Basic salary", "complete", "On file", true)
        : overview
          ? check("basic-salary", "Basic salary", "missing", "No approved amount", true)
          : check("basic-salary", "Basic salary", "unavailable", "Unavailable"),
      knownStructure
        ? check("salary-structure", "Salary structure", "complete", "Available for estimate", true)
        : check("salary-structure", "Salary structure", "unavailable", "Unverified"),
    ],
    payment: [
      check("payment-method", "Payment method", "unavailable", "Unavailable"),
      check("payroll-bank", "Payroll bank", "unavailable", "Unavailable"),
      profileBankCheck(profile, day),
    ],
    statutory: [
      profileIdCheck(profile, day, "tax_id"),
      profileIdCheck(profile, day, "social_security"),
      check("pension", "Pension", "unavailable", "Unverified"),
      check("health-insurance", "Health insurance", "unavailable", "Unverified"),
      check("statutory-applicability", "Other requirements", "unavailable", "Unavailable"),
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
