"use client"

import { useSearchParams } from "next/navigation"
import { useState } from "react"
import { ProfileErrorState, ProfileNotice } from "@/components/dashboard/employee-profile/profile-kit"
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell"
import { Button } from "@/components/ui/button"
import { fluentPrompt } from "@/components/ui/fluent-dialog-service"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { adminRequest, downloadAdminBlob } from "@/lib/admin-api"
import { saveBlob } from "@/lib/contracts-api"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { useSetupAction, useSetupData } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { api, OpeningLink, route, tanzaniaMoney } from "./opening-common"

const path = `${api}/obligations`
const labels: Record<string, string> = {
  YTD: "Archived payroll YTD", STATUTORY: "Statutory liability", HOLD: "Held wages",
  ARREARS: "Arrears", RECOVERY: "Recovery", GL: "Opening GL",
  STAGED: "Awaiting review", REJECTED: "Rejected", POSTED: "Posted",
}
type Control = { kind: string; currency: string; count: number; amount: string }
type Batch = { id: number; reference: string; cutover_on: string; source_evidence: string; prepared_by: number;
  status: "STAGED" | "POSTED" | "REJECTED"; controls: Control[]; has_historical_ytd: boolean; review_evidence?: string | null }
type Account = { id: number; code: string; name: string; account_type: string }
type Workspace = { membership_id: number; batches: Batch[]; accounts: Account[];
  periods: { id: number; name: string; start_date: string; calendar: string }[] }
type Remittance = { id: number; reference: string; paid_on: string; amount: string; journal_id: number;
  bank_account_id: number; reverses_id: number | null }
type Line = { id: number; employee_no?: string; target_id?: number; remaining?: string; remittances: Remittance[];
  detail: { kind: string; source_reference: string; source_on: string; currency: string; amount: string; due_on?: string;
    scheme_code?: string; account_id?: number; side?: "DEBIT" | "CREDIT" } }
type Detail = { batch: Batch; lines: Line[]; next_after_id: number | null }
type Validation = { issues: string[]; totals: Control[] }

function post<T>(token: string, route: string, body: Record<string, unknown>) {
  return adminRequest<T>(path + route, { token, method: "POST", body })
}

function downloadTemplate() {
  const base = { currency: "TZS", source_on: "2027-06-30" }
  const lines = [
    { ...base, kind: "STATUTORY", source_reference: "PAYE-JUNE", amount: "100.00", scheme_code: "PAYE", due_on: "2027-07-08", account_id: 201, authority_reference: "Fictional accepted schedule" },
    { ...base, kind: "HOLD", source_reference: "HOLD-001", employee_id: 101, amount: "50.00", due_on: "2027-07-12", start_period_id: 301, account_id: 202, authority_reference: "Fictional verified hold" },
    { ...base, kind: "ARREARS", source_reference: "ARREARS-001", employee_id: 101, amount: "25.00", earning_code: "BASIC", component_code: "ARREARS", start_period_id: 301, account_id: 202, authority_reference: "Fictional approved arrears" },
    { ...base, kind: "RECOVERY", source_reference: "RECOVERY-001", employee_id: 101, amount: "10.00", installment: "5.00", start_period_id: 301, category_id: 401, account_id: 203, authority_reference: "Fictional recovery agreement" },
    { ...base, kind: "GL", source_reference: "GL-DEBIT-01", amount: "10.00", side: "DEBIT", account_id: 203 },
    { ...base, kind: "GL", source_reference: "GL-DEBIT-02", amount: "165.00", side: "DEBIT", account_id: 204 },
    { ...base, kind: "GL", source_reference: "GL-CREDIT-01", amount: "100.00", side: "CREDIT", account_id: 201 },
    { ...base, kind: "GL", source_reference: "GL-CREDIT-02", amount: "75.00", side: "CREDIT", account_id: 202 },
  ]
  const controls = [
    { kind: "STATUTORY", currency: "TZS", count: 1, amount: "100.00" },
    { kind: "HOLD", currency: "TZS", count: 1, amount: "50.00" },
    { kind: "ARREARS", currency: "TZS", count: 1, amount: "25.00" },
    { kind: "RECOVERY", currency: "TZS", count: 1, amount: "10.00" },
    { kind: "GL", currency: "TZS", count: 4, amount: "175.00" },
  ]
  const template = { reference: "OPENING-2027-07", cutover_on: "2027-07-01", source_evidence: "Replace with a verified legacy export reference", lines, controls }
  saveBlob(new Blob([JSON.stringify(template, null, 2)], { type: "application/json" }), "payroll-opening-obligations-template.json")
}

export function OpeningObligations() {
  const actor = useDashboardActor()
  const searchParams = useSearchParams()
  const can = (permission: string) => canPerformPermission(actor.companyWidePermissionLabels ?? [], permission)
  const canStage = can("payroll:accounting")
  const canReview = can("payroll:runs-approve") || can("payroll:workflow-manage")
  const canRemit = can("payroll:payments-confirm")
  const permitted = canStage || canReview || canRemit
  const linkedBatch = Number(searchParams?.get("batch"))
  const [selection, setSelection] = useState<number | null>(Number.isInteger(linkedBatch) && linkedBatch > 0 ? linkedBatch : null)
  const [cursors, setCursors] = useState<number[]>([])
  const [upload, setUpload] = useState<{ name: string; body: Record<string, unknown> } | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [validation, setValidation] = useState<Validation | null>(null)
  const [remit, setRemit] = useState<{ line: Line; original?: Remittance } | null>(null)
  const workspace = useSetupData((token) => adminRequest<Workspace>(path, { token }), permitted)
  const cursor = cursors.at(-1)
  const detail = useSetupData((token) => adminRequest<Detail>(`${path}/batches/${selection}${cursor ? `?after_id=${cursor}` : ""}`, { token }), permitted && Boolean(selection), `${selection}:${cursor}`)
  const { busy, run } = useSetupAction()
  const current = detail.data?.batch.id === selection ? detail.data : null

  function selectBatch(id: number) {
    setSelection(id)
    setCursors([])
    setRemit(null)
  }

  async function selectFile(file?: File) {
    setUpload(null)
    setFileError(null)
    setValidation(null)
    if (!file) return
    try {
      const body: unknown = JSON.parse(await file.text())
      if (!body || typeof body !== "object" || !("lines" in body) || !("controls" in body))
        throw new Error("Choose an opening obligations JSON file with lines and control totals.")
      setUpload({ name: file.name, body: body as Record<string, unknown> })
    } catch (cause) {
      setFileError(cause instanceof Error ? cause.message : "The selected file could not be opened.")
    }
  }

  async function validate() {
    if (!upload) return
    const result = await run("validate", (token) => post<Validation>(token, "/validate", upload.body))
    if (result) setValidation(result)
  }

  async function stage() {
    if (!upload || validation?.issues.length !== 0) return
    const result = await run("stage", (token) => post<{ id: number }>(token, "/batches", upload.body))
    if (result) {
      selectBatch(result.id)
      await workspace.reload()
    }
  }

  async function decide(batch: Batch, decision: "POST" | "REJECT") {
    const evidence = await fluentPrompt("Enter the evidence for your independent review.", "", {
      title: decision === "POST" ? "Approve and post opening obligations" : "Reject opening obligations",
    })
    if (evidence?.trim() && await run("review", (token) => post(token, `/batches/${batch.id}/decision`, { decision, evidence: evidence.trim() }))) {
      await Promise.all([workspace.reload(), detail.reload()])
    }
  }

  async function recordRemittance(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!remit) return
    const form = new FormData(event.currentTarget)
    if (await run("remit", (token) => post(token, `/liabilities/${remit.line.id}/remittances`, {
      reference: String(form.get("reference")).trim(), paid_on: String(form.get("paid_on")), evidence: String(form.get("evidence")).trim(),
      amount: remit.original?.amount ?? String(form.get("amount")), bank_account_id: remit.original?.bank_account_id ?? Number(form.get("bank_account_id")),
      ...(remit.original && { reverses_id: remit.original.id }),
    }))) {
      setRemit(null)
      await detail.reload()
    }
  }

  return <PageShell>
    <PageShellHeader title="Opening obligations" description="Review and post unpaid statutory balances, held wages, arrears, recoveries, and opening journals." />
    <PageShellBody className="space-y-5">
      <OpeningLink href={route}>Payroll opening balances</OpeningLink>
      {actor.ready && !permitted && <ProfileNotice tone="info">Company-wide payroll accounting, review, or payments permission is required.</ProfileNotice>}
      {workspace.error && <ProfileErrorState message={workspace.error} onRetry={() => void workspace.reload()} />}
      {workspace.loading && !workspace.data && <p role="status">Loading opening obligations…</p>}
      {canStage && <section className="space-y-4 rounded-lg border bg-card p-4" aria-labelledby="obligations-upload">
        <h2 id="obligations-upload" className="text-base font-semibold">Source file</h2>
        <p className="text-sm text-muted-foreground">Replace the fictional values and IDs with approved company records. Enter independent counts and amounts for each balance type and currency.</p>
        <div className="flex flex-wrap items-end gap-3">
          <Button variant="outline" onClick={downloadTemplate}>Download JSON template</Button>
          <FormField label="Opening obligations JSON file" htmlFor="obligations-file">
            <Input id="obligations-file" type="file" accept=".json,application/json" onChange={(event) => void selectFile(event.target.files?.[0])} disabled={Boolean(busy)} />
          </FormField>
          <Button variant="outline" disabled={!upload || Boolean(busy)} onClick={() => void validate()}>Validate file</Button>
          <Button disabled={!upload || validation?.issues.length !== 0 || Boolean(busy)} onClick={() => void stage()}>Send for review</Button>
        </div>
        {fileError && <ProfileErrorState message={fileError} />}
        {validation && <div role="status" className="space-y-2">
          {validation.issues.length ? <><p className="font-medium">Resolve these validation issues</p><ul className="list-disc space-y-1 pl-5 text-sm">{validation.issues.map((issue, i) => <li key={`${i}:${issue}`}>{issue}</li>)}</ul></>
            : <p className="text-sm font-medium">{upload?.name} matches the control totals.</p>}
          <ControlTable controls={validation.totals} />
        </div>}
        <details className="max-w-3xl text-sm">
          <summary className="cursor-pointer font-medium">Company period and GL account IDs</summary>
          <div className="mt-2 grid gap-3 md:grid-cols-2">
            <ul className="max-h-48 overflow-auto">{workspace.data?.periods.map((period) => <li key={period.id}>{period.id} · {period.calendar} · {period.name}</li>)}</ul>
            <ul className="max-h-48 overflow-auto">{workspace.data?.accounts.map((account) => <li key={account.id}>{account.id} · {account.code} · {account.name}</li>)}</ul>
          </div>
        </details>
      </section>}
      {workspace.data && <section className="space-y-3 rounded-lg border bg-card p-4" aria-labelledby="obligations-batches">
        <h2 id="obligations-batches" className="text-base font-semibold">Opening obligation batches</h2>
        {workspace.data.batches.length === 0 && <p className="text-sm text-muted-foreground">No batches have been submitted.</p>}
        <div className="flex flex-wrap gap-2">{workspace.data.batches.map((batch) =>
          <Button key={batch.id} aria-pressed={batch.id === selection} variant={batch.id === selection ? "default" : "outline"} onClick={() => selectBatch(batch.id)}>
            {batch.reference} · {labels[batch.status]}
          </Button>)}</div>
      </section>}
      {detail.error && selection && <ProfileErrorState message={detail.error} onRetry={() => void detail.reload()} />}
      {current && <section className="space-y-4 rounded-lg border bg-card p-4" aria-labelledby="obligations-detail">
        <header className="space-y-1">
          <h2 id="obligations-detail" className="text-lg font-semibold">{current.batch.reference}</h2>
          <p className="text-sm text-muted-foreground">{labels[current.batch.status]} · First live date {current.batch.cutover_on}</p>
          <p className="break-words text-sm">{current.batch.source_evidence}</p>
          {current.batch.review_evidence && <p className="break-words text-sm text-muted-foreground">{current.batch.review_evidence}</p>}
        </header>
        <ControlTable controls={current.batch.controls} />
        <Button variant="outline" disabled={Boolean(busy)} onClick={() => void run("export", async (token) => {
          const id = current.batch.id
          const { blob, filename } = await downloadAdminBlob(`${path}/batches/${id}/evidence`, token, `payroll-opening-obligations-${id}.json`)
          saveBlob(blob, filename)
          return true
        })}>Download reconciliation evidence</Button>
        {canReview && current.batch.status === "STAGED" && current.batch.prepared_by !== workspace.data?.membership_id &&
          <div className="flex flex-wrap gap-2">
            {current.batch.has_historical_ytd ? <ProfileNotice tone="info">This draft includes historical payroll YTD. Reject the draft, then submit YTD through the Excel import and upload a separate obligations file.</ProfileNotice>
              : <Button disabled={Boolean(busy)} onClick={() => void decide(current.batch, "POST")}>Approve and post</Button>}
            <Button variant="outline" disabled={Boolean(busy)} onClick={() => void decide(current.batch, "REJECT")}>Reject batch</Button>
          </div>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[46rem] text-left text-sm" aria-label="Opening obligation lines">
            <thead className="border-b text-muted-foreground"><tr><th className="py-2 pr-3">Source</th><th>Balance</th><th className="text-right">Opening</th><th className="text-right">Remaining</th><th className="ps-2">Posted record</th><th>Actions</th></tr></thead>
            <tbody>{current.lines.map((line) => <tr key={line.id} className="border-b align-top">
              <td className="py-2 pr-3 font-medium">{line.detail.source_reference}<div className="text-xs text-muted-foreground">{line.detail.source_on}{line.employee_no ? ` · ${line.employee_no}` : ""}</div></td>
              <td className="py-2 pr-2">{labels[line.detail.kind]}{line.detail.scheme_code && ` · ${line.detail.scheme_code}`}{line.detail.side && ` · ${line.detail.side.toLowerCase()}`}
                {line.detail.due_on && <div className="text-xs text-muted-foreground">Due {line.detail.due_on}</div>}
              </td>
              <td className="whitespace-nowrap py-2 text-right tabular-nums">{tanzaniaMoney(line.detail.amount, line.detail.currency)}</td>
              <td className="whitespace-nowrap py-2 text-right tabular-nums">{tanzaniaMoney(line.remaining, line.detail.currency)}</td>
              <td className="p-2">{line.target_id ? `#${line.target_id}` : "—"}</td>
              <td className="py-2">{canRemit && current.batch.status === "POSTED" && line.detail.kind === "STATUTORY" && <div className="flex flex-col items-start gap-1">
                {Number(line.remaining) > 0 && <Button variant="outline" size="sm" onClick={() => setRemit({ line })}>Record remittance</Button>}
                {line.remittances.map((receipt) => <div key={receipt.id} className="flex flex-wrap items-center gap-2 text-xs">
                  <span>{receipt.reference} · GL #{receipt.journal_id}</span>
                  {!receipt.reverses_id && !line.remittances.some((entry) => entry.reverses_id === receipt.id) &&
                    <Button variant="ghost" size="sm" onClick={() => setRemit({ line, original: receipt })}>Reverse</Button>}
                </div>)}
              </div>}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className="flex gap-2">
          {cursors.length > 0 && <Button variant="outline" onClick={() => setCursors((values) => values.slice(0, -1))}>Previous rows</Button>}
          {current.next_after_id && <Button variant="outline" onClick={() => setCursors((values) => [...values, current.next_after_id!])}>Next rows</Button>}
        </div>
        {remit && <form key={`${remit.line.id}:${remit.original?.id ?? 0}`} onSubmit={(event) => void recordRemittance(event)}
          className="grid gap-3 rounded-md border bg-muted/30 p-3 md:grid-cols-2">
          <h3 className="font-medium md:col-span-2">{remit.original ? "Reverse remittance" : "Record statutory remittance"} · {remit.line.detail.source_reference}</h3>
          <FormField label="Bank reference" htmlFor="remit-reference"><Input id="remit-reference" name="reference" maxLength={100} required /></FormField>
          <FormField label="Verified payment date" htmlFor="remit-date"><Input id="remit-date" name="paid_on" type="date" required /></FormField>
          <FormField label="Amount" htmlFor="remit-amount"><Input id="remit-amount" name="amount" inputMode="decimal" defaultValue={remit.original?.amount ?? remit.line.remaining} readOnly={Boolean(remit.original)} required /></FormField>
          {!remit.original && <FormField label="Bank or cash account" htmlFor="remit-bank"><select name="bank_account_id" id="remit-bank" required className="h-9 w-full rounded-md border border-input bg-background px-2">
            <option value="">Select an account</option>{workspace.data?.accounts.filter((account) => ["ASSET", "BANK"].includes(account.account_type)).map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}
          </select></FormField>}
          <FormField label="Payment evidence" htmlFor="remit-evidence"><Input id="remit-evidence" name="evidence" maxLength={500} required /></FormField>
          <div className="flex items-end gap-2"><Button type="submit" disabled={Boolean(busy)}>{remit.original ? "Post reversal" : "Post payment"}</Button>
            <Button type="button" variant="outline" onClick={() => setRemit(null)}>Cancel</Button></div>
        </form>}
      </section>}
    </PageShellBody>
  </PageShell>
}

function ControlTable({ controls }: { controls: Control[] }) {
  return <div className="overflow-x-auto"><table className="w-full text-left text-sm" aria-label="Source control totals">
    <thead className="border-b text-muted-foreground"><tr><th className="py-2">Balance type</th><th>Currency</th><th className="text-right">Rows</th><th className="text-right">Control amount</th></tr></thead>
    <tbody>{controls.map((control) => <tr key={`${control.kind}:${control.currency}`} className="border-b">
      <td className="py-2">{labels[control.kind]}</td><td>{control.currency}</td><td className="text-right tabular-nums">{control.count}</td><td className="text-right tabular-nums">{tanzaniaMoney(control.amount, control.currency)}</td>
    </tr>)}</tbody>
  </table></div>
}
