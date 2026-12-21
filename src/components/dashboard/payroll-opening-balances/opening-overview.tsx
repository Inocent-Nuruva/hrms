"use client"

import { useState, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import { SetupTable, useSetupAction, useSetupData, type SetupColumn } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { adminRequest } from "@/lib/admin-api"
import {
  action, api, DownloadTemplate, label, OpeningLink, OpeningPage, OpeningPanel, OpeningStatus, route, Steps,
  tanzaniaMoney, useOpeningAccess, type Batch, type Reconciliation, type Workspace,
} from "./opening-common"

type Employee = {
  id:number; employee_no:string; first_name:string; last_name:string; department_name:string|null
  gross:string|null; paye:string|null; net_pay:string|null; validation_status:string|null
}
type Roster = {
  rows:Employee[]; departments:{ id:number;name:string }[]; page:number; pageSize:number
  counts:Record<"all"|"active"|"loaded"|"not_loaded"|"ok"|"warn"|"error",number> &
    { gross:string;paye:string;net_pay:string }
}
const filters = [["ALL","All"],["OK","OK"],["WARN","Warnings"],["ERROR","Errors"],["NOT_LOADED","Not loaded"]] as const

export function OpeningOverview() {
  const router = useRouter()
  const access = useOpeningAccess()
  const [year,setYear] = useState("")
  const [selected,setSelected] = useState<number>()
  const [filter,setFilter] = useState<(typeof filters)[number][0]>("ALL")
  const [search,setSearch] = useState("")
  const [department,setDepartment] = useState("")
  const [page,setPage] = useState(1)
  const [creating,setCreating] = useState(false)
  const [adminOpen,setAdminOpen] = useState(false)
  const {run,busy} = useSetupAction()
  const workspace = useSetupData((token) => adminRequest<Workspace>(`${api}/batches${year.length===4 ? `?year=${year}` : ""}`,{token}),access.canRead,year)
  const list = workspace.data?.batches ?? []
  const batch = list.find(({id}) => id===selected) ?? list[0]
  const draft = batch && ["DRAFT","RETURNED"].includes(batch.status)
  const canAdd = Boolean(draft && access.canPrepare)
  const params = new URLSearchParams({status:filter,search,page:String(page)})
  if (department) params.set("department",department)
  const employees = useSetupData((token) => adminRequest<Roster>(`${api}/batches/${batch?.id}/employees?${params}`,{token}),
    access.canRead && !!batch,`${batch?.id}:${params}`)
  const reconciliation = useSetupData((token) => adminRequest<Reconciliation>(`${api}/batches/${batch?.id}/reconciliation`,{token}),
    access.canRead && !!batch,String(batch?.id))
  const counts = employees.data?.counts
  const paye = reconciliation.data?.rows.find(({field}) => field==="paye")
  const eligible = workspace.data?.settings
  const openingLocked = list.some((item) => item.status==="LOCKED" && item.source!=="REVERSAL" &&
    item.go_live_period_id===eligible?.go_live_period_id && !item.reversal_batch_id)
  const blocked = eligible?.opening_balance_v2 && eligible.go_live_period_id && !openingLocked && !eligible.waived

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const actualPeriod = workspace.data?.periods.find(({id}) => id===Number(form.get("period")))
    if (!actualPeriod) return
    const cutoff = new Date(`${actualPeriod.start_date}T00:00:00Z`)
    cutoff.setUTCDate(cutoff.getUTCDate()-1)
    const result = await run("create",(token) => action<Batch>(token,"/batches",{
      payroll_year:cutoff.getUTCFullYear(),go_live_period_id:actualPeriod.id,
      cutoff_date:cutoff.toISOString().slice(0,10),reference:form.get("reference"),
      source:form.get("source"),
    }),{success:"Opening balance draft created"})
    if (result) {
      setCreating(false)
      setSelected(result.id)
      setYear("")
      setPage(1)
      await workspace.reload()
      if (result.source==="IMPORT") router.push(`${route}/import?batch=${result.id}`)
    }
  }

  async function configure(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const result = await run("settings",(token) => action(token,"/settings",{
      periodId:Number(form.get("period")),enabled:form.get("enabled")==="on",
      waive:form.get("waive")==="on",tolerance:form.get("tolerance"),reason:form.get("reason"),
    },"PUT"),{success:"Go-live settings saved"})
    if (result) { setAdminOpen(false); await workspace.reload() }
  }

  const batchColumns:SetupColumn<Batch>[] = [
    { key:"reference",header:"Batch no.",cell:(row) => <Button variant="link" onClick={() => { setSelected(row.id); setPage(1) }}
      aria-pressed={batch?.id===row.id}>{row.reference}</Button> },
    { key:"source",header:"Type",cell:(row) => label(row.source) },
    { key:"cutoff",header:"Cutoff",cell:(row) => row.cutoff_date },
    { key:"rows",header:"Rows",numeric:true,cell:(row) => row.rows ?? 0 },
    { key:"errors",header:"Errors",numeric:true,cell:(row) => row.errors ?? 0 },
    { key:"status",header:"Status",cell:(row) => <OpeningStatus status={row.reversal_batch_id ? "REVERSED" : row.status} /> },
    { key:"preparer",header:"Prepared by",cell:(row) => row.preparer_name ?? "—" },
    { key:"review",header:"Action",cell:(row) => <OpeningLink href={`${route}/${row.id}/review`}>Review</OpeningLink> },
  ]
  const columns:SetupColumn<Employee>[] = [
    { key:"name",header:"Employee",cell:(row) => <><div className="font-medium">{row.first_name} {row.last_name}</div><div className="text-muted-foreground">{row.employee_no}</div></> },
    { key:"department",header:"Department",cell:(row) => row.department_name ?? "—" },
    { key:"gross",header:"Gross",numeric:true,cell:(row) => tanzaniaMoney(row.gross,batch?.currency) },
    { key:"paye",header:"PAYE",numeric:true,cell:(row) => tanzaniaMoney(row.paye,batch?.currency) },
    { key:"net",header:"Net pay",numeric:true,cell:(row) => tanzaniaMoney(row.net_pay,batch?.currency) },
    { key:"status",header:"Status",cell:(row) => <OpeningStatus status={row.validation_status} /> },
    { key:"open",header:"Action",cell:(row) => <OpeningLink href={`${route}/${batch?.id}/employees/${row.id}`}>{row.validation_status ? "Open" : "Add"}</OpeningLink> },
  ]
  return <OpeningPage title="Payroll opening balances" error={workspace.error ?? (access.ready && !access.canRead && !access.canReadObligations ? "You do not have permission to view opening balances." : undefined)}
    loading={!access.ready || (access.canRead && workspace.loading && !workspace.data)}>
    {access.canReadObligations && <OpeningLink href={`${route}/obligations`}>Opening obligations</OpeningLink>}
    {access.canRead && <>
      <div className="flex flex-wrap items-center gap-3">
        <DownloadTemplate batch={batch?.id} />
        {access.canPrepare && <>
          <Button onClick={() => canAdd ? (setFilter("NOT_LOADED"),setPage(1),document.getElementById("opening-employee-search")?.focus()) : setCreating(true)}>Add employee manually</Button>
          {canAdd ? <OpeningLink href={`${route}/import?batch=${batch?.id}`}>Import from Excel</OpeningLink>
            : <Button variant="outline" onClick={() => setCreating(true)}>Import from Excel</Button>}
          <Button variant="ghost" onClick={() => setCreating(!creating)}>New batch</Button>
        </>}
        {access.canAdmin && <Button variant="ghost" onClick={() => setAdminOpen(!adminOpen)}>Go-live settings</Button>}
      </div>
      {creating && <OpeningPanel title="Create opening balance batch">
        <form onSubmit={(event) => void create(event)} className="grid gap-4 sm:grid-cols-3">
          <label className="grid gap-2 text-sm">First live payroll period
            <select className="h-9 rounded-md border bg-background px-2" name="period" required>
              <option value="">Choose a period</option>
              {workspace.data?.periods.map((period) => <option key={period.id} value={period.id}>{period.name} · {period.start_date}</option>)}
            </select>
          </label>
          <label className="grid gap-2 text-sm">Batch reference<Input name="reference" placeholder="Generated if blank" maxLength={100} /></label>
          <label className="grid gap-2 text-sm">Source<select name="source" className="h-9 rounded-md border bg-background px-2"><option value="MANUAL">Manual entry</option><option value="IMPORT">Excel import</option></select></label>
          <div className="flex gap-3"><Button type="submit" disabled={busy!==null}>Create draft</Button><Button type="button" variant="ghost" onClick={() => setCreating(false)}>Close</Button></div>
        </form>
      </OpeningPanel>}
      {adminOpen && <OpeningPanel title="Go-live settings">
        <form onSubmit={(event) => void configure(event)} className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-2 text-sm">First live payroll period<select className="h-9 rounded-md border bg-background px-2" name="period" defaultValue={eligible?.go_live_period_id ?? ""} required>
            <option value="">Choose a period</option>{workspace.data?.periods.map((period) => <option key={period.id} value={period.id}>{period.name} · {period.start_date}</option>)}
          </select></label>
          <label className="grid gap-2 text-sm">Variance tolerance (TZS)<Input name="tolerance" inputMode="decimal" defaultValue={eligible?.variance_tolerance ?? "1000"} required /></label>
          <label className="flex gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={eligible?.opening_balance_v2} /> Enable opening balance workflow</label>
          <label className="flex gap-2 text-sm"><input type="checkbox" name="waive" defaultChecked={eligible?.waived} /> No opening balances needed</label>
          <label className="grid gap-2 text-sm sm:col-span-2">Reason<Input name="reason" required maxLength={2000} /></label>
          <div className="flex gap-3"><Button type="submit" disabled={busy!==null}>Save settings</Button><Button type="button" variant="ghost" onClick={() => setAdminOpen(false)}>Close</Button></div>
        </form>
      </OpeningPanel>}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-lg border bg-card p-4 text-sm">
        <label className="flex items-center gap-2">Payroll year<Input type="number" value={year} onChange={(event) => {setYear(event.target.value);setPage(1)}} placeholder={String(batch?.payroll_year ?? "All")} className="w-24" /></label>
        <span>Cutoff <strong>{batch?.cutoff_date ?? "—"}</strong></span><span>Go-live <strong>{batch?.go_live_on ?? "—"}</strong></span>
        <span>Currency <strong>{batch?.currency ?? "TZS"}</strong></span>
        {blocked ? <OpeningStatus status="GO_LIVE_BLOCKED" /> : eligible?.waived ? <OpeningStatus status="WAIVER_RECORDED" /> : null}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <OpeningPanel title="Active employees"><p className="text-2xl font-semibold tabular-nums">{counts?.active ?? "—"}</p></OpeningPanel>
        <OpeningPanel title="Balances loaded"><p className="text-2xl font-semibold tabular-nums">{counts?.loaded ?? "—"} / {counts?.active ?? "—"}</p>
          <progress aria-label="Balances loaded" value={Math.min(counts?.loaded ?? 0,counts?.active ?? 0)} max={Math.max(1,counts?.active ?? 0)} className="w-full" /></OpeningPanel>
        <OpeningPanel title="Needs attention"><p className="text-2xl font-semibold tabular-nums">{counts ? counts.error+counts.warn : "—"}</p><p className="text-sm text-muted-foreground">{counts?.error ?? 0} errors · {counts?.warn ?? 0} warnings</p></OpeningPanel>
        <OpeningPanel title="PAYE YTD and TRA filings"><p className="text-xl font-semibold tabular-nums">{tanzaniaMoney(paye?.loaded,batch?.currency)}</p><p className="text-sm text-muted-foreground">Filed {tanzaniaMoney(paye?.filed_amount,batch?.currency)}</p></OpeningPanel>
      </div>
      <OpeningPanel title="Batches">
        <Steps current={batch?.status==="LOCKED" ? 4 : batch?.status==="APPROVED" ? 3 : batch?.status==="SUBMITTED" ? 2 : counts?.loaded && !counts.error ? 1 : 0} />
        <SetupTable rows={list} columns={batchColumns} rowKey={(row) => row.id} ariaLabel="Opening balance batches" />
        {!list.length && <p className="text-sm text-muted-foreground">No batches found.</p>}
      </OpeningPanel>
      {batch && <OpeningPanel title={`Employees · ${batch.reference}`}>
        <div className="flex flex-wrap gap-3">
          <label className="grid gap-2 text-sm">Search employees<Input id="opening-employee-search" value={search} onChange={(event) => {setSearch(event.target.value);setPage(1)}} placeholder="Name or employee number" /></label>
          <label className="grid gap-2 text-sm">Department<select className="h-9 rounded-md border bg-background px-2" value={department} onChange={(event) => {setDepartment(event.target.value);setPage(1)}}>
            <option value="">All departments</option>{employees.data?.departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>
        </div>
        <div className="flex flex-wrap gap-2" aria-label="Filter by validation status">
          {filters.map(([value,text]) => <Button key={value} size="sm" variant={filter===value ? "default" : "outline"} aria-pressed={filter===value}
            onClick={() => {setFilter(value);setPage(1)}}>{text} {counts?.[value.toLowerCase() as keyof typeof counts] ?? 0}</Button>)}
        </div>
        {employees.error && <p role="alert">{employees.error}</p>}
        <SetupTable rows={employees.data?.rows ?? []} columns={columns} rowKey={(row) => row.id} ariaLabel="Employees in the opening balance batch" />
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <p className="tabular-nums">Gross {tanzaniaMoney(counts?.gross)} · PAYE {tanzaniaMoney(counts?.paye)} · Net {tanzaniaMoney(counts?.net_pay)}</p>
          <div className="flex items-center gap-2"><Button variant="outline" size="sm" disabled={page===1} onClick={() => setPage(page-1)}>Previous</Button>
            <span>Page {page}</span><Button variant="outline" size="sm" disabled={page*(employees.data?.pageSize ?? 25)>=(counts?.[filter.toLowerCase() as keyof NonNullable<typeof counts>] as number ?? 0)} onClick={() => setPage(page+1)}>Next</Button></div>
        </div>
      </OpeningPanel>}
    </>}
  </OpeningPage>
}
