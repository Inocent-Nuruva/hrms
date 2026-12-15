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
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { adminRequest } from "@/lib/admin-api"
import { hasPermission } from "@/lib/dashboard-permissions"
import { readStoredSessionTokens } from "@/lib/session-client"

type Scope = "COMPANY" | "BRANCH" | "DEPARTMENT" | "GROUP" | "EMPLOYEE"
type Option = { id: number; name: string }
type Options = Record<Exclude<Scope, "COMPANY"> | "shifts" | "policies" | "timetables", Option[]>
type Assignment = { id: number; scope_type: Scope; scope_name: string; shift_name: string | null; timetable_name: string | null; policy_name: string | null; effective_from: string; effective_to: string | null; reason: string }

const scopes: Scope[] = ["COMPANY", "BRANCH", "DEPARTMENT", "GROUP", "EMPLOYEE"]
const path = "/api/attendance/scope-assignments"
const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const control = "h-9 rounded-md border bg-background px-3 text-sm"

const columns: Column<Assignment>[] = [
  { key: "scope_name", label: "Scope", defaultWidth: 180, render: (row) => row.scope_name || row.scope_type },
  { key: "shift_name", label: "Schedule", defaultWidth: 180, render: (row) => row.shift_name ?? row.timetable_name ?? "—" },
  { key: "policy_name", label: "Policy", defaultWidth: 180, render: (row) => row.policy_name ?? "—" },
  { key: "effective_from", label: "Effective dates", defaultWidth: 200, render: (row) => `${row.effective_from} to ${row.effective_to ?? "open-ended"}` },
  { key: "reason", label: "Reason", defaultWidth: 240 },
]

export function AttendanceScopeAssignmentsView() {
  const actor = useDashboardActor()
  const canCreate = hasPermission(actor.permissionLabels, "shift_assignments:create")
  const canCopyPolicy = hasPermission(actor.permissionLabels, { permissions: ["attendance_policies:read", "attendance_policies:create"], mode: "all" })
  const canCopyTimetable = hasPermission(actor.permissionLabels, { permissions: ["timetables:read", "timetables:create"], mode: "all" })
  const [options, setOptions] = useState<Options>()
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [scope, setScope] = useState<Scope>("COMPANY")
  const [scopeId, setScopeId] = useState("")
  const [shift, setShift] = useState("")
  const [timetable, setTimetable] = useState("")
  const [policy, setPolicy] = useState("")
  const [workingDays, setWorkingDays] = useState([1, 2, 3, 4, 5])
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const [reason, setReason] = useState("")
  const [supersede, setSupersede] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const [copyKind, setCopyKind] = useState<"policy" | "timetable">("timetable")
  const [copySource, setCopySource] = useState("")
  const [copyName, setCopyName] = useState("")
  const [copyCode, setCopyCode] = useState("")
  const [drawer, setDrawer] = useState<"assign" | "copy" | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  function openDrawer(next: "assign" | "copy") {
    setError("")
    setMessage("")
    setDrawer(next)
  }

  async function refresh() {
    setError("")
    setRefreshing(true)
    try {
      setAssignments(await adminRequest<Assignment[]>(path, { token: readStoredSessionTokens().accessToken ?? undefined, cacheTtlMs: 0 }))
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not load assignments.")
    } finally {
      setRefreshing(false)
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    const request = { token: readStoredSessionTokens().accessToken ?? undefined, signal: controller.signal }
    void Promise.all([adminRequest<Options>(`${path}/options`, request), adminRequest<Assignment[]>(path, request)])
      .then(([choices, rows]) => { setOptions(choices); setAssignments(rows) })
      .catch((problem: unknown) => {
        if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : "Could not load assignments.")
      })
    return () => controller.abort()
  }, [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError("")
    setMessage("")
    try {
      const token = readStoredSessionTokens().accessToken ?? undefined
      await adminRequest(path, { token, method: "POST", body: {
        scope_type: scope, scope_id: scopeId ? Number(scopeId) : undefined,
        shift_id: shift ? Number(shift) : undefined, policy_id: policy ? Number(policy) : undefined,
        timetable_id: timetable ? Number(timetable) : undefined,
        effective_from: from, effective_to: to || undefined, working_days: workingDays, reason, supersede_open_assignment: supersede,
      } })
      setAssignments(await adminRequest<Assignment[]>(path, { token, cacheTtlMs: 0 }))
      setMessage("Attendance assignment saved.")
      setDrawer(null)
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
      if (kind === "timetable") { setTimetable(String(record.id)); setShift("") } else { setPolicy(String(record.id)) }
      setCopySource("")
      setCopyName("")
      setCopyCode("")
      setMessage(`Created ${record.name}. Assign it with the effective date for the new version.`)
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
      title="Shift and policy assignments"
      description="Assign effective-dated shifts and policies to a company, branch, department, group, or employee."
      actions={canCreate && options ? <Button size="sm" onClick={() => openDrawer("assign")}><Add16Regular />New assignment</Button> : undefined}
    />
    <PageShellToolbar
      summary={options ? `${assignments.length} ${assignments.length === 1 ? "assignment" : "assignments"}` : error ? null : "Loading…"}
      actions={options && (canCopyTimetable || canCopyPolicy)
        ? [{ id: "copy", label: "Copy a timetable or policy", icon: <Copy16Regular />, onClick: () => openDrawer("copy"), showFrom: "medium" }]
        : []}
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
        columns={columns}
        itemsPerPage={20}
        loading={!options && !error}
        storageKey="attendance-scope-assignments"
        emptyContent={<p className="py-8 text-center text-sm text-muted-foreground">No scoped shift or policy assignments yet.</p>}
      />
    </PageShellBody>

    {options && <AppDrawer
      open={drawer === "copy"}
      onOpenChange={(open) => setDrawer(open ? "copy" : null)}
      size="sm"
      busy={busy}
      icon={<Copy20Regular />}
      title="Copy a timetable or policy"
      footer={<Button type="submit" form="attendance-copy-form" disabled={busy}>Create copy</Button>}
    >
        <form id="attendance-copy-form" className="grid gap-4" onSubmit={(event) => void duplicate(event)}>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {canCopyTimetable && canCopyPolicy && <label className="grid gap-1 text-sm">Type<select className={control} value={copyKind} onChange={(event) => { setCopyKind(event.target.value as "timetable" | "policy"); setCopySource("") }}><option value="timetable">Timetable</option><option value="policy">Policy</option></select></label>}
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
      footer={<Button type="submit" form="attendance-scope-form" disabled={busy || (!shift && !policy && !timetable)}>Save assignment</Button>}
    >
      <form id="attendance-scope-form" className="grid gap-4" onSubmit={(event) => void submit(event)}>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <label className="grid gap-1 text-sm">Scope<select className={control} value={scope} onChange={(event) => { setScope(event.target.value as Scope); setScopeId("") }}>
          {scopes.map((value) => <option key={value} value={value}>{value[0] + value.slice(1).toLowerCase()}</option>)}
        </select></label>
        {scope !== "COMPANY" && <label className="grid gap-1 text-sm">Assign to<select className={control} value={scopeId} required onChange={(event) => setScopeId(event.target.value)}>
          <option value="">Select a {scope.toLowerCase()}</option>
          {options[scope].map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
        </select></label>}
        <label className="grid gap-1 text-sm">Shift<select className={control} value={shift} onChange={(event) => { setShift(event.target.value); if (event.target.value) setTimetable("") }}>
          <option value="">Keep the existing shift</option>
          {options.shifts.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
        </select></label>
        <label className="grid gap-1 text-sm">Timetable<select className={control} value={timetable} onChange={(event) => { setTimetable(event.target.value); if (event.target.value) setShift("") }}>
          <option value="">Keep the existing timetable</option>
          {options.timetables.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
        </select></label>
        <label className="grid gap-1 text-sm">Attendance policy<select className={control} value={policy} onChange={(event) => setPolicy(event.target.value)}>
          <option value="">Keep the existing policy</option>
          {options.policies.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
        </select></label>
        <label className="grid gap-1 text-sm">Effective from<Input type="date" required value={from} onChange={(event) => setFrom(event.target.value)} /></label>
        <label className="grid gap-1 text-sm">Effective to<Input type="date" min={from} value={to} onChange={(event) => setTo(event.target.value)} /></label>
        {shift && <fieldset>
          <legend className="mb-1 text-sm">Working days</legend>
          <div className="flex flex-wrap gap-3">{days.map((day, index) => <label key={day} className="flex gap-1 text-sm"><input type="checkbox" checked={workingDays.includes(index)} onChange={(event) => setWorkingDays((current) => event.target.checked ? [...current, index] : current.filter((value) => value !== index))} />{day}</label>)}</div>
        </fieldset>}
        <label className="grid gap-1 text-sm">Reason<Input required maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={supersede} onChange={(event) => setSupersede(event.target.checked)} />End the previous open assignment before this start date</label>
      </form>
    </AppDrawer>}
  </PageShell>
}
