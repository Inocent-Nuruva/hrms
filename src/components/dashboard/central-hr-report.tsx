"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { saveBlob } from "@/lib/contracts-api"
import { centralHrAreaLabels, type centralHrApi, type CentralHrArea } from "@/services/central-hr"
import { organizationReportFormats, type OrganizationReportFormat } from "@/services/organization-report-formats"

type Api = ReturnType<typeof centralHrApi>
type Result = Awaited<ReturnType<Api["report"]>>

export function CentralHrReport({ api, areas, companyId }: { api: Api; areas: CentralHrArea[]; companyId?: number }) {
  const [result, setResult] = useState<Result | null>(null)
  const [filters, setFilters] = useState<URLSearchParams | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const nextRequest = useRef<AbortController | null>(null)
  useEffect(() => () => nextRequest.current?.abort(), [])

  async function run(action: (signal: AbortSignal) => Promise<void>) {
    nextRequest.current?.abort()
    const controller = new AbortController()
    nextRequest.current = controller
    setPending(true)
    setError("")
    try {
      await action(controller.signal)
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "The report could not be loaded.")
    } finally {
      if (!controller.signal.aborted) setPending(false)
    }
  }

  function fetchPage(query: URLSearchParams, page: number) {
    void run(async (signal) => {
      const params = new URLSearchParams(query)
      params.set("page", String(page))
      const response = await api.report(params, signal)
      if (!signal.aborted) {
        setFilters(query)
        setResult(response)
      }
    })
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const query = new URLSearchParams({
      area: String(data.get("area")), date_from: String(data.get("from")),
      date_to: String(data.get("to")), status: String(data.get("status") ?? ""),
    })
    if (companyId) query.set("company_id", String(companyId))
    setResult(null)
    fetchPage(query, 1)
  }

  function download(format: OrganizationReportFormat) {
    if (!filters) return
    void run(async (signal) => {
      const file = await api.exportReport(filters, format, signal)
      if (!signal.aborted) saveBlob(file, `central-hr-${filters.get("area")}.${format}`)
    })
  }

  if (!areas.length) return <p className="text-sm text-muted-foreground">No detailed reports are available for this company scope.</p>
  const today = new Date().toISOString().slice(0, 10)
  return <section className="space-y-4">
    <form onSubmit={submit} onChange={() => { setResult(null); setFilters(null); setError("") }}>
      <fieldset disabled={pending} className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">Report area
          <select name="area" className="h-9 rounded-md border bg-background px-2">
            {areas.map((area) => <option key={area} value={area}>{centralHrAreaLabels[area]}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm">Created from (UTC)<Input name="from" type="date" required defaultValue={`${today.slice(0, 7)}-01`} /></label>
        <label className="grid gap-1 text-sm">Created through (UTC)<Input name="to" type="date" required defaultValue={today} /></label>
        <label className="grid gap-1 text-sm">Status (optional)<Input name="status" maxLength={40} /></label>
        <Button type="submit">Run report</Button>
      </fieldset>
    </form>
    {pending && <p role="status" className="text-sm text-muted-foreground">Preparing the report…</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {result && filters && <>
      <div className="flex flex-wrap gap-2">
        {organizationReportFormats.map(([format, label]) => <Button key={format} variant="outline" disabled={pending} onClick={() => download(format)}>Download {label}</Button>)}
      </div>
      {result.rows.length ? <div className="overflow-auto rounded-md border">
        <Table aria-label="Central HR report">
          <TableHeader><TableRow>
            <TableHead>Company</TableHead><TableHead>Reference</TableHead><TableHead>Title</TableHead><TableHead>Status</TableHead><TableHead>Created (UTC)</TableHead>
          </TableRow></TableHeader>
          <TableBody>{result.rows.map((row) => <TableRow key={`${row.companyId}:${row.id}`}>
            <TableCell>{row.company}</TableCell><TableCell>{row.id}</TableCell><TableCell>{row.title}</TableCell><TableCell>{row.status}</TableCell><TableCell>{row.createdOn}</TableCell>
          </TableRow>)}</TableBody>
        </Table>
      </div> : <p className="text-sm text-muted-foreground">No records match these filters.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={() => fetchPage(filters, result.page - 1)} disabled={pending || result.page === 1}>Previous page</Button>
        <span className="text-sm">Page {result.page}</span>
        <Button variant="outline" onClick={() => fetchPage(filters, result.page + 1)} disabled={pending || !result.hasMore}>Next page</Button>
      </div>
    </>}
  </section>
}
