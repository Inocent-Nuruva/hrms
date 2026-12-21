"use client"

import * as React from "react"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { fluentPrompt } from "@/components/ui/fluent-dialog-service"
import { ProfileErrorState } from "@/components/dashboard/employee-profile/profile-kit"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { adminRequest, postAdminBlob } from "@/lib/admin-api"
import { saveBlob } from "@/lib/contracts-api"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { formatDateTime, humanize, useSetupAction, useSetupData } from "./payroll-setup-kit"

const resource = "/api/payroll/payslip-issuance"
const selectStyle = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
type Policy = { version: number; title: string; layout: "DETAILED" | "COMPACT"; footer: string | null; showPaymentDetails: boolean;
  protectPdf: boolean; releaseMode: "ON_LOCK" | "SCHEDULED" | "MANUAL"; releaseDelayDays: number; notifyEmail: boolean; notifySms: boolean }
type Item = { id: number; reference: string; employee_name: string; period: string; statement_start?: string | null; statement_end?: string | null;
  release_at: string | null; release_on: string | null; issuance_revision: number; payment_status: string; dispatched_at?: string | null;
  last_error?: string | null; reissues: { id: number; reason: string; decision: string; review_evidence?: string | null }[] | null;
  deliveries: { id: number; channel: string; status: string }[] | null }
type Workspace = { policy: Policy; items: Item[]; next_before_id: number | null }

function send<T>(token: string, path: string, body: Record<string, unknown>, method: "POST" | "PUT" = "POST") {
  return adminRequest<T>(resource + path, { token, method, body })
}

function policyBody(form: HTMLFormElement, policy: Policy) {
  const fields = new FormData(form)
  return {
    version: policy.version, title: String(fields.get("title") ?? "").trim(), layout: String(fields.get("layout")),
    footer: String(fields.get("footer") ?? "").trim() || null,
    show_payment_details: fields.has("payment"), protect_pdf: fields.has("protect"), release_mode: String(fields.get("mode")),
    release_delay_days: Number(fields.get("delay")), notify_email: fields.has("email"), notify_sms: fields.has("sms"),
  }
}

export function PayslipIssuanceWorkspace({ runId, onClose }: { runId?: number; onClose: () => void }) {
  const actor = useDashboardActor()
  const can = (permission: string) => canPerformPermission(actor.companyWidePermissionLabels ?? [], permission)
  const canConfigure = can("payroll:config")
  const canIssue = can("payroll:payslips")
  const canReview = can("payroll:runs-approve") || can("payroll:workflow-manage")
  const [cursor, setCursor] = React.useState<number[]>([])
  const [view, setView] = React.useState<"policy" | "statements">(runId ? "statements" : "policy")
  const [selected, setSelected] = React.useState<number | null>(null)
  const [releaseDate, setReleaseDate] = React.useState("")
  const before = cursor.at(-1)
  const params = new URLSearchParams()
  if (runId) params.set("run_id", String(runId))
  if (before) params.set("before_id", String(before))
  const query = useSetupData((token) => adminRequest<Workspace>(resource + (params.size ? "?" + params : ""), { token }), true, String(params))
  const { busy, run } = useSetupAction()
  const data = query.data
  const statement = data?.items.find((row) => row.id === selected)

  async function release(path: string, scheduled: boolean) {
    if (scheduled && !releaseDate) return
    const evidence = await fluentPrompt("Enter the payroll release evidence or approval reference.", "", { title: scheduled ? "Schedule payslip release" : "Release payslips" })
    if (!evidence?.trim()) return
    if (await run("release", (token) => send(token, path, { evidence: evidence.trim(), ...(scheduled && { release_on: releaseDate }) })))
      await query.reload()
  }

  async function reissue(event: React.FormEvent<HTMLFormElement>, row: Item) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const value = (key: string) => String(fields.get(key) ?? "").trim() || undefined
    const result = await run("propose", (token) => send(token, `/statements/${row.id}/reissues`, {
      expected_revision: row.issuance_revision, use_current_template: fields.has("template"), evidence: value("reason"),
      employee_name: value("employee"), department: value("department"), branch: value("branch"),
    }))
    if (result) await query.reload()
  }

  async function decide(row: Item, issue: number, decision: "APPROVED" | "REJECTED") {
    const evidence = await fluentPrompt("Enter the review evidence for this payslip reissue.", "", { title: decision === "APPROVED" ? "Approve payslip reissue" : "Reject payslip reissue" })
    if (evidence?.trim() && await run("review", (token) => send(token, `/statements/${row.id}/reissues/${issue}/decision`, { decision, evidence: evidence.trim() })))
      await query.reload()
  }

  return <AppDrawer open size="lg" title="Payslip issuance" description="Review release status, templates and reissues." onOpenChange={(open) => { if (!open) onClose() }}
    footer={<Button appearance="secondary" onClick={onClose}>Close</Button>}>
    <div className="space-y-4">
      {query.error && <ProfileErrorState message={query.error} onRetry={() => void query.reload()} />}
      {query.loading && !data ? <p role="status">Loading payslip issuance…</p> : null}
      {data && <>
        <div className="flex gap-2" role="group" aria-label="Payslip issuance sections">
          <Button appearance={view === "statements" ? "primary" : "secondary"} onClick={() => setView("statements")}>Statements</Button>
          {canConfigure && <Button appearance={view === "policy" ? "primary" : "secondary"} onClick={() => setView("policy")}>Template and release policy</Button>}
        </div>
        {view === "policy" && canConfigure ? <form key={data.policy.version} className="grid gap-3 rounded-md border p-4 sm:grid-cols-2" onSubmit={async (event) => {
          event.preventDefault()
          const body = policyBody(event.currentTarget, data.policy)
          if (await run("policy", (token) => send(token, "/policy", body, "PUT"))) await query.reload()
        }}>
          <FormField label="Statement title" required><Input name="title" required maxLength={80} defaultValue={data.policy.title} /></FormField>
          <FormField label="PDF layout"><select name="layout" className={selectStyle} defaultValue={data.policy.layout}>
            <option value="DETAILED">Detailed</option><option value="COMPACT">Compact</option>
          </select></FormField>
          <FormField label="Default release"><select name="mode" className={selectStyle} defaultValue={data.policy.releaseMode}>
            <option value="ON_LOCK">Release when prepared</option><option value="SCHEDULED">Schedule from preparation date</option><option value="MANUAL">Release manually</option>
          </select></FormField>
          <FormField label="Scheduled delay in days"><Input name="delay" type="number" min={0} max={90} required defaultValue={String(data.policy.releaseDelayDays)} /></FormField>
          <label className="flex items-center gap-2 text-sm"><input name="payment" type="checkbox" defaultChecked={data.policy.showPaymentDetails} /> Show masked payment details</label>
          <label className="flex items-center gap-2 text-sm"><input name="protect" type="checkbox" defaultChecked={data.policy.protectPdf} /> Require a password on PDFs</label>
          <label className="flex items-center gap-2 text-sm"><input name="email" type="checkbox" defaultChecked={data.policy.notifyEmail} /> Send email release notices</label>
          <label className="flex items-center gap-2 text-sm"><input name="sms" type="checkbox" defaultChecked={data.policy.notifySms} /> Send SMS release notices</label>
          <div className="sm:col-span-2"><FormField label="Statement footer"><Textarea name="footer" maxLength={300} defaultValue={data.policy.footer ?? ""} /></FormField></div>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Button type="submit" disabled={busy !== null}>Save payslip policy</Button>
            <Button type="button" appearance="secondary" disabled={busy !== null} onClick={async (event) => {
              const form = event.currentTarget.closest("form")
              if (!form?.reportValidity()) return
              const body = policyBody(form, data.policy)
              const file = await run("preview", (token) => postAdminBlob(resource + "/policy/preview", token, body, "payslip-template-preview.pdf"))
              if (file) saveBlob(file.blob, file.filename)
            }}>Download sample preview</Button>
          </div>
        </form> : <>
          {canIssue && <div className="flex flex-wrap items-end gap-2">
            <FormField label="Scheduled release date"><Input value={releaseDate} type="date" onChange={(event) => setReleaseDate(event.target.value)} /></FormField>
            {runId && <>
              <Button appearance="secondary" disabled={busy !== null} onClick={() => void release(`/runs/${runId}/release`, false)}>Release run payslips</Button>
              <Button appearance="secondary" disabled={busy !== null || !releaseDate} onClick={() => void release(`/runs/${runId}/release`, true)}>Schedule run release</Button>
            </>}
          </div>}
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-left text-sm" aria-label="Payslip release register">
              <thead><tr>{["Employee", "Statement", "Release", "Payment", ""].map((heading) => <th className="whitespace-nowrap px-3 py-2" key={heading}>{heading}</th>)}</tr></thead>
              <tbody>{data.items.map((row) => <tr key={row.id} className="border-t">
                <td className="px-3 py-2">{row.employee_name}</td>
                <td className="whitespace-nowrap px-3 py-2">{row.reference} · Issue {row.issuance_revision}</td>
                <td className="whitespace-nowrap px-3 py-2">{row.release_at ? "Released " + formatDateTime(row.release_at) : row.release_on ? "Scheduled " + row.release_on : "Awaiting release"}</td>
                <td className="px-3 py-2">{humanize(row.payment_status)}</td>
                <td className="px-3 py-2"><Button size="small" appearance="secondary" onClick={() => setSelected(row.id)}>View issuance</Button></td>
              </tr>)}</tbody>
            </table>
          </div>
          {!data.items.length && <p className="text-sm text-muted-foreground">No statements match this selection.</p>}
          {before || data.next_before_id ? <div className="flex gap-2">
            <Button appearance="secondary" disabled={!before} onClick={() => { setSelected(null); setCursor((value) => value.slice(0, -1)) }}>Previous</Button>
            <Button appearance="secondary" disabled={!data.next_before_id} onClick={() => { setSelected(null); if (data.next_before_id) setCursor((value) => [...value, data.next_before_id!]) }}>Next</Button>
          </div> : null}
          {statement && <section key={statement.id} className="space-y-3 rounded-md border p-4">
            <h3 className="font-semibold">{statement.reference} · {statement.employee_name}</h3>
            <p className="text-sm">{statement.statement_start && statement.statement_end ? `${statement.statement_start} to ${statement.statement_end}` : statement.period}</p>
            {!statement.release_at && canIssue ? <div className="flex flex-wrap gap-2">
              <Button appearance="secondary" disabled={busy !== null} onClick={() => void release(`/statements/${statement.id}/release`, false)}>Release statement</Button>
              <Button appearance="secondary" disabled={busy !== null || !releaseDate} onClick={() => void release(`/statements/${statement.id}/release`, true)}>Schedule statement release</Button>
            </div> : null}
            {statement.release_at && <div className="space-y-1 text-sm">
              <h4 className="font-medium">Release notice</h4>
              {statement.last_error && <p>{statement.last_error}</p>}
              {!statement.deliveries?.length && <p>{statement.dispatched_at ? "Notice queued" : "No delivery recorded for this issue"}</p>}
              {statement.deliveries?.map((delivery) => <div key={delivery.id} className="flex items-center gap-2">
                <span>{humanize(delivery.channel)} · {humanize(delivery.status)}</span>
                {canIssue && delivery.status === "PERMANENT_FAILURE" && <Button size="small" appearance="secondary" disabled={busy !== null} onClick={async () => {
                  if (await run("retry", (token) => send(token, `/statements/${statement.id}/deliveries/${delivery.id}/retry`, {}))) await query.reload()
                }}>Retry delivery</Button>}
              </div>)}
            </div>}
            {statement.reissues?.map((issue) => <div key={issue.id} className="space-y-2 border-t pt-2 text-sm">
              <p>Reissue {issue.id} · {humanize(issue.decision)}</p><p>{issue.reason}</p>
              {issue.review_evidence && <p>{issue.review_evidence}</p>}
              {canReview && issue.decision === "PENDING" && <div className="flex gap-2">
                <Button size="small" disabled={busy !== null} onClick={() => void decide(statement, issue.id, "APPROVED")}>Approve reissue</Button>
                <Button size="small" appearance="secondary" disabled={busy !== null} onClick={() => void decide(statement, issue.id, "REJECTED")}>Reject reissue</Button>
              </div>}
            </div>)}
            {canIssue && statement.release_at && !statement.reissues?.some((issue) => issue.decision === "PENDING") && <details>
              <summary className="cursor-pointer text-sm font-medium">Prepare reissue</summary>
              <form className="mt-2 grid gap-2 sm:grid-cols-2" onSubmit={(event) => void reissue(event, statement)}>
                <FormField label="Corrected employee name"><Input name="employee" maxLength={150} /></FormField>
                <FormField label="Corrected department"><Input name="department" maxLength={150} /></FormField>
                <FormField label="Corrected branch"><Input name="branch" maxLength={150} /></FormField>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="template" /> Apply current template settings</label>
                <FormField label="Correction evidence" required><Input name="reason" maxLength={300} required /></FormField>
                <div className="self-end"><Button type="submit" disabled={busy !== null}>Submit reissue for review</Button></div>
              </form>
            </details>}
          </section>}
        </>}
      </>}
    </div>
  </AppDrawer>
}
