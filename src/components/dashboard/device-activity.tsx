"use client"

import { useCallback, useState, type ReactNode } from "react"
import { HistoryIcon, ScanSearchIcon } from "lucide-react"
import { FluentSearchBox } from "@/components/common/fluent-search-box"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { FluentSelect } from "@/components/ui/fluent-select"
import {
  inspectAccessReconciliationDevice,
  listAccessDeviceAuditLogs,
  listAccessDeviceScopedCommandLogs,
  listAccessReconciliationOperations,
  listHikvisionAttendanceSyncHistoryPage,
  listHikvisionDeviceAttendanceLogsPage,
  listHikvisionSyncLogs,
  retryDeviceReconciliationOperation,
  type AccessReconciliationInspection,
  type AccessReconciliationOperation,
  type AdminRecord,
} from "@/lib/admin-api"
import { readStoredSessionTokens } from "@/lib/session-client"
import { DEVICE_RECORD_PAGE_SIZE, DeviceRecordTable, DeviceStatusTag, useDeviceRecords } from "./device-record-table"

export function deviceRecordText(row: AdminRecord, ...keys: string[]) {
  for (const key of keys) {
    const value = row[key]
    if (typeof value === "number" || (typeof value === "string" && value.trim())) return String(value)
    if (typeof value === "boolean") return value ? "Yes" : "No"
  }
  return "—"
}

function actionLabel(row: AdminRecord) {
  if (row.endpoint === "/ISAPI/System/reboot") return "Restart device"
  return deviceRecordText(row, "action", "command_type", "commandType", "sync_type")
}

function time(row: AdminRecord, ...keys: string[]) {
  const value = deviceRecordText(row, ...keys)
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

export function DeviceAttendanceRecords({ deviceId }: { deviceId: string }) {
  const [employeeNo, setEmployeeNo] = useState("")
  const [filter, setFilter] = useState("")
  return (
    <AttendanceTable
      key={filter}
      deviceId={deviceId}
      employeeNo={filter}
      toolbar={
        <form
          className="flex w-full flex-wrap items-center gap-2 sm:w-auto"
          onSubmit={(event) => {
            event.preventDefault()
            setFilter(employeeNo.trim())
          }}
        >
          <FluentSearchBox
            size="small"
            className="min-w-0 flex-1 sm:w-56 sm:flex-none"
            aria-label="Device employee number"
            placeholder="Device employee number…"
            value={employeeNo}
            onChange={(_event, data) => setEmployeeNo(data.value)}
          />
          <Button variant="outline" size="sm" type="submit">
            Filter
          </Button>
        </form>
      }
    />
  )
}

function AttendanceTable({ deviceId, employeeNo, toolbar }: { deviceId: string; employeeNo: string; toolbar: ReactNode }) {
  const load = useCallback(
    (token: string, page: number) =>
      listHikvisionDeviceAttendanceLogsPage(token, deviceId, {
        page,
        limit: DEVICE_RECORD_PAGE_SIZE,
        employee_no: employeeNo || undefined,
      }),
    [deviceId, employeeNo],
  )
  const records = useDeviceRecords(load)
  return (
    <DeviceRecordTable
      label="Attendance records"
      records={records}
      rowKey={(row) => String(row.id)}
      flush
      toolbar={toolbar}
      columns={[
        { label: "Time", render: (row) => time(row, "event_time", "eventTime") },
        { label: "Employee", render: (row) => deviceRecordText(row, "employee_name", "employeeName") },
        { label: "Number", render: (row) => deviceRecordText(row, "employee_no", "employeeNo") },
        { label: "Event", render: (row) => deviceRecordText(row, "attendance_status", "event_type") },
        { label: "Verification", render: (row) => deviceRecordText(row, "verify_mode") },
        { label: "Processing", render: (row) => <DeviceStatusTag value={deviceRecordText(row, "processing_status")} /> },
      ]}
    />
  )
}

const histories = {
  audit: "Audit trail",
  commands: "Device commands",
  sync: "Synchronization history",
  attendance: "Attendance sync history",
} as const
type History = keyof typeof histories

export function DeviceActivity({ deviceId, hikvision }: { deviceId: string; hikvision: boolean }) {
  const [history, setHistory] = useState<History>("audit")
  return (
    <HistoryTable
      key={history}
      deviceId={deviceId}
      history={history}
      toolbar={
        <FluentSelect
          ariaLabel="History type"
          size="small"
          className="w-full sm:w-56"
          value={history}
          onChange={(value) => setHistory(value as History)}
          options={Object.entries(histories)
            .filter(([key]) => hikvision || key === "audit" || key === "commands")
            .map(([value, label]) => ({ value, label }))}
        />
      }
    />
  )
}

function HistoryTable({ deviceId, history, toolbar }: { deviceId: string; history: History; toolbar: ReactNode }) {
  const load = useCallback(
    (token: string, page: number) => {
      const params = { page, limit: DEVICE_RECORD_PAGE_SIZE }
      switch (history) {
        case "audit":
          return listAccessDeviceAuditLogs(token, deviceId, params)
        case "commands":
          return listAccessDeviceScopedCommandLogs(token, deviceId, params)
        case "sync":
          return listHikvisionSyncLogs(token, { ...params, deviceId: Number(deviceId) })
        case "attendance":
          return listHikvisionAttendanceSyncHistoryPage(token, deviceId, params)
      }
    },
    [deviceId, history],
  )
  const records = useDeviceRecords(load)
  const [selected, setSelected] = useState<AdminRecord | null>(null)
  return (
    <>
      <DeviceRecordTable
        label={histories[history]}
        records={records}
        rowKey={(row) => String(row.id)}
        flush
        toolbar={toolbar}
        onRowClick={setSelected}
        columns={[
          { label: "Time", render: (row) => time(row, "started_at", "created_at", "createdAt") },
          {
            label: "Action",
            render: actionLabel,
          },
          { label: "Status", render: (row) => <DeviceStatusTag value={deviceRecordText(row, "status")} /> },
          {
            label: "Details",
            render: (row) => (
              <Button size="sm" variant="ghost" onClick={() => setSelected(row)}>
                View details
              </Button>
            ),
          },
        ]}
      />
      {selected && (
        <AppDrawer
          open
          onOpenChange={(open) => {
            if (!open) setSelected(null)
          }}
          title={histories[history]}
          icon={<HistoryIcon />}
          footer={<Button variant="outline" onClick={() => setSelected(null)}>Close</Button>}
        >
          <dl className="grid grid-cols-1 gap-x-4 gap-y-3 text-sm sm:grid-cols-2">
            {[
              ["Action", actionLabel(selected)],
              ["Endpoint", deviceRecordText(selected, "endpoint")],
              ["Status", deviceRecordText(selected, "status")],
              ["Started", time(selected, "started_at", "created_at", "createdAt")],
              ["Completed", time(selected, "completed_at", "completedAt")],
              [
                "Employee",
                deviceRecordText(selected, "employee_name", "employeeName", "employee_no", "employeeNo"),
              ],
              ["Direction", deviceRecordText(selected, "direction")],
              ["Records received", deviceRecordText(selected, "records_received")],
              ["Records failed", deviceRecordText(selected, "records_failed")],
              [
                "Result",
                deviceRecordText(
                  selected,
                  "message",
                  "error_message",
                  "errorMessage",
                  "failure_reason",
                  "failureReason",
                ),
              ],
            ]
              .filter(([, value]) => value !== "—")
              .map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-[11px] font-medium text-muted-foreground">{label}</dt>
                  <dd className="mt-0.5 break-words">{label === "Status" ? <DeviceStatusTag value={value} /> : value}</dd>
                </div>
              ))}
          </dl>
        </AppDrawer>
      )}
    </>
  )
}

export function DeviceReconciliationOperations({
  deviceId,
  canInspect,
  canRetry,
  canRetryCredential,
}: {
  deviceId: string
  canInspect: boolean
  canRetry: boolean
  canRetryCredential: boolean
}) {
  const load = useCallback(
    async (token: string, page: number) => {
      const result = await listAccessReconciliationOperations(token, deviceId, page, DEVICE_RECORD_PAGE_SIZE)
      return { rows: result.data, totalPages: null }
    },
    [deviceId],
  )
  const records = useDeviceRecords(load)
  const [busy, setBusy] = useState<number | null>(null)
  const [notice, setNotice] = useState("")
  const [error, setError] = useState("")
  const [inspection, setInspection] = useState<AccessReconciliationInspection | null>(null)

  async function act(row: AccessReconciliationOperation, retry: boolean) {
    const token = readStoredSessionTokens().accessToken
    if (!token) {
      setError("Please sign in again.")
      return
    }
    setBusy(row.id)
    setError("")
    setNotice("")
    try {
      if (retry) {
        await retryDeviceReconciliationOperation(token, deviceId, row.id)
        setNotice(`Operation ${row.id} queued for retry.`)
        records.refresh()
      } else {
        setInspection(await inspectAccessReconciliationDevice(token, row.id, deviceId))
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not complete the operation.")
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="space-y-3 border-t border-border pt-5" aria-label="Access reconciliation">
      <h2 className="text-sm font-semibold text-foreground">Access reconciliation</h2>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      <DeviceRecordTable
        label="Reconciliation operations"
        records={records}
        rowKey={(row) => row.id}
        columns={[
          { label: "Operation", render: (row) => row.reason.replaceAll("_", " ") },
          { label: "Employee", render: (row) => row.unresolved_employee_no ?? row.employee_id ?? "—" },
          { label: "Status", render: (row) => <DeviceStatusTag value={row.status} /> },
          { label: "Result", render: (row) => row.last_error ?? "—" },
          {
            label: "Actions",
            render: (row) => (
              <div className="flex flex-wrap justify-end gap-1">
                {canInspect && row.employee_id !== null && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => void act(row, false)}
                  >
                    Inspect
                  </Button>
                )}
                {canRetry &&
                  row.status === "RETRY" &&
                  (row.reason !== "CREDENTIAL_STATUS" || canRetryCredential) && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy !== null}
                      onClick={() => void act(row, true)}
                    >
                      Retry
                    </Button>
                  )}
              </div>
            ),
          },
        ]}
      />
      {inspection && (
        <AppDrawer
          open
          onOpenChange={(open) => {
            if (!open) setInspection(null)
          }}
          title="Inspect device access"
          icon={<ScanSearchIcon />}
          description={inspection.warning}
          footer={<Button variant="outline" onClick={() => setInspection(null)}>Close</Button>}
        >
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">Employee number {inspection.desired.employee_no ?? "unavailable"}</p>
            <h3 className="font-semibold">Expected access</h3>
            {inspection.desired.desired_rights.length ? (
              <ul className="list-disc pl-5">
                {inspection.desired.desired_rights.map((right) => (
                  <li key={`${right.door_no}-${right.template_no}`}>
                    {right.door_name} · {right.template_name}
                  </li>
                ))}
              </ul>
            ) : (
              <p>No expected door access.</p>
            )}
            {inspection.desired.issues.map((issue) => (
              <p key={issue}>{issue}</p>
            ))}
            <h3 className="border-t border-border pt-3 font-semibold">Observed access</h3>
            {inspection.observed?.exists ? (
              <ul className="list-disc pl-5">
                {inspection.observed.right_plan.map((right) => (
                  <li key={`${right.door_no}-${right.plan_template_no}`}>
                    Door {right.door_no} · Schedule {right.plan_template_no}
                  </li>
                ))}
              </ul>
            ) : (
              <p>No device user was observed.</p>
            )}
          </div>
        </AppDrawer>
      )}
    </section>
  )
}
