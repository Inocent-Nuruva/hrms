"use client"

import { useMemo, useState, type FormEvent } from "react"
import { Add16Regular, CalendarAdd20Regular, Warning16Regular, Warning20Regular } from "@fluentui/react-icons"

import { ATTENDANCE_TABLE_PROPS, AttendanceListError } from "@/components/dashboard/attendance-ops-ui"
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell"
import { PageShellToolbar } from "@/components/dashboard/page-shell-toolbar"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { Input } from "@/components/ui/input"
import { ResizableTable, type Column } from "@/components/ui/resizable-table"
import { ServerSearchSelect, searchLocalOptions } from "@/components/ui/server-search-select"
import { useAdminResource } from "@/hooks/use-admin-resource"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { adminRequest } from "@/lib/admin-api"
import { addDays, companyPeriod, dateToday } from "@/lib/company-time"
import { hasPermission } from "@/lib/dashboard-permissions"
import { readStoredSessionTokens } from "@/lib/session-client"

type Kind = "SHIFT" | "ON_CALL" | "STANDBY"
type Assignment = {
  id: number; employee_id: number; employee_name: string; date: string; kind: Kind
  shift_name: string | null; start_time: string | null; end_time: string | null; reason: string
}
type Option = { id: number; name: string }
type Options = { employees: Option[]; shifts: Option[]; timezone: string }
type Issue = {
  employee_id: number; employee_name: string; attendance_date: string; rule_id: number; reason: string
  measured_minutes: number; limit_minutes: number; block_period: boolean
}

const root = "/api/attendance/working-time"
const control = "h-9 rounded-md border bg-background px-3 text-sm"
const kinds: Record<Kind, string> = { SHIFT: "Extra shift", ON_CALL: "On call", STANDBY: "Standby" }
const limits: Record<string, string> = {
  DAILY_WORK_MINUTES: "Work in one day",
  WEEKLY_WORK_MINUTES: "Work in one week",
  SHIFT_REST_MINUTES: "Rest between shifts",
  WEEKLY_REST_MINUTES: "Rest in one week",
  CONSECUTIVE_WORK_DAYS: "Work days in a row",
  DAILY_AVAILABILITY_MINUTES: "On-call or standby in one day",
}
function amountOf(issue: Issue, amount: number) {
  if (issue.reason === "CONSECUTIVE_WORK_DAYS") return `${amount} ${amount === 1 ? "day" : "days"}`
  const hours = Math.floor(amount / 60)
  const minutes = amount % 60
  return [hours || !minutes ? `${hours}h` : "", minutes ? `${minutes}m` : ""].filter(Boolean).join(" ")
}
const optionValue = (option: Option) => String(option.id)
const optionLabel = (option: Option) => option.name

export function ExtraShiftsView() {
  const { permissionLabels, ready } = useDashboardActor()
  const canRead = ready && hasPermission(permissionLabels, "shift_schedules:read")
  const canAssign = ready && hasPermission(permissionLabels, "shift_schedules:create")
  const canRemove = hasPermission(permissionLabels, "shift_schedules:delete")
  const [from, setFrom] = useState(dateToday)
  const [through, setThrough] = useState(() => addDays(dateToday(), 30))
  const range = new URLSearchParams({ from, through }).toString()
  const validRange = Boolean(from && through && from <= through && through <= addDays(from, 62))
  const list = useAdminResource<Assignment[]>(canRead && validRange ? `${root}/day-assignments?${range}` : null, "Could not load extra shifts.")
  const options = useAdminResource<Options>(canAssign ? `${root}/options` : null, "Could not load employees and shifts.")
  const [limitsOpen, setLimitsOpen] = useState(false)
  const issues = useAdminResource<Issue[]>(limitsOpen && canRead && validRange ? `${root}/issues?${range}` : null, "Could not check working-time limits.")
  const [open, setOpen] = useState(false)
  const [employee, setEmployee] = useState("")
  const [kind, setKind] = useState<Kind>("SHIFT")
  const [shift, setShift] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [saveError, setSaveError] = useState("")
  const employees = useMemo(() => options.data?.employees ?? [], [options.data])
  const shifts = useMemo(() => options.data?.shifts ?? [], [options.data])
  const searchEmployees = useMemo(() => searchLocalOptions(employees, optionLabel), [employees])
  const searchShifts = useMemo(() => searchLocalOptions(shifts, optionLabel), [shifts])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!options.data || !employee || (kind === "SHIFT" && !shift)) return
    const form = new FormData(event.currentTarget)
    const date = String(form.get("date"))
    setBusy(true)
    setSaveError("")
    try {
      await adminRequest(`${root}/day-assignments`, {
        token: readStoredSessionTokens().accessToken ?? undefined,
        method: "POST",
        body: {
          employee_id: Number(employee), date, kind, reason: form.get("reason"),
          ...(kind === "SHIFT"
            ? { shift_id: Number(shift) }
            : companyPeriod(date, String(form.get("start")), String(form.get("end")), options.data.timezone)),
        },
      })
      setOpen(false)
      if (date < from) setFrom(date)
      else if (date > through) setThrough(date)
      else await list.refresh()
    } catch (problem) {
      setSaveError(problem instanceof Error ? problem.message : "Could not save this assignment.")
    } finally {
      setBusy(false)
    }
  }

  async function remove(row: Assignment) {
    const confirmed = await fluentConfirm(`${row.employee_name}, ${row.date}. Their normal schedule stays the same.`, {
      title: `Remove this ${kinds[row.kind].toLowerCase()}?`,
      confirmLabel: "Remove",
    })
    if (!confirmed) return
    setBusy(true)
    setError("")
    try {
      await adminRequest(`${root}/employees/${row.employee_id}/day-assignments/${row.id}`, {
        token: readStoredSessionTokens().accessToken ?? undefined, method: "DELETE",
      })
      await list.refresh()
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not remove this assignment.")
    } finally {
      setBusy(false)
    }
  }

  const columns: Column<Assignment>[] = [
    { key: "employee_name", label: "Employee", defaultWidth: 200 },
    { key: "date", label: "Date", defaultWidth: 120 },
    { key: "kind", label: "Type", defaultWidth: 120, render: (row) => kinds[row.kind] },
    { key: "start_time", label: "Hours", defaultWidth: 220, render: (row) => `${row.shift_name ? `${row.shift_name} · ` : ""}${row.start_time ?? "—"} to ${row.end_time ?? "—"}` },
    { key: "reason", label: "Reason", defaultWidth: 240 },
    ...(canRemove ? [{
      key: "id", label: "Action", defaultWidth: 110, sortable: false,
      render: (row: Assignment) => <Button size="sm" variant="ghost" disabled={busy} onClick={() => void remove(row)}>Remove</Button>,
    }] : []),
  ]

  return <PageShell spacing="tight-top">
    <PageShellHeader
      dense
      icon={CalendarAdd20Regular}
      title="Extra shifts & on-call"
      description="Single days added on top of a person's normal schedule."
      actions={canAssign ? <Button size="sm" disabled={!options.data} onClick={() => {
        setEmployee(""); setShift(""); setKind("SHIFT"); setSaveError(""); setOpen(true)
      }}><Add16Regular />Add</Button> : undefined}
    />
    <PageShellToolbar
      view={<div className="flex items-center gap-2 text-sm">
        <Input type="date" aria-label="From" value={from} onChange={(event) => setFrom(event.target.value)} />
        <span>to</span>
        <Input type="date" aria-label="To" min={from} value={through} onChange={(event) => setThrough(event.target.value)} />
      </div>}
      summary={list.data ? `${list.data.length} ${list.data.length === 1 ? "entry" : "entries"}` : null}
      actions={canRead ? [{ id: "limits", label: "Check working-time limits", icon: <Warning16Regular />, onClick: () => setLimitsOpen(true), disabled: !validRange, showFrom: "medium" }] : []}
      onRefresh={() => void list.refresh()}
      refreshing={list.loading}
    />
    <AttendanceListError>{error || list.error || options.error || (validRange ? "" : "Choose a range of up to 62 days.")}</AttendanceListError>
    <PageShellBody flush>
      <ResizableTable
        {...ATTENDANCE_TABLE_PROPS}
        title="Extra shifts and on-call"
        data={list.data ?? []}
        columns={columns}
        getRowId={(row) => String(row.id)}
        itemsPerPage={20}
        loading={list.loading && !list.data}
        storageKey="attendance-extra-shifts"
        emptyContent={<p className="py-8 text-center text-sm text-muted-foreground">{ready && !canRead ? "You can add entries but not list them." : "Nothing added in these dates."}</p>}
      />
    </PageShellBody>

    {open && <AppDrawer
      open
      onOpenChange={setOpen}
      size="sm"
      busy={busy}
      icon={<CalendarAdd20Regular />}
      title="Add an extra shift or on-call time"
      footer={<Button type="submit" form="extra-shift" disabled={busy || !employee || (kind === "SHIFT" && !shift)}>{busy ? "Saving…" : "Save"}</Button>}
    >
      <form id="extra-shift" className="grid gap-4 text-sm" onSubmit={(event) => void save(event)}>
        {saveError && <p role="alert" className="text-destructive">{saveError}</p>}
        <ServerSearchSelect<Option> label="Employee" required minChars={0} debounceMs={0} placeholder="Select an employee"
          value={employee} onChange={(value) => setEmployee(value)}
          selectedOption={employees.find((option) => optionValue(option) === employee) ?? null}
          search={searchEmployees} getOptionValue={optionValue} getOptionLabel={optionLabel} />
        <label className="grid gap-1">Date<Input type="date" name="date" required min={dateToday(options.data?.timezone)} /></label>
        <label className="grid gap-1">Type<select className={control} value={kind} onChange={(event) => setKind(event.target.value as Kind)}>
          {Object.entries(kinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        {kind === "SHIFT"
          ? <ServerSearchSelect<Option> label="Shift" required minChars={0} debounceMs={0} placeholder="Select a shift"
            value={shift} onChange={(value) => setShift(value)}
            selectedOption={shifts.find((option) => optionValue(option) === shift) ?? null}
            search={searchShifts} getOptionValue={optionValue} getOptionLabel={optionLabel} />
          : <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1">Starts<Input type="time" name="start" required /></label>
            <label className="grid gap-1">Ends<Input type="time" name="end" required /></label>
            <p className="col-span-2 text-muted-foreground">An end at or before the start means the next day.</p>
          </div>}
        <label className="grid gap-1">Reason<Input name="reason" maxLength={500} required /></label>
      </form>
    </AppDrawer>}

    {limitsOpen && <AppDrawer open onOpenChange={setLimitsOpen} size="md" icon={<Warning20Regular />} title="Working-time limits"
      description={`Planned days from ${from} to ${through}`}>
      {issues.error && <p role="alert" className="text-sm text-destructive">{issues.error}</p>}
      {issues.loading && <p role="status" className="text-sm text-muted-foreground">Checking…</p>}
      {issues.data && !issues.data.length && <p className="text-sm text-muted-foreground">No plan in these dates breaks a limit.</p>}
      <ul className="divide-y text-sm">{issues.data?.map((issue) => <li key={`${issue.employee_id}-${issue.attendance_date}-${issue.rule_id}-${issue.reason}`} className="py-2">
        <p className="font-medium">{issue.employee_name} · {issue.attendance_date}</p>
        <p>{limits[issue.reason] ?? issue.reason}: {amountOf(issue, issue.measured_minutes)} planned, limit {amountOf(issue, issue.limit_minutes)}</p>
        {issue.block_period && <p className="text-muted-foreground">The month cannot close until this is fixed.</p>}
      </li>)}</ul>
    </AppDrawer>}
  </PageShell>
}
