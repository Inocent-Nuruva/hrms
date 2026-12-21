"use client"

import * as React from "react"
import { Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Button as FluentButton } from "@fluentui/react-components"
import { History20Regular, Phone20Regular } from "@fluentui/react-icons"
import {
  listAttendanceMobileDeviceRegistrationAudit,
  listAttendanceMobileDeviceRegistrations,
  releaseAttendanceMobileDeviceRegistration,
  approveAttendanceMobileDeviceRegistration,
  type AdminRecord,
} from "@/lib/admin-api"
import { RecordStatusTag } from "@/components/dashboard/employee-profile/profile-kit"
import { ATTENDANCE_TABLE_PROPS } from "@/components/dashboard/attendance-ops-ui"
import { PageShellField } from "@/components/dashboard/page-shell"
import { PageShellToolbar } from "@/components/dashboard/page-shell-toolbar"
import { FluentSearchBox } from "@/components/common/fluent-search-box"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { FluentSelect } from "@/components/ui/fluent-select"
import { IconBadge } from "@/components/ui/icon-badge"
import { ResizableTable, type Column } from "@/components/ui/resizable-table"
import { Textarea } from "@/components/ui/textarea"

function value(record: AdminRecord, key: string) {
  const item = record[key]
  return item === null || item === undefined || item === "" ? "—" : String(item)
}

function recordValue(input: unknown): AdminRecord {
  return typeof input === "object" && input !== null ? input as AdminRecord : {}
}

function phoneName(row: AdminRecord) {
  const info = recordValue(row.device_info)
  const parts = [info.platform, info.deviceModel].filter((part) => part !== null && part !== undefined && part !== "")
  return parts.length ? parts.map(String).join(" · ") : "Unknown phone"
}

const statusOf = (row: AdminRecord) => String(row.status ?? "").toUpperCase()

/** Phones employees registered for mobile attendance: approve, reject or release them. */
export function AttendanceMobileDeviceRegistrations({
  token,
  canRelease,
}: {
  token: string
  canRelease: boolean
}) {
  const [rows, setRows] = React.useState<AdminRecord[]>([])
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [search, setSearch] = React.useState("")
  const [statusFilter, setStatusFilter] = React.useState("")
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  const [reasonById, setReasonById] = React.useState<Record<string, string>>({})
  const [releasingId, setReleasingId] = React.useState<string | null>(null)
  const [approvingId, setApprovingId] = React.useState<string | null>(null)
  const [confirmAction, setConfirmAction] = React.useState<{ id: string; kind: "approve" | "release" } | null>(null)
  const [historyById, setHistoryById] = React.useState<Record<string, AdminRecord[]>>({})
  const [historyLoadingId, setHistoryLoadingId] = React.useState<string | null>(null)

  const load = React.useCallback(async () => {
    if (!token) return
    setLoading(true)
    setError(null)
    try {
      setRows(await listAttendanceMobileDeviceRegistrations(token))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load registered attendance devices.")
    } finally {
      setLoading(false)
    }
  }, [token])

  React.useEffect(() => { void load() }, [load])

  const release = async (id: string) => {
    const reason = reasonById[id]?.trim() ?? ""
    if (reason.length < 5) {
      setError("Enter a release reason with at least 5 characters.")
      return
    }
    setReleasingId(id)
    setError(null)
    try {
      await releaseAttendanceMobileDeviceRegistration(token, id, reason)
      setReasonById((previous) => ({ ...previous, [id]: "" }))
      await load()
      setHistoryById((previous) => { const next = { ...previous }; delete next[id]; return next })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not release this device.")
    } finally {
      setReleasingId(null)
    }
  }

  const approve = async (id: string) => {
    setApprovingId(id)
    setError(null)
    try {
      await approveAttendanceMobileDeviceRegistration(token, id)
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not approve this device.")
    } finally {
      setApprovingId(null)
    }
  }

  const toggleHistory = async (id: string) => {
    if (historyById[id]) {
      setHistoryById((previous) => { const next = { ...previous }; delete next[id]; return next })
      return
    }
    setHistoryLoadingId(id)
    setError(null)
    try {
      const history = await listAttendanceMobileDeviceRegistrationAudit(token, id)
      setHistoryById((previous) => ({ ...previous, [id]: history }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load device history.")
    } finally {
      setHistoryLoadingId(null)
    }
  }

  const statusOptions = React.useMemo(() => {
    const counts = new Map<string, number>()
    rows.forEach((row) => {
      const key = statusOf(row)
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1)
    })
    return [
      { value: "", label: `All statuses (${rows.length})` },
      ...[...counts.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, count]) => ({
        value: key,
        label: `${key.charAt(0)}${key.slice(1).toLowerCase().replaceAll("_", " ")} (${count})`,
      })),
    ]
  }, [rows])

  const visibleRows = React.useMemo(() => {
    const needle = search.trim().toLowerCase()
    return rows.filter((row) => {
      if (statusFilter && statusOf(row) !== statusFilter) return false
      if (!needle) return true
      return [phoneName(row), row.employee_name, row.last_employee_name, row.device_identifier]
        .some((part) => String(part ?? "").toLowerCase().includes(needle))
    })
  }, [rows, search, statusFilter])

  const selected = selectedId ? rows.find((row) => String(row.id ?? "") === selectedId) ?? null : null
  const pendingCount = rows.filter((row) => statusOf(row) === "PENDING").length

  const columns: Column<AdminRecord>[] = [
    {
      key: "phone",
      label: "Phone",
      defaultWidth: 220,
      sortValue: phoneName,
      render: (row) => (
        <div className="flex min-w-0 items-center gap-2.5 py-0.5">
          <IconBadge icon={Phone20Regular} size="sm" />
          <div className="min-w-0">
            <div className="truncate font-medium text-foreground">{phoneName(row)}</div>
            <div className="truncate text-xs text-muted-foreground">App {value(recordValue(row.device_info), "appVersion")}</div>
          </div>
        </div>
      ),
    },
    {
      key: "employee_name",
      label: "Employee",
      defaultWidth: 180,
      render: (row) => {
        const active = statusOf(row) === "ACTIVE"
        return (
          <div className="min-w-0">
            <div className="truncate text-foreground">{value(row, "employee_name")}</div>
            {!active && row.last_employee_name ? <div className="truncate text-xs text-muted-foreground">Last: {value(row, "last_employee_name")}</div> : null}
          </div>
        )
      },
    },
    {
      key: "status",
      label: "Status",
      defaultWidth: 110,
      render: (row) => <RecordStatusTag status={String(row.status ?? "unknown")} />,
    },
    { key: "last_seen_at", label: "Last seen", defaultWidth: 150, render: (row) => <span className="whitespace-nowrap tabular-nums">{value(row, "last_seen_at")}</span> },
  ]

  const selectedIdValue = selected ? String(selected.id ?? "") : ""
  const selectedStatus = selected ? statusOf(selected) : ""
  const selectedInfo = recordValue(selected?.device_info)
  const history = selectedIdValue ? historyById[selectedIdValue] : undefined

  return (
    <div className="min-w-0">
      <PageShellToolbar
        search={
          <FluentSearchBox
            size="small"
            className="w-full !max-w-none"
            aria-label="Search registered phones"
            placeholder="Employee, phone, installation ID…"
            value={search}
            onChange={(_event, data) => setSearch(data.value)}
          />
        }
        filters={
          <PageShellField label="Status">
            <FluentSelect ariaLabel="Phone status" size="small" value={statusFilter} onChange={setStatusFilter} options={statusOptions} />
          </PageShellField>
        }
        activeFilters={statusFilter
          ? [{ key: "status", label: `Status: ${statusOptions.find((option) => option.value === statusFilter)?.label ?? statusFilter}`, clear: () => setStatusFilter("") }]
          : []}
        summary={loading ? "Loading…" : `${visibleRows.length} phone${visibleRows.length === 1 ? "" : "s"}${pendingCount ? ` · ${pendingCount} pending` : ""}`}
        onRefresh={() => void load()}
        refreshing={loading}
        refreshLabel="Refresh device registrations"
      />
      {error && !selected ? (
        <p role="alert" className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700 sm:px-6 dark:border-rose-900/60 dark:bg-rose-950/25 dark:text-rose-300">{error}</p>
      ) : null}
      <ResizableTable<AdminRecord>
        {...ATTENDANCE_TABLE_PROPS}
        title="Registered phones"
        data={visibleRows}
        columns={columns}
        getRowId={(row, index) => String(row.id ?? index)}
        loading={loading}
        itemsPerPage={20}
        onRowSelect={(_id, row) => { if (row) setSelectedId(String(row.id ?? "")) }}
        storageKey="attendance-mobile-phones"
        emptyContent={
          <div className="flex min-h-32 flex-col items-center justify-center gap-3 whitespace-normal px-6 py-8 text-center">
            <IconBadge icon={Phone20Regular} size="empty" tone="muted" />
            <p className="text-sm font-semibold text-foreground">{rows.length ? "No phones match these filters" : "No device requests"}</p>
          </div>
        }
      />

      <AppDrawer
        open={selected !== null}
        onOpenChange={(open) => { if (!open) { setSelectedId(null); setError(null) } }}
        size="sm"
        icon={<Phone20Regular />}
        title={selected ? phoneName(selected) : "Phone"}
        headerAside={selected ? <RecordStatusTag status={String(selected.status ?? "unknown")} /> : null}
        busy={releasingId !== null || approvingId !== null}
        footer={selected && canRelease && (selectedStatus === "PENDING" || selectedStatus === "ACTIVE") ? (
          <div className="flex flex-wrap justify-end gap-2">
            {selectedStatus === "PENDING" ? (
              <>
                <Button type="button" variant="outline" disabled={releasingId === selectedIdValue} onClick={() => setConfirmAction({ id: selectedIdValue, kind: "release" })}>
                  {releasingId === selectedIdValue ? "Rejecting…" : "Reject request"}
                </Button>
                <Button type="button" disabled={approvingId === selectedIdValue} onClick={() => setConfirmAction({ id: selectedIdValue, kind: "approve" })}>
                  {approvingId === selectedIdValue ? "Approving…" : "Approve device"}
                </Button>
              </>
            ) : (
              <Button type="button" variant="destructive" disabled={releasingId === selectedIdValue} onClick={() => setConfirmAction({ id: selectedIdValue, kind: "release" })}>
                {releasingId === selectedIdValue ? "Releasing…" : "Release device"}
              </Button>
            )}
          </div>
        ) : undefined}
      >
        {selected ? (
          <div className="grid gap-5">
            {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              {[
                ["Employee", value(selected, "employee_name")],
                ...(selectedStatus !== "ACTIVE" && selected.last_employee_name ? [["Last employee", value(selected, "last_employee_name")]] : []),
                ["Platform", value(selectedInfo, "platform")],
                ["Model", value(selectedInfo, "deviceModel")],
                ["App version", value(selectedInfo, "appVersion")],
                ["Last seen", value(selected, "last_seen_at")],
                ...(selectedStatus !== "ACTIVE" && selected.release_reason ? [["Last release reason", value(selected, "release_reason")]] : []),
              ].map(([label, text]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="mt-0.5 wrap-break-word font-medium text-foreground">{text}</dd>
                </div>
              ))}
              <div className="col-span-2 min-w-0">
                <dt className="text-xs text-muted-foreground">Installation ID</dt>
                <dd className="mt-0.5 break-all font-mono text-xs text-foreground">{value(selected, "device_identifier")}</dd>
              </div>
            </dl>

            {canRelease && (selectedStatus === "PENDING" || selectedStatus === "ACTIVE") ? (
              <label className="grid gap-1.5 text-sm">
                <span className="text-xs font-medium text-muted-foreground">
                  {selectedStatus === "PENDING" ? "Reason to reject (required to reject)" : "Release reason (required)"}
                </span>
                <Textarea
                  value={reasonById[selectedIdValue] ?? ""}
                  onChange={(event) => setReasonById((previous) => ({ ...previous, [selectedIdValue]: event.target.value }))}
                  maxLength={500}
                  aria-label={selectedStatus === "PENDING" ? `Reason to reject device request ${selectedIdValue}` : `Reason to release device ${selectedIdValue}`}
                  placeholder={selectedStatus === "PENDING" ? "Reason to reject request" : "Required release reason"}
                  className="min-h-16 text-sm"
                />
              </label>
            ) : null}

            <section className="grid gap-2 border-t border-border pt-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">History</h3>
                <Button type="button" variant="outline" size="sm" icon={<History20Regular />} disabled={historyLoadingId === selectedIdValue} onClick={() => void toggleHistory(selectedIdValue)}>
                  {historyLoadingId === selectedIdValue ? "Loading…" : history ? "Hide history" : "View history"}
                </Button>
              </div>
              {history ? (
                <ol className="grid gap-2 border-l border-border pl-3 text-xs">
                  {history.map((entry) => (
                    <li key={String(entry.id)}>
                      <span className="font-semibold">{value(entry, "action")}</span> · {value(entry, "created_at")} · {value(entry, "reason")}
                    </li>
                  ))}
                  {history.length === 0 ? <li className="text-muted-foreground">No audit events.</li> : null}
                </ol>
              ) : null}
            </section>
          </div>
        ) : null}
      </AppDrawer>

      <Dialog open={confirmAction !== null} onOpenChange={(_, data) => { if (!data.open) setConfirmAction(null) }}>
        <DialogSurface><DialogBody><DialogTitle>{confirmAction?.kind === "approve" ? "Approve attendance phone?" : "Remove attendance phone?"}</DialogTitle>
          <DialogContent>{confirmAction?.kind === "approve" ? "Verify the employee and phone in person before approving. The employee will then be able to punch on this phone." : "This phone will no longer be approved for attendance. A replacement needs a new approval."}</DialogContent>
          <DialogActions><FluentButton appearance="secondary" onClick={() => setConfirmAction(null)}>Cancel</FluentButton><FluentButton appearance="primary" onClick={() => { const action = confirmAction; setConfirmAction(null); if (action?.kind === "approve") void approve(action.id); else if (action) void release(action.id) }}>Confirm</FluentButton></DialogActions>
        </DialogBody></DialogSurface>
      </Dialog>
    </div>
  )
}
