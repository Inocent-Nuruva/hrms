"use client"

import { useEffect, useState, type ReactNode } from "react"
import { ArrowClockwise16Regular } from "@fluentui/react-icons"
import { Button } from "@/components/ui/button"
import { ResizableTable, type Column } from "@/components/ui/resizable-table"
import { cn } from "@/lib/utils"
import { readStoredSessionTokens } from "@/lib/session-client"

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
 * modern + compact). `flush` drops the frame and gives the toolbar a full-width
 * strip, for tables that sit edge to edge inside a page card.
 */
export function DeviceRecordTable<T>({
  label,
  records,
  columns,
  rowKey,
  toolbar,
  actions,
  flush = false,
  wrapCells = false,
  onRowClick,
}: {
  label: string
  records: ReturnType<typeof useDeviceRecords<T>>
  columns: { label: string; render: (row: T) => ReactNode; width?: number }[]
  rowKey: (row: T) => string | number
  /** Controls on the left of the toolbar (search, scope…). */
  toolbar?: ReactNode
  /** Buttons on the right of the toolbar, before Refresh. */
  actions?: ReactNode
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
  return (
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
      toolbarStart={toolbar}
      toolbarActions={
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          {actions}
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
        </div>
      }
      className={cn(flush && "[&>div:last-child]:mb-2 [&>div:last-child:not(:has(table))]:px-4 sm:[&>div:last-child:not(:has(table))]:px-6")}
      toolbarClassName={cn(
        "flex-wrap",
        flush && "mb-0 border-b border-border bg-muted/[0.12] px-4 py-2 sm:px-6",
      )}
      frameClassName={flush ? "rounded-none border-0 shadow-none" : undefined}
    />
  )
}
