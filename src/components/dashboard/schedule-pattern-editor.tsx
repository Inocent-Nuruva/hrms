"use client"

import { useCallback, useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import {
  createTimetableResource,
  deleteTimetableResourceById,
  listTimetableResources,
  patchTimetableResourceById,
  type AdminRecord,
} from "@/lib/admin-api"
import { hasPermission } from "@/lib/dashboard-permissions"
import { readStoredSessionTokens } from "@/lib/session-client"

type ShiftOption = { value: string; label: string }
type Slot = { key: number; label: string }

const OFF = "OFF"
const OWN_HOURS = "HOURS"
const MAX_CYCLE_DAYS = 60
/** The days of a week in reading order; the number is the one stored, where Sunday is 0. */
export const WEEK_DAYS = [
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
  { value: 0, label: "Sunday" },
] as const

const token = () => readStoredSessionTokens().accessToken ?? ""
const messageOf = (problem: unknown, fallback: string) => problem instanceof Error ? problem.message : fallback
const weekSlots: Slot[] = WEEK_DAYS.map(({ value, label }) => ({ key: value, label }))

async function listAll(resource: Parameters<typeof listTimetableResources>[1], filter: { key: string; value: number }) {
  const rows: AdminRecord[] = []
  const limit = 100
  for (let page = 1; ; page += 1) {
    const result = await listTimetableResources(token(), resource, { page, limit }, filter)
    rows.push(...result.rows)
    if (result.rows.length < limit) return rows
  }
}

function PatternRows({ slots, values, shifts, disabled, onChange }: {
  slots: Slot[]
  values: Record<number, string>
  shifts: ShiftOption[]
  disabled: boolean
  onChange: (key: number, value: string) => void
}) {
  return <div className="divide-y">{slots.map(({ key, label }) => {
    const value = values[key] ?? ""
    return <label key={key} className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-3 py-1.5 text-sm">
      <span>{label}</span>
      <select className="h-9 min-w-0 rounded-md border bg-background px-3" value={value} disabled={disabled} onChange={(event) => onChange(key, event.target.value)}>
        {value === "" && <option value="">Not set</option>}
        {value === OWN_HOURS && <option value={OWN_HOURS}>Own hours, set in the day details</option>}
        <option value={OFF}>Day off</option>
        {value && value !== OFF && value !== OWN_HOURS && !shifts.some((shift) => shift.value === value) && <option value={value}>Shift {value}</option>}
        {shifts.map((shift) => <option key={shift.value} value={shift.value}>{shift.label}</option>)}
      </select>
    </label>
  })}</div>
}

/** Which shift applies on each weekday of a work schedule. */
export function WeekPatternEditor({ timetableId, shifts, onSaved }: { timetableId: number; shifts: ShiftOption[]; onSaved: () => void }) {
  const { permissionLabels } = useDashboardActor()
  const canRead = hasPermission(permissionLabels, "timetable_days:read")
  const canCreate = hasPermission(permissionLabels, "timetable_days:create")
  const canEdit = hasPermission(permissionLabels, "timetable_days:update")
  const [days, setDays] = useState<Map<number, { id: number; value: string }>>()
  const [changes, setChanges] = useState<Record<number, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const load = useCallback(async () => {
    const rows = await listAll("timetable-days", { key: "timetable_id", value: timetableId })
    return new Map(rows.map((row) => [Number(row.day_of_week), {
      id: Number(row.id),
      value: row.is_working_day === false ? OFF : row.default_shift_id ? String(row.default_shift_id) : OWN_HOURS,
    }]))
  }, [timetableId])

  useEffect(() => {
    if (!canRead) return
    let active = true
    load().then((result) => { if (active) setDays(result) })
      .catch((problem: unknown) => { if (active) setError(messageOf(problem, "Could not load the week.")) })
    return () => { active = false }
  }, [canRead, load])

  if (!canRead) return null

  const values = Object.fromEntries(weekSlots.map(({ key }) => [key, changes[key] ?? days?.get(key)?.value ?? ""]))
  const changed = weekSlots.filter(({ key }) => values[key] !== (days?.get(key)?.value ?? ""))
  const allowed = changed.every(({ key }) => days?.has(key) ? canEdit : canCreate)

  async function save() {
    setBusy(true)
    setError("")
    try {
      for (const { key } of changed) {
        const off = values[key] === OFF
        const body = { is_working_day: !off, default_shift_id: off ? null : Number(values[key]) }
        const current = days?.get(key)
        if (current) await patchTimetableResourceById(token(), "timetable-days", current.id, body)
        else await createTimetableResource(token(), "timetable-days", { timetable_id: timetableId, day_of_week: key, ...body })
      }
      setChanges({})
    } catch (problem) {
      setError(messageOf(problem, "Could not save every day. The days below show what was saved."))
    }
    // Reload even after a failure: the days before it were saved.
    await load().then(setDays).catch((problem: unknown) => setError(messageOf(problem, "Could not reload the week.")))
    setBusy(false)
    onSaved()
  }

  return <section className="space-y-3 rounded-lg border p-4" aria-label="Weekly pattern">
    <div>
      <h3 className="font-semibold">Weekly pattern</h3>
      <p className="text-sm text-muted-foreground">Choose the shift for each day. A change applies from today.</p>
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {!days && !error && <p role="status" className="text-sm text-muted-foreground">Loading…</p>}
    {days && <>
      <PatternRows slots={weekSlots} values={values} shifts={shifts} disabled={busy || !(canCreate || canEdit)} onChange={(key, value) => setChanges((current) => ({ ...current, [key]: value }))} />
      {(canCreate || canEdit) && <Button size="sm" disabled={busy || !changed.length || !allowed} onClick={() => void save()}>{busy ? "Saving…" : "Save week"}</Button>}
    </>}
  </section>
}

type Cycle = { id: number | null; days: number; rules: Map<number, { id: number; value: string }> }

/** The repeating cycle of a rotational work schedule. */
export function RotationCycleEditor({ timetableId, shifts }: { timetableId: number; shifts: ShiftOption[] }) {
  const { permissionLabels } = useDashboardActor()
  const can = (action: string) => ["timetable_rotations", "timetable_rotation_rules"].every((resource) => hasPermission(permissionLabels, `${resource}:${action}`))
  const canRead = can("read")
  const canSave = can("create") && can("update") && can("delete")
  const [cycle, setCycle] = useState<Cycle>()
  const [length, setLength] = useState("")
  const [changes, setChanges] = useState<Record<number, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const load = useCallback(async (): Promise<Cycle> => {
    const rotations = await listAll("timetable-rotations", { key: "timetable_id", value: timetableId })
    const rotation = rotations.find((row) => row.status === "ACTIVE")
    if (!rotation) return { id: null, days: 7, rules: new Map() }
    const rules = await listAll("timetable-rotation-rules", { key: "rotation_id", value: Number(rotation.id) })
    return {
      id: Number(rotation.id),
      days: Number(rotation.cycle_days),
      rules: new Map(rules.map((row) => [Number(row.day_index), {
        id: Number(row.id),
        value: row.is_off_day ? OFF : String(row.shift_id ?? ""),
      }])),
    }
  }, [timetableId])

  useEffect(() => {
    if (!canRead) return
    let active = true
    load().then((result) => { if (active) { setCycle(result); setLength(String(result.days)) } })
      .catch((problem: unknown) => { if (active) setError(messageOf(problem, "Could not load the rotation.")) })
    return () => { active = false }
  }, [canRead, load])

  if (!canRead) return null

  const cycleDays = Number(length)
  const validLength = Number.isInteger(cycleDays) && cycleDays >= 1 && cycleDays <= MAX_CYCLE_DAYS
  const slots: Slot[] = validLength ? Array.from({ length: cycleDays }, (_, index) => ({ key: index + 1, label: `Day ${index + 1}` })) : []
  const values = Object.fromEntries(slots.map(({ key }) => [key, changes[key] ?? cycle?.rules.get(key)?.value ?? ""]))
  const changed = slots.filter(({ key }) => values[key] !== (cycle?.rules.get(key)?.value ?? ""))
  const missing = slots.some(({ key }) => !values[key])
  const dirty = changed.length > 0 || cycleDays !== cycle?.days || cycle?.id === null

  async function save() {
    if (!cycle) return
    setBusy(true)
    setError("")
    try {
      let rotationId = cycle.id
      if (rotationId === null) {
        const created = await createTimetableResource(token(), "timetable-rotations", {
          timetable_id: timetableId, name: "Rotation", cycle_days: cycleDays, status: "ACTIVE",
        }) as { id: number }
        rotationId = Number(created.id)
      }
      for (const { key } of changed) {
        const off = values[key] === OFF
        const body = { is_off_day: off, shift_id: off ? null : Number(values[key]) }
        const current = cycle.rules.get(key)
        if (current) await patchTimetableResourceById(token(), "timetable-rotation-rules", current.id, body)
        else await createTimetableResource(token(), "timetable-rotation-rules", { rotation_id: rotationId, day_index: key, ...body })
      }
      // The length changes once its days exist, so no day of the cycle is ever undefined.
      if (cycle.id !== null && cycle.days !== cycleDays)
        await patchTimetableResourceById(token(), "timetable-rotations", rotationId, { cycle_days: cycleDays })
      for (const [day, rule] of cycle.rules)
        if (day > cycleDays) await deleteTimetableResourceById(token(), "timetable-rotation-rules", rule.id)
      setChanges({})
    } catch (problem) {
      setError(messageOf(problem, "Could not save every day. The days below show what was saved."))
    }
    await load().then((result) => { setCycle(result); setLength(String(result.days)) })
      .catch((problem: unknown) => setError(messageOf(problem, "Could not reload the rotation.")))
    setBusy(false)
  }

  return <section className="space-y-3 rounded-lg border p-4" aria-label="Rotation">
    <div>
      <h3 className="font-semibold">Rotation</h3>
      <p className="text-sm text-muted-foreground">The cycle repeats. Day 1 is the first day of each person’s assignment. A change applies from today.</p>
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {!cycle && !error && <p role="status" className="text-sm text-muted-foreground">Loading…</p>}
    {cycle && <>
      <label className="grid grid-cols-[7rem_6rem] items-center gap-3 text-sm">Days in the cycle
        <Input type="number" min={1} max={MAX_CYCLE_DAYS} value={length} disabled={busy || !canSave} onChange={(event) => setLength(event.target.value)} />
      </label>
      {!validLength && <p className="text-sm text-destructive">Enter 1 to {MAX_CYCLE_DAYS} days.</p>}
      <PatternRows slots={slots} values={values} shifts={shifts} disabled={busy || !canSave} onChange={(key, value) => setChanges((current) => ({ ...current, [key]: value }))} />
      {canSave && <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" disabled={busy || !validLength || missing || !dirty} onClick={() => void save()}>{busy ? "Saving…" : "Save rotation"}</Button>
        {missing && validLength && <p className="text-sm text-muted-foreground">Set every day before saving.</p>}
      </div>}
    </>}
  </section>
}
