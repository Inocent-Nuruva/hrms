"use client"

import { useEffect, useState, type FormEvent } from "react"
import Link from "next/link"
import { Add16Regular, ArrowDownload16Regular, CalendarCheckmark20Regular } from "@fluentui/react-icons"

import {
  ATTENDANCE_TABLE_PROPS,
  AttendanceEmployeeCell,
  AttendanceListError,
  AttendancePageHead,
  AttendanceStatusBadge,
  prettifyStatus,
} from "@/components/dashboard/attendance-ops-ui"
import { PageShell, PageShellBody } from "@/components/dashboard/page-shell"
import { PageShellToolbar } from "@/components/dashboard/page-shell-toolbar"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { FluentSelect } from "@/components/ui/fluent-select"
import { Input } from "@/components/ui/input"
import { ResizableTable, type Column } from "@/components/ui/resizable-table"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { adminRequest, buildUrl } from "@/lib/admin-api"
import { hasPermission } from "@/lib/dashboard-permissions"
import { readStoredSessionTokens } from "@/lib/session-client"

type Period = { id: number; start_date: string; end_date: string; status: string }
type PeriodDetail = {
  period: Period
  blockers: { reason: string; count: number }[]
  actions: { id: number; action: string; created_at: string; note?: string | null }[]
  absences: { id: number; employee_no: string; employee_name: string; attendance_date: string }[]
}
type PayrollTarget = { id: number; name: string }
type Transition = "review" | "approve" | "lock" | "reopen"

const path = "/api/attendance/periods"
const blockerLabels: Record<string, string> = {
  PERIOD_NOT_ENDED: "Period still in progress",
  PROCESSING_WINDOW_OPEN: "Attendance still pending",
  INCOMPLETE_SUMMARY: "Employee days need processing",
  NO_ATTENDANCE_RECORDS: "No attendance records",
  MISSING_SCHEDULE: "Missing schedules",
  ABSENCE_TO_CONFIRM: "Absences awaiting confirmation",
  INCOMPLETE_PUNCHES: "Incomplete punches",
  OPEN_PROCESSING_EXCEPTION: "Open processing exceptions",
  PENDING_CORRECTION: "Pending corrections",
  PENDING_LEAVE: "Pending leave requests",
  PENDING_OVERTIME: "Pending overtime requests",
  UNREVIEWED_OVERTIME: "Unreviewed overtime",
  UNPROCESSED_EVENTS: "Unprocessed device punches",
  MOBILE_PUNCHES_TO_REVIEW: "Mobile punches need review or processing",
  RECALCULATION_REQUIRED: "Recalculation jobs need attention",
  WORKING_TIME_LIMIT: "Configured working-time limits exceeded",
  STALE_DAILY_PLAN: "Daily schedules need to be regenerated",
}

const periodDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
const historyDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" })

function formatPeriod(period: Period) {
  return periodDate.formatRange(new Date(period.start_date), new Date(period.end_date))
}

function accessToken() {
  return readStoredSessionTokens().accessToken ?? undefined
}

export function AttendancePeriodsView() {
  const actor = useDashboardActor()
  const canManage = hasPermission(actor.permissionLabels, "attendance_processing:execute")
  const canHandoff = hasPermission(actor.permissionLabels, "payroll:inputs-approve")
  const [periods, setPeriods] = useState<Period[]>([])
  const [selected, setSelected] = useState<Period>()
  const [createOpen, setCreateOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [refresh, setRefresh] = useState(0)
  const [error, setError] = useState("")

  useEffect(() => {
    if (!actor.ready) return
    const controller = new AbortController()
    void adminRequest<Period[]>(path, { token: accessToken(), signal: controller.signal }).then((items) => {
      if (!controller.signal.aborted) {
        setPeriods(items)
        setError("")
      }
    }).catch((reason: unknown) => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Could not load attendance periods.")
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [actor.ready, refresh])

  function refreshPeriods() {
    setLoading(true)
    setRefresh((value) => value + 1)
  }

  const columns: Column<Period>[] = [
    {
      key: "start_date",
      label: "Period",
      defaultWidth: 240,
      sortable: true,
      render: (period) => <span className="font-medium">{formatPeriod(period)}</span>,
    },
    {
      key: "status",
      label: "Status",
      defaultWidth: 150,
      sortable: true,
      render: (period) => <AttendanceStatusBadge status={period.status} />,
    },
    {
      key: "actions",
      label: "Actions",
      defaultWidth: 130,
      render: (period) => (
        <Button size="sm" variant="ghost" aria-label={"View period " + formatPeriod(period)} onClick={() => setSelected(period)}>
          View period
        </Button>
      ),
    },
  ]

  const periodCount = periods.length + (periods.length === 1 ? " period" : " periods")

  return (
    <PageShell spacing="tight-top">
      <AttendancePageHead
        icon={CalendarCheckmark20Regular}
        title="Attendance periods"
        actions={canManage && (
          <Button size="sm" onClick={() => setCreateOpen(true)}><Add16Regular />Create period</Button>
        )}
      />
      <PageShellToolbar
        summary={loading || error ? null : periodCount}
        onRefresh={refreshPeriods}
        refreshing={loading}
        refreshLabel="Refresh periods"
      />
      <AttendanceListError>{error}</AttendanceListError>
      <PageShellBody flush>
        {(loading || !error || periods.length > 0) && (
          <ResizableTable
            {...ATTENDANCE_TABLE_PROPS}
            title="Attendance periods"
            data={periods}
            columns={columns}
            onRowSelect={(_id, period) => setSelected(period)}
            itemsPerPage={20}
            loading={loading}
            emptyContent="No attendance periods."
          />
        )}
      </PageShellBody>

      {createOpen && (
        <CreatePeriodDrawer
          onClose={() => setCreateOpen(false)}
          onCreated={(period) => {
            setCreateOpen(false)
            setSelected(period)
            refreshPeriods()
          }}
        />
      )}
      {selected && (
        <PeriodDrawer
          key={selected.id}
          period={selected}
          canManage={canManage}
          canHandoff={canHandoff}
          onClose={() => setSelected(undefined)}
          onUpdated={refreshPeriods}
        />
      )}
    </PageShell>
  )
}

function CreatePeriodDrawer({ onClose, onCreated }: { onClose: () => void; onCreated: (period: Period) => void }) {
  const [start, setStart] = useState("")
  const [end, setEnd] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError("")
    try {
      const period = await adminRequest<Period>(path, {
        token: accessToken(), method: "POST", body: { start_date: start, end_date: end },
      })
      onCreated(period)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create the attendance period.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <AppDrawer
      open
      onOpenChange={(open) => { if (!open) onClose() }}
      size="sm"
      busy={busy}
      icon={<CalendarCheckmark20Regular />}
      title="Create attendance period"
      footer={<Button type="submit" form="attendance-period-form" disabled={busy}>Create period</Button>}
    >
      <form id="attendance-period-form" className="grid gap-4" onSubmit={create}>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <label className="grid gap-1.5 text-sm">
          Start date
          <Input required type="date" value={start} onChange={(event) => setStart(event.target.value)} />
        </label>
        <label className="grid gap-1.5 text-sm">
          End date
          <Input required type="date" min={start} value={end} onChange={(event) => setEnd(event.target.value)} />
        </label>
      </form>
    </AppDrawer>
  )
}

function PeriodDrawer({
  period,
  canManage,
  canHandoff,
  onClose,
  onUpdated,
}: {
  period: Period
  canManage: boolean
  canHandoff: boolean
  onClose: () => void
  onUpdated: () => void
}) {
  const [detail, setDetail] = useState<PeriodDetail>()
  const [targets, setTargets] = useState<PayrollTarget[]>()
  const [payroll, setPayroll] = useState("")
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [refresh, setRefresh] = useState(0)
  const [error, setError] = useState("")
  const [payrollError, setPayrollError] = useState("")
  const periodPath = path + "/" + period.id

  useEffect(() => {
    const controller = new AbortController()
    const options = { token: accessToken(), signal: controller.signal }
    void adminRequest<PeriodDetail>(periodPath, options).then((data) => {
      if (controller.signal.aborted) return
      setDetail(data)
      setLoading(false)
      if (canHandoff && data.period.status === "LOCKED" && !data.actions.some((entry) => entry.action === "payroll_handoff")) {
        void adminRequest<PayrollTarget[]>(periodPath + "/payroll", options).then((items) => {
          if (!controller.signal.aborted) setTargets(items)
        }).catch((reason: unknown) => {
          if (!controller.signal.aborted) setPayrollError(reason instanceof Error ? reason.message : "Could not load payroll periods.")
        })
      }
    }).catch((reason: unknown) => {
      if (!controller.signal.aborted) {
        setDetail(undefined)
        setError(reason instanceof Error ? reason.message : "Could not load the attendance period.")
        setLoading(false)
      }
    })
    return () => controller.abort()
  }, [canHandoff, periodPath, refresh])

  function refreshDetail() {
    setLoading(true)
    setError("")
    setPayrollError("")
    setTargets(undefined)
    setRefresh((value) => value + 1)
  }

  async function submit(resource: string, body: unknown) {
    setError("")
    setBusy(true)
    try {
      await adminRequest(periodPath + resource, { token: accessToken(), method: "POST", body })
      setNote("")
      refreshDetail()
      onUpdated()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save the attendance period.")
    } finally {
      setBusy(false)
    }
  }

  function transition(action: Transition) {
    void submit("/transition", { action, note })
  }

  async function downloadReport(view: "register" | "payroll") {
    setError("")
    try {
      const response = await fetch(buildUrl(periodPath + "/report?view=" + view + "&format=xlsx"), {
        headers: { Authorization: "Bearer " + accessToken() },
        cache: "no-store",
      })
      if (!response.ok) throw new Error("Could not export finalized attendance.")
      const href = URL.createObjectURL(await response.blob())
      const anchor = document.createElement("a")
      anchor.href = href
      anchor.download = "attendance-" + view + "-" + period.start_date + ".xlsx"
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(href), 1000)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not export finalized attendance.")
    }
  }

  const status = detail?.period.status
  const locked = status === "LOCKED"
  const handedOff = detail?.actions.some((entry) => entry.action === "payroll_handoff")
  const disabled = busy || loading
  const blocked = Boolean(detail?.blockers.length)
  let footer
  if (canManage && detail && !handedOff) {
    if (status === "OPEN" || status === "REOPENED") {
      footer = <Button disabled={disabled} onClick={() => transition("review")}>Start review</Button>
    } else if (status === "UNDER_REVIEW") {
      footer = <Button disabled={disabled || blocked} onClick={() => transition("approve")}>Approve period</Button>
    } else if (status === "APPROVED") {
      footer = <>
        <Button variant="outline" disabled={disabled} onClick={() => transition("review")}>Return to review</Button>
        <Button disabled={disabled || blocked} onClick={() => transition("lock")}>Lock attendance</Button>
      </>
    } else if (locked) {
      footer = <Button variant="outline" disabled={disabled || !note.trim()} onClick={() => transition("reopen")}>Reopen attendance</Button>
    }
  }

  return (
    <AppDrawer
      open
      onOpenChange={(open) => { if (!open) onClose() }}
      busy={busy}
      icon={<CalendarCheckmark20Regular />}
      title={formatPeriod(period)}
      headerAside={<AttendanceStatusBadge status={status ?? period.status} />}
      footer={footer}
      bodyClassName="space-y-4"
    >
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!detail && (loading ? (
        <p role="status" className="text-sm text-muted-foreground">Loading period…</p>
      ) : <Button size="sm" variant="outline" onClick={refreshDetail}>Retry</Button>)}

      {detail && !locked && (
        <Card size="sm">
          <CardHeader className="items-center">
            <CardTitle role="heading" aria-level={3}>Blockers</CardTitle>
            <CardAction>
              <Link href="/dashboard/attendance/daily-summaries" className="inline-flex min-h-8 items-center text-sm font-medium text-primary hover:underline">
                Daily records
              </Link>
            </CardAction>
          </CardHeader>
          <CardContent>
            {blocked ? (
              <ul className="divide-y divide-border">
                {detail.blockers.map(({ reason, count }) => (
                  <li key={reason} className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0">
                    <span>{blockerLabels[reason] ?? prettifyStatus(reason)}</span>
                    <span className="font-medium tabular-nums">{count}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-muted-foreground">No blockers.</p>}
          </CardContent>
        </Card>
      )}

      {canManage && detail && status !== "OPEN" && !locked && (
        <label className="grid gap-1.5 text-sm">
          Review note
          <Input
            value={note}
            maxLength={1000}
            disabled={disabled}
            placeholder={status === "UNDER_REVIEW" && detail.absences.length ? "Required to confirm an absence" : undefined}
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
      )}

      {status === "UNDER_REVIEW" && detail && detail.absences.length > 0 && (
        <Card size="sm">
          <CardHeader><CardTitle role="heading" aria-level={3}>Absences to confirm</CardTitle></CardHeader>
          <CardContent>
            <ul className="divide-y divide-border">
              {detail.absences.map((absence) => (
                <li key={absence.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                  <AttendanceEmployeeCell
                    name={absence.employee_name}
                    meta={absence.employee_no + " · " + periodDate.format(new Date(absence.attendance_date))}
                  />
                  {canManage && (
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={"Confirm absence for " + absence.employee_name}
                      disabled={disabled || !note.trim()}
                      onClick={() => void submit("/absences/" + absence.id + "/confirm", { note })}
                    >
                      Confirm absence
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {locked && (
        <Card size="sm">
          <CardHeader><CardTitle role="heading" aria-level={3}>Reports</CardTitle></CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => void downloadReport("register")}><ArrowDownload16Regular />Download attendance register</Button>
            <Button size="sm" variant="outline" onClick={() => void downloadReport("payroll")}><ArrowDownload16Regular />Download payroll attendance</Button>
          </CardContent>
        </Card>
      )}

      {locked && (canHandoff || handedOff) && (
        <Card size="sm">
          <CardHeader><CardTitle role="heading" aria-level={3}>Payroll</CardTitle></CardHeader>
          <CardContent>
            {handedOff ? <p role="status">Sent to payroll.</p> : payrollError ? (
              <div className="space-y-2">
                <p role="alert" className="text-destructive">{payrollError}</p>
                <Button size="sm" variant="outline" onClick={refreshDetail}>Retry</Button>
              </div>
            ) : !targets ? (
              <p role="status" className="text-muted-foreground">Loading payroll periods…</p>
            ) : targets.length === 0 ? (
              <p className="text-muted-foreground">No open payroll period covers these dates.</p>
            ) : (
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-0 flex-[1_1_12rem]">
                  <FluentSelect
                    label="Payroll period"
                    value={payroll}
                    onChange={setPayroll}
                    disabled={disabled}
                    placeholder="Select a payroll period"
                    options={targets.map((target) => ({ value: String(target.id), label: target.name }))}
                  />
                </div>
                <Button disabled={disabled || !targets.some((target) => String(target.id) === payroll)} onClick={() => void submit("/payroll/" + payroll, {})}>
                  Send to payroll
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {locked && canManage && !handedOff && (
        <label className="grid gap-1.5 text-sm">
          Reason for reopening
          <Input value={note} maxLength={1000} disabled={disabled} onChange={(event) => setNote(event.target.value)} />
        </label>
      )}

      {detail && detail.actions.length > 0 && (
        <Card size="sm">
          <details>
            <summary className="cursor-pointer px-3 font-medium">Period history</summary>
            <CardContent className="mt-2">
              <ul className="divide-y divide-border">
                {detail.actions.map((entry) => (
                  <li key={entry.id} className="py-2 last:pb-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <span className="font-medium">{prettifyStatus(entry.action)}</span>
                      <time dateTime={entry.created_at} className="text-xs text-muted-foreground">{historyDate.format(new Date(entry.created_at))}</time>
                    </div>
                    {entry.note && <p className="mt-1 text-muted-foreground">{entry.note}</p>}
                  </li>
                ))}
              </ul>
            </CardContent>
          </details>
        </Card>
      )}
    </AppDrawer>
  )
}
