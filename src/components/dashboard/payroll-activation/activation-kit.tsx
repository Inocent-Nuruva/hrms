"use client"

/**
 * Shared pieces for Payroll → Activation: permission flags, a keyed data
 * loader and the enrollment status / readiness tags. Formatting, tables and
 * the action runner come from the Payroll → Setup kit so both pages behave
 * the same.
 */
import * as React from "react"

import { RecordStatusTag, type RecordTone } from "@/components/dashboard/employee-profile/profile-kit"
import { errorMessage, humanize, readToken } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canPerformPermission } from "@/lib/dashboard-permissions"

import { readinessBadge, type ReadinessTone, type ValidationCounts } from "./activation-helpers"

/* ---------- Permissions ---------- */

export type PayrollActivationPermissions = {
  ready: boolean
  /** Validate, activate, hold, release, end and open periods. */
  canActivate: boolean
  /** List enrollments (payroll:activate or payroll:profiles-read). */
  canReadEnrollments: boolean
  /** Period readiness (payroll:activate or payroll:periods-read). */
  canReadPeriods: boolean
  canReadRuns: boolean
  canConfirmPayments: boolean
  canManageWorkflow: boolean
}

export function usePayrollActivationPermissions(): PayrollActivationPermissions {
  const actor = useDashboardActor()
  const labels = actor.permissionLabels
  const canActivate = canPerformPermission(labels, "payroll:activate")
  return {
    ready: actor.ready,
    canActivate,
    canReadEnrollments: canActivate || canPerformPermission(labels, "payroll:profiles-read"),
    canReadPeriods: canActivate || canPerformPermission(labels, "payroll:periods-read"),
    canReadRuns: canPerformPermission(labels, "payroll:runs-read"),
    canConfirmPayments: canPerformPermission(labels, "payroll:payments-confirm"),
    canManageWorkflow: canPerformPermission(labels, "payroll:workflow-manage"),
  }
}

/* ---------- Data ---------- */

/**
 * Loads data and reloads when `key` changes (filters, selected calendar).
 * `reload` refetches without clearing what is shown. Responses that arrive
 * after a newer request started are ignored. A GET invalidated by a mutation
 * is retried once so its expected cancellation is not shown as an error.
 */
export function useKeyedData<T>(load: (token: string) => Promise<T>, key: string, enabled = true) {
  const [data, setData] = React.useState<T | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [loading, setLoading] = React.useState(true)
  const loadRef = React.useRef(load)
  const requestRef = React.useRef(0)
  React.useEffect(() => {
    loadRef.current = load
  }, [load])

  const reload = React.useCallback(async () => {
    const token = readToken()
    if (!token || !enabled) {
      setLoading(false)
      return
    }
    const request = ++requestRef.current
    setLoading(true)
    try {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const result = await loadRef.current(token)
          if (request !== requestRef.current) return
          setData(result)
          setError(null)
          break
        } catch (cause) {
          if (request !== requestRef.current) return
          if (cause instanceof Error && cause.name === "AbortError" && attempt === 0) continue
          setError(errorMessage(cause, "This could not be loaded"))
        }
      }
    } finally {
      if (request === requestRef.current) setLoading(false)
    }
    // `key` is a reload trigger: a new key means a new request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key])

  React.useEffect(() => {
    void reload()
  }, [reload])

  return { data, error, loading, reload, setData }
}

/* ---------- Tags ---------- */

const ENROLLMENT_TONES: Record<string, RecordTone> = {
  DRAFT: "neutral",
  PENDING_APPROVAL: "warning",
  APPROVED: "primary",
  SCHEDULED: "warning",
  ACTIVE: "success",
  REJECTED: "danger",
  ENDED: "neutral",
}

export function EnrollmentStatusTag({ status }: { status: string }) {
  return <RecordStatusTag status={status} label={humanize(status)} tone={ENROLLMENT_TONES[status]} />
}

const READINESS_TAG_TONE: Record<ReadinessTone, RecordTone> = {
  success: "success",
  warning: "warning",
  danger: "danger",
  neutral: "neutral",
}

export function ReadinessTag({ validation }: { validation: ValidationCounts | null | undefined }) {
  const badge = readinessBadge(validation)
  return <RecordStatusTag status={badge.label} label={badge.label} tone={READINESS_TAG_TONE[badge.tone]} />
}

/** Small figure tile used for totals in drawers. */
export function MetricTile({
  label,
  value,
  tone = "default",
}: {
  label: string
  value: React.ReactNode
  tone?: "default" | "success" | "warning" | "danger"
}) {
  const toneClass =
    tone === "success"
      ? "text-emerald-700 dark:text-emerald-300"
      : tone === "warning"
        ? "text-amber-700 dark:text-amber-300"
        : tone === "danger"
          ? "text-rose-700 dark:text-rose-300"
          : "text-foreground"
  return (
    <div className="min-w-0 rounded-lg border border-border px-3 py-2.5">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className={`mt-0.5 wrap-anywhere text-base font-semibold tabular-nums ${toneClass}`}>{value}</div>
    </div>
  )
}

export function employeeLine(employee: { employeeNumber: string | null; departmentName: string | null; positionTitle: string | null }) {
  return [employee.employeeNumber, employee.positionTitle, employee.departmentName].filter(Boolean).join(" · ")
}
