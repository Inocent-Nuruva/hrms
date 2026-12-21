"use client"

import * as React from "react"
import {
  Add20Regular,
  ArrowClockwise20Regular,
  CalendarLtr20Regular,
  CheckmarkCircle20Regular,
  Delete20Regular,
  Dismiss20Regular,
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
import { Textarea } from "@/components/ui/textarea"
import {
  payrollSetupApi,
  type PayrollCalendar,
  type PayrollDateAdjustment,
  type PayrollMonthRule,
  type PayrollNonWorkingDayRule,
  type PayrollPeriod,
  type PayrollSettingsResponse,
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
  SelectField,
  useSetupAction,
  useSetupData,
  type FieldErrors,
  type StepProps,
} from "./payroll-setup-kit"

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
]

const NON_WORKING_DAY_OPTIONS: { value: PayrollNonWorkingDayRule; label: string }[] = [
  { value: "PREVIOUS_WORKING_DAY", label: "Move to the previous working day" },
  { value: "NEXT_WORKING_DAY", label: "Move to the next working day" },
  { value: "NO_ADJUSTMENT", label: "Keep the date" },
]

const NON_WORKING_DAY_HINTS: Record<PayrollNonWorkingDayRule, string> = {
  PREVIOUS_WORKING_DAY: "A pay or cut-off date on a Saturday, Sunday or company-wide public holiday moves earlier.",
  NEXT_WORKING_DAY: "A pay or cut-off date on a Saturday, Sunday or company-wide public holiday moves later.",
  NO_ADJUSTMENT: "Dates stay on the calendar day even on weekends and holidays.",
}

type MonthRuleForm = { key: number; month: string; payment_day: string; cutoff_day: string; note: string }

type CalendarForm = {
  code: string
  name: string
  frequency: string
  start_date: string
  end_date: string
  payment_day: string
  cutoff_day: string
  inherit_company_days: boolean
  non_working_day_rule: PayrollNonWorkingDayRule
  month_rules: MonthRuleForm[]
  is_default: boolean
}

let monthRuleKey = 0
const toMonthRuleForms = (rules: PayrollMonthRule[] | null | undefined): MonthRuleForm[] =>
  (rules ?? []).map((rule) => ({
    key: ++monthRuleKey,
    month: String(rule.month),
    payment_day: String(rule.payment_day),
    cutoff_day: String(rule.cutoff_day),
    note: rule.note ?? "",
  }))

const toMonthRules = (rules: MonthRuleForm[]): PayrollMonthRule[] =>
  rules.map((rule) => ({
    month: Number(rule.month),
    payment_day: Number(rule.payment_day),
    cutoff_day: Number(rule.cutoff_day),
    note: rule.note.trim() || null,
  }))

/** Error per month rule row, or undefined. */
function monthRuleErrors(rules: MonthRuleForm[]) {
  return rules.map((rule, index) => {
    const payment = Number(rule.payment_day)
    const cutoff = Number(rule.cutoff_day)
    if (!rule.month) return "Choose a month."
    if (rules.findIndex((other) => other.month === rule.month) !== index) return `${MONTHS[Number(rule.month) - 1]} already has a rule.`
    if (!(Number.isInteger(payment) && payment >= 1 && payment <= 31)) return "Payment day must be 1 to 31."
    if (!(Number.isInteger(cutoff) && cutoff >= 1 && cutoff <= 31)) return "Cut-off day must be 1 to 31."
    if (cutoff > payment) return "The cut-off must be on or before the payment day."
    return undefined
  })
}

const WEEKDAY_DATE = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" })

/** "Fri, 24 Sep 2027" for an ISO date. */
function formatDay(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  return match ? WEEKDAY_DATE.format(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) : formatDate(value)
}

type CompanyCalendarDefaults = Pick<PayrollSettingsResponse["settings"],
  "paymentDay" | "cutoffDay" | "weeklyPaymentDay" | "weeklyCutoffDay" | "fortnightlyPaymentDay" | "fortnightlyCutoffDay" |
  "financialYearStartMonth" | "payrollFrequency" | "openingPeriodStart"
>

function companyDayInputs(settings: CompanyCalendarDefaults | null, frequency: string) {
  if (!settings) return { payment_day: "", cutoff_day: "" }
  if (frequency === "WEEKLY") return { payment_day: String(settings.weeklyPaymentDay), cutoff_day: String(settings.weeklyCutoffDay) }
  if (frequency === "FORTNIGHTLY") return { payment_day: String(settings.fortnightlyPaymentDay), cutoff_day: String(settings.fortnightlyCutoffDay) }
  return { payment_day: String(settings.paymentDay), cutoff_day: String(settings.cutoffDay) }
}

function nextYearForm(settings: CompanyCalendarDefaults | null, frequency = settings?.payrollFrequency ?? "MONTHLY"): CalendarForm {
  const now = new Date()
  const month = (settings?.financialYearStartMonth ?? 1) - 1
  const fiscalYear = now.getUTCFullYear() - (now.getUTCMonth() < month ? 1 : 0)
  const monthsIntoYear = (now.getUTCMonth() - month + 12) % 12
  const year = fiscalYear + (monthsIntoYear >= 10 ? 1 : 0)
  const start = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10)
  const end = new Date(Date.UTC(year + 1, month, 0)).toISOString().slice(0, 10)
  const opening = settings?.openingPeriodStart
  const days = payCycleLength(frequency)
  const firstDay = opening && opening > start && opening <= end ? opening : start
  const payDays = companyDayInputs(settings, frequency)
  if (days) {
    const lastDay = new Date(`${firstDay}T00:00:00Z`)
    lastDay.setUTCDate(lastDay.getUTCDate() + 363)
    return {
      code: frequency, name: frequency === "WEEKLY" ? "Weekly Payroll" : "Fortnightly Payroll", frequency,
      start_date: firstDay, end_date: lastDay.toISOString().slice(0, 10),
      ...payDays, inherit_company_days: Boolean(settings),
      non_working_day_rule: "PREVIOUS_WORKING_DAY", month_rules: [], is_default: false,
    }
  }
  return {
    code: "MONTHLY",
    name: "Standard Monthly Payroll",
    frequency: "MONTHLY",
    start_date: /-01$/.test(firstDay) ? firstDay : `${firstDay.slice(0, 7)}-01`,
    end_date: end,
    ...payDays,
    inherit_company_days: Boolean(settings),
    non_working_day_rule: "PREVIOUS_WORKING_DAY",
    month_rules: [],
    is_default: false,
  }
}

function fromCalendar(calendar: PayrollCalendar): CalendarForm {
  return {
    code: calendar.code,
    name: calendar.name,
    frequency: calendar.frequency,
    start_date: calendar.startDate,
    end_date: calendar.endDate,
    payment_day: String(calendar.paymentDay),
    cutoff_day: String(calendar.cutoffDay),
    inherit_company_days: calendar.inheritCompanyDays ?? false,
    non_working_day_rule: calendar.nonWorkingDayRule ?? "NO_ADJUSTMENT",
    month_rules: toMonthRuleForms(calendar.monthRules),
    is_default: calendar.isDefault,
  }
}

function extensionForm(calendar: PayrollCalendar): CalendarForm {
  const lastDay = new Date(`${calendar.endDate}T00:00:00Z`)
  const nextDay = new Date(lastDay)
  nextDay.setUTCDate(nextDay.getUTCDate() + 1)
  const end = new Date(Date.UTC(lastDay.getUTCFullYear() + 1, lastDay.getUTCMonth() + 1, 0))
  if (payCycleLength(calendar.frequency)) {
    end.setTime(nextDay.getTime())
    end.setUTCDate(end.getUTCDate() + 363)
  }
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
  const length = payCycleLength(form.frequency)
  const cycleDays = (Date.parse(form.end_date) - Date.parse(form.start_date)) / 86400000 + 1
  const maxDay = length ?? 31
  return {
    code: creating && !/^[A-Z0-9][A-Z0-9_-]*$/.test(form.code.trim().toUpperCase()) ? "Use capital letters, digits, _ or -." : undefined,
    name: form.name.trim().length >= 2 ? undefined : "Enter a name.",
    start_date: length ? (form.start_date ? undefined : "Enter the first day of the pay cycle.") : /-01$/.test(form.start_date) ? undefined : "A monthly calendar starts on the 1st of a month.",
    end_date: length
      ? cycleDays >= length && cycleDays % length === 0 && cycleDays <= 728 ? undefined : `Use complete ${length}-day periods, up to two years.`
      :
      months === null
        ? "End on the last day of a month, after the start."
        : months > 24
          ? "Generate at most 24 months at a time."
          : undefined,
    payment_day: Number.isInteger(payment) && payment >= 1 && payment <= maxDay ? undefined : `Enter a day from 1 to ${maxDay}.`,
    cutoff_day:
      !(Number.isInteger(cutoff) && cutoff >= 1 && cutoff <= maxDay)
        ? `Enter a day from 1 to ${maxDay}.`
        : cutoff > payment
          ? "The cutoff must be on or before the payment day."
          : undefined,
    month_rules: monthRuleErrors(form.month_rules).some(Boolean) ? "Fix the month rules." : undefined,
  }
}

function payCycleLength(frequency: string): 7 | 14 | null {
  return frequency === "WEEKLY" ? 7 : frequency === "FORTNIGHTLY" ? 14 : null
}

function CalendarEditor({
  calendar,
  extending,
  open,
  onClose,
  onSaved,
  defaults,
  frequencies,
}: {
  calendar: PayrollCalendar | null
  extending: boolean
  open: boolean
  onClose: () => void
  onSaved: () => void
  defaults: CompanyCalendarDefaults | null
  frequencies: string[]
}) {
  const creating = calendar === null
  const initial = React.useMemo(() => {
    if (!calendar) return nextYearForm(defaults)
    return extending ? extensionForm(calendar) : fromCalendar(calendar)
  }, [calendar, defaults, extending])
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
  const length = payCycleLength(form.frequency)
  const cycles = length ? (Date.parse(form.end_date) - Date.parse(form.start_date) + 86400000) / (length * 86400000) : months
  const maxDay = length ?? 31
  const changeFrequency = (frequency: string) => setForm(nextYearForm(defaults, frequency))

  const save = async () => {
    setShowErrors(true)
    if (hasErrors(errors)) return
    const dayOverrides = form.inherit_company_days ? {} : { payment_day: Number(form.payment_day), cutoff_day: Number(form.cutoff_day) }
    const saved = await action.run(
      "save",
      (token) =>
        creating
          ? payrollSetupApi.createCalendar(token, {
              code: form.code.trim().toUpperCase(),
              name: form.name.trim(),
              frequency: form.frequency,
              start_date: form.start_date,
              end_date: form.end_date,
              number_of_periods: cycles ?? undefined,
              ...dayOverrides,
              inherit_company_days: form.inherit_company_days,
              non_working_day_rule: form.non_working_day_rule,
              month_rules: toMonthRules(form.month_rules),
              is_default: form.is_default,
            })
          : extending
          ? payrollSetupApi.extendCalendar(token, calendar.id, {
              expected_version: calendar.version,
              end_date: form.end_date,
              ...dayOverrides,
            })
          : payrollSetupApi.updateCalendar(token, calendar.id, {
              expected_version: calendar.version,
              name: form.name.trim(),
              non_working_day_rule: form.non_working_day_rule,
              month_rules: toMonthRules(form.month_rules),
              inherit_company_days: form.inherit_company_days,
              ...dayOverrides,
              ...(datesLocked ? {} : {
                start_date: form.start_date,
                end_date: form.end_date,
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
      description={extending ? "Add scheduled periods after the current end date. Employees stay on this calendar." : "Generate periods from the calendar dates and pay rules."}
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
          {creating ? <SelectField label="Frequency" value={form.frequency} onChange={changeFrequency}
            options={frequencies.map((value) => ({ value, label: `${value[0]}${value.slice(1).toLowerCase()}` }))} /> : null}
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
          {!extending && defaults ? <FormField label="Calendar pay and cutoff defaults">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.inherit_company_days} onChange={({ target }) => {
                const inherit = target.checked
                setForm((current) => ({ ...current, inherit_company_days: inherit, ...(inherit ? companyDayInputs(defaults, current.frequency) : {}) }))
              }} />
              Follow General Settings for scheduled periods
            </label>
          </FormField> : null}
          <FormField label="Payment day" required error={shown("payment_day")} hint={length ? `Count from day 1 of each ${length}-day period.` : "Shorter months use their last day."}>
            <Input type="number" inputMode="numeric" min={1} max={maxDay} value={form.payment_day} disabled={form.inherit_company_days} onChange={(event) => set("payment_day", event.target.value)} />
          </FormField>
          <FormField label="Cutoff day" required error={shown("cutoff_day")} hint={length ? `Count from day 1 of each ${length}-day period.` : undefined}>
            <Input type="number" inputMode="numeric" min={1} max={maxDay} value={form.cutoff_day} disabled={form.inherit_company_days} onChange={(event) => set("cutoff_day", event.target.value)} />
          </FormField>
        </FormGrid>
        {extending ? (
          <ProfileNotice tone="info">
            {form.inherit_company_days ? "New periods use the payment and cutoff defaults in General Settings for this frequency." : "New periods use these calendar payment and cutoff days."} Weekend, holiday and month rules follow the calendar.
          </ProfileNotice>
        ) : (
          <>
            <SelectField
              label="Pay or cut-off date on a weekend or public holiday"
              required
              value={form.non_working_day_rule}
              onChange={(value) => set("non_working_day_rule", value as PayrollNonWorkingDayRule)}
              options={NON_WORKING_DAY_OPTIONS}
              hint={NON_WORKING_DAY_HINTS[form.non_working_day_rule]}
            />
            {!length ? <MonthRulesEditor
              rules={form.month_rules}
              errors={showErrors ? monthRuleErrors(form.month_rules) : []}
              onChange={(rules) => set("month_rules", rules)}
            /> : null}
          </>
        )}
        {creating && !length ? (
          <ToggleRow
            label="Default calendar"
            description="New employees are placed on the default calendar."
            checked={form.is_default}
            onChange={(value) => set("is_default", value)}
          />
        ) : null}
        {datesLocked ? (
          <ProfileNotice tone="info">
            The date range is fixed once a period opens. Pay and cutoff rule changes apply to eligible scheduled periods.
          </ProfileNotice>
        ) : cycles && Number.isInteger(cycles) && cycles > 0 ? (
          <ProfileNotice tone="info">
            {cycles} period{cycles === 1 ? "" : "s"} will be {extending ? "added" : creating ? "generated" : "regenerated"} with status Scheduled.
          </ProfileNotice>
        ) : null}
      </div>
    </AppDrawer>
  )
}

/** Recurring rules for particular months, e.g. December pays before Christmas. */
function MonthRulesEditor({
  rules,
  errors,
  onChange,
}: {
  rules: MonthRuleForm[]
  errors: (string | undefined)[]
  onChange: (rules: MonthRuleForm[]) => void
}) {
  const update = (key: number, patch: Partial<MonthRuleForm>) =>
    onChange(rules.map((rule) => (rule.key === key ? { ...rule, ...patch } : rule)))
  const used = new Set(rules.map((rule) => rule.month))
  const nextMonth = MONTHS.findIndex((_, index) => !used.has(String(index + 1)))

  return (
    <div className="flex flex-col gap-3 rounded-md border border-border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-medium">Month rules</div>
          <p className="text-xs text-muted-foreground">
            Different payment and cut-off days for particular months every year, for example paying before Christmas in December.
            The weekend and holiday rule still applies to these dates.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={nextMonth < 0}
          onClick={() =>
            onChange([
              ...rules,
              { key: ++monthRuleKey, month: String(nextMonth + 1), payment_day: "20", cutoff_day: "15", note: "" },
            ])
          }
        >
          <Add20Regular aria-hidden="true" />
          Add month rule
        </Button>
      </div>
      {rules.length ? (
        <div className="flex flex-col gap-3">
          {rules.map((rule, index) => (
            <div key={rule.key} className="grid items-start gap-2 rounded-md border border-border p-3 @sm/drawer:grid-cols-2 @2xl/drawer:grid-cols-[minmax(0,1fr)_5.5rem_5.5rem_minmax(0,1.5fr)_auto]">
              <SelectField
                label="Month"
                value={rule.month}
                onChange={(value) => update(rule.key, { month: value })}
                options={MONTHS.map((month, monthIndex) => ({ value: String(monthIndex + 1), label: month }))}
                error={errors[index]}
              />
              <FormField label="Pay day">
                <Input type="number" inputMode="numeric" min={1} max={31} value={rule.payment_day} onChange={(event) => update(rule.key, { payment_day: event.target.value })} />
              </FormField>
              <FormField label="Cut-off">
                <Input type="number" inputMode="numeric" min={1} max={31} value={rule.cutoff_day} onChange={(event) => update(rule.key, { cutoff_day: event.target.value })} />
              </FormField>
              <FormField label="Reason">
                <Input value={rule.note} maxLength={200} placeholder="e.g. Pay before Christmas" onChange={(event) => update(rule.key, { note: event.target.value })} />
              </FormField>
              <Button
                variant="ghost"
                size="icon"
                className="justify-self-end @sm/drawer:col-span-2 @2xl/drawer:col-span-1 @2xl/drawer:mt-5"
                aria-label={`Remove the ${MONTHS[Number(rule.month) - 1] ?? ""} rule`}
                onClick={() => onChange(rules.filter((other) => other.key !== rule.key))}
              >
                <Dismiss20Regular aria-hidden="true" />
              </Button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">No month rules: every month uses the calendar&apos;s payment and cut-off days.</p>
      )}
    </div>
  )
}

/** A period date with why it moved, if it did. */
function PeriodDateCell({ date, adjustments }: { date: string; adjustments: PayrollDateAdjustment[] }) {
  return (
    <div className="min-w-0">
      <div className={adjustments.length ? "font-medium" : undefined}>{formatDay(date)}</div>
      {adjustments.map((item, index) => (
        <div key={index} className="text-xs text-muted-foreground">
          {item.reason === "MANUAL" ? "Set by HR" : "Moved"} from {formatDate(item.from)}: {item.detail}
        </div>
      ))}
    </div>
  )
}

/** HR sets one period's dates by hand, or resets them to the calendar's rules. */
function PeriodDatesEditor({
  calendar,
  period,
  onClose,
  onSaved,
}: {
  calendar: PayrollCalendar
  period: PayrollPeriod
  onClose: () => void
  onSaved: () => void
}) {
  const initial = { payment_date: period.paymentDate, cutoff_date: period.cutoffDate, processing_date: period.processingDateOverride ?? "", reason: period.overrideReason ?? "" }
  const [form, setForm] = React.useState(initial)
  const [showErrors, setShowErrors] = React.useState(false)
  const action = useSetupAction()

  const errors: FieldErrors = {
    cutoff_date:
      !form.cutoff_date
        ? "Choose a date."
        : form.cutoff_date < period.startDate || form.cutoff_date > period.endDate
          ? `Choose a date within ${period.name}.`
          : undefined,
    payment_date:
      !form.payment_date
        ? "Choose a date."
        : form.cutoff_date && form.payment_date < form.cutoff_date
          ? "Pay on or after the cut-off date."
          : undefined,
    reason: form.reason.trim().length >= 3 ? undefined : "Say why these dates differ from the calendar.",
    processing_date: form.processing_date && (form.processing_date < form.cutoff_date || form.processing_date > form.payment_date)
      ? "Choose a date between cutoff and payment." : undefined,
  }
  const shown = (key: string) => (showErrors ? errors[key] : undefined)

  const save = async () => {
    setShowErrors(true)
    if (hasErrors(errors)) return
    const saved = await action.run(
      "save",
      (token) =>
        payrollSetupApi.updatePeriodDates(token, calendar.id, period.id, {
          expected_version: period.version,
          payment_date: form.payment_date,
          cutoff_date: form.cutoff_date,
          processing_date: form.processing_date || null,
          reason: form.reason.trim(),
        }),
      { success: `${period.name} dates saved` },
    )
    if (saved) onSaved()
  }

  const reset = async () => {
    const saved = await action.run(
      "reset",
      (token) => payrollSetupApi.updatePeriodDates(token, calendar.id, period.id, { expected_version: period.version, reset: true }),
      { success: `${period.name} dates follow the calendar again` },
    )
    if (saved) onSaved()
  }

  return (
    <AppDrawer
      open
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={`${period.name} dates`}
      description={`${calendar.name} · ${formatDate(period.startDate)} – ${formatDate(period.endDate)}`}
      icon={<CalendarLtr20Regular />}
      busy={action.busy !== null}
      dirty={JSON.stringify(form) !== JSON.stringify(initial)}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          {period.datesOverridden ? (
            <Button variant="outline" onClick={() => void reset()} disabled={action.busy !== null}>
              <ArrowClockwise20Regular aria-hidden="true" />
              {action.isBusy("reset") ? "Resetting…" : "Use calendar rules"}
            </Button>
          ) : null}
          <Button variant="outline" onClick={onClose} disabled={action.busy !== null}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={action.busy !== null}>
            {action.isBusy("save") ? "Saving…" : "Save dates"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <ProfileNotice tone="info">
          Dates set here stay fixed: recalculating the calendar or changing its rules leaves this period alone until you choose Use
          calendar rules.
        </ProfileNotice>
        <FormGrid>
          <FormField label="Cut-off date" required error={shown("cutoff_date")} hint={form.cutoff_date ? formatDay(form.cutoff_date) : undefined}>
            <DateInput value={form.cutoff_date} onValueChange={(value) => setForm((current) => ({ ...current, cutoff_date: value }))} />
          </FormField>
          <FormField label="Payment date" required error={shown("payment_date")} hint={form.payment_date ? formatDay(form.payment_date) : "Up to 15 days after the period ends."}>
            <DateInput value={form.payment_date} onValueChange={(value) => setForm((current) => ({ ...current, payment_date: value }))} />
          </FormField>
          <FormField label="Processing date" error={shown("processing_date")} hint={period.processingDate ? `Company schedule ${formatDate(period.processingDate)}` : "Leave blank to use the company schedule."}>
            <DateInput value={form.processing_date} onValueChange={(value) => setForm((current) => ({ ...current, processing_date: value }))} />
          </FormField>
        </FormGrid>
        <FormField label="Reason" required error={shown("reason")}>
          <Textarea
            value={form.reason}
            maxLength={500}
            rows={3}
            formatting={false}
            placeholder="e.g. Bank holiday announced; pay before Eid"
            onChange={(event) => setForm((current) => ({ ...current, reason: event.target.value }))}
          />
        </FormField>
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
  const [editingPeriod, setEditingPeriod] = React.useState<PayrollPeriod | null>(null)
  const canEditPeriod = (period: PayrollPeriod) =>
    canWrite && calendar.status !== "CLOSED" && (period.status === "SCHEDULED" || period.status === "OPEN")

  const act = async (key: string, run: (token: string) => Promise<unknown>, success: string, confirm?: string) => {
    if (confirm && !(await fluentConfirm(confirm, { title: "Please confirm", confirmLabel: "Continue" }))) return
    const result = await action.run(key, run, { success })
    if (result !== undefined) onChanged()
  }

  if (editingPeriod)
    return (
      <PeriodDatesEditor
        calendar={calendar}
        period={editingPeriod}
        onClose={() => setEditingPeriod(null)}
        onSaved={() => {
          setEditingPeriod(null)
          void periods.reload()
        }}
      />
    )

  const recalculate = async () => {
    const result = await action.run(
      "recalculate",
      (token) => payrollSetupApi.recalculateCalendarDates(token, calendar.id, calendar.version),
      { success: "Dates recalculated" },
    )
    if (result) {
      void periods.reload()
      onChanged()
    }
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
              <Button variant="outline" onClick={() => void recalculate()}>
                <ArrowClockwise20Regular aria-hidden="true" />
                {action.isBusy("recalculate") ? "Recalculating…" : "Recalculate dates"}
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
            { label: "Frequency", value: `${calendar.frequency[0]}${calendar.frequency.slice(1).toLowerCase()}` },
            { label: "Payment day", value: calendar.paymentDay },
            { label: "Cutoff day", value: calendar.cutoffDay },
            { label: "Pay and cutoff source", value: calendar.inheritCompanyDays ? "General Settings" : "Calendar" },
            { label: "Default", value: calendar.isDefault ? "Yes" : "No" },
            {
              label: "Weekend or holiday",
              value: NON_WORKING_DAY_OPTIONS.find((option) => option.value === calendar.nonWorkingDayRule)?.label ?? "—",
            },
            {
              label: "Month rules",
              value: calendar.monthRules?.length
                ? calendar.monthRules
                    .map((rule) => `${MONTHS[rule.month - 1].slice(0, 3)}: pay ${rule.payment_day}, cut-off ${rule.cutoff_day}`)
                    .join(" · ")
                : "None",
            },
          ]}
        />
        <StepSection
          title="Periods"
          description={
            canWrite
              ? "Generated from the calendar's days and rules. Select a scheduled or open period to set its dates by hand. After adding or confirming holidays (e.g. Eid, Easter), choose Recalculate dates."
              : "Generated from the calendar's days and rules. Payroll runs use these periods."
          }
        >
          {periods.error ? (
            <ProfileErrorState message={periods.error} onRetry={() => void periods.reload()} />
          ) : !periods.data ? (
            <ProfileLoadingState label="Loading periods…" />
          ) : (
            <SetupTable
              ariaLabel="Payroll periods"
              rows={periods.data}
              rowKey={(row) => row.id}
              onRowClick={setEditingPeriod}
              canClickRow={canEditPeriod}
              columns={[
                {
                  key: "code",
                  header: "Period",
                  cell: (row) => (
                    <div className="min-w-0">
                      <div className="font-medium">{row.name}</div>
                      {row.datesOverridden ? <div className="text-xs text-muted-foreground">Dates set by HR</div> : null}
                    </div>
                  ),
                },
                { key: "range", header: "Dates", cell: (row) => `${formatDate(row.startDate)} – ${formatDate(row.endDate)}` },
                {
                  key: "cutoff",
                  header: "Cut-off",
                  cell: (row) => (
                    <PeriodDateCell date={row.cutoffDate} adjustments={(row.dateAdjustments ?? []).filter((item) => item.field === "CUTOFF")} />
                  ),
                },
                {
                  key: "payment",
                  header: "Payment",
                  cell: (row) => (
                    <PeriodDateCell date={row.paymentDate} adjustments={(row.dateAdjustments ?? []).filter((item) => item.field === "PAYMENT")} />
                  ),
                },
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
  const defaults = useSetupData(payrollSetupApi.getSettings)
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
      description="Assign employees to an active monthly, weekly or fortnightly calendar. Configure approved statutory rules before opening weekly or fortnightly payroll."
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
            className: "min-w-40",
            cell: (row) => (
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="min-w-0 font-medium">{row.name}</span>
                  {row.isDefault ? <span className="text-xs text-muted-foreground">Default</span> : null}
                </div>
                <div className="text-xs text-muted-foreground">{row.code}</div>
              </div>
            ),
          },
          { key: "range", header: "Covers", className: "min-w-36", cell: (row) => <><span className="whitespace-nowrap">{formatDate(row.startDate)}</span>{" – "}<span className="whitespace-nowrap">{formatDate(row.endDate)}</span></> },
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
        defaults={defaults.data?.settings ?? null}
        frequencies={defaults.data?.options?.calendar_frequencies ?? ["MONTHLY"]}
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
