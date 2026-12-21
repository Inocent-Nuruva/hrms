"use client"

import { useEffect, useState } from "react"
import { SetupTable, useSetupAction, useSetupData, type SetupColumn } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { adminRequest } from "@/lib/admin-api"
import {
  action, api, DownloadTemplate, label, OpeningLink, OpeningPage, OpeningPanel, OpeningStatus, route, Steps,
  tanzaniaMoney, useOpeningAccess, useOpeningDownload, type Batch, type Issue,
} from "./opening-common"

type Job = {
  id:string; batchId:number; filename:string; status:string; progress:number; templateVersion?:string;
  sheets?:{sheet:string;rows:number}[]; summary?:{read:number;valid:number;warnings:number;errors:number};
  preview:{employeeNo:string;basic?:string;paye?:string;months?:number}[]; issues?:Issue[]; saved?:number;
}
const wizard = ["Download","Upload","Validate & fix","Preview","Save as draft"]
const structural = new Set(["HEADERS","TEMPLATE_VERSION","WORKBOOK_READ","TOO_MANY_ROWS","CUTOFF_DATE","EARLIER_PAYROLL","IMPORT_FAILED"])

const columns:SetupColumn<Issue>[] = [
  {key:"level",header:"Level",cell:(item) => <OpeningStatus status={item.level} />},
  {key:"row",header:"Sheet · row",cell:(item) => `${item.sheet}${item.row ? ` · ${item.row}` : ""}`},
  {key:"employee",header:"Employee no.",cell:(item) => item.employeeNo ?? "—"},
  {key:"field",header:"Field",cell:(item) => label(item.field)},
  {key:"message",header:"Problem",cell:(item) => item.message},
  {key:"hint",header:"How to fix",cell:(item) => item.hint},
]

export function OpeningImport({ batchId }: { batchId:number }) {
  const access = useOpeningAccess()
  const {run,busy} = useSetupAction()
  const downloads = useOpeningDownload()
  const [step,setStep] = useState(0)
  const [file,setFile] = useState<File>()
  const [jobId,setJobId] = useState<string>()
  const [mode,setMode] = useState("REPLACE")
  const [skip,setSkip] = useState(false)
  const [filter,setFilter] = useState("ALL")
  const [reason,setReason] = useState("")
  const [issuePage,setIssuePage] = useState(1)
  const batch = useSetupData((token) => adminRequest<Batch>(`${api}/batches/${batchId}`,{token}),access.canPrepare && batchId>0,String(batchId))
  const job = useSetupData((token) => adminRequest<Job>(`${api}/import/${jobId}`,{token}),access.canPrepare && !!jobId,jobId)
  const status = job.data?.status
  useEffect(() => {
    if (!jobId || (status && !["QUEUED","VALIDATING"].includes(status))) return
    const timer = window.setInterval(() => void job.reload(),2000)
    return () => window.clearInterval(timer)
  },[jobId,job.reload,status])
  const view = status==="APPLIED" ? 4 : step
  const issues = job.data?.issues ?? []
  const filtered = issues.filter(({level}) => filter==="ALL" || level===filter)
  const blocked = issues.some(({code,level}) => level==="ERROR" && (!skip || structural.has(code)))

  async function upload() {
    if (!file) return
    const form = new FormData()
    form.set("file",file)
    form.set("batchId",String(batchId))
    const result = await run("upload",(token) => adminRequest<{jobId:string}>(`${api}/import`,{token,method:"POST",body:form}))
    if (result) { setJobId(result.jobId); setIssuePage(1); setStep(2); if(result.jobId===jobId) await job.reload() }
  }

  async function save() {
    if (!jobId) return
    const result = await run("apply",(token) => action<Job>(token,`/import/${jobId}/apply`,{mode,skipErrors:skip,reason}),{success:"Opening balances saved"})
    if (result) { job.setData(result); setStep(mode==="VALIDATE_ONLY" ? 2 : 4) }
  }

  return <OpeningPage title="Import payroll opening balances" loading={!access.ready || (access.canPrepare && batch.loading && batchId>0)}
    error={batch.error ?? job.error ?? (access.ready && !access.canPrepare ? "You do not have permission to import opening balances." : null)}>
    <OpeningLink href={route}>Opening balance batches</OpeningLink>
    {access.canPrepare && batchId<=0 && <p>Choose or create an opening balance draft before importing.</p>}
    {access.canPrepare && batch.data && <>
      <div className="flex flex-wrap gap-4 text-sm"><strong>{batch.data.reference}</strong><span>Cutoff {batch.data.cutoff_date}</span><span>Go-live {batch.data.go_live_on}</span></div>
      <Steps current={view} labels={wizard} />
      {view===0 && <OpeningPanel title="Download the workbook">
        <div className="flex flex-wrap gap-3"><DownloadTemplate batch={batchId} /><Button onClick={() => setStep(1)}>Continue to upload</Button></div>
      </OpeningPanel>}
      {view===1 && <OpeningPanel title="Upload Excel workbook">
        <div className="rounded-lg border-2 border-dashed border-border p-6" onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {event.preventDefault();setFile(event.dataTransfer.files[0])}}>
          <label className="grid gap-2 text-sm font-medium">Drop a workbook here or choose an .xlsx file
            <Input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(event) => setFile(event.target.files?.[0])} />
          </label>
          {file && <p className="mt-2 text-sm text-muted-foreground">{file.name}</p>}
        </div>
        <div className="flex gap-3"><Button variant="outline" onClick={() => setStep(0)}>Back</Button>
          <Button disabled={!file || busy!==null} onClick={() => void upload()}>Upload and validate</Button></div>
      </OpeningPanel>}
      {view===2 && <OpeningPanel title="Validate and fix">
        <p className="text-sm" role="status">{job.data?.filename} · {label(status ?? "queued")}</p>
        <progress className="w-full" max={100} value={job.data?.progress ?? 0} aria-label="Workbook validation progress" />
        {job.data?.summary && <>
          <div className="flex flex-wrap gap-4 text-sm"><span>Template <strong>{job.data.templateVersion}</strong></span>
            {job.data.sheets?.map((sheet) => <span key={sheet.sheet}>{sheet.sheet} <strong>{sheet.rows}</strong></span>)}</div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {Object.entries(job.data.summary).map(([stat,count]) => <div key={stat} className="rounded-lg border bg-muted/30 p-3">
              <div className="text-sm text-muted-foreground">{label(stat)}</div><strong className="text-xl tabular-nums">{count}</strong>
            </div>)}
          </div>
          <div className="flex flex-wrap gap-3">
            <label className="flex items-center gap-2 text-sm">Filter issues<select value={filter} className="h-9 rounded-md border bg-background px-2"
              onChange={(event) => {setFilter(event.target.value);setIssuePage(1)}}><option value="ALL">All</option><option value="ERROR">Errors</option><option value="WARN">Warnings</option></select></label>
            {issues.length>0 && status==="READY" && <Button variant="outline" disabled={downloads.busy!==null}
              onClick={() => void downloads.download(`${api}/import/${jobId}/error-report`,"opening-balance-errors.xlsx")}>Download error report</Button>}
          </div>
          <SetupTable rows={filtered.slice((issuePage-1)*40,issuePage*40)} columns={columns}
            rowKey={(item) => `${item.sheet}-${item.row}-${item.field}-${filtered.indexOf(item)}`} ariaLabel="Workbook validation issues" />
          {filtered.length>40 && <div className="flex gap-2"><Button variant="outline" disabled={issuePage===1} onClick={() => setIssuePage(issuePage-1)}>Previous issues</Button>
            <Button variant="outline" disabled={issuePage*40>=filtered.length} onClick={() => setIssuePage(issuePage+1)}>Next issues</Button></div>}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={skip} onChange={(event) => setSkip(event.target.checked)} /> Skip employees with row errors</label>
        </>}
        <div className="flex gap-3"><Button variant="outline" onClick={() => setStep(1)}>Upload another file</Button>
          <Button disabled={status!=="READY"} onClick={() => setStep(3)}>Review preview</Button></div>
      </OpeningPanel>}
      {view===3 && <OpeningPanel title="Preview and choose how to save">
        <fieldset className="grid gap-2 text-sm"><legend className="mb-2 font-medium">Import mode</legend>
          {[["REPLACE","Replace draft values"],["ADD_NEW","Only add new employees"],["VALIDATE_ONLY","Validate only"]].map(([key,text]) =>
            <label key={key} className="flex gap-2"><input type="radio" name="mode" value={key} checked={mode===key} onChange={() => setMode(key)} /> {text}</label>)}
        </fieldset>
        {mode==="REPLACE" && <label className="grid gap-2 text-sm">Reason for replacing existing values<Input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={2000} /></label>}
        <SetupTable rows={job.data?.preview ?? []} columns={[
          {key:"employee",header:"Employee no.",cell:(row) => row.employeeNo},
          {key:"basic",header:"Basic YTD",numeric:true,cell:(row) => tanzaniaMoney(row.basic)},
          {key:"paye",header:"PAYE YTD",numeric:true,cell:(row) => tanzaniaMoney(row.paye)},
          {key:"months",header:"Months",numeric:true,cell:(row) => row.months ?? "—"},
        ]} rowKey={(row) => `${row.employeeNo}-${job.data?.preview.indexOf(row)}`} ariaLabel="First 50 imported employee rows" />
        {blocked && mode!=="VALIDATE_ONLY" && <p className="text-sm text-destructive">Resolve blocking errors before saving the draft.</p>}
        <div className="flex gap-3"><Button variant="outline" onClick={() => setStep(2)}>Back to validation</Button>
          <Button disabled={busy!==null || (blocked && mode!=="VALIDATE_ONLY")} onClick={() => void save()}>
            {mode==="VALIDATE_ONLY" ? "Finish validation" : "Save as draft"}
          </Button></div>
      </OpeningPanel>}
      {view===4 && <OpeningPanel title="Draft saved">
        <p>{job.data?.saved ?? 0} employee opening balance rows saved in {batch.data.reference}.</p>
        <OpeningLink href={`${route}/${batchId}/review`}>Review batch</OpeningLink>
      </OpeningPanel>}
    </>}
  </OpeningPage>
}
