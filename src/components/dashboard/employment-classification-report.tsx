"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { FluentSelect } from "@/components/ui/fluent-select"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { adminRequest, listBranches, listDepartments, type AdminRecord } from "@/lib/admin-api"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { CONTRACT_TYPES, EMPLOYEE_CATEGORIES, FIXED_TERM_REASONS, WORKING_ARRANGEMENTS } from "@/lib/employment-classification"
import { readStoredToken } from "./employee-profile/profile-shared"

const BASE = "/api/employees/classification"
const GROUPS: Record<string, { title: string; labels?: Record<string, string> }> = {
  employee_category: { title: "Employee category", labels: EMPLOYEE_CATEGORIES },
  working_arrangement: { title: "Working arrangement", labels: WORKING_ARRANGEMENTS },
  employment_status: { title: "Employment status" },
  contract_type: { title: "Contract type", labels: CONTRACT_TYPES },
  fixed_term_reason: { title: "Fixed-term reason", labels: FIXED_TERM_REASONS },
  nationality_classification: { title: "Nationality classification" },
  probation_status: { title: "Probation status" },
}
const METRICS = {
  records: "Employee records",
  employed: "Active and suspended",
  contract_expiring: "Contracts due within 30 days",
  contract_expired: "Expired contracts to review",
  probation_due: "Probation due within 30 days",
  permit_expiring: "Permits due within 30 days",
}
type Report = {
  as_of: string
  counts: Record<keyof typeof METRICS, number | null>
  groups: Record<string, Record<string, number>>
}
type MigrationException = {
  employee_id: number
  employee_number: string
  contract_id: number | null
  source_value: string
  code: string
}
type ExceptionsPage = { data: MigrationException[]; total: number; page: number; limit: number }

function toOptions(rows: AdminRecord[]) {
  return rows.flatMap((row) => row.id && typeof row.name === "string"
    ? [{ value: String(row.id), label: row.name }] : [])
}

function plainLabel(code: string) {
  if (code === "UNRECORDED") return "Not recorded"
  return code.toLowerCase().replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase())
}

export function EmploymentClassificationReport() {
  const actor = useDashboardActor()
  const canRead = canPerformPermission(actor.permissionLabels, "employment_classification:reports")
  const canReview = canPerformPermission(actor.permissionLabels, "employees:update")
  const token = readStoredToken()
  const [asOf, setAsOf] = React.useState("")
  const [branch, setBranch] = React.useState("")
  const [department, setDepartment] = React.useState("")
  const [category, setCategory] = React.useState("")
  const [arrangement, setArrangement] = React.useState("")
  const [branches, setBranches] = React.useState<AdminRecord[]>([])
  const [departments, setDepartments] = React.useState<AdminRecord[]>([])
  const [report, setReport] = React.useState<Report | null>(null)
  const [error, setError] = React.useState("")
  const [reportLoading, setReportLoading] = React.useState(false)
  const [showExceptions, setShowExceptions] = React.useState(false)
  const [page, setPage] = React.useState(1)
  const [exceptions, setExceptions] = React.useState<ExceptionsPage | null>(null)
  const [exceptionsError, setExceptionsError] = React.useState("")

  React.useEffect(() => {
    if (!token || !canRead) return
    const controller = new AbortController()
    const paging = { limit: 200 }
    const options = { signal: controller.signal }
    void Promise.allSettled([listBranches(token, paging, options), listDepartments(token, paging, options)])
      .then(([branchResult, departmentResult]) => {
        if (controller.signal.aborted) return
        if (branchResult.status === "fulfilled") setBranches(branchResult.value.rows)
        if (departmentResult.status === "fulfilled") setDepartments(departmentResult.value.rows)
      })
    return () => controller.abort()
  }, [canRead, token])

  React.useEffect(() => {
    if (!token || !canRead) return
    const controller = new AbortController()
    const query = new URLSearchParams()
    for (const [key, value] of Object.entries({ as_of: asOf, branch_id: branch, department_id: department, employee_category: category, working_arrangement: arrangement })) {
      if (value) query.set(key, value)
    }
    setError("")
    setReportLoading(true)
    void adminRequest<Report>(`${BASE}/summary?${query}`, { token, signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setReport(data) })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load the report.")
      })
      .finally(() => { if (!controller.signal.aborted) setReportLoading(false) })
    return () => controller.abort()
  }, [arrangement, asOf, branch, canRead, category, department, token])

  React.useEffect(() => {
    if (!token || !showExceptions || !canReview) return
    const controller = new AbortController()
    const query = new URLSearchParams({ page: String(page) })
    if (branch) query.set("branch_id", branch)
    if (department) query.set("department_id", department)
    setExceptions(null)
    setExceptionsError("")
    void adminRequest<ExceptionsPage>(`${BASE}/migration-exceptions?${query}`, { token, signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setExceptions(data) })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setExceptionsError(cause instanceof Error ? cause.message : "Could not load migration exceptions.")
      })
    return () => controller.abort()
  }, [branch, canReview, department, page, showExceptions, token])

  function downloadReport() {
    if (!report) return
    const records = [
      ["Reporting date", "Dimension", "Classification", "Count"],
      ...Object.entries(report.counts).filter(([, count]) => count !== null)
        .map(([key, count]) => [report.as_of, "Totals", METRICS[key as keyof typeof METRICS], count]),
      ...Object.entries(report.groups).flatMap(([key, values]) =>
        Object.entries(values).map(([code, count]) => [report.as_of, GROUPS[key].title, GROUPS[key].labels?.[code] ?? plainLabel(code), count])),
    ]
    const csv = records.map((line) => line.map((cell) => `"${String(cell ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n")
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }))
    const link = document.createElement("a")
    link.download = `employment-classification-${report.as_of}.csv`
    link.href = url
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  if (!actor.ready) return <p role="status">Loading…</p>
  if (!canRead) return <p>This classification report requires reporting access.</p>
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-lg font-semibold">Employment classification</h1>
        <Button variant="outline" disabled={!report || reportLoading || Boolean(error)} onClick={downloadReport}>Download CSV</Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <div><label htmlFor="classification-report-date" className="text-xs font-semibold">Reporting date</label><Input type="date" id="classification-report-date" value={asOf || report?.as_of || ""} onChange={(event) => setAsOf(event.target.value)} /></div>
        <FluentSelect label="Branch" value={branch} onChange={(value) => { setBranch(value); setPage(1) }} options={[{ value: "", label: "All branches" }, ...toOptions(branches)]} />
        <FluentSelect label="Department" value={department} onChange={(value) => { setDepartment(value); setPage(1) }} options={[{ value: "", label: "All departments" }, ...toOptions(departments)]} />
        <FluentSelect label="Category" value={category} onChange={setCategory} options={[{ value: "", label: "All categories" }, ...Object.entries(EMPLOYEE_CATEGORIES).map(([value, label]) => ({ value, label }))]} />
        <FluentSelect label="Arrangement" value={arrangement} onChange={setArrangement} options={[{ value: "", label: "All arrangements" }, ...Object.entries(WORKING_ARRANGEMENTS).map(([value, label]) => ({ value, label }))]} />
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : reportLoading || !report ? <p role="status">Loading classification counts…</p> : <>
        <dl className="grid gap-4 border-y py-4 sm:grid-cols-2 xl:grid-cols-3">
          {(Object.entries(METRICS) as [keyof typeof METRICS, string][]).map(([key, title]) => (
            <div key={key}><dt className="text-sm text-muted-foreground">{title}</dt><dd className="text-lg font-semibold">{report.counts[key] ?? "Unavailable for this date"}</dd></div>
          ))}
        </dl>
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {Object.entries(GROUPS).map(([key, group]) => (
            <div key={key} className="min-w-0">
              <h2 className="border-b pb-2 text-sm font-semibold">{group.title}</h2>
              <dl>{Object.entries(report.groups[key] ?? {}).sort(([, left], [, right]) => right - left).map(([code, count]) => (
                <div key={code} className="flex justify-between gap-2 border-b py-1.5 text-sm">
                  <dt>{group.labels?.[code] ?? plainLabel(code)}</dt><dd className="tabular-nums">{count}</dd>
                </div>
              ))}</dl>
              {!Object.keys(report.groups[key] ?? {}).length && <p className="py-1.5 text-sm text-muted-foreground">No records</p>}
            </div>
          ))}
        </div>
      </>}
      {canReview && <section className="space-y-3 border-t pt-4">
        <Button variant="outline" onClick={() => setShowExceptions(!showExceptions)} aria-expanded={showExceptions}>
          {showExceptions ? "Hide migration exceptions" : "View migration exceptions"}
        </Button>
        {showExceptions && (exceptionsError ? <p role="alert">{exceptionsError}</p> : !exceptions ? <p role="status">Loading migration exceptions…</p> : <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b">{["Employee", "Contract", "Legacy value", "Review item"].map((label) => <th key={label} scope="col" className="p-2">{label}</th>)}</tr></thead>
              <tbody>{exceptions.data.map((item) => <tr key={`${item.employee_id}:${item.contract_id}:${item.code}`} className="border-b">
                <td className="p-2">{item.employee_number}</td><td className="p-2">{item.contract_id ?? "—"}</td>
                <td className="p-2">{plainLabel(item.source_value)}</td><td className="p-2">{plainLabel(item.code)}</td>
              </tr>)}</tbody>
            </table>
          </div>
          {!exceptions.total ? <p className="text-sm text-muted-foreground">No exceptions in this scope.</p> : <div className="flex items-center gap-3">
            <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
            <span className="text-sm">{exceptions.total} exceptions · page {page}</span>
            <Button variant="outline" disabled={page * exceptions.limit >= exceptions.total} onClick={() => setPage(page + 1)}>Next</Button>
          </div>}
        </>)}
      </section>}
    </section>
  )
}
