"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import { SetupTable, readToken, useSetupAction, useSetupData } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { adminRequest } from "@/lib/admin-api"
import {
  action, api, label, OpeningLink, OpeningPage, OpeningPanel, OpeningStatus, route, tanzaniaMoney, useOpeningAccess,
  type Batch, type FormRow, type Issue,
} from "./opening-common"

type Child = "loans" | "leave"
type Data = {
  batch:Batch
  employee:{ id:number;employee_no:string;first_name:string;last_name:string;department_name?:string;tin?:string;
    pension_fund?:string; pension_member_no?:string }
  input?:{ytd:FormRow;loans:FormRow[];leave:FormRow[];items:FormRow[]}
  audit:{ id:number;field:string;old_value:unknown;new_value:unknown;reason:string;at:string;actor_name:string }[]
  leaveTypes:{id:number;name:string}[]
  payElements:{id:number;name:string;category:string}[]
}
type Check = { ytd:FormRow;issues:Issue[];status:string }
const sections = ["Earnings","Deductions","Employer contributions","Loans","Leave","Audit trail"] as const
const earnings = ["basic","housing_allowance","transport_allowance","other_taxable_allowances","overtime","bonus","non_taxable_benefits"]
const deductions = ["pension_employee","paye","heslb_deducted","loan_deductions","union_dues","other_deductions"]
const employer = ["pension_employer","sdl","wcf","health_insurance_employer"]
const loanFields = ["loan_type","reference_no","lender","original_principal","start_date","repaid_ytd","outstanding_balance","monthly_installment","continue_deducting"]
const leaveFields = ["leave_type_id","annual_entitlement","carried_forward","earned_ytd","taken_ytd"]
const types = ["HESLB","SACCOS","BANK","SALARY_ADVANCE","STAFF_LOAN","OTHER"]
const summaries = ["gross","pension_employee","taxable_income","paye","loan_deductions","net_pay"]

const fieldLabel = (field:string) => ({ basic:"Basic salary",gross:"Gross pay",paye:"PAYE",sdl:"SDL",wcf:"WCF",
  leave_type_id:"Leave type",reference_no:"Loan reference",pension_employee:"Employee pension",net_pay:"Net pay" })[field] ?? label(field)
const valuesOf = (object?: FormRow) => object ?? {}

export function OpeningEmployee({ batchId,employeeId }: {batchId:number;employeeId:number}) {
  const access = useOpeningAccess()
  const data = useSetupData((token) => adminRequest<Data>(`${api}/batches/${batchId}/employees/${employeeId}`,{token}),access.canRead,
    `${batchId}/${employeeId}`)
  return <OpeningPage title="Employee opening balance" error={data.error ?? (access.ready && !access.canRead ? "You do not have access to this employee’s opening balance." : null)}
    loading={!access.ready || (access.canRead && data.loading && !data.data)}>
    <OpeningLink href={route}>Opening balance batches</OpeningLink>
    {data.data && <Editor key={`${batchId}:${employeeId}`} data={data.data} canPrepare={access.canPrepare} reload={data.reload} />}
  </OpeningPage>
}

function Editor({data,canPrepare,reload}:{data:Data;canPrepare:boolean;reload:()=>Promise<void>}) {
  const {batch,employee} = data
  const [section,setSection] = useState<(typeof sections)[number]>("Earnings")
  const [ytd,setYtd] = useState<FormRow>(() => data.input?.ytd ?? {pension_fund:employee.pension_fund ?? "",pension_member_no:employee.pension_member_no ?? ""})
  const [loans,setLoans] = useState(data.input?.loans ?? [])
  const [leave,setLeave] = useState(data.input?.leave ?? [])
  const [items,setItems] = useState(data.input?.items ?? [])
  const [reason,setReason] = useState("")
  const [preview,setPreview] = useState<Check>()
  const [previewError,setPreviewError] = useState("")
  const [edit,setEdit] = useState<{child:Child;index:number;value:FormRow}>()
  const dialog = useRef<HTMLDialogElement>(null)
  const {busy,run} = useSetupAction()
  const editable = canPrepare && ["DRAFT","RETURNED"].includes(batch.status)
  const reasonRequired = !!data.input?.ytd || batch.source==="IMPORT"
  const path = `/batches/${batch.id}/employees/${employee.id}`
  useEffect(() => {
    if (!editable) return
    const abort = new AbortController()
    const timer = setTimeout(() => {
      void adminRequest<Check>(`${api}${path}/validate`,{
        token:readToken(),method:"POST",body:{ytd,loans,leave,items},signal:abort.signal,
      }).then((result) => {setPreview(result);setPreviewError("")},(error:unknown) => {
        if (!abort.signal.aborted) setPreviewError(error instanceof Error ? error.message : "Validation is unavailable.")
      })
    },400)
    return () => {clearTimeout(timer);abort.abort()}
  },[editable,items,leave,loans,path,ytd])

  const change = (field:string,value:string) => setYtd((old) => ({...old,[field]:value}))
  function openEdit(child:Child,index:number) {
    setEdit({child,index,value:(child==="loans" ? loans : leave)[index] ?? {}})
    dialog.current?.showModal()
  }
  function saveChild(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!edit) return
    const setter = edit.child==="loans" ? setLoans : setLeave
    setter((previous) => edit.index<0 ? [...previous,edit.value] : previous.map((row,index) => index===edit.index ? edit.value : row))
    dialog.current?.close()
    setEdit(undefined)
  }
  async function save() {
    const checked = await run("save",(token) => action<Check>(token,path,{ytd,loans,leave,items,reason},"PUT"),{success:"Saved and validated"})
    if (checked) { setPreview(checked);setReason("");await reload() }
  }
  const summary = preview?.ytd ?? ytd
  const balanceRows = section==="Loans" ? loans : leave
  const child = section==="Loans" ? "loans" : "leave"
  return <>
    <div className="flex flex-wrap items-center gap-4 rounded-xl border bg-card p-5">
      <div aria-hidden="true" className="flex size-12 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary">{employee.first_name[0]}{employee.last_name[0]}</div>
      <div className="min-w-48 flex-1"><h2 className="font-semibold">{employee.first_name} {employee.last_name}</h2>
        <p className="text-sm text-muted-foreground">{employee.employee_no} · {employee.department_name ?? "No department"}</p></div>
      <div className="text-sm">TIN <strong>{employee.tin ?? "—"}</strong></div>
      <div className="text-sm">Pension <strong>{ytd.pension_fund || "—"}</strong></div>
      <div className="text-sm">Cutoff <strong>{batch.cutoff_date}</strong></div>
      <OpeningStatus status={preview?.status ?? String(ytd.validation_status ?? batch.status)} />
    </div>
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <OpeningPanel title={section}>
        <div role="group" aria-label="Opening balance sections" className="flex flex-wrap gap-2">
          {sections.map((item) => <Button key={item} size="sm" variant={section===item ? "default" : "outline"} aria-pressed={section===item}
            onClick={() => setSection(item)}>{item}</Button>)}
        </div>
        {section==="Earnings" && <div className="grid gap-3 sm:grid-cols-3">
          <label className="grid gap-2 text-sm">Pension fund<select className="h-9 rounded-md border bg-background px-2" value={String(ytd.pension_fund ?? "")}
            disabled={!editable} onChange={(event) => change("pension_fund",event.target.value)}><option value="">Choose a fund</option>
            {["NSSF","PSSSF","NONE"].map((fund) => <option key={fund} value={fund}>{fund==="NONE" ? "None" : fund}</option>)}</select></label>
          <label className="grid gap-2 text-sm">Pension member number<Input value={String(ytd.pension_member_no ?? "")} readOnly={!editable}
            maxLength={100} onChange={(event) => change("pension_member_no",event.target.value)} /></label>
          <label className="grid gap-2 text-sm">Months covered<Input type="number" min={0} max={12} value={String(ytd.months_covered ?? "")}
            readOnly={!editable} onChange={(event) => change("months_covered",event.target.value)} /></label>
        </div>}
        {["Earnings","Deductions","Employer contributions"].includes(section) && <div className="grid gap-3 sm:grid-cols-2">
          {(section==="Earnings" ? earnings : section==="Deductions" ? deductions : employer).map((field) =>
            <label key={field} className="grid gap-2 text-sm">{fieldLabel(field)}
              <div className="flex items-center gap-2 rounded-md border bg-background px-2"><span className="text-xs text-muted-foreground">TZS</span>
                <Input aria-label={fieldLabel(field)} className="border-0 text-right tabular-nums" inputMode="decimal" readOnly={!editable}
                  value={String(ytd[field] ?? "")} onChange={(event) => change(field,event.target.value)} /></div>
            </label>)}
        </div>}
        {section==="Earnings" && <div className="space-y-3 border-t pt-4">
          <div className="flex justify-between"><h3 className="font-medium">Company pay elements</h3>{editable && <Button size="sm" variant="outline" onClick={() => setItems([...items,{}])}>Add pay element</Button>}</div>
          {items.map((item,index) => <div key={index} className="grid gap-2 sm:grid-cols-2">
            <label className="grid gap-2 text-sm">Pay element<select className="h-9 rounded-md border bg-background px-2"
              value={String(item.pay_element_id ?? "")} disabled={!editable}
              onChange={(event) => setItems(items.map((row,i) => i===index ? {...row,pay_element_id:event.target.value} : row))}>
              <option value="">Choose an element</option>{data.payElements.map((component) => <option key={component.id} value={component.id}>{component.name}</option>)}</select></label>
            <label className="grid gap-2 text-sm">Amount (TZS)<Input className="text-right tabular-nums" inputMode="decimal" readOnly={!editable}
              value={String(item.amount ?? "")} onChange={(event) => setItems(items.map((row,i) => i===index ? {...row,amount:event.target.value} : row))} /></label>
          </div>)}
        </div>}
        {(section==="Loans" || section==="Leave") && <>
          {editable && <Button size="sm" variant="outline" onClick={() => openEdit(child,-1)}>{child==="loans" ? "Add loan" : "Add leave balance"}</Button>}
          <SetupTable rows={balanceRows} columns={[
            {key:"type",header:child==="loans" ? "Loan type" : "Leave type",cell:(row) => child==="loans" ? label(String(row.loan_type ?? "")) : data.leaveTypes.find(({id}) => id===Number(row.leave_type_id))?.name ?? "—"},
            {key:"balance",header:"Balance",numeric:true,cell:(row) => child==="loans" ? tanzaniaMoney(row.outstanding_balance) :
              row.balance ?? `${Number(row.carried_forward ?? 0)+Number(row.earned_ytd ?? 0)-Number(row.taken_ytd ?? 0)} days`},
            {key:"edit",header:"Action",cell:(row) => editable ? <Button variant="link" onClick={() => openEdit(child,balanceRows.indexOf(row))}>Edit</Button> : "—"},
          ]} rowKey={(row) => String(row.id ?? balanceRows.indexOf(row))} ariaLabel={section} />
        </>}
        {section==="Audit trail" && <ol className="space-y-3">
          {data.audit.map((event) => <li key={event.id} className="border-s-2 border-border ps-3 text-sm">
            <strong>{fieldLabel(event.field)}</strong><span className="ms-2 text-muted-foreground">{event.actor_name} · {new Date(event.at).toLocaleString()}</span>
            <p className="my-1">{event.reason}</p>
            <p className="break-all text-xs text-muted-foreground">{JSON.stringify(event.old_value)} → {JSON.stringify(event.new_value)}</p>
          </li>)}
          {!data.audit.length && <li className="text-sm text-muted-foreground">No changes recorded.</li>}
        </ol>}
      </OpeningPanel>
      <aside className="space-y-4 xl:sticky xl:top-4">
        <OpeningPanel title="Summary YTD">
          <dl className="space-y-3 rounded-lg bg-muted/50 p-3 text-sm">
            {summaries.map((field) => <div key={field} className="flex justify-between gap-4"><dt>{fieldLabel(field)}</dt>
              <dd className="font-semibold tabular-nums">{tanzaniaMoney(summary[field],batch.currency)}</dd></div>)}
          </dl>
        </OpeningPanel>
        <OpeningPanel title="Checks">
          {previewError && <p role="alert" className="text-sm text-destructive">{previewError}</p>}
          <ul aria-live="polite" className="space-y-2 text-sm">
            {preview && !preview.issues.length && <li><OpeningStatus status="OK" /></li>}
            {preview?.issues.map((issue,index) => <li key={`${issue.code}-${index}`}><OpeningStatus status={issue.level} /> <strong>{fieldLabel(issue.field)}</strong> {issue.message}</li>)}
          </ul>
          {editable && <><label className="grid gap-2 text-sm">Reason for change {reasonRequired ? "(required)" : ""}
            <Input value={reason} onChange={(event) => setReason(event.target.value)} required={reasonRequired} maxLength={2000} /></label>
            <Button disabled={busy!==null || (reasonRequired && !reason.trim()) || !preview || preview.status==="ERROR"}
              onClick={() => void save()}>Save &amp; validate</Button></>}
        </OpeningPanel>
      </aside>
    </div>
    <dialog ref={dialog} onClose={() => setEdit(undefined)} className="fixed inset-0 m-auto max-h-[85vh] w-[min(36rem,95vw)] space-y-4 overflow-y-auto rounded-xl border bg-card p-5 text-card-foreground backdrop:bg-black/40">
      {edit && <form className="space-y-4" onSubmit={saveChild}>
        <h2 className="font-semibold">{edit.index<0 ? "Add" : "Edit"} {edit.child==="loans" ? "loan" : "leave balance"}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {(edit.child==="loans" ? loanFields : leaveFields).map((field) => {
            const choices = field==="leave_type_id" ? data.leaveTypes.map(({id,name}) => [String(id),name]) :
              field==="loan_type" ? types.map((type) => [type,label(type)]) :
                field==="continue_deducting" ? [["true","Yes"],["false","No"]] : undefined
            const value = String(valuesOf(edit.value)[field] ?? "")
            function update(next:string) { setEdit((current) => current ? {...current,value:{...current.value,[field]:next}} : current) }
            return <label className="grid gap-2 text-sm" key={field}>{fieldLabel(field)}
              {choices ? <select className="h-9 rounded-md border bg-background px-2" value={value} onChange={(event) => update(event.target.value)} required>
                <option value="">Choose</option>{choices.map(([key,text]) => <option key={key} value={key}>{text}</option>)}</select>
                : <Input value={value} onChange={(event) => update(event.target.value)} type={field==="start_date" ? "date" : "text"}
                  inputMode={["reference_no","lender","start_date"].includes(field) ? undefined : "decimal"} />}
            </label>
          })}
        </div>
        <div className="flex gap-3"><Button type="submit">Apply</Button><Button type="button" variant="outline" onClick={() => dialog.current?.close()}>Cancel</Button></div>
      </form>}
    </dialog>
  </>
}
