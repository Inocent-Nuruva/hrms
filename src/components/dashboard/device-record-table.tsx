"use client"

import { useEffect, useState, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import {
  StandardTable,
  StandardTableBody,
  StandardTableCell,
  StandardTableHead,
  StandardTableHeader,
  StandardTableRow,
} from "@/components/ui/standard-fluent-table"
import { readStoredSessionTokens } from "@/lib/session-client"

type DeviceRecordPage<T> = { rows: T[]; totalPages: number | null }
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

  return {
    rows: result?.rows ?? [],
    loading,
    error,
    page,
    setPage,
    hasNext:
      result?.totalPages != null ? page < result.totalPages : result?.rows.length === DEVICE_RECORD_PAGE_SIZE,
    refresh: () => setVersion((value) => value + 1),
  }
}

export function DeviceRecordTable<T>({
  label,
  records,
  columns,
  rowKey,
  showEmptyTable = false,
}: {
  label: string
  records: ReturnType<typeof useDeviceRecords<T>>
  columns: { label: string; render: (row: T) => ReactNode }[]
  rowKey: (row: T) => string | number
  showEmptyTable?: boolean
}) {
  const emptyMessage = `No ${label.toLowerCase()} on this page.`
  return (
    <div className="space-y-3">
      {records.loading ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading {label.toLowerCase()}…
        </p>
      ) : records.error ? (
        <p role="alert" className="text-sm text-destructive">
          {records.error}
        </p>
      ) : records.rows.length === 0 && !showEmptyTable ? (
        <p className="text-sm text-muted-foreground">{emptyMessage}</p>
      ) : (
        <div className="overflow-x-auto">
          <StandardTable aria-label={label} className="min-w-full text-sm">
            <StandardTableHeader>
              <StandardTableRow>
                {columns.map((column) => (
                  <StandardTableHead key={column.label}>{column.label}</StandardTableHead>
                ))}
              </StandardTableRow>
            </StandardTableHeader>
            <StandardTableBody>
              {records.rows.length === 0 && (
                <StandardTableRow>
                  <StandardTableCell colSpan={columns.length}>{emptyMessage}</StandardTableCell>
                </StandardTableRow>
              )}
              {records.rows.map((row) => (
                <StandardTableRow key={rowKey(row)}>
                  {columns.map((column) => (
                    <StandardTableCell key={column.label}>{column.render(row)}</StandardTableCell>
                  ))}
                </StandardTableRow>
              ))}
            </StandardTableBody>
          </StandardTable>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {(records.page > 1 || records.hasNext) && (
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={records.loading || records.page === 1}
              onClick={() => records.setPage(records.page - 1)}
            >
              Previous
            </Button>
            <span>Page {records.page}</span>
            <Button
              variant="outline"
              size="sm"
              disabled={records.loading || !records.hasNext}
              onClick={() => records.setPage(records.page + 1)}
            >
              Next
            </Button>
          </>
        )}
        <Button variant="ghost" size="sm" disabled={records.loading} onClick={records.refresh}>
          Refresh
        </Button>
      </div>
    </div>
  )
}
