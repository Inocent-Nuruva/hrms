"use client"

import * as React from "react"
import { kpiApi } from "@/lib/kpi-api"
import { readKpiToken } from "@/lib/kpi-session"

type Summary = Awaited<ReturnType<typeof kpiApi.dailyWorkSummary>>

export function KpiDailyWorkSummary({ assignmentId }: { assignmentId: number }) {
  const [summary, setSummary] = React.useState<Summary | null>(null)
  const [error, setError] = React.useState("")
  React.useEffect(() => {
    const token = readKpiToken()
    if (!token) return
    let active = true
    void kpiApi.dailyWorkSummary(token, assignmentId)
      .then((result) => { if (active) { setSummary(result); setError("") } })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "Daily work summary unavailable.") })
    return () => { active = false }
  }, [assignmentId])
  return <section className="space-y-2 border-y border-border py-3" aria-label="Linked daily work summary">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Linked daily work</h3><span className="text-sm text-muted-foreground">{summary ? `${summary.total} ${summary.total === 1 ? "activity" : "activities"}` : "Loading…"}</span></div>
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : summary && <>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">{Object.entries(summary.byReportStatus).map(([status, count]) => <span key={status}>{status.replaceAll("_", " ")}: {count}</span>)}</div>
      {summary.recent.length > 0 && <ul className="divide-y divide-border text-sm">{summary.recent.map((entry) => <li key={entry.id} className="flex flex-wrap justify-between gap-x-3 py-1"><span className="font-medium">{entry.title}</span><span className="text-muted-foreground">{entry.activityDate} · {entry.reportStatus.replaceAll("_", " ")}</span></li>)}</ul>}
    </>}
    <p className="text-xs text-muted-foreground">This work is context for the review. It does not set the submitted actual or its score.</p>
  </section>
}
