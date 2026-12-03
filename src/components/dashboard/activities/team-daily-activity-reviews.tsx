"use client"

import * as React from "react"
import { FieldVisitReferences, type FieldVisitReference } from "./field-visit-references"
import { Badge, Button, Spinner, Textarea } from "@fluentui/react-components"
import { ArrowClockwiseRegular, CheckmarkRegular, ArrowReplyRegular, DismissRegular, PeopleCheckmarkRegular } from "@fluentui/react-icons"
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell"
import { getManagerActivityReport, listManagerPendingActivityReviews, reviewManagerActivityReport, type AdminRecord } from "@/lib/admin-api"
import { readKpiToken } from "@/lib/kpi-session"

type Report = { fieldVisits: FieldVisitReference[]; id: number; employeeId: number; activityDate: string; status: string; employeeSnapshot?: Record<string, unknown>; entries: Array<{ id: number; title: string; description: string; status: string; kpi_assignment_name?: string | null }> }
function asReport(value: AdminRecord): Report { return { fieldVisits: Array.isArray(value.field_visits) ? value.field_visits as FieldVisitReference[] : [], id: Number(value.id), employeeId: Number(value.employeeId), activityDate: String(value.activityDate ?? ""), status: String(value.status ?? ""), employeeSnapshot: value.employeeSnapshot as Record<string, unknown> | undefined, entries: Array.isArray(value.entries) ? value.entries as Report["entries"] : [] } }
function employeeName(report: Report) { return String(report.employeeSnapshot?.full_name ?? report.employeeSnapshot?.name ?? `Employee #${report.employeeId}`) }

export function TeamDailyActivityReviews() {
  const [reports, setReports] = React.useState<Report[]>([])
  const [selected, setSelected] = React.useState<Report | null>(null)
  const [comments, setComments] = React.useState("")
  const [loading, setLoading] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")
  const load = React.useCallback(async () => {
    const token = readKpiToken()
    if (!token) { setError("Sign in to review team activities."); setLoading(false); return }
    setLoading(true)
    try { setReports((await listManagerPendingActivityReviews(token, { limit: 100 })).map(asReport)); setError("") }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Team activities could not be loaded.") }
    finally { setLoading(false) }
  }, [])
  React.useEffect(() => { void load() }, [load])
  async function openReport(id: number) {
    const token = readKpiToken()
    if (!token) return
    setBusy(true); setError("")
    try { const row = await getManagerActivityReport(token, id); if (!row) throw new Error("The report was not found."); setSelected(asReport(row)); setComments("") }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The report could not be opened.") }
    finally { setBusy(false) }
  }
  async function review(decision: "APPROVE" | "RETURN" | "REJECT") {
    const token = readKpiToken()
    if (!token || !selected) return
    if (!comments.trim()) { setError("Enter a review comment before submitting your decision."); return }
    setBusy(true); setError("")
    try { await reviewManagerActivityReport(token, selected.id, { decision, comments: comments.trim() }); setSelected(null); await load() }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The review could not be submitted.") }
    finally { setBusy(false) }
  }
  return <PageShell>
    <PageShellHeader icon={PeopleCheckmarkRegular} title="Team daily reports" description="Review each employee's daily report as a whole. Open individual activities when details need attention." stats={loading ? undefined : [{ label: "Awaiting review", value: reports.length, tone: reports.length ? "warning" : "success" }]} actions={<Button icon={<ArrowClockwiseRegular />} onClick={() => void load()} disabled={loading}>Refresh</Button>} />
    <PageShellBody><div className="flex min-w-0 flex-col gap-5">
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {loading ? <div className="flex items-center gap-2 py-8"><Spinner size="small" /> Loading reports…</div> : <div className="grid gap-5 lg:grid-cols-[minmax(16rem,0.4fr)_minmax(0,1fr)]">
      <section aria-label="Reports awaiting review" className="space-y-2"><h2 className="font-semibold">Awaiting review ({reports.length})</h2>{reports.length === 0 ? <p className="text-sm text-muted-foreground">No daily reports are awaiting review.</p> : <ul className="divide-y divide-border border-y border-border">{reports.map((report) => <li key={report.id}><button type="button" onClick={() => void openReport(report.id)} className="w-full px-2 py-3 text-left hover:bg-muted/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"><span className="block font-medium">{employeeName(report)}</span><span className="text-sm text-muted-foreground">{report.activityDate} · {report.entries.length + report.fieldVisits.length} activities</span></button></li>)}</ul>}</section>
      <section aria-label="Selected daily report" className="min-w-0 space-y-4">{selected ? <><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-lg font-semibold">{employeeName(selected)}</h2><p className="text-sm text-muted-foreground">{selected.activityDate} · {selected.entries.length} activities</p></div><Badge appearance="outline">{selected.status.replaceAll("_", " ")}</Badge></div><ul className="divide-y divide-border border-y border-border">{selected.entries.map((entry) => <li key={entry.id} className="space-y-1 py-3"><div className="flex flex-wrap items-center gap-2"><strong>{entry.title}</strong><Badge appearance="outline">{entry.status.replaceAll("_", " ")}</Badge></div><p className="whitespace-pre-wrap text-sm text-muted-foreground">{entry.description}</p>{entry.kpi_assignment_name && <p className="text-sm text-primary">Supports KPI: {entry.kpi_assignment_name}</p>}</li>)}</ul><FieldVisitReferences visits={selected.fieldVisits} manager /><Textarea aria-label="Manager review comments" placeholder="Explain your review decision" rows={3} value={comments} onChange={(_, data) => setComments(data.value)} /><div className="flex flex-wrap justify-end gap-2"><Button icon={<DismissRegular />} onClick={() => void review("REJECT")} disabled={busy}>Reject</Button><Button icon={<ArrowReplyRegular />} onClick={() => void review("RETURN")} disabled={busy}>Return for correction</Button><Button appearance="primary" icon={<CheckmarkRegular />} onClick={() => void review("APPROVE")} disabled={busy}>Approve report</Button></div><p className="text-xs text-muted-foreground">Daily report approval confirms the recorded work; it does not approve or calculate a KPI result.</p></> : <p className="text-sm text-muted-foreground">Choose a report to see its activities and linked KPIs.</p>}</section>
    </div>}
    </div></PageShellBody>
  </PageShell>
}
