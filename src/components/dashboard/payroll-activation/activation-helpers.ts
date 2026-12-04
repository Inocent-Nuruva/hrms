/**
 * Pure helpers for Payroll → Activation: readiness badges, check grouping and
 * header counts. No React, so they are unit-tested directly.
 */
import type {
  EnrollmentPreviewLine,
  EnrollmentSummary,
  ValidationCheck,
} from "@/lib/payroll-activation-api"

export type ReadinessTone = "success" | "warning" | "danger" | "neutral"

export type ReadinessBadge = { label: string; tone: ReadinessTone }

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`
}

export type ValidationCounts = { ready: boolean; errorCount: number; warningCount: number }

/** Badge for a stored validation: ready / N errors / N warnings / not validated. */
export function readinessBadge(validation: ValidationCounts | null | undefined): ReadinessBadge {
  if (!validation) return { label: "Not validated", tone: "neutral" }
  if (!validation.ready) return { label: plural(Math.max(validation.errorCount, 1), "error"), tone: "danger" }
  if (validation.warningCount > 0) return { label: plural(validation.warningCount, "warning"), tone: "warning" }
  return { label: "Ready", tone: "success" }
}

export type GroupedChecks = {
  errors: ValidationCheck[]
  warnings: ValidationCheck[]
  passed: ValidationCheck[]
}

/** Failed ERROR checks, failed WARNING checks, then everything that passed. */
export function groupChecks(checks: readonly ValidationCheck[] | null | undefined): GroupedChecks {
  const grouped: GroupedChecks = { errors: [], warnings: [], passed: [] }
  for (const check of checks ?? []) {
    if (check.passed) grouped.passed.push(check)
    else if (check.severity === "ERROR") grouped.errors.push(check)
    else grouped.warnings.push(check)
  }
  return grouped
}

/**
 * The contract's EnrollmentSummary has no hold flag; read one if the server
 * adds it (`onHold` or `payrollHold`).
 */
export function summaryOnHold(row: EnrollmentSummary): boolean | null {
  const record = row as EnrollmentSummary & { onHold?: unknown; payrollHold?: unknown }
  const value = record.onHold ?? record.payrollHold
  return typeof value === "boolean" ? value : null
}

export type EnrollmentCounts = {
  approved: number
  active: number
  ready: number
  withErrors: number
  notValidated: number
}

/** Header counts over approved, scheduled, and active enrollments. */
export function countEnrollments(rows: readonly EnrollmentSummary[]): EnrollmentCounts {
  const counts: EnrollmentCounts = { approved: 0, active: 0, ready: 0, withErrors: 0, notValidated: 0 }
  for (const row of rows) {
    if (row.status === "APPROVED" || row.status === "SCHEDULED") counts.approved += 1
    else if (row.status === "ACTIVE") counts.active += 1
    else continue
    if (!row.validation) counts.notValidated += 1
    else if (row.validation.ready) counts.ready += 1
    else counts.withErrors += 1
  }
  return counts
}

const CATEGORY_ORDER: EnrollmentPreviewLine["category"][] = ["EARNING", "DEDUCTION", "EMPLOYER_CONTRIBUTION"]

/** Preview lines bucketed by category, in payslip order; empty buckets dropped. */
export function linesByCategory(lines: readonly EnrollmentPreviewLine[]) {
  return CATEGORY_ORDER.map((category) => ({
    category,
    lines: lines.filter((line) => line.category === category),
  })).filter((group) => group.lines.length > 0)
}

/** True only for an in-app path, so a server value can never become an external link. */
export function isInternalHref(href: string | null | undefined): href is string {
  return typeof href === "string" && href.startsWith("/") && !href.startsWith("//")
}
