"use client"

import * as React from "react"
import { FieldVisitReferences, type FieldVisitReference } from "./field-visit-references"
import { Button, Dropdown, Field, Input, Option, Textarea } from "@fluentui/react-components"
import { UmojaSpinner as Spinner } from "@/components/ui/umoja-loader"
import { AddRegular, ArrowClockwise16Regular, SendRegular, TaskListLtrRegular } from "@fluentui/react-icons"
import { DailyReportScopeButton } from "@/components/dashboard/official-duty-menus"
import { AppDrawer } from "@/components/ui/app-drawer"
import { StatusChip } from "@/components/dashboard/talent-visuals"
import { SelfServicePage } from "@/components/dashboard/self-service/self-service-page"
import { addMyActivityEntry, addMyActivityEvidence, fileToBase64UploadDto, getMyActivitiesToday, getMyActivityReport, listMyActivities, listMyActivityCategories, listMyActivityKpiAssignments, listMyDocuments, submitMyActivityReport, updateMyActivityEntry, uploadMyDocument, type AdminRecord } from "@/lib/admin-api"
import { readKpiToken } from "@/lib/kpi-session"

type Entry = { id: number; title: string; description: string; status: string; outcome?: string | null; deferReason?: string | null; evidence?: { id: number; documentId: number; description?: string | null }[]; kpiAssignmentId: number | null; kpiMeasurement?: { value?: number; numerator?: number; denominator?: number } | null; kpi_assignment_name?: string | null; activity_category_name?: string | null }
type Report = { fieldVisits: FieldVisitReference[]; id: number; activityDate: string; status: string; entries: Entry[]; employeeSummary: string; managerComments: string }
type Category = { id: number; name: string; requiresTime?: boolean; requiresEvidence?: boolean; requiresOutcome?: boolean }
type Assignment = { id: number; name: string; periodLabel: string; activityAggregation?: "manual" | "sum" | "ratio"; measurementUnit?: string }

function asCategory(row: AdminRecord): Category { return { id: Number(row.id), name: String(row.name ?? "Activity"), requiresTime: row.requiresTime === true || row.requires_time === true, requiresEvidence: row.requiresEvidence === true || row.requires_evidence === true, requiresOutcome: row.requiresOutcome === true || row.requires_outcome === true } }
function asReport(value: unknown): Report { const row = value as Record<string, unknown>; return { fieldVisits: Array.isArray(row.field_visits) ? row.field_visits as FieldVisitReference[] : [], id: Number(row.id), activityDate: String(row.activityDate ?? row.activity_date ?? ""), status: String(row.status ?? ""), entries: Array.isArray(row.entries) ? row.entries as Entry[] : [], managerComments: String(row.managerComments ?? row.manager_comments ?? ""), employeeSummary: String(row.employeeSummary ?? row.employee_summary ?? "") } }

export function MyDailyActivityWorkspace() {
  const [report, setReport] = React.useState<Report | null>(null)
  const [selectedReportId, setSelectedReportId] = React.useState<number | null>(null)
  const [addOpen, setAddOpen] = React.useState(false)
  const [history, setHistory] = React.useState<Report[] | null>(null)
  const [historyPage, setHistoryPage] = React.useState(1)
  const [historyLoading, setHistoryLoading] = React.useState(false)
  const [evidenceEntryId, setEvidenceEntryId] = React.useState<number | null>(null)
  const [documents, setDocuments] = React.useState<AdminRecord[]>([])
  const [documentId, setDocumentId] = React.useState("")
  const [evidenceFile, setEvidenceFile] = React.useState<File | null>(null)
  const [categories, setCategories] = React.useState<Category[]>([])
  const [assignments, setAssignments] = React.useState<Assignment[]>([])
  const [categoryId, setCategoryId] = React.useState("")
  const [assignmentId, setAssignmentId] = React.useState("")
  const [editingEntryId, setEditingEntryId] = React.useState<number | null>(null)
  const [existingAssignmentId, setExistingAssignmentId] = React.useState("")
  const [editedMeasurement, setEditedMeasurement] = React.useState({ value: "", numerator: "", denominator: "" })
  const [title, setTitle] = React.useState("")
  const [description, setDescription] = React.useState("")
  const [outcome, setOutcome] = React.useState("")
  const [measureValue, setMeasureValue] = React.useState("")
  const [measureNumerator, setMeasureNumerator] = React.useState("")
  const [measureDenominator, setMeasureDenominator] = React.useState("")
  const [activityStatus, setActivityStatus] = React.useState("COMPLETED")
  const [deferReason, setDeferReason] = React.useState("")
  const [statusEntryId, setStatusEntryId] = React.useState<number | null>(null)
  const [updatedStatus, setUpdatedStatus] = React.useState("COMPLETED")
  const [updatedOutcome, setUpdatedOutcome] = React.useState("")
  const [updatedDeferReason, setUpdatedDeferReason] = React.useState("")
  const [startTime, setStartTime] = React.useState("")
  const [endTime, setEndTime] = React.useState("")
  const [summary, setSummary] = React.useState("")
  const [loading, setLoading] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")
  const [notice, setNotice] = React.useState("")
  const load = React.useCallback(async () => {
    const token = readKpiToken()
    if (!token) { setError("Sign in to view your daily activities."); setLoading(false); return }
    setLoading(true)
    try {
      const [rawReport, categoryRows] = await Promise.all([selectedReportId === null ? getMyActivitiesToday(token) : getMyActivityReport(token, selectedReportId), listMyActivityCategories(token)])
      const nextReport = asReport(rawReport)
      const assignmentRows = await listMyActivityKpiAssignments(token, nextReport.activityDate)
      setReport(nextReport)
      setSummary(nextReport.employeeSummary)
      setCategories(categoryRows.map(asCategory))
      setAssignments(assignmentRows)
      setError("")
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Daily activities could not be loaded.") }
    finally { setLoading(false) }
  }, [selectedReportId])
  React.useEffect(() => { void load() }, [load])

  async function loadHistory(page: number) {
    const token = readKpiToken()
    if (!token) return
    setHistoryLoading(true); setError("")
    try {
      const rows = await listMyActivities(token, { page, limit: 20 })
      setHistory(rows.map(asReport)); setHistoryPage(page)
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Report history could not be loaded.") }
    finally { setHistoryLoading(false) }
  }

  function openReport(id: number | null) {
    setEditingEntryId(null); setStatusEntryId(null); setEvidenceEntryId(null); setCategoryId(""); setAssignmentId(""); setAddOpen(false); setTitle(""); setDescription(""); setOutcome(""); setActivityStatus("COMPLETED"); setDeferReason(""); setStartTime(""); setEndTime(""); setReport(null)
    if (id === selectedReportId) { void load(); return }
    setSelectedReportId(id)
  }

  async function openEvidence(entryId: number) {
    const token = readKpiToken()
    if (!token) return
    setEvidenceEntryId(entryId); setDocumentId(""); setEvidenceFile(null); setBusy(true); setError(""); setNotice("")
    try { setDocuments(await listMyDocuments(token)) }
    catch (cause) { setDocuments([]); setError(cause instanceof Error ? cause.message : "Documents could not be loaded.") }
    finally { setBusy(false) }
  }

  async function uploadEvidenceDocument() {
    const token = readKpiToken()
    if (!token || !evidenceFile) return
    setBusy(true); setError("")
    try {
      await uploadMyDocument(token, { title: evidenceFile.name.slice(0, 255), file: await fileToBase64UploadDto(evidenceFile) })
      setEvidenceFile(null)
      setNotice("Document uploaded. Select it below and attach it to the activity.")
      try { setDocuments(await listMyDocuments(token)) }
      catch { setError("Document uploaded, but the list could not be refreshed. Reopen Add evidence to find it before uploading again.") }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Document upload failed. Check your documents before retrying.") }
    finally { setBusy(false) }
  }

  async function attachEvidence() {
    const token = readKpiToken()
    if (!token || !evidenceEntryId || !documentId) return
    setBusy(true); setError("")
    try { setReport(asReport(await addMyActivityEvidence(token, evidenceEntryId, { document_id: Number(documentId) }))); setEvidenceEntryId(null); setDocumentId("") }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Evidence could not be attached.") }
    finally { setBusy(false) }
  }

  const editable = report?.status === "DRAFT" || report?.status === "RETURNED_FOR_CORRECTION"
  const selectedCategory = categories.find((item) => String(item.id) === categoryId)
  const selectedAssignment = assignments.find((item) => String(item.id) === assignmentId)
  async function addEntry() {
    const token = readKpiToken()
    if (!token || !report) return
    if (!categoryId || !title.trim() || !description.trim()) { setError("Choose a category and enter an activity title and description."); return }
    if (selectedCategory?.requiresTime && (!startTime || !endTime)) { setError("Enter the start and end time for this activity category."); return }
    if (activityStatus === "COMPLETED" && selectedCategory?.requiresOutcome && !outcome.trim()) { setError("Enter an outcome for this activity category."); return }
    if (activityStatus === "DEFERRED" && !deferReason.trim()) { setError("Enter a reason for deferring this activity."); return }
    let kpiMeasurement: Record<string, number> | undefined
    if (selectedAssignment?.activityAggregation === "sum" && measureValue.trim()) {
      const value = Number(measureValue)
      if (!Number.isFinite(value)) { setError("Enter a valid numeric KPI contribution."); return }
      kpiMeasurement = { value }
    }
    if (selectedAssignment?.activityAggregation === "ratio" && (measureNumerator.trim() || measureDenominator.trim())) {
      const numerator = Number(measureNumerator), denominator = Number(measureDenominator)
      if (!measureNumerator.trim() || !measureDenominator.trim() || !Number.isFinite(numerator) || !Number.isFinite(denominator) || numerator < 0 || denominator < 0 || numerator > denominator) { setError("Enter valid completed and eligible counts."); return }
      kpiMeasurement = { numerator, denominator }
    }
    setBusy(true); setError("")
    try {
      const updated = await addMyActivityEntry(token, report.id, {
        activity_category_id: Number(categoryId),
        kpi_assignment_id: assignmentId ? Number(assignmentId) : null,
        kpi_measurement: kpiMeasurement,
        title: title.trim(), description: description.trim(), outcome: outcome.trim() || undefined, status: activityStatus, completion_percentage: activityStatus === "COMPLETED" ? 100 : 0,
        ...(activityStatus === "DEFERRED" ? { defer_reason: deferReason.trim() } : {}),
        ...(selectedCategory?.requiresTime ? { planned_start_time: `${report.activityDate}T${startTime}:00`, planned_end_time: `${report.activityDate}T${endTime}:00` } : {}),
      })
      setReport(asReport(updated)); setTitle(""); setDescription(""); setOutcome(""); setMeasureValue(""); setMeasureNumerator(""); setMeasureDenominator(""); setActivityStatus("COMPLETED"); setDeferReason(""); setAssignmentId(""); setStartTime(""); setEndTime("")
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Activity could not be saved.") }
    finally { setBusy(false) }
  }
  async function submit() {
    const token = readKpiToken()
    if (!token || !report) return
    if (!summary.trim()) { setError("Summarize your work before submitting the daily report."); return }
    setBusy(true); setError("")
    try {
      await submitMyActivityReport(token, report.id, { employee_summary: summary.trim(), client_request_id: crypto.randomUUID() })
      await load()
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Daily report could not be submitted.") }
    finally { setBusy(false) }
  }
  async function updateLink(entryId: number) {
    const token = readKpiToken()
    if (!token || !report) return
    const entry = report.entries.find((item) => item.id === entryId)
    const changingKpi = String(entry?.kpiAssignmentId ?? "") !== existingAssignmentId
    const mode = assignments.find((item) => String(item.id) === existingAssignmentId)?.activityAggregation
    let measurement: Entry["kpiMeasurement"] = changingKpi ? null : undefined
    if (mode === "sum") {
      const value = Number(editedMeasurement.value)
      if (editedMeasurement.value.trim() && !Number.isFinite(value)) { setError("Enter a valid KPI contribution."); return }
      measurement = editedMeasurement.value.trim() ? { value } : null
    } else if (mode === "ratio") {
      const { numerator: completed, denominator: eligible } = editedMeasurement
      const numerator = Number(completed), denominator = Number(eligible)
      if (completed.trim() || eligible.trim()) {
        if (!completed.trim() || !eligible.trim() || !Number.isFinite(numerator) || !Number.isFinite(denominator) || numerator < 0 || denominator < 0 || numerator > denominator) {
          setError("Enter valid completed and eligible counts."); return
        }
        measurement = { numerator, denominator }
      } else measurement = null
    }
    if (entry?.kpiMeasurement && measurement === null && !window.confirm("Remove the recorded KPI measurement?")) return
    setBusy(true); setError("")
    try { setReport(asReport(await updateMyActivityEntry(token, report.id, entryId, { kpi_assignment_id: existingAssignmentId ? Number(existingAssignmentId) : null, ...(measurement !== undefined ? { kpi_measurement: measurement } : {}) }))); setEditingEntryId(null) }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The KPI link could not be updated.") }
    finally { setBusy(false) }
  }

  async function updateStatus() {
    const token = readKpiToken()
    if (!token || !report || !statusEntryId) return
    if (updatedStatus === "DEFERRED" && !updatedDeferReason.trim()) { setError("Enter a reason for deferring this activity."); return }
    setBusy(true); setError("")
    try {
      setReport(asReport(await updateMyActivityEntry(token, report.id, statusEntryId, {
        status: updatedStatus, outcome: updatedOutcome.trim(), defer_reason: updatedStatus === "DEFERRED" ? updatedDeferReason.trim() : "", ...(updatedStatus === "COMPLETED" ? { completion_percentage: 100 } : report.entries.find((entry) => entry.id === statusEntryId)?.status === "COMPLETED" ? { completion_percentage: 0 } : {}),
      })))
      setStatusEntryId(null)
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Activity status could not be updated.") }
    finally { setBusy(false) }
  }

  return <SelfServicePage icon={TaskListLtrRegular} title="My daily activities" description="Record activities and submit your daily report." actions={<>
    <DailyReportScopeButton />
    {selectedReportId !== null ? <Button size="small" appearance="outline" onClick={() => openReport(null)} disabled={loading}>Today</Button>
      : <Button size="small" appearance="outline" aria-label="Refresh today?s report" icon={<ArrowClockwise16Regular />} onClick={() => openReport(null)} disabled={loading} />}
    <Button size="small" appearance="outline" onClick={() => history ? setHistory(null) : void loadHistory(1)} disabled={historyLoading}>{history ? "Hide report history" : "View report history"}</Button>
  </>}><div className="flex min-w-0 flex-col gap-6">
    {history && <section aria-label="Report history" className="space-y-3"><ul className="divide-y divide-border border-y border-border">{history.map((item) => <li key={item.id}><button type="button" className="w-full py-2 text-left hover:bg-muted/50" onClick={() => openReport(item.id)} disabled={loading}>{item.activityDate} · {item.status.replaceAll("_", " ")}</button></li>)}</ul>{history.length === 0 && <p className="text-sm text-muted-foreground">No reports on this page.</p>}<div className="flex items-center gap-2"><Button onClick={() => void loadHistory(historyPage - 1)} disabled={historyLoading || historyPage === 1}>Previous</Button><span>Page {historyPage}</span><Button onClick={() => void loadHistory(historyPage + 1)} disabled={historyLoading || history.length < 20}>Next</Button></div></section>}
    {loading ? <div className="flex items-center gap-2 py-8"><Spinner size="small" /> Loading report…</div> : error && !report ? <div role="alert" className="space-y-3 text-destructive"><p>{error}</p><Button onClick={() => void load()}>Retry</Button></div> : report && <>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">{report.activityDate}</h2><StatusChip value={report.status} /></div>
      {!editable && report.employeeSummary && <p className="whitespace-pre-wrap text-sm"><strong>Daily summary:</strong> {report.employeeSummary}</p>}
      {report.status === "RETURNED_FOR_CORRECTION" && report.managerComments && <p className="whitespace-pre-wrap text-sm"><strong>Manager’s return reason:</strong> {report.managerComments}</p>}
      <FieldVisitReferences visits={report.fieldVisits} />
    <section className="space-y-3" aria-label="Activities"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Activities ({report.entries.length})</h3>{editable && <Button size="small" icon={<AddRegular />} onClick={() => { setError(""); setAddOpen(true) }}>Add activity</Button>}</div>{report.entries.length === 0 ? <p className="text-sm text-muted-foreground">No activities recorded today.</p> : <ul className="divide-y divide-border border-y border-border">{report.entries.map((entry) => <li key={entry.id} className="space-y-2 py-3"><div className="flex flex-wrap items-center gap-2"><strong>{entry.title}</strong><StatusChip value={entry.status} /></div><p className="text-sm text-muted-foreground">{entry.description}</p>{entry.outcome && <p className="whitespace-pre-wrap text-sm"><strong>Outcome:</strong> {entry.outcome}</p>}{entry.kpi_assignment_name && <p className="text-sm text-primary">Supports KPI: {entry.kpi_assignment_name}</p>}{entry.kpiMeasurement && <p className="text-sm">KPI measurement: {entry.kpiMeasurement.value !== undefined ? entry.kpiMeasurement.value : `${entry.kpiMeasurement.numerator} completed / ${entry.kpiMeasurement.denominator} eligible`}</p>}{(entry.evidence?.length ?? 0) > 0 && <p className="text-sm text-muted-foreground">Evidence attached: {entry.evidence?.length}</p>}{entry.deferReason && <p className="text-sm text-muted-foreground">Deferred: {entry.deferReason}</p>}{editable && <Button size="small" appearance="subtle" disabled={busy} onClick={() => { setStatusEntryId(entry.id); setUpdatedStatus(entry.status); setUpdatedOutcome(entry.outcome ?? ""); setUpdatedDeferReason(entry.deferReason ?? ""); setError("") }}>Change status</Button>}{editable && <Button size="small" appearance="subtle" disabled={busy} onClick={() => void openEvidence(entry.id)}>Add evidence</Button>}{editable && (editingEntryId === entry.id ? <div className="flex flex-wrap items-end gap-2"><Field label="Related KPI"><Dropdown value={assignments.find((item) => String(item.id) === existingAssignmentId)?.name ?? "No KPI"} selectedOptions={existingAssignmentId ? [existingAssignmentId] : ["none"]} onOptionSelect={(_, data) => { const next = data.optionValue === "none" ? "" : data.optionValue ?? ""; if (next !== existingAssignmentId) setEditedMeasurement({ value: "", numerator: "", denominator: "" }); setExistingAssignmentId(next) }}><Option value="none">No KPI</Option>{assignments.map((item) => <Option key={item.id} value={String(item.id)} text={`${item.name} · ${item.periodLabel}`}>{item.name} · {item.periodLabel}</Option>)}</Dropdown></Field>{assignments.find((item) => String(item.id) === existingAssignmentId)?.activityAggregation === "sum" && <Field label="KPI contribution"><Input value={editedMeasurement.value} onChange={(_, data) => setEditedMeasurement({ ...editedMeasurement, value: data.value })} /></Field>}
      {assignments.find((item) => String(item.id) === existingAssignmentId)?.activityAggregation === "ratio" && <><Field label="Completed count"><Input value={editedMeasurement.numerator} onChange={(_, data) => setEditedMeasurement({ ...editedMeasurement, numerator: data.value })} /></Field><Field label="Eligible count"><Input value={editedMeasurement.denominator} onChange={(_, data) => setEditedMeasurement({ ...editedMeasurement, denominator: data.value })} /></Field></>}
      <Button onClick={() => void updateLink(entry.id)} disabled={busy}>Save KPI details</Button><Button appearance="subtle" onClick={() => setEditingEntryId(null)}>Cancel</Button></div> : <Button size="small" appearance="subtle" onClick={() => { setError(""); setEditedMeasurement({ value: String(entry.kpiMeasurement?.value ?? ""), numerator: String(entry.kpiMeasurement?.numerator ?? ""), denominator: String(entry.kpiMeasurement?.denominator ?? "") }); setEditingEntryId(entry.id); setExistingAssignmentId(entry.kpiAssignmentId ? String(entry.kpiAssignmentId) : "") }}>Edit KPI details</Button>)}</li>)}</ul>}</section>
      {editable && statusEntryId !== null && <section className="space-y-3 border-t border-border pt-5" aria-label="Change activity status"><h3 className="font-semibold">Change status: {report.entries.find((entry) => entry.id === statusEntryId)?.title}</h3><Field label="Status"><Dropdown value={updatedStatus.replaceAll("_", " ")} selectedOptions={[updatedStatus]} onOptionSelect={(_, data) => setUpdatedStatus(data.optionValue ?? updatedStatus)}>{["PLANNED", "IN_PROGRESS", "COMPLETED", "DEFERRED", "CANCELLED"].map((item) => <Option key={item} value={item}>{item.replaceAll("_", " ")}</Option>)}</Dropdown></Field><Field label="Outcome"><Textarea rows={3} value={updatedOutcome} onChange={(_, data) => setUpdatedOutcome(data.value)} /></Field>{updatedStatus === "DEFERRED" && <Field label="Reason for deferring" required><Textarea rows={3} value={updatedDeferReason} onChange={(_, data) => setUpdatedDeferReason(data.value)} /></Field>}<div className="flex gap-2"><Button appearance="primary" disabled={busy} onClick={() => void updateStatus()}>Save status</Button><Button disabled={busy} onClick={() => setStatusEntryId(null)}>Cancel</Button></div></section>}
      {editable && evidenceEntryId !== null && <section className="space-y-3 border-t border-border pt-5" aria-label="Attach evidence"><h3 className="font-semibold">Attach evidence to {report.entries.find((entry) => entry.id === evidenceEntryId)?.title}</h3><p className="text-sm text-muted-foreground">Upload a document or choose one from your employee documents. Attach only information appropriate to share with report reviewers.</p><Field label="Upload a document"><input type="file" onChange={(event) => setEvidenceFile(event.currentTarget.files?.[0] ?? null)} /></Field><Button onClick={() => void uploadEvidenceDocument()} disabled={busy || !evidenceFile}>Upload document</Button><Field label="Employee document"><Dropdown value={String(documents.find((item) => String(item.id) === documentId)?.title ?? "Choose a document")} selectedOptions={documentId ? [documentId] : []} onOptionSelect={(_, data) => setDocumentId(data.optionValue ?? "")}>{documents.map((item) => <Option key={String(item.id)} value={String(item.id)} text={String(item.title ?? item.original_file_name ?? `Document ${item.id}`)}>{String(item.title ?? item.original_file_name ?? `Document ${item.id}`)}</Option>)}</Dropdown></Field>{notice && <p role="status" className="text-sm">{notice}</p>}<div className="flex flex-wrap gap-2"><Button appearance="primary" onClick={() => void attachEvidence()} disabled={busy || !documentId}>Attach document</Button><Button onClick={() => setEvidenceEntryId(null)} disabled={busy}>Cancel</Button></div></section>}
      {editable && <AppDrawer open={addOpen} onOpenChange={(open) => { setAddOpen(open); if (!open) setError("") }}
        title="Record an activity" size="md" busy={busy}
        footer={<><Button disabled={busy} onClick={() => { setAddOpen(false); setError("") }}>Cancel</Button><Button appearance="primary" icon={<AddRegular />} onClick={() => void addEntry()} disabled={busy}>Add activity</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Activity category" required><Dropdown value={categories.find((item) => String(item.id) === categoryId)?.name ?? "Choose a category"} selectedOptions={categoryId ? [categoryId] : []} onOptionSelect={(_, data) => setCategoryId(data.optionValue ?? "")}>{categories.map((item) => <Option key={item.id} value={String(item.id)}>{item.name}</Option>)}</Dropdown></Field>
        <Field label="Related KPI" hint="Optional. Only your active KPIs whose reporting period includes the report date are shown."><Dropdown value={assignments.find((item) => String(item.id) === assignmentId)?.name ?? "No KPI"} selectedOptions={assignmentId ? [assignmentId] : ["none"]} onOptionSelect={(_, data) => setAssignmentId(data.optionValue === "none" ? "" : data.optionValue ?? "")}><Option value="none">No KPI</Option>{assignments.map((item) => <Option key={item.id} value={String(item.id)} text={`${item.name} · ${item.periodLabel}`}>{item.name} · {item.periodLabel}</Option>)}</Dropdown></Field>
        {selectedAssignment?.activityAggregation === "sum" && <Field label={`KPI contribution (${selectedAssignment.measurementUnit || "value"})`} hint="Optional. Manager-approved entries contribute to a suggested final result."><Input type="number" value={measureValue} onChange={(_, data) => setMeasureValue(data.value)} /></Field>}
        {selectedAssignment?.activityAggregation === "ratio" && <><Field label="Completed count" hint="Optional KPI numerator"><Input type="number" min="0" value={measureNumerator} onChange={(_, data) => setMeasureNumerator(data.value)} /></Field><Field label="Eligible count" hint="Optional KPI denominator"><Input type="number" min="0" value={measureDenominator} onChange={(_, data) => setMeasureDenominator(data.value)} /></Field></>}
        <Field label="Activity title" required className="sm:col-span-2"><Input value={title} onChange={(_, data) => setTitle(data.value)} /></Field>
        <Field label="What did you do?" required className="sm:col-span-2"><Textarea rows={3} value={description} onChange={(_, data) => setDescription(data.value)} /></Field>
        <Field label="Status"><Dropdown value={activityStatus.replaceAll("_", " ")} selectedOptions={[activityStatus]} onOptionSelect={(_, data) => setActivityStatus(data.optionValue ?? activityStatus)}>{["PLANNED", "IN_PROGRESS", "COMPLETED", "DEFERRED", "CANCELLED"].map((item) => <Option key={item} value={item}>{item.replaceAll("_", " ")}</Option>)}</Dropdown></Field>
        <Field label="Outcome" required={activityStatus === "COMPLETED" && selectedCategory?.requiresOutcome} className="sm:col-span-2"><Textarea rows={3} value={outcome} onChange={(_, data) => setOutcome(data.value)} /></Field>
        {activityStatus === "DEFERRED" && <Field label="Reason for deferring" required className="sm:col-span-2"><Textarea rows={3} value={deferReason} onChange={(_, data) => setDeferReason(data.value)} /></Field>}
        {selectedCategory?.requiresEvidence && <p className="text-sm text-muted-foreground sm:col-span-2">This category requires evidence before submission. Add the activity, then attach a document to it.</p>}
        {selectedCategory?.requiresTime && <><Field label="Start time" required><Input type="time" value={startTime} onChange={(_, data) => setStartTime(data.value)} /></Field><Field label="End time" required><Input type="time" value={endTime} onChange={(_, data) => setEndTime(data.value)} /></Field></>}
      </div>{error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}</AppDrawer>}
      {editable && <section className="space-y-3 border-t border-border pt-5"><Field label="Daily summary" hint="Summarize the work you are sending to your manager." required><Textarea rows={3} value={summary} onChange={(_, data) => setSummary(data.value)} /></Field><div className="flex justify-end"><Button appearance="primary" icon={<SendRegular />} onClick={() => void submit()} disabled={busy || (report.entries.length === 0 && report.fieldVisits.length === 0)}>Submit daily report</Button></div></section>}
      {error && !addOpen && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <p className="text-xs text-muted-foreground">Approved daily activity measurements can suggest a KPI result when that KPI is configured to accumulate them. You choose the final result and your manager reviews it.</p>
    </>}
  </div></SelfServicePage>
}
