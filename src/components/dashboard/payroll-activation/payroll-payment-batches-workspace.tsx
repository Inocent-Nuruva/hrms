"use client"

import * as React from "react"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { fluentPrompt } from "@/components/ui/fluent-dialog-service"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ProfileErrorState } from "@/components/dashboard/employee-profile/profile-kit"
import { formatMoney, useSetupAction, useSetupData } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { saveBlob } from "@/lib/contracts-api"
import {
  bankFileFields, payrollPaymentsApi, type BankOutcome, type FundingAccountInput, type PaymentBatch, type PaymentBatchLine,
} from "@/lib/payroll-payments-api"

const selectClass = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
const rowsClass = "grid gap-3 sm:grid-cols-2"
const fields = bankFileFields.slice(0, 9).map((field) => field + "," + field.toLowerCase()).join("\n")
const resultHeaders = "line_reference,kind,paid_on,bank_reference,evidence,amount,original_reference,statement_id,line_number"

export function PayrollPaymentBatchesWorkspace({ periodId, hasLockedRun, canPrepare, canApprove, canRelease, canExport, onChanged, onClose }: {
  periodId: number; canPrepare: boolean; canApprove: boolean; canRelease: boolean
  canExport: boolean; hasLockedRun: boolean
  onChanged: () => void; onClose: () => void
}) {
  const funding = useSetupData((token) => payrollPaymentsApi.funding(token), true, "payroll-funding")
  const payments = useSetupData((token) => payrollPaymentsApi.workspace(token, periodId), hasLockedRun, String(periodId))
  const { busy, run } = useSetupAction()
  const [fundingId, setFundingId] = React.useState("")
  const [reference, setReference] = React.useState("")
  const [selected, setSelected] = React.useState<number[]>([])
  const [formError, setFormError] = React.useState("")
  const [action, setAction] = React.useState<{
    mode: "submit" | "result" | "import"; batch: PaymentBatch; line?: PaymentBatchLine;
  } | null>(null)
  const accounts = funding.data?.accounts ?? []
  const data = payments.data
  const source = accounts.find((account) => String(account.id) === fundingId)
  const selectable = data?.obligations.filter((item) => !item.reserved && item.currency === source?.currency) ?? []

  async function refresh() {
    await Promise.all([funding.reload(), payments.reload()])
    onChanged()
  }

  function getFields(form: HTMLFormElement) {
    const values = new FormData(form)
    return { values, field: (name: string) => String(values.get(name) ?? "").trim() }
  }

  async function createFunding(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError("")
    const form = event.currentTarget
    const { field, values } = getFields(form)
    const columns = field("columns").split(/\r?\n/).filter((item) => item.trim()).map((item) => {
      const [field, label, extra] = item.split(",").map((text) => text.trim())
      return { field: field as typeof bankFileFields[number], label, extra }
    })
    if (columns.some((column) => !bankFileFields.includes(column.field) || !column.label || column.extra !== undefined)) {
      setFormError("Enter one supported field and its bank heading per line.")
      return
    }
    const result = await run("funding", (token) => payrollPaymentsApi.createFunding(token, {
      label: field("label"), bank_code: field("bank_code"), account: field("account"),
      currency: field("currency").toUpperCase(), statement_source: field("statement_source"),
      gl_account_id: Number(field("gl_account_id")), max_batch_amount: field("max_batch_amount"),
      max_line_amount: field("max_line_amount"),
      delimiter: (field("delimiter") === "TAB" ? "\t" : field("delimiter")) as FundingAccountInput["delimiter"],
      include_header: values.has("include_header"),
      columns: columns.map(({ field, label }) => ({ field, label })),
    }))
    if (!result) return
    form.reset()
    await funding.reload()
  }

  async function createBatch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!source || !selected.length) return
    const form = event.currentTarget
    const { field } = getFields(form)
    const result = await run("batch", (token) => payrollPaymentsApi.createBatch(token, periodId, {
      funding_id: source.id, reference: field("reference"), value_date: field("value_date"),
      employee_ids: selected.filter((id) => selectable.some(({ employee_id }) => employee_id === id)),
    }))
    if (!result) return
    form.reset()
    setFundingId("")
    setReference("")
    setSelected([])
    await refresh()
  }

  async function decide(batch: PaymentBatch, decision: "APPROVE" | "RELEASE" | "CANCEL") {
    const release = decision === "RELEASE"
    const cancel = decision === "CANCEL"
    const evidence = await fluentPrompt(
      cancel && batch.status === "RELEASED" ? "Enter evidence confirming that this released file remains unsubmitted." :
        release ? "Enter the Treasury release reference." : "Enter your decision reference or reason.",
      "", { title: release ? "Release bank file" : cancel ? "Cancel payment batch" : "Approve payment instructions" },
    )
    if (!evidence?.trim()) return
    if (await run("decision", (token) => payrollPaymentsApi.decide(token, batch, decision, evidence.trim())))
      await refresh()
  }

  async function saveBankEvidence(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!action) return
    const { field, values } = getFields(event.currentTarget)
    const { batch, mode, line } = action
    if (mode === "import") {
      const file = values.get("results")
      if (!(file instanceof File) || !file.size || file.size > 150000) {
        setFormError("Choose a bank result CSV of up to 150 KB.")
        return
      }
      const result = await run("evidence", async (token) => payrollPaymentsApi.importResults(token, batch.id, await file.text()))
      if (!result) return
    } else {
      const result = await run<{ id?: number; recorded?: number }>("evidence", (token) => {
        if (mode === "submit") return payrollPaymentsApi.submit(token, batch, field("bank_reference"), field("evidence"))
        const kind = field("kind") as BankOutcome["kind"]
        return payrollPaymentsApi.recordResult(token, batch.id, {
          kind, line_reference: line!.line_reference, paid_on: field("paid_on"),
          bank_reference: field("bank_reference"), evidence: field("evidence"),
          amount: field("amount") || undefined, original_reference: field("original_reference") || undefined,
          statement_id: field("statement_id") ? Number(field("statement_id")) : undefined,
          line_number: field("line_number") ? Number(field("line_number")) : undefined,
        })
      })
      if (!result) return
    }
    setFormError("")
    setAction(null)
    await refresh()
  }

  return <AppDrawer open size="lg" title="Salary payment batches" onOpenChange={(open) => { if (!open) onClose() }}
    busy={busy !== null} footer={<Button appearance="secondary" onClick={onClose}>Close</Button>}>
    <div className="space-y-4">
      {funding.error ? <ProfileErrorState message={funding.error} onRetry={() => void funding.reload()} /> : null}
      {payments.error ? <ProfileErrorState message={payments.error} onRetry={() => void payments.reload()} /> : null}
      {formError ? <p role="alert" className="text-sm text-destructive">{formError}</p> : null}
      {canExport && hasLockedRun ? <Button appearance="secondary" disabled={busy !== null} onClick={() => void run("reconciliation", async (token) => {
        const { blob, filename } = await payrollPaymentsApi.downloadReconciliation(token, periodId)
        saveBlob(blob, filename)
      })}>Download payment reconciliation</Button> : null}
      <details className="space-y-3 rounded-lg border p-3">
        <summary className="cursor-pointer font-medium">Funding accounts</summary>
        {accounts.map((account) => <div key={account.id} className="flex flex-wrap items-center gap-2 text-sm">
          <span>{account.label} · {account.masked_account} · {account.currency} · {account.disabled_at ? "Disabled" : account.verified_by ? "Verified" : "Awaiting verification"}</span>
          {canApprove && !account.disabled_at ? <Button appearance="secondary" size="small" disabled={busy !== null}
            onClick={async () => {
              const action = account.verified_by ? "disable" : "verify"
              const evidence = await fluentPrompt(action === "verify"
                ? "Enter the bank account and accepted file format evidence reference." : "Enter a reason for disabling this account.",
              "", { title: action === "verify" ? "Verify funding account" : "Disable funding account" })
              if (evidence?.trim() && await run("verify", (token) => payrollPaymentsApi.decideFunding(token, account.id, action, evidence.trim())))
                await funding.reload()
            }}>{account.verified_by ? "Disable" : "Verify"}</Button> : null}
        </div>)}
        {canPrepare ? <form className={rowsClass} onSubmit={createFunding}>
          <FormField label="Account label" required><Input name="label" maxLength={120} required /></FormField>
          <FormField label="Funding bank code" required><Input name="bank_code" maxLength={30} required /></FormField>
          <FormField label="Funding account number" required><Input name="account" autoComplete="off" maxLength={50} required /></FormField>
          <FormField label="Currency" required><Input name="currency" defaultValue="TZS" minLength={3} maxLength={3} required /></FormField>
          <FormField label="Bank statement account identifier" required><Input name="statement_source" maxLength={120} required /></FormField>
          <FormField label="Cash account in the general ledger" required><select name="gl_account_id" defaultValue="" required className={selectClass}>
            <option value="">Choose a cash account</option>
            {funding.data?.cash_accounts.map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}
          </select></FormField>
          <FormField label="Maximum per batch" required><Input name="max_batch_amount" type="number" min="0.01" step="0.01" required /></FormField>
          <FormField label="Maximum per salary transfer" required><Input name="max_line_amount" type="number" min="0.01" step="0.01" required /></FormField>
          <FormField label="File delimiter"><select name="delimiter" defaultValue="," className={selectClass}>
            <option value=",">Comma</option><option value=";">Semicolon</option><option value="TAB">Tab</option>
          </select></FormField>
          <label className="flex items-center gap-2 text-sm"><input name="include_header" type="checkbox" defaultChecked />Include bank column headings</label>
          <div className="sm:col-span-2">
            <FormField label="Bank file columns" hint={"Enter a field and bank heading per line in the bank's required order. Available fields: " + bankFileFields.join(", ")} required>
              <Textarea name="columns" rows={8} defaultValue={fields} required />
            </FormField>
          </div>
          <Button type="submit" appearance="secondary" disabled={busy !== null}>Submit funding account for verification</Button>
        </form> : null}
      </details>
      {canPrepare && data ? <form className={rowsClass + " rounded-lg border p-3"} onSubmit={createBatch}>
        <FormField label="Verified funding account" required><select value={fundingId} className={selectClass}
          onChange={(event) => { setFundingId(event.target.value); setSelected([]) }} required>
          <option value="">Choose funding account</option>
          {accounts.filter((account) => account.verified_by && !account.disabled_at).map((account) =>
            <option key={account.id} value={account.id}>{account.label} · {account.masked_account} · {account.currency}</option>)}
        </select></FormField>
        <FormField label="Batch reference" required><Input name="reference" value={reference} onChange={(event) => setReference(event.target.value)}
          pattern="[A-Za-z0-9][A-Za-z0-9_-]{0,79}" required maxLength={80} /></FormField>
        <FormField label="Bank value date" required><Input name="value_date" type="date" defaultValue={data.due_on} required /></FormField>
        <fieldset className="space-y-1 sm:col-span-2">
          <legend className="font-medium">Outstanding salaries</legend>
          {source && selectable.length ? <>
            <Button type="button" size="small" appearance="secondary"
              onClick={() => setSelected(selectable.map(({ employee_id }) => employee_id).slice(0, 1000))}>Select available salaries</Button>
            <div className="max-h-52 space-y-1 overflow-auto">
              {selectable.map((item) => <label className="flex items-center gap-2 text-sm" key={item.employee_id}>
                <input type="checkbox" checked={selected.includes(item.employee_id)}
                  onChange={(event) => setSelected(event.target.checked
                    ? [...selected, item.employee_id] : selected.filter((id) => id !== item.employee_id))} />
                {item.name} · {formatMoney(item.outstanding, item.currency)}
              </label>)}
            </div>
          </> : <p className="text-sm text-muted-foreground">{source ? "No unreserved salaries for this funding currency." : "Choose a funding account to see available salaries."}</p>}
        </fieldset>
        <Button type="submit" appearance="primary" disabled={busy !== null || !selected.length || selected.length > 1000}>Prepare payment batch</Button>
      </form> : null}

      {payments.loading && !data ? <p role="status">Loading salary batches…</p> : null}
      {data?.batches.map((batch) => {
        const lines = data.lines.filter((item) => item.batch_id === batch.id)
        const paidLines = lines.filter((line) => line.state === "PAID").length
        const exceptions = lines.filter((line) => line.state === "RETURNED" || line.state === "REJECTED").length
        return <section className="space-y-3 rounded-lg border p-3" key={batch.id}>
          <div><h3 className="font-semibold">{batch.reference}</h3>
            <p className="text-sm">{batch.status.toLowerCase()} · {batch.funding_label} · {formatMoney(batch.total, batch.currency)} · {batch.value_date}</p>
            <p className="text-sm text-muted-foreground">{paidLines} of {batch.line_count} paid · {formatMoney(batch.confirmed_amount, batch.currency)} confirmed · {formatMoney(batch.unconfirmed_amount, batch.currency)} unconfirmed{exceptions ? " · " + exceptions + " require follow-up" : ""}{batch.bank_reference ? " · Bank reference " + batch.bank_reference : ""}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {batch.status === "DRAFT" && canApprove ? <Button size="small" appearance="primary" disabled={busy !== null} onClick={() => void decide(batch, "APPROVE")}>Approve batch</Button> : null}
            {batch.status === "APPROVED" && canRelease ? <Button size="small" appearance="primary" disabled={busy !== null} onClick={() => void decide(batch, "RELEASE")}>Release bank file</Button> : null}
            {canRelease && ["RELEASED", "SUBMITTED"].includes(batch.status) ? <Button size="small" appearance="secondary" disabled={busy !== null}
              onClick={() => void run("download", async (token) => {
                const { blob, filename } = await payrollPaymentsApi.download(token, batch)
                saveBlob(blob, filename)
              })}>Download bank file</Button> : null}
            {canRelease && batch.status === "RELEASED" ? <Button size="small" appearance="secondary" onClick={() => setAction({ mode: "submit", batch })}>Record bank submission</Button> : null}
            {canRelease && batch.status === "SUBMITTED" ? <Button size="small" appearance="secondary" onClick={() => setAction({ mode: "import", batch })}>Import bank outcomes</Button> : null}
            {((canPrepare || canApprove || canRelease) && ["DRAFT", "APPROVED"].includes(batch.status) ||
              canRelease && batch.status === "RELEASED") ? <Button size="small" appearance="secondary" disabled={busy !== null}
                onClick={() => void decide(batch, "CANCEL")}>Cancel batch</Button> : null}
          </div>
          {action?.batch.id === batch.id ? <form key={action.mode + ":" + (action.line?.id ?? "")} onSubmit={saveBankEvidence} className={rowsClass + " rounded-md border p-3"}>
            {action.mode === "import" ? <div className="sm:col-span-2">
              <FormField label="Bank outcomes CSV" hint={resultHeaders} required><Input name="results" type="file" accept=".csv,text/csv" required /></FormField>
            </div> : <>
              <FormField label="Bank reference" required><Input name="bank_reference" required maxLength={160} /></FormField>
              <FormField label="Bank evidence" required><Input name="evidence" required maxLength={300} /></FormField>
              {action.mode === "result" ? <>
                <FormField label="Outcome"><select name="kind" className={selectClass} defaultValue={action.line?.state === "PAID" ? "RETURNED" : "CONFIRMED"}>
                  {["PENDING", "PARTIAL"].includes(action.line?.state ?? "") ? <>
                    <option value="CONFIRMED">Confirmed</option><option value="REJECTED">Rejected by bank</option>
                  </> : null}
                  {Number(action.line?.paid) > 0 ? <option value="RETURNED">Returned</option> : null}
                </select></FormField>
                <FormField label="Bank outcome date" required><Input name="paid_on" type="date" required /></FormField>
                <FormField label="Amount confirmed"><Input name="amount" inputMode="decimal" /></FormField>
                <FormField label="Original payment reference for returns"><Input name="original_reference" maxLength={160} /></FormField>
                <FormField label="Bank statement import ID"><Input name="statement_id" type="number" min="1" /></FormField>
                <FormField label="Statement row number"><Input name="line_number" type="number" min="1" /></FormField>
              </> : null}
            </>}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" appearance="primary" disabled={busy !== null}>Save bank evidence</Button>
              <Button type="button" appearance="secondary" onClick={() => setAction(null)}>Cancel</Button>
            </div>
          </form> : null}
          <details className="text-sm">
            <summary className="cursor-pointer font-medium">Transfers and reconciliation</summary>
            <ul className="mt-2 divide-y">
              {lines.map((line) => <li key={line.id} className="space-y-1 py-2">
                <p>{line.employee_name} · {line.account_mask} · {line.state.toLowerCase()} · {formatMoney(line.paid, batch.currency)} paid of {formatMoney(line.amount, batch.currency)}</p>
                <p className="text-muted-foreground">{line.line_reference}{line.retry_of ? " · Reissued from payment line #" + line.retry_of : ""}</p>
                {data.events.filter((item) => item.line_id === line.id).map((item) => <p key={item.id} className="text-muted-foreground">
                  {item.paid_on} · {item.bank_reference} · {item.kind.toLowerCase()} · Ledger #{item.settlement_id}
                  {item.debit_account ? " · Debit " + item.debit_account + " · Credit " + item.credit_account : ""}
                </p>)}
                {canRelease && batch.status === "SUBMITTED" &&
                  (["PENDING", "PARTIAL"].includes(line.state) || Number(line.paid) > 0) ?
                  <Button size="small" appearance="secondary" onClick={() => setAction({ mode: "result", batch, line })}>Record line outcome</Button> : null}
                {canPrepare && ["REJECTED", "RETURNED"].includes(line.state) &&
                  data.obligations.some((item) => item.employee_id === line.employee_id && !item.reserved) &&
                  accounts.some((account) => account.id === batch.funding_id && account.verified_by && !account.disabled_at) ?
                  <Button size="small" appearance="secondary" onClick={() => {
                    setFundingId(String(batch.funding_id))
                    setReference(batch.reference.slice(0, 65) + "-R" + line.id)
                    setSelected([line.employee_id])
                  }}>Select for retry</Button> : null}
              </li>)}
            </ul>
          </details>
        </section>
      })}
      {data && !data.batches.length ? <p className="text-sm text-muted-foreground">No salary payment batches for this period.</p> : null}
      {!hasLockedRun ? <p className="text-sm text-muted-foreground">Lock payroll to prepare salary payment batches.</p> : null}
    </div>
  </AppDrawer>
}
