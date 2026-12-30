"use client"

import * as React from "react"
import { ArrowClockwise16Regular } from "@fluentui/react-icons"

import { ATTENDANCE_TABLE_PROPS, AttendanceListError } from "@/components/dashboard/attendance-ops-ui"
import { RecordStatusTag } from "@/components/dashboard/employee-profile/profile-kit"
import { PageShellBody } from "@/components/dashboard/page-shell"
import { PageShellToolbar } from "@/components/dashboard/page-shell-toolbar"
import { readToken, useSetupData } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { Button } from "@/components/ui/button"
import { FluentSelect } from "@/components/ui/fluent-select"
import { ResizableTable, type Column } from "@/components/ui/resizable-table"
import { adminRequest } from "@/lib/admin-api"

import { HistoricalSourcePayrollCorrection } from "../historical-source-payroll-correction"
import { ARREARS_PATH, errorText, formatArrearsAmount, type AdjustmentOverviewData, type AdjustmentOverviewRow } from "./arrears-kit"

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-8 text-center text-sm text-muted-foreground">{children}</p>
}

const countLabel = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

/* ---------- Balances & aging ---------- */

type BalanceRow = AdjustmentOverviewRow & { company_id: number; company?: string }

export function ArrearsBalancesPanel({ canExport }: { canExport: boolean }) {
  const [assigned, setAssigned] = React.useState(false)
  const overview = useSetupData((token) => adminRequest<AdjustmentOverviewData[]>(`${ARREARS_PATH}/overview?assigned_companies=${assigned}`, { token }),
    true, String(assigned))
  const rows: BalanceRow[] = (Array.isArray(overview.data) ? overview.data : []).flatMap((company) =>
    company.rows.map((row) => ({ ...row, company_id: company.company_id, company: company.company })))
  const money = (key: keyof AdjustmentOverviewRow, label: string): Column<BalanceRow> => ({
    key, label, numeric: true, defaultWidth: 150,
    sortValue: (row) => Number(row[key]),
    render: (row) => <span className="whitespace-nowrap tabular-nums">{formatArrearsAmount(row.currency, String(row[key]))}</span>,
  })
  const count = (key: "pending" | "suspended" | "disputed" | "completed", label: string): Column<BalanceRow> => ({
    key, label, numeric: true, defaultWidth: 110, render: (row) => <span className="tabular-nums">{row[key]}</span>,
  })
  const columns: Column<BalanceRow>[] = [
    {
      key: "kind", label: "Type", defaultWidth: assigned ? 220 : 140,
      render: (row) => assigned
        ? <div className="min-w-0"><div className="font-medium">{row.kind}</div><div className="text-xs text-muted-foreground">{row.company}</div></div>
        : <span className="font-medium">{row.kind}</span>,
    },
    money("outstanding", "Outstanding"),
    money("current", "Current"),
    money("days_1_30", "1–30 days"),
    money("days_31_60", "31–60 days"),
    money("days_61_90", "61–90 days"),
    money("over_90", "Over 90 days"),
    money("settled", "Settled to date"),
    count("pending", "Pending"),
    count("suspended", "Suspended"),
    count("disputed", "Disputed"),
    count("completed", "Completed"),
  ]

  return (
    <>
      <PageShellToolbar
        view={canExport ? (
          <FluentSelect ariaLabel="Reporting companies" size="small" className="w-48" value={String(assigned)}
            onChange={(value) => setAssigned(value === "true")}
            options={[{ value: "false", label: "Active company" }, { value: "true", label: "Assigned companies" }]} />
        ) : undefined}
        onRefresh={() => void overview.reload()}
        refreshing={overview.loading}
      />
      <AttendanceListError>{overview.error}</AttendanceListError>
      <PageShellBody flush>
        <ResizableTable
          {...ATTENDANCE_TABLE_PROPS}
          title="Adjustment balances"
          data={rows}
          columns={columns}
          getRowId={(row) => `${row.company_id}:${row.kind}:${row.currency}`}
          itemsPerPage={20}
          loading={overview.loading && !overview.data}
          storageKey="payroll-arrears-balances"
          emptyContent={<Empty>No adjustment balances to show.</Empty>}
        />
      </PageShellBody>
    </>
  )
}

/* ---------- Closed payroll source corrections ---------- */

type SourceReviewItem = {
  source: "ATTENDANCE" | "LEAVE" | "OVERTIME"; requestId: number; employeeId: number; employeeNumber: string
  sourceDate: string; periodCode: string; periodId?: number; reviewReason?: string
}
const SOURCE_NAMES: Record<SourceReviewItem["source"], string> = { ATTENDANCE: "Attendance", LEAVE: "Leave", OVERTIME: "Overtime" }

export function ArrearsSourceCorrectionsPanel() {
  const queue = useSetupData((token) => adminRequest<SourceReviewItem[]>(`${ARREARS_PATH}/historical-review`, { token }))
  const items = queue.data ?? []
  const columns: Column<SourceReviewItem>[] = [
    { key: "employeeNumber", label: "Employee no.", defaultWidth: 140, render: (item) => <span className="font-medium">{item.employeeNumber}</span> },
    { key: "source", label: "Source", defaultWidth: 120, render: (item) => SOURCE_NAMES[item.source] },
    { key: "sourceDate", label: "Date", defaultWidth: 120 },
    { key: "periodCode", label: "Payroll period", defaultWidth: 140 },
    { key: "reviewReason", label: "Why it needs review", defaultWidth: 320, sortable: false, render: (item) => item.reviewReason || "—" },
    {
      key: "actions", label: "Action", defaultWidth: 200, sortable: false,
      render: (item) => (
        <HistoricalSourcePayrollCorrection
          source={item.source === "ATTENDANCE"
            ? { kind: item.source, employeeId: item.employeeId, workDate: item.sourceDate, periodId: item.periodId }
            : { kind: item.source, employeeId: item.employeeId, requestId: item.requestId, periodId: item.periodId }}
          onSaved={() => void queue.reload()} />
      ),
    },
  ]

  return (
    <>
      <PageShellToolbar
        summary={queue.data ? countLabel(items.length, "correction waiting", "corrections waiting") : null}
        onRefresh={() => void queue.reload()}
        refreshing={queue.loading}
      />
      <AttendanceListError>{queue.error}</AttendanceListError>
      <PageShellBody flush>
        <ResizableTable
          {...ATTENDANCE_TABLE_PROPS}
          title="Closed payroll source corrections"
          data={items}
          columns={columns}
          getRowId={(item) => `${item.source}-${item.requestId}-${item.periodCode}`}
          itemsPerPage={20}
          loading={queue.loading && !queue.data}
          storageKey="payroll-arrears-source-corrections"
          emptyContent={<Empty>No source corrections are waiting for payroll review.</Empty>}
        />
      </PageShellBody>
    </>
  )
}

/* ---------- Generation jobs ---------- */

type AdjustmentJob = {
  id: number; employee: string; period: string; status: string; error: string | null
  result: { arrears: number; recoveries: number; periods_to_review: number[] } | null
}

export function ArrearsGenerationJobsPanel({ revision }: { revision: number }) {
  const [retrying, setRetrying] = React.useState<number | null>(null)
  const [error, setError] = React.useState("")
  const jobs = useSetupData((token) => adminRequest<AdjustmentJob[]>(`${ARREARS_PATH}/jobs`, { token }), true, String(revision))
  const items = jobs.data ?? []

  async function retry(id: number) {
    setRetrying(id)
    setError("")
    try {
      await adminRequest(`${ARREARS_PATH}/jobs/${id}/retry`, { token: readToken(), method: "POST" })
      await jobs.reload()
    } catch (cause) {
      setError(errorText(cause, "The adjustment job could not be retried."))
    } finally {
      setRetrying(null)
    }
  }

  const columns: Column<AdjustmentJob>[] = [
    { key: "employee", label: "Employee", defaultWidth: 220, render: (job) => <span className="font-medium">{job.employee}</span> },
    { key: "period", label: "Starting period", defaultWidth: 160 },
    {
      key: "status", label: "Status", defaultWidth: 130,
      render: (job) => <RecordStatusTag status={job.status} tone={job.status === "FAILED" ? "danger" : job.status === "COMPLETED" ? "success" : undefined} />,
    },
    {
      key: "result", label: "Result", defaultWidth: 320, sortable: false,
      render: (job) => job.error
        ? <span className="text-destructive">{job.error}</span>
        : job.result
          ? `${job.result.arrears} arrears · ${job.result.recoveries} recovery proposals · ${job.result.periods_to_review.length} periods to review`
          : "—",
    },
    {
      key: "actions", label: "Action", defaultWidth: 110, sortable: false,
      render: (job) => job.status === "FAILED" ? (
        <Button variant="outline" size="sm" className="max-lg:!min-h-9" disabled={retrying !== null} onClick={() => void retry(job.id)}>
          <ArrowClockwise16Regular aria-hidden="true" />{retrying === job.id ? "Retrying…" : "Retry"}
        </Button>
      ) : null,
    },
  ]

  return (
    <>
      <PageShellToolbar
        summary={jobs.data ? countLabel(items.length, "job", "jobs") : null}
        onRefresh={() => void jobs.reload()}
        refreshing={jobs.loading}
        refreshLabel="Refresh jobs"
      />
      <AttendanceListError>{error || jobs.error}</AttendanceListError>
      <PageShellBody flush>
        <ResizableTable
          {...ATTENDANCE_TABLE_PROPS}
          title="Generation jobs"
          data={items}
          columns={columns}
          getRowId={(job) => String(job.id)}
          itemsPerPage={20}
          loading={jobs.loading && !jobs.data}
          storageKey="payroll-arrears-generation-jobs"
          emptyContent={<Empty>No adjustment jobs queued.</Empty>}
        />
      </PageShellBody>
    </>
  )
}
