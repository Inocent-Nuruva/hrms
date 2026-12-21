"use client"

import { FluentLoadingIndicator } from "@/components/common/FluentLoadingIndicator"
import { DateInput } from "@/components/ui/date-input"
import { Textarea } from "@/components/ui/textarea"
import * as React from "react"
import {
  AddRegular,
  CheckmarkRegular,
  ClockToolbox20Regular,
  DismissRegular,
} from "@fluentui/react-icons"
import {
  Badge,
  Button,
  Input,
} from "@fluentui/react-components"
import { ATTENDANCE_TABLE_PROPS, AttendanceListError } from "@/components/dashboard/attendance-ops-ui"
import { PageShell, PageShellBody, PageShellHeader, PageShellTabs, type PageShellTab } from "@/components/dashboard/page-shell"
import { PageShellToolbar } from "@/components/dashboard/page-shell-toolbar"
import { AppDrawer } from "@/components/ui/app-drawer"
import { toast } from "@/components/ui/fluent-toast-store"
import { ResizableTable, type Column } from "@/components/ui/resizable-table"

import {
  createMyOvertimeRequest,
  decideOvertimeRequest,
  listHrOvertimeRequests,
  listManagerOvertimeRequests,
  listMyOvertimeRequests,
  type AdminRecord,
} from "@/lib/admin-api"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { notifyAttendanceReviewChanged } from "@/lib/attendance-review"
import { hasPermission } from "@/lib/dashboard-permissions"
import { getServerSessionSnapshot, getSessionSnapshot, subscribeSession } from "@/lib/auth-session-store"

type Queue = "mine" | "manager" | "hr"

function value(row: AdminRecord, camel: string, snake: string) {
  return row[camel] ?? row[snake]
}

function label(row: AdminRecord) {
  const name = row.employee_name
  return typeof name === "string" && name.trim() ? name : `Employee #${value(row, "employeeId", "employee_id") ?? ""}`
}

function minutes(row: AdminRecord, camel: string, snake: string) {
  const number = Number(value(row, camel, snake))
  return Number.isFinite(number) ? number : 0
}

function statusLabel(status: unknown) {
  switch (status) {
    case "PENDING_MANAGER": return "Awaiting manager"
    case "PENDING_HR": return "Awaiting HR"
    case "APPROVED": return "Approved"
    case "REJECTED": return "Rejected"
    default: return String(status ?? "Pending")
  }
}

export function OvertimeRequestsPanel() {
  const actor = useDashboardActor()
  const session = React.useSyncExternalStore(subscribeSession, getSessionSnapshot, getServerSessionSnapshot)
  const token = session.tokens?.accessToken
  const employeeLinked = session.user?.employeeLinked ?? Boolean(session.user?.employeeId)
  const isHr = hasPermission(actor.permissionLabels, "overtime_requests:hr-review")
  const [selectedQueue, setQueue] = React.useState<Queue>("mine")
  const queue = !employeeLinked || (selectedQueue === "hr" && !isHr)
    ? isHr ? "hr" : "mine"
    : selectedQueue
  const [mine, setMine] = React.useState<AdminRecord[]>([])
  const [manager, setManager] = React.useState<AdminRecord[]>([])
  const [hr, setHr] = React.useState<AdminRecord[]>([])
  const [loading, setLoading] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [workDate, setWorkDate] = React.useState("")
  const [callOut, setCallOut] = React.useState(false)
  const [requestedMinutes, setRequestedMinutes] = React.useState("")
  const [reason, setReason] = React.useState("")
  const [reviewing, setReviewing] = React.useState<AdminRecord | null>(null)
  const [comments, setComments] = React.useState("")
  const [nightMinutes, setNightMinutes] = React.useState("")
  const [requestOpen, setRequestOpen] = React.useState(false)

  const load = React.useCallback(async () => {
    if (!token) return
    setLoading(true)
    setError(null)
    try {
      const [myRows, managerRows, hrRows] = await Promise.all([
        employeeLinked ? listMyOvertimeRequests(token) : Promise.resolve([]),
        employeeLinked ? listManagerOvertimeRequests(token) : Promise.resolve([]),
        isHr ? listHrOvertimeRequests(token) : Promise.resolve([]),
      ])
      setMine(myRows)
      setManager(managerRows)
      setHr(hrRows)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load overtime requests.")
    } finally {
      setLoading(false)
    }
  }, [token, employeeLinked, isHr])

  React.useEffect(() => {
    if (actor.ready) void load()
  }, [actor.ready, load])

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!token || !employeeLinked) return
    const count = Number(requestedMinutes)
    if (!workDate || !Number.isInteger(count) || count < 1 || count > 1440 || !reason.trim()) {
      setError("Enter a date, 1-1440 minutes, and a reason.")
      return
    }
    setSaving(true)
    setError(null)
    try {
      await createMyOvertimeRequest(token, { work_date: workDate, requested_minutes: count, reason: reason.trim(),
        ...(callOut && { pay_kind: "CALL_OUT" as const }) })
      setWorkDate("")
      setCallOut(false)
      setRequestedMinutes("")
      setReason("")
      setRequestOpen(false)
      toast.success("Overtime request sent to your line manager.")
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not submit overtime request.")
    } finally {
      setSaving(false)
    }
  }

  async function decide(decision: "approve" | "reject") {
    if (!token || !reviewing || queue === "mine") return
    if (decision === "reject" && !comments.trim()) {
      setError("Enter a reason for rejection.")
      return
    }
    setSaving(true)
    setError(null)
    try {
      await decideOvertimeRequest(token, queue, Number(reviewing.id), decision, comments.trim(),
        queue === "hr" && decision === "approve" && nightMinutes ? Number(nightMinutes) : undefined)
      toast.success(decision === "approve" ? (queue === "manager" ? "Sent to HR." : "Approved for payroll.") : "Overtime request rejected.")
      notifyAttendanceReviewChanged()
      setReviewing(null)
      setComments("")
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not review overtime request.")
    } finally {
      setSaving(false)
    }
  }

  const isManager = employeeLinked && (
    hasPermission(actor.permissionLabels, "manager_team:read") || manager.length > 0 || queue === "manager"
  )
  if (!actor.ready) return null
  if (!employeeLinked && !isHr) {
    return (
      <PageShell spacing="tight-top">
        <PageShellHeader dense icon={ClockToolbox20Regular} title="Overtime" />
        <PageShellBody className="!py-4">
          <p className="text-sm text-muted-foreground">An employee account or overtime review permission is required.</p>
        </PageShellBody>
      </PageShell>
    )
  }
  const rows = queue === "mine" ? mine : queue === "manager" ? manager : hr

  const columns: Column<AdminRecord>[] = [
    ...(queue !== "mine" ? [{ key: "employee_name", label: "Employee", defaultWidth: 200, render: (row: AdminRecord) => <span className="font-medium">{label(row)}</span> }] : []),
    { key: "work_date", label: "Work date", defaultWidth: 120, render: (row) => String(value(row, "workDate", "work_date") ?? "") },
    { key: "requested_minutes", label: "Requested", defaultWidth: 140, render: (row) =>
      `${minutes(row, "requestedMinutes", "requested_minutes")} min${value(row, "payKind", "pay_kind") === "CALL_OUT" ? " · Call-out" : ""}` },
    { key: "actual_minutes", label: "Recorded", defaultWidth: 110, render: (row) => `${minutes(row, "actualMinutes", "actual_minutes")} min` },
    { key: "reason", label: "Reason", defaultWidth: 260, render: (row) => <span className="truncate" title={String(row.reason ?? "")}>{String(row.reason ?? "")}</span> },
    { key: "status", label: "Status", defaultWidth: 150, render: (row) => <Badge appearance="tint" color={String(row.status ?? "").includes("APPROVED") ? "success" : String(row.status ?? "").includes("REJECTED") ? "danger" : "warning"}>{statusLabel(row.status)}</Badge> },
    ...(queue !== "mine" ? [{
      key: "action",
      label: "Action",
      sortable: false,
      defaultWidth: 200,
      render: (row: AdminRecord) => queue === "hr" && typeof row.hrReviewBlockedReason === "string"
        ? <span className="text-xs whitespace-normal text-muted-foreground">{row.hrReviewBlockedReason}</span>
        : <Button appearance="subtle" size="small" onClick={() => { setReviewing(row); setComments(""); setNightMinutes(""); setError(null) }}>Review</Button>,
    }] : []),
  ]
  const tabs: PageShellTab<Queue>[] = [
    ...(employeeLinked ? [{ id: "mine" as const, label: "My requests", count: mine.length }] : []),
    ...(isManager ? [{ id: "manager" as const, label: "Manager approvals", count: manager.length }] : []),
    ...(isHr ? [{ id: "hr" as const, label: "HR approvals", count: hr.length }] : []),
  ]
  const drawerOpen = requestOpen || reviewing !== null

  return (
    <PageShell spacing="tight-top">
      <PageShellHeader
        dense
        withTabs
        icon={ClockToolbox20Regular}
        title="Overtime"
        description="Request overtime and review requests before payroll."
        actions={employeeLinked ? (
          <Button type="button" appearance="primary" size="small" className="!min-h-8" icon={<AddRegular />} disabled={!token} onClick={() => { setError(null); setRequestOpen(true) }}>
            Request overtime
          </Button>
        ) : undefined}
      />
      <PageShellTabs
        dense
        idPrefix="overtime"
        ariaLabel="Overtime requests"
        tabs={tabs}
        active={queue}
        onChange={(id) => { setQueue(id); setReviewing(null); setComments(""); setError(null) }}
      />
      <PageShellToolbar
        summary={loading && rows.length === 0 ? "Loading…" : `${rows.length} ${rows.length === 1 ? "request" : "requests"}`}
        onRefresh={() => void load()}
        refreshing={loading}
        refreshLabel="Refresh overtime requests"
      />
      {drawerOpen ? null : <AttendanceListError>{error}</AttendanceListError>}
      <PageShellBody flush idPrefix="overtime" tabId={queue}>
        <ResizableTable<AdminRecord>
          {...ATTENDANCE_TABLE_PROPS}
          key={queue}
          title="Overtime requests"
          data={rows}
          columns={columns}
          itemsPerPage={20}
          loading={loading && rows.length === 0}
          storageKey={`attendance-overtime-${queue}`}
          emptyContent={<p className="py-8 text-center text-sm text-muted-foreground">No overtime requests.</p>}
        />
      </PageShellBody>

      <AppDrawer
        open={requestOpen}
        onOpenChange={setRequestOpen}
        size="sm"
        busy={saving}
        icon={<ClockToolbox20Regular />}
        title="Request overtime"
        description="Your line manager reviews it first, then HR."
        footer={
          <Button type="submit" form="overtime-request-form" appearance="primary" disabled={saving || !token} icon={saving ? <FluentLoadingIndicator className="size-4 animate-spin" /> : <AddRegular />}>Request</Button>
        }
      >
        <form id="overtime-request-form" onSubmit={(event) => void submit(event)} className="grid gap-4">
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <label className="grid gap-1 text-sm"><span>Work date</span><DateInput required value={workDate} onChange={(event) => setWorkDate(event.target.value)} className="min-w-0" /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={callOut} onChange={(event) => setCallOut(event.target.checked)} />Work performed during an on-call or standby assignment</label>
          <label className="grid gap-1 text-sm"><span>Minutes</span><Input appearance="outline" type="number" required min={1} max={1440} step={1} value={requestedMinutes} onChange={(event) => setRequestedMinutes(event.target.value)} className="min-w-0" /></label>
          <label className="grid gap-1 text-sm"><span>Reason</span><Input appearance="outline" type="text" required maxLength={2000} value={reason} onChange={(event) => setReason(event.target.value)} className="min-w-0" /></label>
        </form>
      </AppDrawer>

      <AppDrawer
        open={reviewing !== null && queue !== "mine"}
        onOpenChange={(open) => { if (!open) { setReviewing(null); setComments("") } }}
        size="sm"
        busy={saving}
        icon={<ClockToolbox20Regular />}
        title="Review overtime request"
        description={reviewing ? `${label(reviewing)} · ${String(value(reviewing, "workDate", "work_date") ?? "")} · ${minutes(reviewing, "requestedMinutes", "requested_minutes")} min${value(reviewing, "payKind", "pay_kind") === "CALL_OUT" ? " · Call-out" : ""}` : undefined}
        footer={
          <>
            <Button type="button" appearance="subtle" onClick={() => { setReviewing(null); setComments("") }} disabled={saving}>Cancel</Button>
            <Button type="button" appearance="outline" icon={<DismissRegular />} onClick={() => void decide("reject")} disabled={saving || !comments.trim()}>Reject</Button>
            <Button type="button" appearance="primary" icon={<CheckmarkRegular />} onClick={() => void decide("approve")}
              disabled={saving || (queue === "hr" && Boolean(nightMinutes) && !/^\d+$/.test(nightMinutes))}>Approve</Button>
          </>
        }
      >
        <div className="grid gap-4">
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          {reviewing?.reason ? <p className="text-sm">{String(reviewing.reason)}</p> : null}
          {queue === "hr" ? <label className="grid gap-1 text-sm">
            <span>Verified overtime minutes worked at night</span>
            <Input type="number" min={0} max={reviewing ? minutes(reviewing, "requestedMinutes", "requested_minutes") : undefined}
              step={1} value={nightMinutes} onChange={(event) => setNightMinutes(event.target.value)} />
            <span className="text-xs text-muted-foreground">Use attendance evidence when the night and overtime totals overlap.</span>
          </label> : null}
          <label className="grid gap-1 text-sm"><span>Review comments</span><Textarea rows={4} maxLength={2000} value={comments} onChange={(event) => setComments(event.target.value)} className="min-w-0" /></label>
        </div>
      </AppDrawer>
    </PageShell>
  )
}
