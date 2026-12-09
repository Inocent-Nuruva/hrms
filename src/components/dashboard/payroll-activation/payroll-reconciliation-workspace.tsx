"use client"

import * as React from "react"
import Decimal from "decimal.js"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/ui/form-field"
import { FluentSelect } from "@/components/ui/fluent-select"
import { Input } from "@/components/ui/input"
import { ProfileErrorState } from "@/components/dashboard/employee-profile/profile-kit"
import { formatDate, formatMoney, useSetupAction, useSetupData } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { payrollRunApi, type PayrollReconciliation, type SettlementBalance, type SettlementEntry } from "@/lib/payroll-run-api"

type StatementLine = PayrollReconciliation["statements"][number]["rows"][number]

const labels = { PENDING: "Pending", PAID: "Verified", PARTIAL: "Partially paid", FAILED: "Failed", NOT_DUE: "No payment due" }
const cell = "py-2 pr-3 align-top"

export function PayrollReconciliationWorkspace({ periodId, canRemit, onClose, onChanged }: {
  periodId: number; canRemit: boolean; onClose: () => void; onChanged: () => void
}) {
  const query = useSetupData((token) => payrollRunApi.reconciliation(token, periodId), true, String(periodId))
  const { busy, run } = useSetupAction()
  const [view, setView] = React.useState("salary")
  const [search, setSearch] = React.useState("")
  const [page, setPage] = React.useState(0)
  const [source, setSource] = React.useState("")
  const [file, setFile] = React.useState<File | null>(null)
  const [balance, setBalance] = React.useState<SettlementBalance | null>(null)
  const [match, setMatch] = React.useState<{ statementId: number; line: StatementLine } | null>(null)
  const [target, setTarget] = React.useState("")
  const all = query.data?.balances ?? []
  const matching = all.filter((item) => Boolean(item.employeeId) === (view === "salary"))
    .filter((item) => `${item.label} ${item.target} ${labels[item.status]}`.toLowerCase().includes(search.trim().toLowerCase()))
  const statementRows = (query.data?.statements ?? []).flatMap((statement) =>
    statement.rows.filter((line) => `${line.reference} ${line.payrollNumber} ${statement.source}`.toLowerCase()
      .includes(search.trim().toLowerCase())).map((line) => ({ statement, line })))
  const totalRows = view === "bank" ? statementRows.length : matching.length
  const pageSize = 50
  const currentPage = Math.min(page, Math.max(0, Math.ceil(totalRows / pageSize) - 1))
  const slice = <T,>(items: T[]) => items.slice(currentPage * pageSize, (currentPage + 1) * pageSize)
  const refresh = () => { void query.reload(); onChanged() }
  const upload = async () => {
    if (!file) return
    if (await run("statement", async (token) => payrollRunApi.importStatement(token, periodId, {
      source: source.trim(), file_name: file.name, csv: await file.text(),
    }), { success: "Statement processed" })) { setFile(null); refresh() }
  }
  const acceptMatch = async () => {
    if (!match || !target) return
    if (await run("match", (token) => payrollRunApi.recordSettlement(token, periodId, {
      target, currency: match.line.currency, kind: "SETTLEMENT",
      statement_id: match.statementId, line_number: match.line.lineNumber,
    }), { success: "Statement transaction allocated" })) { setMatch(null); refresh() }
  }
  const eligible = match ? all.filter((item) => (canRemit || item.employeeId) && item.currency === match.line.currency &&
    new Decimal(item.outstanding).gte(match.line.amount)) : []
  return (
    <AppDrawer open onOpenChange={(open) => { if (!open) onClose() }} size="lg"
      title="Payroll reconciliation" footer={<Button appearance="secondary" onClick={onClose}>Close</Button>}>
      <div className="space-y-4">
        {query.error ? <ProfileErrorState message={query.error} onRetry={() => void query.reload()} /> : null}
        <div className="flex flex-wrap gap-2" aria-label="Reconciliation views">
          {[["salary", "Salaries"], ["statutory", "Statutory remittances"], ["bank", "Bank statements"]].map(([key, label]) =>
            <Button key={key} appearance={key === view ? "primary" : "secondary"} onClick={() => { setView(key); setPage(0); setSearch("") }}>{label}</Button>)}
        </div>
        {view === "bank" ? (
          <div className="rounded-lg border p-3">
            <p className="mb-2 text-sm text-muted-foreground">Import a CSV with payroll_number, currency, amount, payment_date and transaction_reference. Use YYYY-MM-DD dates and preserve leading zeros in payroll numbers.</p>
            <div className="grid items-end gap-2 sm:grid-cols-3">
              <FormField label="Bank account identifier" required>
                <Input value={source} maxLength={100} onChange={(event) => setSource(event.target.value)} />
              </FormField>
              <FormField label="Bank statement CSV" required>
                <Input key={file ? "selected" : "empty"} type="file" accept=".csv,text/csv" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
              </FormField>
              <Button disabled={!source.trim() || !file || file.size > 2_000_000 || busy !== null} onClick={() => void upload()}>Import statement</Button>
            </div>
            {file ? <p className="mt-1 text-sm">{file.name}{file.size > 2_000_000 ? " • File exceeds 2 MB" : ""}</p> : null}
          </div>
        ) : null}
        <Input aria-label="Filter reconciliation records" placeholder={view === "bank" ? "Search references or payroll numbers" : "Search names or statuses"}
          value={search} onChange={(event) => { setSearch(event.target.value); setPage(0) }} />
        {query.loading && !query.data ? <p className="text-sm text-muted-foreground">Loading reconciliation…</p> : null}
        {query.data && totalRows === 0 ? <p className="text-sm text-muted-foreground">No matching records.</p> : null}
        {totalRows ? <div className="overflow-x-auto">
          {view === "bank" ? (
            <table className="w-full text-left text-sm">
              <thead className="border-b"><tr>{["Bank account", "Payroll number", "Date", "Reference", "Amount", "Allocation"].map((label) =>
                <th key={label} className={cell}>{label}</th>)}</tr></thead>
              <tbody className="divide-y">{slice(statementRows).map(({ statement, line }) => (
                <tr key={`${statement.id}:${line.lineNumber}`}>
                  <td className={cell}>{statement.source}</td>
                  <td className={cell}>{line.payrollNumber || "—"}</td>
                  <td className={cell}>{formatDate(line.date)}</td>
                  <td className={cell}>{line.reference}</td>
                  <td className={cell}>{formatMoney(line.amount, line.currency)}</td>
                  <td className={cell}>{line.recorded ? "Allocated" : <Button size="small" appearance="secondary" onClick={() => {
                    setMatch({ statementId: statement.id, line })
                    setTarget(line.suggestedTarget ?? "")
                  }}>{line.suggestedTarget ? "Review match" : "Allocate"}</Button>}</td>
                </tr>
              ))}</tbody>
            </table>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b"><tr>{[view === "salary" ? "Employee" : "Scheme", "Due", "Confirmed", "Outstanding",
                ...(view === "statutory" ? ["Due date"] : []), "Status", "Evidence"].map((label) =>
                <th key={label} className={cell}>{label}</th>)}</tr></thead>
              <tbody className="divide-y">{slice(matching).map((item) => (
                <tr key={`${item.target}:${item.currency}`}>
                  <td className={cell}>{item.label}</td>
                  <td className={cell}>{formatMoney(item.due, item.currency)}</td>
                  <td className={cell}>{formatMoney(item.settled, item.currency)}</td>
                  <td className={cell}>{formatMoney(item.outstanding, item.currency)}</td>
                  {view === "statutory" ? <td className={cell}>{item.dueDate ? formatDate(item.dueDate) : "Not configured"}</td> : null}
                  <td className={cell}>{item.reportedPayment ? "Reported paid • verify evidence" : item.overdue ? "Overdue" : labels[item.status]}</td>
                  <td className={cell}><Button size="small" appearance="secondary" onClick={() => setBalance(item)}>{item.history.length ? "View evidence" : "Review"}</Button></td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </div> : null}
        {totalRows > pageSize ? <div className="flex flex-wrap items-center gap-2">
          <Button appearance="secondary" disabled={!currentPage} onClick={() => setPage(currentPage - 1)}>Previous</Button>
          <span className="text-sm">{currentPage * pageSize + 1}–{Math.min(totalRows, (currentPage + 1) * pageSize)} of {totalRows}</span>
          <Button appearance="secondary" disabled={(currentPage + 1) * pageSize >= totalRows} onClick={() => setPage(currentPage + 1)}>Next</Button>
        </div> : null}
      </div>
      {balance ? <SettlementDetail periodId={periodId} item={balance} readOnly={!canRemit && !balance.employeeId}
        onClose={() => setBalance(null)} onSaved={() => { setBalance(null); refresh() }} /> : null}
      {match ? (
        <AppDrawer open title="Allocate bank transaction" onOpenChange={(open) => { if (!open) setMatch(null) }}
          footer={<Button disabled={!eligible.some((item) => item.target === target) || busy !== null}
            onClick={() => void acceptMatch()}>Confirm allocation</Button>}>
          <div className="space-y-3">
            <p>{match.line.reference} • {formatMoney(match.line.amount, match.line.currency)}</p>
            <FormField label="Payroll obligation" required>
              <FluentSelect value={target} onChange={setTarget} options={eligible.map((item) => ({
                value: item.target, label: `${item.label} • ${formatMoney(item.outstanding, item.currency)} outstanding`,
              }))} />
            </FormField>
            {!eligible.length ? <p className="text-sm text-muted-foreground">No outstanding obligation can accept this amount and currency.</p> : null}
          </div>
        </AppDrawer>
      ) : null}
    </AppDrawer>
  )
}

function SettlementDetail({ item, periodId, readOnly, onClose, onSaved }: {
  item: SettlementBalance; periodId: number; readOnly: boolean; onClose: () => void; onSaved: () => void
}) {
  const [kind, setKind] = React.useState<SettlementEntry["kind"]>("SETTLEMENT")
  const [amount, setAmount] = React.useState(item.outstanding)
  const [date, setDate] = React.useState("")
  const [reference, setReference] = React.useState("")
  const [evidence, setEvidence] = React.useState("")
  const [reverses, setReverses] = React.useState("")
  const { busy, run } = useSetupAction()
  const reversed = new Set(item.history.map((entry) => entry.reversesId))
  const reversible = item.history.filter((entry) => entry.kind === "SETTLEMENT" && !reversed.has(entry.id))
  const outstanding = new Decimal(item.outstanding).gt(0)
  const modes = [
    ...(outstanding ? [{ value: "SETTLEMENT", label: "Confirm payment" }, { value: "FAILED", label: "Record failed payment" }] : []),
    ...(reversible.length ? [{ value: "REVERSAL", label: "Reverse settlement" }] : []),
  ]
  const action = modes.some((option) => option.value === kind) ? kind : "REVERSAL"
  const validAmount = /^\d{1,16}(\.\d{1,2})?$/.test(amount) && new Decimal(amount).gt(0) && new Decimal(amount).lte(item.outstanding)
  const canSave = !readOnly && modes.length > 0 && date && reference.trim() && evidence.trim() &&
    (action !== "SETTLEMENT" || validAmount) && (action !== "REVERSAL" || reverses)
  const save = async () => {
    if (await run("settlement", (token) => payrollRunApi.recordSettlement(token, periodId, {
      target: item.target, currency: item.currency, kind: action, date, reference: reference.trim(),
      evidence: evidence.trim(), amount: action === "SETTLEMENT" ? amount : undefined,
      reverses_id: action === "REVERSAL" ? Number(reverses) : undefined,
    }), { success: "Payroll settlement recorded" })) onSaved()
  }
  return (
    <AppDrawer open title={item.label} onOpenChange={(open) => { if (!open) onClose() }}
      dirty={Boolean(date || reference || evidence)} busy={busy !== null}
      footer={!readOnly && modes.length ? <Button disabled={!canSave || busy !== null} onClick={() => void save()}>Save settlement</Button> : undefined}>
      <div className="space-y-3">
        <p className="text-sm">{formatMoney(item.outstanding, item.currency)} outstanding of {formatMoney(item.due, item.currency)} due</p>
        {item.legalReference ? <p className="text-sm text-muted-foreground">{item.legalReference}</p> : null}
        {item.reportedPayment ? <p className="text-sm text-muted-foreground">
          Previously reported paid{item.reportedPayment.date ? ` on ${formatDate(item.reportedPayment.date)}` : ""}
          {item.reportedPayment.reference ? ` • ${item.reportedPayment.reference}` : ""}. Verify the original payment evidence.
        </p> : null}
        {item.history.length ? <ul className="space-y-2 border-b pb-3 text-sm">{item.history.map((entry) => (
          <li key={entry.id}>
            <p className="font-medium">{formatDate(entry.date)} • {formatMoney(entry.amount, item.currency)} • {entry.kind.toLowerCase()}</p>
            <p className="break-all text-muted-foreground">{entry.reference} • {entry.evidence}</p>
          </li>
        ))}</ul> : <p className="text-sm text-muted-foreground">No settlement evidence recorded.</p>}
        {!readOnly && modes.length ? <div className="grid gap-3">
          <FormField label="Outcome">
            <FluentSelect value={action} onChange={(value) => setKind(value as SettlementEntry["kind"])} options={modes} />
          </FormField>
          {action === "SETTLEMENT" ? <FormField label="Confirmed amount" required>
            <Input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} />
          </FormField> : null}
          {action === "REVERSAL" ? <FormField label="Settlement to reverse" required>
            <FluentSelect value={reverses} onChange={setReverses} options={reversible.map((entry) => ({
              value: String(entry.id), label: `${entry.reference} • ${formatMoney(entry.amount, item.currency)}`,
            }))} />
          </FormField> : null}
          <FormField label="Transaction date" required><Input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></FormField>
          <FormField label="Transaction reference" required><Input value={reference} maxLength={200} onChange={(event) => setReference(event.target.value)} /></FormField>
          <FormField label="Evidence reference" required hint="Enter the bank statement, receipt, or approved payment record reference.">
            <Input value={evidence} maxLength={300} onChange={(event) => setEvidence(event.target.value)} />
          </FormField>
        </div> : null}
      </div>
    </AppDrawer>
  )
}
