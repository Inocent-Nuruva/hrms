"use client"

import * as React from "react"
import Link from "next/link"
import {
  ArrowClockwise20Regular,
  CheckmarkCircle20Filled,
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
  DetailGrid,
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
import { fluentConfirm, fluentForm, fluentPrompt } from "@/components/ui/fluent-dialog-service"
import { toast } from "@/components/ui/fluent-toast-store"
import { IconBadge } from "@/components/ui/icon-badge"
import {
  payrollActivationApi,
  type EnrollmentDetail,
  type EnrollmentPreview,
  type EnrollmentSummary,
  type EnrollmentValidation,
  type ValidationCheck,
} from "@/lib/payroll-activation-api"
import { cn } from "@/lib/utils"

import { groupChecks, isInternalHref, linesByCategory } from "./activation-helpers"
import { EnrollmentStatusTag, MetricTile, employeeLine, useKeyedData, type PayrollActivationPermissions } from "./activation-kit"

type StoredValidation = Omit<EnrollmentValidation, "enrollmentId" | "preview"> & {
  preview?: EnrollmentPreview | null
}

/**
 * One enrollment's validation: checks grouped by outcome with fix links, a net
 * pay preview, and the activation actions (activate, hold, release, end).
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
    if (autoValidated.current || !canValidate) return
    autoValidated.current = true
    void revalidate({ quiet: true })
  }, [canValidate, revalidate])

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
    const reason = await fluentPrompt(
      `Why is ${current.employee.fullName}'s pay on hold? The employee stays enrolled but is left out of payroll until released.`,
      "",
      { title: "Hold payroll", confirmLabel: "Hold" },
    )
    if (reason === null) return
    if (reason.trim().length < 3) {
      toast.error("Enter a reason for the hold (at least 3 characters).")
      return
    }
    const result = await run("hold", (token) => payrollActivationApi.hold(token, row.id, reason.trim()), {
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
          disabled={isBusy}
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
          title={ready ? undefined : "Fix the failed checks first"}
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
      <div className="flex flex-col gap-6">
        {!permissions.canActivate ? (
          <ProfileNotice tone="info">
            Read only: you need the payroll activation permission to validate, activate, hold or end enrollments.
          </ProfileNotice>
        ) : null}
        {onHold ? (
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
        {detailQuery.error && !detail ? (
          <ProfileNotice tone="warning">Enrollment details could not be loaded: {detailQuery.error}</ProfileNotice>
        ) : null}

        {validating && !shown ? (
          <ProfileLoadingState label="Validating enrollment…" rows={4} />
        ) : detailQuery.loading && !detail && !shown ? (
          <ProfileLoadingState label="Loading enrollment…" rows={4} />
        ) : shown ? (
          <>
            <ValidationResult validation={shown} />
            <PreviewSection validation={shown} currency={current.currency} canValidate={canValidate} />
          </>
        ) : detailQuery.error && !canValidate ? (
          <ProfileErrorState message={detailQuery.error} onRetry={() => void detailQuery.reload()} />
        ) : (
          <ProfileNotice tone="info">
            Not validated yet.{canValidate ? " Run Re-validate to check it." : ""}
          </ProfileNotice>
        )}
      </div>
    </AppDrawer>
  )
}

/* ---------- Facts ---------- */

function EnrollmentFacts({ current, detail }: { current: EnrollmentSummary; detail: EnrollmentDetail | null }) {
  return (
    <StepSection title="Enrollment">
      <DetailGrid
        columns={3}
        items={[
          { label: "Calendar", value: current.calendarName || "—" },
          { label: "Salary structure", value: current.salaryStructureCode || "—" },
          { label: "Base salary", value: formatMoney(current.baseSalary, current.currency) },
          {
            label: "Effective",
            value: `${formatDate(current.effectiveFrom)}${current.effectiveTo ? ` – ${formatDate(current.effectiveTo)}` : " onwards"}`,
          },
          { label: "Payroll number", value: detail?.profile?.payrollNumber ?? "—" },
          { label: "Payment method", value: detail ? humanize(detail.paymentMethod) : "—" },
          { label: "Approved", value: formatDateTime(current.approvedAt) },
          { label: "Activated", value: formatDateTime(current.activatedAt) },
          { label: "Payroll hold", value: detail?.profile ? (detail.profile.payrollHold ? "On hold" : "No") : "—" },
        ]}
      />
    </StepSection>
  )
}

/* ---------- Validation ---------- */

function ValidationResult({ validation }: { validation: StoredValidation }) {
  const grouped = groupChecks(validation.checks)
  return (
    <StepSection
      title="Validation"
      description={`Checked ${formatDateTime(validation.checkedAt)} against the company payroll configuration.`}
    >
      <div
        className={cn(
          "flex items-start gap-3 rounded-lg border px-3 py-3",
          validation.ready
            ? "border-emerald-200 bg-emerald-50 dark:border-emerald-900/60 dark:bg-emerald-950/30"
            : "border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/30",
        )}
      >
        <IconBadge size="sm" tone={validation.ready ? "success" : "danger"}>
          {validation.ready ? <CheckmarkCircle20Filled /> : <ErrorCircle20Regular />}
        </IconBadge>
        <div className="min-w-0 text-sm">
          <p className="font-semibold text-foreground">
            {validation.ready ? "Ready for payroll" : `Not ready: ${validation.errorCount} error${validation.errorCount === 1 ? "" : "s"} to fix`}
          </p>
          <p className="text-muted-foreground">
            {validation.warningCount
              ? `${validation.warningCount} warning${validation.warningCount === 1 ? "" : "s"} to review.`
              : "No warnings."}
          </p>
        </div>
      </div>
      <CheckGroup title="Errors to fix" tone="danger" checks={grouped.errors} />
      <CheckGroup title="Warnings" tone="warning" checks={grouped.warnings} />
      <CheckGroup title="Passed" tone="success" checks={grouped.passed} />
    </StepSection>
  )
}

function CheckGroup({
  title,
  tone,
  checks,
}: {
  title: string
  tone: "danger" | "warning" | "success"
  checks: ValidationCheck[]
}) {
  if (!checks.length) return null
  const Icon = tone === "danger" ? ErrorCircle20Regular : tone === "warning" ? Warning20Regular : CheckmarkCircle20Filled
  return (
    <div className="min-w-0">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {title} ({checks.length})
      </h3>
      <ul className="flex flex-col gap-2" aria-label={title}>
        {checks.map((check) => (
          <li key={check.code} className="flex items-start gap-3 rounded-lg border border-border px-3 py-2.5">
            <IconBadge size="xs" tone={tone}>
              <Icon />
            </IconBadge>
            <div className="min-w-0 flex-1 text-sm">
              <p className="text-foreground">{check.message}</p>
              {!check.passed && check.fixHint ? <p className="mt-0.5 text-xs text-muted-foreground">{check.fixHint}</p> : null}
              <p className="mt-0.5 text-[11px] uppercase tracking-wide text-muted-foreground">{humanize(check.code)}</p>
            </div>
            {!check.passed && isInternalHref(check.fixHref) ? (
              <Link
                href={check.fixHref}
                className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                Fix
                <Open20Regular aria-hidden="true" className="size-4" />
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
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
      <StepSection title="Net pay preview">
        <ProfileNotice tone="info">
          The preview is calculated when the enrollment is validated.{canValidate ? " Run Re-validate to see it." : ""}
        </ProfileNotice>
      </StepSection>
    )
  }
  if (preview === null) {
    return (
      <StepSection title="Net pay preview">
        <ProfileNotice>The salary could not be built for a preview. Fix the salary and structure checks first.</ProfileNotice>
      </StepSection>
    )
  }
  const negative = Number(preview.netPay) < 0
  return (
    <StepSection title="Net pay preview" description="A dry run of one month at the effective date. Nothing is paid or posted.">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <MetricTile label="Gross pay" value={formatMoney(preview.grossPay, currency)} />
        <MetricTile label="Taxable income" value={formatMoney(preview.taxableIncome, currency)} />
        <MetricTile label="Deductions" value={formatMoney(preview.totalDeductions, currency)} />
        <MetricTile label="Net pay" value={formatMoney(preview.netPay, currency)} tone={negative ? "danger" : "success"} />
        <MetricTile label="Employer cost" value={formatMoney(preview.employerCost, currency)} />
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {linesByCategory(preview.lines).map((group) => (
          <AmountList
            key={group.category}
            title={CATEGORY_TITLES[group.category]}
            rows={group.lines.map((line) => ({ key: line.code, label: line.name, sub: line.code, amount: line.amount }))}
            currency={currency}
          />
        ))}
        {preview.statutory.length ? (
          <div className="min-w-0 rounded-lg border border-border">
            <h4 className="border-b border-border px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Statutory
            </h4>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted-foreground">
                  <th scope="col" className="px-3 py-1.5 text-left font-medium">Scheme</th>
                  <th scope="col" className="px-3 py-1.5 text-right font-medium">Employee</th>
                  <th scope="col" className="px-3 py-1.5 text-right font-medium">Employer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {preview.statutory.map((line) => (
                  <tr key={line.schemeCode}>
                    <td className="px-3 py-2">{line.schemeCode}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatMoney(line.employeeAmount, currency)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatMoney(line.employerAmount, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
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
