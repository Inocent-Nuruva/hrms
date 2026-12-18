"use client"

import * as React from "react"
import Link from "next/link"
import { DownloadIcon, PlayIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DateInput } from "@/components/ui/date-input"
import { Input } from "@/components/ui/input"
import { StandardTable, StandardTableBody, StandardTableCell, StandardTableHead, StandardTableHeader, StandardTableRow } from "@/components/ui/standard-fluent-table"
import {
  downloadStatutoryFiling, getStatutoryFilingSetup, getStatutoryReportHistory, openStatutoryReport,
  getStatutoryFilingReceipts, recordStatutoryFilingReceipt, runStatutoryReport, saveStatutoryFundRegistration,
  type StatutoryFilingExportParams, type StatutoryFilingRun, type StatutoryFilingSetup,
  type StatutoryFilingReceipt, type StatutoryFilingTotal, type StatutoryFundRegistration, type StatutoryReportHistory, type StatutoryReportRunPayload,
} from "@/lib/admin-api"

const issueLabels: Record<string, string> = {
  MISSING_STATUTORY_SNAPSHOT: "Missing locked statutory breakdown",
  MISSING_PAYMENT: "No verified salary settlement",
  INCOMPLETE_PAYMENT: "Salary settlement is incomplete",
  PAYMENT_MONTH_REVIEW_REQUIRED: "Withholding month review required",
  PAYMENT_MONTH_REVIEW_OUTDATED: "Withholding review needs reconciliation",
}

const monthNames = Array.from({ length: 12 }, (_, index) => new Intl.DateTimeFormat("en-TZ", {
  month: "long", timeZone: "UTC",
}).format(new Date(Date.UTC(2024, index, 1))))

const selectClass = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
const issuePageSize = 20
const reportNames = { PAYE_PENSION: "PAYE and pension", PAYE: "PAYE", PENSION: "Pension", CONTRIBUTIONS: "Health, loans, levies and WCF" }
const authorityOptions = {
  PENSION: ["NSSF", "PSSSF", "ZSSF"],
  HEALTH_INSURANCE: ["NHIF", "ZHSF"],
  STUDENT_LOAN: ["HESLB"],
  EMPLOYER_LEVY: ["SDL"],
  WORKERS_COMPENSATION: ["WCF"],
  INCOME_TAX: [],
} as const
type FilingSchemeType = keyof typeof authorityOptions
const reportDateTime = new Intl.DateTimeFormat("en-TZ", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Dar_es_Salaam",
})

function downloadFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

function downloadTotals(report: StatutoryFilingRun) {
  const cell = (value: string | number) => {
    const text = String(value)
    const safe = /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(text) && !/^-?\d+(?:\.\d+)?$/.test(text) ? `'${text}` : text
    return `"${safe.replace(/"/g, '""')}"`
  }
  const booked = report.reportCode === "CONTRIBUTIONS"
  const header = ["Tax year", booked ? "Payroll month" : "Payment month", "Scheme code", "Scheme", "Currency", "Employees", "Employee amount", "Employer amount", "Total"]
  const rows = report.snapshot.monthly_totals.map((total) => [
    report.snapshot.tax_year.year, total.payment_month ?? "", total.scheme_code, total.scheme_name,
    total.currency, total.employee_count, total.employee_amount, total.employer_amount, total.total_amount,
  ])
  const csv = [header, ...rows].map((row) => row.map(cell).join(",")).join("\r\n")
  downloadFile(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }), `${report.runNo}.csv`)
}

function FilingTotals({ rows, showMonth, booked }: { rows: StatutoryFilingTotal[]; showMonth?: boolean; booked?: boolean }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">No statutory amounts in this period.</p>
  return <div className="overflow-x-auto rounded-md border border-border">
    <StandardTable>
      <StandardTableHeader><StandardTableRow>
        {showMonth ? <StandardTableHead>{booked ? "Payroll month" : "Payment month"}</StandardTableHead> : null}
        {["Scheme", "Currency", "Employees", "Employee amount", "Employer amount", "Total"].map((label) => <StandardTableHead key={label}>{label}</StandardTableHead>)}
      </StandardTableRow></StandardTableHeader>
      <StandardTableBody>{rows.map((row) => <StandardTableRow key={JSON.stringify([row.payment_month, row.scheme_code, row.currency])}>
        {showMonth ? <StandardTableCell>{row.payment_month}</StandardTableCell> : null}
        <StandardTableCell>{row.scheme_name} ({row.scheme_code})</StandardTableCell>
        <StandardTableCell>{row.currency}</StandardTableCell>
        <StandardTableCell>{row.employee_count}</StandardTableCell>
        <StandardTableCell className="tabular-nums">{row.employee_amount}</StandardTableCell>
        <StandardTableCell className="tabular-nums">{row.employer_amount}</StandardTableCell>
        <StandardTableCell className="tabular-nums font-medium">{row.total_amount}</StandardTableCell>
      </StandardTableRow>)}</StandardTableBody>
    </StandardTable>
  </div>
}

function FundRegistrationForm({ token, scheme, schemeType, registration, onSave }: {
  token: string; scheme: string; registration?: StatutoryFundRegistration;
  schemeType: FilingSchemeType;
  onSave: (registration: StatutoryFundRegistration) => void;
}) {
  const authorities = scheme === "SDL_ZNZ" ? ["SDL_ZNZ"] as const : authorityOptions[schemeType]
  const [fund, setFund] = React.useState<StatutoryFundRegistration["fund"] | "">(
    scheme === "SDL_ZNZ" ? "SDL_ZNZ" : registration?.fund ?? (authorities.length === 1 ? authorities[0] : ""),
  )
  const [number, setNumber] = React.useState(registration?.registration_number ?? "")
  const [regionCode, setRegionCode] = React.useState(registration?.region_code ?? "")
  const [voteNumber, setVoteNumber] = React.useState(registration?.employer_vote_number ?? "")
  const [saving, setSaving] = React.useState(false)
  const [message, setMessage] = React.useState("")
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!fund || !number.trim()) return
    setSaving(true)
    setMessage("")
    try {
      const saved = await saveStatutoryFundRegistration(token, {
        scheme_code: scheme,
        fund,
        registration_number: number.trim(),
        region_code: regionCode.trim() || undefined,
        employer_vote_number: fund === "PSSSF" ? voteNumber.trim() || null : undefined,
      })
      onSave(saved)
      setMessage("Fund registration saved.")
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save the registration.")
    } finally {
      setSaving(false)
    }
  }
  return <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={(event) => void submit(event)}>
    <label className="grid gap-1.5 text-sm">Authority<select className={selectClass} required value={fund} onChange={(event) => setFund(event.target.value as typeof fund)}>
      <option value="">Select an authority</option>{authorities.map((code) => <option key={code} value={code}>{code === "SDL_ZNZ" ? "Zanzibar SDL" : code}</option>)}
    </select></label>
    <label className="grid gap-1.5 text-sm">Employer registration number<Input required maxLength={80} value={number} onChange={(event) => setNumber(event.target.value)} /></label>
    <label className="grid gap-1.5 text-sm">Region code<Input maxLength={40} value={regionCode} onChange={(event) => setRegionCode(event.target.value)} /></label>
    {fund === "PSSSF" ? <label className="grid gap-1.5 text-sm">Employer vote number<Input maxLength={80} value={voteNumber} onChange={(event) => setVoteNumber(event.target.value)} /></label> : null}
    <Button type="submit" variant="outline" disabled={saving || !fund || !number.trim()}>{saving ? "Saving…" : "Save registration"}</Button>
    {message ? <p role="status" className="basis-full text-sm">{message}</p> : null}
  </form>
}

function FilingDownloads({ report, token, canExport, canConfigure, canRecordReceipt }: {
  report: StatutoryFilingRun; token: string; canExport: boolean; canConfigure: boolean; canRecordReceipt: boolean;
}) {
  const targets = new Map<string, StatutoryFilingExportParams & { title: string; schemeType: FilingSchemeType }>()
  const yearClosed = report.snapshot.tax_year.to < new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Dar_es_Salaam" }).format(new Date())
  for (const line of report.snapshot.lines ?? []) {
    const month = line.payment_date.slice(0, 7)
    const [year, number] = month.split("-").map(Number)
    const end = new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10)
    if (report.snapshot.period.dateFrom > `${month}-01` || report.snapshot.period.dateTo < end) continue
    const kind = line.scheme_type === "PENSION" ? "PENSION" : line.scheme_type === "INCOME_TAX" ? "PAYE" : "CONTRIBUTION"
    const scheme_code = kind === "PAYE" ? undefined : line.scheme_code
    targets.set(`${month}:${kind}:${scheme_code ?? ""}`, {
      month, kind, scheme_code, schemeType: line.scheme_type, title: `${month} · ${scheme_code ? line.scheme_name : "TRA PAYE"}`,
    })
    if (yearClosed && line.scheme_type === "WORKERS_COMPENSATION" && report.snapshot.period.dateFrom <= `${year}-01-01` &&
      report.snapshot.period.dateTo >= `${year}-12-31`) {
      targets.set(`${year}:ANNUAL:${scheme_code}`, {
        year, kind: "CONTRIBUTION", scheme_code, schemeType: line.scheme_type, title: `${year} · WCF annual earnings`,
      })
    }
  }
  const [selection, setSelection] = React.useState("")
  const activeKey = targets.has(selection) ? selection : targets.keys().next().value
  const target = activeKey ? targets.get(activeKey) : undefined
  const [setup, setSetup] = React.useState<StatutoryFilingSetup | null>(null)
  const [error, setError] = React.useState("")
  const [downloading, setDownloading] = React.useState(false)
  React.useEffect(() => {
    let active = true
    getStatutoryFilingSetup(token).then((value) => {
      if (active) setSetup(value)
    }).catch((error) => {
      if (active) setError(error instanceof Error ? error.message : "Could not load statutory filing setup.")
    })
    return () => { active = false }
  }, [token])

  async function download(archive = false) {
    if (!target) return
    setDownloading(true)
    setError("")
    try {
      const { blob, filename } = await downloadStatutoryFiling(token, report.id, {
        kind: target.kind,
        month: target.month,
        year: target.year,
        scheme_code: target.scheme_code,
        ...(target.kind !== "CONTRIBUTION" ? { layout: "TEMPLATE" as const } : {}),
        ...(archive && { archive: "yes" as const }),
      })
      downloadFile(blob, filename)
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not download the filing schedule.")
    } finally {
      setDownloading(false)
    }
  }

  if (!target) return null
  const scheme = target.scheme_code
  const registration = scheme ? setup?.registrations[scheme] : undefined
  const needsLegal = setup && (!setup.has_address || (target.kind === "PAYE" && !setup.has_tin))
  return <section className="space-y-3 rounded-md border border-border p-4">
    <div>
      <h3 className="font-semibold">Filing schedules</h3>
      <p className="text-sm text-muted-foreground">{target.kind === "CONTRIBUTION"
        ? "Download booked payroll contributions as a supporting schedule for the authority’s filing process."
        : "Download a filled filing workbook and use the authority’s current layout for portal upload."}</p>
    </div>
    <div className="flex flex-wrap items-end gap-3">
      <label className="grid gap-1.5 text-sm">Filing period and scheme<select className={selectClass} value={activeKey} onChange={(event) => { setSelection(event.target.value); setError("") }}>
        {[...targets].sort(([left], [right]) => left.localeCompare(right)).map(([key, entry]) => <option key={key} value={key}>{entry.title}</option>)}
      </select></label>
      {canExport ? <Button variant="outline" disabled={downloading || !setup || Boolean(needsLegal) || Boolean(scheme && !registration)} onClick={() => void download()}>
        <DownloadIcon data-icon="inline-start" />{downloading ? "Preparing…" : "Download filled XLSX"}
      </Button> : null}
      {canExport ? (
        <Button variant="outline" disabled={downloading} onClick={() => void download(true)}>{target.kind === "PAYE" ? "Download archived PAYE workbook" : "Download archived workbook"}</Button>
      ) : null}
    </div>
    {needsLegal ? <p className="text-sm">Complete the required employer details under <Link className="text-primary underline" href="/dashboard/employees/contracts?tab=company">Company details</Link>.</p> : null}
    {scheme && setup ? <details open={!registration || undefined}>
      <summary className="cursor-pointer text-sm">{registration ? `${registration.fund} employer registration on file` : "Employer registration required"}</summary>
      {canConfigure ? <FundRegistrationForm key={scheme} token={token} scheme={scheme} schemeType={target.schemeType} registration={registration} onSave={(saved) => setSetup((current) => current && ({ ...current, registrations: { ...current.registrations, [scheme]: saved } }))} /> : null}
    </details> : null}
    {canExport && <FilingReceipts key={activeKey} token={token} reportId={report.id} target={target} canRecord={canRecordReceipt && (!scheme || !!registration)} />}
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
  </section>
}

function FilingReceipts({ token, reportId, target, canRecord }: {
  token: string; reportId: string; target: StatutoryFilingExportParams; canRecord: boolean;
}) {
  const [rows, setRows] = React.useState<StatutoryFilingReceipt[]>([])
  const [reference, setReference] = React.useState("")
  const [date, setDate] = React.useState("")
  const [outcome, setOutcome] = React.useState<NonNullable<StatutoryFilingReceipt["outcome"]>>("SUBMITTED")
  const [evidence, setEvidence] = React.useState("")
  const [feedback, setFeedback] = React.useState("")
  const [saving, setSaving] = React.useState(false)
  const [open, setOpen] = React.useState(false)
  React.useEffect(() => {
    if (!open) return
    let active = true
    getStatutoryFilingReceipts(token, reportId).then((result) => {
      if (active) setRows(result)
    }).catch((error) => {
      if (active) setFeedback(error instanceof Error ? error.message : "Could not load receipts.")
    })
    return () => { active = false }
  }, [open, token, reportId])

  async function record(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setFeedback("")
    try {
      const { kind, month, year, scheme_code } = target
      const receipt = await recordStatutoryFilingReceipt(token, reportId, {
        kind, month, year, scheme_code, authority_reference: reference.trim(), submitted_on: date, outcome,
        ...(kind !== "CONTRIBUTION" && { layout: "TEMPLATE" as const }),
        ...(evidence.trim() && { outcome_evidence: evidence.trim() }),
      })
      setRows((current) => [...current.filter((row) => row.filing_period !== receipt.filing_period || row.scheme_code !== receipt.scheme_code || row.authority_reference !== receipt.authority_reference), receipt])
      setReference("")
      setDate("")
      setOutcome("SUBMITTED")
      setEvidence("")
      setFeedback("Receipt recorded.")
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Could not record the receipt.")
    } finally {
      setSaving(false)
    }
  }

  const selected = rows.filter((row) => row.filing_period === (target.month ?? String(target.year)) && row.scheme_code === (target.scheme_code ?? ""))
  return <details onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer text-sm">Authority filing receipts</summary>
    {selected.length > 0 && <ul className="my-2 space-y-1 text-sm">{selected.map((row) => <li key={row.authority_reference}>
      {row.authority} {row.authority_reference} · {row.outcome ?? "SUBMITTED"} · {row.submitted_on}
      {row.outcome_evidence && <p>{row.outcome_evidence}</p>}
      {row.file_hash && <p className="break-all text-muted-foreground">Workbook SHA-256 {row.file_hash}</p>}
      {canRecord && row.outcome === "SUBMITTED" && <Button size="sm" variant="outline" onClick={() => {
        setReference(row.authority_reference); setDate(row.submitted_on); setOutcome("ACCEPTED")
      }}>Record authority decision</Button>}
    </li>)}</ul>}
    {canRecord && <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={(event) => void record(event)}>
      <label className="grid gap-1.5 text-sm">Receipt reference<Input value={reference} required maxLength={160} onChange={(event) => setReference(event.target.value)} /></label>
      <label className="grid gap-1.5 text-sm">Date submitted<DateInput value={date} onValueChange={setDate} /></label>
      <label className="grid gap-1.5 text-sm">Filing outcome<select className={selectClass} value={outcome} onChange={(event) => setOutcome(event.target.value as typeof outcome)}>
        <option value="SUBMITTED">Submitted</option><option value="ACCEPTED">Accepted</option><option value="REJECTED">Rejected</option>
      </select></label>
      {outcome !== "SUBMITTED" && <label className="grid gap-1.5 text-sm">Authority evidence<Input required value={evidence} maxLength={300} onChange={(event) => setEvidence(event.target.value)} /></label>}
      <Button type="submit" variant="outline" disabled={saving || !reference.trim() || !date || (outcome !== "SUBMITTED" && !evidence.trim())}>{saving ? "Saving…" : "Record receipt"}</Button>
    </form>}
    {feedback && <p role="status" className="mt-2 text-sm">{feedback}</p>}
  </details>
}

function FilingHistory({ token, openingId, running, onOpen }: {
  token: string
  openingId: string | null
  running: boolean
  onOpen: (id: string) => void
}) {
  const [cursors, setCursors] = React.useState<string[]>([])
  const [attempt, setAttempt] = React.useState(0)
  const beforeId = cursors.at(-1)
  const [response, setResponse] = React.useState<{
    beforeId?: string
    attempt: number
    page?: StatutoryReportHistory
    error?: string
  }>()

  React.useEffect(() => {
    const controller = new AbortController()
    getStatutoryReportHistory(token, beforeId, controller.signal).then((page) => {
      if (!controller.signal.aborted) setResponse({ beforeId, attempt, page })
    }).catch((error) => {
      if (!controller.signal.aborted) {
        setResponse({ beforeId, attempt, error: error instanceof Error ? error.message : "Could not load report history." })
      }
    })
    return () => controller.abort()
  }, [token, beforeId, attempt])

  const current = response?.beforeId === beforeId && response?.attempt === attempt ? response : undefined
  if (!current) return <p role="status" className="text-sm text-muted-foreground">Loading report history…</p>
  if (current.error) return <div className="space-y-2">
    <p role="alert" className="text-sm text-destructive">{current.error}</p>
    <Button type="button" variant="outline" size="sm" onClick={() => setAttempt((value) => value + 1)}>Try again</Button>
  </div>

  const rows = current.page?.items ?? []
  const next = current.page?.next_cursor
  const busy = running || openingId !== null
  return <div className="space-y-3">
    {rows.length ? <div className="overflow-x-auto rounded-md border border-border">
      <StandardTable>
        <StandardTableHeader><StandardTableRow>
          {["Report", "Period", "Generated at", "Status", "Action"].map((label) => <StandardTableHead key={label}>{label}</StandardTableHead>)}
        </StandardTableRow></StandardTableHeader>
        <StandardTableBody>{rows.map((row) => <StandardTableRow key={row.id}>
          <StandardTableCell>
            <div className="font-medium">{reportNames[row.reportCode] ?? row.reportCode}</div>
            <div className="max-w-xs break-all text-xs text-muted-foreground">{row.runNo}</div>
          </StandardTableCell>
          <StandardTableCell className="whitespace-nowrap">{row.periodFrom} to {row.periodTo}</StandardTableCell>
          <StandardTableCell>{reportDateTime.format(new Date(row.createdAt))}</StandardTableCell>
          <StandardTableCell>{row.status === "REVIEW_REQUIRED" ? "Review required" : "Generated"}</StandardTableCell>
          <StandardTableCell><Button type="button" size="sm" variant="outline" disabled={busy} aria-label={`Open report ${row.runNo}`} onClick={() => onOpen(row.id)}>
            {openingId === row.id ? "Opening…" : "Open report"}
          </Button></StandardTableCell>
        </StandardTableRow>)}</StandardTableBody>
      </StandardTable>
    </div> : <p className="text-sm text-muted-foreground">No saved reports on this page.</p>}
    {beforeId || next ? <div className="flex gap-2">
      <Button type="button" size="sm" variant="outline" disabled={!beforeId || busy} onClick={() => setCursors((current) => current.slice(0, -1))}>Newer reports</Button>
      <Button type="button" size="sm" variant="outline" disabled={!next || busy} onClick={() => { if (next) setCursors((current) => [...current, next]) }}>Older reports</Button>
    </div> : null}
  </div>
}

export function StatutoryFilingView({ token, canExport, canConfigure, canRecordReceipt }: { token: string; canExport: boolean; canConfigure: boolean; canRecordReceipt: boolean }) {
  const [now] = React.useState(() => new Intl.DateTimeFormat("en", {
    timeZone: "Africa/Dar_es_Salaam", year: "numeric", month: "numeric",
  }).formatToParts(new Date()))
  const [year, setYear] = React.useState(() => now.find((part) => part.type === "year")?.value ?? "")
  const [month, setMonth] = React.useState(() => now.find((part) => part.type === "month")?.value ?? "")
  const [code, setCode] = React.useState<StatutoryReportRunPayload["report_code"]>("PAYE_PENSION")
  const [report, setReport] = React.useState<StatutoryFilingRun | null>(null)
  const [running, setRunning] = React.useState(false)
  const [historyOpen, setHistoryOpen] = React.useState(false)
  const [latestGeneratedId, setLatestGeneratedId] = React.useState<string>()
  const [openingId, setOpeningId] = React.useState<string | null>(null)
  const [error, setError] = React.useState("")
  const [issuePage, setIssuePage] = React.useState(0)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setRunning(true)
    setError("")
    setReport(null)
    setIssuePage(0)
    try {
      const range = month==="H1" ? {date_from:`${year}-01-01`,date_to:`${year}-06-30`}
        : month==="H2" ? {date_from:`${year}-07-01`,date_to:`${year}-12-31`}
        : {tax_year:Number(year),month:month ? Number(month) : undefined}
      const result = await runStatutoryReport(token, { report_code: code,...range })
      if (!result?.snapshot) throw new Error("The filing totals were unavailable.")
      setReport(result)
      setLatestGeneratedId(result.id)
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not generate filing totals.")
    } finally {
      setRunning(false)
    }
  }

  async function loadReport(id: string) {
    setOpeningId(id)
    setError("")
    try {
      const result = await openStatutoryReport(token, id)
      setReport(result)
      setIssuePage(0)
      setHistoryOpen(false)
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not open the saved report.")
    } finally {
      setOpeningId(null)
    }
  }

  const snapshot = report?.snapshot
  const issues = snapshot?.issues ?? []
  return <div className="space-y-5">
    <div>
      <h2 className="text-lg font-semibold">Statutory filing totals</h2>
      <p className="text-sm text-muted-foreground">{code === "CONTRIBUTIONS" ? "Contributions from locked runs and paid independent final settlements, grouped by earnings month." : "PAYE and pension amounts grouped by verified salary payment month."}</p>
    </div>
    <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => void submit(event)}>
      <label className="grid gap-1.5 text-sm">Report<select className={selectClass} value={code} onChange={(event) => setCode(event.target.value as typeof code)}>
        <option value="PAYE_PENSION">PAYE and pension</option><option value="PAYE">PAYE</option><option value="PENSION">Pension</option>
        <option value="CONTRIBUTIONS">Health, loans, levies and WCF</option>
      </select></label>
      <label className="grid gap-1.5 text-sm">Statutory tax year<Input className="w-28" required type="number" min={1900} max={9998} value={year} onChange={(event) => setYear(event.target.value)} /></label>
      <label className="grid gap-1.5 text-sm">{code === "CONTRIBUTIONS" ? "Payroll month" : "Payment month"}<select className={selectClass} value={month} onChange={(event) => setMonth(event.target.value)}>
        <option value="">Full year</option><option value="H1">January–June</option><option value="H2">July–December</option>
        {monthNames.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}
      </select></label>
      <Button type="submit" disabled={running || openingId !== null || !token}><PlayIcon data-icon="inline-start" />{running ? "Generating…" : "Generate totals"}</Button>
    </form>
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    {token ? <details className="space-y-3 rounded-md border border-border p-4" open={historyOpen} onToggle={(event) => setHistoryOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer text-sm font-semibold">Report history</summary>
      {historyOpen ? <FilingHistory key={latestGeneratedId} token={token} openingId={openingId} running={running} onOpen={(id) => void loadReport(id)} /> : null}
    </details> : null}
    {report && snapshot ? <div className="space-y-4" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold">{snapshot.period.dateFrom} to {snapshot.period.dateTo}</h3>
          <p className="text-xs text-muted-foreground">{report.runNo}</p>
          {report.createdAt ? <p className="text-xs text-muted-foreground">Generated {reportDateTime.format(new Date(report.createdAt))}</p> : null}
        </div>
        {canExport && report.status === "GENERATED" && snapshot.monthly_totals.length > 0 ? <Button variant="outline" onClick={() => downloadTotals(report)}><DownloadIcon data-icon="inline-start" />Download monthly totals</Button> : null}
      </div>
      {issues.length > 0 ? <p role="status" className="rounded-md border border-amber-500/50 px-3 py-2 text-sm">Review required for {issues.length} payroll {issues.length === 1 ? "entry" : "entries"}. The totals below exclude those entries. Resolve them in Payroll Reconciliation and generate the report again before filing.</p> : null}
      <FilingTotals rows={snapshot.totals} />
      {snapshot.opening_reconciliation?.map((opening) => <section key={opening.currency} className="space-y-3 rounded-md border p-4">
        <h3 className="font-semibold">Opening balances for reconciliation · {opening.currency}</h3>
        {opening.partialOpening && <p className="text-sm text-muted-foreground">Part of the historical opening coverage falls outside this period. A monthly or half-year breakdown is needed to allocate those amounts.</p>}
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          {([["PAYE",opening.paye],["NSSF employee",opening.nssf_employee],["NSSF employer",opening.nssf_employer],
            ["PSSSF employee",opening.psssf_employee],["PSSSF employer",opening.psssf_employer],["SDL",opening.sdl],
            ["WCF",opening.wcf],["HESLB",opening.heslb_deducted]] as const).map(([name,amount]) =>
            <div key={name}><dt className="text-muted-foreground">{name}</dt><dd className="font-medium tabular-nums">{amount ?? "—"}</dd></div>)}
        </dl>
      </section>)}
      {report.status === "GENERATED" && snapshot.export_details_version === 1 && (canExport || canConfigure) ? <FilingDownloads key={report.id} report={report} token={token} canExport={canExport} canConfigure={canConfigure} canRecordReceipt={canRecordReceipt} /> : null}
      {snapshot.monthly_totals.length > 0 ? <details><summary className="mb-3 cursor-pointer text-sm font-medium">Monthly breakdown</summary><FilingTotals rows={snapshot.monthly_totals} showMonth booked={report.reportCode === "CONTRIBUTIONS"} /></details> : null}
      {issues.length > 0 ? <section className="space-y-2">
        <h3 className="font-semibold">Entries requiring review</h3>
        <ul className="divide-y divide-border rounded-md border border-border text-sm">
          {issues.slice(issuePage * issuePageSize, (issuePage + 1) * issuePageSize).map((issue) => <li key={`${issue.final_settlement_id ? `settlement:${issue.final_settlement_id}` : `run:${issue.run_id}`}:${issue.employee_id}`} className="px-3 py-2">
            <p>{issue.employee_number || `Employee #${issue.employee_id}`} · {issue.final_settlement_id ? `Final settlement #${issue.final_settlement_id}` : `Run #${issue.run_id}`} · {issueLabels[issue.reason] ?? issue.reason}</p>
            <p className="text-xs text-muted-foreground">Scheduled {issue.scheduled_payment_date}{issue.actual_payment_dates.length ? ` · Verified ${issue.actual_payment_dates.join(", ")}` : ""}</p>
          </li>)}
        </ul>
        {issues.length > issuePageSize ? <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={issuePage === 0} onClick={() => setIssuePage((value) => value - 1)}>Previous</Button>
          <Button variant="outline" size="sm" disabled={(issuePage + 1) * issuePageSize >= issues.length} onClick={() => setIssuePage((value) => value + 1)}>Next</Button>
        </div> : null}
      </section> : null}
    </div> : null}
  </div>
}
