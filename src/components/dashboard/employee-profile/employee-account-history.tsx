"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { UmojaLoader } from "@/components/ui/umoja-loader"
import { getEmployeeAccessHistory, type EmployeeAccessHistoryEntry } from "@/lib/admin-api"

const eventLabels: Record<string, string> = {
  COMPANY_MEMBERSHIP_ADDED: "Company access activated",
  COMPANY_MEMBERSHIP_REMOVED: "Company access deactivated",
  ROLE_ASSIGNED: "Role assigned or updated",
  ROLE_REVOKED: "Role removed",
  DIRECT_PERMISSION_ASSIGNED: "Direct permission assigned or updated",
  DIRECT_PERMISSION_REVOKED: "Direct permission removed",
  MEMBERSHIP_PERMISSION_BLOCKED: "Permission blocked",
  MEMBERSHIP_PERMISSION_UNBLOCKED: "Permission unblocked",
  MEMBERSHIP_ROLE_CHANGED: "Assigned role access updated",
  EMPLOYEE_UPDATED: "Employee login link changed",
  USER_STATUS_CHANGED: "Login account status changed",
}

function HistoryValues({ title, values }: { title: string; values: EmployeeAccessHistoryEntry["old_values"] }) {
  return <div className="min-w-0">
    <h4 className="text-sm font-medium">{title}</h4>
    {values ? <dl className="mt-1 grid gap-1 text-xs">{Object.entries(values).map(([key, value]) => <div key={key} className="break-words">
      <dt className="font-medium capitalize">{key.replaceAll("_", " ")}</dt>
      <dd className="text-muted-foreground">{value == null ? "None" : typeof value === "object" ? JSON.stringify(value) : String(value)}</dd>
    </div>)}</dl> : <p className="text-xs text-muted-foreground">None</p>}
  </div>
}

export function EmployeeAccountHistory({ token, employeeId }: { token: string; employeeId: number }) {
  const [page, setPage] = useState(1)
  const [result, setResult] = useState<Awaited<ReturnType<typeof getEmployeeAccessHistory>> | null>(null)
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    getEmployeeAccessHistory(token, employeeId, page, controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult(data)
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Access history could not be loaded.")
    })
    return () => controller.abort()
  }, [employeeId, page, retry, token])

  function load(nextPage: number) {
    setResult(null)
    setError("")
    setPage(nextPage)
    if (nextPage === page) setRetry((current) => current + 1)
  }

  return <section className="space-y-2" aria-label="Access history">
    <h3 className="text-sm font-semibold">Access history</h3>
    {error ? <div className="space-y-2"><p role="alert" className="text-sm text-destructive">{error}</p><Button variant="outline" size="sm" onClick={() => load(page)}>Retry</Button></div> : null}
    {!error && !result ? <UmojaLoader variant="content" compact label="Loading access history" /> : null}
    {result?.data.length ? <ul className="divide-y divide-border rounded-md border border-border px-3">
      {result.data.map((entry) => <li key={entry.id} className="py-2 text-sm">
        <details>
          <summary className="cursor-pointer font-medium">{eventLabels[entry.event_type] ?? entry.event_type.toLowerCase().replaceAll("_", " ")}</summary>
          <p className="pt-1 text-xs text-muted-foreground">
            <time dateTime={entry.occurred_at}>{new Date(entry.occurred_at).toLocaleString()}</time>
            {" · "}{entry.actor_name || (entry.actor_user_id ? `User ${entry.actor_user_id}` : "System")}
          </p>
          {entry.reason ? <p className="pt-1">{entry.reason}</p> : null}
          <div className="grid gap-3 py-2 sm:grid-cols-2">
            <HistoryValues title="Before" values={entry.old_values} />
            <HistoryValues title="After" values={entry.new_values} />
          </div>
        </details>
      </li>)}
    </ul> : result ? <p className="text-sm text-muted-foreground">No access changes recorded for this membership.</p> : null}
    {result && (result.meta.hasPreviousPage || result.meta.hasNextPage) ? <nav className="flex items-center gap-2" aria-label="Access history pages">
      <Button variant="outline" size="sm" disabled={!result.meta.hasPreviousPage} onClick={() => load(page - 1)}>Previous</Button>
      <span className="text-sm">Page {result.meta.currentPage} of {result.meta.totalPages}</span>
      <Button variant="outline" size="sm" disabled={!result.meta.hasNextPage} onClick={() => load(page + 1)}>Next</Button>
    </nav> : null}
  </section>
}
