"use client"

import { useEffect, useState, type FormEvent } from "react"
import { Add16Regular, Copy16Regular, Copy20Regular, PeopleTeam20Regular } from "@fluentui/react-icons"
import { ATTENDANCE_TABLE_PROPS, AttendanceListError } from "@/components/dashboard/attendance-ops-ui"
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell"
import { PageShellToolbar } from "@/components/dashboard/page-shell-toolbar"
import { AppDrawer } from "@/components/ui/app-drawer"
import { ResizableTable, type Column } from "@/components/ui/resizable-table"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ServerSearchSelect, searchLocalOptions } from "@/components/ui/server-search-select"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { adminRequest } from "@/lib/admin-api"
import { hasPermission } from "@/lib/dashboard-permissions"
import { readStoredSessionTokens } from "@/lib/session-client"

type Scope = "COMPANY" | "BRANCH" | "DEPARTMENT" | "GROUP" | "EMPLOYEE"
type Option = { id: number; name: string }
type Options = Record<Exclude<Scope, "COMPANY"> | "shifts" | "policies" | "timetables", Option[]> & {
  /** False when this person may assign only the employees they manage. */
  company_wide?: boolean
}
type Origin = "SCOPED" | "SHIFT_ASSIGNMENT" | "EMPLOYEE_TIMETABLE"
type Assignment = { id: number; origin: Origin; scope_type: Scope; scope_name: string; shift_name: string | null; timetable_name: string | null; policy_name: string | null; effective_from: string; effective_to: string | null; reason: string }
type Conflict = { origin: Origin; preferred_id: number; overlapping_id: number; employee_name: string; shared_dates: string }
type OverrideConflict = {
  preferred_origin: string; preferred_source_id: number; overlapping_origin: string; overlapping_source_id: number;
  employee_name: string; shared_dates: string;
}
type Membership = { id: string; employee_id: number; name: string; effective_from: string; effective_to: string | null }

const scopes: Record<Scope, string> = {
  EMPLOYEE: "One employee",
  GROUP: "A group",
  DEPARTMENT: "A department",
  BRANCH: "A branch",
  COMPANY: "The whole company",
}
type ScheduleChoice = { value: string; label: string; kind: string }
const path = "/api/attendance/assignments"
const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const control = "h-9 rounded-md border bg-background px-3 text-sm"

const columns: Column<Assignment>[] = [
  { key: "scope_name", label: "Who", defaultWidth: 200, render: (row) => <div className="min-w-0"><p className="truncate">{row.scope_name || scopes[row.scope_type]}</p>{row.scope_type !== "COMPANY" && <p className="text-xs text-muted-foreground">{scopes[row.scope_type].replace(/^(One|A) /, "").replace(/^./, (letter) => letter.toUpperCase())}</p>}</div> },
  { key: "shift_name", label: "Schedule", defaultWidth: 180, render: (row) => row.shift_name ?? row.timetable_name ?? "—" },
  { key: "policy_name", label: "Policy", defaultWidth: 180, render: (row) => row.policy_name ?? "—" },
  { key: "effective_from", label: "Effective dates", defaultWidth: 200, render: (row) => `${row.effective_from} to ${row.effective_to ?? "open-ended"}` },
  { key: "reason", label: "Reason", defaultWidth: 240 },
]

export function AttendanceScopeAssignmentsView() {
  const actor = useDashboardActor()
  const canCreate = hasPermission(actor.permissionLabels, "shift_assignments:create")
  const canUpdate = hasPermission(actor.permissionLabels, "shift_assignments:update")
  const canUpdateWorkSchedule = hasPermission(actor.permissionLabels, "employee_timetables:update")
  const canReadOverrides = hasPermission(actor.permissionLabels, "shift_schedules:read")
  const canCopyPolicy = hasPermission(actor.permissionLabels, { permissions: ["attendance_policies:read", "attendance_policies:create"], mode: "all" })
  const canCopyTimetable = hasPermission(actor.permissionLabels, { permissions: ["timetables:read", "timetables:create"], mode: "all" })
  const [options, setOptions] = useState<Options>()
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [conflicts, setConflicts] = useState<Conflict[]>([])
  const [overrideConflicts, setOverrideConflicts] = useState<OverrideConflict[]>([])
  const [loadingOverrides, setLoadingOverrides] = useState(false)
  const [scope, setScope] = useState<Scope>("EMPLOYEE")
  const [scopeId, setScopeId] = useState("")
  /** "timetable:4" or "shift:7"; one picker covers both. */
  const [schedule, setSchedule] = useState("")
  const [policy, setPolicy] = useState("")
  const [workingDays, setWorkingDays] = useState([1, 2, 3, 4, 5])
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const [reason, setReason] = useState("")
  const [supersede, setSupersede] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const [copyKind, setCopyKind] = useState<"policy" | "timetable">("timetable")
  const [copySource, setCopySource] = useState("")
  const [copyName, setCopyName] = useState("")
  const [copyCode, setCopyCode] = useState("")
  const [drawer, setDrawer] = useState<"assign" | "copy" | "groups" | "conflicts" | "reconcile" | null>(null)
  const [reconciling, setReconciling] = useState<Assignment>()
  const [action, setAction] = useState<"END" | "DEACTIVATE">("END")
  const [lastDay, setLastDay] = useState("")
  const [reconciliationReason, setReconciliationReason] = useState("")
  const [refreshing, setRefreshing] = useState(false)
  const [group, setGroup] = useState("")
  const [groupName, setGroupName] = useState("")
  const [groupEmployee, setGroupEmployee] = useState("")
  const [groupFrom, setGroupFrom] = useState("")
  const [groupTo, setGroupTo] = useState("")
  const [memberships, setMemberships] = useState<Membership[]>([])
  const [endMembership, setEndMembership] = useState<Membership>()
  const [endOn, setEndOn] = useState("")
  const [scheduleKind, scheduleId] = schedule.split(":")
  const scheduleChoices: ScheduleChoice[] = options ? [
    ...options.timetables.map(({ id, name }) => ({ value: `timetable:${id}`, label: name, kind: "Work schedule" })),
    ...options.shifts.map(({ id, name }) => ({ value: `shift:${id}`, label: name, kind: "Shift" })),
  ] : []
  const companyWide = options?.company_wide !== false

  function openDrawer(next: "assign" | "copy" | "groups" | "conflicts" | "reconcile") {
    setError("")
    setMessage("")
    setDrawer(next)
    if (next === "conflicts" && canReadOverrides) {
      setOverrideConflicts([])
      setLoadingOverrides(true)
      void adminRequest<OverrideConflict[]>(`${path}/override-conflicts`, {
        token: readStoredSessionTokens().accessToken ?? undefined,
        cacheTtlMs: 0,
      }).then(setOverrideConflicts).catch((problem: unknown) => {
        setError(problem instanceof Error ? problem.message : "Could not load schedule override overlaps.")
      }).finally(() => setLoadingOverrides(false))
    }
  }

  async function refresh() {
    setError("")
    setRefreshing(true)
    try {
      const request = { token: readStoredSessionTokens().accessToken ?? undefined, cacheTtlMs: 0 }
      const [rows, overlapping] = await Promise.all([
        adminRequest<Assignment[]>(path, request),
        adminRequest<Conflict[]>(`${path}/conflicts`, request),
      ])
      setAssignments(rows)
      setConflicts(overlapping)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not load assignments.")
    } finally {
      setRefreshing(false)
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    const request = { token: readStoredSessionTokens().accessToken ?? undefined, signal: controller.signal }
    void Promise.all([adminRequest<Options>(`${path}/options`, request), adminRequest<Assignment[]>(path, request), adminRequest<Conflict[]>(`${path}/conflicts`, request)])
      .then(([choices, rows, overlapping]) => { setOptions(choices); setAssignments(rows); setConflicts(overlapping) })
      .catch((problem: unknown) => {
        if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : "Could not load assignments.")
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!group || drawer !== "groups") return
    const controller = new AbortController()
    const token = readStoredSessionTokens().accessToken ?? undefined
    void adminRequest<Membership[]>(`${path}/groups/${group}/memberships`, { token, signal: controller.signal, cacheTtlMs: 0 })
      .then(setMemberships)
      .catch((problem: unknown) => {
        if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : "Could not load group memberships.")
      })
    return () => controller.abort()
  }, [drawer, group])

  function canReconcile(row: Assignment) {
    return row.origin === "EMPLOYEE_TIMETABLE" ? canUpdateWorkSchedule : canUpdate
  }

  function startReconciliation(row: Assignment) {
    setReconciling(row)
    setAction("END")
    setLastDay("")
    setReconciliationReason("")
    openDrawer("reconcile")
  }

  async function reconcile(event: FormEvent) {
    event.preventDefault()
    if (!reconciling) return
    setBusy(true)
    setError("")
    try {
      await adminRequest(`${path}/${reconciling.origin}/${reconciling.id}/reconcile`, {
        token: readStoredSessionTokens().accessToken ?? undefined,
        method: "PATCH",
        body: { action, effective_to: action === "END" ? lastDay : undefined, reason: reconciliationReason },
      })
      setDrawer(null)
      setMessage(action === "END" ? "Assignment end date saved." : "Assignment deactivated.")
      await refresh()
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not update this assignment.")
    } finally {
      setBusy(false)
    }
  }

  async function saveGroup(event: FormEvent, action: "create" | "add" | "end") {
    event.preventDefault()
    setBusy(true)
    setError("")
    const token = readStoredSessionTokens().accessToken ?? undefined
    try {
      if (action === "create") {
        const created = await adminRequest<Option>(`${path}/groups`, { token, method: "POST", body: { name: groupName } })
        setOptions(await adminRequest<Options>(`${path}/options`, { token, cacheTtlMs: 0 }))
        setGroupName("")
        setGroup(String(created.id))
      } else {
        const resource = `${path}/groups/${group}/memberships`
        if (action === "add") {
          await adminRequest(resource, { token, method: "POST", body: { employee_id: Number(groupEmployee), effective_from: groupFrom, effective_to: groupTo || undefined } })
          setGroupEmployee("")
        } else if (endMembership) {
          await adminRequest(`${resource}/${endMembership.id}`, { token, method: "PATCH", body: { effective_to: endOn } })
          setEndMembership(undefined)
        }
        setMemberships(await adminRequest<Membership[]>(resource, { token, cacheTtlMs: 0 }))
      }
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not save the workforce group change.")
    } finally {
      setBusy(false)
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError("")
    setMessage("")
    try {
      const token = readStoredSessionTokens().accessToken ?? undefined
      await adminRequest(path, { token, method: "POST", body: {
        scope_type: scope, scope_id: scopeId ? Number(scopeId) : undefined,
        shift_id: scheduleKind === "shift" ? Number(scheduleId) : undefined, policy_id: policy ? Number(policy) : undefined,
        timetable_id: scheduleKind === "timetable" ? Number(scheduleId) : undefined,
        effective_from: from, effective_to: to || undefined, working_days: workingDays, reason, supersede_open_assignment: supersede,
      } })
      setDrawer(null)
      await refresh()
      setMessage("Assignment saved.")
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not save this attendance assignment.")
    } finally {
      setBusy(false)
    }
  }

  async function duplicate(event: FormEvent) {
    event.preventDefault()
    const token = readStoredSessionTokens().accessToken ?? undefined
    const kind = canCopyTimetable && canCopyPolicy ? copyKind : canCopyTimetable ? "timetable" : "policy"
    const resource = kind === "timetable" ? "schedule-definitions/timetables" : "config/policies"
    setError("")
    setMessage("")
    setBusy(true)
    try {
      const record = await adminRequest<Option>(`/api/attendance/${resource}/${copySource}/duplicate`, { token, method: "POST", body: { name: copyName, ...(kind === "timetable" ? { code: copyCode } : {}) } })
      setOptions(await adminRequest<Options>(`${path}/options`, { token, cacheTtlMs: 0 }))
      if (kind === "timetable") setSchedule(`timetable:${record.id}`); else setPolicy(String(record.id))
      setCopySource("")
      setCopyName("")
      setCopyCode("")
      setMessage(`Created ${record.name}. It is selected in the next new assignment.`)
      setDrawer(null)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not duplicate the attendance configuration.")
    } finally {
      setBusy(false)
    }
  }

  const duplicateKind = canCopyTimetable && canCopyPolicy ? copyKind : canCopyTimetable ? "timetable" : "policy"

  return <PageShell spacing="tight-top">
    <PageShellHeader
      dense
      icon={PeopleTeam20Regular}
      title="Schedule assignments"
      description="Who follows which work schedule or shift, and from when."
      actions={canCreate && options ? <Button size="sm" onClick={() => {
        setScope("EMPLOYEE"); setScopeId(""); setFrom(""); setTo(""); setReason(""); setSupersede(true); openDrawer("assign")
      }}><Add16Regular />New assignment</Button> : undefined}
    />
    <PageShellToolbar
      summary={options ? `${assignments.length} ${assignments.length === 1 ? "assignment" : "assignments"}` : error ? null : "Loading…"}
      actions={options ? [
        ...(companyWide ? [{ id: "groups", label: "Groups", icon: <PeopleTeam20Regular />, onClick: () => openDrawer("groups") }] : []),
        ...(conflicts.length > 0 || canReadOverrides ? [{ id: "conflicts", label: "Review overlaps", icon: <PeopleTeam20Regular />, onClick: () => openDrawer("conflicts") }] : []),
        ...((canCopyTimetable || canCopyPolicy) ? [{ id: "copy", label: "Copy a work schedule or policy", icon: <Copy16Regular />, onClick: () => openDrawer("copy"), showFrom: "medium" as const }] : []),
      ] : []}
      onRefresh={() => void refresh()}
      refreshing={refreshing}
    />
    {!drawer && <AttendanceListError>{error}</AttendanceListError>}
    {message && <p role="status" className="border-b border-border px-4 py-2 text-sm sm:px-6">{message}</p>}
    <PageShellBody flush>
      <ResizableTable
        {...ATTENDANCE_TABLE_PROPS}
        title="Assignments"
        data={assignments}
        columns={[...columns, {
          key: "origin", label: "Action", defaultWidth: 140,
          render: (row) => canReconcile(row) ? <Button variant="ghost" size="sm" onClick={() => startReconciliation(row)}>End assignment</Button> : null,
        }]}
        getRowId={(row) => `${row.origin}:${row.id}`}
        itemsPerPage={20}
        loading={!options && !error}
        storageKey="attendance-scope-assignments"
        emptyContent={<p className="py-8 text-center text-sm text-muted-foreground">No active schedule assignments.</p>}
      />
    </PageShellBody>

    <AppDrawer open={drawer === "conflicts"} onOpenChange={(open) => setDrawer(open ? "conflicts" : null)}
      size="sm" title="Schedule overlaps">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {loadingOverrides && <p role="status" className="text-sm text-muted-foreground">Loading override overlaps…</p>}
      {!loadingOverrides && !error && conflicts.length === 0 && overrideConflicts.length === 0 && <p className="text-sm text-muted-foreground">No overlaps to review.</p>}
      <ul className="divide-y">
        {conflicts.map((item) => {
          const row = assignments.find((entry) => entry.origin === item.origin && entry.id === item.overlapping_id)
          return <li key={`${item.origin}:${item.preferred_id}:${item.overlapping_id}`} className="space-y-2 py-3 text-sm">
            <p className="font-medium">{item.employee_name}</p>
            <p>{item.shared_dates}</p>
            <p>Assignment {item.preferred_id} takes priority over assignment {item.overlapping_id} on those dates.</p>
            {row && canReconcile(row) && <Button size="sm" variant="outline" onClick={() => startReconciliation(row)}>Review assignment {row.id}</Button>}
          </li>
        })}
        {overrideConflicts.map((item) => {
          const preferred = item.preferred_origin === "SHIFT_SCHEDULE" ? "Manual override" : "Published roster"
          const overlapping = item.overlapping_origin === "SHIFT_SCHEDULE" ? "Manual override" : "Published roster"
          return <li key={`${item.preferred_origin}:${item.preferred_source_id}:${item.overlapping_origin}:${item.overlapping_source_id}`} className="space-y-2 py-3 text-sm">
            <p className="font-medium">{item.employee_name}</p>
            <p>{item.shared_dates}</p>
            <p>{preferred} {item.preferred_source_id} takes priority over {overlapping.toLowerCase()} {item.overlapping_source_id}.</p>
          </li>
        })}
      </ul>
    </AppDrawer>

    {reconciling && <AppDrawer open={drawer === "reconcile"} onOpenChange={(open) => setDrawer(open ? "reconcile" : null)}
      size="sm" title="End schedule assignment" busy={busy}
      footer={<Button type="submit" form="reconcile-workforce-assignment" disabled={busy}>Save change</Button>}>
      <form id="reconcile-workforce-assignment" className="grid gap-4" onSubmit={(event) => void reconcile(event)}>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <p className="text-sm">{reconciling.scope_name} · {reconciling.shift_name ?? reconciling.timetable_name ?? reconciling.policy_name}</p>
        <div className="grid gap-1 text-sm">
          <label htmlFor="workforce-reconcile-action">Action</label>
          <select id="workforce-reconcile-action" className={control} value={action} onChange={(event) => setAction(event.target.value as typeof action)}>
            <option value="END">Set the last active date</option>
            <option value="DEACTIVATE">Deactivate the entire assignment</option>
          </select>
        </div>
        {action === "END" && <label className="grid gap-1 text-sm">Last active date<Input type="date" required
          min={reconciling.effective_from} max={reconciling.effective_to ?? undefined}
          value={lastDay} onChange={(event) => setLastDay(event.target.value)} /></label>}
        <label className="grid gap-1 text-sm">Reason<Input required maxLength={1000} value={reconciliationReason} onChange={(event) => setReconciliationReason(event.target.value)} /></label>
      </form>
    </AppDrawer>}

    {options && <AppDrawer open={drawer === "groups"} onOpenChange={(open) => setDrawer(open ? "groups" : null)}
      size="sm" busy={busy} title="Groups" icon={<PeopleTeam20Regular />}>
      <div className="grid gap-4">
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {canCreate && <form className="flex items-end gap-2" onSubmit={(event) => void saveGroup(event, "create")}>
          <label className="grid flex-1 gap-1 text-sm">New group name<Input required maxLength={160} value={groupName} onChange={(event) => setGroupName(event.target.value)} /></label>
          <Button type="submit" disabled={busy}>Create group</Button>
        </form>}
        <label className="grid gap-1 text-sm">Group<select className={control} value={group} onChange={(event) => {
          setGroup(event.target.value); setMemberships([]); setEndMembership(undefined); setError("")
        }}><option value="">Choose a group</option>{options.GROUP.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        {group && canCreate && <form className="grid gap-3 rounded-md border p-3" onSubmit={(event) => void saveGroup(event, "add")}>
          <label className="grid gap-1 text-sm">Employee<select className={control} required value={groupEmployee} onChange={(event) => setGroupEmployee(event.target.value)}><option value="">Choose an employee</option>{options.EMPLOYEE.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1 text-sm">From<Input type="date" required value={groupFrom} onChange={(event) => setGroupFrom(event.target.value)} /></label>
            <label className="grid gap-1 text-sm">Through<Input type="date" min={groupFrom} value={groupTo} onChange={(event) => setGroupTo(event.target.value)} /></label>
          </div>
          <Button type="submit" disabled={busy} className="justify-self-start">Add member</Button>
        </form>}
        {group && <ul className="divide-y text-sm">{memberships.map((member) => <li key={member.id} className="flex items-center justify-between gap-3 py-2">
          <div>{member.name}<div className="text-muted-foreground">{member.effective_from} through {member.effective_to ?? "open-ended"}</div></div>
          {canUpdate && <Button variant="ghost" onClick={() => { setEndMembership(member); setEndOn(member.effective_to ?? "") }}>End membership</Button>}
        </li>)}</ul>}
        {endMembership && <form className="flex items-end gap-2" onSubmit={(event) => void saveGroup(event, "end")}>
          <label className="grid flex-1 gap-1 text-sm">Last day for {endMembership.name}<Input type="date" required min={endMembership.effective_from} max={endMembership.effective_to ?? undefined} value={endOn} onChange={(event) => setEndOn(event.target.value)} /></label>
          <Button type="submit" disabled={busy}>Save end date</Button>
        </form>}
      </div>
    </AppDrawer>}

    {options && <AppDrawer
      open={drawer === "copy"}
      onOpenChange={(open) => setDrawer(open ? "copy" : null)}
      size="sm"
      busy={busy}
      icon={<Copy20Regular />}
      title="Copy a work schedule or policy"
      footer={<Button type="submit" form="attendance-copy-form" disabled={busy}>Create copy</Button>}
    >
        <form id="attendance-copy-form" className="grid gap-4" onSubmit={(event) => void duplicate(event)}>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {canCopyTimetable && canCopyPolicy && <label className="grid gap-1 text-sm">Type<select className={control} value={copyKind} onChange={(event) => { setCopyKind(event.target.value as "timetable" | "policy"); setCopySource("") }}><option value="timetable">Work schedule</option><option value="policy">Policy</option></select></label>}
          <label className="grid gap-1 text-sm">Source<select required className={control} value={copySource} onChange={(event) => setCopySource(event.target.value)}><option value="">Choose source</option>{options[duplicateKind === "timetable" ? "timetables" : "policies"].map((option) => <option value={option.id} key={option.id}>{option.name}</option>)}</select></label>
          <label className="grid gap-1 text-sm">New name<Input required maxLength={100} value={copyName} onChange={(event) => setCopyName(event.target.value)} /></label>
          {duplicateKind === "timetable" && <label className="grid gap-1 text-sm">New code<Input required maxLength={40} value={copyCode} onChange={(event) => setCopyCode(event.target.value)} /></label>}
        </form>
    </AppDrawer>}

    {options && <AppDrawer
      open={drawer === "assign"}
      onOpenChange={(open) => setDrawer(open ? "assign" : null)}
      size="sm"
      busy={busy}
      icon={<PeopleTeam20Regular />}
      title="New assignment"
      footer={<Button type="submit" form="attendance-scope-form" disabled={busy || (!schedule && !policy) || (scope !== "COMPANY" && !scopeId)}>Save assignment</Button>}
    >
      <form id="attendance-scope-form" className="grid gap-4" onSubmit={(event) => void submit(event)}>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {companyWide && <label className="grid gap-1 text-sm">Who<select className={control} value={scope} onChange={(event) => { setScope(event.target.value as Scope); setScopeId("") }}>
          {Object.entries(scopes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>}
        {scope !== "COMPANY" && <ServerSearchSelect<Option> key={scope} required minChars={0} debounceMs={0}
          label={scopes[scope].replace(/^(One|A) /, "").replace(/^./, (letter) => letter.toUpperCase())}
          placeholder={`Select ${scopes[scope].replace(/^(One|A) /, "")}`}
          value={scopeId} onChange={(value) => setScopeId(value)}
          selectedOption={options[scope].find((option) => String(option.id) === scopeId) ?? null}
          search={searchLocalOptions(options[scope], (option) => option.name)}
          getOptionValue={(option) => String(option.id)} getOptionLabel={(option) => option.name} />}
        <ServerSearchSelect<ScheduleChoice> label="Work schedule or shift" placeholder="Select a work schedule or shift" minChars={0} debounceMs={0}
          value={schedule} onChange={(value) => setSchedule(value)}
          selectedOption={scheduleChoices.find((choice) => choice.value === schedule) ?? null}
          search={searchLocalOptions(scheduleChoices, (choice) => choice.label)}
          getOptionValue={(choice) => choice.value} getOptionLabel={(choice) => choice.label} getOptionDescription={(choice) => choice.kind} />
        {scheduleKind === "shift" && <fieldset>
          <legend className="mb-1 text-sm">Working days</legend>
          <div className="flex flex-wrap gap-3">{days.map((day, index) => <label key={day} className="flex gap-1 text-sm"><input type="checkbox" checked={workingDays.includes(index)} onChange={(event) => setWorkingDays((current) => event.target.checked ? [...current, index] : current.filter((value) => value !== index))} />{day}</label>)}</div>
        </fieldset>}
        <label className="grid gap-1 text-sm">Effective from<Input type="date" required value={from} onChange={(event) => setFrom(event.target.value)} /></label>
        <label className="grid gap-1 text-sm">Effective to (optional)<Input type="date" min={from} value={to} onChange={(event) => setTo(event.target.value)} /></label>
        <label className="grid gap-1 text-sm">Reason<Input required maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={supersede} onChange={(event) => setSupersede(event.target.checked)} />End the current assignment the day before</label>
        <details className="rounded-md border text-sm">
          <summary className="cursor-pointer px-3 py-2 font-medium">Different attendance policy</summary>
          <label className="grid gap-1 border-t p-3">Attendance policy<select className={control} value={policy} onChange={(event) => setPolicy(event.target.value)}>
            <option value="">Keep the current policy</option>
            {options.policies.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
          </select></label>
        </details>
        <p className="text-sm text-muted-foreground">The most specific assignment applies: employee, then group, department, branch and company. A change to a single day in the calendar comes first.</p>
      </form>
    </AppDrawer>}
  </PageShell>
}
