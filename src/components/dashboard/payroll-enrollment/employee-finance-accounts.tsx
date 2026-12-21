"use client"

import * as React from "react"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { DateInput } from "@/components/ui/date-input"
import { FluentSelect } from "@/components/ui/fluent-select"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ProfileErrorState, ProfileLoadingState, ProfileStatGrid, RecordStatusTag } from "@/components/dashboard/employee-profile/profile-kit"
import { formatDate, formatMoney, humanize, useSetupAction, useSetupData } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import {
  approveEmployeeFinanceRepayment, createEmployeeFinanceRepayment, createEmployeeFinanceSettlementQuote,
  decideEmployeeFinanceAdjustment, decideEmployeeFinanceDeferment, decideEmployeeFinanceReschedule,
  downloadEmployeeFinanceSanctionLetter, downloadEmployeeFinanceStatement,
  getEmployeeFinanceAccountStatement, listEmployeeFinanceAccounts, listEmployeeFinanceAdjustments,
  listEmployeeFinanceApplicationDocuments, requestEmployeeFinanceAdjustment, requestEmployeeFinanceDeferment,
  requestEmployeeFinanceReschedule, settleEmployeeFinanceQuote, type AdminRecord,
} from "@/lib/admin-api"
import { saveBlob } from "@/lib/contracts-api"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { useEnrollmentPermissions } from "./payroll-enrollment-kit"

const read = (row: AdminRecord, key: string) => row[key] == null ? "" : String(row[key])
const list = (value: unknown): AdminRecord[] => Array.isArray(value) ? value : []
const liveStatuses = ["ACTIVE", "IN_ARREARS", "RESTRUCTURED", "DEFERRED"]

type AccountActions = "defer" | "reschedule" | "repay" | "adjust" | "settle"

export function EmployeeFinanceAccounts({ employeeId, currency, onChanged }: {
  employeeId: number; currency: string; onChanged: () => void
}) {
  const accounts = useSetupData((token) => listEmployeeFinanceAccounts(token, { employee_id: employeeId }))
  const [selected, setSelected] = React.useState<AdminRecord | null>(null)
  return <>
    <h3 className="text-sm font-semibold">Staff Finance accounts</h3>
    {accounts.error ? <ProfileErrorState message={accounts.error} onRetry={() => void accounts.reload()} />
      : accounts.loading && !accounts.data ? <ProfileLoadingState label="Loading Staff Finance accounts…" />
      : accounts.data?.length ? <ul className="divide-y divide-border">
        {accounts.data.map((account) => <li key={read(account, "id")} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
          <div>
            <p className="font-medium">{humanize(read(account, "productType"))} · {read(account, "accountNo")}</p>
            <p className="text-muted-foreground">{formatMoney(read(account, "outstandingTotal"), currency)} outstanding</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <RecordStatusTag status={read(account, "status")} />
            <Button appearance="secondary" onClick={() => setSelected(account)}>Open account</Button>
          </div>
        </li>)}
      </ul> : <p className="text-sm text-muted-foreground">No Staff Finance accounts recorded.</p>}
    {selected ? <AccountDrawer key={read(selected, "id")} account={selected} currency={currency}
      onClose={() => setSelected(null)} onChanged={() => { void accounts.reload(); onChanged() }} /> : null}
  </>
}

function AccountDrawer({ account: original, currency, onClose, onChanged }: {
  account: AdminRecord; currency: string; onClose: () => void; onChanged: () => void
}) {
  const actor = useDashboardActor()
  const { membershipId } = useEnrollmentPermissions()
  const has = (grant: string) => canPerformPermission(actor.permissionLabels, `employee_finance:${grant}`)
  const id = read(original, "id")
  const application = read(original, "applicationId")
  const statement = useSetupData((token) => getEmployeeFinanceAccountStatement(token, id))
  const documents = useSetupData((token) => listEmployeeFinanceApplicationDocuments(token, application), Boolean(application) && has("applications-read"))
  const adjustments = useSetupData((token) => listEmployeeFinanceAdjustments(token, { account_id: id }), has("adjustments") || has("adjustments-approve"))
  const [action, setAction] = React.useState<{ type: AccountActions; quote?: string } | null>(null)
  const { busy, run } = useSetupAction()
  const account = statement.data?.account as AdminRecord | undefined ?? original
  const current = liveStatuses.includes(read(account, "status"))
  const installments = list(statement.data?.installments)
  const refresh = () => { void statement.reload(); void adjustments.reload(); onChanged() }
  const queue = [
    { title: "Deferments", rows: list(statement.data?.deferments), grant: "settlements-approve", decide: decideEmployeeFinanceDeferment },
    { title: "Reschedules", rows: list(statement.data?.reschedules), grant: "settlements-approve", decide: decideEmployeeFinanceReschedule },
    { title: "Adjustments", rows: adjustments.data ?? [], grant: "adjustments-approve", decide: decideEmployeeFinanceAdjustment },
  ]
  const download = async (sanction: boolean) => {
    const file = await run("download", (token) => sanction
      ? downloadEmployeeFinanceSanctionLetter(token, application) : downloadEmployeeFinanceStatement(token, id, "pdf"))
    if (file) saveBlob(file.blob, file.filename)
  }
  return <AppDrawer open size="lg" title={`Staff Finance · ${read(account, "accountNo")}`}
    headerAside={<RecordStatusTag status={read(account, "status")} />}
    onOpenChange={(open) => { if (!open) onClose() }} busy={busy !== null} dirty={Boolean(action)}>
    <div className="space-y-5">
      <ProfileStatGrid items={[
        { label: "Original principal", value: formatMoney(read(account, "principalAmount"), currency) },
        { label: "Outstanding balance", value: formatMoney(read(account, "outstandingTotal"), currency) },
        { label: "Monthly installment", value: formatMoney(read(account, "scheduledMonthlyInstallment"), currency) },
        { label: "Annual interest", value: `${Number(read(account, "interestRate"))}%` },
        { label: "Term", value: `${read(account, "termMonths")} months` },
        { label: "Repayment start", value: formatDate(read(account, "firstRepaymentDate")) },
        { label: "Maturity date", value: formatDate(read(account, "maturityDate")) },
      ]} />
      <div className="flex flex-wrap gap-2">
        <Button appearance="secondary" disabled={busy !== null} onClick={() => void download(false)}>Download statement</Button>
        {current && has("repayments") ? <Button appearance="secondary" onClick={() => setAction({ type: "repay" })}>Record repayment</Button> : null}
        {current && has("settlements") ? <>
          <Button appearance="secondary" onClick={() => setAction({ type: "defer" })}>Defer installment</Button>
          <Button appearance="secondary" onClick={() => setAction({ type: "reschedule" })}>Reschedule</Button>
          <Button appearance="secondary" disabled={busy !== null} onClick={async () => {
            if (await run("quote", (token) => createEmployeeFinanceSettlementQuote(token, id), { success: "Settlement quote created" }))
              refresh()
          }}>Create settlement quote</Button>
        </> : null}
        {current && has("adjustments") ? <Button appearance="secondary" onClick={() => setAction({ type: "adjust" })}>Request balance adjustment</Button> : null}
      </div>
      {action ? <AccountActionForm key={`${action.type}:${action.quote ?? ""}`} id={id} action={action}
        installments={installments.filter((row) => Number(row.scheduleVersion) === Number(account.scheduleVersion))}
        currency={currency} onClose={() => setAction(null)} onSaved={() => { setAction(null); refresh() }} /> : null}
      {statement.error ? <ProfileErrorState message={statement.error} onRetry={() => void statement.reload()} />
        : statement.loading && !statement.data ? <ProfileLoadingState label="Loading loan history…" /> : null}
      {statement.data ? <>
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold">Repayment schedule</summary>
          <ul className="divide-y divide-border">{installments.filter((row) => Number(row.scheduleVersion) === Number(account.scheduleVersion)).map((row) =>
            <li key={read(row, "id")} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>{formatDate(read(row, "dueDate"))} · {formatMoney(read(row, "totalDue"), currency)}</span>
              <RecordStatusTag status={read(row, "status")} />
            </li>)}</ul>
        </details>
        <section>
          <h3 className="text-sm font-semibold">Repayment history</h3>
          <ul className="divide-y divide-border">{list(statement.data.repayments).map((row) =>
            <li key={read(row, "id")} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span>{formatDate(read(row, "paymentDate"))} · {formatMoney(read(row, "amount"), currency)} {read(row, "paymentReference")}</span>
              <div className="flex flex-wrap items-center gap-2">
                <RecordStatusTag status={read(row, "status")} />
                {has("repayments-approve") && read(row, "status") === "DRAFT" && Number(row.createdByCompanyUserId) !== membershipId
                  ? <Button appearance="secondary" disabled={busy !== null} onClick={async () => {
                    if (await run("repayment", (token) => approveEmployeeFinanceRepayment(token, read(row, "id")))) refresh()
                  }}>Approve repayment</Button> : null}
              </div>
            </li>)}</ul>
        </section>
        {queue.map(({ title, rows, grant, decide }) => rows.length ? <section key={title}>
          <h3 className="text-sm font-semibold">{title}</h3>
          <ul className="divide-y divide-border">{rows.map((row) => <li key={read(row, "id")} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <div><p>{read(row, "reason") || humanize(read(row, "adjustmentType"))}</p>
              <p className="text-muted-foreground">{formatDate(read(row, "createdAt"))}
                {row.newTermMonths ? ` · ${row.newTermMonths} months` : ""}{row.amount ? ` · ${formatMoney(read(row, "amount"), currency)}` : ""}
              </p></div>
            <div className="flex flex-wrap items-center gap-2">
              <RecordStatusTag status={read(row, "status")} />
              {read(row, "status") === "PENDING" && has(grant) &&
                Number(row.requestedByCompanyUserId ?? row.createdByCompanyUserId) !== membershipId
                ? (["APPROVED", "REJECTED"] as const).map((decision) => <Button key={decision} appearance="secondary" disabled={busy !== null}
                  onClick={async () => {
                    if (await run("review", (token) => decide(token, read(row, "id"), { decision }))) refresh()
                  }}>{decision === "APPROVED" ? "Approve" : "Reject"}</Button>) : null}
            </div>
          </li>)}</ul>
        </section> : null)}
        {list(statement.data.settlementQuotes).length ? <section>
          <h3 className="text-sm font-semibold">Settlement quotes</h3>
          {list(statement.data.settlementQuotes).map((row) => <div key={read(row, "id")} className="flex flex-wrap items-center justify-between gap-2 border-b py-2 text-sm">
            <span>{formatMoney(read(row, "totalSettlementAmount") || read(row, "settlementAmount"), currency)} · {formatDate(read(row, "createdAt"))}</span>
            {has("settlements") && !row.settledAt && current ? <Button appearance="secondary" onClick={() => setAction({ type: "settle", quote: read(row, "id") })}>Record payoff</Button> : null}
          </div>)}
        </section> : null}
      </> : null}
      {has("applications-read") ? <section>
        <h3 className="text-sm font-semibold">Supporting documents</h3>
        {documents.error ? <ProfileErrorState message={documents.error} onRetry={() => void documents.reload()} /> : null}
        <ul className="my-2 space-y-1 text-sm">{documents.data?.map((row) => <li key={read(row, "id")}>
          {read(row, "fileName") || read(row, "originalFileName") || humanize(read(row, "documentType"))}
        </li>)}</ul>
        {application ? <Button appearance="secondary" disabled={busy !== null} onClick={() => void download(true)}>Download sanction letter</Button> : null}
      </section> : null}
    </div>
  </AppDrawer>
}

function AccountActionForm({ id, action, installments, currency, onClose, onSaved }: {
  id: string; action: { type: AccountActions; quote?: string }; installments: AdminRecord[]; currency: string
  onClose: () => void; onSaved: () => void
}) {
  const [value, setValue] = React.useState("")
  const [reason, setReason] = React.useState("")
  const [reference, setReference] = React.useState("")
  const [date, setDate] = React.useState(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Dar_es_Salaam" }).format(new Date()))
  const [adjustment, setAdjustment] = React.useState("PENALTY")
  const { busy, run } = useSetupAction()
  const type = action.type
  const payment = type === "settle" || type === "repay"
  const requiresValue = type !== "settle" && !(type === "adjust" && adjustment === "WRITE_OFF")
  const valid = (!requiresValue || Number(value) > 0) && (payment ? reference.trim() && date : reason.trim())
  const submit = async () => {
    if (!valid) return
    const result = await run("save", (token) => {
      if (type === "settle" && action.quote) return settleEmployeeFinanceQuote(token, action.quote, { payment_reference: reference.trim(), payment_date: date })
      if (type === "repay") return createEmployeeFinanceRepayment(token, { account_id: Number(id), amount: value, payment_reference: reference.trim(), payment_date: date })
      if (type === "defer") return requestEmployeeFinanceDeferment(token, id, { installment_id: Number(value), reason: reason.trim() })
      if (type === "reschedule") return requestEmployeeFinanceReschedule(token, id, { new_term_months: Number(value), reason: reason.trim() })
      return requestEmployeeFinanceAdjustment(token, id, { adjustment_type: adjustment, ...(requiresValue ? { amount: value } : {}), reason: reason.trim() })
    }, { success: "Sent for Finance review" })
    if (result) onSaved()
  }
  return <div className="space-y-3 border-y py-3">
    {type === "adjust" ? <FormField label="Adjustment type" required><FluentSelect value={adjustment} onChange={setAdjustment}
      options={["PENALTY", "INTEREST_WAIVER", "FEE_WAIVER", "WRITE_OFF"].map((value) => ({ value, label: humanize(value) }))} /></FormField> : null}
    {type === "defer" ? <FormField label="Installment" required><FluentSelect value={value} onChange={setValue}
      options={installments.filter((row) => ["SCHEDULED", "PARTIALLY_PAID", "OVERDUE"].includes(read(row, "status"))).map((row) => ({
        value: read(row, "id"), label: `${formatDate(read(row, "dueDate"))} · ${formatMoney(read(row, "totalDue"), currency)}`,
      }))} /></FormField> : requiresValue ? <FormField label={type === "reschedule" ? "New term in months" : "Amount"} required>
        <Input value={value} inputMode={type === "reschedule" ? "numeric" : "decimal"} onChange={(event) => setValue(event.target.value)} />
      </FormField> : null}
    {payment ? <>
      <FormField label="Payment date" required><DateInput value={date} onValueChange={setDate} /></FormField>
      <FormField label="Payment reference" required><Input value={reference} onChange={(event) => setReference(event.target.value)} /></FormField>
    </> : <FormField label="Reason" required><Textarea formatting={false} value={reason} maxLength={2000} onChange={(event) => setReason(event.target.value)} /></FormField>}
    <div className="flex flex-wrap gap-2">
      <Button appearance="secondary" onClick={onClose}>Cancel</Button>
      <Button appearance="primary" disabled={!valid || busy !== null} onClick={() => void submit()}>Send for review</Button>
    </div>
  </div>
}
