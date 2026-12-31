"use client"

import * as React from "react"
import { AlertTriangle, CalendarCheck } from "lucide-react"
import { UmojaActivityIcon as Loader2 } from "@/components/ui/umoja-loader"
import { AppDrawer } from "@/components/ui/app-drawer"
import { DatePickerPresets } from "@/components/ui/date-picker-presets"
import { FileDropzone } from "@/components/ui/file-dropzone"
import { FormField } from "@/components/ui/form-field"
import { MarkCheckbox } from "@/components/ui/mark-checkbox"
import { ServerSearchSelect, searchLocalOptions } from "@/components/ui/server-search-select"
import { Textarea } from "@/components/ui/textarea"
import {
  activateHrLeaveRecord,
  cancelHrLeaveRecord,
  createHrLeaveRecord,
  fileToBase64UploadDto,
  previewHrLeaveRecord,
  updateHrLeaveRecord,
  type HrLeaveRecordPreview,
} from "@/lib/admin-api"
import { showErrorAlert } from "@/lib/error-alert"
import { readStoredSessionTokens } from "@/lib/session-client"
import { cn } from "@/lib/utils"

/**
 * create   – HR records leave for an employee, as a draft or active at once.
 * activate – HR completes a draft or a request waiting for approval and activates it.
 * edit     – HR changes active (approved) leave; balance and attendance move by the difference.
 * cancel   – HR cancels active leave or an HR draft; the days return to the balance.
 */
export type HrLeaveRecordMode = "create" | "activate" | "edit" | "cancel"

type Option = { value: string; label: string }

export type HrLeaveRecordDrawerProps = {
  open: boolean
  mode: HrLeaveRecordMode
  /** The leave request row for activate, edit and cancel. */
  request?: Record<string, unknown> | null
  employeeName?: string
  leaveTypeName?: string
  employeeOptions: Option[]
  leaveTypeOptions: Option[]
  onOpenChange: (open: boolean) => void
  onSaved: (message: string) => void | Promise<void>
}

const MIN_REASON = 5

const TITLES: Record<HrLeaveRecordMode, string> = {
  create: "Record leave for an employee",
  activate: "Complete & activate leave",
  edit: "Edit active leave",
  cancel: "Cancel leave",
}

const DESCRIPTIONS: Record<HrLeaveRecordMode, string> = {
  create:
    "Past, current or future dates. Active leave skips the approval workflow and takes effect at once.",
  activate:
    "Correct the details if needed, then activate. The approval workflow is skipped.",
  edit: "The balance and attendance change only by the difference.",
  cancel: "The days go back to the balance and attendance is restored from the clock-ins.",
}

const text = (row: Record<string, unknown> | null | undefined, key: string) => {
  const value = row?.[key]
  if (typeof value === "string") return value
  if (typeof value === "number") return String(value)
  return ""
}
const dateOnly = (value: string) => value.slice(0, 10)
const days = (value: number) => `${Number(value).toFixed(2).replace(/\.00$/, "")} day${Math.abs(value) === 1 ? "" : "s"}`
const signed = (value: number) => (value > 0 ? `−${days(value)}` : value < 0 ? `+${days(-value)}` : "no change")
const errorText = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback)

type Fields = {
  employee_id: string
  leave_type_id: string
  start_date: string
  end_date: string
  reason: string
}

function initialFields(mode: HrLeaveRecordMode, request: Record<string, unknown> | null | undefined): Fields {
  if (mode === "create" || !request) {
    return { employee_id: "", leave_type_id: "", start_date: "", end_date: "", reason: "" }
  }
  return {
    employee_id: text(request, "employee_id"),
    leave_type_id: text(request, "leave_type_id"),
    start_date: dateOnly(text(request, "start_date")),
    end_date: dateOnly(text(request, "end_date")),
    reason: text(request, "reason"),
  }
}

export function HrLeaveRecordDrawer({
  open,
  mode,
  request,
  employeeName,
  leaveTypeName,
  employeeOptions,
  leaveTypeOptions,
  onOpenChange,
  onSaved,
}: HrLeaveRecordDrawerProps) {
  const requestId = request ? Number(request.id) : null
  const [fields, setFields] = React.useState<Fields>(() => initialFields(mode, request))
  const [status, setStatus] = React.useState<"draft" | "active">("active")
  const [attachment, setAttachment] = React.useState<File | null>(null)
  const [overrideReason, setOverrideReason] = React.useState("")
  const [ownLeaveReason, setOwnLeaveReason] = React.useState("")
  const [confirmClockIns, setConfirmClockIns] = React.useState(false)
  const [changeReason, setChangeReason] = React.useState("")
  const [preview, setPreview] = React.useState<HrLeaveRecordPreview | null>(null)
  const [previewKey, setPreviewKey] = React.useState("")
  const [previewError, setPreviewError] = React.useState<string | null>(null)
  const [previewing, setPreviewing] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [previewNonce, setPreviewNonce] = React.useState(0)

  // Fresh form each time the drawer opens on a (possibly different) request.
  React.useEffect(() => {
    if (!open) return
    setFields(initialFields(mode, request))
    setStatus("active")
    setAttachment(null)
    setOverrideReason("")
    setOwnLeaveReason("")
    setConfirmClockIns(false)
    setChangeReason("")
    setPreview(null)
    setPreviewKey("")
    setPreviewError(null)
    setError(null)
  }, [open, mode, request])

  const ready =
    Boolean(fields.employee_id && fields.leave_type_id && fields.start_date && fields.end_date) &&
    fields.start_date <= fields.end_date
  const fieldKey = JSON.stringify([fields.employee_id, fields.leave_type_id, fields.start_date, fields.end_date])
  const previewCurrent = preview !== null && previewKey === fieldKey

  // Server dry run: balance before/after, clock-ins, overlap, locked periods.
  React.useEffect(() => {
    if (!open || mode === "cancel" || !ready) return
    const token = readStoredSessionTokens().accessToken
    if (!token) return
    let stale = false
    const timer = window.setTimeout(() => {
      setPreviewing(true)
      setPreviewError(null)
      const body =
        mode === "create"
          ? {
              employee_id: Number(fields.employee_id),
              leave_type_id: Number(fields.leave_type_id),
              start_date: fields.start_date,
              end_date: fields.end_date,
            }
          : {
              leave_request_id: requestId,
              leave_type_id: Number(fields.leave_type_id),
              start_date: fields.start_date,
              end_date: fields.end_date,
            }
      previewHrLeaveRecord(token, body)
        .then((result) => {
          if (stale) return
          setPreview(result)
          setPreviewKey(fieldKey)
        })
        .catch((reason: unknown) => {
          if (stale) return
          setPreview(null)
          setPreviewError(errorText(reason, "Could not check this leave."))
        })
        .finally(() => {
          if (!stale) setPreviewing(false)
        })
    }, 350)
    return () => {
      stale = true
      window.clearTimeout(timer)
    }
    // fieldKey covers the fields; previewNonce re-runs it after a stale-preview conflict.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, ready, fieldKey, requestId, previewNonce])

  const activating = mode === "activate" || mode === "edit" || (mode === "create" && status === "active")
  const needsOverride = activating && previewCurrent && preview.requires_balance_override
  // Edits already ask why the leave is changing.
  const needsOwnReason = mode !== "edit" && previewCurrent && preview.own_leave === true
  const clockIns = previewCurrent ? preview.clock_in_dates : []
  const blocked = previewCurrent
    ? activating
      ? !preview.can_activate
      : !preview.can_save_draft
    : false

  const problems: string[] = []
  if (mode === "cancel") {
    if (changeReason.trim().length < MIN_REASON) problems.push(`Give a cancellation reason (at least ${MIN_REASON} characters).`)
  } else {
    if (!ready) problems.push("Choose the employee, leave type and dates.")
    else if (!previewCurrent) problems.push("Checking the leave…")
    if (!fields.reason.trim()) problems.push("Give the reason for the leave.")
    if (needsOwnReason && ownLeaveReason.trim().length < MIN_REASON)
      problems.push(`Say why you are recording your own leave (at least ${MIN_REASON} characters).`)
    if (needsOverride && overrideReason.trim().length < MIN_REASON)
      problems.push(`Give the balance override reason (at least ${MIN_REASON} characters).`)
    if (activating && clockIns.length > 0 && !confirmClockIns) problems.push("Confirm the dates with clock-ins.")
    if (mode === "edit" && changeReason.trim().length < MIN_REASON)
      problems.push(`Say why the leave is changing (at least ${MIN_REASON} characters).`)
  }
  const canSave = !saving && !blocked && problems.length === 0

  async function save() {
    const token = readStoredSessionTokens().accessToken
    if (!token) {
      showErrorAlert("Authentication required. Please log in again.")
      return
    }
    setSaving(true)
    setError(null)
    try {
      const confirmations = {
        ...(needsOverride ? { balance_override_reason: overrideReason.trim() } : {}),
        ...(clockIns.length > 0 ? { confirm_clock_in_conflicts: confirmClockIns } : {}),
        ...(previewCurrent ? { expected_total_days: preview.total_days } : {}),
      }
      const leaveFields = {
        leave_type_id: Number(fields.leave_type_id),
        start_date: fields.start_date,
        end_date: fields.end_date,
        reason: fields.reason.trim(),
        ...(needsOwnReason ? { own_leave_reason: ownLeaveReason.trim() } : {}),
      }
      const file = attachment ? { attachment: await fileToBase64UploadDto(attachment) } : {}
      let message: string
      if (mode === "create") {
        await createHrLeaveRecord(token, {
          employee_id: Number(fields.employee_id),
          status,
          ...leaveFields,
          ...(status === "active" ? confirmations : {}),
          ...file,
        })
        message = status === "active" ? "Leave recorded and active." : "Leave saved as a draft."
      } else if (mode === "activate" && requestId !== null) {
        await activateHrLeaveRecord(token, requestId, { ...leaveFields, ...confirmations, ...file })
        message = "Leave activated."
      } else if (mode === "edit" && requestId !== null) {
        await updateHrLeaveRecord(token, requestId, {
          ...leaveFields,
          ...confirmations,
          change_reason: changeReason.trim(),
        })
        message = "Leave updated."
      } else if (mode === "cancel" && requestId !== null) {
        await cancelHrLeaveRecord(token, requestId, changeReason.trim())
        message = "Leave cancelled. The days are back in the balance."
      } else {
        return
      }
      onOpenChange(false)
      await onSaved(message)
    } catch (reason) {
      const message = errorText(reason, "Could not save the leave.")
      setError(message)
      showErrorAlert(message)
      // The figures changed since the preview: show the new ones.
      if (/review the preview again/i.test(message)) setPreviewNonce((value) => value + 1)
    } finally {
      setSaving(false)
    }
  }

  const primaryLabel =
    mode === "cancel"
      ? "Cancel leave"
      : mode === "edit"
        ? "Save changes"
        : mode === "activate"
          ? "Activate leave"
          : status === "active"
            ? "Record & activate"
            : "Save draft"

  const subject =
    mode === "create"
      ? null
      : [employeeName, leaveTypeName ?? "", text(request, "leave_no")].filter(Boolean).join(" · ")

  return (
    <AppDrawer
      open={open}
      onOpenChange={onOpenChange}
      size="md"
      busy={saving}
      icon={<CalendarCheck className="size-5" />}
      title={TITLES[mode]}
      description={DESCRIPTIONS[mode]}
      bodyClassName="space-y-4"
      footer={
        <>
          <button
            type="button"
            className="rounded-md border border-slate-300 px-4 py-2 text-sm"
            onClick={() => onOpenChange(false)}
          >
            Close
          </button>
          <button
            type="button"
            className={cn(
              "rounded-md px-4 py-2 text-sm font-medium !text-white disabled:cursor-not-allowed disabled:opacity-50",
              mode === "cancel" ? "bg-red-600" : "bg-primary",
            )}
            disabled={!canSave}
            title={problems[0]}
            onClick={() => void save()}
          >
            {saving ? "Saving…" : primaryLabel}
          </button>
        </>
      }
    >
      {subject ? (
        <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">{subject}</p>
      ) : null}

      {mode === "cancel" ? (
        <section className="space-y-3">
          <p className="text-sm">
            {fields.start_date} to {fields.end_date}
            {request?.total_days !== undefined ? ` · ${days(Number(request.total_days))}` : ""}
          </p>
          <FormField label="Why is this leave being cancelled?" htmlFor="hr-leave-cancel-reason" required>
            <Textarea
              id="hr-leave-cancel-reason"
              value={changeReason}
              onChange={(event) => setChangeReason(event.target.value)}
              rows={3}
            />
          </FormField>
        </section>
      ) : (
        <>
          <section className="grid gap-4 md:grid-cols-2">
            {mode === "create" ? (
              <ServerSearchSelect<Option>
                label="Employee"
                required
                value={fields.employee_id}
                onChange={(value) => setFields((prev) => ({ ...prev, employee_id: value }))}
                search={searchLocalOptions(employeeOptions, (option) => option.label)}
                getOptionValue={(option) => option.value}
                getOptionLabel={(option) => option.label}
                selectedOption={employeeOptions.find((option) => option.value === fields.employee_id) ?? null}
                placeholder="Select employee"
                minChars={0}
                debounceMs={0}
              />
            ) : null}
            <ServerSearchSelect<Option>
              label="Leave type"
              required
              value={fields.leave_type_id}
              onChange={(value) => setFields((prev) => ({ ...prev, leave_type_id: value }))}
              search={searchLocalOptions(leaveTypeOptions, (option) => option.label)}
              getOptionValue={(option) => option.value}
              getOptionLabel={(option) => option.label}
              selectedOption={leaveTypeOptions.find((option) => option.value === fields.leave_type_id) ?? null}
              placeholder="Select leave type"
              minChars={0}
              debounceMs={0}
            />
            <FormField label="Start date" required>
              <DatePickerPresets
                value={fields.start_date}
                onChange={(value) => setFields((prev) => ({ ...prev, start_date: value }))}
                placeholder="Start date"
              />
            </FormField>
            <FormField
              label="End date"
              required
              error={fields.start_date && fields.end_date && fields.start_date > fields.end_date ? "The end date is before the start date." : undefined}
            >
              <DatePickerPresets
                value={fields.end_date}
                onChange={(value) => setFields((prev) => ({ ...prev, end_date: value }))}
                placeholder="End date"
                min={fields.start_date || undefined}
              />
            </FormField>
          </section>

          <FormField label="Reason" htmlFor="hr-leave-reason" required>
            <Textarea
              id="hr-leave-reason"
              value={fields.reason}
              onChange={(event) => setFields((prev) => ({ ...prev, reason: event.target.value }))}
              rows={2}
            />
          </FormField>

          {mode !== "edit" ? (
            <FormField label="Attachment (optional)" hint="A form, letter or medical note.">
              <FileDropzone file={attachment} onFileChange={setAttachment} accept=".pdf,image/*" maxSizeMb={10} />
            </FormField>
          ) : null}

          {mode === "create" ? (
            <fieldset className="grid gap-2 md:grid-cols-2">
              <legend className="mb-1 text-xs font-semibold">Status</legend>
              {(
                [
                  ["draft", "Draft", "No effect on the balance or attendance."],
                  ["active", "Active", "Deducts the days and marks attendance On Leave now."],
                ] as const
              ).map(([value, label, help]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={status === value}
                  onClick={() => setStatus(value)}
                  className="rounded-md border border-slate-200 px-3 py-2 text-left transition hover:border-slate-300 aria-pressed:border-primary aria-pressed:bg-primary/5 dark:border-border"
                >
                  <span className="block text-sm font-semibold">{label}</span>
                  <span className="block text-xs text-muted-foreground">{help}</span>
                </button>
              ))}
            </fieldset>
          ) : null}

          <PreviewPanel
            preview={previewCurrent ? preview : null}
            loading={previewing || (ready && !previewCurrent && !previewError)}
            error={ready ? previewError : null}
            activating={activating}
          />

          {needsOwnReason ? (
            <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 dark:border-amber-500/40 dark:bg-amber-500/10">
              <p className="flex items-start gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                This is your own leave. Company administrators are notified when it becomes active.
              </p>
              <FormField label="Why are you recording it yourself?" htmlFor="hr-leave-own-reason" required>
                <Textarea
                  id="hr-leave-own-reason"
                  value={ownLeaveReason}
                  onChange={(event) => setOwnLeaveReason(event.target.value)}
                  rows={2}
                  placeholder="For example: I am the only HR person"
                />
              </FormField>
            </div>
          ) : null}

          {needsOverride ? (
            <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 dark:border-amber-500/40 dark:bg-amber-500/10">
              <p className="flex items-start gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                This takes the balance below zero. The full {days(preview.total_days)} will be deducted.
              </p>
              <FormField label="Balance override reason" htmlFor="hr-leave-override" required>
                <Textarea
                  id="hr-leave-override"
                  value={overrideReason}
                  onChange={(event) => setOverrideReason(event.target.value)}
                  rows={2}
                  placeholder="For example: agreed with the line manager"
                />
              </FormField>
            </div>
          ) : null}

          {activating && clockIns.length > 0 ? (
            <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 dark:border-amber-500/40 dark:bg-amber-500/10">
              <p className="flex items-start gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                The employee clocked in on {clockIns.join(", ")}.
              </p>
              <p className="text-xs text-amber-900/80 dark:text-amber-200/80">
                Those days will show On Leave. The clock-ins are kept and come back if the leave is cancelled.
              </p>
              <MarkCheckbox
                checked={confirmClockIns}
                onCheckedChange={(checked) => setConfirmClockIns(Boolean(checked))}
                label="Mark these days On Leave anyway"
              />
            </div>
          ) : null}

          {mode === "edit" ? (
            <FormField label="Why is the leave changing?" htmlFor="hr-leave-change" required>
              <Textarea
                id="hr-leave-change"
                value={changeReason}
                onChange={(event) => setChangeReason(event.target.value)}
                rows={2}
              />
            </FormField>
          ) : null}
        </>
      )}

      {error ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}
    </AppDrawer>
  )
}

function PreviewPanel({
  preview,
  loading,
  error,
  activating,
}: {
  preview: HrLeaveRecordPreview | null
  loading: boolean
  error: string | null
  activating: boolean
}) {
  if (error) {
    return (
      <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
        {error}
      </p>
    )
  }
  if (!preview) {
    return loading ? (
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" /> Checking balance and attendance…
      </p>
    ) : null
  }
  const counting = preview.day_counting_method === "working_days" ? "working days" : "calendar days"
  return (
    <section className="space-y-2 rounded-md border border-border p-3">
      <p className="text-sm font-semibold">
        {days(preview.total_days)} <span className="font-normal text-muted-foreground">counted as {counting}</span>
      </p>
      {preview.excluded_dates.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          Not counted: {preview.excluded_dates.map((item) => `${item.date} (${item.reason.replace(/_/g, " ")})`).join(", ")}
        </p>
      ) : null}

      {preview.balance_impact.length > 0 ? (
        <table className="w-full text-xs">
          <thead className="text-muted-foreground">
            <tr>
              <th className="py-1 text-left font-medium">Leave year</th>
              <th className="py-1 text-right font-medium">Balance now</th>
              <th className="py-1 text-right font-medium">{activating ? "This leave" : "If activated"}</th>
              <th className="py-1 text-right font-medium">New balance</th>
            </tr>
          </thead>
          <tbody>
            {preview.balance_impact.map((impact) => (
              <tr key={`${impact.leave_type_id}:${impact.leave_year}`} className="border-t border-border">
                <td className="py-1">
                  {impact.leave_type_name} {impact.leave_year}
                  {impact.closed ? <span className="ml-1 text-red-600">(closed)</span> : null}
                </td>
                <td className="py-1 text-right tabular-nums">{impact.available_before.toFixed(2)}</td>
                <td className="py-1 text-right tabular-nums">{signed(impact.change_days)}</td>
                <td
                  className={cn(
                    "py-1 text-right font-semibold tabular-nums",
                    impact.available_after < 0 && "text-red-600",
                  )}
                >
                  {impact.available_after.toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-xs text-muted-foreground">This leave type has no balance to deduct from.</p>
      )}
      {!activating ? (
        <p className="text-xs text-muted-foreground">A draft does not change the balance or attendance.</p>
      ) : null}

      {preview.manual_adjustment_dates.length > 0 ? (
        <p className="text-xs text-amber-800 dark:text-amber-200">
          Manual attendance adjustments on {preview.manual_adjustment_dates.join(", ")} stay in place and take
          precedence over the leave.
        </p>
      ) : null}
      {preview.overlap ? (
        <p role="alert" className="text-xs font-medium text-red-700">
          Overlaps leave {preview.overlap.leave_no} ({preview.overlap.status.replace(/_/g, " ")}).
          {preview.overlap.status.startsWith("pending") || preview.overlap.status === "in_review"
            ? " Open that request and use Complete & activate instead."
            : ""}
        </p>
      ) : null}
      {preview.locked_period && activating ? (
        <p role="alert" className="text-xs font-medium text-red-700">{preview.locked_period}</p>
      ) : null}
      {preview.closed_leave_year && activating ? (
        <p role="alert" className="text-xs font-medium text-red-700">
          A leave year in this range is closed by the year-end rollover and cannot change.
        </p>
      ) : null}
    </section>
  )
}
