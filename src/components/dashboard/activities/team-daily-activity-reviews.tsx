"use client"

import * as React from "react"
import { FieldVisitReferences, type FieldVisitReference } from "./field-visit-references"
import { Button, Textarea } from "@fluentui/react-components"
import { ArrowClockwiseRegular, CheckmarkRegular, ArrowReplyRegular, DismissRegular, PeopleCheckmarkRegular } from "@fluentui/react-icons"
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell"
import { DailyReportScopeButton } from "@/components/dashboard/official-duty-menus"
import { ProfileRecordViewToggle, type ProfileRecordView } from "@/components/dashboard/employee-profile/profile-record-views"
import { StatusChip } from "@/components/dashboard/talent-visuals"
import { AppDrawer } from "@/components/ui/app-drawer"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { ResizableTable, type Column } from "@/components/ui/resizable-table"
import { getManagerActivityReport, listManagerPendingActivityReviews, reviewManagerActivityReport, type AdminRecord } from "@/lib/admin-api"
import { readKpiToken } from "@/lib/kpi-session"

type Report = { fieldVisits: FieldVisitReference[]; id: number; employeeId: number; activityDate: string; status: string; employeeSnapshot?: Record<string, unknown>; entries: Array<{ id: number; title: string; description: string; status: string; kpi_assignment_name?: string | null; kpiMeasurement?: { value?: number; numerator?: number; denominator?: number } | null }> }
function asReport(value: AdminRecord): Report { return { fieldVisits: Array.isArray(value.field_visits) ? value.field_visits as FieldVisitReference[] : [], id: Number(value.id), employeeId: Number(value.employeeId), activityDate: String(value.activityDate ?? ""), status: String(value.status ?? ""), employeeSnapshot: value.employeeSnapshot as Record<string, unknown> | undefined, entries: Array.isArray(value.entries) ? value.entries as Report["entries"] : [] } }
function employeeName(report: Report) { return String(report.employeeSnapshot?.full_name ?? report.employeeSnapshot?.name ?? `Employee #${report.employeeId}`) }

export function TeamDailyActivityReviews() {
  const [reports, setReports] = React.useState<Report[]>([])
  const [selected, setSelected] = React.useState<Report | null>(null)
  const [comments, setComments] = React.useState("")
  const [loading, setLoading] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")
  const [query, setQuery] = React.useState("")
  const [view, setView] = React.useState<ProfileRecordView>("list")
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
  const visibleReports = reports.filter((report) =>
    [employeeName(report), report.activityDate, report.status].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
  )
  const columns: Column<Report>[] = [
    {
      key: "employeeId", label: "Employee", defaultWidth: 230,
      render: (report) => <Button appearance="subtle" size="small" className="!min-w-0 !px-0" disabled={busy}
        onClick={(event) => { event.stopPropagation(); void openReport(report.id) }}>{employeeName(report)}</Button>,
    },
    { key: "activityDate", label: "Report date", defaultWidth: 155 },
    { key: "entries", label: "Activities", render: (report) => report.entries.length + report.fieldVisits.length },
    { key: "status", label: "Status", defaultWidth: 155, render: (report) => <StatusChip value={report.status} /> },
  ]

  return (
    <PageShell className="overflow-hidden">
      <PageShellHeader icon={PeopleCheckmarkRegular} title="Team daily reports"
        stats={loading ? undefined : [{ label: "Awaiting review", value: reports.length, tone: reports.length ? "warning" : "success" }]}
        actions={<DailyReportScopeButton team />} />
      {!selected && error ? <p role="alert" className="border-b border-border px-4 py-3 text-sm text-destructive sm:px-6">{error}</p> : null}
      <PageShellBody flush>
        <ResizableTable
          title="Team daily reports"
          data={visibleReports}
          columns={columns}
          loading={loading}
          onRowSelect={(_, report) => { if (report && !busy) void openReport(report.id) }}
          getRowId={(report) => String(report.id)}
          emptyContent={<p className="px-4 py-7 text-center text-sm text-muted-foreground">
            {query ? "No reports match your search." : "No daily reports are awaiting review."}
          </p>}
          layout={view === "cards" ? "cards" : "auto"}
          compact
          modern
          fluent
          showExport={false}
          storageKey="official-duty-team-reports"
          frameClassName="rounded-none border-0 shadow-none"
          toolbarClassName="mb-0 border-b border-border bg-muted/[0.12] px-4 py-2 sm:px-6"
          toolbarStart={<Input aria-label="Search team reports" placeholder="Search team reports" value={query}
            onChange={(event) => setQuery(event.target.value)} className="w-full sm:w-56" />}
          toolbarActions={<>
            <ProfileRecordViewToggle view={view} onChange={setView} label="Team reports" />
            <Button appearance="outline" size="small" icon={<ArrowClockwiseRegular />} aria-label="Refresh reports" disabled={loading} onClick={() => void load()} />
          </>}
        />
      </PageShellBody>
      <AppDrawer
        open={Boolean(selected)}
        onOpenChange={(open) => { if (!open) { setSelected(null); setError("") } }}
        title={selected ? employeeName(selected) : "Daily report"}
        description={selected?.activityDate}
        size="md"
        busy={busy}
        footer={<>
          <Button appearance="secondary" icon={<DismissRegular />} onClick={() => void review("REJECT")} disabled={busy}>Reject</Button>
          <Button appearance="secondary" icon={<ArrowReplyRegular />} onClick={() => void review("RETURN")} disabled={busy}>Return for correction</Button>
          <Button appearance="primary" icon={<CheckmarkRegular />} onClick={() => void review("APPROVE")} disabled={busy}>Approve report</Button>
        </>}
      >
        {selected ? <div className="space-y-4">
          <StatusChip value={selected.status} />
          {selected.entries.length ? <ul className="divide-y divide-border border-y border-border">
            {selected.entries.map((entry) => <li key={entry.id} className="space-y-1 py-3">
              <div className="flex flex-wrap items-center gap-2"><strong>{entry.title}</strong><StatusChip value={entry.status} /></div>
              <p className="whitespace-pre-wrap text-sm text-muted-foreground">{entry.description}</p>
              {entry.kpi_assignment_name && <p className="text-sm text-primary">Supports KPI: {entry.kpi_assignment_name}</p>}
              {entry.kpiMeasurement && <p className="text-sm font-medium">KPI measurement: {entry.kpiMeasurement.value !== undefined ? entry.kpiMeasurement.value : `${entry.kpiMeasurement.numerator} completed / ${entry.kpiMeasurement.denominator} eligible`}</p>}
            </li>)}
          </ul> : null}
          <FieldVisitReferences visits={selected.fieldVisits} manager />
          <FormField label="Manager review comments" required error={error || undefined}
            hint="Daily report approval confirms the recorded work. KPI results are approved separately.">
            <Textarea aria-label="Manager review comments" placeholder="Explain your review decision" rows={3} value={comments}
              onChange={(_, data) => setComments(data.value)} />
          </FormField>
        </div> : null}
      </AppDrawer>
    </PageShell>
  )
}
