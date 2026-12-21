"use client"

import { useEffect, useState, type ReactNode } from "react"
import { ArrowClockwise16Regular } from "@fluentui/react-icons"
import { CircleHelpIcon } from "lucide-react"
import { RecordStatusTag, formatStatusLabel, recordStatusTone, type RecordTone } from "@/components/dashboard/employee-profile/profile-kit"
import { PageShellToolbar, type PageShellActiveFilter, type PageShellToolbarAction } from "@/components/dashboard/page-shell-toolbar"
import { Button } from "@/components/ui/button"
import { ResizableTable, type Column } from "@/components/ui/resizable-table"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { readStoredSessionTokens } from "@/lib/session-client"

/**
 * Device, sync and reader states → the shared status tag tone. Words the
 * profile-kit mapping does not know (synced, online, offline…) are mapped
 * here; everything else falls back to `recordStatusTone`.
 */
export function deviceStatusTone(status: string): RecordTone {
  const key = status.trim().toLowerCase().replace(/[_-]+/g, " ")
  if (/^(synced|online|connected|success|successful|healthy|enabled|ready.*)$/.test(key)) return "success"
  if (/^(offline|disconnected|mismatch|unreachable)$/.test(key)) return "danger"
  if (/^(syncing|partial|warning|degraded|retry|queued|needs review|unverified|processing)$/.test(key)) return "warning"
  if (/^(disabled|deleted|unknown|paused|not started)$/.test(key)) return "neutral"
  return recordStatusTone(key)
}

/** Status tag for device workspace tables and details; "—" stays a muted dash. */
export function DeviceStatusTag({ value }: { value: string | null | undefined }) {
  const text = String(value ?? "").trim()
  if (!text || text === "—" || text === "-" || text.toLowerCase() === "null") {
    return <span className="text-muted-foreground">—</span>
  }
  return <RecordStatusTag status={text} label={formatStatusLabel(text)} tone={deviceStatusTone(text)} />
}

/** Small help icon whose tooltip holds an explanation that used to be inline text. */
export function DeviceHelpTip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger
        type="button"
        aria-label={label}
        className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
      >
        <CircleHelpIcon className="size-4" aria-hidden="true" />
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-72 text-left leading-relaxed">
        {children}
      </TooltipContent>
    </Tooltip>
  )
}

type DeviceRecordPage<T> = { rows: T[]; totalPages: number | null; total?: number | null }
export const DEVICE_RECORD_PAGE_SIZE = 20

export function useDeviceRecords<T>(loadPage: (token: string, page: number) => Promise<DeviceRecordPage<T>>) {
  const [page, setPage] = useState(1)
  const [version, setVersion] = useState(0)
  const [result, setResult] = useState<DeviceRecordPage<T>>()
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let current = true
    const token = readStoredSessionTokens().accessToken
    setLoading(true)
    setError("")
    setResult(undefined)
    if (!token) {
      setError("Please sign in again.")
      setLoading(false)
      return
    }
    void loadPage(token, page)
      .then((value) => {
        if (current) setResult(value)
      })
      .catch((cause: unknown) => {
        if (current) setError(cause instanceof Error ? cause.message : "Could not load records.")
      })
      .finally(() => {
        if (current) setLoading(false)
      })
    return () => {
      current = false
    }
  }, [loadPage, page, version])

  const hasNext =
    result?.totalPages != null ? page < result.totalPages : result?.rows.length === DEVICE_RECORD_PAGE_SIZE
  return {
    rows: result?.rows ?? [],
    loading,
    error,
    page,
    setPage,
    hasNext,
    total: result?.total ?? null,
    totalPages: result?.totalPages ?? (hasNext ? page + 1 : page),
    refresh: () => setVersion((value) => value + 1),
  }
}

/**
 * Device workspace tables, in the employee-list look (Fluent ResizableTable,
 * modern + compact). `flush` drops the frame, adds the shared page toolbar and
 * fills the screen height, for tables that sit edge to edge inside a page card.
 */
export function DeviceRecordTable<T>({
  label,
  records,
  columns,
  rowKey,
  search,
  view,
  filters,
  activeFilters,
  onClearFilters,
  actions = [],
  flush = false,
  wrapCells = false,
  onRowClick,
}: {
  label: string
  records: ReturnType<typeof useDeviceRecords<T>>
  columns: { label: string; render: (row: T) => ReactNode; width?: number }[]
  rowKey: (row: T) => string | number
  /** Toolbar parts, shown with `flush`; see `PageShellToolbar`. */
  search?: ReactNode
  view?: ReactNode
  filters?: ReactNode
  activeFilters?: PageShellActiveFilter[]
  onClearFilters?: () => void
  /** Buttons on the right of the toolbar, before Refresh. */
  actions?: PageShellToolbarAction[]
  flush?: boolean
  wrapCells?: boolean
  /** Opens the row's main view. Buttons and links in a cell keep their own click. */
  onRowClick?: (row: T) => void
}) {
  const tableColumns: Column<T>[] = columns.map((column) => ({
    key: column.label === "Actions" || column.label === "Details" ? "actions" : column.label,
    label: column.label,
    defaultWidth: column.width ?? (column.label === "Actions" ? 220 : 140),
    sortable: false,
    render: column.render,
  }))
  const count = records.total ?? (records.totalPages <= 1 ? records.rows.length : null)
  const table = (
    <ResizableTable<T>
      title={label}
      data={records.rows}
      columns={tableColumns}
      getRowId={(row) => String(rowKey(row))}
      loading={records.loading}
      itemsPerPage={DEVICE_RECORD_PAGE_SIZE}
      page={records.page}
      totalPages={records.totalPages}
      totalItems={records.total ?? undefined}
      onPageChange={records.setPage}
      onRowSelect={onRowClick ? (_id, row) => { if (row) onRowClick(row) } : undefined}
      storageKey={`device-records:${label.toLowerCase().replace(/\s+/g, "-")}`}
      compact
      modern
      fluent
      wrapCells={wrapCells}
      showSort={false}
      showExport={false}
      emptyContent={
        records.error ? (
          <span role="alert" className="text-destructive">{records.error}</span>
        ) : (
          `No ${label.toLowerCase()} yet.`
        )
      }
      showToolbar={!flush}
      fillHeight={flush}
      pinFirstColumn={flush}
      toolbarActions={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={records.loading}
            onClick={records.refresh}
            aria-label={`Refresh ${label.toLowerCase()}`}
            title="Refresh"
          >
            <ArrowClockwise16Regular data-icon="inline-start" />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
      }
      className={cn(flush && "[&>div:last-child]:mb-2 [&>div:last-child:not(:has(table))]:px-4 sm:[&>div:last-child:not(:has(table))]:px-6")}
      frameClassName={flush ? "rounded-none border-0 shadow-none" : undefined}
    />
  )
  if (!flush) return table
  return (
    <>
      <PageShellToolbar
        search={search}
        view={view}
        filters={filters}
        activeFilters={activeFilters}
        onClearFilters={onClearFilters}
        summary={records.loading ? "Loading…" : count === null ? undefined : `${count} ${count === 1 ? "record" : "records"}`}
        actions={actions}
        onRefresh={records.refresh}
        refreshing={records.loading}
        refreshLabel={`Refresh ${label.toLowerCase()}`}
      />
      {table}
    </>
  )
}
