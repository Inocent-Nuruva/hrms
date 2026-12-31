"use client"

import { organizationReportFormats, type OrganizationReportFormat } from "@/services/organization-report-formats"

import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { CalendarClock, Files, FileSpreadsheet } from "lucide-react"
import { PageShell, PageShellBody, PageShellHeader, PageShellTabs } from "@/components/dashboard/page-shell"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useAuth } from "@/hooks/useAuth"
import { saveBlob } from "@/lib/contracts-api"
import { ApiError } from "@/services/api"
import { CompanyConfigurationImport } from "./organization-operational-settings"
import { organizationPortfolioApi, type GroupPayroll, type IntakePreview, type PortfolioCompany, type ReportDelivery, type ReportKind, type ReportSchedule, type ScheduleInput } from "@/services/organization-portfolio"

const tabs = [
  { id: "payroll", label: "Group payroll", icon: FileSpreadsheet },
  { id: "schedules", label: "Scheduled reports", icon: CalendarClock },
  { id: "imports", label: "Employee imports", icon: Files },
  { id: "configuration", label: "Configuration imports", icon: Files },
] as const
const selectStyle = "h-9 rounded-md border border-input bg-background px-2"
const errorMessage = (failure: unknown) => failure instanceof Error ? failure.message : "The request could not be completed."
const statusLabel = (status: string) => status.toLowerCase().replaceAll("_", " ")
const reportLabels = { WORKFORCE: "Workforce", PAYROLL: "Payroll" }
type PortfolioApi = ReturnType<typeof organizationPortfolioApi>
type CompanyOpener = (companyId: number, batchId: string) => Promise<void>

function Notice({ error }: { error: string }) {
  return error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null
}

function Table({ label, headers, children }: { label: string; headers: string[]; children: ReactNode }) {
  return <div className="overflow-x-auto rounded-md border">
    <table aria-label={label} className="w-full text-left text-sm [&_td]:whitespace-nowrap [&_td]:px-3 [&_td]:py-2 [&_th]:whitespace-nowrap [&_th]:px-3 [&_th]:py-2">
      <thead className="bg-muted"><tr>{headers.map((header) => <th scope="col" key={header}>{header}</th>)}</tr></thead>
      <tbody className="divide-y tabular-nums">{children}</tbody>
    </table>
  </div>
}

function CompanySelector({ companies, ids, onChange }: { companies: PortfolioCompany[]; ids: number[]; onChange: (ids: number[]) => void }) {
  return <fieldset className="flex flex-wrap gap-x-4 gap-y-2">
    <legend className="pb-1 text-sm font-medium">Companies</legend>
    {companies.length === 0 && <p className="text-sm text-muted-foreground">No companies are available for this report.</p>}
    {companies.map(({ id, name }) => <label key={id} className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={ids.includes(id)} onChange={(event) => onChange(event.target.checked ? [...ids, id] : ids.filter((item) => item !== id))} />
      {name}
    </label>)}
  </fieldset>
}

const amountFields = [
  ["currency", "Currency"], ["gross_pay", "Gross pay"], ["deductions", "Deductions"], ["net_pay", "Net pay"],
  ["employer_cost", "Employer cost"], ["cash_due", "Cash due"], ["confirmed_cash", "Confirmed cash"],
] as const

function GroupPayrollPanel({ api, companies }: { api: PortfolioApi; companies: PortfolioCompany[] }) {
  const [ids, setIds] = useState<number[]>([])
  const [result, setResult] = useState<GroupPayroll | null>(null)
  const [query, setQuery] = useState<URLSearchParams | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const inputs = new FormData(event.currentTarget)
    const filters = new URLSearchParams({ date_from: String(inputs.get("from")), date_to: String(inputs.get("to")), company_ids: ids.join(",") })
    setPending(true)
    setError("")
    setResult(null)
    try {
      setResult(await api.payroll(filters))
      setQuery(filters)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setPending(false)
    }
  }

  async function download(format: OrganizationReportFormat) {
    if (!query) return
    setPending(true)
    setError("")
    try {
      saveBlob(await api.exportPayroll(query, format), `group-payroll-${query.get("date_from")}-${query.get("date_to")}.${format}`)
    } catch (failure) {
      if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) setResult(null)
      setError(errorMessage(failure))
    } finally {
      setPending(false)
    }
  }

  return <section className="space-y-4">
    <p className="text-sm text-muted-foreground">Select Finance-approved companies. The date range uses the payroll register’s period start date and totals each currency separately.</p>
    <form onSubmit={run} onChange={() => setResult(null)}>
      <fieldset disabled={pending} className="space-y-3">
        <CompanySelector companies={companies.filter((item) => item.payroll)} ids={ids} onChange={setIds} />
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm">Period from<Input name="from" type="date" required /></label>
          <label className="grid gap-1 text-sm">Period to<Input name="to" type="date" required /></label>
          <Button type="submit" disabled={!ids.length || pending}>Run group payroll</Button>
          {result && organizationReportFormats.map(([format, label]) =>
            <Button key={format} type="button" variant="outline" disabled={pending} onClick={() => void download(format)}>Download payroll {label}</Button>
          )}
        </div>
      </fieldset>
    </form>
    <Notice error={error} />
    {pending && <p role="status" className="text-sm">Preparing payroll report…</p>}
    {result && (result.rows.length ? <>
      <Table label="Group payroll totals by currency" headers={amountFields.map(([, label]) => label)}>{result.totals.map((row) => <tr key={row.currency}>
        {amountFields.map(([key]) => <td key={key}>{row[key]}</td>)}
      </tr>)}</Table>
      <Table label="Payroll by company and period" headers={["Company", "Period start", "Period end", ...amountFields.map(([, label]) => label)]}>
        {result.rows.map((row) => <tr key={`${row.company_id}:${row.period_start}:${row.period_end}:${row.currency}`}>
          <td>{row.company_name}</td><td>{row.period_start}</td><td>{row.period_end}</td>
          {amountFields.map(([key]) => <td key={key}>{row[key]}</td>)}
        </tr>)}
      </Table>
    </> : <p className="text-sm text-muted-foreground">No payroll register entries match this period.</p>)}
  </section>
}

function SchedulesPanel({ api, companies }: { api: PortfolioApi; companies: PortfolioCompany[] }) {
  const [kind, setKind] = useState<ReportKind>("WORKFORCE")
  const [ids, setIds] = useState<number[]>([])
  const [schedules, setSchedules] = useState<ReportSchedule[] | null>(null)
  const [deliveries, setDeliveries] = useState<ReportDelivery[] | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([api.schedules(controller.signal), api.deliveries(controller.signal)]).then(([owned, received]) => {
      if (controller.signal.aborted) return
      setSchedules(owned)
      setDeliveries(received)
    }, (failure: unknown) => { if (!controller.signal.aborted) setError(errorMessage(failure)) })
    return () => controller.abort()
  }, [api, refresh])

  async function action(work: () => Promise<void>) {
    setPending(true)
    setError("")
    try {
      await work()
    } catch (failure) {
      setError(errorMessage(failure))
      if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) {
        setDeliveries(null)
        setRefresh((value) => value + 1)
      }
    } finally {
      setPending(false)
    }
  }

  function addSchedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    void action(async () => {
      await api.createSchedule({
        title: String(fields.get("title")), report_kind: kind, company_ids: ids,
        frequency: String(fields.get("frequency")) as ScheduleInput["frequency"],
        execution_time: String(fields.get("time")), timezone: String(fields.get("timezone")),
        approval_reference: String(fields.get("reference")),
        recipient_emails: String(fields.get("recipients")).split(/[\s,]+/).filter(Boolean),
      })
      form.reset()
      setIds([])
      setRefresh((value) => value + 1)
    })
  }

  return <section className="space-y-5">
    <p className="text-sm text-muted-foreground">Reports appear in this workspace for authorized recipients. Runs cover the previous day, week or month. Weekly runs start on Monday and monthly runs on the first day.</p>
    <form onSubmit={addSchedule}>
      <fieldset disabled={pending} className="space-y-3 rounded-md border p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="grid gap-1 text-sm">Report name<Input name="title" required maxLength={120} /></label>
          <label className="grid gap-1 text-sm">Report type<select className={selectStyle} value={kind} onChange={(event) => { setKind(event.target.value as ReportKind); setIds([]) }}>
            <option value="WORKFORCE">Workforce</option><option value="PAYROLL">Payroll</option>
          </select></label>
          <label className="grid gap-1 text-sm">Frequency<select className={selectStyle} name="frequency">
            <option value="DAILY">Daily</option><option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option>
          </select></label>
          <label className="grid gap-1 text-sm">Run time<input className={selectStyle} type="time" name="time" required defaultValue="08:00" /></label>
          <label className="grid gap-1 text-sm">Timezone<Input name="timezone" required defaultValue={Intl.DateTimeFormat().resolvedOptions().timeZone} maxLength={80} /></label>
          <label className="grid gap-1 text-sm">Approval reference<Input name="reference" required minLength={3} maxLength={250} /></label>
          <label className="grid gap-1 text-sm sm:col-span-2">Additional recipient emails<Input name="recipients" aria-describedby="group-report-recipients" /></label>
        </div>
        <p id="group-report-recipients" className="text-sm text-muted-foreground">Separate work email addresses with commas. Your account is included.</p>
        <CompanySelector companies={companies.filter((item) => kind === "PAYROLL" ? item.schedule_payroll : item.schedule_workforce)} ids={ids} onChange={setIds} />
        <Button type="submit" disabled={!ids.length || pending}>Create schedule</Button>
      </fieldset>
    </form>
    <Notice error={error} />
    <section className="space-y-2">
      <h2 className="font-semibold">My schedules</h2>
      {schedules?.length ? <Table label="My group report schedules" headers={["Report", "Frequency", "Next run", "Status", "Action"]}>
        {schedules.map((row) => <tr key={row.id}>
          <td>{row.title} <span className="text-muted-foreground">· {reportLabels[row.report_kind]}</span></td>
          <td className="capitalize">{statusLabel(row.frequency)}</td>
          <td>{row.active ? `${new Date(row.next_run_at).toLocaleString(undefined, { timeZone: row.timezone })} (${row.timezone})` : "—"}</td>
          <td>{row.active ? "Active" : "Paused"}</td>
          <td>{row.active && <Button variant="outline" size="sm" disabled={pending} aria-label={`Pause ${row.title}`} onClick={() => void action(async () => {
            await api.pauseSchedule(row.id)
            setRefresh((value) => value + 1)
          })}>Pause</Button>}</td>
        </tr>)}
      </Table> : schedules && <p className="text-sm text-muted-foreground">You have no group report schedules.</p>}
    </section>
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">Delivered reports</h2>
        <Button variant="outline" size="sm" disabled={pending} onClick={() => { setError(""); setRefresh((value) => value + 1) }}>Refresh deliveries</Button>
      </div>
      {deliveries?.length ? <Table label="Delivered group reports" headers={["Report", "Period", "File"]}>
        {deliveries.map((row) => <tr key={row.id}><td>{row.title}</td><td>{row.period_from} to {row.period_to}</td>
          <td><div className="flex flex-wrap gap-1.5">{organizationReportFormats.map(([format, label]) =>
            <Button key={format} variant="outline" size="sm" disabled={pending}
              aria-label={format === "csv" ? `Download ${row.title}` : `Download ${row.title} as ${label}`}
              onClick={() => void action(async () => {
                saveBlob(await api.downloadDelivery(row.id, format), `group-${row.report_kind.toLowerCase()}-${row.period_from}-${row.period_to}.${format}`)
              })}>Download {label}</Button>
          )}</div></td>
        </tr>)}
      </Table> : deliveries && <p className="text-sm text-muted-foreground">No reports have been delivered to you.</p>}
      {!schedules && !deliveries && !error && <p role="status" className="text-sm">Loading group schedules…</p>}
    </section>
  </section>
}

function IntakePanel({ api, companies, openCompany }: { api: PortfolioApi; companies: PortfolioCompany[]; openCompany: CompanyOpener }) {
  const [history, setHistory] = useState<IntakePreview[] | null>(null)
  const [lastUpload, setLastUpload] = useState<IntakePreview[]>([])
  const [requestId, setRequestId] = useState("")
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const intakeCompanies = companies.filter((company) => company.intake)

  useEffect(() => {
    const controller = new AbortController()
    api.imports(controller.signal).then((rows) => { if (!controller.signal.aborted) setHistory(rows) },
      (failure: unknown) => { if (!controller.signal.aborted) setError(errorMessage(failure)) })
    return () => controller.abort()
  }, [api, refresh])

  async function act(work: () => Promise<void>) {
    setPending(true)
    setError("")
    try { await work() } catch (failure) {
      if (failure instanceof ApiError && [401, 403].includes(failure.status)) {
        setLastUpload([])
        setHistory(null)
      }
      setError(errorMessage(failure))
    } finally { setPending(false) }
  }

  function routeFile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const key = requestId || crypto.randomUUID()
    setRequestId(key)
    void act(async () => {
      const result = await api.previewImport(fields, key)
      setLastUpload(result.previews)
      setRefresh((value) => value + 1)
      form.reset()
      setRequestId("")
    })
  }

  function previews(label: string, rows: IntakePreview[]) {
    return <Table label={label} headers={["Company", "Batch", "State", "Ready rows", "Preview expires", "Company preview"]}>
      {rows.map((row) => <tr key={row.batch_id}>
        <td>{row.company_name}</td><td>{row.batch_id}</td><td className="capitalize">{statusLabel(row.status)}</td><td>{row.ready_rows} of {row.rows}</td>
        <td>{row.status === "PREVIEW_READY" && row.expires_at ? new Date(row.expires_at).toLocaleString() : "—"}</td>
        <td><Button variant="outline" size="sm" disabled={pending} aria-label={`Open ${row.company_name} preview`} onClick={() => void act(() => openCompany(row.company_id, row.batch_id))}>Open company preview</Button></td>
      </tr>)}
    </Table>
  }

  const earlierPreviews = history?.filter((row) => !lastUpload.some((item) => item.batch_id === row.batch_id))
  return <section className="space-y-4">
    <p className="text-sm text-muted-foreground">Use the employee import CSV headers and add a <code>company_slug</code> column. Each company reviews and approves its own preview before employees are imported.</p>
    {intakeCompanies.length ? <>
      <ul aria-label="Accepted company slugs" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {intakeCompanies.map((item) => <li key={item.id}>{item.name} <code className="ml-1 text-muted-foreground">{item.slug}</code></li>)}
      </ul>
      <form onSubmit={routeFile} onChange={() => { setRequestId(""); setLastUpload([]) }}>
        <fieldset disabled={pending} className="flex flex-wrap items-end gap-3 rounded-md border p-4">
          <label className="grid gap-1 text-sm">Employee CSV<input className="h-9 max-w-full rounded-md border border-input px-2 py-1 text-sm" type="file" name="file" accept=".csv,text/csv" required /></label>
          <label className="grid gap-1 text-sm">Import mode<select className={selectStyle} name="import_mode">
            <option value="CREATE_ONLY">Create employees</option><option value="UPDATE_EXISTING">Update existing employees</option><option value="CREATE_OR_UPDATE">Create or update employees</option>
          </select></label>
          <Button type="submit" disabled={pending}>Create company previews</Button>
        </fieldset>
      </form>
    </> : <p className="text-sm text-muted-foreground">You do not have company-wide import preview access for any company in this organization.</p>}
    <Notice error={error} />
    {pending && <p role="status" className="text-sm">Processing your request…</p>}
    {lastUpload.length > 0 && <section className="space-y-2"><h2 className="font-semibold">New company previews</h2>{previews("New company previews", lastUpload)}</section>}
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">Recent company previews</h2>
        <Button variant="outline" size="sm" disabled={pending} onClick={() => { setLastUpload([]); setRefresh((value) => value + 1) }}>Refresh previews</Button>
      </div>
      {earlierPreviews?.length ? previews("Recent company previews", earlierPreviews) : history && !lastUpload.length && <p className="text-sm text-muted-foreground">You have no routed employee imports.</p>}
    </section>
  </section>
}

function Workspace({ organizationId, token, openCompany }: { organizationId: number; token: string; openCompany: CompanyOpener }) {
  const api = useMemo(() => organizationPortfolioApi(organizationId, token), [organizationId, token])
  const [tab, setTab] = useState<(typeof tabs)[number]["id"]>("payroll")
  const [companies, setCompanies] = useState<PortfolioCompany[] | null>(null)
  const [error, setError] = useState("")

  useEffect(() => {
    const controller = new AbortController()
    api.companies(controller.signal).then((rows) => { if (!controller.signal.aborted) setCompanies(rows) },
      (failure: unknown) => { if (!controller.signal.aborted) setError(errorMessage(failure)) })
    return () => controller.abort()
  }, [api])

  return <PageShell>
    <PageShellHeader title="Group reporting and imports" withTabs actions={<Button variant="outline"
      render={<Link href={`/dashboard/organizations/${organizationId}/central-hr`} />}>Central HR workspace</Button>} />
    <PageShellTabs tabs={tabs} active={tab} onChange={setTab} ariaLabel="Group reporting and imports" idPrefix="organization-portfolio" />
    <PageShellBody idPrefix="organization-portfolio" tabId={tab}>
      <Notice error={error} />
      {!companies && !error && <p role="status" className="text-sm">Loading organization access…</p>}
      {companies && tab === "payroll" && <GroupPayrollPanel api={api} companies={companies} />}
      {companies && tab === "schedules" && <SchedulesPanel api={api} companies={companies} />}
      {companies && tab === "imports" && <IntakePanel api={api} companies={companies} openCompany={openCompany} />}
      {companies && tab === "configuration" && <CompanyConfigurationImport organizationId={organizationId} token={token} companies={companies} />}
    </PageShellBody>
  </PageShell>
}

export function OrganizationPortfolioWorkspace({ organizationId }: { organizationId: number }) {
  const { tokens, user, switchCompany } = useAuth()
  const router = useRouter()
  const token = tokens?.accessToken
  if (!token) return null
  return <Workspace key={`${organizationId}:${user?.id}:${user?.companyId}:${token}`} organizationId={organizationId} token={token}
    openCompany={async (companyId, batchId) => {
      const path = `/dashboard/employees/registration?batch=${encodeURIComponent(batchId)}`
      if (companyId === user?.companyId) return router.push(path)
      await switchCompany(companyId)
      window.location.replace(path)
    }} />
}
