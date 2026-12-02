"use client"

import * as React from "react"
import { ShieldCheck } from "lucide-react"

import { PageShell, PageShellHeader } from "@/components/dashboard/page-shell"
import { Button } from "@/components/ui/button"
import {
  getAccessReviewConflicts,
  getAccessReviewWhoCan,
  listEmployees,
  type AccessReviewRow,
  type RoleConflictRow,
} from "@/lib/admin-api"
import { readAccessToken } from "@/lib/contracts-api"

/**
 * Access review: who can perform an action (optionally on one employee) and
 * through which role, plus members whose roles break segregation of duties.
 * Backed by GET /access-review/who-can and /access-review/conflicts
 * (permission access_review:read).
 */

const COMMON_PERMISSIONS = [
  "employee_salary:read",
  "employees:update",
  "leave_requests:approve",
  "payroll:runs-approve",
  "payroll:payments-confirm",
  "employee_finance:disbursements-approve",
  "self_service_requests:final_approve",
  "roles:assign-permission",
  "users:assign-role",
]

const SCOPE_LABELS: Record<string, string> = {
  self: "Own records",
  team: "Reporting line",
  department: "Departments",
  branch: "Branches",
  company: "Whole company",
}

type EmployeeOption = { id: number; label: string }

function scopeLabel(row: AccessReviewRow) {
  const base = row.scope_type ? SCOPE_LABELS[row.scope_type] ?? row.scope_type : "No reach"
  return row.scope_ids?.length ? `${base} (${row.scope_ids.length} selected)` : base
}

function validity(row: AccessReviewRow) {
  if (!row.valid_from && !row.valid_to) return "No limit"
  return `${row.valid_from ?? "…"} → ${row.valid_to ?? "…"}`
}

export function AccessReviewView() {
  const [tab, setTab] = React.useState<"who-can" | "conflicts">("who-can")
  const [permission, setPermission] = React.useState("employee_salary:read")
  const [employeeSearch, setEmployeeSearch] = React.useState("")
  const [employeeOptions, setEmployeeOptions] = React.useState<EmployeeOption[]>([])
  const [employee, setEmployee] = React.useState<EmployeeOption | null>(null)
  const [rows, setRows] = React.useState<AccessReviewRow[] | null>(null)
  const [conflicts, setConflicts] = React.useState<RoleConflictRow[] | null>(null)
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    const term = employeeSearch.trim()
    if (term.length < 2 || employee?.label === term) {
      setEmployeeOptions([])
      return
    }
    const token = readAccessToken()
    if (!token) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      listEmployees(token, { page: 1, limit: 8, search: term }, { signal: controller.signal })
        .then((result) =>
          setEmployeeOptions(
            (result.rows as Array<Record<string, unknown>>).map((row) => ({
              id: Number(row.id),
              label: [row.employee_no, [row.first_name, row.last_name].filter(Boolean).join(" ")]
                .filter(Boolean)
                .join(" · "),
            })),
          ),
        )
        .catch(() => undefined)
    }, 250)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [employeeSearch, employee])

  const runWhoCan = async (event?: React.FormEvent) => {
    event?.preventDefault()
    const token = readAccessToken()
    if (!token) return
    setLoading(true)
    setError(null)
    try {
      const result = await getAccessReviewWhoCan(token, permission.trim(), employee?.id)
      setRows(result.rows)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Failed to load access.")
    } finally {
      setLoading(false)
    }
  }

  const loadConflicts = React.useCallback(async () => {
    const token = readAccessToken()
    if (!token) return
    setLoading(true)
    setError(null)
    try {
      setConflicts((await getAccessReviewConflicts(token)).rows)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Failed to load conflicts.")
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    if (tab === "conflicts" && conflicts === null) void loadConflicts()
  }, [tab, conflicts, loadConflicts])

  return (
    <PageShell>
      <PageShellHeader
        icon={ShieldCheck}
        title="Access review"
        description="See who can do what, through which role and how far their access reaches, and find role combinations that break segregation of duties."
        withTabs
      />
      <div role="tablist" className="flex gap-1 border-b border-border px-4 sm:px-6">
        {(
          [
            ["who-can", "Who can"],
            ["conflicts", "Segregation conflicts"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            role="tab"
            type="button"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${
              tab === value
                ? "border-primary font-medium text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="space-y-4 p-4 sm:p-6">
        {error ? (
          <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
            {error}
          </p>
        ) : null}

        {tab === "who-can" ? (
          <>
            <form onSubmit={runWhoCan} className="grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
              <label className="space-y-1 text-sm">
                <span className="font-medium">Action (permission)</span>
                <input
                  list="access-review-permissions"
                  className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                  value={permission}
                  onChange={(event) => setPermission(event.target.value)}
                  placeholder="e.g. employee_salary:read"
                  required
                />
                <datalist id="access-review-permissions">
                  {COMMON_PERMISSIONS.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </label>
              <label className="relative space-y-1 text-sm">
                <span className="font-medium">
                  On employee <span className="font-normal text-muted-foreground">(optional)</span>
                </span>
                <input
                  className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                  value={employeeSearch}
                  onChange={(event) => {
                    setEmployeeSearch(event.target.value)
                    setEmployee(null)
                  }}
                  placeholder="Search name or employee number"
                />
                {employeeOptions.length ? (
                  <ul className="absolute z-10 mt-1 max-h-60 w-full overflow-y-auto rounded-md border bg-popover shadow">
                    {employeeOptions.map((option) => (
                      <li key={option.id}>
                        <button
                          type="button"
                          className="w-full px-3 py-2 text-left text-sm hover:bg-muted"
                          onClick={() => {
                            setEmployee(option)
                            setEmployeeSearch(option.label)
                            setEmployeeOptions([])
                          }}
                        >
                          {option.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </label>
              <Button type="submit" disabled={loading || !permission.trim()}>
                {loading ? "Checking…" : "Check"}
              </Button>
            </form>

            {rows ? (
              rows.length ? (
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full min-w-[44rem] text-sm">
                    <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2">Person</th>
                        <th className="px-3 py-2">Through</th>
                        <th className="px-3 py-2">Reach</th>
                        <th className="px-3 py-2">Valid</th>
                        {employee ? <th className="px-3 py-2">Reaches {employee.label}?</th> : null}
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {rows.map((row, index) => (
                        <tr key={`${row.membership_id}-${row.role ?? "direct"}-${index}`}>
                          <td className="px-3 py-2">
                            <div className="font-medium">{row.name || row.email}</div>
                            <div className="text-xs text-muted-foreground">
                              {[row.employee_no, row.email].filter(Boolean).join(" · ")}
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            {row.via === "direct" ? "Direct permission" : row.role_display_name ?? row.role}
                          </td>
                          <td className="px-3 py-2">{scopeLabel(row)}</td>
                          <td className="px-3 py-2">{validity(row)}</td>
                          {employee ? (
                            <td className="px-3 py-2">
                              {row.reaches_employee ? (
                                <span className="font-medium text-emerald-700 dark:text-emerald-400">Yes</span>
                              ) : (
                                <span className="text-muted-foreground">No</span>
                              )}
                            </td>
                          ) : null}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No one in this company holds “{permission}”.</p>
              )
            ) : (
              <p className="text-sm text-muted-foreground">Choose an action and press Check.</p>
            )}
          </>
        ) : conflicts === null || loading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : conflicts.length ? (
          <ul className="space-y-3">
            {conflicts.map((row) => (
              <li key={row.membership_id} className="rounded-lg border p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">{row.name || row.email}</span>
                  <span className="text-xs text-muted-foreground">{row.roles.join(", ")}</span>
                </div>
                <ul className="mt-2 space-y-1 text-sm">
                  {row.conflicts.map((conflict, index) => (
                    <li key={`${conflict.rule}-${index}`} className="flex gap-2">
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                          conflict.severity === "blocking"
                            ? "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200"
                            : "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200"
                        }`}
                      >
                        {conflict.severity === "blocking" ? "Conflict" : "Review"}
                      </span>
                      <span>{conflict.message}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No role combinations break segregation of duties.</p>
        )}
      </div>
    </PageShell>
  )
}
