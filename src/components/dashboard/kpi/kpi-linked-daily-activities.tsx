"use client"

import * as React from "react"
import Link from "next/link"
import { listMyKpiLinkedDailyActivities } from "@/lib/admin-api"
import { readKpiToken } from "@/lib/kpi-session"

type LinkedEntry = Awaited<ReturnType<typeof listMyKpiLinkedDailyActivities>>[number]

export function KpiLinkedDailyActivities({ assignmentId }: { assignmentId: number }) {
  const [entries, setEntries] = React.useState<LinkedEntry[]>([])
  const [error, setError] = React.useState("")
  React.useEffect(() => {
    const token = readKpiToken()
    if (!token) return
    let active = true
    void listMyKpiLinkedDailyActivities(token, assignmentId)
      .then((rows) => { if (active) { setEntries(rows); setError("") } })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "Daily activities could not be loaded.") })
    return () => { active = false }
  }, [assignmentId])
  return <section className="space-y-3 border-t border-border pt-4" aria-label="Linked daily report activities">
    <div className="flex flex-wrap items-end justify-between gap-2"><div><h2 className="font-semibold">Linked daily work</h2><p className="text-sm text-muted-foreground">Activities from daily reports that you linked to this KPI.</p></div><span className="text-sm text-muted-foreground">{entries.length} {entries.length === 1 ? "entry" : "entries"}</span></div>
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : entries.length === 0 ? <p className="text-sm text-muted-foreground">No daily report activities are linked yet. You can link one when recording your daily work.</p> : <ul className="divide-y divide-border border-y border-border">{entries.map((entry) => <li key={entry.id} className="py-3"><div className="flex flex-wrap items-center gap-2"><strong>{entry.title}</strong><span className="text-xs text-muted-foreground">{entry.activityDate} · Daily report {entry.reportStatus.replaceAll("_", " ")}</span></div><p className="mt-1 text-sm text-muted-foreground">{entry.description}</p>{entry.kpiMeasurement && <p className="mt-1 text-sm">KPI measurement: {entry.kpiMeasurement.value !== undefined ? entry.kpiMeasurement.value : `${entry.kpiMeasurement.numerator} completed / ${entry.kpiMeasurement.denominator} eligible`}</p>}</li>)}</ul>}
    <Link href="/dashboard/official-duty/daily-activities" className="inline-block text-sm text-primary">Open daily activities</Link>
    <p className="text-xs text-muted-foreground">When accumulation is configured, approved measurements can suggest a result. You choose the submitted result and your manager approves it.</p>
  </section>
}
