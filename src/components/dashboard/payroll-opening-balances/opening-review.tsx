"use client"

import { useState, type FormEvent } from "react"
import { SetupTable, useSetupAction, useSetupData } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { adminRequest } from "@/lib/admin-api"
import {
  action, api, label, OpeningLink, OpeningPage, OpeningPanel, OpeningStatus, route, tanzaniaMoney, useOpeningAccess,
  useOpeningDownload, type Batch, type Issue, type Reconciliation,
} from "./opening-common"

export function OpeningReview({batchId}:{batchId:number}) {
  const access = useOpeningAccess()
  const {busy,run} = useSetupAction()
  const downloads = useOpeningDownload()
  const [note,setNote] = useState("")
  const [reason,setReason] = useState("")
  const [confirm,setConfirm] = useState(false)
  const [issues,setIssues] = useState<Issue[] | null>(null)
  const batch = useSetupData((token) => adminRequest<Batch>(`${api}/batches/${batchId}`,{token}),access.canRead,String(batchId))
  const recon = useSetupData((token) => adminRequest<Reconciliation>(`${api}/batches/${batchId}/reconciliation`,{token}),access.canRead,String(batchId))
  const item = batch.data
  const isDraft = item && ["DRAFT","RETURNED"].includes(item.status)
  const isSubmitted = item?.status==="SUBMITTED"
  const mayFile = access.canReview && isSubmitted

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const rows = (recon.data?.rows ?? []).flatMap(({field}) => {
      const filed_amount = form.get(`amount-${field}`)
      const evidence = form.get(`source-${field}`)
      return filed_amount==="" || evidence==="" ? [] : [{field,filed_amount,evidence}]
    })
    const result = await run("reconcile",(token) => action<Reconciliation>(token,`/batches/${batchId}/reconciliation`,{rows,reason},"PUT"),
      {success:"Filing totals saved"})
    if (result) {recon.setData(result);setReason("")}
  }
  async function transition(next:"submit"|"approve"|"return"|"reverse") {
    const result = await run(next,(token) => action<Batch>(token,`/batches/${batchId}/${next}`,{comment:note,confirm}))
    if (result) {
      setNote("");setConfirm(false);setIssues(null)
      await Promise.all([batch.reload(),recon.reload()])
    }
  }
  async function validate() {
    const result = await run("validate",(token) => action<{issues:Issue[]}>(token,`/batches/${batchId}/validate`,{}))
    if (result) setIssues(result.issues)
  }
  return <OpeningPage title="Review & approve opening balances" error={batch.error ?? recon.error ?? (access.ready && !access.canRead ? "You do not have access to opening balances." : null)}
    loading={!access.ready || (access.canRead && batch.loading && !item)}>
    <div className="flex flex-wrap items-center gap-4"><OpeningLink href={route}>Opening balance batches</OpeningLink>
      {item && <><strong>{item.reference}</strong><OpeningStatus status={item.status} />
        <Button variant="outline" disabled={downloads.busy!==null} onClick={() => void downloads.download(`${api}/batches/${batchId}/export`,"opening-balances.xlsx")}>Export workbook</Button></>}
    </div>
    {item && recon.data && <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_23rem]">
      <div className="space-y-5">
        <OpeningPanel title="Reconciliation">
          <p className="text-sm text-muted-foreground">Cutoff {item.cutoff_date} · go-live {item.go_live_on} · tolerance {tanzaniaMoney(recon.data.tolerance,item.currency)}</p>
          <form className="space-y-4" onSubmit={(event) => void save(event)}>
            <SetupTable rows={recon.data.rows} columns={[
              {key:"item",header:"Item",cell:(row) => label(row.field)},
              {key:"loaded",header:"Loaded in HRMS",numeric:true,cell:(row) => tanzaniaMoney(row.loaded,item.currency)},
              {key:"filed",header:"Per filings",numeric:true,cell:(row) => mayFile ?
                <Input name={`amount-${row.field}`} aria-label={`Filed amount for ${label(row.field)}`} defaultValue={row.filed_amount ?? ""} inputMode="decimal" className="min-w-32 text-right" />
                : tanzaniaMoney(row.filed_amount,item.currency)},
              {key:"diff",header:"Difference",numeric:true,cell:(row) => tanzaniaMoney(row.difference,item.currency)},
              {key:"result",header:"Result",cell:(row) => <OpeningStatus status={row.result} />},
              {key:"source",header:"Source",cell:(row) => mayFile ?
                <Input name={`source-${row.field}`} aria-label={`Source for ${label(row.field)}`} defaultValue={row.evidence ?? ""} maxLength={500} className="min-w-40" /> : row.evidence ?? "—"},
            ]} rowKey={(row) => row.field} ariaLabel="Opening balances compared with filings and payroll register" />
            <div className="flex flex-wrap items-center gap-2 text-sm">Reconciliation result <OpeningStatus status={recon.data.result} /></div>
            {mayFile && <><label className="grid gap-2 text-sm">Reason for filing entries<Input value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={2000} /></label>
              <Button type="submit" variant="outline" disabled={busy!==null}>Save filing totals</Button></>}
          </form>
        </OpeningPanel>
        <OpeningPanel title="Breakdown by months covered">
          <SetupTable rows={recon.data.breakdown} columns={[
            {key:"months",header:"Months",cell:(row) => row.months_covered ?? "Unconfirmed"},
            {key:"employees",header:"Employees",numeric:true,cell:(row) => row.employees},
            {key:"gross",header:"Gross",numeric:true,cell:(row) => tanzaniaMoney(row.gross,item.currency)},
            {key:"paye",header:"PAYE",numeric:true,cell:(row) => tanzaniaMoney(row.paye,item.currency)},
          ]} rowKey={(row) => String(row.months_covered)} ariaLabel="Payroll opening totals by months covered" />
        </OpeningPanel>
      </div>
      <aside className="space-y-5 xl:sticky xl:top-4">
        <OpeningPanel title="Maker–checker timeline">
          <ol className="space-y-3 text-sm">
            {recon.data.timeline.map((event,index) => <li key={`${event.created_at}-${index}`} className="border-s-2 ps-3">
              <OpeningStatus status={event.new_value} />
              <p className="mt-1 font-medium">{event.actor_name} · {new Date(event.created_at).toLocaleString()}</p>
              <p className="text-muted-foreground">{event.reason}</p>
            </li>)}
          </ol>
        </OpeningPanel>
        <OpeningPanel title="Batch decision">
          <p className="text-sm text-muted-foreground">Locking posts loan and leave opening entries. Corrections require a reversal batch.</p>
          {(isDraft || isSubmitted || item.status==="LOCKED") && <label className="grid gap-2 text-sm">Comment
            <textarea className="min-h-24 rounded-md border bg-background p-2" value={note} onChange={(event) => setNote(event.target.value)} maxLength={2000} /></label>}
          {issues && <ul aria-live="polite" className="space-y-2 text-sm">
            {!issues.length && <li><OpeningStatus status="OK" /></li>}
            {issues.slice(0,40).map((issue,index) => <li key={`${issue.code}-${index}`}><OpeningStatus status={issue.level} /> {issue.employeeNo} {issue.message}</li>)}
          </ul>}
          {isDraft && access.canPrepare && <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy!==null} onClick={() => void validate()}>Validate</Button>
            <Button disabled={busy!==null || Boolean(issues?.some((issue) => issue.level==="ERROR"))} onClick={() => void transition("submit")}>Submit for review</Button></div>}
          {access.canApprove && (isSubmitted || (item.status==="LOCKED" && item.source!=="REVERSAL")) &&
            <label className="flex gap-2 text-sm"><input type="checkbox" checked={confirm} onChange={(event) => setConfirm(event.target.checked)} />
              {isSubmitted ? "I have checked the filings and confirm the lock." : "I confirm this opening balance reversal."}</label>}
          {isSubmitted && (access.canReview || access.canApprove) && <div className="flex flex-wrap gap-2">
            {access.canApprove && <Button disabled={!confirm || !note.trim() || busy!==null || recon.data.rows.some(({result}) => result==="MISSING")}
              onClick={() => void transition("approve")}>Approve &amp; lock</Button>}
            <Button variant="outline" disabled={!note.trim() || busy!==null} onClick={() => void transition("return")}>Return to preparer</Button>
          </div>}
          {item.status==="LOCKED" && item.source!=="REVERSAL" && access.canApprove &&
            <Button variant="outline" disabled={!confirm || !note.trim() || busy!==null} onClick={() => void transition("reverse")}>Reverse batch</Button>}
        </OpeningPanel>
      </aside>
    </div>}
  </OpeningPage>
}
