"use client"

/**
 * Shared pieces for the Payroll → Setup steps: token access, permission
 * flags, formatting, status tags, tables, field helpers and an action
 * runner with toasts. Every step screen uses these so the eight steps look
 * and behave the same.
 */
import * as React from "react"

import { TableScrollContainer } from "@/components/common/table-scroll-container"
import {
  RecordStatusTag,
  type RecordTone,
} from "@/components/dashboard/employee-profile/profile-kit"
import { FluentSelect, type FluentSelectOption } from "@/components/ui/fluent-select"
import { FormField } from "@/components/ui/form-field"
import { toast } from "@/components/ui/fluent-toast-store"
import { IconBadge } from "@/components/ui/icon-badge"
import {
  StandardTable,
  StandardTableBody,
  StandardTableCell,
  StandardTableHead,
  StandardTableHeader,
  StandardTableRow,
} from "@/components/ui/standard-fluent-table"
import { Switch } from "@/components/ui/switch"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canPerformPermission, decodeJwtPayload } from "@/lib/dashboard-permissions"
import { readStoredSessionTokens } from "@/lib/session-client"
import { cn } from "@/lib/utils"

/* ---------- Session and permissions ---------- */

export function readToken() {
  return readStoredSessionTokens().accessToken.trim()
}

export type PayrollSetupPermissions = {
  ready: boolean
  canRead: boolean
  canWrite: boolean
  canApproveStatutory: boolean
  canApproveStructures: boolean
  /** Allowed by a company-wide setup approval grant or General Settings. */
  allowSelfApproval: boolean
  /** The signed-in user's company membership (company_users.id), from the access token. */
  membershipId: number | null
}

/** Company membership id carried in the access token (`membershipId`). */
function readMembershipId() {
  const token = readToken()
  const payload = token ? decodeJwtPayload(token) : null
  const value = Number(payload?.membershipId ?? payload?.membership_id)
  return Number.isInteger(value) && value > 0 ? value : null
}

export function usePayrollSetupPermissions(): PayrollSetupPermissions {
  const actor = useDashboardActor()
  const labels = actor.permissionLabels
  const canWrite = canPerformPermission(labels, "payroll:config")
  const canApproveSetup = canPerformPermission(actor.companyWidePermissionLabels ?? [], "payroll:setup-approve")
  // Read once the actor snapshot is ready (browser only), and again whenever the
  // snapshot changes (sign-in, company switch).
  const membershipId = React.useMemo(() => (actor.ready ? readMembershipId() : null), [actor])
  return {
    ready: actor.ready,
    canWrite,
    canRead: canWrite || canPerformPermission(labels, "payroll:config-read"),
    canApproveStatutory: canApproveSetup || canPerformPermission(labels, "payroll:statutory-approve"),
    canApproveStructures: canApproveSetup || canPerformPermission(labels, "payroll:structure-approve"),
    allowSelfApproval: canApproveSetup,
    membershipId,
  }
}

/**
 * True when the signed-in user created or submitted the record.
 */
export function preparedByMe(
  membershipId: number | null,
  record: { createdByCompanyUserId: number | null; submittedByCompanyUserId: number | null },
) {
  if (membershipId === null) return false
  return (
    Number(record.createdByCompanyUserId) === membershipId || Number(record.submittedByCompanyUserId) === membershipId
  )
}

/**
 * True when the user prepared or submitted the record and needs a separate approver.
 */
export function needsAnotherApprover(
  permissions: Pick<PayrollSetupPermissions, "membershipId" | "allowSelfApproval">,
  record: { createdByCompanyUserId: number | null; submittedByCompanyUserId: number | null },
) {
  return !permissions.allowSelfApproval && preparedByMe(permissions.membershipId, record)
}

export const PREPARED_BY_ME_NOTE = "You prepared this version; another approver must approve it."

/* ---------- Errors and actions ---------- */

export function errorMessage(cause: unknown, fallback = "Something went wrong") {
  if (cause instanceof Error && cause.message.trim()) return cause.message
  if (typeof cause === "string" && cause.trim()) return cause
  return fallback
}

/** True when the server refused a stale optimistic-lock version. */
export function isConflict(cause: unknown) {
  const status = (cause as { status?: number } | null)?.status
  return status === 409 || /changed by someone else|has changed|stale|conflict/i.test(errorMessage(cause, ""))
}

/**
 * Runs one server action with a busy flag and toasts. Returns the result, or
 * undefined when it failed (the error is already shown).
 */
export function useSetupAction() {
  const [busy, setBusy] = React.useState<string | null>(null)
  const run = React.useCallback(
    async <T,>(
      key: string,
      action: (token: string) => Promise<T>,
      options: { success?: string; failure?: string; onError?: (message: string) => void } = {},
    ): Promise<T | undefined> => {
      const token = readToken()
      if (!token) {
        const message = "Your session has ended. Sign in again."
        if (options.onError) options.onError(message)
        else toast.error(message)
        return undefined
      }
      setBusy(key)
      try {
        const result = await action(token)
        if (options.success) toast.success(options.success)
        return result
      } catch (cause) {
        const message = errorMessage(cause, options.failure)
        if (options.onError) options.onError(message)
        else toast.error(isConflict(cause) ? "Someone else changed this record. Reload it and apply your change again." : message)
        return undefined
      } finally {
        setBusy(null)
      }
    },
    [],
  )
  return { busy, run, isBusy: (key: string) => busy === key }
}

/** Loads data for a step; `reload` refetches without clearing what is shown. */
export function useSetupData<T>(load: (token: string) => Promise<T>, enabled = true, requestKey?: string) {
  const [data, setData] = React.useState<T | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [loading, setLoading] = React.useState(true)
  // Callers often pass an inline loader; keep the latest without refetching
  // on every render. Declared before the load effect, so it runs first.
  const loadRef = React.useRef(load)
  const request = React.useRef(0)
  React.useEffect(() => {
    loadRef.current = load
  }, [load])

  const reload = React.useCallback(async () => {
    const token = readToken()
    if (!token || !enabled) return
    const current = ++request.current
    setLoading(true)
    try {
      const result = await loadRef.current(token)
      if (current === request.current) {
        setData(result)
        setError(null)
      }
    } catch (cause) {
      if (current === request.current) setError(errorMessage(cause, "This step could not be loaded"))
    } finally {
      if (current === request.current) setLoading(false)
    }
  }, [enabled])

  React.useEffect(() => {
    void reload()
  }, [reload, requestKey])

  return { data, error, loading, reload, setData }
}

/* ---------- Formatting ---------- */

const ACRONYMS = new Set(["PAYE", "NSSF", "PSSSF", "NHIF", "HESLB", "SDL", "WCF", "TZS", "GL", "TZ", "ID"])

/** `EMPLOYEE_SPECIFIC` → "Employee specific"; keeps statutory acronyms. */
export function humanize(value: string | null | undefined) {
  if (!value) return "—"
  const words = value.split(/[_\s]+/).filter(Boolean)
  return words
    .map((word, index) => {
      const upper = word.toUpperCase()
      if (ACRONYMS.has(upper)) return upper
      const lower = word.toLowerCase()
      return index === 0 ? lower.charAt(0).toUpperCase() + lower.slice(1) : lower
    })
    .join(" ")
}

export function toOptions(values: readonly string[], label: (value: string) => string = humanize): FluentSelectOption[] {
  return values.map((value) => ({ value, label: label(value) }))
}

export function formatMoney(value: string | number | null | undefined, currency = "TZS") {
  if (value === null || value === undefined || value === "") return "—"
  const amount = Number(value)
  if (!Number.isFinite(amount)) return "—"
  return `${currency} ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function formatAmount(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === "") return "—"
  const amount = Number(value)
  return Number.isFinite(amount)
    ? amount.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })
    : "—"
}

export function formatRate(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === "") return "—"
  const rate = Number(value)
  return Number.isFinite(rate) ? `${rate.toLocaleString(undefined, { maximumFractionDigits: 4 })}%` : "—"
}

const DATE_FORMAT = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" })

export function formatDate(value: string | null | undefined) {
  if (!value) return "—"
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  const date = match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : new Date(value)
  return Number.isNaN(date.getTime()) ? "—" : DATE_FORMAT.format(date)
}

export function formatDateTime(value: string | null | undefined) {
  if (!value) return "—"
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
}

export function todayIso() {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, "0")
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** Decimal text from an input: trims, drops thousands separators, "" → null. */
export function decimalOrNull(value: string) {
  const cleaned = value.replace(/,/g, "").trim()
  return cleaned === "" ? null : cleaned
}

export function isDecimal(value: string, { allowNegative = false } = {}) {
  const cleaned = value.replace(/,/g, "").trim()
  return (allowNegative ? /^-?\d+(\.\d+)?$/ : /^\d+(\.\d+)?$/).test(cleaned)
}

/* ---------- Status ---------- */

const STATUS_TONES: Record<string, RecordTone> = {
  DRAFT: "neutral",
  PENDING_APPROVAL: "warning",
  APPROVED: "success",
  ACTIVE: "success",
  REJECTED: "danger",
  RETIRED: "neutral",
  INACTIVE: "neutral",
  SCHEDULED: "primary",
  OPEN: "warning",
  PROCESSING: "warning",
  LOCKED: "primary",
  CLOSED: "neutral",
}

export function SetupStatusTag({ status, label }: { status: string; label?: string }) {
  return <RecordStatusTag status={status} label={label ?? humanize(status)} tone={STATUS_TONES[status]} />
}

/* ---------- Layout ---------- */

export function StepSection({
  title,
  description,
  actions,
  children,
  className,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  actions?: React.ReactNode
  children?: React.ReactNode
  className?: string
}) {
  return (
    <section className={cn("flex min-w-0 flex-col gap-3", className)}>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-[1_1_24rem] wrap-anywhere">
          <h2 className="text-base font-semibold text-foreground">{title}</h2>
          {description ? <p className="mt-0.5 text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {actions ? <div className="flex min-w-0 max-w-full flex-wrap gap-2">{actions}</div> : null}
      </div>
      {children}
    </section>
  )
}

export function SetupEmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode
  title: string
  description?: React.ReactNode
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border px-6 py-10 text-center">
      <IconBadge size="empty" tone="muted">
        {icon}
      </IconBadge>
      <div>
        <p className="text-sm font-semibold text-foreground">{title}</p>
        {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {action}
    </div>
  )
}

export type SetupColumn<T> = {
  key: string
  header: React.ReactNode
  cell: (row: T) => React.ReactNode
  className?: string
  /** Right-align numbers. */
  numeric?: boolean
}

/** Bordered table that scrolls inside its card; rows can open a drawer. */
export function SetupTable<T>({
  rows,
  columns,
  rowKey,
  onRowClick,
  canClickRow,
  ariaLabel,
  tableClassName,
  empty,
}: {
  rows: T[]
  columns: SetupColumn<T>[]
  rowKey: (row: T) => string | number
  onRowClick?: (row: T) => void
  canClickRow?: (row: T) => boolean
  ariaLabel: string
  tableClassName?: string
  empty?: React.ReactNode
}) {
  if (!rows.length && empty) return <>{empty}</>
  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-border">
      <TableScrollContainer responsive role="region" aria-label={`${ariaLabel} scroll area`} tabIndex={0}>
        <StandardTable aria-label={ariaLabel} className={tableClassName}>
          <StandardTableHeader>
            <StandardTableRow>
              {columns.map((column) => (
                <StandardTableHead key={column.key} scope="col" data-numeric={column.numeric || undefined} className={column.className}>
                  {column.header}
                </StandardTableHead>
              ))}
            </StandardTableRow>
          </StandardTableHeader>
          <StandardTableBody>
            {rows.map((row) => {
              const openRow = onRowClick && (canClickRow?.(row) ?? true) ? () => onRowClick(row) : undefined
              return (
                <StandardTableRow
                  key={rowKey(row)}
                  className={cn(openRow && "cursor-pointer")}
                  onClick={openRow}
                  onKeyDown={
                    openRow
                      ? (event) => {
                          if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                            event.preventDefault()
                            openRow()
                          }
                        }
                      : undefined
                  }
                  tabIndex={openRow ? 0 : undefined}
                >
                  {columns.map((column) => (
                    <StandardTableCell
                      key={column.key}
                      data-numeric={column.numeric || undefined}
                      className={column.className}
                    >
                      {column.cell(row)}
                    </StandardTableCell>
                  ))}
                </StandardTableRow>
              )
            })}
          </StandardTableBody>
        </StandardTable>
      </TableScrollContainer>
    </div>
  )
}

/** Read-only label/value pairs in a responsive grid. */
export function DetailGrid({ items, columns = 2 }: { items: Array<{ label: string; value: React.ReactNode }>; columns?: 2 | 3 | 4 }) {
  return (
    <dl
      className={cn(
        "grid gap-x-6 gap-y-3",
        columns === 2 && "sm:grid-cols-2",
        columns === 3 && "sm:grid-cols-2 lg:grid-cols-3",
        columns === 4 && "sm:grid-cols-2 lg:grid-cols-4",
      )}
    >
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="text-xs font-medium text-muted-foreground">{item.label}</dt>
          <dd className="mt-0.5 wrap-anywhere text-sm text-foreground">{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}

/* ---------- Fields ---------- */

export function SelectField({
  label,
  value,
  onChange,
  options,
  required,
  error,
  hint,
  disabled,
  placeholder,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: FluentSelectOption[]
  required?: boolean
  error?: string | null
  hint?: React.ReactNode
  disabled?: boolean
  placeholder?: string
}) {
  return (
    <FormField label={label} required={required} error={error} hint={hint}>
      <FluentSelect value={value} onChange={onChange} options={options} disabled={disabled} placeholder={placeholder} ariaLabel={label} />
    </FormField>
  )
}

/** A switch with a label and an explanation, for yes/no settings. */
export function ToggleRow({
  label,
  description,
  checked,
  onChange,
  disabled,
}: {
  label: string
  description?: React.ReactNode
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
}) {
  const id = React.useId()
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-border px-3 py-2.5">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-medium text-foreground">
          {label}
        </label>
        {description ? <p className="mt-0.5 text-xs text-muted-foreground">{description}</p> : null}
      </div>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  )
}

/** Grid for drawer forms: one column on phones, two from `sm`. */
export function FormGrid({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("grid gap-4 sm:grid-cols-2", className)}>{children}</div>
}

/** Field errors keyed by field name; `first` is shown in a toast on submit. */
export type FieldErrors = Record<string, string | undefined>

export function hasErrors(errors: FieldErrors) {
  return Object.values(errors).some(Boolean)
}

/* ---------- Step contract ---------- */

/** Props every step screen receives from the Payroll → Setup page. */
export type StepProps = {
  permissions: PayrollSetupPermissions
  /** Call after any change so the page refreshes the setup checklist. */
  onChanged: () => void
}
