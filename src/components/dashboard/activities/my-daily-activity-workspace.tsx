"use client"

import * as React from "react"
import { Badge, Button, Dropdown, Field, Input, Option, Spinner, Textarea } from "@fluentui/react-components"
import { AddRegular, SendRegular, TaskListLtrRegular } from "@fluentui/react-icons"
import { SelfServicePage } from "@/components/dashboard/self-service/self-service-page"
import { addMyActivityEntry, getMyActivitiesToday, listMyActivityCategories, listMyActivityKpiAssignments, submitMyActivityReport, updateMyActivityEntry, type AdminRecord } from "@/lib/admin-api"
import { readKpiToken } from "@/lib/kpi-session"

type Entry = { id: number; title: string; description: string; status: string; kpiAssignmentId: number | null; kpi_assignment_name?: string | null; activity_category_name?: string | null }
type Report = { id: number; activityDate: string; status: string; entries: Entry[] }
type Category = { id: number; name: string; requiresTime?: boolean; requiresEvidence?: boolean }
type Assignment = { id: number; name: string; periodLabel: string }

function asCategory(row: AdminRecord): Category { return { id: Number(row.id), name: String(row.name ?? "Activity"), requiresTime: row.requiresTime === true, requiresEvidence: row.requiresEvidence === true } }
function asReport(value: unknown): Report { const row = value as Record<string, unknown>; return { id: Number(row.id), activityDate: String(row.activityDate ?? row.activity_date ?? ""), status: String(row.status ?? ""), entries: Array.isArray(row.entries) ? row.entries as Entry[] : [] } }

export function MyDailyActivityWorkspace() {
  const [report, setReport] = React.useState<Report | null>(null)
  const [categories, setCategories] = React.useState<Category[]>([])
  const [assignments, setAssignments] = React.useState<Assignment[]>([])
  const [categoryId, setCategoryId] = React.useState("")
  const [assignmentId, setAssignmentId] = React.useState("")
  const [editingEntryId, setEditingEntryId] = React.useState<number | null>(null)
  const [existingAssignmentId, setExistingAssignmentId] = React.useState("")
  const [title, setTitle] = React.useState("")
  const [description, setDescription] = React.useState("")
  const [startTime, setStartTime] = React.useState("")
  const [endTime, setEndTime] = React.useState("")
  const [summary, setSummary] = React.useState("")
  const [loading, setLoading] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")
  const load = React.useCallback(async () => {
    const token = readKpiToken()
    if (!token) { setError("Sign in to view your daily activities."); setLoading(false); return }
    setLoading(true)
    try {
      const [rawReport, categoryRows] = await Promise.all([getMyActivitiesToday(token), listMyActivityCategories(token)])
      const nextReport = asReport(rawReport)
      const assignmentRows = await listMyActivityKpiAssignments(token, nextReport.activityDate)
      setReport(nextReport)
      setCategories(categoryRows.map(asCategory))
      setAssignments(assignmentRows)
      setError("")
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Daily activities could not be loaded.") }
    finally { setLoading(false) }
  }, [])
  React.useEffect(() => { void load() }, [load])

  const editable = report?.status === "DRAFT" || report?.status === "RETURNED_FOR_CORRECTION"
  const selectedCategory = categories.find((item) => String(item.id) === categoryId)
  async function addEntry() {
    const token = readKpiToken()
    if (!token || !report) return
    if (!categoryId || !title.trim() || !description.trim()) { setError("Choose a category and enter an activity title and description."); return }
    if (selectedCategory?.requiresTime && (!startTime || !endTime)) { setError("Enter the start and end time for this activity category."); return }
    setBusy(true); setError("")
    try {
      const updated = await addMyActivityEntry(token, report.id, {
        activity_category_id: Number(categoryId),
        kpi_assignment_id: assignmentId ? Number(assignmentId) : null,
        title: title.trim(), description: description.trim(), status: "COMPLETED", completion_percentage: 100,
        ...(selectedCategory?.requiresTime ? { planned_start_time: `${report.activityDate}T${startTime}:00`, planned_end_time: `${report.activityDate}T${endTime}:00` } : {}),
      })
      setReport(asReport(updated)); setTitle(""); setDescription(""); setAssignmentId(""); setStartTime(""); setEndTime("")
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
    setBusy(true); setError("")
    try { setReport(asReport(await updateMyActivityEntry(token, report.id, entryId, { kpi_assignment_id: existingAssignmentId ? Number(existingAssignmentId) : null }))); setEditingEntryId(null) }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The KPI link could not be updated.") }
    finally { setBusy(false) }
  }

  return <SelfServicePage icon={TaskListLtrRegular} title="My daily activities" description="Record your work, then submit the daily report to your manager. Link an activity to a KPI when it supports one of your assigned targets."><div className="flex min-w-0 flex-col gap-6">
    {loading ? <div className="flex items-center gap-2 py-8"><Spinner size="small" /> Loading today&apos;s report…</div> : error && !report ? <div role="alert" className="space-y-3 text-destructive"><p>{error}</p><Button onClick={() => void load()}>Retry</Button></div> : report && <>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">{report.activityDate}</h2><Badge appearance="outline">{report.status.replaceAll("_", " ")}</Badge></div>
      <section className="space-y-3" aria-label="Activities"><h3 className="font-semibold">Activities ({report.entries.length})</h3>{report.entries.length === 0 ? <p className="text-sm text-muted-foreground">No activities recorded today.</p> : <ul className="divide-y divide-border border-y border-border">{report.entries.map((entry) => <li key={entry.id} className="space-y-2 py-3"><div className="flex flex-wrap items-center gap-2"><strong>{entry.title}</strong><Badge appearance="outline">{entry.status.replaceAll("_", " ")}</Badge></div><p className="text-sm text-muted-foreground">{entry.description}</p>{entry.kpi_assignment_name && <p className="text-sm text-primary">Supports KPI: {entry.kpi_assignment_name}</p>}{editable && (editingEntryId === entry.id ? <div className="flex flex-wrap items-end gap-2"><Field label="Related KPI"><Dropdown value={assignments.find((item) => String(item.id) === existingAssignmentId)?.name ?? "No KPI"} selectedOptions={existingAssignmentId ? [existingAssignmentId] : ["none"]} onOptionSelect={(_, data) => setExistingAssignmentId(data.optionValue === "none" ? "" : data.optionValue ?? "")}><Option value="none">No KPI</Option>{assignments.map((item) => <Option key={item.id} value={String(item.id)} text={`${item.name} · ${item.periodLabel}`}>{item.name} · {item.periodLabel}</Option>)}</Dropdown></Field><Button onClick={() => void updateLink(entry.id)} disabled={busy}>Save link</Button><Button appearance="subtle" onClick={() => setEditingEntryId(null)}>Cancel</Button></div> : <Button size="small" appearance="subtle" onClick={() => { setEditingEntryId(entry.id); setExistingAssignmentId(entry.kpiAssignmentId ? String(entry.kpiAssignmentId) : "") }}>Change KPI link</Button>)}</li>)}</ul>}</section>
      {editable && <section className="space-y-4 border-t border-border pt-5" aria-label="Record activity"><h3 className="font-semibold">Record an activity</h3><div className="grid gap-4 sm:grid-cols-2">
        <Field label="Activity category" required><Dropdown value={categories.find((item) => String(item.id) === categoryId)?.name ?? "Choose a category"} selectedOptions={categoryId ? [categoryId] : []} onOptionSelect={(_, data) => setCategoryId(data.optionValue ?? "")}>{categories.map((item) => <Option key={item.id} value={String(item.id)}>{item.name}</Option>)}</Dropdown></Field>
        <Field label="Related KPI" hint="Optional. Only your active KPIs whose reporting period includes today are shown."><Dropdown value={assignments.find((item) => String(item.id) === assignmentId)?.name ?? "No KPI"} selectedOptions={assignmentId ? [assignmentId] : ["none"]} onOptionSelect={(_, data) => setAssignmentId(data.optionValue === "none" ? "" : data.optionValue ?? "")}><Option value="none">No KPI</Option>{assignments.map((item) => <Option key={item.id} value={String(item.id)} text={`${item.name} · ${item.periodLabel}`}>{item.name} · {item.periodLabel}</Option>)}</Dropdown></Field>
        <Field label="Activity title" required className="sm:col-span-2"><Input value={title} onChange={(_, data) => setTitle(data.value)} /></Field>
        <Field label="What did you do?" required className="sm:col-span-2"><Textarea rows={3} value={description} onChange={(_, data) => setDescription(data.value)} /></Field>
        {selectedCategory?.requiresTime && <><Field label="Start time" required><Input type="time" value={startTime} onChange={(_, data) => setStartTime(data.value)} /></Field><Field label="End time" required><Input type="time" value={endTime} onChange={(_, data) => setEndTime(data.value)} /></Field></>}
      </div><div className="flex justify-end"><Button icon={<AddRegular />} onClick={() => void addEntry()} disabled={busy}>Add activity</Button></div></section>}
      {editable && <section className="space-y-3 border-t border-border pt-5"><Field label="Daily summary" hint="Summarize the work you are sending to your manager." required><Textarea rows={3} value={summary} onChange={(_, data) => setSummary(data.value)} /></Field><div className="flex justify-end"><Button appearance="primary" icon={<SendRegular />} onClick={() => void submit()} disabled={busy || report.entries.length === 0}>Submit daily report</Button></div></section>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <p className="text-xs text-muted-foreground">A linked activity supports the KPI record. It does not set or approve your final KPI result.</p>
    </>}
  </div></SelfServicePage>
}
