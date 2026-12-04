"use client"

import * as React from "react"
import {
  Add20Regular,
  CalendarLtr20Regular,
  CheckmarkCircle20Regular,
  Delete20Regular,
  Edit20Regular,
  LockClosed20Regular,
  Star20Regular,
} from "@fluentui/react-icons"

import { ProfileErrorState, ProfileLoadingState, ProfileNotice } from "@/components/dashboard/employee-profile/profile-kit"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { DateInput } from "@/components/ui/date-input"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import {
  payrollSetupApi,
  type PayrollCalendar,
  type PayrollPeriod,
} from "@/lib/payroll-setup-api"

import {
  DetailGrid,
  FormGrid,
  SetupEmptyState,
  SetupStatusTag,
  SetupTable,
  StepSection,
  ToggleRow,
  formatDate,
  hasErrors,
  useSetupAction,
  useSetupData,
  type FieldErrors,
  type StepProps,
} from "./payroll-setup-kit"

type CalendarForm = {
  code: string
  name: string
  start_date: string
  end_date: string
  payment_day: string
  cutoff_day: string
  is_default: boolean
}

function nextYearForm(): CalendarForm {
  const now = new Date()
  // From November, set up next year's calendar (same rule as the seed).
  const year = now.getMonth() >= 10 ? now.getFullYear() + 1 : now.getFullYear()
  return {
    code: "MONTHLY",
    name: "Standard Monthly Payroll",
    start_date: `${year}-01-01`,
    end_date: `${year}-12-31`,
    payment_day: "25",
    cutoff_day: "20",
    is_default: false,
  }
}

function fromCalendar(calendar: PayrollCalendar): CalendarForm {
  return {
    code: calendar.code,
    name: calendar.name,
    start_date: calendar.startDate,
    end_date: calendar.endDate,
    payment_day: String(calendar.paymentDay),
    cutoff_day: String(calendar.cutoffDay),
    is_default: calendar.isDefault,
  }
}

function extensionForm(calendar: PayrollCalendar): CalendarForm {
  const lastDay = new Date(`${calendar.endDate}T00:00:00Z`)
  const nextDay = new Date(lastDay)
  nextDay.setUTCDate(nextDay.getUTCDate() + 1)
  const end = new Date(Date.UTC(lastDay.getUTCFullYear() + 1, lastDay.getUTCMonth() + 1, 0))
  return {
    ...fromCalendar(calendar),
    start_date: nextDay.toISOString().slice(0, 10),
    end_date: end.toISOString().slice(0, 10),
  }
}

/** Whole months covered when the calendar starts on a 1st and ends on a month end. */
function monthCount(start: string, end: string) {
  const s = /^(\d{4})-(\d{2})-01$/.exec(start)
  const e = /^(\d{4})-(\d{2})-(\d{2})$/.exec(end)
  if (!s || !e) return null
  const last = new Date(Number(e[1]), Number(e[2]), 0).getDate()
  if (Number(e[3]) !== last) return null
  const months = (Number(e[1]) - Number(s[1])) * 12 + (Number(e[2]) - Number(s[2])) + 1
  return months > 0 ? months : null
}

function validate(form: CalendarForm, creating: boolean): FieldErrors {
  const payment = Number(form.payment_day)
  const cutoff = Number(form.cutoff_day)
  const months = monthCount(form.start_date, form.end_date)
  return {
    code: creating && !/^[A-Z0-9][A-Z0-9_-]*$/.test(form.code.trim().toUpperCase()) ? "Use capital letters, digits, _ or -." : undefined,
    name: form.name.trim().length >= 2 ? undefined : "Enter a name.",
    start_date: /-01$/.test(form.start_date) ? undefined : "A monthly calendar starts on the 1st of a month.",
    end_date:
      months === null
        ? "End on the last day of a month, after the start."
        : months > 24
          ? "Generate at most 24 months at a time."
          : undefined,
    payment_day: Number.isInteger(payment) && payment >= 1 && payment <= 31 ? undefined : "Enter a day from 1 to 31.",
    cutoff_day:
      !(Number.isInteger(cutoff) && cutoff >= 1 && cutoff <= 31)
        ? "Enter a day from 1 to 31."
        : cutoff > payment
          ? "The cutoff must be on or before the payment day."
          : undefined,
  }
}

function CalendarEditor({
  calendar,
  extending,
  open,
  onClose,
  onSaved,
}: {
  calendar: PayrollCalendar | null
  extending: boolean
  open: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const creating = calendar === null
  const initial = React.useMemo(() => {
    if (!calendar) return nextYearForm()
    return extending ? extensionForm(calendar) : fromCalendar(calendar)
  }, [calendar, extending])
  const [form, setForm] = React.useState<CalendarForm>(initial)
  const [showErrors, setShowErrors] = React.useState(false)
  const action = useSetupAction()

  React.useEffect(() => {
    if (open) {
      setForm(initial)
      setShowErrors(false)
    }
  }, [initial, open])

  const datesLocked = Boolean(!extending && calendar && Object.entries(calendar.period_status_counts ?? {}).some(([status, count]) => status !== "SCHEDULED" && count > 0))
  const errors = validate(form, creating)
  if (datesLocked) errors.end_date = undefined
  const shown = (key: keyof CalendarForm) => (showErrors ? errors[key] : undefined)
  const set = <K extends keyof CalendarForm>(key: K, value: CalendarForm[K]) => setForm((current) => ({ ...current, [key]: value }))
  const months = monthCount(form.start_date, form.end_date)

  const save = async () => {
    setShowErrors(true)
    if (hasErrors(errors)) return
    const saved = await action.run(
      "save",
      (token) =>
        creating
          ? payrollSetupApi.createCalendar(token, {
              code: form.code.trim().toUpperCase(),
              name: form.name.trim(),
              frequency: "MONTHLY",
              start_date: form.start_date,
              end_date: form.end_date,
              number_of_periods: months ?? undefined,
              payment_day: Number(form.payment_day),
              cutoff_day: Number(form.cutoff_day),
              is_default: form.is_default,
            })
          : extending
          ? payrollSetupApi.extendCalendar(token, calendar.id, {
              expected_version: calendar.version,
              end_date: form.end_date,
              payment_day: Number(form.payment_day),
              cutoff_day: Number(form.cutoff_day),
            })
          : payrollSetupApi.updateCalendar(token, calendar.id, {
              expected_version: calendar.version,
              name: form.name.trim(),
              ...(datesLocked ? {} : {
                start_date: form.start_date,
                end_date: form.end_date,
                payment_day: Number(form.payment_day),
                cutoff_day: Number(form.cutoff_day),
              }),
            }),
      { success: creating ? "Calendar created with its periods" : extending ? "Payroll periods added" : "Calendar saved" },
    )
    if (saved) onSaved()
  }

  return (
    <AppDrawer
      open={open}
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={creating ? "New payroll calendar" : extending ? `Extend ${calendar.name}` : `Edit ${calendar.name}`}
      description={extending ? "Add scheduled periods after the current end date. Employees stay on this calendar." : "Monthly periods are generated from the dates, with the payment and cutoff days applied to each month."}
      icon={<CalendarLtr20Regular />}
      busy={action.busy !== null}
      dirty={JSON.stringify(form) !== JSON.stringify(initial)}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={action.busy !== null}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={action.busy !== null}>
            {action.isBusy("save") ? "Saving…" : creating ? "Create calendar" : extending ? "Add periods" : "Save calendar"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <FormGrid>
          {!extending ? <FormField label="Code" required error={shown("code")} hint={creating ? "For example MONTHLY." : "The code cannot change."}>
            <Input value={form.code} disabled={!creating} maxLength={40} onChange={(event) => set("code", event.target.value)} />
          </FormField> : null}
          {!extending ? <FormField label="Name" required error={shown("name")}>
            <Input value={form.name} maxLength={150} onChange={(event) => set("name", event.target.value)} />
          </FormField> : null}
          <FormField label="Start date" required error={shown("start_date")}>
            <DateInput value={form.start_date} disabled={datesLocked || extending} onValueChange={(value) => set("start_date", value)} />
          </FormField>
          <FormField label="End date" required error={shown("end_date")}>
            <DateInput value={form.end_date} disabled={datesLocked} onValueChange={(value) => set("end_date", value)} />
          </FormField>
          <FormField label="Payment day" required error={shown("payment_day")} hint="Shorter months use their last day.">
            <Input type="number" inputMode="numeric" min={1} max={31} value={form.payment_day} disabled={datesLocked} onChange={(event) => set("payment_day", event.target.value)} />
          </FormField>
          <FormField label="Cutoff day" required error={shown("cutoff_day")}>
            <Input type="number" inputMode="numeric" min={1} max={31} value={form.cutoff_day} disabled={datesLocked} onChange={(event) => set("cutoff_day", event.target.value)} />
          </FormField>
        </FormGrid>
        {creating ? (
          <ToggleRow
            label="Default calendar"
            description="New employees are placed on the default calendar."
            checked={form.is_default}
            onChange={(value) => set("is_default", value)}
          />
        ) : null}
        {datesLocked ? (
          <ProfileNotice tone="info">Existing dates are locked because a period has opened. Use Extend calendar to add future periods.</ProfileNotice>
        ) : months ? (
          <ProfileNotice tone="info">
            {months} monthly period{months === 1 ? "" : "s"} will be {extending ? "added" : creating ? "generated" : "regenerated"} with status Scheduled.
          </ProfileNotice>
        ) : null}
      </div>
    </AppDrawer>
  )
}

function CalendarDetail({
  calendar,
  canWrite,
  onClose,
  onEdit,
  onExtend,
  onChanged,
}: {
  calendar: PayrollCalendar
  canWrite: boolean
  onClose: () => void
  onEdit: () => void
  onExtend: () => void
  onChanged: () => void
}) {
  const periods = useSetupData<PayrollPeriod[]>((token) => payrollSetupApi.listPeriods(token, calendar.id))
  const action = useSetupAction()

  const act = async (key: string, run: (token: string) => Promise<unknown>, success: string, confirm?: string) => {
    if (confirm && !(await fluentConfirm(confirm, { title: "Please confirm", confirmLabel: "Continue" }))) return
    const result = await action.run(key, run, { success })
    if (result !== undefined) onChanged()
  }

  return (
    <AppDrawer
      open
      onOpenChange={(next) => (next ? undefined : onClose())}
      size="lg"
      title={calendar.name}
      description={`${calendar.code} · ${formatDate(calendar.startDate)} – ${formatDate(calendar.endDate)}`}
      icon={<CalendarLtr20Regular />}
      headerAside={<SetupStatusTag status={calendar.status} />}
      busy={action.busy !== null}
      footer={
        canWrite ? (
          <div className="flex flex-wrap justify-end gap-2">
            {calendar.status === "DRAFT" ? (
              <Button
                variant="outline"
                onClick={() =>
                  void act("delete", (token) => payrollSetupApi.deleteCalendar(token, calendar.id).then(() => true), "Calendar deleted", `Delete ${calendar.name} and its periods?`)
                }
              >
                <Delete20Regular aria-hidden="true" />
                Delete
              </Button>
            ) : null}
            {calendar.status === "ACTIVE" && !calendar.isDefault ? (
              <Button
                variant="outline"
                onClick={() =>
                  void act(
                    "default",
                    (token) => payrollSetupApi.updateCalendar(token, calendar.id, { expected_version: calendar.version, is_default: true }),
                    "Default calendar changed",
                  )
                }
              >
                <Star20Regular aria-hidden="true" />
                Make default
              </Button>
            ) : null}
            {calendar.status === "ACTIVE" ? (
              <Button variant="outline" onClick={onExtend}>
                <Add20Regular aria-hidden="true" />
                Extend calendar
              </Button>
            ) : null}
            {calendar.status === "ACTIVE" ? (
              <Button
                variant="outline"
                onClick={() =>
                  void act("close", (token) => payrollSetupApi.closeCalendar(token, calendar.id), "Calendar closed", `Close ${calendar.name}? A closed calendar cannot be changed.`)
                }
              >
                <LockClosed20Regular aria-hidden="true" />
                Close calendar
              </Button>
            ) : null}
            {calendar.status !== "CLOSED" ? (
              <Button variant="outline" onClick={onEdit}>
                <Edit20Regular aria-hidden="true" />
                Edit
              </Button>
            ) : null}
            {calendar.status === "DRAFT" ? (
              <Button onClick={() => void act("activate", (token) => payrollSetupApi.activateCalendar(token, calendar.id), "Calendar activated")}>
                <CheckmarkCircle20Regular aria-hidden="true" />
                Activate
              </Button>
            ) : null}
          </div>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-6">
        <DetailGrid
          columns={4}
          items={[
            { label: "Frequency", value: "Monthly" },
            { label: "Payment day", value: calendar.paymentDay },
            { label: "Cutoff day", value: calendar.cutoffDay },
            { label: "Default", value: calendar.isDefault ? "Yes" : "No" },
          ]}
        />
        <StepSection title="Periods" description="Generated from the calendar dates. Payroll runs use these periods.">
          {periods.error ? (
            <ProfileErrorState message={periods.error} onRetry={() => void periods.reload()} />
          ) : !periods.data ? (
            <ProfileLoadingState label="Loading periods…" />
          ) : (
            <SetupTable
              ariaLabel="Payroll periods"
              rows={periods.data}
              rowKey={(row) => row.id}
              columns={[
                { key: "code", header: "Period", cell: (row) => <span className="font-medium">{row.name}</span> },
                { key: "range", header: "Dates", cell: (row) => `${formatDate(row.startDate)} – ${formatDate(row.endDate)}` },
                { key: "cutoff", header: "Cutoff", cell: (row) => formatDate(row.cutoffDate) },
                { key: "payment", header: "Payment", cell: (row) => formatDate(row.paymentDate) },
                { key: "status", header: "Status", cell: (row) => <SetupStatusTag status={row.status} /> },
              ]}
            />
          )}
        </StepSection>
      </div>
    </AppDrawer>
  )
}

/** Step 2: payroll calendars and their generated periods. */
export function CalendarsStep({ permissions, onChanged }: StepProps) {
  const query = useSetupData(payrollSetupApi.listCalendars)
  const [selectedId, setSelectedId] = React.useState<number | null>(null)
  const [editing, setEditing] = React.useState<{ calendar: PayrollCalendar; extending: boolean } | null | "new">(null)

  const calendars = query.data ?? []
  const selected = calendars.find((calendar) => calendar.id === selectedId) ?? null

  const refresh = async () => {
    await query.reload()
    onChanged()
  }

  if (query.error) return <ProfileErrorState message={query.error} onRetry={() => void query.reload()} />
  if (!query.data) return <ProfileLoadingState label="Loading calendars…" />

  return (
    <StepSection
      title="Payroll calendars"
      description="Each calendar generates the monthly periods payroll runs in. Payroll needs one active default calendar."
      actions={
        permissions.canWrite ? (
          <Button onClick={() => setEditing("new")}>
            <Add20Regular aria-hidden="true" />
            New calendar
          </Button>
        ) : null
      }
    >
      {!calendars.some((calendar) => calendar.status === "ACTIVE" && calendar.isDefault) && calendars.length ? (
        <ProfileNotice>No active default calendar yet. Activate a calendar to make it the default.</ProfileNotice>
      ) : null}
      <SetupTable
        ariaLabel="Payroll calendars"
        rows={calendars}
        rowKey={(row) => row.id}
        onRowClick={(row) => setSelectedId(row.id)}
        empty={
          <SetupEmptyState
            icon={<CalendarLtr20Regular />}
            title="No payroll calendar yet"
            description="Create the standard monthly calendar to generate the year's periods."
            action={
              permissions.canWrite ? (
                <Button onClick={() => setEditing("new")}>
                  <Add20Regular aria-hidden="true" />
                  New calendar
                </Button>
              ) : null
            }
          />
        }
        columns={[
          {
            key: "name",
            header: "Calendar",
            cell: (row) => (
              <div className="min-w-0">
                <div className="font-medium">
                  {row.name}
                  {row.isDefault ? <span className="ml-2 text-xs font-normal text-muted-foreground">Default</span> : null}
                </div>
                <div className="text-xs text-muted-foreground">{row.code}</div>
              </div>
            ),
          },
          { key: "range", header: "Covers", cell: (row) => `${formatDate(row.startDate)} – ${formatDate(row.endDate)}` },
          { key: "periods", header: "Periods", numeric: true, cell: (row) => row.number_of_periods },
          { key: "payment", header: "Pay day", numeric: true, cell: (row) => row.paymentDay },
          { key: "cutoff", header: "Cutoff", numeric: true, cell: (row) => row.cutoffDay },
          { key: "status", header: "Status", cell: (row) => <SetupStatusTag status={row.status} /> },
        ]}
      />

      {selected && editing === null ? (
        <CalendarDetail
          calendar={selected}
          canWrite={permissions.canWrite}
          onClose={() => setSelectedId(null)}
          onEdit={() => setEditing({ calendar: selected, extending: false })}
          onExtend={() => setEditing({ calendar: selected, extending: true })}
          // A deleted calendar drops out of the list, which closes its drawer.
          onChanged={() => void refresh()}
        />
      ) : null}

      <CalendarEditor
        open={editing !== null}
        calendar={editing === "new" ? null : editing?.calendar ?? null}
        extending={editing !== null && editing !== "new" && editing.extending}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null)
          void refresh()
        }}
      />
    </StepSection>
  )
}
