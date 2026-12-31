"use client"

import * as React from "react"
import { adminRequest, postAdminBlob } from "@/lib/admin-api"
import { saveBlob } from "@/lib/contracts-api"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { CompanyFinanceReportApproval } from "@/components/dashboard/company-finance-report-approval"

const resource = "/api/analytics/payroll-reporting"
const views = {
  REGISTER: "Payroll register",
  COST: "Employer cost by organization",
  UNPAID: "Unpaid and held wages",
  VARIANCE: "Payroll variance",
  MOVEMENTS: "Payment and posting evidence",
} as const
type ReportView = keyof typeof views
type Company = { id: number; name: string; financial_year_start_month: number; can_export: boolean }
type Row = Record<string, string | number | null>
type Results = { rows: Row[]; totals: Row[]; has_more: boolean; page: number }
type Filters = { company_ids: number[]; date_from: string; date_to: string; currency?: string; view: ReportView }

const totalsColumns = ["company", "currency", "gross_pay", "paye", "net_pay", "employer_cost", "cash_due", "confirmed_cash", "cash_difference"]
const headings: Record<string, string> = {
  gross_pay: "Gross pay", paye: "PAYE", cash_difference: "Cash difference", employee_name: "Employee name",
  journal_id: "GL journal", gl_posting_date: "GL posting date", last_paid_on: "Last verified payment",
}

function currentMonth() {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Dar_es_Salaam", year: "numeric", month: "2-digit" }).formatToParts(new Date())
  const year = Number(date.find((item) => item.type === "year")?.value)
  const month = Number(date.find((item) => item.type === "month")?.value)
  return { from: `${year}-${String(month).padStart(2, "0")}-01`, to: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10) }
}

function ReportTable({ label, rows, columns = Object.keys(rows[0] ?? {}) }: { label: string; rows: Row[]; columns?: string[] }) {
  if (!rows.length) return <p className="py-2 text-sm text-muted-foreground">No records match this report.</p>
  return <div className="overflow-x-auto rounded-md border border-border">
    <table className="w-full text-left text-sm" aria-label={label}>
      <thead className="bg-muted/70"><tr>{columns.map((key) => <th key={key} scope="col" className="whitespace-nowrap px-3 py-2">
        {headings[key] ?? key.replaceAll("_", " ").replace(/^./, (character) => character.toUpperCase())}
      </th>)}</tr></thead>
      <tbody>{rows.map((row, index) => <tr key={index} className="border-t border-border">{columns.map((key) =>
        <td key={key} className="whitespace-nowrap px-3 py-2 tabular-nums">
          {key === "company" ? row.company ?? "All selected companies" : row[key] ?? "—"}
        </td>)}</tr>)}</tbody>
    </table>
  </div>
}

export function PayrollReportWorkspace({ token }: { token: string }) {
  const [companies, setCompanies] = React.useState<Company[]>([])
  const [selected, setSelected] = React.useState<number[]>([])
  const [from, setFrom] = React.useState(() => currentMonth().from)
  const [to, setTo] = React.useState(() => currentMonth().to)
  const [currency, setCurrency] = React.useState("")
  const [view, setView] = React.useState<ReportView>("REGISTER")
  const [result, setResult] = React.useState<Results | null>(null)
  const [applied, setApplied] = React.useState<Filters | null>(null)
  const [pending, setPending] = React.useState(false)
  const [error, setError] = React.useState("")

  React.useEffect(() => {
    const controller = new AbortController()
    adminRequest<Company[]>(resource + "/companies", { token, signal: controller.signal }).then((items) => {
      if (controller.signal.aborted) return
      setCompanies(items)
      setSelected(items.length ? [items[0].id] : [])
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Could not load payroll reporting companies.")
    })
    return () => controller.abort()
  }, [token])

  async function preview(filters: Filters, page = 1) {
    setPending(true)
    setError("")
    try {
      const data = await adminRequest<Results>(resource + "/preview", { token, method: "POST", body: { ...filters, page } })
      setResult(data)
      setApplied(filters)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not run the payroll report.")
    } finally {
      setPending(false)
    }
  }

  async function download(format: "CSV" | "XLSX") {
    if (!applied) return
    setPending(true)
    setError("")
    try {
      const file = await postAdminBlob(resource + "/export", token, { ...applied, format }, `payroll-report.${format.toLowerCase()}`)
      saveBlob(file.blob, file.filename)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not download the payroll report.")
    } finally {
      setPending(false)
    }
  }

  const canExport = applied?.company_ids.every((id) => companies.find((item) => item.id === id)?.can_export)
  const reportView = applied?.view ?? view
  return <section className="space-y-4 p-4 sm:p-6">
    <h2 className="text-lg font-semibold">Payroll reporting</h2>
    <CompanyFinanceReportApproval token={token} />
    <form onSubmit={(event) => {
      event.preventDefault()
      void preview({ company_ids: selected, date_from: from, date_to: to, currency: currency.toUpperCase() || undefined, view })
    }} onChange={() => { setResult(null); setApplied(null) }}>
      <fieldset disabled={pending} className="space-y-3">
        <fieldset className="flex flex-wrap gap-x-4 gap-y-2">
          <legend className="pb-1 text-sm font-medium">Companies</legend>
          {companies.map((company) => <label key={company.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={selected.includes(company.id)} onChange={(event) => {
              setSelected((ids) => event.target.checked ? [...ids, company.id] : ids.filter((id) => id !== company.id))
            }} />
            <span>{company.name} <span className="text-muted-foreground">(financial year starts {new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, company.financial_year_start_month - 1, 1)))})</span></span>
          </label>)}
        </fieldset>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm">Report<select className="h-9 rounded-md border border-input bg-background px-2" value={view} onChange={(event) => setView(event.target.value as ReportView)}>
            {Object.entries(views).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select></label>
          <label className="grid gap-1 text-sm">From<Input type="date" required value={from} onChange={(event) => setFrom(event.target.value)} /></label>
          <label className="grid gap-1 text-sm">To<Input type="date" required min={from} value={to} onChange={(event) => setTo(event.target.value)} /></label>
          <label className="grid gap-1 text-sm">Currency<Input value={currency} pattern="[A-Za-z]{3}" placeholder="All currencies" maxLength={3} onChange={(event) => setCurrency(event.target.value)} /></label>
          <Button type="submit" disabled={!selected.length || pending}>Run payroll report</Button>
        </div>
      </fieldset>
    </form>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {pending && <p role="status" className="text-sm text-muted-foreground">Preparing payroll data…</p>}
    {result && applied && <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{views[reportView]}</h3>
        {canExport && <div className="flex gap-2">
          <Button variant="outline" disabled={pending} onClick={() => void download("CSV")}>Download CSV</Button>
          <Button variant="outline" disabled={pending} onClick={() => void download("XLSX")}>Download Excel</Button>
        </div>}
      </div>
      <p className="text-sm text-muted-foreground">{reportView === "MOVEMENTS"
        ? "The detail uses evidence dates. Payroll totals use payroll period start and show the current confirmed cash position."
        : reportView === "VARIANCE" ? "The comparison uses the immediately preceding range of the same length."
          : "The range uses payroll period start for regular runs and exit date for independent settlements. Cash reflects confirmed evidence available today."}</p>
      <ReportTable label="Payroll totals by company and currency" rows={result.totals} columns={totalsColumns} />
      <ReportTable label={views[reportView]} rows={result.rows} />
      {result.page > 1 || result.has_more ? <div className="flex items-center gap-2">
        <Button variant="outline" disabled={pending || result.page === 1} onClick={() => void preview(applied, result.page - 1)}>Previous page</Button>
        <span className="text-sm">Page {result.page}</span>
        <Button variant="outline" disabled={pending || !result.has_more} onClick={() => void preview(applied, result.page + 1)}>Next page</Button>
      </div> : null}
    </>}
  </section>
}
