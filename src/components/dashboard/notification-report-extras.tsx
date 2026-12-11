"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import { FluentSelect } from "@/components/ui/fluent-select"
import { notificationAutomationApi } from "@/lib/notification-automation-api"

export function NotificationQueueHealth({ token }: { token: string }) {
  const [health, setHealth] = React.useState<Awaited<ReturnType<typeof notificationAutomationApi.queueHealth>>>(null)
  React.useEffect(() => {
    if (!token) return
    let active = true
    const refresh = () => void notificationAutomationApi.queueHealth(token).then(value => {
      if (active) setHealth(value?.open_since ? value : null)
    }).catch(() => undefined)
    refresh()
    const timer = window.setInterval(refresh, 60_000)
    return () => { active = false; window.clearInterval(timer) }
  }, [token])
  if (!health?.open_since) return null
  return <div role="alert" className="border-y border-amber-400/70 bg-amber-50 px-4 py-3 text-sm text-amber-950 sm:px-6 dark:bg-amber-950/60 dark:text-amber-100">
    Notification queue backlog. {health.pending_count} entries are ready for processing. The oldest has been waiting since {health.oldest_pending_at && new Date(health.oldest_pending_at).toLocaleString()}.
  </div>
}

export function NotificationGroupReport({ token }: { token: string }) {
  const [summary, setSummary] = React.useState<Awaited<ReturnType<typeof notificationAutomationApi.groupReport>> | null>(null)
  React.useEffect(() => {
    let active = true
    if (token) void notificationAutomationApi.groupReport(token).then(value => { if (active) setSummary(value) }).catch(() => undefined)
    return () => { active = false }
  }, [token])
  if (!summary?.accessible) return null
  return <details className="border-y p-4 sm:px-6">
    <summary className="cursor-pointer text-sm font-semibold">Company group delivery summary</summary>
    <div className="mt-3 overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-sm">
      <thead><tr>{["Company", "Generated", "Provider accepted", "Delivered", "Needs attention"].map(label => <th key={label} className="p-2">{label}</th>)}</tr></thead>
      <tbody>{summary.companies.map(row => <tr className="border-t" key={row.company_id}>
        <td className="p-2">{row.name}</td><td className="p-2">{row.generated}</td><td className="p-2">{row.accepted}</td>
        <td className="p-2">{row.delivered}</td><td className="p-2">{row.needs_attention}</td>
      </tr>)}</tbody>
    </table></div>
  </details>
}

export function BirthdayRegisterPanel({ token, canExport }: { token: string; canExport: boolean }) {
  const [days, setDays] = React.useState("register")
  const [result, setResult] = React.useState<Awaited<ReturnType<typeof notificationAutomationApi.birthdayRegister>> | null>(null)
  const [selectedDepartment, setSelectedDepartment] = React.useState("all")
  const [applied, setApplied] = React.useState<URLSearchParams | null>(null)
  const [error, setError] = React.useState("")
  const [busy, setBusy] = React.useState(false)

  async function run(event: React.FormEvent) {
    event.preventDefault()
    setError(""); setBusy(true)
    const query = new URLSearchParams()
    if (days !== "register") query.set("days", days)
    if (selectedDepartment !== "all") query.set("department", selectedDepartment)
    try { setResult(await notificationAutomationApi.birthdayRegister(token, query)); setApplied(query) }
    catch (error) { setError(error instanceof Error ? error.message : "Unable to load birthdays.") }
    finally { setBusy(false) }
  }

  async function download(format: "csv" | "xlsx" | "pdf") {
    if (!applied) return
    setError("")
    try {
      const url = URL.createObjectURL(await notificationAutomationApi.exportBirthdayRegister(token, applied, format))
      const link = document.createElement("a")
      link.href = url; link.download = `birthday-register.${format}`; link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1_000)
    } catch (error) { setError(error instanceof Error ? error.message : "Unable to export birthdays.") }
  }

  return <details className="border-y p-4 sm:px-6">
    <summary className="cursor-pointer text-sm font-semibold">Employee birthday reports</summary>
    <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={event => void run(event)}>
      <FluentSelect label="Birthday report" value={days} onChange={value => { setDays(value); setSelectedDepartment("all") }} options={[
        { value: "register", label: "Birthday register" }, { value: "7", label: "Upcoming 7 days" }, { value: "31", label: "Upcoming 31 days" },
      ]} />
      <FluentSelect label="Birthday department" value={selectedDepartment} onChange={setSelectedDepartment}
        options={[{ value: "all", label: "All accessible departments" }, ...(result?.departments.filter(row => row.id !== null)
          .map(row => ({ value: String(row.id), label: row.department })) ?? [])]} />
      <Button type="submit" size="sm" disabled={busy}>{busy ? "Loading…" : "Run birthday report"}</Button>
    </form>
    {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    {result && <div className="mt-3 space-y-3">
      <dl className="flex flex-wrap gap-3" aria-label="Birthdays by department">{result.departments.map(row => <div key={row.id ?? "unassigned"} className="rounded border px-3 py-2 text-sm">
        <dt>{row.department}</dt><dd>{row.count}</dd>
      </div>)}</dl>
      {result.employees.length === 0 ? <p className="text-sm text-muted-foreground">No opted-in birthdays match the report.</p> :
        <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead><tr>{["Employee", "Department", "Birthday (month-day)", "Next occurrence"].map(label => <th key={label} className="p-2">{label}</th>)}</tr></thead>
          <tbody>{result.employees.map((row, index) => <tr key={index} className="border-t">
            <td className="p-2">{row.name}</td><td className="p-2">{row.department}</td><td className="p-2">{row.month_day}</td><td className="p-2">{row.upcoming}</td>
          </tr>)}</tbody>
        </table></div>}
      {canExport && <div className="flex flex-wrap gap-2">{(["csv", "xlsx", "pdf"] as const).map(format => <Button key={format} type="button" variant="outline" size="sm"
        onClick={() => void download(format)}>Export {format === "xlsx" ? "Excel" : format.toUpperCase()}</Button>)}</div>}
    </div>}
  </details>
}
