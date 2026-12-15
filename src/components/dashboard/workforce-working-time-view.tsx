"use client"

import { useEffect, useState, type FormEvent } from "react"
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { adminRequest, listShiftResources } from "@/lib/admin-api"
import { hasPermission } from "@/lib/dashboard-permissions"
import { readStoredSessionTokens } from "@/lib/session-client"

const root = "/api/attendance/working-time"
const limits = [
  { key: "max_daily_minutes", label: "Maximum daily work minutes", min: 1, max: 1440 },
  { key: "max_weekly_minutes", label: "Maximum weekly work minutes", min: 1, max: 10080 },
  { key: "min_shift_rest_minutes", label: "Minimum rest between shifts (minutes)", min: 0, max: 2880 },
  { key: "min_weekly_rest_minutes", label: "Minimum uninterrupted weekly rest (minutes)", min: 0, max: 10080 },
  { key: "max_consecutive_days", label: "Maximum consecutive work days", min: 1, max: 31 },
  { key: "max_daily_availability_minutes", label: "Maximum daily on-call and standby minutes", min: 1, max: 1440 },
] as const
const flags = [
  { key: "on_call_counts_as_work", label: "Count on-call time as work" },
  { key: "standby_counts_as_work", label: "Count standby time as work" },
  { key: "block_period", label: "Block attendance period closing when a configured limit is breached" },
] as const
type Rule = { id: number; effective_on: string } & Record<typeof limits[number]["key"], number | null> & Record<typeof flags[number]["key"], boolean>
type Assignment = { id: number; date: string; kind: "SHIFT" | "ON_CALL" | "STANDBY"; shift_id: number | null; starts_at: string | null; ends_at: string | null; reason: string }
type Issue = { employee_id: number; attendance_date: string; rule_id: number; reason: string; measured_minutes: number; limit_minutes: number; block_period: boolean }
const label = "grid gap-1.5 text-sm font-medium"
const section = "space-y-4 rounded-lg border bg-card p-5"
const token = () => readStoredSessionTokens().accessToken ?? undefined
const readable = (value: string) => value.toLowerCase().replaceAll("_", " ")

export function WorkforceWorkingTimeView() {
  const { permissionLabels, companyWidePermissionLabels } = useDashboardActor()
  const permits = (permission: string) => hasPermission(permissionLabels, permission)
  const canReadRules = permits("attendance_policies:read")
  const canSetRules = hasPermission(companyWidePermissionLabels ?? permissionLabels, "attendance_policies:update")
  const canReadSchedule = permits("shift_schedules:read")
  const canAssign = permits("shift_schedules:create")
  const canReadShifts = permits("shifts:read")
  const canDelete = permits("shift_schedules:delete")
  const [rules, setRules] = useState<Rule[]>([])
  const [shifts, setShifts] = useState<{ id: string; name: string }[]>([])
  const [kind, setKind] = useState<Assignment["kind"]>("SHIFT")
  const [lookup, setLookup] = useState<{ employee: string; from: string; through: string }>()
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [issues, setIssues] = useState<Issue[]>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")

  useEffect(() => {
    const controller = new AbortController()
    const auth = token()
    if (!auth) return
    if (canReadRules) void adminRequest<Rule[]>(`${root}/rules`, { token: auth, signal: controller.signal, cacheTtlMs: 0 })
      .then((rows) => { if (!controller.signal.aborted) setRules(rows) })
      .catch((failure: unknown) => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Could not load working-time rules.") })
    if (canAssign && canReadShifts) void listShiftResources(auth, "shifts", { limit: 100 })
      .then(({ rows }) => { if (!controller.signal.aborted) setShifts(rows.filter((row) => row.id && row.name).map((row) => ({ id: String(row.id), name: String(row.name) }))) })
      .catch((failure: unknown) => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Could not load shifts.") })
    return () => controller.abort()
  }, [canAssign, canReadRules, canReadShifts])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError("")
    setMessage("")
    try { await action() }
    catch (failure) { setError(failure instanceof Error ? failure.message : "The operation could not be completed.") }
    finally { setBusy(false) }
  }

  function saveRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const body: Record<string, string | boolean | number> = { effective_on: String(form.get("effective_on")) }
    for (const { key } of limits) if (form.get(key)) body[key] = Number(form.get(key))
    for (const { key } of flags) body[key] = form.has(key)
    void run(async () => {
      const saved = await adminRequest<Rule>(`${root}/rules`, { token: token(), method: "POST", body })
      setRules((previous) => [saved, ...previous].sort((a, b) => b.effective_on.localeCompare(a.effective_on) || b.id - a.id))
      setMessage("Working-time rule saved.")
    })
  }

  async function loadAssignments(selection: NonNullable<typeof lookup>) {
    const query = new URLSearchParams({ from: selection.from, through: selection.through })
    const result = await adminRequest<Assignment[]>(`${root}/employees/${selection.employee}/day-assignments?${query}`, { token: token(), cacheTtlMs: 0 })
    setLookup(selection)
    setAssignments(result)
  }

  function addAssignment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const employee = String(form.get("employee_id"))
    const date = String(form.get("date"))
    const body = { employee_id: Number(employee), date, kind, reason: form.get("reason"),
      ...(kind === "SHIFT" ? { shift_id: Number(form.get("shift_id")) } : { starts_at: form.get("starts_at"), ends_at: form.get("ends_at") }) }
    void run(async () => {
      await adminRequest(`${root}/day-assignments`, { token: token(), method: "POST", body })
      if (canReadSchedule) await loadAssignments({ employee, from: date, through: date })
      setMessage("Assignment saved.")
    })
  }

  return <PageShell>
    <PageShellHeader title="Working Time" description="Manage working-time limits, additional shifts, and employee availability." />
    <PageShellBody className="space-y-5">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="text-sm">{message}</p>}
      {canReadRules && <section className={section}>
        <h2 className="font-semibold">Company working-time rules</h2>
        {canSetRules && <form onSubmit={saveRule} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className={label}>Effective date<Input type="date" name="effective_on" required /></label>
            {limits.map(({ key, label: title, min, max }) => <label key={key} className={label}>{title}<Input type="number" name={key} min={min} max={max} placeholder="No limit" /></label>)}
          </div>
          {flags.map(({ key, label: title }) => <label className="flex items-center gap-2 text-sm" key={key}><input type="checkbox" name={key} />{title}</label>)}
          <Button type="submit" disabled={busy}>Save working-time rule</Button>
        </form>}
        <div className="divide-y">{rules.map((rule) => <div className="py-2 text-sm" key={rule.id}>
          <span className="font-medium">Effective {rule.effective_on}</span>
          <p className="text-muted-foreground">{[...limits.filter(({ key }) => rule[key] !== null).map(({ key, label: title }) => `${title} ${rule[key]}`),
            ...flags.filter(({ key }) => rule[key]).map(({ label: title }) => title)].join(" · ") || "No limits configured"}</p>
        </div>)}</div>
        {!rules.length && <p className="text-sm text-muted-foreground">No working-time rules configured.</p>}
      </section>}
      {canAssign && <section className={section}>
        <h2 className="font-semibold">Assign an additional shift or availability</h2>
        <form onSubmit={addAssignment} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className={label}>Employee ID<Input type="number" name="employee_id" min={1} required /></label>
          <label className={label}>Work date<Input type="date" name="date" required /></label>
          <label className={label}>Assignment type<select className="h-9 rounded-md border bg-background px-3" value={kind} onChange={(event) => setKind(event.target.value as Assignment["kind"])}>
            <option value="SHIFT">Additional shift</option><option value="ON_CALL">On call</option><option value="STANDBY">Standby</option>
          </select></label>
          {kind === "SHIFT" ? <label className={label}>Shift ID<Input type="number" name="shift_id" min={1} list="workforce-shifts" required />
            <datalist id="workforce-shifts">{shifts.map((shift) => <option key={shift.id} value={shift.id}>{shift.name}</option>)}</datalist>
          </label> : <>
            <label className={label}>Starts at with timezone offset<Input name="starts_at" placeholder="2026-12-15T18:00:00+03:00" required /></label>
            <label className={label}>Ends at with timezone offset<Input name="ends_at" placeholder="2026-12-15T21:00:00+03:00" required /></label>
          </>}
          <label className={label}>Reason<Input name="reason" maxLength={500} required /></label>
          <div className="flex items-end"><Button type="submit" disabled={busy}>Save assignment</Button></div>
        </form>
      </section>}
      {canReadSchedule && <section className={section}>
        <h2 className="font-semibold">Employee day assignments</h2>
        <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
          event.preventDefault(); const form = new FormData(event.currentTarget)
          void run(() => loadAssignments({ employee: String(form.get("employee")), from: String(form.get("from")), through: String(form.get("through")) }))
        }}>
          <label className={label}>Employee ID<Input type="number" name="employee" min={1} required /></label>
          <label className={label}>From<Input type="date" name="from" required /></label>
          <label className={label}>Through<Input type="date" name="through" required /></label>
          <Button type="submit" disabled={busy}>Find assignments</Button>
        </form>
        {lookup && <ul className="divide-y border-t">{assignments.map((assignment) => <li key={assignment.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
          <span>{assignment.date} · <span className="capitalize">{readable(assignment.kind)}</span> · {shifts.find((shift) => shift.id === String(assignment.shift_id))?.name ?? assignment.shift_id ?? `${assignment.starts_at} to ${assignment.ends_at}`} · {assignment.reason}</span>
          {canDelete && <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void run(async () => {
            await adminRequest(`${root}/employees/${lookup.employee}/day-assignments/${assignment.id}`, { token: token(), method: "DELETE" })
            await loadAssignments(lookup)
          })}>Remove</Button>}
        </li>)}</ul>}
        {lookup && !assignments.length && <p className="text-sm text-muted-foreground">No assignments for employee {lookup.employee} in this range.</p>}
      </section>}
      {canReadSchedule && <section className={section}>
        <h2 className="font-semibold">Working-time exceptions</h2>
        <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
          event.preventDefault(); const form = new FormData(event.currentTarget)
          const query = new URLSearchParams({ from: String(form.get("from")), through: String(form.get("through")) })
          void run(async () => setIssues(await adminRequest<Issue[]>(`${root}/issues?${query}`, { token: token(), cacheTtlMs: 0 })))
        }}>
          <label className={label}>From<Input type="date" name="from" required /></label>
          <label className={label}>Through<Input type="date" name="through" required /></label>
          <Button type="submit" disabled={busy}>Check planned working time</Button>
        </form>
        {issues && <ul className="divide-y border-t">{issues.map((issue) => <li key={`${issue.employee_id}-${issue.attendance_date}-${issue.rule_id}-${issue.reason}`} className="py-2 text-sm">
          {issue.attendance_date} · Employee {issue.employee_id} · <span className="capitalize">{readable(issue.reason)}</span> · {issue.measured_minutes} observed, {issue.limit_minutes} limit{issue.block_period ? " · Blocks closing" : ""}
        </li>)}</ul>}
        {issues && !issues.length && <p className="text-sm text-muted-foreground">No configured limits exceeded in the available plans.</p>}
      </section>}
    </PageShellBody>
  </PageShell>
}
