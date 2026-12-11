"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import { FluentSelect } from "@/components/ui/fluent-select"
import { Input } from "@/components/ui/input"
import { notificationAutomationApi, type NotificationReport } from "@/lib/notification-automation-api"

const reports = [
  ["history", "Notification history"], ["delivery", "All channel deliveries"], ["failed", "Delivery failures and unknown outcomes"],
  ["email", "Email notifications"], ["sms", "SMS notifications"], ["in-app", "In-app notifications"],
  ["scheduled", "Scheduled notifications"], ["pending-tasks", "Pending task notifications"], ["overdue-tasks", "Overdue task reminders"],
  ["deadlines", "Deadline notifications"], ["leave", "Leave notifications"], ["birthdays", "Birthday notifications"],
  ["escalations", "Escalations"], ["retries", "Delivery retries"], ["channel-usage", "Channel usage"],
  ["sms-usage", "SMS and segment usage"], ["rule-activity", "Rule activity"], ["company-summary", "Company summary"],
]

const summaryLabels: Record<string, string> = {
  notifications: "Generated", scheduled: "Scheduled", queued: "Queued", accepted: "Provider accepted",
  delivered: "Delivered", failed: "Failed", unknown: "Unknown outcome", retrying: "Retrying", unread: "Unread in-app",
  pending_tasks: "Pending tasks", overdue_tasks: "Overdue tasks", upcoming_deadlines: "Upcoming deadlines",
  escalated: "Escalated", emails: "Emails accepted", sms: "SMS accepted", sms_segments: "SMS segments",
}

const statuses = ["PENDING", "QUEUED", "SENDING", "ACCEPTED", "DELIVERED", "RETRYING", "FAILED",
  "PERMANENT_FAILURE", "UNKNOWN", "SUPPRESSED", "CANCELLED", "SKIPPED", "WAITING_FALLBACK"]
const display = (value: string) => value === "SMS" ? value : value.toLowerCase().replaceAll("_", " ")

export function NotificationReportPanel({ token, canExport }: { token: string; canExport: boolean }) {
  const [report, setReport] = React.useState("history")
  const [result, setResult] = React.useState<NotificationReport | null>(null)
  const [applied, setApplied] = React.useState<URLSearchParams | null>(null)
  const [error, setError] = React.useState("")
  const [busy, setBusy] = React.useState(false)

  async function run(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const query = new URLSearchParams({ report })
    for (const [key, value] of new FormData(event.currentTarget)) {
      if (typeof value === "string" && value.trim()) query.set(key, value.trim())
    }
    setError("")
    setBusy(true)
    try {
      setResult(await notificationAutomationApi.report(token, query))
      setApplied(query)
    } catch (error) { setError(error instanceof Error ? error.message : "Unable to load the report.") }
    finally { setBusy(false) }
  }

  async function download(format: "csv" | "xlsx" | "pdf") {
    if (!applied) return
    setError("")
    try {
      const url = URL.createObjectURL(await notificationAutomationApi.exportReport(token, applied, format))
      const link = document.createElement("a")
      link.href = url
      link.download = `notification-report.${format}`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1_000)
    } catch (error) { setError(error instanceof Error ? error.message : "Unable to export the report.") }
  }

  return <details className="border-y border-border p-4 sm:px-6">
    <summary className="cursor-pointer text-sm font-semibold">Notification reports and summary</summary>
    <form className="mt-4 space-y-4" onSubmit={event => void run(event)}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <FluentSelect label="Report" ariaLabel="Report" value={report} onChange={setReport}
          options={reports.map(([value, label]) => ({ value, label }))} />
        <ReportField label="From (UTC)"><Input name="from" type="date" /></ReportField>
        <ReportField label="To (UTC)"><Input name="to" type="date" /></ReportField>
        <ReportField label="Channel"><select name="channel" aria-label="Report channel" className="h-9 rounded-md border bg-background px-2">
          <option value="">All channels</option>{["IN_APP", "EMAIL", "SMS", "PUSH"].map(value => <option key={value} value={value}>{display(value)}</option>)}
        </select></ReportField>
      </div>
      <details>
        <summary className="cursor-pointer text-sm">More filters</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[["branch", "Branch ID"], ["department", "Department ID"], ["recipient", "Recipient membership ID"], ["ruleVersion", "Rule version"]].map(([name, label]) =>
            <ReportField key={name} label={label}><Input name={name} type="number" min={1} /></ReportField>)}
          {[["module", "Source module"], ["event", "Event code"], ["category", "Category code"], ["provider", "Provider code"]].map(([name, label]) =>
            <ReportField key={name} label={label}><Input name={name} maxLength={name === "event" ? 120 : 80} /></ReportField>)}
          <ReportField label="Status"><select name="status" className="h-9 rounded-md border bg-background px-2">
            <option value="">All statuses</option>{statuses.map(value => <option key={value} value={value}>{display(value)}</option>)}
          </select></ReportField>
          <ReportField label="Priority"><select name="priority" className="h-9 rounded-md border bg-background px-2">
            <option value="">All priorities</option>{["LOW", "MEDIUM", "HIGH", "URGENT"].map(value => <option key={value} value={value}>{display(value)}</option>)}
          </select></ReportField>
          <ReportField label="Escalation"><select name="escalation" className="h-9 rounded-md border bg-background px-2">
            <option value="">All</option><option value="yes">Escalated</option><option value="no">Standard delivery</option>
          </select></ReportField>
        </div>
      </details>
      <Button type="submit" size="sm" disabled={busy}>{busy ? "Running report…" : "Run report"}</Button>
    </form>
    {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    {result && applied && <section className="mt-4 space-y-3" aria-label="Notification report results">
      <h3 className="text-sm font-semibold">{reports.find(([value]) => value === applied.get("report"))?.[1]}</h3>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {Object.entries(summaryLabels).map(([key, label]) => <div className="rounded-md border p-2" key={key}>
          <dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-sm font-semibold">{result.summary[key]}</dd>
        </div>)}
      </dl>
      {result.smsCosts && result.smsCosts.length > 0 && <dl className="flex flex-wrap gap-4 text-sm" aria-label="Estimated SMS costs">
        {result.smsCosts.map(cost => <div key={cost.currency}><dt className="text-muted-foreground">Estimated SMS cost · {cost.currency}</dt>
          <dd>{Number(cost.estimated).toLocaleString(undefined, { maximumFractionDigits: 6 })} for {cost.messages} messages</dd></div>)}
      </dl>}
      {applied.get("report") !== "company-summary" && <div className="overflow-x-auto">
        <p className="text-xs text-muted-foreground">Showing {result.rows.length} of {result.summary.rows} records.</p>
        <table className="mt-2 w-full whitespace-nowrap text-left text-sm">
          <thead><tr>{["Recorded", "Event", "Channel", "Status", "Attempts", "Provider", "SMS segments", "Estimated cost"].map(value => <th key={value} className="p-2">{value}</th>)}</tr></thead>
          <tbody>{result.rows.map((row, index) => <tr key={`${row.notification_id}-${row.occurrence_id}-${row.channel}-${index}`} className="border-t">
            <td className="p-2">{new Date(row.recorded_at).toLocaleString()}</td><td className="p-2">{row.event}</td>
            <td className="p-2">{row.channel && display(row.channel)}</td><td className="p-2">{display(row.status)}</td>
            <td className="p-2">{row.attempts}</td><td className="p-2">{row.provider}</td><td className="p-2">{row.sms_segments}</td>
            <td className="p-2">{row.sms_cost_currency && row.sms_estimated_cost ? `${row.sms_cost_currency} ${Number(row.sms_estimated_cost).toLocaleString(undefined, { maximumFractionDigits: 6 })}` : ""}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      {canExport && <div className="flex flex-wrap gap-2">{(["csv", "xlsx", "pdf"] as const).map(format =>
        <Button type="button" size="sm" variant="outline" key={format} onClick={() => void download(format)}>
          Export {format === "xlsx" ? "Excel" : format.toUpperCase()}
        </Button>)}</div>}
    </section>}
  </details>
}

function ReportField({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="flex min-w-0 flex-col gap-1 text-xs font-medium">{label}{children}</label>
}
