"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell"
import { Input } from "@/components/ui/input"
import { getAttendanceDailySummaryStatusCounts, type AttendanceDailySummaryStatusCounts } from "@/lib/admin-api"
import { readStoredSessionTokens } from "@/lib/session-client"

const breakdowns = [
  ["primary", "Attendance"], ["punch", "Punches"], ["arrival", "Arrivals"], ["departure", "Departures"],
] as const

export function AttendanceOverviewView() {
  const [date, setDate] = useState("")
  const [result, setResult] = useState<AttendanceDailySummaryStatusCounts>()
  const [error, setError] = useState("")

  useEffect(() => {
    const now = new Date()
    setDate(new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10))
  }, [])

  useEffect(() => {
    if (!date) return
    const token = readStoredSessionTokens().accessToken
    if (!token) return
    const controller = new AbortController()
    void getAttendanceDailySummaryStatusCounts(token, { from_date: date, to_date: date }, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setResult(data) })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Could not load attendance totals.")
      })
    return () => controller.abort()
  }, [date])

  return <PageShell>
    <PageShellHeader title="Attendance Overview" description="Review processed attendance, punch completeness, and punctuality for a selected work date." />
    <PageShellBody className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <label className="grid gap-1.5 text-sm font-medium">Work date<Input type="date" value={date} onChange={(event) => {
          setDate(event.target.value); setResult(undefined); setError("")
        }} /></label>
        <Link href="/dashboard/attendance/daily-summaries" className="text-sm font-medium text-primary underline-offset-4 hover:underline">Open Daily Attendance</Link>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!error && date && !result && <p role="status" className="text-sm text-muted-foreground">Loading attendance totals…</p>}
      {result && <>
        <p className="text-sm text-muted-foreground"><strong className="mr-2 text-2xl text-foreground tabular-nums">{result.total.toLocaleString()}</strong>Processed employee days</p>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {(result.dimensions ? breakdowns : breakdowns.slice(0, 1)).map(([dimension, title]) => {
            const rows = Object.entries(result.dimensions?.[dimension] ?? result.counts).sort(([, left], [, right]) => right - left)
            return <section key={dimension} className="rounded-lg border bg-card p-4">
              <h2 className="mb-3 font-semibold">{title}</h2>
              {rows.length ? <dl className="divide-y">
                {rows.map(([status, count]) => <div key={status} className="flex justify-between gap-3 py-2 text-sm">
                  <dt className="capitalize text-muted-foreground">{status.toLowerCase().replaceAll("_", " ")}</dt>
                  <dd className="font-medium tabular-nums">{count.toLocaleString()}</dd>
                </div>)}
              </dl> : <p className="text-sm text-muted-foreground">No processed records.</p>}
            </section>
          })}
        </div>
      </>}
    </PageShellBody>
  </PageShell>
}
