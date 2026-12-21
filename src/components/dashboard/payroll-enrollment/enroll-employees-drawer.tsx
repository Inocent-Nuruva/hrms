"use client"

import * as React from "react"
import Link from "next/link"
import { Checkbox } from "@fluentui/react-components"
import { PersonAdd20Regular, PersonMoney20Regular } from "@fluentui/react-icons"

import {
  ProfileErrorState,
  ProfileLoadingState,
  ProfileNotice,
  RecordStatusTag,
} from "@/components/dashboard/employee-profile/profile-kit"
import {
  FormGrid,
  SelectField,
  SetupEmptyState,
  formatDate,
  formatMoney,
  humanize,
  readToken,
} from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { DateInput } from "@/components/ui/date-input"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import {
  payrollEnrollmentApi,
  type BulkEnrollmentResult,
  type EnrollmentCandidate,
} from "@/lib/payroll-enrollment-api"
import { payrollSetupApi, type PayrollCalendar } from "@/lib/payroll-setup-api"
import { cn } from "@/lib/utils"

import { employeeSubtitle, enrollmentUrl, plural, useEnrollmentAction } from "./payroll-enrollment-kit"

const DEFAULT_CALENDAR = "__default"

/** First day of next month: the usual start of a new payroll enrollment. */
function firstOfNextMonth() {
  const now = new Date()
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1)
  const pad = (value: number) => String(value).padStart(2, "0")
  return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-01`
}

/**
 * "Enroll employees": pick employees without an enrollment in progress, an
 * effective date and a calendar. One employee opens the full enrollment form;
 * several are created as drafts in one go (`POST /bulk`).
 */
export function EnrollEmployeesDrawer({
  onClose,
  onCreated,
  onBulkDone,
  employee,
}: {
  onClose: () => void
  /** One enrollment was created: open it. */
  onCreated: (id: number) => void
  /** Bulk creation finished (the list should refresh). */
  onBulkDone: () => void
  employee?: { id: number; name: string }
}) {
  const [search, setSearch] = React.useState("")
  const [debounced, setDebounced] = React.useState("")
  const [candidates, setCandidates] = React.useState<EnrollmentCandidate[] | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [revision, setRevision] = React.useState(0)
  const [selected, setSelected] = React.useState<Map<number, EnrollmentCandidate>>(new Map())
  const [effectiveFrom, setEffectiveFrom] = React.useState(firstOfNextMonth)
  const [calendarId, setCalendarId] = React.useState(DEFAULT_CALENDAR)
  const [calendars, setCalendars] = React.useState<PayrollCalendar[] | null>(null)
  const [result, setResult] = React.useState<BulkEnrollmentResult | null>(null)
  const { busy, run } = useEnrollmentAction()
  const fixedEmployeeId = employee?.id

  React.useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  React.useEffect(() => {
    if (fixedEmployeeId) return
    const token = readToken()
    if (!token) return
    let cancelled = false
    setLoading(true)
    payrollEnrollmentApi
      .candidates(token, debounced)
      .then((rows) => {
        if (cancelled) return
        setCandidates(rows)
        setError(null)
      })
      .catch((cause) => {
        if (!cancelled) setError(cause instanceof Error && cause.message ? cause.message : "Employees could not be loaded")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [debounced, revision, fixedEmployeeId])

  // Calendars need payroll:config-read; without it the company default is used.
  React.useEffect(() => {
    const token = readToken()
    if (!token) return
    let cancelled = false
    payrollSetupApi
      .listCalendars(token)
      .then((rows) => {
        if (!cancelled) setCalendars(rows.filter((row) => row.status === "ACTIVE"))
      })
      .catch(() => {
        if (!cancelled) setCalendars([])
      })
    return () => {
      cancelled = true
    }
  }, [])

  const rows = candidates ?? []
  const allVisibleSelected = rows.length > 0 && rows.every((row) => selected.has(row.employee.id))
  const someVisibleSelected = rows.some((row) => selected.has(row.employee.id))
  const count = fixedEmployeeId ? 1 : selected.size
  const dateValid = /^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom)
  const calendarValue = calendarId === DEFAULT_CALENDAR ? undefined : Number(calendarId)
  const missingSalary = [...selected.values()].filter((row) => !row.approvedSalary).length

  function toggle(candidate: EnrollmentCandidate, checked: boolean) {
    setSelected((current) => {
      const next = new Map(current)
      if (checked) next.set(candidate.employee.id, candidate)
      else next.delete(candidate.employee.id)
      return next
    })
  }

  function toggleAll(checked: boolean) {
    setSelected((current) => {
      const next = new Map(current)
      for (const row of rows) {
        if (checked) next.set(row.employee.id, row)
        else next.delete(row.employee.id)
      }
      return next
    })
  }

  async function create() {
    if (!count || !dateValid) return
    if (count === 1) {
      const [candidate] = [...selected.values()]
      const employeeId = fixedEmployeeId ?? candidate?.employee.id
      if (!employeeId) return
      const created = await run(
        "create",
        (token) =>
          payrollEnrollmentApi.create(token, {
            employee_id: employeeId,
            effective_from: effectiveFrom,
            ...(calendarValue ? { calendar_id: calendarValue } : {}),
          }),
        { success: "Draft enrollment created", failure: "The enrollment could not be created" },
      )
      if (created) onCreated(created.id)
      return
    }
    const outcome = await run(
      "bulk",
      (token) =>
        payrollEnrollmentApi.bulk(token, {
          employee_ids: [...selected.keys()],
          effective_from: effectiveFrom,
          ...(calendarValue ? { calendar_id: calendarValue } : {}),
        }),
      { failure: "The enrollments could not be created" },
    )
    if (!outcome) return
    setResult(outcome)
    setSelected(new Map())
    setRevision((value) => value + 1)
    onBulkDone()
  }

  const names = new Map(rows.map((row) => [row.employee.id, row.employee.fullName]))
  for (const row of selected.values()) names.set(row.employee.id, row.employee.fullName)

  const calendarOptions = [
    { value: DEFAULT_CALENDAR, label: "Company default calendar" },
    ...(calendars ?? []).map((calendar) => ({
      value: String(calendar.id),
      label: `${calendar.name} (${calendar.code})${calendar.isDefault ? " · default" : ""}`,
    })),
  ]

  const isBusy = busy !== null
  const footer = result ? (
    <Button appearance="primary" onClick={onClose}>
      Done
    </Button>
  ) : (
    <>
      <Button appearance="secondary" onClick={onClose} disabled={isBusy}>
        Cancel
      </Button>
      <Button
        appearance="primary"
        icon={<PersonAdd20Regular />}
        disabled={isBusy || !count || !dateValid}
        onClick={() => void create()}
      >
        {isBusy
          ? "Creating…"
          : count > 1
            ? `Enroll ${count} employees`
            : count === 1
              ? "Create and open enrollment"
              : "Enroll employees"}
      </Button>
    </>
  )

  return (
    <AppDrawer
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      size="lg"
      icon={<PersonMoney20Regular />}
      title={employee ? `Enroll ${employee.name}` : "Enroll employees"}
      description={employee ? "Choose when this payroll assignment starts." : "Active and onboarding employees without an enrollment in progress. One employee opens the full enrollment form; several are created as drafts to complete one by one."}
      busy={isBusy}
      dirty={!result && count > 0}
      discardMessage="Discard the selected employees?"
      footer={footer}
    >
      {result ? (
        <BulkResult result={result} names={names} />
      ) : (
        <div className="flex flex-col gap-5">
          <FormGrid>
            <FormField
              label="Effective from"
              required
              error={dateValid ? null : "Choose the date payroll starts for these employees."}
              hint="Usually the first day of a payroll period. The approved salary effective on this date is used."
            >
              <DateInput value={effectiveFrom} onValueChange={setEffectiveFrom} className="!max-w-none" />
            </FormField>
            <SelectField
              label="Payroll calendar"
              value={calendarId}
              onChange={setCalendarId}
              options={calendarOptions}
              hint={
                calendars && !calendars.length
                  ? "Calendars are not available to you; the company default calendar is used."
                  : "Leave on the company default unless these employees are paid on another calendar."
              }
            />
          </FormGrid>

          {!employee ? <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <Input
                type="search"
                value={search}
                placeholder="Search employees by name or number"
                aria-label="Search employees to enroll"
                className="w-full sm:max-w-sm"
                onChange={(_event, data) => setSearch(data.value)}
              />
              <p role="status" className="text-xs text-muted-foreground">
                {count ? `${plural(count, "employee")} selected` : "Select one or more employees"}
              </p>
            </div>

            {missingSalary ? (
              <ProfileNotice tone="warning">
                {plural(missingSalary, "selected employee has", "selected employees have")} no approved salary yet. The enrollment can be
                prepared, but it cannot be submitted until a salary is approved.
              </ProfileNotice>
            ) : null}

            {loading && !candidates ? (
              <ProfileLoadingState label="Loading employees…" />
            ) : error && !candidates ? (
              <ProfileErrorState message={error} onRetry={() => setRevision((value) => value + 1)} />
            ) : rows.length ? (
              <div className={cn("overflow-hidden rounded-lg border border-border", loading && "opacity-60")} aria-busy={loading}>
                <div className="flex items-center gap-2 border-b border-border bg-muted/40 px-3 py-1.5">
                  <Checkbox
                    checked={allVisibleSelected ? true : someVisibleSelected ? "mixed" : false}
                    onChange={(_event, data) => toggleAll(data.checked === true)}
                    label={<span className="text-xs font-semibold text-muted-foreground">Select all {rows.length} shown</span>}
                  />
                </div>
                <ul className="max-h-[28rem] divide-y divide-border overflow-y-auto" aria-label="Employees available for enrollment">
                  {rows.map((candidate) => (
                    <CandidateRow
                      key={candidate.employee.id}
                      candidate={candidate}
                      checked={selected.has(candidate.employee.id)}
                      onChange={(checked) => toggle(candidate, checked)}
                    />
                  ))}
                </ul>
              </div>
            ) : (
              <SetupEmptyState
                icon={<PersonMoney20Regular />}
                title={debounced ? "No employees match your search" : "Everyone is enrolled"}
                description={
                  debounced
                    ? "Try another name or employee number."
                    : "Every active or onboarding employee already has an enrollment in progress."
                }
              />
            )}
          </div> : null}
        </div>
      )}
    </AppDrawer>
  )
}

function CandidateRow({
  candidate,
  checked,
  onChange,
}: {
  candidate: EnrollmentCandidate
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  const { employee, approvedSalary } = candidate
  const id = `enroll-candidate-${employee.id}`
  return (
    <li className={cn("flex items-start gap-3 px-3 py-2.5", checked && "bg-primary/5")}>
      <Checkbox id={id} checked={checked} onChange={(_event, data) => onChange(data.checked === true)} className="mt-0.5" />
      <label htmlFor={id} className="flex min-w-0 flex-1 cursor-pointer flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
        <span className="min-w-0">
          <span className="block font-medium text-foreground">{employee.fullName}</span>
          <span className="block truncate text-xs text-muted-foreground">{employeeSubtitle(employee) || "—"}</span>
          {approvedSalary ? (
            <span className="block text-xs text-muted-foreground">
              Approved salary {formatMoney(approvedSalary.baseSalary, approvedSalary.currency)}
              {approvedSalary.salaryStructureCode ? ` · ${approvedSalary.salaryStructureCode}` : ""} · from{" "}
              {formatDate(approvedSalary.effectiveFrom)}
            </span>
          ) : null}
        </span>
        <span className="flex shrink-0 flex-wrap gap-1 sm:justify-end">
          <RecordStatusTag status={employee.employmentStatus} label={humanize(employee.employmentStatus)} />
          {approvedSalary ? (
            <RecordStatusTag status="APPROVED" tone="success" label="Approved salary" />
          ) : (
            <RecordStatusTag status="MISSING" tone="warning" label="No approved salary" />
          )}
          {candidate.hasPayrollProfile ? (
            <RecordStatusTag status="PROFILE" tone="success" label="Payroll profile" />
          ) : (
            <RecordStatusTag status="NO_PROFILE" tone="neutral" label="No payroll profile" />
          )}
          {candidate.activeEnrollmentId ? <RecordStatusTag status="ACTIVE" tone="primary" label="Re-enrollment" /> : null}
        </span>
      </label>
    </li>
  )
}

function BulkResult({ result, names }: { result: BulkEnrollmentResult; names: Map<number, string> }) {
  return (
    <div className="flex flex-col gap-4">
      <ProfileNotice tone={result.created.length ? "info" : "warning"}>
        {result.created.length
          ? `${plural(result.created.length, "draft enrollment")} created. Open each one from the Drafts tab to complete and submit it.`
          : "No enrollments were created."}
        {result.skipped.length ? ` ${plural(result.skipped.length, "employee was", "employees were")} skipped.` : ""}
      </ProfileNotice>
      {result.created.length ? (
        <section>
          <h3 className="mb-2 text-sm font-semibold text-foreground">Created</h3>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {result.created.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <Link href={enrollmentUrl(row.id)} className="min-w-0 truncate font-medium text-primary hover:underline">
                  {row.employee.fullName}
                </Link>
                <span className="shrink-0 text-xs text-muted-foreground">{row.salaryStructureCode || "No structure"}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {result.skipped.length ? (
        <section>
          <h3 className="mb-2 text-sm font-semibold text-foreground">Skipped</h3>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {result.skipped.map((row) => (
              <li key={row.employee_id} className="flex flex-col gap-0.5 px-3 py-2 text-sm">
                <span className="font-medium">{names.get(row.employee_id) ?? `Employee #${row.employee_id}`}</span>
                <span className="text-xs text-muted-foreground">{row.reason}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
