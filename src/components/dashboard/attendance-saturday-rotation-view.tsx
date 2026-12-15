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

type Department = { id: number; name: string }
type Rotation = { id: number; department: string; month: string; minimum_staff: number; assignments: { date: string; employee_id: number }[] }
type Preview = { employees: { id: number; name: string; dates: string[] }[]; staff: { date: string; working: number }[]; assignments: Rotation["assignments"] }
const control = "h-9 rounded-md border bg-background px-3 text-sm"
const path = "/api/attendance/saturday-rotations"

export function AttendanceSaturdayRotationView() {
  const actor = useDashboardActor()
  const canPublish = hasPermission(actor.permissionLabels, "shift_schedules:update")
  const [departments, setDepartments] = useState<Department[]>([])
  const [rotations, setRotations] = useState<Rotation[]>([])
  const [department, setDepartment] = useState("")
  const [month, setMonth] = useState("")
  const [minimum, setMinimum] = useState("1")
  const [preview, setPreview] = useState<Preview>()
  const [choices, setChoices] = useState<Record<number, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")

  useEffect(() => {
    const controller = new AbortController()
    const options = { token: readStoredSessionTokens().accessToken ?? undefined, signal: controller.signal }
    void Promise.all([adminRequest<Department[]>(`${path}/departments`, options), adminRequest<Rotation[]>(path, options)])
      .then(([available, existing]) => { setDepartments(available); setRotations(existing) })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Could not load Saturday rotations.")
      })
    return () => controller.abort()
  }, [])

  async function request(publish: boolean) {
    setBusy(true)
    setError("")
    setMessage("")
    const token = readStoredSessionTokens().accessToken ?? undefined
    const criteria = { department_id: Number(department), month, minimum_staff: Number(minimum) }
    try {
      if (publish && preview) {
        await adminRequest(path, { token, method: "POST", body: { ...criteria, assignments: preview.employees.map((employee) => ({ employee_id: employee.id, date: choices[employee.id] })) } })
        setRotations(await adminRequest<Rotation[]>(path, { token, cacheTtlMs: 0 }))
        setPreview(undefined)
        setMessage("Saturday rotation published.")
      } else {
        const result = await adminRequest<Preview>(`${path}/preview`, { token, method: "POST", body: criteria })
        setPreview(result)
        setChoices(Object.fromEntries(result.assignments.map((row) => [row.employee_id, row.date])))
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save the Saturday rotation.")
    } finally {
      setBusy(false)
    }
  }

  function onPreview(event: FormEvent) {
    event.preventDefault()
    void request(false)
  }

  const available = preview?.staff.map((day) => ({ ...day, remaining: day.working - Object.values(choices).filter((date) => date === day.date).length })) ?? []
  const complete = Boolean(preview?.employees.length && preview.employees.every((employee) => choices[employee.id]) && available.every((day) => day.remaining === day.working || day.remaining >= Number(minimum)))
  return <PageShell spacing="tight-top">
    <PageShellHeader
      dense
      icon={CalendarSync20Regular}
      title="Saturday rotations"
      description="Assign one Saturday off per eligible employee while maintaining department coverage."
      stats={[{ label: "Published", value: rotations.length }]}
    />
    <PageShellBody className="space-y-5 !py-4">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="text-sm">{message}</p>}
      <form className="flex flex-wrap items-end gap-3" onSubmit={onPreview}>
        <label className="grid gap-1 text-sm">Department<select required className={control} value={department} onChange={(event) => { setDepartment(event.target.value); setPreview(undefined) }}><option value="">Choose department</option>{departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label className="grid gap-1 text-sm">Month<Input required type="month" value={month} onChange={(event) => { setMonth(event.target.value); setPreview(undefined) }} /></label>
        <label className="grid gap-1 text-sm">Minimum working staff<Input required type="number" min={0} max={500} value={minimum} onChange={(event) => { setMinimum(event.target.value); setPreview(undefined) }} /></label>
        <Button type="submit" disabled={busy}>Preview rotation</Button>
      </form>
      {preview && <section className="space-y-3 rounded border p-4" aria-labelledby="roster-proposal">
        <h2 id="roster-proposal" className="font-semibold">Proposed rotation</h2>
        <ul className="flex flex-wrap gap-4 text-sm">{available.map((day) => <li key={day.date}>{day.date} · {day.remaining} working</li>)}</ul>
        {preview.employees.length === 0 && <p className="text-sm text-muted-foreground">No employees have eligible Saturdays for these dates.</p>}
        <ul className="divide-y">{preview.employees.map((employee) => <li key={employee.id}><label className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">{employee.name}<select className={control} value={choices[employee.id] ?? ""} onChange={(event) => setChoices((current) => ({ ...current, [employee.id]: event.target.value }))}><option value="">Unassigned</option>{employee.dates.map((date) => <option key={date}>{date}</option>)}</select></label></li>)}</ul>
        {canPublish && <Button disabled={!complete || busy} onClick={() => void request(true)}>Publish rotation</Button>}
      </section>}
      {rotations.length > 0 && <section className="space-y-2">
        <h2 className="font-semibold">Published rotations</h2>
        {rotations.map((rotation) => <details key={rotation.id} className="rounded border p-3 text-sm">
          <summary className="cursor-pointer font-medium">{rotation.department} · {rotation.month.slice(0, 7)} · {rotation.assignments.length} assignments</summary>
          <p className="mt-2">Minimum working staff · {rotation.minimum_staff}</p>
          <ul>{[...new Set(rotation.assignments.map((row) => row.date))].sort().map((date) => <li key={date}>{date} · {rotation.assignments.filter((row) => row.date === date).length} off</li>)}</ul>
        </details>)}
      </section>}
    </PageShellBody>
  </PageShell>
}
