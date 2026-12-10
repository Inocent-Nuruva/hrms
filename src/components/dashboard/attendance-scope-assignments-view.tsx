"use client"

import { useEffect, useState, type FormEvent } from "react"
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell"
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
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not duplicate the attendance configuration.")
    } finally {
      setBusy(false)
    }
  }

  const duplicateKind = canCopyTimetable && canCopyPolicy ? copyKind : canCopyTimetable ? "timetable" : "policy"

  return <PageShell>
    <PageShellHeader title="Shift and policy assignments" description="Assign effective-dated shifts and policies to a company, branch, department, group, or employee." />
    <PageShellBody className="space-y-4">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="text-sm">{message}</p>}
      {options && (canCopyTimetable || canCopyPolicy) && <details className="rounded border p-3">
        <summary className="cursor-pointer text-sm font-medium">Copy a timetable or policy</summary>
        <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(event) => void duplicate(event)}>
          {canCopyTimetable && canCopyPolicy && <label className="grid gap-1 text-sm">Type<select className={control} value={copyKind} onChange={(event) => { setCopyKind(event.target.value as "timetable" | "policy"); setCopySource("") }}><option value="timetable">Timetable</option><option value="policy">Policy</option></select></label>}
          <label className="grid gap-1 text-sm">Source<select required className={control} value={copySource} onChange={(event) => setCopySource(event.target.value)}><option value="">Choose source</option>{options[duplicateKind === "timetable" ? "timetables" : "policies"].map((option) => <option value={option.id} key={option.id}>{option.name}</option>)}</select></label>
          <label className="grid gap-1 text-sm">New name<Input required maxLength={100} value={copyName} onChange={(event) => setCopyName(event.target.value)} /></label>
          {duplicateKind === "timetable" && <label className="grid gap-1 text-sm">New code<Input required maxLength={40} value={copyCode} onChange={(event) => setCopyCode(event.target.value)} /></label>}
          <Button type="submit" variant="outline" disabled={busy}>Create copy</Button>
        </form>
      </details>}
      {canCreate && options && <form className="grid gap-3 rounded-md border p-4 sm:grid-cols-2" onSubmit={(event) => void submit(event)}>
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
        {shift && <fieldset className="sm:col-span-2">
          <legend className="mb-1 text-sm">Working days</legend>
          <div className="flex flex-wrap gap-3">{days.map((day, index) => <label key={day} className="flex gap-1 text-sm"><input type="checkbox" checked={workingDays.includes(index)} onChange={(event) => setWorkingDays((current) => event.target.checked ? [...current, index] : current.filter((value) => value !== index))} />{day}</label>)}</div>
        </fieldset>}
        <label className="grid gap-1 text-sm sm:col-span-2">Reason<Input required maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={supersede} onChange={(event) => setSupersede(event.target.checked)} />End the previous open assignment before this start date</label>
        <div><Button type="submit" disabled={busy || (!shift && !policy && !timetable)}>Save assignment</Button></div>
      </form>}
      {assignments.length > 0 && <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead><tr className="border-b"><th className="p-2">Scope</th><th className="p-2">Schedule</th><th className="p-2">Policy</th><th className="p-2">Effective dates</th><th className="p-2">Reason</th></tr></thead>
        <tbody>{assignments.map((row) => <tr key={row.id} className="border-b"><td className="p-2">{row.scope_name || row.scope_type}</td><td className="p-2">{row.shift_name ?? row.timetable_name}</td><td className="p-2">{row.policy_name}</td><td className="p-2">{row.effective_from} to {row.effective_to ?? "open-ended"}</td><td className="p-2">{row.reason}</td></tr>)}</tbody>
      </table></div>}
      {options && !assignments.length && <p className="text-sm text-muted-foreground">No scoped shift or policy assignments yet.</p>}
    </PageShellBody>
  </PageShell>
}
