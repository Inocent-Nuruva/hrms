"use client"

import * as React from "react"
import Link from "next/link"
import {
  ArrowClockwise20Regular,
  CheckmarkCircle20Regular,
  ErrorCircle20Regular,
  Open20Regular,
  PauseCircle20Regular,
  PlayCircle20Regular,
  ShieldCheckmark20Regular,
  Stop20Regular,
  Warning20Regular,
} from "@fluentui/react-icons"

import {
  ProfileErrorState,
  ProfileLoadingState,
  ProfileNotice,
} from "@/components/dashboard/employee-profile/profile-kit"
import {
  SetupTable,
  StepSection,
  formatDate,
  formatDateTime,
  formatMoney,
  humanize,
  todayIso,
  useSetupAction,
} from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { fluentConfirm, fluentForm } from "@/components/ui/fluent-dialog-service"
import { toast } from "@/components/ui/fluent-toast-store"
import { IconBadge } from "@/components/ui/icon-badge"
import { ContractWarningNotice } from "@/components/dashboard/payroll-enrollment/contract-warning"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canAccessDashboardRoute, canPerformPermission } from "@/lib/dashboard-permissions"
import {
  payrollActivationApi,
  type EnrollmentDetail,
  type EnrollmentPreview,
  type EnrollmentSummary,
  type EnrollmentValidation,
  type ValidationCheck,
} from "@/lib/payroll-activation-api"

import { groupChecks, isInternalHref, linesByCategory } from "./activation-helpers"
import { EnrollmentStatusTag, MetricTile, employeeLine, useKeyedData, type PayrollActivationPermissions } from "./activation-kit"

type StoredValidation = Omit<EnrollmentValidation, "enrollmentId" | "preview"> & {
  preview?: EnrollmentPreview | null
}

/**
 * One enrollment's details, net pay preview, and activation actions
 * (activate, hold, release, end).
 * Users with payroll:activate get a fresh validation when it opens; others see
 * the last stored result.
 */
export function EnrollmentValidationDrawer({
  row,
  permissions,
  onClose,
  onChanged,
}: {
  row: EnrollmentSummary
  permissions: PayrollActivationPermissions
  onClose: () => void
  /** Called after any change so the list and header refresh. */
  onChanged: () => void
}) {
  const detailQuery = useKeyedData((token) => payrollActivationApi.getEnrollment(token, row.id), String(row.id))
  const { busy, run } = useSetupAction()
  const [validation, setValidation] = React.useState<EnrollmentValidation | null>(null)
  const [validating, setValidating] = React.useState(false)

  const detail = detailQuery.data
  const status = detail?.status ?? row.status
  const current: EnrollmentSummary = detail ?? row
  const pendingActivation = status === "APPROVED" || status === "SCHEDULED"
  const canValidate = permissions.canActivate && (pendingActivation || status === "ACTIVE")
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Dar_es_Salaam",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())
  const startsLater = current.effectiveFrom > today

  const revalidate = React.useCallback(
    async (options: { quiet?: boolean } = {}) => {
      setValidating(true)
      try {
        const result = await run("validate", (token) => payrollActivationApi.validate(token, row.id), {
          failure: "Validation could not be run",
        })
        if (!result) return null
        setValidation(result)
        if (!options.quiet) toast.success(result.ready ? "Validation passed" : "Validation finished with errors")
        onChanged()
        return result
      } finally {
        setValidating(false)
      }
    },
    [onChanged, row.id, run],
  )

  // Fresh validation on open for users who may run it.
  const autoValidated = React.useRef(false)
  React.useEffect(() => {
    if (autoValidated.current || !canValidate || !detail || detailQuery.loading) return
    autoValidated.current = true
    void revalidate({ quiet: true })
  }, [canValidate, detail, detailQuery.loading, revalidate])

  const shown: StoredValidation | null = validation ?? detail?.validationSummary ?? null
  const onHold = detail?.profile?.payrollHold ?? false

  /** After an action: show the new state, or reload when it failed (it may have been changed by someone else). */
  async function afterChange(result: EnrollmentDetail | undefined) {
    if (result) {
      detailQuery.setData(result)
      onChanged()
      return true
    }
    await detailQuery.reload()
    return false
  }

  async function activate() {
    const ready = validation?.ready ?? shown?.ready
    if (!ready) {
      toast.error("Fix the failed checks and validate again before activating.")
      return
    }
    const ok = await fluentConfirm(
      `Activate payroll for ${current.employee.fullName} from ${formatDate(current.effectiveFrom)}? The enrollment is validated again first; any earlier active enrollment of this employee ends the day before.`,
      { title: "Activate enrollment", confirmLabel: "Activate" },
    )
    if (!ok) return
    const result = await run("activate", (token) => payrollActivationApi.activate(token, row.id, current.version), {
      success: "Enrollment activated",
    })
    if (await afterChange(result)) void revalidate({ quiet: true })
  }

  async function hold() {
    const values = await fluentForm([
      { name: "reason", label: "Reason", type: "textarea", required: true },
      { name: "review_on", label: "Review date", type: "date" },
      { name: "expected_release_on", label: "Expected release date", type: "date" },
    ], { title: "Hold payroll", confirmLabel: "Hold", message: `Schedule follow-up for ${current.employee.fullName}'s payroll hold.` })
    if (!values) return
    if (values.reason.trim().length < 3) {
      toast.error("Enter a reason for the hold (at least 3 characters).")
      return
    }
    const result = await run("hold", (token) => payrollActivationApi.hold(token, row.id, values.reason.trim(), {
      review_on: values.review_on || undefined, expected_release_on: values.expected_release_on || undefined,
    }), {
      success: "Payroll put on hold",
    })
    if (await afterChange(result) && canValidate) void revalidate({ quiet: true })
  }

  async function release() {
    const ok = await fluentConfirm(`Release the payroll hold on ${current.employee.fullName}?`, {
      title: "Release hold",
      confirmLabel: "Release",
    })
    if (!ok) return
    const result = await run("release", (token) => payrollActivationApi.release(token, row.id), {
      success: "Payroll hold released",
    })
    if (await afterChange(result) && canValidate) void revalidate({ quiet: true })
  }

  async function end() {
    const values = await fluentForm(
      [
        {
          name: "effective_to",
          label: "Last day on payroll",
          type: "date",
          required: true,
          defaultValue: todayIso(),
          hint: `On or after ${formatDate(current.effectiveFrom)}.`,
        },
        { name: "reason", label: "Reason", type: "textarea", required: true },
      ],
      {
        title: "End enrollment",
        confirmLabel: "End enrollment",
        message: `End ${current.employee.fullName}'s payroll enrollment. The employee is not paid for periods after this date.`,
      },
    )
    if (!values) return
    if (!/^\d{4}-\d{2}-\d{2}$/.test(values.effective_to) || values.effective_to < current.effectiveFrom) {
      toast.error(`The last day must be on or after ${formatDate(current.effectiveFrom)}.`)
      return
    }
    if (values.reason.length < 3) {
      toast.error("Enter a reason (at least 3 characters).")
      return
    }
    const result = await run(
      "end",
      (token) => payrollActivationApi.end(token, row.id, {
        effective_to: values.effective_to,
        reason: values.reason,
        expected_version: current.version,
      }),
      { success: "Payroll end date saved" },
    )
    await afterChange(result)
  }

  const isBusy = busy !== null || validating
  const ready = shown?.ready ?? false

  const footer = (
    <>
      <Button appearance="secondary" onClick={onClose} disabled={busy !== null}>
        Close
      </Button>
      <Link
        href={`/dashboard/payroll/enrollment/${row.id}`}
        className="inline-flex items-center gap-1.5 self-center px-2 text-sm font-medium text-primary hover:underline"
      >
        <Open20Regular aria-hidden="true" className="size-4" />
        Open enrollment
      </Link>
      {canValidate ? (
        <Button
          appearance="secondary"
          icon={<ArrowClockwise20Regular />}
          disabled={isBusy || (!detail && detailQuery.loading)}
          onClick={() => void revalidate()}
        >
          {validating ? "Validating…" : "Re-validate"}
        </Button>
      ) : null}
      {permissions.canActivate && detail && (pendingActivation || status === "ACTIVE") ? (
        onHold ? (
          <Button appearance="secondary" icon={<PlayCircle20Regular />} disabled={isBusy} onClick={() => void release()}>
            {busy === "release" ? "Releasing…" : "Release hold"}
          </Button>
        ) : (
          <Button appearance="secondary" icon={<PauseCircle20Regular />} disabled={isBusy} onClick={() => void hold()}>
            {busy === "hold" ? "Holding…" : "Hold"}
          </Button>
        )
      ) : null}
      {permissions.canActivate && status === "ACTIVE" ? (
        <Button appearance="secondary" icon={<Stop20Regular />} disabled={isBusy} onClick={() => void end()}>
          {busy === "end" ? "Ending…" : "End"}
        </Button>
      ) : null}
      {permissions.canActivate && pendingActivation && !startsLater ? (
        <Button
          appearance="primary"
          icon={<CheckmarkCircle20Regular />}
          disabled={isBusy || !ready || onHold}
          title={ready ? undefined : "Open enrollment to review failed checks"}
          onClick={() => void activate()}
        >
          {busy === "activate" ? "Activating…" : "Activate"}
        </Button>
      ) : null}
    </>
  )

  return (
    <AppDrawer
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      size="lg"
      icon={<ShieldCheckmark20Regular />}
      title={current.employee.fullName}
      description={employeeLine(current.employee) || undefined}
      headerAside={<EnrollmentStatusTag status={status} />}
      busy={busy !== null}
      footer={footer}
    >
      <div className="flex flex-col gap-4">
        {!permissions.canActivate ? (
          <ProfileNotice tone="info">
            Read only: you need the payroll activation permission to validate, activate, hold or end enrollments.
          </ProfileNotice>
        ) : null}
        {onHold && (!shown || !shown.checks.some((check) => check.code === "PAYROLL_HOLD" && !check.passed)) ? (
          <ProfileNotice>
            Payroll is on hold{detail?.profile?.payrollHoldReason ? `: ${detail.profile.payrollHoldReason}` : ""}. The employee is
            left out of payroll until the hold is released.
          </ProfileNotice>
        ) : null}
        {pendingActivation && startsLater ? (
          <ProfileNotice tone="info">
            Scheduled to activate on {formatDate(current.effectiveFrom)} after validation.
          </ProfileNotice>
        ) : null}
        {pendingActivation && current.activationBlockedReason ? (
          <ProfileNotice tone="warning">{current.activationBlockedReason}</ProfileNotice>
        ) : null}
        {status === "ACTIVE" && current.effectiveTo ? (
          <ProfileNotice tone="info">
            The last eligible payroll day is {formatDate(current.effectiveTo)}.
          </ProfileNotice>
        ) : null}
        {status === "ENDED" ? (
          <ProfileNotice tone="info">
            This enrollment ended{current.effectiveTo ? ` on ${formatDate(current.effectiveTo)}` : ""}
            {detail?.endReason ? `: ${detail.endReason}` : "."}
          </ProfileNotice>
        ) : null}

        <EnrollmentFacts current={current} detail={detail} />
        {shown ? (
          <AttentionSection
            checks={shown.checks}
            enrollmentId={row.id}
            employeeNumber={current.employee.employeeNumber}
            canReleaseHold={permissions.canActivate && onHold}
            onReleaseHold={() => void release()}
            releaseBusy={isBusy}
          />
        ) : null}
        {detailQuery.error && !detail ? (
          <ProfileNotice tone="warning">Enrollment details could not be loaded: {detailQuery.error}</ProfileNotice>
        ) : null}

        {validating && !shown ? (
          <ProfileLoadingState label="Validating enrollment…" rows={4} />
        ) : detailQuery.loading && !detail && !shown ? (
          <ProfileLoadingState label="Loading enrollment…" rows={4} />
        ) : shown ? (
          <PreviewSection validation={shown} currency={current.currency} canValidate={canValidate} />
        ) : detailQuery.error && !canValidate ? (
          <ProfileErrorState message={detailQuery.error} onRetry={() => void detailQuery.reload()} />
        ) : null}
      </div>
    </AppDrawer>
  )
}

/* ---------- Actionable issues ---------- */

function fixLinkLabel(href: string) {
  const params = new URLSearchParams(href.split("?")[1] ?? "")
  if (href.startsWith("/dashboard/payroll/setup")) {
    const step = params.get("step")
    const names: Record<string, string> = {
      general: "general settings",
      calendars: "payroll calendars",
      statutory: "statutory setup",
      components: "pay components",
      grades: "salary grades",
      structures: "salary structures",
      policies: "payroll policies",
      accounting: "payroll accounting",
    }
    return step && names[step] ? `Open ${names[step]}` : "Open payroll setup"
  }
  if (href.startsWith("/dashboard/employees/profile/")) {
    const missing = params.get("missing")
    if (missing === "identifications") return "Open employee identifications"
    if (missing === "statutory-memberships") return "Open statutory memberships"
    return "Open employee profile"
  }
  if (href.startsWith("/dashboard/payroll/enrollment/")) return "Open enrollment"
  return "Open fix page"
}

function AttentionSection({
  checks,
  enrollmentId,
  employeeNumber,
  canReleaseHold,
  onReleaseHold,
  releaseBusy,
}: {
  checks: ValidationCheck[]
  enrollmentId: number
  employeeNumber: string | null
  canReleaseHold: boolean
  onReleaseHold: () => void
  releaseBusy: boolean
}) {
  const actor = useDashboardActor()
  const { errors, warnings } = groupChecks(checks)
  const issues = [...errors, ...warnings]
  if (!issues.length) return null

  return (
    <section aria-labelledby="activation-attention-title" className="min-w-0 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="activation-attention-title" className="text-sm font-semibold text-foreground">Needs attention</h2>
        <p className="text-xs text-muted-foreground">
          {errors.length ? `${errors.length} error${errors.length === 1 ? "" : "s"}` : null}
          {errors.length && warnings.length ? " · " : null}
          {warnings.length ? `${warnings.length} warning${warnings.length === 1 ? "" : "s"}` : null}
        </p>
      </div>
      <ul className="mt-3 space-y-2">
        {issues.map((check) => {
          const isError = check.severity === "ERROR"
          const fallback = check.code === "EMPLOYEE_STATUS" && check.severity === "WARNING" && employeeNumber
            ? `/dashboard/employees/profile/${encodeURIComponent(employeeNumber)}`
            : `/dashboard/payroll/enrollment/${enrollmentId}`
          const requestedHref = check.fixHref ?? (check.code === "PAYROLL_HOLD" ? null : fallback)
          const href = isInternalHref(requestedHref) && actor.ready &&
            canAccessDashboardRoute(requestedHref.split("?")[0], actor.permissionLabels, actor.accessMode)
              ? requestedHref
              : null
          const contractHref = check.contractWarning?.fixHref
          const canFixContract = isInternalHref(contractHref) && actor.ready &&
            canPerformPermission(actor.permissionLabels, "employment_contracts:manage") &&
            canAccessDashboardRoute(contractHref.split("?")[0], actor.permissionLabels, actor.accessMode)
          return (
            <li key={check.code} className={`flex min-w-0 items-start gap-3 rounded-lg border p-3 ${isError ? "border-rose-200 bg-rose-50/40 dark:border-rose-900/60 dark:bg-rose-950/20" : "border-amber-200 bg-amber-50/40 dark:border-amber-900/60 dark:bg-amber-950/20"}`}>
              <IconBadge size="xs" tone={isError ? "danger" : "warning"}>
                {isError ? <ErrorCircle20Regular /> : <Warning20Regular />}
              </IconBadge>
              <div className="min-w-0 flex-1 space-y-1 text-sm">
                {check.contractWarning ? <ContractWarningNotice warning={check.contractWarning} /> : (
                  <>
                    <p className="font-medium text-foreground">{check.message}</p>
                    {check.fixHint ? <p className="text-xs text-muted-foreground">{check.fixHint}</p> : null}
                  </>
                )}
                {!check.contractWarning && href ? (
                  <Link href={href} className="inline-flex items-center gap-1 text-xs font-semibold text-primary underline underline-offset-2">
                    {fixLinkLabel(href)}
                    <Open20Regular aria-hidden="true" className="size-4" />
                  </Link>
                ) : null}
                {check.code === "PAYROLL_HOLD" && canReleaseHold ? (
                  <Button appearance="secondary" size="sm" disabled={releaseBusy} onClick={onReleaseHold}>Release hold</Button>
                ) : null}
                {actor.ready && !check.contractWarning && !href && !(check.code === "PAYROLL_HOLD" && canReleaseHold) ? (
                  <p className="text-xs text-muted-foreground">Ask a payroll administrator to resolve this item.</p>
                ) : null}
                {actor.ready && check.contractWarning && !canFixContract ? (
                  <p className="text-xs text-muted-foreground">Ask HR to review this employment contract.</p>
                ) : null}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/* ---------- Facts ---------- */

function EnrollmentFacts({ current, detail }: { current: EnrollmentSummary; detail: EnrollmentDetail | null }) {
  const payrollDetails = [
    { label: "Calendar", value: current.calendarName || "—" },
    { label: "Salary structure", value: current.salaryStructureCode || "—" },
    { label: "Effective", value: `${formatDate(current.effectiveFrom)}${current.effectiveTo ? ` – ${formatDate(current.effectiveTo)}` : " onwards"}` },
    { label: "Payroll number", value: detail?.profile?.payrollNumber ?? "—" },
    { label: "Payment method", value: detail ? humanize(detail.paymentMethod) : "—" },
  ]
  const activity = [
    { label: "Approved", value: formatDateTime(current.approvedAt) },
    { label: "Activated", value: formatDateTime(current.activatedAt) },
    { label: "Payroll hold", value: detail?.profile ? (detail.profile.payrollHold ? "On hold" : "No") : "—" },
  ]

  return (
    <div className="grid min-w-0 gap-3 @3xl/drawer:grid-cols-[minmax(0,1.6fr)_minmax(15rem,1fr)]">
      <section aria-labelledby="activation-enrollment-title" className="min-w-0 rounded-xl border border-border bg-card p-4">
        <h2 id="activation-enrollment-title" className="text-sm font-semibold text-foreground">Enrollment</h2>
        <dl className="mt-3 rounded-lg bg-muted/40 px-3 py-2.5">
          <dt className="text-xs text-muted-foreground">Base salary</dt>
          <dd className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">{formatMoney(current.baseSalary, current.currency)}</dd>
        </dl>
        <dl className="mt-4 grid min-w-0 gap-x-6 gap-y-3 @sm/drawer:grid-cols-2">
          {payrollDetails.map(({ label, value }) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-0.5 text-sm font-medium wrap-anywhere text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section aria-labelledby="activation-activity-title" className="min-w-0 rounded-xl border border-border bg-card p-4">
        <h2 id="activation-activity-title" className="text-sm font-semibold text-foreground">Status & dates</h2>
        <dl className="mt-3 grid min-w-0 gap-3 @sm/drawer:grid-cols-3 @3xl/drawer:grid-cols-1">
          {activity.map(({ label, value }) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-0.5 text-sm font-medium wrap-anywhere text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  )
}

/* ---------- Preview ---------- */

const CATEGORY_TITLES: Record<EnrollmentPreview["lines"][number]["category"], string> = {
  EARNING: "Earnings",
  DEDUCTION: "Deductions",
  EMPLOYER_CONTRIBUTION: "Employer contributions",
}

function PreviewSection({
  validation,
  currency,
  canValidate,
}: {
  validation: StoredValidation
  currency: string
  canValidate: boolean
}) {
  const preview = validation.preview
  if (preview === undefined) {
    return (
      <StepSection title="Net pay preview" className="rounded-xl border border-border bg-card p-4">
        <ProfileNotice tone="info">
          The preview is calculated when the enrollment is validated.{canValidate ? " Run Re-validate to see it." : ""}
        </ProfileNotice>
      </StepSection>
    )
  }
  if (preview === null) {
    return (
      <StepSection title="Net pay preview" className="rounded-xl border border-border bg-card p-4">
        <ProfileNotice>The salary could not be built for a preview. Fix the salary and structure checks first.</ProfileNotice>
      </StepSection>
    )
  }
  const negative = Number(preview.netPay) < 0
  return (
    <StepSection title="Net pay preview" description="One month at the effective date. No payment is made." className="rounded-xl border border-border bg-card p-4">
      <div className="grid gap-2 @sm/drawer:grid-cols-2 @lg/drawer:grid-cols-3 @3xl/drawer:grid-cols-5">
        <MetricTile label="Gross pay" value={formatMoney(preview.grossPay, currency)} />
        <MetricTile label="Taxable income" value={formatMoney(preview.taxableIncome, currency)} />
        <MetricTile label="Deductions" value={formatMoney(preview.totalDeductions, currency)} />
        <MetricTile label="Net pay" value={formatMoney(preview.netPay, currency)} tone={negative ? "danger" : "success"} />
        <MetricTile label="Employer cost" value={formatMoney(preview.employerCost, currency)} />
      </div>
      <div className="grid gap-3 @3xl/drawer:grid-cols-2">
        {linesByCategory(preview.lines).map((group) => (
          <AmountList
            key={group.category}
            title={CATEGORY_TITLES[group.category]}
            rows={group.lines.map((line) => ({ key: line.code, label: line.name, sub: line.code, amount: line.amount }))}
            currency={currency}
          />
        ))}
        {preview.statutory.length ? (
          <div className="min-w-0 space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Statutory
            </h4>
            <SetupTable
              ariaLabel="Statutory contributions"
              rows={preview.statutory}
              rowKey={(line) => line.schemeCode}
              columns={[
                { key: "scheme", header: "Scheme", cell: (line) => line.schemeCode },
                { key: "employee", header: "Employee", numeric: true, cell: (line) => formatMoney(line.employeeAmount, currency) },
                { key: "employer", header: "Employer", numeric: true, cell: (line) => formatMoney(line.employerAmount, currency) },
              ]}
            />
          </div>
        ) : null}
      </div>
    </StepSection>
  )
}

function AmountList({
  title,
  rows,
  currency,
}: {
  title: string
  rows: Array<{ key: string; label: string; sub?: string; amount: string }>
  currency: string
}) {
  return (
    <div className="min-w-0 rounded-lg border border-border">
      <h4 className="border-b border-border px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h4>
      <ul className="divide-y divide-border">
        {rows.map((row) => (
          <li key={row.key} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
            <span className="min-w-0">
              <span className="block truncate">{row.label}</span>
              {row.sub ? <span className="block text-xs text-muted-foreground">{row.sub}</span> : null}
            </span>
            <span className="shrink-0 tabular-nums">{formatMoney(row.amount, currency)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
