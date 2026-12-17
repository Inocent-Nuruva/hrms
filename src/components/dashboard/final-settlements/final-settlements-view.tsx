"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { FormField } from "@/components/ui/form-field"
import { fluentPrompt } from "@/components/ui/fluent-dialog-service"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { downloadAdminBlob } from "@/lib/admin-api"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { readToken } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { CertificateDeliveryForm, PensionReferralForm, SettlementDraftForm, SettlementPaymentForm, SettlementPolicyForm, SettlementWithholdingReview } from "./final-settlement-forms"
import { casePath, formatAmount, formatStatus, getSettlementData, payrollPath, policyPath, postSettlementData, settlementReasons, type Case, type Policy, type ReportRow, type Version, type Workspace } from "./final-settlement-model"

const panel = "space-y-3 rounded-lg border bg-card p-4"
const select = "h-9 rounded-md border border-input bg-background px-3 text-sm"
type Drawer = "draft" | "policy" | "pay" | "pension" | "certificate" | "withholding" | null
type FilterOptions = Record<"branches" | "departments" | "periods", { id: number; label: string }[]>

export function FinalSettlementsView() {
  const actor = useDashboardActor()
  const params = useSearchParams()
  return <FinalSettlementsContent
    key={actor.version}
    actor={actor}
    requestedCase={Number(params?.get("case")) || null}
  />
}

function FinalSettlementsContent({ actor, requestedCase }: {
  actor: ReturnType<typeof useDashboardActor>; requestedCase: number | null
}) {
  const capability = (action: string) => actor.ready && canPerformPermission(actor.permissionLabels, `payroll:exit-settlement-${action}`)
  const canRead = capability("read")
  const canPrepare = capability("prepare")
  const canApprove = capability("approve")
  const canPay = capability("pay")
  const canPolicy = capability("policy")
  const canExport = actor.ready && canPerformPermission(actor.permissionLabels, "payroll:runs-export")
  const [tab, setTab] = React.useState<"register" | "policy">("register")
  const [cases, setCases] = React.useState<Case[]>([])
  const [rows, setRows] = React.useState<ReportRow[]>([])
  const [policies, setPolicies] = React.useState<Policy[]>([])
  const [workspace, setWorkspace] = React.useState<Workspace | null>(null)
  const [caseId, setCaseId] = React.useState<number | null>(requestedCase)
  const [drawer, setDrawer] = React.useState<Drawer>(null)
  const [search, setSearch] = React.useState("")
  const [from, setFrom] = React.useState("")
  const [to, setTo] = React.useState("")
  const [family, setFamily] = React.useState("")
  const [status, setStatus] = React.useState("")
  const [timing, setTiming] = React.useState("")
  const [branch, setBranch] = React.useState("")
  const [department, setDepartment] = React.useState("")
  const [period, setPeriod] = React.useState("")
  const [reason, setReason] = React.useState("")
  const [options, setOptions] = React.useState<FilterOptions>({ branches: [], departments: [], periods: [] })
  const [page, setPage] = React.useState(1)
  const [revision, reload] = React.useReducer((value: number) => value + 1, 0)
  const [busy, setBusy] = React.useState(false)
  const [pending, setPending] = React.useState(true)
  const [error, setError] = React.useState("")
  const [drawerError, setDrawerError] = React.useState("")
  const query = new URLSearchParams({ from, to, family, status, timing, branch, department, period, reason, page: String(page) }).toString()

  React.useEffect(() => {
    if (!canRead) return
    const controller = new AbortController()
    void getSettlementData<FilterOptions>(`${payrollPath}/filter-options`, controller.signal).then((data) => {
      if (!controller.signal.aborted) setOptions(data)
    }).catch(() => {
      if (!controller.signal.aborted) setError("Could not load the settlement filter options.")
    })
    return () => controller.abort()
  }, [canRead, revision])

  React.useEffect(() => {
    if (!canRead && !canPolicy) return
    const controller = new AbortController()
    const signal = controller.signal
    void Promise.all([
      canRead ? getSettlementData<Case[]>(`${payrollPath}/cases?search=${encodeURIComponent(search)}`, signal) : Promise.resolve([]),
      canRead ? getSettlementData<ReportRow[]>(`${payrollPath}?${query}`, signal) : Promise.resolve([]),
      canPolicy ? getSettlementData<Policy[]>(policyPath, signal).catch(() => []) : Promise.resolve([]),
    ]).then(([available, records, policyVersions]) => {
      if (signal.aborted) return
      setCases(available); setRows(records); setPolicies(policyVersions)
    }).catch((err: unknown) => {
      if (!signal.aborted) setError(err instanceof Error ? err.message : "Could not load final settlements.")
    }).finally(() => { if (!signal.aborted) setPending(false) })
    return () => controller.abort()
  }, [canPolicy, canRead, query, revision, search])

  React.useEffect(() => {
    if (!canRead || caseId === null) return
    const controller = new AbortController()
    void getSettlementData<Workspace>(casePath(caseId), controller.signal).then((value) => {
      if (!controller.signal.aborted) setWorkspace(value)
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Could not open the separation case.")
    })
    return () => controller.abort()
  }, [canRead, caseId, revision])

  const active = workspace?.case_id === caseId ? workspace : null
  const current = active?.versions[0]
  const currentCase = cases.find((entry) => entry.id === caseId)
  const inactive = !current || ["REJECTED", "VOID"].includes(current.status)

  function openCase(id: number) {
    setWorkspace(null)
    setError("")
    setCaseId(id)
  }

  function openDrawer(value: Drawer) {
    setDrawerError("")
    setDrawer(value)
  }

  async function save(path: string, body?: Record<string, unknown>) {
    setBusy(true)
    setError("")
    setDrawerError("")
    try {
      await postSettlementData(path, body)
      setDrawer(null)
      reload()
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not save the decision."
      if (drawer) setDrawerError(message)
      else setError(message)
    } finally {
      setBusy(false)
    }
  }

  async function decide(action: string, version: Version) {
    if (caseId === null) return
    const reason = await fluentPrompt(`${formatStatus(action)} reason`, "")
    if (!reason?.trim()) return
    await save(`${casePath(caseId)}/${version.id}/actions/${action}`, { expected_version: version.version, reason: reason.trim() })
  }

  async function download(path: string, filename: string) {
    const token = readToken()
    if (!token) return
    try {
      await downloadAdminBlob(path, token, filename)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not download the report.")
    }
  }

  if (!canRead && !canPolicy) return null

  return <main className="space-y-4 p-4 md:p-6">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-xl font-semibold">Final settlements</h1>
      {canRead && canPolicy ? <nav aria-label="Final settlement sections" className="flex gap-2">
        <Button variant={tab === "register" ? "default" : "outline"} onClick={() => setTab("register")}>Settlement register</Button>
        <Button variant={tab === "policy" ? "default" : "outline"} onClick={() => setTab("policy")}>Policies</Button>
      </nav> : null}
    </header>
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    {(tab === "policy" || !canRead) && canPolicy ? <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Company settlement policies</h2>
        <Button onClick={() => openDrawer("policy")}>New policy</Button></div>
      {policies.length ? <ul className="divide-y">{policies.map((policy) => <li key={policy.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
        <div><p className="font-medium">{policy.authority_reference}</p>
          <p className="text-muted-foreground">{policy.rules.jurisdiction_code === "TZ_ZANZIBAR" ? "Zanzibar" : "Tanzania Mainland"} · {policy.effective_from.slice(0, 10)}{policy.effective_to ? ` to ${policy.effective_to.slice(0, 10)}` : ""} · {policy.rules.ordinary_days_per_week} ordinary days per week · {policy.rules.severance_days_per_year} severance days per year</p></div>
        {policy.approved_at ? <span>Approved</span> :
          <Button variant="outline" size="sm" disabled={busy} onClick={() => void save(`${policyPath}/${policy.id}/approve`)}>Approve draft</Button>}
      </li>)}</ul> : <p className="text-sm text-muted-foreground">No final settlement policies configured.</p>}
    </section> : null}
    {tab === "register" && canRead ? <>
      <section className={panel}>
        <h2 className="font-semibold">Prepare a separation case</h2>
        <div className="flex flex-wrap items-end gap-3">
          <FormField label="Find case or employee"><Input value={search} onChange={(event) => setSearch(event.target.value)} /></FormField>
          <FormField label="Separation case">
            <select className={select} value={cases.some((entry) => entry.id === caseId) ? caseId ?? "" : ""} onChange={(event) => {
              if (event.target.value) openCase(Number(event.target.value))
            }}>
              <option value="">Choose a case</option>
              {cases.map((entry) => <option value={entry.id} key={entry.id}>{entry.reference} · {entry.employee_name} · {entry.last_working_date}</option>)}
            </select>
          </FormField>
        </div>
      </section>
      <section className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Settlement register</h2>
          {canExport ? <Button variant="outline" onClick={() => void download(`${payrollPath}.xlsx?${query}`, "final-settlements.xlsx")}>Export Excel</Button> : null}
        </div>
        <div className="flex flex-wrap gap-3">
          <FormField label="Exit from"><Input type="date" value={from} onChange={(event) => { setPage(1); setFrom(event.target.value) }} /></FormField>
          <FormField label="Exit through"><Input type="date" value={to} onChange={(event) => { setPage(1); setTo(event.target.value) }} /></FormField>
          <FormField label="Case group"><select className={select} value={family} onChange={(event) => { setPage(1); setFamily(event.target.value) }}>
            <option value="">All</option><option value="retirement">Retirement</option><option value="termination">Other separations</option>
          </select></FormField>
          <FormField label="Status"><select className={select} value={status} onChange={(event) => { setPage(1); setStatus(event.target.value) }}>
            <option value="">All</option>{["DRAFT","SUBMITTED","APPROVED","IN_PAYMENT","PAID","REJECTED","VOID"].map((entry) => <option value={entry} key={entry}>{formatStatus(entry)}</option>)}
          </select></FormField>
          <FormField label="Payment timing"><select className={select} value={timing} onChange={(event) => { setPage(1); setTiming(event.target.value) }}>
            <option value="">All</option>{["OVERDUE", "DUE_SOON", "PAID_LATE", "PAID_ON_TIME", "SCHEDULED"].map((entry) =>
              <option value={entry} key={entry}>{formatStatus(entry)}</option>)}
          </select></FormField>
          <FormField label="Reason"><select className={select} value={reason} onChange={(event) => { setPage(1); setReason(event.target.value) }}>
            <option value="">All</option>{settlementReasons.map((entry) => <option value={entry} key={entry}>{formatStatus(entry)}</option>)}
          </select></FormField>
          {([
            ["Branch", branch, setBranch, options.branches], ["Department", department, setDepartment, options.departments],
            ["Payroll period", period, setPeriod, options.periods],
          ] as const).map(([label, value, update, choices]) => <FormField label={label} key={label}>
            <select className={select} value={value} onChange={(event) => { setPage(1); update(event.target.value) }}>
              <option value="">All</option>{choices.map((entry) => <option value={entry.id} key={entry.id}>{entry.label}</option>)}
            </select>
          </FormField>)}
        </div>
        <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b text-muted-foreground"><tr>{["Reference", "Employee", "Exit date", "Route", "Status", "Payment due", "Net", "Paid"].map((heading) => <th className="p-2 font-medium" key={heading}>{heading}</th>)}</tr></thead>
          <tbody>{rows.map((row) => <tr key={row.id} className="border-b">
            <td className="p-2"><button type="button" className="font-medium text-primary hover:underline" onClick={() => openCase(row.case_id)}>{row.reference}</button></td>
            <td className="p-2">{row.employee_name}<span className="block text-xs text-muted-foreground">{row.employee_no}</span></td>
            <td className="p-2">{row.exit_date}</td><td className="p-2">{formatStatus(row.route)}</td><td className="p-2">{formatStatus(row.status)}</td>
            <td className="whitespace-nowrap p-2">{row.due_date}{row.timing_status ? <span className="block text-xs text-muted-foreground">{formatStatus(row.timing_status)}</span> : null}</td>
            <td className="whitespace-nowrap p-2">{formatAmount(row.currency, row.net_amount)}</td>
            <td className="whitespace-nowrap p-2">{formatAmount(row.currency, row.paid)}</td>
          </tr>)}</tbody>
        </table></div>
        {pending || !rows.length ? <p className="text-sm text-muted-foreground">{pending ? "Loading settlements…" : "No settlements match the filters."}</p> : null}
        <div className="flex justify-end gap-2"><Button size="sm" variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
          <Button size="sm" variant="outline" disabled={rows.length < 100} onClick={() => setPage(page + 1)}>Next</Button></div>
      </section>
      {caseId && active ? <section className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">{currentCase?.employee_name ?? `Separation case #${caseId}`}</h2>
          {inactive && canPrepare ? <Button onClick={() => openDrawer("draft")}>Prepare settlement</Button> : null}
        </div>
        {active.outstanding_held_wages?.length ? <section className="rounded-md border p-3 text-sm">
          <h3 className="font-semibold">Outstanding held wages</h3>
          <ul className="mt-1 space-y-1">
            {active.outstanding_held_wages.map((hold) => <li key={hold.id}>
              {hold.reference} · {formatAmount(hold.currency, hold.outstanding)} · {canPerformPermission(actor.permissionLabels, "payroll:periods-read")
                ? <a className="underline" href={`/dashboard/payroll/activation?tab=periods&period=${hold.period_id}`}>{hold.period}</a>
                : hold.period}
            </li>)}
          </ul>
        </section> : null}
        {active.case_type === "retirement" ? <section className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3 text-sm">
          <div><h3 className="font-semibold">External pension referral</h3>
            {active.pension_referral ? <div>
              <p>{active.pension_referral.scheme} · {active.pension_referral.reference} · {formatStatus(active.pension_referral.status)}</p>
              {active.pension_referral.fund_reference && <p>Fund reference {active.pension_referral.fund_reference}</p>}
              {active.pension_referral.follow_up_on && <p>Follow up {active.pension_referral.follow_up_on}</p>}
              {active.pension_referral.outcome && <p>{formatStatus(active.pension_referral.outcome)}</p>}
            </div>
              : <p className="text-muted-foreground">No pension referral recorded.</p>}
          </div>
          {canPrepare && active.pension_referral?.status !== "CLOSED" ? <Button size="sm" variant="outline" onClick={() => openDrawer("pension")}>
            {active.pension_referral ? "Update referral" : "Record referral"}
          </Button> : null}
        </section> : null}
        {active.documents ? <section className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3 text-sm">
          <div>
            <h3 className="font-semibold">Service certificate</h3>
            {active.service_certificate_delivery ? <p>Delivered {active.service_certificate_delivery.delivered_on} · {active.service_certificate_delivery.delivery_reference}</p>
              : <p className="text-muted-foreground">Awaiting delivery evidence</p>}
          </div>
          {canApprove && active.documents.some(({ id, document_type }) =>
            document_type === "SIGNED_SERVICE_CERTIFICATE" && id !== active.service_certificate_delivery?.document_id,
          ) ? <Button size="sm" variant="outline" onClick={() => openDrawer("certificate")}>Record certificate delivery</Button> : null}
        </section> : null}
        {!current ? <p className="text-sm text-muted-foreground">This case has no prepared settlement.</p> : <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm font-medium">{current.reference} · {formatStatus(current.status)} · {formatStatus(current.route)}</p>
            <Button variant="outline" size="sm" onClick={() => void download(`${casePath(caseId)}/${current.id}/statement.pdf`, `${current.reference}.pdf`)}>Statement</Button>
            {canPrepare && current.status === "DRAFT" ? <Button size="sm" disabled={busy} onClick={() => void decide("submit", current)}>Submit</Button> : null}
            {canApprove && current.status === "SUBMITTED" ? <>
              <Button size="sm" disabled={busy} onClick={() => void decide("approve", current)}>Approve</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void decide("reject", current)}>Reject</Button>
            </> : null}
            {canApprove && !current.run_id && ["DRAFT","SUBMITTED","APPROVED"].includes(current.status) ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void decide("void", current)}>Void</Button> : null}
            {canPay && current.route !== "REGULAR" && ["APPROVED","IN_PAYMENT","PAID"].includes(current.status) ? <Button size="sm" onClick={() => openDrawer("pay")}>Record payment evidence</Button> : null}
            {canApprove && current.route !== "REGULAR" && current.status === "PAID" && active.payments.some(({ kind }) => kind === "PAYMENT") ? <Button size="sm" variant="outline" onClick={() => openDrawer("withholding")}>Review withholding months</Button> : null}
          </div>
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            {[
              ["Gross", current.calculation.grossSalary], ["Deductions", current.calculation.totalDeductions], ["Net payable", current.net_amount],
            ].map(([label, amount]) => <div key={label} className="rounded border p-3"><dt className="text-muted-foreground">{label}</dt><dd className="font-semibold tabular-nums">{formatAmount(current.currency, amount)}</dd></div>)}
          </dl>
          <div className="grid gap-4 lg:grid-cols-2">
            <section><h3 className="mb-2 text-sm font-semibold">Approved calculation lines</h3>
              <ul className="divide-y text-sm">{current.calculation.lines.map((line) => <li className="flex justify-between gap-3 py-1.5" key={line.code}><span>{line.label}</span><span className="whitespace-nowrap tabular-nums">{formatAmount(current.currency,line.amount)}</span></li>)}</ul>
            </section>
            <section className="space-y-2 text-sm">
              <h3 className="font-semibold">Source review and payment evidence</h3>
              {current.inputs.decision.prior_payroll ? <dl className="rounded-md border p-2">
                <dt className="font-medium">Original payroll</dt><dd>{current.inputs.decision.prior_payroll.reference}</dd>
                <dt>Previously paid</dt><dd>{formatAmount(current.currency, current.inputs.decision.prior_payroll.cash_paid ?? current.inputs.decision.prior_payroll.net)}</dd>
                <dt>Unpaid wages carried into this settlement</dt><dd>{formatAmount(current.currency, current.inputs.decision.prior_payroll.transferred ?? "0.00")}</dd>
              </dl> : null}
              {current.inputs.decision.historical_leave ? <dl className="rounded-md border p-2">
                <dt className="font-medium">Annual leave history</dt><dd>{formatStatus(current.inputs.decision.historical_leave.method)}</dd>
                {current.inputs.decision.historical_leave.method === "RECONSTRUCTED" ? <>
                  <dt>Eligible workdays</dt><dd>{current.inputs.decision.historical_leave.work_days}</dd>
                </> : null}
                <dt>Leave taken</dt><dd>{current.inputs.decision.historical_leave.taken_days} days</dd>
                <dt>Carried forward</dt><dd>{current.inputs.decision.historical_leave.carry_days} days</dd>
                <dt>Prior encashment</dt><dd>{current.inputs.decision.historical_leave.encashed_days} days</dd>
              </dl> : null}
              {current.inputs.lines.map((line, index) => <p key={index}>{line.title} · {line.reference}</p>)}
              {current.inputs.decision.deferred_recovery?.map((item) => <p key={item.source}>Remaining recovery {item.source} · {formatAmount(current.currency,item.amount)}</p>)}
              {current.inputs.decision.pension_reference ? <p>External pension referral · {current.inputs.decision.pension_reference}</p> : null}
              {current.inputs.decision.authorized_payee ? <p>Authorized recipient {current.inputs.decision.authorized_payee.name} · {current.inputs.decision.authorized_payee.authority_reference}</p> : null}
              {active.statutory_readiness ? <p>Statutory reporting · {formatStatus(active.statutory_readiness)}</p> : null}
              {current.route === "REGULAR" ? <p>{current.run_id ? `Linked payroll run #${current.run_id}` : "Awaiting the scheduled regular payroll run."}</p> : null}
              {active.payments.map((payment) => <p key={payment.id}>{formatStatus(payment.kind)} · {payment.paid_on} · {payment.reference} · {formatAmount(current.currency,payment.amount)}</p>)}
            </section>
          </div>
          {active.versions.length > 1 ? <section className="space-y-2"><h3 className="text-sm font-semibold">Prior revisions</h3>
            {active.versions.slice(1).map((version) => <p className="text-sm" key={version.id}>{version.reference} · {formatStatus(version.status)} <button className="text-primary hover:underline" type="button" onClick={() => void download(`${casePath(caseId)}/${version.id}/statement.pdf`, `${version.reference}.pdf`)}>Statement</button></p>)}
          </section> : null}
        </div>}
      </section> : null}
    </> : null}
    <AppDrawer open={drawer !== null} onOpenChange={(open) => { if (!open) setDrawer(null) }} busy={busy}
      title={drawer === "policy" ? "New settlement policy" : drawer === "pay" ? "Payment evidence" : drawer === "pension" ? "External pension referral" : drawer === "certificate" ? "Record certificate delivery" : drawer === "withholding" ? "Review withholding months" : "Prepare final settlement"}
      footer={<Button type="submit" form="final-settlement-form" disabled={busy}>{drawer === "pay" ? "Record evidence" : drawer === "pension" ? "Save referral" : drawer === "certificate" ? "Save delivery evidence" : drawer === "withholding" ? "Approve allocation" : "Save draft"}</Button>}>
      {drawerError ? <p className="mb-3 text-sm text-destructive" role="alert">{drawerError}</p> : null}
      {drawer === "policy" ? <SettlementPolicyForm submit={(body) => save(policyPath, body)} /> : null}
      {drawer === "draft" && active && caseId ? <SettlementDraftForm workspace={active} caseType={active.case_type ?? currentCase?.type} submit={(body) => save(casePath(caseId), body)} /> : null}
      {drawer === "pay" && active && current && caseId ? <SettlementPaymentForm payments={active.payments} payeeAuthority={current.inputs.decision.authorized_payee?.authority_reference} submit={(body) => save(`${casePath(caseId)}/${current.id}/payments`, body)} /> : null}
      {drawer === "withholding" && active && current && caseId ? <SettlementWithholdingReview version={current} payments={active.payments} submit={(body) => save(`${casePath(caseId)}/${current.id}/payment-month-review`, body)} /> : null}
      {drawer === "pension" && active && caseId ? <PensionReferralForm documents={active.documents ?? []} referral={active.pension_referral} submit={(body) => save(`${casePath(caseId)}/pension-referral`, body)} /> : null}
      {drawer === "certificate" && active && caseId ? <CertificateDeliveryForm documents={(active.documents ?? []).filter((item) => item.id !== active.service_certificate_delivery?.document_id)} submit={(body) => save(`${casePath(caseId)}/service-certificate-delivery`, body)} /> : null}
    </AppDrawer>
  </main>
}
