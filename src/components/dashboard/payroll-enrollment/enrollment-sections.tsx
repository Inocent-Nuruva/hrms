"use client"

/**
 * Read-only and editing sections of the enrollment detail page: salary
 * breakdown, statutory memberships editor, approval timeline and the phase 3
 * validation summary.
 */
import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Add20Regular, Delete20Regular, Open16Regular } from "@fluentui/react-icons"

import {
  ProfileNotice,
  RecordStatusTag,
  StepTimeline,
  type TimelineStep,
} from "@/components/dashboard/employee-profile/profile-kit"
import {
  DetailGrid,
  SelectField,
  SetupTable,
  StepSection,
  formatDate,
  formatDateTime,
  formatMoney,
  humanize,
  type SetupColumn,
} from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { Button } from "@/components/ui/button"
import { DateInput } from "@/components/ui/date-input"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import type {
  EnrollmentApprovalStep,
  EnrollmentDetail,
  EnrollmentValidationCheck,
  EnrollmentValidationSummary,
} from "@/lib/payroll-enrollment-api"
import type { SalaryBreakdownItem, StatutoryScheme } from "@/lib/payroll-setup-api"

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

export type MembershipDraft = {
  key: string
  schemeCode: string
  membershipNumber: string
  effectiveFrom: string
  effectiveTo: string
  verificationReference: string
  exceptionReference: string
}

let membershipKey = 0
export function newMembershipKey() {
  membershipKey += 1
  return `m-${membershipKey}`
}

export function MembershipsSection({
  detail,
  editable,
  rows,
  onChange,
  schemes,
  defaultEffectiveFrom,
  errors,
}: {
  detail: EnrollmentDetail
  editable: boolean
  rows: MembershipDraft[]
  onChange: (rows: MembershipDraft[]) => void
  /** Statutory schemes from Payroll → Setup; null when not available to this user. */
  schemes: StatutoryScheme[] | null
  defaultEffectiveFrom: string
  errors: Record<string, string | undefined>
}) {
  const closed = detail.memberships.filter((row) => row.effectiveTo && row.effectiveTo < detail.effectiveFrom)
  const heslbNote = (
    <ProfileNotice tone="info">
      Add HESLB only when the repayment obligation is confirmed. Record the verification reference for each applicable membership.
    </ProfileNotice>
  )

  if (!editable) {
    const open = detail.memberships.filter((row) => !row.effectiveTo || row.effectiveTo >= detail.effectiveFrom)
    return (
      <StepSection title="Statutory memberships" description="Schemes the employee is a member of, with membership numbers.">
        {heslbNote}
        {open.length ? (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {open.map((row) => (
              <li key={row.id} className="flex flex-col gap-0.5 px-3 py-2 text-sm sm:flex-row sm:items-center sm:justify-between">
                <span className="min-w-0">
                  <span className="font-medium">{row.schemeCode}</span>
                  {row.schemeName ? <span className="text-muted-foreground"> · {row.schemeName}</span> : null}
                </span>
                <span className="text-xs text-muted-foreground">
                  {row.membershipNumber || "No number"} · from {formatDate(row.effectiveFrom)}
                  {row.effectiveTo ? ` to ${formatDate(row.effectiveTo)}` : ""}
                  {row.verificationReference ? ` · Verified: ${row.verificationReference}` : ""}
                  {row.exceptionReference ? ` · Exception: ${row.exceptionReference}` : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No statutory memberships recorded.</p>
        )}
        <ClosedMemberships rows={closed} />
      </StepSection>
    )
  }

  const schemeOptions = (current: string) => {
    const list = (schemes ?? [])
      .filter((scheme) => scheme.isActive || scheme.code === current)
      .map((scheme) => ({ value: scheme.code, label: `${scheme.code} — ${scheme.name}` }))
    if (current && !list.some((option) => option.value === current)) list.push({ value: current, label: current })
    return list
  }

  const update = (key: string, patch: Partial<MembershipDraft>) =>
    onChange(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)))

  return (
    <StepSection
      title="Statutory memberships"
      description="These proposed memberships take effect when the enrollment activates."
      actions={
        <Button
          appearance="secondary"
          icon={<Add20Regular />}
          onClick={() =>
            onChange([...rows, {
              key: newMembershipKey(), schemeCode: "", membershipNumber: "", effectiveFrom: defaultEffectiveFrom,
              effectiveTo: "", verificationReference: "", exceptionReference: "",
            }])
          }
        >
          Add membership
        </Button>
      }
    >
      {heslbNote}
      {schemes === null ? (
        <ProfileNotice tone="warning">
          The statutory scheme list is not available to you; type the scheme code (for example NSSF, NHIF or HESLB).
        </ProfileNotice>
      ) : null}
      {rows.length ? (
        <ul className="flex flex-col gap-3" aria-label="Statutory memberships">
          {rows.map((row, index) => (
            <li key={row.key} className="rounded-lg border border-border p-3">
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,0.9fr)_auto] sm:items-start">
                {schemes === null ? (
                  <FormField label="Scheme code" required error={errors[`${row.key}.scheme`] ?? null}>
                    <Input
                      value={row.schemeCode}
                      maxLength={30}
                      onChange={(_event, data) => update(row.key, { schemeCode: data.value.toUpperCase() })}
                    />
                  </FormField>
                ) : (
                  <SelectField
                    label="Scheme"
                    required
                    value={row.schemeCode}
                    onChange={(value) => update(row.key, { schemeCode: value })}
                    options={schemeOptions(row.schemeCode)}
                    placeholder="Choose a scheme"
                    error={errors[`${row.key}.scheme`] ?? null}
                  />
                )}
                <FormField label="Membership number" error={errors[`${row.key}.number`] ?? null}>
                  <Input
                    value={row.membershipNumber}
                    maxLength={100}
                    onChange={(_event, data) => update(row.key, { membershipNumber: data.value })}
                  />
                </FormField>
                <FormField label="Effective from" error={errors[`${row.key}.date`] ?? null}>
                  <DateInput
                    value={row.effectiveFrom}
                    onValueChange={(value) => update(row.key, { effectiveFrom: value })}
                    className="!max-w-none"
                  />
                </FormField>
                <Button
                  appearance="subtle"
                  icon={<Delete20Regular />}
                  aria-label={`Remove membership ${index + 1}`}
                  className="sm:mt-6"
                  onClick={() => onChange(rows.filter((item) => item.key !== row.key))}
                />
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <FormField label="Effective to" error={errors[`${row.key}.endDate`] ?? null}>
                  <DateInput value={row.effectiveTo} onValueChange={(value) => update(row.key, { effectiveTo: value })} className="!max-w-none" />
                </FormField>
                <FormField label="Verification reference">
                  <Input value={row.verificationReference} maxLength={160}
                    onChange={(_, data) => update(row.key, { verificationReference: data.value })} />
                </FormField>
                <FormField label="Approved exception reference">
                  <Input value={row.exceptionReference} maxLength={160}
                    onChange={(_, data) => update(row.key, { exceptionReference: data.value })} />
                </FormField>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
          No memberships. Add the pension, health insurance and HESLB schemes the employee belongs to.
        </p>
      )}
      <ClosedMemberships rows={closed} />
    </StepSection>
  )
}

function ClosedMemberships({ rows }: { rows: EnrollmentDetail["memberships"] }) {
  if (!rows.length) return null
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-xs font-medium text-muted-foreground">Ended memberships ({rows.length})</summary>
      <ul className="mt-2 divide-y divide-border rounded-lg border border-border">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-col gap-0.5 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
            <span>
              <span className="font-medium">{row.schemeCode}</span>
              {row.membershipNumber ? <span className="text-muted-foreground"> · {row.membershipNumber}</span> : null}
            </span>
            <span className="text-xs text-muted-foreground">
              {formatDate(row.effectiveFrom)} – {formatDate(row.effectiveTo)}
            </span>
          </li>
        ))}
      </ul>
    </details>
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
