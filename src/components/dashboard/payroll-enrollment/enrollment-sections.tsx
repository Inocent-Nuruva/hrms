"use client"

/**
 * Read-only and editing sections of the enrollment detail page: salary
 * breakdown, statutory memberships editor, approval timeline and the phase 3
 * validation summary.
 */
import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Open16Regular } from "@fluentui/react-icons"

import {
  ProfileNotice,
  RecordStatusTag,
  StepTimeline,
  type TimelineStep,
} from "@/components/dashboard/employee-profile/profile-kit"
import {
  DetailGrid,
  SetupTable,
  StepSection,
  formatDate,
  formatDateTime,
  formatMoney,
  humanize,
  type SetupColumn,
} from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { Button } from "@/components/ui/button"
import type {
  EnrollmentApprovalStep,
  EnrollmentDetail,
  EnrollmentValidationCheck,
  EnrollmentValidationSummary,
} from "@/lib/payroll-enrollment-api"
import type { SalaryBreakdownItem } from "@/lib/payroll-setup-api"

import { ACTIVATION_URL, plural } from "./payroll-enrollment-kit"
import { ContractWarningNotice } from "./contract-warning"

/* ---------- Salary breakdown ---------- */

type BreakdownRow = SalaryBreakdownItem & { key: string; group: string }

export function SalaryBreakdownSection({ detail, dirty, group }: {
  detail: EnrollmentDetail
  dirty: boolean
  group?: "Earning" | "Deduction" | "Employer contribution"
}) {
  const breakdown = detail.salary.breakdown
  const currency = detail.currency || "TZS"
  const rows: BreakdownRow[] = breakdown
    ? [
        ...breakdown.earnings.map((item, index) => ({ ...item, key: `e-${index}`, group: "Earning" })),
        ...breakdown.deductions.map((item, index) => ({ ...item, key: `d-${index}`, group: "Deduction" })),
        ...breakdown.employer_contributions.map((item, index) => ({ ...item, key: `c-${index}`, group: "Employer contribution" })),
      ]
    : []

  const columns: SetupColumn<BreakdownRow>[] = [
    {
      key: "component",
      header: "Component",
      className: "min-w-48",
      cell: (row) => (
        <div className="min-w-0">
          <div className="font-medium">{row.component_name}</div>
          <div className="text-xs text-muted-foreground">{row.component_code}</div>
        </div>
      ),
    },
    { key: "group", header: "Type", cell: (row) => row.group },
    { key: "calculation", header: "Calculation", cell: (row) => <span className="text-muted-foreground">{row.calculation}</span> },
    {
      key: "amount",
      header: "Monthly amount",
      numeric: true,
      cell: (row) => <span className="whitespace-nowrap">{formatMoney(row.amount, currency)}</span>,
    },
  ]

  return (
    <StepSection
      title={group === "Earning" ? "Inherited earnings and allowances" : group === "Employer contribution" ? "Employer contributions" : "Salary breakdown"}
      description={
        breakdown
          ? `Monthly breakdown of the approved salary on the enrollment's structure, as of ${formatDate(breakdown.as_of)}.`
          : undefined
      }
    >
      {dirty && breakdown ? (
        <ProfileNotice tone="info">The breakdown reflects the saved enrollment. Save your changes to recalculate it.</ProfileNotice>
      ) : null}
      {!breakdown ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
          {detail.salary.baseSalary === null
            ? "No approved salary is effective on the enrollment date, so no breakdown can be shown."
            : "The breakdown could not be built. Check that the salary structure is active on the enrollment date."}
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {breakdown.warnings.length ? (
            <ProfileNotice tone="warning">
              <ul className="list-disc space-y-0.5 pl-4">
                {breakdown.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </ProfileNotice>
          ) : null}
          <SetupTable ariaLabel="Salary breakdown" rows={group ? rows.filter((row) => row.group === group) : rows} columns={columns} rowKey={(row) => row.key} />
          <div className="rounded-lg border border-border bg-muted/20 p-4">
            <DetailGrid
              columns={4}
              items={[
                { label: "Gross pay", value: <span className="font-semibold tabular-nums">{formatMoney(breakdown.gross_pay, currency)}</span> },
                { label: "Taxable income", value: <span className="tabular-nums">{formatMoney(breakdown.taxable_income, currency)}</span> },
                { label: "Total deductions", value: <span className="tabular-nums">{formatMoney(breakdown.total_deductions, currency)}</span> },
                { label: "Net pay", value: <span className="font-semibold tabular-nums">{formatMoney(breakdown.net_pay, currency)}</span> },
                {
                  label: "Employer contributions",
                  value: <span className="tabular-nums">{formatMoney(breakdown.total_employer_contributions, currency)}</span>,
                },
                { label: "Employer cost", value: <span className="font-semibold tabular-nums">{formatMoney(breakdown.employer_cost, currency)}</span> },
              ]}
            />
          </div>
          {breakdown.period_items?.length ? (
            <p className="text-xs text-muted-foreground">
              Entered each period (not in this breakdown):{" "}
              {breakdown.period_items.map((item) => item.component_name || item.component_code).join(", ")}.
            </p>
          ) : null}
          {breakdown.statutory_skipped?.length ? (
            <p className="text-xs text-muted-foreground">
              Statutory schemes skipped: {breakdown.statutory_skipped.map((item) => `${item.scheme_code}: ${item.reason}`).join("; ")}.
            </p>
          ) : null}
        </div>
      )}
    </StepSection>
  )
}

/* ---------- Statutory memberships ---------- */

let membershipKey = 0
export function newMembershipKey() {
  membershipKey += 1
  return `m-${membershipKey}`
}

export function MembershipsSection({ detail }: { detail: EnrollmentDetail }) {
  const employeeNumber = detail.employee.employeeNumber
  return (
    <StepSection title="Statutory memberships" actions={employeeNumber ? (
      <Link className="text-sm text-primary underline" href={`/dashboard/employees/profile/${encodeURIComponent(employeeNumber)}?missing=statutory-memberships`}>Open employee memberships</Link>
    ) : null}>
      {detail.memberships.length ? <ul className="divide-y divide-border rounded-lg border border-border">
        {detail.memberships.map((row) => (
          <li key={row.id} className="flex flex-wrap justify-between gap-2 px-3 py-2 text-sm">
            <span>{row.schemeName ?? row.schemeCode} ? {row.membershipNumber ?? "No number"}</span>
            <span className="text-muted-foreground">{row.verificationReference ? "Verified" : "Awaiting verification"} ? {formatDate(row.effectiveFrom)}{row.effectiveTo ? ` to ${formatDate(row.effectiveTo)}` : ""}</span>
          </li>
        ))}
      </ul> : <p className="text-sm text-muted-foreground">No statutory memberships effective on this date.</p>}
    </StepSection>
  )
}

/* ---------- Approvals ---------- */

const STEP_STATE: Record<EnrollmentApprovalStep["state"], TimelineStep["state"]> = {
  DONE: "done",
  CURRENT: "current",
  WAITING: "upcoming",
  REJECTED: "stopped",
}

const DECISION_LABEL: Record<string, string> = {
  APPROVED: "Approved",
  REJECTED: "Rejected",
  AUTO_APPROVED: "Approved automatically",
}

function decisionText(decision: string) {
  return DECISION_LABEL[decision] ?? humanize(decision)
}

export function ApprovalSection({ detail }: { detail: EnrollmentDetail }) {
  const steps: TimelineStep[] = detail.approvals.map((step) => ({
    key: `level-${step.levelOrder}`,
    title: step.name,
    state: STEP_STATE[step.state] ?? "upcoming",
    badge:
      step.state === "CURRENT" ? (
        <RecordStatusTag status="PENDING" tone="warning" label="Waiting" />
      ) : step.decision ? (
        <RecordStatusTag status={step.decision.decision} label={decisionText(step.decision.decision)} />
      ) : null,
    meta: step.decision ? formatDateTime(step.decision.decidedAt) : undefined,
    description: (
      <>
        <span className="block">Approver: {step.approverLabel}</span>
        {step.decision?.decidedByName ? <span className="block">Decided by {step.decision.decidedByName}</span> : null}
        {step.decision?.note ? <span className="block italic">“{step.decision.note}”</span> : null}
      </>
    ),
  }))

  return (
    <StepSection
      title="Approval"
      description={
        detail.approvals.length
          ? "Each level is decided by its assigned role or named user according to your company’s approval settings."
          : "No approval levels apply: the EMPLOYEE_ENROLLMENT workflow is inactive or has no levels, so submitting approves directly."
      }
    >
      {steps.length ? <StepTimeline steps={steps} ariaLabel="Approval levels" /> : null}
      {detail.history.length ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">History</h3>
          <ol className="divide-y divide-border rounded-lg border border-border" aria-label="Approval history">
            {detail.history.map((entry, index) => (
              <li key={`${entry.decidedAt}-${index}`} className="flex flex-col gap-0.5 px-3 py-2 text-sm sm:flex-row sm:items-start sm:justify-between">
                <span className="min-w-0">
                  <span className="font-medium">{decisionText(entry.decision)}</span>
                  {entry.levelName ? <span className="text-muted-foreground"> · {entry.levelName}</span> : null}
                  {entry.decidedByName ? <span className="text-muted-foreground"> · {entry.decidedByName}</span> : null}
                  {entry.note ? <span className="block text-xs text-muted-foreground italic">“{entry.note}”</span> : null}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">{formatDateTime(entry.decidedAt)}</span>
              </li>
            ))}
          </ol>
        </div>
      ) : !steps.length ? (
        <p className="text-sm text-muted-foreground">No decisions yet.</p>
      ) : null}
    </StepSection>
  )
}

/* ---------- Validation (phase 3) ---------- */

function CheckRow({ check }: { check: EnrollmentValidationCheck }) {
  const tone = check.passed ? "success" : check.severity === "ERROR" ? "danger" : "warning"
  const label = check.passed ? "Passed" : check.severity === "ERROR" ? "Error" : "Warning"
  return (
    <li className="flex flex-col gap-1 px-3 py-2 text-sm sm:flex-row sm:items-start sm:justify-between">
      {check.contractWarning ? <ContractWarningNotice warning={check.contractWarning} /> : <span className="min-w-0">
        <span className="block">{check.message}</span>
        <span className="block text-xs text-muted-foreground">{humanize(check.code)}</span>
        {!check.passed && check.fixHint ? <span className="block text-xs text-muted-foreground">{check.fixHint}</span> : null}
        {!check.passed && check.fixHref ? (
          <Link href={check.fixHref} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
            Fix this <Open16Regular aria-hidden="true" />
          </Link>
        ) : null}
      </span>}
      <RecordStatusTag status={label.toUpperCase()} tone={tone} label={label} />
    </li>
  )
}

export function ValidationSection({ summary, beforeSubmission = false }: { summary: EnrollmentValidationSummary; beforeSubmission?: boolean }) {
  const router = useRouter()
  const ordered = [...summary.checks].sort((a, b) => {
    const rank = (check: EnrollmentValidationCheck) => (check.passed ? 2 : check.severity === "ERROR" ? 0 : 1)
    return rank(a) - rank(b)
  })
  return (
    <StepSection
      title="Validation"
      description={`Last checked ${formatDateTime(summary.checkedAt)}.`}
      actions={
        !beforeSubmission ? <Button appearance="secondary" onClick={() => router.push(ACTIVATION_URL)} icon={<Open16Regular />}>
          Open activation
        </Button> : null
      }
    >
      <ProfileNotice tone={summary.ready ? (summary.warningCount ? "warning" : "info") : "danger"}>
        {summary.ready
          ? `Ready for ${beforeSubmission ? "approval" : "activation"}${summary.warningCount ? ` with ${plural(summary.warningCount, "warning")}` : ""}.`
          : `Not ready: ${plural(summary.errorCount, "error")}${summary.warningCount ? ` and ${plural(summary.warningCount, "warning")}` : ""} to resolve.`}
      </ProfileNotice>
      {ordered.length ? (
        <ul className="divide-y divide-border rounded-lg border border-border" aria-label="Validation checks">
          {ordered.map((check) => (
            <CheckRow key={check.code} check={check} />
          ))}
        </ul>
      ) : null}
    </StepSection>
  )
}
