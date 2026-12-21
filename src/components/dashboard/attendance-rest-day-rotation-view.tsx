"use client"

import { useEffect, useState, type FormEvent } from "react"
import { CalendarSync20Regular } from "@fluentui/react-icons"
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { adminRequest } from "@/lib/admin-api"
import { hasPermission } from "@/lib/dashboard-permissions"
import { readStoredSessionTokens } from "@/lib/session-client"

type Scope = { id: number; name: string; type: "COMPANY" | "DEPARTMENT" | "BRANCH" | "GROUP" }
type Allocation = { date: string; employee_id: number }
type Rotation = { id: number; department: string; month: string; minimum_staff: number; assignments: Allocation[] }
type Proposal = { id: number; scope_name: string; month: string; status: "PENDING" | "APPROVED" | "REJECTED" | "PUBLISHED"; can_review: boolean; decision_note: string | null; payload: { assignments: Allocation[] } }
type Staffing = { date: string; working: number; remote: number; officialDuty: number; leave: number; resting: number }
type Preview = { employees: { id: number; name: string; dates: string[] }[]; staff: Staffing[]; assignments: Allocation[] }
const control = "h-9 rounded-md border bg-background px-3 text-sm"
const path = "/api/attendance/rest-day-rotations"
const week = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

export function AttendanceRestDayRotationView() {
  const actor = useDashboardActor()
  const canPublish = hasPermission(actor.permissionLabels, "shift_schedules:update")
  const canReview = hasPermission(actor.permissionLabels, "rest_day_rotations:approve")
  const [scopes, setScopes] = useState<Scope[]>([])
  const [rotations, setRotations] = useState<Rotation[]>([])
  const [proposals, setProposals] = useState<Proposal[]>([])
  const [rejecting, setRejecting] = useState<number | null>(null)
  const [decisionNote, setDecisionNote] = useState("")
  const [scope, setScope] = useState("")
  const [month, setMonth] = useState("")
  const [minimum, setMinimum] = useState("1")
  const [quota, setQuota] = useState("1")
  const [frequency, setFrequency] = useState("1")
  const [weekdays, setWeekdays] = useState([6])
  const [preview, setPreview] = useState<Preview>()
  const [choices, setChoices] = useState<Record<number, string[]>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")

  useEffect(() => {
    const controller = new AbortController()
    const options = { token: readStoredSessionTokens().accessToken ?? undefined, signal: controller.signal }
    void Promise.all([adminRequest<Scope[]>(`${path}/scopes`, options), adminRequest<Rotation[]>(path, options), adminRequest<Proposal[]>(`${path}/proposals`, options)])
      .then(([available, existing, pending]) => { setScopes(available); setRotations(existing); setProposals(pending) })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Could not load rest-day rotations.")
      })
    return () => controller.abort()
  }, [])

  async function refresh(token?: string) {
    const [existing, pending] = await Promise.all([
      adminRequest<Rotation[]>(path, { token, cacheTtlMs: 0 }),
      adminRequest<Proposal[]>(`${path}/proposals`, { token, cacheTtlMs: 0 }),
    ])
    setRotations(existing)
    setProposals(pending)
  }

  async function request(submit: boolean) {
    setBusy(true)
    setError("")
    setMessage("")
    const token = readStoredSessionTokens().accessToken ?? undefined
    const [type, id] = scope.split(":")
    const criteria = {
      scope_type: type, scope_id: id ? Number(id) : undefined, month,
      minimum_staff: Number(minimum), rest_days_per_employee: Number(quota), week_interval: Number(frequency), weekdays,
    }
    try {
      if (submit && preview) {
        const assignments = preview.employees.flatMap((employee) => (choices[employee.id] ?? []).map((date) => ({ employee_id: employee.id, date })))
        await adminRequest(`${path}/proposals`, { token, method: "POST", body: { ...criteria, assignments } })
        await refresh(token)
        setPreview(undefined)
        setMessage("Rest-day rotation submitted for approval.")
      } else {
        const result = await adminRequest<Preview>(`${path}/preview`, { token, method: "POST", body: criteria })
        const proposed: Record<number, string[]> = {}
        for (const row of result.assignments) (proposed[row.employee_id] ??= []).push(row.date)
        setChoices(proposed)
        setPreview(result)
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save the rest-day rotation.")
    } finally {
      setBusy(false)
    }
  }

  async function updateProposal(id: number, action: "APPROVED" | "REJECTED" | "PUBLISHED") {
    setBusy(true)
    setError("")
    setMessage("")
    const token = readStoredSessionTokens().accessToken ?? undefined
    const resource = `${path}/proposals/${id}`
    try {
      if (action === "PUBLISHED") {
        await adminRequest(`${resource}/publish`, { token, method: "POST" })
      } else {
        await adminRequest(`${resource}/decision`, { token, method: "PATCH", body: { status: action, note: action === "REJECTED" ? decisionNote : undefined } })
      }
      await refresh(token)
      setRejecting(null)
      setDecisionNote("")
      setMessage(`Rest-day rotation ${action.toLowerCase()}.`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update the rotation proposal.")
    } finally {
      setBusy(false)
    }
  }

  function changeInput(setter: (value: string) => void, value: string) {
    setter(value)
    setPreview(undefined)
  }

  const staffing = preview?.staff.map((day) => ({ ...day, remaining: day.working - Object.values(choices).filter((dates) => dates.includes(day.date)).length })) ?? []
  const complete = Boolean(preview?.employees.length && preview.employees.every((employee) => choices[employee.id]?.length === Number(quota)) && staffing.every((day) => day.remaining === day.working || day.remaining >= Number(minimum)))

  return <PageShell spacing="tight-top">
    <PageShellHeader dense icon={CalendarSync20Regular} title="Rest-day rotations" stats={[{ label: "Published", value: rotations.length }]} />
    <PageShellBody className="space-y-5 !py-4">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="text-sm">{message}</p>}
      <form className="flex flex-wrap items-end gap-3" onSubmit={(event: FormEvent) => { event.preventDefault(); void request(false) }}>
        <label className="grid gap-1 text-sm">Scope<select required className={control} value={scope} onChange={(event) => changeInput(setScope, event.target.value)}><option value="">Choose a scope</option>{scopes.map((item) => <option key={`${item.type}:${item.id}`} value={item.type === "COMPANY" ? item.type : `${item.type}:${item.id}`}>{item.name}{item.type === "COMPANY" ? "" : ` · ${item.type.toLowerCase()}`}</option>)}</select></label>
        <label className="grid gap-1 text-sm">Month<Input required type="month" value={month} onChange={(event) => changeInput(setMonth, event.target.value)} /></label>
        <label className="grid gap-1 text-sm">Minimum in office<Input required type="number" min={0} max={500} value={minimum} onChange={(event) => changeInput(setMinimum, event.target.value)} /></label>
        <label className="grid gap-1 text-sm">Rest days per employee<Input required type="number" min={1} max={12} value={quota} onChange={(event) => changeInput(setQuota, event.target.value)} /></label>
        <label className="grid gap-1 text-sm">Week interval<Input required type="number" min={1} max={4} value={frequency} onChange={(event) => changeInput(setFrequency, event.target.value)} /></label>
        <fieldset className="flex flex-wrap gap-2 text-sm"><legend>Rotation weekdays</legend>{week.map((day, index) => <label key={day} className="flex items-center gap-1"><input type="checkbox" checked={weekdays.includes(index)} onChange={(event) => {
          setWeekdays((current) => event.target.checked ? [...current, index] : current.filter((item) => item !== index))
          setPreview(undefined)
        }} />{day}</label>)}</fieldset>
        <Button type="submit" disabled={busy || !weekdays.length}>Preview rotation</Button>
      </form>
      {preview && <section className="space-y-3 rounded border p-4" aria-labelledby="roster-proposal">
        <h2 id="roster-proposal" className="font-semibold">Proposed rotation</h2>
        <ul className="flex flex-wrap gap-4 text-sm">{staffing.map((day) => <li key={day.date}>{day.date} · {day.remaining} in office · {day.remote} remote · {day.officialDuty} on duty · {day.leave} on leave · {day.resting} resting</li>)}</ul>
        {preview.employees.length === 0 && <p className="text-sm text-muted-foreground">No employees are eligible for the selected dates.</p>}
        <ul className="divide-y">{preview.employees.map((employee) => <li key={employee.id} className="py-2 text-sm"><fieldset><legend className="font-medium">{employee.name}</legend><div className="flex flex-wrap gap-3">{employee.dates.map((date) => {
          const selected = choices[employee.id] ?? []
          return <label key={date} className="flex items-center gap-1"><input type="checkbox" checked={selected.includes(date)} disabled={!selected.includes(date) && selected.length >= Number(quota)} onChange={(event) => setChoices((current) => ({
            ...current, [employee.id]: event.target.checked ? [...selected, date] : selected.filter((item) => item !== date),
          }))} />{date}</label>
        })}</div></fieldset></li>)}</ul>
        {canPublish && <Button disabled={!complete || busy} onClick={() => void request(true)}>Submit for approval</Button>}
      </section>}
      {proposals.some((proposal) => proposal.status !== "PUBLISHED") && <section className="space-y-2">
        <h2 className="font-semibold">Rotation proposals</h2>
        {proposals.filter((proposal) => proposal.status !== "PUBLISHED").map((proposal) => <details key={proposal.id} className="rounded border p-3 text-sm">
          <summary className="cursor-pointer font-medium">{proposal.scope_name} · {proposal.month.slice(0, 7)} · {proposal.status.toLowerCase()}</summary>
          <ul className="my-2 space-y-1">{[...new Set(proposal.payload.assignments.map((row) => row.date))].sort().map((date) =>
            <li key={date}>{date} · {proposal.payload.assignments.filter((row) => row.date === date).length} off</li>)}</ul>
          {proposal.decision_note && <p className="mb-2">{proposal.decision_note}</p>}
          <div className="flex flex-wrap gap-2">
            {canReview && proposal.can_review && proposal.status === "PENDING" && <Button size="sm" disabled={busy} onClick={() => void updateProposal(proposal.id, "APPROVED")}>Approve rotation</Button>}
            {canReview && proposal.can_review && (proposal.status === "PENDING" || proposal.status === "APPROVED") &&
              <Button size="sm" variant="outline" disabled={busy} onClick={() => { setRejecting(proposal.id); setDecisionNote("") }}>Reject proposal</Button>}
            {canPublish && proposal.status === "APPROVED" && <Button size="sm" disabled={busy} onClick={() => void updateProposal(proposal.id, "PUBLISHED")}>Publish rotation</Button>}
          </div>
          {rejecting === proposal.id && <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); void updateProposal(proposal.id, "REJECTED") }}>
            <label className="grid gap-1">Rejection reason<Input value={decisionNote} onChange={(event) => setDecisionNote(event.target.value)} maxLength={1000} required /></label>
            <Button type="submit" size="sm" disabled={busy}>Confirm rejection</Button>
          </form>}
        </details>)}
      </section>}
      {rotations.length > 0 && <section className="space-y-2">
        <h2 className="font-semibold">Published rotations</h2>
        {rotations.map((rotation) => <details key={rotation.id} className="rounded border p-3 text-sm">
          <summary className="cursor-pointer font-medium">{rotation.department} · {rotation.month.slice(0, 7)} · {rotation.assignments.length} allocations</summary>
          <p className="mt-2">Minimum in office · {rotation.minimum_staff}</p>
          <ul>{[...new Set(rotation.assignments.map((row) => row.date))].sort().map((date) => <li key={date}>{date} · {rotation.assignments.filter((row) => row.date === date).length} off</li>)}</ul>
        </details>)}
      </section>}
    </PageShellBody>
  </PageShell>
}
