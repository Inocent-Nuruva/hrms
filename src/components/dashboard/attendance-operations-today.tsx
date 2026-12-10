"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell"
import { getAttendanceDailySummaryStatusCounts, type AttendanceDailySummaryStatusCounts } from "@/lib/admin-api"
import { readStoredSessionTokens } from "@/lib/session-client"

export function AttendanceOperationsToday() {
  const [data, setData] = useState<AttendanceDailySummaryStatusCounts>()
  const [error, setError] = useState("")
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Dar_es_Salaam", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())
  useEffect(() => {
    const token = readStoredSessionTokens().accessToken
    if (!token) return
    const controller = new AbortController()
    void getAttendanceDailySummaryStatusCounts(token, { from_date: today, to_date: today }, { signal: controller.signal })
      .then(setData).catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Could not load today's attendance.")
      })
    return () => controller.abort()
  }, [today])

  const punch = data?.dimensions?.punch
  const totals = data ? [
    ["Daily records", data.total],
    ["Present", data.dimensions?.primary.PRESENT ?? data.counts.PRESENT ?? 0],
    ["Late arrivals", data.dimensions?.arrival.LATE ?? data.counts.LATE ?? 0],
    ["Missing punches", (punch?.MISSING_CHECK_IN ?? 0) + (punch?.MISSING_CHECK_OUT ?? 0) + (punch?.MISSING_BOTH ?? 0)],
  ] as const : []

  return <PageShell>
    <PageShellHeader title="Today’s attendance" description={today} />
    <PageShellBody className="space-y-4">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!error && !data && <p role="status" className="text-sm text-muted-foreground">Loading attendance…</p>}
      {data && <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{totals.map(([label, value]) => <div key={label} className="rounded border p-4"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-1 text-2xl tabular-nums">{value}</dd></div>)}</dl>}
      <Link href="/dashboard/attendance/daily-summaries" className="text-sm text-primary underline">Review daily records</Link>
    </PageShellBody>
  </PageShell>
}
