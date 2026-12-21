"use client"

import * as React from "react"
import { ProfileErrorState } from "@/components/dashboard/employee-profile/profile-kit"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { fluentPrompt } from "@/components/ui/fluent-dialog-service"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { saveBlob } from "@/lib/contracts-api"
import { payrollLedgerApi, type LedgerDraftInput, type LedgerJournal, type LedgerLine, type LedgerPending } from "@/lib/payroll-ledger-api"
import { formatMoney, humanize, useSetupAction, useSetupData } from "./payroll-setup-kit"

const selectClasses = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
const columns = "grid gap-3 sm:grid-cols-2"
const cell = "whitespace-nowrap px-2 py-2 text-left"
const emptyLine = (): LedgerLine => ({ account_id: 0, debit: "0.00", credit: "0.00", cost_centre: "" })

function fields(form: HTMLFormElement) {
  const values = new FormData(form)
  return (name: string) => String(values.get(name) ?? "").trim()
}

function parseMapping(input: string) {
  const items = input.split(/\r?\n/).filter((line) => line.trim()).map((line) =>
    line.split("=").map((item) => item.trim()))
  if (items.some((item) => item.length !== 2 || item.some((value) => !value))) return null
  return Object.fromEntries(items)
}

export function PayrollLedgerWorkspace({ canWrite, canReview, onClose }: {
  canWrite: boolean; canReview: boolean; onClose: () => void;
}) {
  const [month, setMonth] = React.useState("")
  const [view, setView] = React.useState<"ledger" | "adjustments" | "erp">("ledger")
  const [journal, setJournal] = React.useState<(LedgerJournal & { lines: LedgerLine[] }) | null>(null)
  const [source, setSource] = React.useState<LedgerPending | null>(null)
  const [reversal, setReversal] = React.useState<LedgerJournal | null>(null)
  const [lines, setLines] = React.useState<LedgerLine[]>([emptyLine(), emptyLine()])
  const [message, setMessage] = React.useState("")
  const [formError, setFormError] = React.useState("")
  const dataQuery = useSetupData((token) => payrollLedgerApi.workspace(token, month || undefined), true, month)
  const { busy, run } = useSetupAction()
  const data = dataQuery.data
  const period = data?.periods.find((item) => item.month_start === data.month)
  const usesReversalLines = Boolean(reversal || source?.reverses_journal_id)

  async function openPeriod(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const month = fields(event.currentTarget)("month") + "-01"
    const result = await run("open-period", (token) => payrollLedgerApi.open(token, month))
    if (result) {
      setMonth(month)
      await dataQuery.reload()
    }
  }

  async function closePeriod() {
    if (!period) return
    const evidence = await fluentPrompt("Enter the payroll, liability and cash reconciliation reference for this month.", "", { title: "Close accounting period" })
    if (evidence?.trim() && await run("close", (token) => payrollLedgerApi.close(token, period.month_start, evidence.trim())))
      await dataQuery.reload()
  }

  async function sync() {
    const result = await run("sync", (token) => payrollLedgerApi.sync(token))
    if (!result) return
    setMessage("Posted " + result.posted + " payroll journals.")
    await dataQuery.reload()
  }

  async function saveDraft(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const get = fields(form)
    const result = await run("draft", (token) => payrollLedgerApi.draft(token, {
      reference: get("reference"), evidence: get("evidence"), description: get("description"),
      kind: reversal ? "REVERSAL" : source ? "SOURCE" : get("kind") as LedgerDraftInput["kind"],
      posting_on: get("date"), currency: reversal?.currency ?? source?.currency ?? get("currency").toUpperCase(),
      ...(source && { linked_kind: source.source_kind, linked_key: source.source_key }),
      ...(reversal && { reverses_id: reversal.id }),
      ...(!usesReversalLines && { lines: lines.map((item) => ({
        ...item, cost_centre: item.cost_centre?.trim() || undefined, memo: item.memo?.trim() || undefined,
      })) }),
    }))
    if (!result) return
    form.reset()
    setSource(null)
    setReversal(null)
    setLines([emptyLine(), emptyLine()])
    await dataQuery.reload()
  }

  function updateLine(index: number, values: Partial<LedgerLine>) {
    setLines((previous) => previous.map((line, position) => index === position ? { ...line, ...values } : line))
  }

  async function saveDestination(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError("")
    const form = event.currentTarget
    const get = fields(form)
    const account_map = parseMapping(get("accounts"))
    const cost_centre_map = parseMapping(get("costCentres"))
    if (!account_map || !cost_centre_map) {
      setFormError("Enter one local code and external code separated by = on each line.")
      return
    }
    const result = await run("destination", (token) => payrollLedgerApi.destination(token, {
      code: get("code").toUpperCase(), label: get("label"), account_map, cost_centre_map,
    }))
    if (!result) return
    form.reset()
    await dataQuery.reload()
  }

  async function queueExport(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const get = fields(event.currentTarget)
    if (await run("queue", (token) => payrollLedgerApi.queue(token, Number(get("destination")), Number(get("journal")))))
      await dataQuery.reload()
  }

  async function deliveryOutcome(id: number, status: "ACKNOWLEDGED" | "FAILED") {
    const evidence = await fluentPrompt("Enter the ERP response reference or error details.", "", { title: "Record ERP outcome" })
    if (!evidence?.trim()) return
    const reference = status === "ACKNOWLEDGED" ?
      await fluentPrompt("Enter the ERP journal number.", "", { title: "ERP journal reference" }) : undefined
    if (status === "ACKNOWLEDGED" && !reference?.trim()) return
    if (await run("outcome", (token) => payrollLedgerApi.outcome(token, id, status, evidence.trim(), reference?.trim())))
      await dataQuery.reload()
  }

  return <AppDrawer open size="lg" title="Payroll accounting ledger"
    onOpenChange={(open) => { if (!open) onClose() }} footer={<Button appearance="secondary" onClick={onClose}>Close</Button>}>
    <div className="space-y-4">
      {dataQuery.error ? <ProfileErrorState message={dataQuery.error} onRetry={() => void dataQuery.reload()} /> : null}
      {dataQuery.loading && !data ? <p role="status">Loading payroll accounting…</p> : null}
      {message ? <p role="status" className="text-sm">{message}</p> : null}
      {formError ? <p role="alert" className="text-sm text-destructive">{formError}</p> : null}
      {data ? <>
        <div className="flex flex-wrap items-end gap-2">
          <FormField label="Accounting period">
            <select className={selectClasses} value={period?.month_start ?? ""} onChange={(event) => { setMonth(event.target.value); setJournal(null) }}>
              {data.periods.length === 0 ? <option value="">Choose an open period</option> : null}
              {data.periods.map((item) => <option key={item.month_start} value={item.month_start}>
                {item.month_start.slice(0, 7)} · {item.closed_at ? "Closed" : "Open"}
              </option>)}
            </select>
          </FormField>
          {canWrite ? <form onSubmit={openPeriod} className="flex items-end gap-2">
            <FormField label={data.starts_on ? "Open accounting month" : "First accounting month"} required>
              <Input name="month" type="month" required defaultValue={data.month.slice(0, 7)} />
            </FormField>
            <Button type="submit" appearance="secondary" disabled={busy !== null}>Open period</Button>
          </form> : null}
          {canWrite && period ? <Button appearance="secondary" onClick={() => void sync()} disabled={busy !== null}>Sync payroll postings</Button> : null}
          {canReview && period && !period.closed_at ? <Button appearance="secondary" onClick={() => void closePeriod()} disabled={busy !== null}>Close accounting period</Button> : null}
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Accounting views">
          {([["ledger", "Ledger and balances"], ["adjustments", "Review and adjustments"], ["erp", "ERP export"]] as const).map(([key, label]) =>
            <Button key={key} appearance={key === view ? "primary" : "secondary"} onClick={() => setView(key)}>{label}</Button>)}
        </div>
        {view === "ledger" ? <>
          <section className="space-y-2 rounded-md border p-3">
            <h3 className="font-semibold">Trial balance</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm" aria-label="Payroll trial balance">
                <thead><tr>{["Account", "Currency", "Opening", "Debits", "Credits", "Closing"].map((label) => <th key={label} className={cell}>{label}</th>)}</tr></thead>
                <tbody>{data.balances.map((row) => <tr key={row.account_id + ":" + row.currency} className="border-t">
                  <th scope="row" className={cell}>{row.code} · {row.name}</th><td className={cell}>{row.currency}</td>
                  {[row.opening, row.debit, row.credit, row.closing].map((amount, index) => <td key={index} className={cell}>{formatMoney(amount, row.currency)}</td>)}
                </tr>)}</tbody>
              </table>
            </div>
            {data.balances.length === 0 ? <p className="text-sm text-muted-foreground">No journals have been posted in this ledger period.</p> : null}
            {data.balances.length > 0 && canWrite ? <Button appearance="secondary" size="small" onClick={() => {
              const headings = ["Account", "Name", "Type", "Currency", "Opening", "Debits", "Credits", "Closing"]
              const values = [headings, ...data.balances.map((row) => [row.code, row.name, row.account_type, row.currency, row.opening, row.debit, row.credit, row.closing])]
              const escape = (item: string) => '"' + (/^\s*[=@+]/.test(item) || /^\s*-[^\d]/.test(item) ? "'" : "") + item.replaceAll('"', '""') + '"'
              saveBlob(new Blob([values.map((row) => row.map(escape).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }),
                "payroll-trial-balance-" + data.month.slice(0, 7) + ".csv")
            }}>Download trial balance</Button> : null}
          </section>
          <section className="space-y-2">
            <h3 className="font-semibold">Posted journals</h3>
            {data.journals.map((row) => <div className="flex flex-wrap items-center justify-between gap-2 border-b py-2 text-sm" key={row.id}>
              <p><span className="font-medium">{row.reference}</span> · {row.description} · {row.posting_on} · {formatMoney(row.total, row.currency)}</p>
              <Button size="small" appearance="secondary" disabled={busy !== null} onClick={async () => {
                const detail = await run("journal", (token) => payrollLedgerApi.journal(token, row.id))
                if (detail) setJournal(detail)
              }}>View journal</Button>
            </div>)}
            {journal ? <section className="space-y-2 rounded-md border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-semibold">{journal.reference} · Journal #{journal.id}</h4>
                <Button appearance="secondary" size="small" onClick={() => setJournal(null)}>Close journal</Button>
              </div>
              <ul className="space-y-1 text-sm">
                {journal.lines.map((line, i) => <li key={i}>
                  {line.account_code} · {line.account_name} · {Number(line.debit) ? "Debit " + formatMoney(line.debit, journal.currency)
                    : "Credit " + formatMoney(line.credit, journal.currency)}
                  {line.cost_centre ? " · " + line.cost_centre : ""}{line.memo ? " · " + line.memo : ""}
                </li>)}
              </ul>
              {journal.evidence ? <p className="text-sm">Evidence {journal.evidence}</p> : null}
              {canWrite && ["MANUAL", "OPENING"].includes(journal.source_kind) ? <Button appearance="secondary" size="small" onClick={() => {
                setSource(null); setReversal(journal); setView("adjustments")
              }}>Prepare reversal</Button> : null}
            </section> : null}
          </section>
        </> : null}
        {view === "adjustments" ? <>
          <section className="space-y-2">
            <h3 className="font-semibold">Payroll sources awaiting posting</h3>
            {data.pending.map((item) => <div className="flex flex-wrap items-center justify-between gap-2 border-b py-2 text-sm" key={item.source_kind + item.source_key + item.currency}>
              <div>{item.reference} · {item.source_on} · {item.description}
                <p className="text-muted-foreground">{item.reason}</p>
                {item.amount ? <p>Verified cash amount {formatMoney(item.amount, item.currency)}</p> : null}
                {item.employee_delta || item.employer_delta ?
                  <p>Employee difference {formatMoney(item.employee_delta ?? "0", item.currency)} · Employer difference {formatMoney(item.employer_delta ?? "0", item.currency)}</p> : null}
              </div>
              {canWrite ? <Button appearance="secondary" size="small" onClick={() => {
                setReversal(null); setSource(item); setLines([emptyLine(), emptyLine()])
              }}>Prepare linked journal</Button> : null}
            </div>)}
            {!data.pending.length ? <p className="text-sm text-muted-foreground">There are no payroll sources awaiting posting for this period.</p> : null}
          </section>
          {canWrite && (period || data.starts_on) ? <form key={source?.source_key ?? reversal?.id ?? "draft"} className={columns + " rounded-lg border p-3"} onSubmit={saveDraft}>
            {source || reversal ? <p className="sm:col-span-2">{source ? "Linked source " + source.reference : "Reverse journal " + reversal?.reference}</p> :
              <FormField label="Journal type"><select name="kind" className={selectClasses}><option value="ADJUSTMENT">Manual adjustment</option><option value="OPENING">Opening balance</option></select></FormField>}
            <FormField label="Journal reference" required><Input name="reference" maxLength={120} required /></FormField>
            <FormField label="Posting date" required><Input name="date" type="date" defaultValue={source && source.source_on > data.month ? source.source_on : data.month} required /></FormField>
            {!source && !reversal ? <FormField label="Currency" required><Input name="currency" defaultValue="TZS" maxLength={3} required /></FormField> : null}
            <FormField label="Description" required><Input name="description" defaultValue={source?.description} maxLength={300} required /></FormField>
            <FormField label="Evidence reference" required><Input name="evidence" maxLength={300} required /></FormField>
            {source?.reverses_journal_id ? <p className="text-sm sm:col-span-2">Lines reverse journal #{source.reverses_journal_id}.</p> : null}
            {!usesReversalLines ? <div className="space-y-2 sm:col-span-2">
              {lines.map((line, index) => <fieldset key={index} className={columns + " rounded-md border p-2"}>
                <legend className="text-sm">Journal line {index + 1}</legend>
                <FormField label="GL account" required><select className={selectClasses} value={line.account_id || ""} required
                  onChange={(event) => updateLine(index, { account_id: Number(event.target.value) })}>
                  <option value="">Choose account</option>
                  {data.accounts.filter((account) => account.status === "ACTIVE" || source).map((account) =>
                    <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}
                </select></FormField>
                <FormField label="Cost centre"><Input value={line.cost_centre ?? ""} onChange={(event) => updateLine(index, { cost_centre: event.target.value })} maxLength={120} /></FormField>
                <FormField label="Debit"><Input inputMode="decimal" value={line.debit} onChange={(event) => updateLine(index, { debit: event.target.value })} /></FormField>
                <FormField label="Credit"><Input inputMode="decimal" value={line.credit} onChange={(event) => updateLine(index, { credit: event.target.value })} /></FormField>
                {lines.length > 2 ? <Button size="small" type="button" appearance="secondary" onClick={() => setLines(lines.filter((_, position) => index !== position))}>Remove line</Button> : null}
              </fieldset>)}
              <Button type="button" appearance="secondary" onClick={() => setLines([...lines, emptyLine()])}>Add journal line</Button>
            </div> : null}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" appearance="primary" disabled={busy !== null}>Submit journal for review</Button>
              {source || reversal ? <Button type="button" appearance="secondary" onClick={() => { setSource(null); setReversal(null) }}>Cancel linked journal</Button> : null}
            </div>
          </form> : null}
          <section className="space-y-2">
            <h3 className="font-semibold">Journal review register</h3>
            {data.drafts.map((draft) => <div key={draft.id} className="space-y-1 border-b py-2 text-sm">
              <p className="font-medium">{draft.reference} · {humanize(draft.state)} · {draft.posting_on}</p>
              <p>{draft.description} · Evidence {draft.evidence}</p>
              <ul className="space-y-1 text-muted-foreground">
                {draft.lines.map((line, i) => <li key={i}>{data.accounts.find(({ id }) => line.account_id === id)?.code ?? line.account_id} ·
                  Debit {formatMoney(line.debit, draft.currency)} · Credit {formatMoney(line.credit, draft.currency)}</li>)}
              </ul>
              {canReview && draft.state === "SUBMITTED" ? <div className="flex flex-wrap gap-2">
                {(["POST", "REJECT"] as const).map((action) => <Button key={action} size="small" appearance={action === "POST" ? "primary" : "secondary"}
                  disabled={busy !== null} onClick={async () => {
                    const evidence = await fluentPrompt("Enter the review reference or reason.", "", { title: action === "POST" ? "Post journal" : "Reject journal" })
                    if (evidence?.trim() && await run("decision", (token) => payrollLedgerApi.decide(token, draft, action, evidence.trim())))
                      await dataQuery.reload()
                  }}>{action === "POST" ? "Post journal" : "Reject journal"}</Button>)}
              </div> : null}
            </div>)}
          </section>
        </> : null}
        {view === "erp" ? <section className="space-y-3">
          <h3 className="font-semibold">External ERP destinations</h3>
          {data.destinations.map((destination) => <p className="text-sm" key={destination.id}>
            {destination.code} · {destination.label} · {Object.keys(destination.account_map).length} account mappings
          </p>)}
          {canWrite && data.starts_on ? <>
            <form className={columns + " rounded-md border p-3"} onSubmit={saveDestination}>
              <FormField label="Destination code" required><Input name="code" maxLength={40} required /></FormField>
              <FormField label="Destination name" required><Input name="label" maxLength={120} required /></FormField>
              <FormField label="Account map" hint="One HRMS account=ERP account per line." required><Textarea name="accounts" rows={4} required /></FormField>
              <FormField label="Cost centre map" hint="One HRMS centre=ERP centre per line."><Textarea name="costCentres" rows={4} /></FormField>
              <Button type="submit" appearance="secondary" disabled={busy !== null}>Save ERP mappings</Button>
            </form>
            {data.destinations.length && data.journals.length ? <form onSubmit={queueExport} className={columns}>
              <FormField label="ERP destination" required><select name="destination" className={selectClasses} required>
                <option value="">Choose destination</option>{data.destinations.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select></FormField>
              <FormField label="Posted journal" required><select name="journal" className={selectClasses} required>
                <option value="">Choose journal</option>{data.journals.map((item) => <option key={item.id} value={item.id}>{item.reference} · #{item.id}</option>)}
              </select></FormField>
              <Button type="submit" appearance="secondary" disabled={busy !== null}>Queue journal export</Button>
            </form> : null}
          </> : null}
          {data.deliveries.map((item) => <div key={item.id} className="space-y-2 border-b py-2 text-sm">
            <p>Journal #{item.journal_id} · {humanize(item.status)} · {item.attempts} attempts{item.external_reference ? " · " + item.external_reference : ""}</p>
            {item.delivery_note ? <p>{item.delivery_note}</p> : null}
            {canWrite ? <div className="flex flex-wrap gap-2">
              {(["csv", "json"] as const).map((format) => <Button key={format} size="small" appearance="secondary"
                disabled={busy !== null} onClick={async () => {
                  await run("erp-download", async (token) => {
                    const { blob, filename } = await payrollLedgerApi.export(token, item.id, format)
                    saveBlob(blob, filename)
                  })
                  await dataQuery.reload()
                }}>Download {format.toUpperCase()}</Button>)}
              {item.status === "EXPORTED" ? <>
                <Button size="small" appearance="secondary" onClick={() => void deliveryOutcome(item.id, "ACKNOWLEDGED")}>Record ERP acknowledgement</Button>
                <Button size="small" appearance="secondary" onClick={() => void deliveryOutcome(item.id, "FAILED")}>Record export failure</Button>
              </> : null}
            </div> : null}
          </div>)}
        </section> : null}
      </> : null}
    </div>
  </AppDrawer>
}
