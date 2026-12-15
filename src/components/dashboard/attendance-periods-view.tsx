"use client"

import { useEffect, useState, type FormEvent } from "react"
import Link from "next/link"
import { Add16Regular, CalendarCheckmark20Regular } from "@fluentui/react-icons"
import { AttendanceListError } from "@/components/dashboard/attendance-ops-ui"
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell"
import { PageShellToolbar } from "@/components/dashboard/page-shell-toolbar"
import { AppDrawer } from "@/components/ui/app-drawer"
import { FluentSelect } from "@/components/ui/fluent-select"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { adminRequest, buildUrl } from "@/lib/admin-api"
import { hasPermission } from "@/lib/dashboard-permissions"
import { readStoredSessionTokens } from "@/lib/session-client"

type Period = { id: number; start_date: string; end_date: string; status: string; snapshot_version: number }
type Absence = { id: number; employee_no: string; employee_name: string; attendance_date: string }
type PeriodDetail = {
  period: Period
  blockers: { reason: string; count: number }[]
  actions: { id: number; action: string; created_at: string; note?: string | null }[]
  absences: Absence[]
}
type PayrollTarget = { id: number; name: string }
type Transition = "review" | "approve" | "lock" | "reopen"

const path = "/api/attendance/periods"
const labels: Record<string, string> = {
  PERIOD_NOT_ENDED: "The period is still in progress",
  INCOMPLETE_SUMMARY: "Employee days need processing",
  NO_ATTENDANCE_RECORDS: "The period has no attendance records",
  MISSING_SCHEDULE: "Missing schedules",
  ABSENCE_TO_CONFIRM: "Absences awaiting confirmation",
  INCOMPLETE_PUNCHES: "Incomplete punch records",
  OPEN_PROCESSING_EXCEPTION: "Open processing exceptions",
  PENDING_CORRECTION: "Pending corrections",
  PENDING_LEAVE: "Pending leave requests",
  PENDING_OVERTIME: "Pending overtime requests",
  UNREVIEWED_OVERTIME: "Overtime awaiting a request or decision",
  UNPROCESSED_EVENTS: "Device punches need processing",
  MOBILE_PUNCHES_TO_REVIEW: "Mobile punches need review or processing",
  RECALCULATION_REQUIRED: "Recalculation jobs need attention",
}

const control = "h-9 rounded-md border bg-background px-3 text-sm"

function displayStatus(value: string) {
  return value.toLowerCase().replaceAll("_", " ")
}

export function AttendancePeriodsView() {
  const actor = useDashboardActor()
  const canManage = hasPermission(actor.permissionLabels, "attendance_processing:execute")
  const canHandoff = hasPermission(actor.permissionLabels, "payroll:inputs-approve")
  const [periods, setPeriods] = useState<Period[]>([])
  const [id, setId] = useState<number>()
  const [detail, setDetail] = useState<PeriodDetail>()
  const [targets, setTargets] = useState<PayrollTarget[]>([])
  const [payroll, setPayroll] = useState("")
  const [start, setStart] = useState("")
  const [end, setEnd] = useState("")
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const [createOpen, setCreateOpen] = useState(false)

  useEffect(() => {
    if (!actor.ready) return
    const controller = new AbortController()
    const token = readStoredSessionTokens().accessToken ?? undefined
    const options = { token, signal: controller.signal, cacheTtlMs: 0 }
    void adminRequest<Period[]>(path, options).then((items) => {
      setPeriods(items)
      setId((current) => current ?? items[0]?.id)
    }).catch((reason: unknown) => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Could not load attendance periods.")
    })
    return () => controller.abort()
  }, [actor.ready, refresh])

  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    const token = readStoredSessionTokens().accessToken ?? undefined
    const options = { token, signal: controller.signal, cacheTtlMs: 0 }
    void adminRequest<PeriodDetail>(`${path}/${id}`, options).then(async (data) => {
      if (controller.signal.aborted) return
      setDetail(data)
      if (canHandoff && data.period.status === "LOCKED") {
        setTargets(await adminRequest<PayrollTarget[]>(`${path}/${id}/payroll`, options))
      }
    }).catch((reason: unknown) => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Could not load the attendance period.")
    })
    return () => controller.abort()
  }, [canHandoff, id, refresh])

  async function submit<T>(url: string, body?: unknown, onSuccess?: (result: T) => void) {
    setError("")
    setMessage("")
    setBusy(true)
    try {
      const token = readStoredSessionTokens().accessToken ?? undefined
      const result = await adminRequest<T>(url, { token, method: "POST", body })
      onSuccess?.(result)
      setNote("")
      setRefresh((value) => value + 1)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save the attendance period.")
    } finally {
      setBusy(false)
    }
  }

  function create(event: FormEvent) {
    event.preventDefault()
    void submit<Period>(path, { start_date: start, end_date: end }, (period) => { setId(period.id); setCreateOpen(false) })
  }

  function transition(action: Transition) {
    void submit(`${path}/${id}/transition`, { action, note })
  }

  async function downloadReport(view: "register" | "payroll") {
    if (!detail) return
    setError("")
    try {
      const token = readStoredSessionTokens().accessToken
      const response = await fetch(buildUrl(`${path}/${detail.period.id}/report?view=${view}&format=xlsx`), {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      })
      if (!response.ok) throw new Error("Could not export finalized attendance.")
      const href = URL.createObjectURL(await response.blob())
      const anchor = document.createElement("a")
      anchor.href = href
      anchor.download = `attendance-${view}-${detail.period.start_date}.xlsx`
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(href), 1000)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not export finalized attendance.")
    }
  }

  const current = detail?.period.id === id ? detail : undefined
  const status = current?.period.status
  const blocked = Boolean(current?.blockers.length)
  return (
    <PageShell spacing="tight-top">
      <PageShellHeader
        dense
        icon={CalendarCheckmark20Regular}
        title="Attendance periods"
        description="Review exceptions, approve results, and lock the period before payroll."
        stats={[{ label: "Periods", value: periods.length }]}
        actions={canManage ? <Button size="sm" onClick={() => { setError(""); setMessage(""); setCreateOpen(true) }}><Add16Regular />Create period</Button> : undefined}
      />
      <PageShellToolbar
        view={
          <div className="w-72 min-w-0">
          <FluentSelect
            ariaLabel="Period"
            size="small"
            className="w-full min-w-0"
            placeholder="No periods yet"
            value={id ? String(id) : ""}
            onChange={(value) => { if (value) setId(Number(value)); setTargets([]); setPayroll(""); setNote(""); setError(""); setMessage("") }}
            options={periods.map((period) => ({ value: String(period.id), label: `${period.start_date} to ${period.end_date} · ${displayStatus(period.status)}` }))}
          />
          </div>
        }
        onRefresh={() => setRefresh((value) => value + 1)}
        refreshLabel="Refresh periods"
      />
      {!createOpen && <AttendanceListError>{error}</AttendanceListError>}
      <AppDrawer
        open={createOpen}
        onOpenChange={setCreateOpen}
        size="sm"
        busy={busy}
        icon={<CalendarCheckmark20Regular />}
        title="Create attendance period"
        footer={<Button type="submit" form="attendance-period-form" disabled={busy}>Create period</Button>}
      >
        <form id="attendance-period-form" className="grid gap-4" onSubmit={create}>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <label className="grid gap-1 text-sm">Start date<Input required type="date" value={start} onChange={(event) => setStart(event.target.value)} /></label>
          <label className="grid gap-1 text-sm">End date<Input required type="date" min={start} value={end} onChange={(event) => setEnd(event.target.value)} /></label>
        </form>
      </AppDrawer>
      <PageShellBody className="space-y-5 !py-4">
        {message && <p role="status" className="text-sm">{message}</p>}
        {periods.length === 0 && <p className="text-sm text-muted-foreground">No periods yet.</p>}
        {current && <section className="space-y-4 rounded-md border p-4" aria-labelledby="attendance-period-status">
          <h2 id="attendance-period-status" className="font-semibold capitalize">{displayStatus(current.period.status)}</h2>
          {blocked && <ul className="space-y-1 text-sm">
            {current.blockers.map(({ reason, count }) => <li key={reason}>{labels[reason] ?? displayStatus(reason)} · {count}</li>)}
          </ul>}
          {status !== "LOCKED" && <Link className="text-sm text-primary underline" href="/dashboard/attendance/daily-summaries">Open daily records</Link>}
          {status === "LOCKED" && <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void downloadReport("register")}>Download attendance register</Button>
            <Button variant="outline" onClick={() => void downloadReport("payroll")}>Download payroll attendance</Button>
          </div>}
          {canManage && status !== "OPEN" && <label className="grid max-w-md gap-1 text-sm">Review note<Input value={note} maxLength={1000} onChange={(event) => setNote(event.target.value)} /></label>}
          {canManage && <div className="flex flex-wrap gap-2">
            {status === "OPEN" || status === "REOPENED" ? <Button disabled={busy} onClick={() => transition("review")}>Start review</Button> : null}
            {status === "UNDER_REVIEW" && <Button disabled={busy || blocked} onClick={() => transition("approve")}>Approve period</Button>}
            {status === "APPROVED" && <>
              <Button disabled={busy || blocked} onClick={() => transition("lock")}>Lock attendance</Button>
              <Button variant="outline" disabled={busy} onClick={() => transition("review")}>Return to review</Button>
            </>}
            {status === "LOCKED" && <Button variant="outline" disabled={busy || !note.trim()} onClick={() => transition("reopen")}>Reopen attendance</Button>}
          </div>}
          {status === "UNDER_REVIEW" && current.absences.length > 0 && <div className="space-y-2">
            <h3 className="font-medium">Confirm absences</h3>
            <ul className="divide-y text-sm">
              {current.absences.map((absence) => <li key={absence.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>{absence.employee_name} ({absence.employee_no}) · {absence.attendance_date}</span>
                {canManage && <Button size="sm" variant="outline" disabled={busy || !note.trim()} onClick={() => void submit(`${path}/${id}/absences/${absence.id}/confirm`, { note })}>Confirm absence</Button>}
              </li>)}
            </ul>
          </div>}
          {status === "LOCKED" && canHandoff && (targets.length ? <div className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1 text-sm">Payroll period<select className={control} value={payroll} onChange={(event) => setPayroll(event.target.value)}>
              <option value="">Select a payroll period</option>
              {targets.map((target) => <option key={target.id} value={target.id}>{target.name}</option>)}
            </select></label>
            <Button disabled={busy || !payroll} onClick={() => void submit<{ inserted: number }>(`${path}/${id}/payroll/${payroll}`, {}, ({ inserted }) => setMessage(inserted ? `${inserted} employee-day records sent to payroll.` : "These attendance records are already in payroll."))}>Send to payroll</Button>
          </div> : <p className="text-sm text-muted-foreground">No open payroll period covers these dates.</p>)}
          {current.actions.length > 0 && <details>
            <summary className="cursor-pointer text-sm font-medium">Period history</summary>
            <ul className="mt-2 space-y-1 text-sm">
              {current.actions.map((action) => <li key={action.id}>{new Date(action.created_at).toLocaleString()} · {displayStatus(action.action)}{action.note ? ` · ${action.note}` : ""}</li>)}
            </ul>
          </details>}
        </section>}
      </PageShellBody>
    </PageShell>
  )
}
