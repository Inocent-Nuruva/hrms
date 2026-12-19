"use client"

import Link from "next/link"
import type { ReactNode } from "react"
import { ProfileErrorState, RecordStatusTag } from "@/components/dashboard/employee-profile/profile-kit"
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell"
import { useSetupAction } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { Button } from "@/components/ui/button"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { adminRequest, downloadAdminBlob } from "@/lib/admin-api"
import { saveBlob } from "@/lib/contracts-api"
import { canPerformPermission, PAYROLL_OPENING_OBLIGATIONS_ROUTE_PERMISSION } from "@/lib/dashboard-permissions"

export const route = "/dashboard/payroll/opening-balances"
export const api = "/api/opening-balances"
export const prepare = "payroll:ob-prepare"
export const review = "payroll:ob-review"
export const approve = "payroll:ob-approve"
export const admin = "company_users:manage"

export type Batch = {
  id: number; reference: string; payroll_year: number; cutoff_date: string; go_live_on: string
  currency: string; source: string; status: string; prepared_by: number; preparer_name?: string
  go_live_period_id?: number; rows?: number; errors?: number; warnings?: number; reversal_batch_id?: number
}
export type Period = { id: number; name: string; start_date: string }
export type Workspace = {
  batches: Batch[]; periods: Period[]
  settings: { opening_balance_v2: boolean; go_live_period_id: number | null; variance_tolerance: string; waived: boolean }
}
export type Issue = {
  level: "WARN" | "ERROR"; sheet: string; row: number | null; employeeNo: string | null
  field: string; code: string; message: string; hint: string
}
export type OpeningValue = string | number | boolean | null
export type FormRow = Record<string, OpeningValue | undefined>
export type Filing = { field: string; loaded: string; filed_amount: string | null; difference: string | null; evidence: string | null; result: string }
export type Reconciliation = {
  rows: Filing[]; result: string; tolerance: string
  breakdown: { months_covered: number | null; employees: number; gross: string; paye: string }[]
  timeline: { field: string; new_value: string; reason: string; actor_name: string; created_at: string }[]
}

const acronyms = new Set(["PAYE","NSSF","PSSSF","HESLB","SDL","WCF","TIN","YTD"])
export function label(value: string) {
  return value.toLowerCase().split("_").map((word,index) =>
    acronyms.has(word.toUpperCase()) ? word.toUpperCase() : index===0 ? word.charAt(0).toUpperCase()+word.slice(1) : word,
  ).join(" ")
}

export function tanzaniaMoney(value?: OpeningValue, currency="TZS") {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(String(value ?? ""))
  if (!match) return "—"
  return `${currency} ${match[1]}${match[2].replace(/\B(?=(\d{3})+(?!\d))/g,",")}.${(match[3] ?? "").padEnd(2,"0")}`
}

export function OpeningStatus({ status }: { status?: string | null }) {
  const state = status ?? "NOT_LOADED"
  const text = { OK:"OK", WARN:"Warning", LOCKED:"Locked", ERROR:"Error", SUBMITTED:"Submitted", DRAFT:"Draft" }[state] ?? label(state)
  const tone = state==="ERROR" ? "danger" : ["WARN","RETURNED","REVIEW","GO_LIVE_BLOCKED"].includes(state) ? "warning" :
    ["LOCKED","APPROVED","OK"].includes(state) ? "success" : state==="SUBMITTED" ? "primary" : "neutral"
  return <RecordStatusTag status={state} label={text} tone={tone} />
}

export function useOpeningAccess() {
  const actor = useDashboardActor()
  const permissions = actor.companyWidePermissionLabels ?? []
  const can = (permission: string) => canPerformPermission(permissions,permission)
  return { ready:actor.ready,canPrepare:can(prepare),canReview:can(review),canApprove:can(approve),canAdmin:can(admin),
    canRead:can(prepare)||can(review)||can(approve),
    canReadObligations:canPerformPermission(permissions,PAYROLL_OPENING_OBLIGATIONS_ROUTE_PERMISSION) }
}

export function OpeningPage({ title,children,error,loading=false }: { title: string; children?: ReactNode; error?: string | null; loading?: boolean }) {
  return <PageShell>
    <PageShellHeader title={title} />
    <PageShellBody className="space-y-5">
      {error && <ProfileErrorState message={error} />}
      {loading && <p role="status" className="text-sm text-muted-foreground">Loading opening balances…</p>}
      {children}
    </PageShellBody>
  </PageShell>
}

export function OpeningLink({ href,children }: { href:string; children:ReactNode }) {
  return <Link href={href} className="rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2">{children}</Link>
}

export function OpeningPanel({ title,children }: { title:string;children:ReactNode }) {
  return <section className="min-w-0 space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5">
    <h2 className="text-base font-semibold">{title}</h2>
    {children}
  </section>
}

export function useOpeningDownload() {
  const { busy,run } = useSetupAction()
  const download = (path:string,filename:string) => run(path,async (token) => {
    const result = await downloadAdminBlob(path,token,filename)
    saveBlob(result.blob,filename)
  })
  return { busy,download }
}

export function action<T>(token:string,path:string,body:object,method:"POST"|"PUT"="POST") {
  return adminRequest<T>(`${api}${path}`,{ token,method,body })
}

const steps = ["Draft","Validated","Submitted","Approved","Locked"]
export function Steps({ current, labels=steps }: { current:number;labels?:string[] }) {
  return <ol aria-label="Progress" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
    {labels.map((text,index) => <li key={text} aria-current={index===current ? "step" : undefined}
      className={index===current ? "font-semibold text-primary" : index<current ? "text-foreground" : "text-muted-foreground"}>
      {index<current && <span aria-label="Complete">✓ </span>}{text}
    </li>)}
  </ol>
}

export function DownloadTemplate({ batch }: {batch?:number}) {
  const {busy,download} = useOpeningDownload()
  const suffix = batch ? `&batchId=${batch}` : ""
  return <>
    <Button variant="outline" disabled={busy!==null} onClick={() => void download(`${api}/template?prefill=false${suffix}`,"Payroll_Opening_Balance_Template.xlsx")}>Download template</Button>
    <Button variant="outline" disabled={busy!==null} onClick={() => void download(`${api}/template?prefill=true${suffix}`,"Payroll_Opening_Balance_Employees.xlsx")}>Download with employees</Button>
  </>
}
