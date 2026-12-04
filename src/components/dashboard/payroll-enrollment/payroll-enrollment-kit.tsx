"use client"

/**
 * Shared pieces for Payroll → Enrollment: permissions, status and validation
 * tags, an action runner that offers a reload on a stale version (409), and
 * small formatting helpers. Formatting, tables and data loading come from
 * the Payroll → Setup kit so both pages look and behave the same.
 */
import * as React from "react"

import { RecordStatusTag, type RecordTone } from "@/components/dashboard/employee-profile/profile-kit"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { toast } from "@/components/ui/fluent-toast-store"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canPerformPermission, decodeJwtPayload } from "@/lib/dashboard-permissions"
import type { EnrollmentStatus, EnrollmentSummary } from "@/lib/payroll-enrollment-api"

import {
  errorMessage,
  formatMoney,
  humanize,
  isConflict,
  readToken,
} from "@/components/dashboard/payroll-setup/payroll-setup-kit"

export const ENROLLMENT_LIST_URL = "/dashboard/payroll/enrollment"
export const ACTIVATION_URL = "/dashboard/payroll/activation"

export function enrollmentUrl(id: number) {
  return `${ENROLLMENT_LIST_URL}/${id}`
}

/* ---------- Permissions ---------- */

export type EnrollmentPermissions = {
  ready: boolean
  /** payroll:profiles-read or payroll:profiles: list and open enrollments. */
  canRead: boolean
  /** payroll:profiles: prepare, edit, submit, withdraw and delete. */
  canWrite: boolean
  /** The signed-in user's company membership (company_users.id), from the access token. */
  membershipId: number | null
}

function readMembershipId() {
  const token = readToken()
  const payload = token ? decodeJwtPayload(token) : null
  const value = Number(payload?.membershipId ?? payload?.membership_id)
  return Number.isInteger(value) && value > 0 ? value : null
}

export function useEnrollmentPermissions(): EnrollmentPermissions {
  const actor = useDashboardActor()
  const labels = actor.permissionLabels
  const canWrite = canPerformPermission(labels, "payroll:profiles")
  const membershipId = React.useMemo(() => (actor.ready ? readMembershipId() : null), [actor])
  return {
    ready: actor.ready,
    canWrite,
    canRead: canWrite || canPerformPermission(labels, "payroll:profiles-read"),
    membershipId,
  }
}

/** True when the signed-in user created or submitted the enrollment (they may not approve it). */
export function preparedByMe(
  membershipId: number | null,
  record: Pick<EnrollmentSummary, "createdByCompanyUserId" | "submittedByCompanyUserId">,
) {
  if (membershipId === null) return false
  return (
    Number(record.createdByCompanyUserId) === membershipId || Number(record.submittedByCompanyUserId) === membershipId
  )
}

/* ---------- Actions ---------- */

/**
 * Runs one server action with a busy flag and toasts. A stale
 * `expected_version` (409) asks whether to reload the record; `onConflict`
 * reloads it. Returns the result, or undefined when it failed.
 */
export function useEnrollmentAction(onConflict?: () => void | Promise<void>) {
  const [busy, setBusy] = React.useState<string | null>(null)
  const conflictRef = React.useRef(onConflict)
  React.useEffect(() => {
    conflictRef.current = onConflict
  }, [onConflict])

  const run = React.useCallback(
    async <T,>(
      key: string,
      action: (token: string) => Promise<T>,
      options: { success?: string; failure?: string } = {},
    ): Promise<T | undefined> => {
      const token = readToken()
      if (!token) {
        toast.error("Your session has ended. Sign in again.")
        return undefined
      }
      setBusy(key)
      try {
        const result = await action(token)
        if (options.success) toast.success(options.success)
        return result
      } catch (cause) {
        const message = errorMessage(cause, options.failure)
        if (isConflict(cause) && conflictRef.current && /changed.*reload/i.test(message)) {
          const reload = await fluentConfirm(
            "Someone else changed this enrollment while you were working on it. Reload the latest version? Unsaved changes on this page are lost.",
            { title: "Enrollment changed", confirmLabel: "Reload", cancelLabel: "Keep editing" },
          )
          if (reload) await conflictRef.current()
        } else {
          toast.error(message)
        }
        return undefined
      } finally {
        setBusy(null)
      }
    },
    [],
  )
  return { busy, run }
}

/* ---------- Status ---------- */

const STATUS_LABELS: Record<EnrollmentStatus, string> = {
  DRAFT: "Draft",
  PENDING_APPROVAL: "Pending approval",
  RETURNED: "Returned",
  APPROVED: "Approved",
  SCHEDULED: "Scheduled",
  ACTIVE: "Active",
  REJECTED: "Rejected",
  ENDED: "Ended",
  CANCELLED: "Cancelled",
}

const STATUS_TONES: Record<EnrollmentStatus, RecordTone> = {
  DRAFT: "neutral",
  PENDING_APPROVAL: "warning",
  RETURNED: "warning",
  APPROVED: "primary",
  SCHEDULED: "primary",
  ACTIVE: "success",
  REJECTED: "danger",
  ENDED: "neutral",
  CANCELLED: "neutral",
}

export function enrollmentStatusLabel(status: string) {
  return STATUS_LABELS[status as EnrollmentStatus] ?? humanize(status)
}

export function EnrollmentStatusTag({ status }: { status: string }) {
  return (
    <RecordStatusTag
      status={status}
      label={enrollmentStatusLabel(status)}
      tone={STATUS_TONES[status as EnrollmentStatus]}
    />
  )
}

/** "On hold" tag when the employee's payroll profile is on payroll hold. */
export function OnHoldTag({ record }: { record: Pick<EnrollmentSummary, "onHold" | "payrollHoldReason"> }) {
  if (!record.onHold) return null
  return (
    <span title={record.payrollHoldReason ?? undefined}>
      <RecordStatusTag status="ON_HOLD" tone="warning" label="On hold" />
    </span>
  )
}

/** Phase 3 validation result in one tag: not run, ready, or error/warning counts. */
export function ValidationBadge({ validation }: { validation: EnrollmentSummary["validation"] }) {
  if (!validation) return <span className="text-xs text-muted-foreground">Not validated</span>
  if (validation.ready) {
    return (
      <RecordStatusTag
        status="READY"
        tone={validation.warningCount ? "warning" : "success"}
        label={validation.warningCount ? `Ready · ${plural(validation.warningCount, "warning")}` : "Ready"}
      />
    )
  }
  return (
    <RecordStatusTag
      status="NOT_READY"
      tone="danger"
      label={`${plural(validation.errorCount, "error")}${validation.warningCount ? ` · ${plural(validation.warningCount, "warning")}` : ""}`}
    />
  )
}

/* ---------- Formatting ---------- */

export function plural(count: number, word: string, pluralWord = `${word}s`) {
  return `${count} ${count === 1 ? word : pluralWord}`
}

export function employeeSubtitle(employee: EnrollmentSummary["employee"]) {
  return [employee.employeeNumber, employee.positionTitle, employee.departmentName].filter(Boolean).join(" · ")
}

export function baseSalaryText(value: string | null, currency: string) {
  return value === null ? "No approved salary" : formatMoney(value, currency || "TZS")
}

export const PAYMENT_METHODS = ["BANK_TRANSFER", "MOBILE_MONEY", "CHEQUE", "CASH"] as const
export const TAX_RESIDENCY_CODES = ["RESIDENT", "NON_RESIDENT"] as const
export const EMPLOYMENT_TAX_CATEGORIES = ["PRIMARY_EMPLOYMENT", "SECONDARY_EMPLOYMENT"] as const

/** Options from a fixed list, keeping an unknown current value selectable. */
export function optionsWith(values: readonly string[], current: string | null | undefined) {
  const list = current && !values.includes(current) ? [...values, current] : [...values]
  return list.map((value) => ({ value, label: humanize(value) }))
}
