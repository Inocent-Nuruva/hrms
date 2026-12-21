"use client"

import * as React from "react"
import { Button, Field, Input } from "@fluentui/react-components"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { adminRequest, downloadAdminBlob } from "@/lib/admin-api"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { readKpiToken } from "@/lib/kpi-session"
import { GroupTemplates } from "./group-templates"

type Company = { companyId: number; companyName: string }
type Section = { title: string; columns: string[]; rows: Array<Record<string, string | number | null>>; note?: string }
type Report = { companies: Array<Company & { sections: Section[] }> }
type Filters = { from: string; to: string; companyId: string; area: string; status: string; branchId: string; departmentId: string; employeeId: string }
const root = "/api/hr/development"
const dateFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Dar_es_Salaam", year: "numeric", month: "2-digit", day: "2-digit" })
const numberFormat = new Intl.NumberFormat("en-TZ", { maximumFractionDigits: 2 })
const areas = [["all", "All areas"], ["kpi", "KPI"], ["performance", "Performance"], ["recognition", "Recognition and awards"], ["rewards", "Rewards"], ["training", "Training"]]
const statuses: Record<string, string[]> = {
  kpi: ["active", "inactive", "completed", "overdue"],
  performance: ["self_draft", "self_submitted", "self_returned", "manager_draft", "manager_submitted", "hr_reviewed", "approved", "finalized"],
  recognition: ["DRAFT", "SUBMITTED", "REVIEWED", "APPROVED", "PUBLISHED", "REJECTED", "CANCELLED"],
  rewards: ["DRAFT", "SUBMITTED", "REVIEWED", "APPROVED", "REJECTED", "SCHEDULED", "DELIVERED", "CANCELLED"],
  training: ["DRAFT", "PENDING_APPROVAL", "SCHEDULED", "COMPLETED", "CANCELLED"],
}
const selectClass = "w-full rounded-md border bg-background px-2 py-1.5 text-sm"
const display = (value: string | number | null | undefined) => typeof value === "number" ? numberFormat.format(value) : value ?? "—"

export function DevelopmentOverview() {
  const actor = useDashboardActor()
  const token = actor.ready ? readKpiToken() : ""
  const can = (permission: string) => canPerformPermission(actor.permissionLabels, permission)
  const [tab, setTab] = React.useState<"overview" | "templates">("overview")
  const [companies, setCompanies] = React.useState<Company[]>([])
  const [draft, setDraft] = React.useState<Filters>(() => {
    const today = dateFormat.format(new Date())
    return { from: today.slice(0, 4) + "-01-01", to: today, companyId: "", area: "all", status: "", branchId: "", departmentId: "", employeeId: "" }
  })
  const [query, setQuery] = React.useState(() => new URLSearchParams(Object.entries(draft).filter(([, value]) => value)).toString())
  const [result, setResult] = React.useState<Report | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")
  const dirty = query !== new URLSearchParams(Object.entries(draft).filter(([, value]) => value)).toString()
  React.useEffect(() => {
    if (!token) return
    const request = new AbortController()
    void adminRequest<Company[]>(root + "/scope", { token, signal: request.signal }).then(setCompanies)
      .catch((cause: Error) => { if (!request.signal.aborted) setError(cause.message) })
    return () => request.abort()
  }, [token])
  React.useEffect(() => {
    if (!token || !query) return
    const request = new AbortController()
    setBusy(true); setError(""); setResult(null)
    void adminRequest<Report>(`${root}/overview?${query}`, { token, signal: request.signal, dedupe: false })
      .then(data => { if (!request.signal.aborted) setResult(data) })
      .catch((cause: Error) => { if (!request.signal.aborted) setError(cause.message) })
      .finally(() => { if (!request.signal.aborted) setBusy(false) })
    return () => request.abort()
  }, [query, token])

  function edit(key: keyof Filters, value: string) {
    setDraft(previous => ({ ...previous, [key]: value,
      ...(key === "area" ? { status: "" } : {}),
      ...(key === "companyId" ? { branchId: "", departmentId: "", employeeId: "" } : {}),
    }))
  }

  async function download(format: string) {
    setBusy(true); setError("")
    try {
      const file = await downloadAdminBlob(`${root}/overview/${format}?${query}`, token, `people-development.${format}`)
      const url = URL.createObjectURL(file.blob)
      const link = document.createElement("a"); link.href = url; link.download = file.filename; link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not export this dashboard.") }
    finally { setBusy(false) }
  }

  return <main className="space-y-5 p-4 md:p-6">
    <header className="space-y-3">
      <h1 className="text-2xl font-semibold">People & Development</h1>
      {can("kpi:administer") && <nav className="flex flex-wrap gap-2" aria-label="People and Development views">
        <Button appearance={tab === "overview" ? "primary" : "secondary"} aria-pressed={tab === "overview"} onClick={() => setTab("overview")}>Dashboard</Button>
        <Button appearance={tab === "templates" ? "primary" : "secondary"} aria-pressed={tab === "templates"} onClick={() => setTab("templates")}>Group templates</Button>
      </nav>}
    </header>
    {tab === "templates" ? <GroupTemplates token={token} /> : <>
      <form className="space-y-3 rounded-lg border bg-card p-4" onSubmit={event => {
        event.preventDefault(); setQuery(new URLSearchParams(Object.entries(draft).filter(([, value]) => value)).toString())
      }}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
          <Field label="Company"><select aria-label="Company" className={selectClass} value={draft.companyId} onChange={e => edit("companyId", e.target.value)}>
            <option value="">All authorized companies</option>
            {companies.map(company => <option value={company.companyId} key={company.companyId}>{company.companyName}</option>)}
          </select></Field>
          <Field label="Reporting area"><select aria-label="Reporting area" className={selectClass} value={draft.area} onChange={e => edit("area", e.target.value)}>
            {areas.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></Field>
          <Field label="From" required><Input type="date" required value={draft.from} max={draft.to} onChange={(_, data) => edit("from", data.value)} /></Field>
          <Field label="To" required><Input type="date" required value={draft.to} min={draft.from} onChange={(_, data) => edit("to", data.value)} /></Field>
          {statuses[draft.area] && <Field label="Status"><select aria-label="Status" className={selectClass} value={draft.status} onChange={e => edit("status", e.target.value)}>
            <option value="">All statuses</option>{statuses[draft.area].map(status => <option key={status} value={status}>{status.toLowerCase().replaceAll("_", " ")}</option>)}
          </select></Field>}
          {draft.companyId && ([["branchId", "Branch ID"], ["departmentId", "Department ID"], ["employeeId", "Employee ID"]] as const).map(([key, label]) =>
            <Field key={key} label={label}><Input type="number" min={1} value={draft[key]} onChange={(_, data) => edit(key, data.value)} /></Field>)}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button appearance="primary" type="submit" disabled={busy || !dirty}>Apply filters</Button>
          {["kpi_reports:export", "engagement:export", "engagement:reward-export", "training:export"].some(can) && ["csv", "xlsx", "pdf"].map(format =>
            <Button key={format} disabled={busy || dirty || !result?.companies.length} onClick={() => void download(format)}>Download {format.toUpperCase()}</Button>)}
        </div>
      </form>
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
      {busy && !result && <p role="status">Loading dashboard…</p>}
      {result?.companies.length === 0 && <p>No dashboard data is available for your permissions and filters.</p>}
      {result?.companies.map(company => <section className="space-y-4" key={company.companyId} aria-label={company.companyName}>
        <h2 className="border-b pb-2 text-xl font-semibold">{company.companyName}</h2>
        {company.sections.map(section => <DashboardSection key={section.title} section={section} />)}
      </section>)}
    </>}
  </main>
}

function DashboardSection({ section }: { section: Section }) {
  if (section.columns.join("|") === "Measure|Value") return <section className="space-y-2">
    <h3 className="text-base font-semibold">{section.title}</h3>
    <dl className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
      {section.rows.map(row => <div className="rounded-lg border bg-card p-3" key={row.Measure}>
        <dt className="text-sm text-muted-foreground">{row.Measure}</dt><dd className="text-xl font-semibold tabular-nums">{display(row.Value)}</dd>
      </div>)}
    </dl>
    {section.note && <p className="text-sm text-muted-foreground">{section.note}</p>}
  </section>
  return <details className="rounded-lg border bg-card p-3">
    <summary className="cursor-pointer font-medium">{section.title}</summary>
    {section.note && <p className="mt-2 text-sm text-muted-foreground">{section.note}</p>}
    {section.rows.length ? <div className="mt-2 max-h-[32rem] overflow-auto"><table className="w-full text-left text-sm">
      <caption className="sr-only">{section.title}</caption>
      <thead><tr>{section.columns.map(column => <th className="border-b p-2" scope="col" key={column}>{column}</th>)}</tr></thead>
      <tbody>{section.rows.map((row, index) => <tr key={index}>{section.columns.map(column => <td className="border-b p-2 tabular-nums" key={column}>{display(row[column])}</td>)}</tr>)}</tbody>
    </table></div> : <p className="mt-2 text-sm text-muted-foreground">No matching records.</p>}
  </details>
}
