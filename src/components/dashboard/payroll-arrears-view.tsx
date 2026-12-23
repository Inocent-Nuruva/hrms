"use client"

import * as React from "react"
import Link from "next/link"
import { Money20Regular } from "@fluentui/react-icons"
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { fluentPrompt } from "@/components/ui/fluent-dialog-service"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { adminRequest, downloadAdminBlob } from "@/lib/admin-api"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { saveBlob } from "@/lib/contracts-api"
import { PayrollAdjustmentScheduleEditor } from "./payroll-adjustment-schedule-editor"
import { PayrollDocumentField, type PayrollDocument } from "./payroll-document-field"
import { PayrollStatutoryCorrections } from "./payroll-statutory-corrections"
import { readToken, usePayrollSetupPermissions, useSetupData } from "./payroll-setup/payroll-setup-kit"
import { HistoricalSourcePayrollCorrection } from "./historical-source-payroll-correction"

type Arrears = {
  id: number
  employee_no: string
  employee_name: string
  component_name: string
  original_period: string
  scheduled_period: string
  source_module: string
  source_reference: string
  status: string
  currency: string
  amount: string
  original: string
  corrected: string
  previously_paid: string | null
  previously_adjusted: string
  installment: string | null
  posted: string
  settled: string
  outstanding: string
  register_outstanding: string
  register_settled: string
  register_pending: number
  reason?: string
  prepared_by?: number
  version: number
  history: { period_id: number; period: string; amount: string; paid: boolean; run_id?: number | null;
    settlement_id?: number | null; settlement_reference?: string | null }[]
  schedule?: { period_id: number; period: string; amount: string }[]
  evidence?: { title: string; file_name: string; is_verified: boolean; uploaded_by: number | null } | null
  approval_levels?: { name: string; decision?: { action: string } }[]
}

type Lookup = { id: number; label: string }
type Options = {
  employees: Lookup[]
  periods: (Lookup & { historical: boolean })[]
  components: { code: string; name: string }[]
  compensation: Lookup[]
  recovery_categories: Lookup[]
  documents: PayrollDocument[]
}

type AuditEvent = { id: number; action: string; createdAt: string; summary?: { reason?: string } }
type Decision = "SUBMIT" | "APPROVE" | "REJECT" | "CANCEL"
type ArrearsFormMode = "manual" | "generate" | "batch" | "correction" | "verify-source"

const path = "/api/payroll/arrears"
const moneyPattern = "\\d{1,16}(\\.\\d{1,2})?"
const selectClass = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
const sources = ["SALARY", "CONTRACT", "PROMOTION", "DEMOTION", "TRANSFER", "SALARY_STRUCTURE",
  "ALLOWANCE", "ACTING", "ATTENDANCE", "SHIFT", "OVERTIME", "LEAVE", "OFFICIAL_DUTY", "BONUS",
  "COMMISSION", "REWARD", "PERFORMANCE", "EMPLOYMENT_DATES", "PAYROLL", "OTHER_ENTITLEMENT"]
const amount = (currency: string, value: string) => {
  const [whole, fraction = "00"] = value.split(".")
  return `${currency} ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${fraction.padEnd(2, "0")}`
}
const labels: Record<Decision, string> = {
  SUBMIT: "Submit for approval", APPROVE: "Approve and schedule", REJECT: "Reject", CANCEL: "Cancel",
}

function status(row: Arrears) {
  if (row.status === "APPROVED") {
    if (Number(row.outstanding) === 0) return "Completed"
    if (Number(row.settled) > 0) return "Partially settled"
    return Number(row.posted) > 0 ? "Posted" : "Scheduled"
  }
  if (row.status === "SUBMITTED") {
    const next = row.approval_levels?.find((level) => !level.decision)
    return next ? `Pending ${next.name}` : "Pending approval"
  }
  return row.status[0] + row.status.slice(1).toLowerCase()
}

function Choice({ name, label, items, onChange, value }: {
  name: string; label: string; items: { id: number | string; label: string }[];
  onChange?: (value: string) => void; value?: string;
}) {
  return <FormField label={label} required>
    <select aria-label={label} name={name} value={value} defaultValue={value === undefined ? "" : undefined}
      required className={selectClass} onChange={(event) => onChange?.(event.target.value)}>
      <option value="">Select {label.toLowerCase()}</option>
      {items.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
    </select>
  </FormField>
}

export function PayrollArrearsView({ own = false, initialStatutory = false }: { own?: boolean; initialStatutory?: boolean }) {
  const actor = useDashboardActor()
  return <ArrearsWorkspace key={`${actor.version}:${initialStatutory}`} own={own} actor={actor} initialStatutory={initialStatutory} />
}

function ArrearsWorkspace({ own, actor, initialStatutory }: {
  own: boolean; actor: ReturnType<typeof useDashboardActor>; initialStatutory: boolean;
}) {
  const allow = (permission: string) => !own && canPerformPermission(actor.permissionLabels, permission)
  const { membershipId } = usePayrollSetupPermissions()
  const [search, setSearch] = React.useState("")
  const deferredSearch = React.useDeferredValue(search.trim())
  const [sourceModule, setSourceModule] = React.useState("")
  const [approvalStatus, setApprovalStatus] = React.useState("")
  const [focused, setFocused] = React.useState<number | null>(null)
  const [form, setForm] = React.useState<ArrearsFormMode | null>(null)
  const [statutorySelected, setShowStatutory] = React.useState(initialStatutory)
  const showStatutory = statutorySelected && allow("payroll:arrears-read")
  const [showOverview, setShowOverview] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")
  const [notice, setNotice] = React.useState("")
  const listPath = own ? "/api/payroll/my-arrears" : path
  const filters = new URLSearchParams()
  if (sourceModule) filters.set("source_module", sourceModule)
  if (approvalStatus) filters.set("status", approvalStatus)
  if (deferredSearch) filters.set("search", deferredSearch)
  const query = filters.size ? `?${filters}` : ""
  const register = useSetupData((token) => adminRequest<Arrears[]>(listPath + query, { token }), actor.ready && !showStatutory, query)
  const row = register.data?.find(({ id }) => id === focused)
  const events = useSetupData((token) => adminRequest<AuditEvent[]>(`${path}/${focused}/history`, { token }),
    !!focused && !own, String(focused))
  const visible = (register.data ?? []).slice(0, 500)
  const totals = [...new Map(register.data?.map((item) => [item.currency, item])).values()]

  async function decide(action: Decision, record: Arrears) {
    const reason = await fluentPrompt("Enter a reason for this decision.", "", { title: labels[action] })
    if (!reason?.trim()) return
    setBusy(true)
    setError("")
    try {
      await adminRequest(`${path}/${record.id}/decision`, {
        token: readToken(), method: "POST", body: { action, reason: reason.trim(), expected_version: record.version },
      })
      await Promise.all([register.reload(), events.reload()])
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the decision.")
    } finally {
      setBusy(false)
    }
  }

  async function openEvidence(record: Arrears) {
    setError("")
    try {
      const file = await downloadAdminBlob(`${path}/${record.id}/evidence`, readToken(), record.evidence?.file_name ?? "evidence")
      saveBlob(file.blob, file.filename)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not open the document.")
    }
  }

  async function verifyEvidence(record: Arrears) {
    setBusy(true)
    setError("")
    try {
      await adminRequest(`${path}/${record.id}/evidence/verify`, { token: readToken(), method: "POST" })
      await Promise.all([register.reload(), events.reload()])
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not verify the document.")
    } finally {
      setBusy(false)
    }
  }

  async function download(format: string) {
    setError("")
    try {
      const file = await downloadAdminBlob(`${path}/export/${format}${query}`, readToken(), `payroll-arrears.${format}`)
      saveBlob(file.blob, file.filename)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not download the report.")
    }
  }

  return <PageShell>
    <PageShellHeader icon={Money20Regular} title={own ? "My arrears" : "Arrears & corrections"} actions={
      <div className="flex flex-wrap gap-2">
        {allow("payroll:deductions-read") && <Link className="inline-flex items-center px-2 text-sm font-medium hover:underline" href="/dashboard/payroll/deductions">Recovery register</Link>}
        {allow("payroll:config") && <Link className="inline-flex items-center px-2 text-sm font-medium hover:underline" href="/dashboard/payroll/setup?step=arrears">Settings</Link>}
        {allow("payroll:arrears-read") && <Button variant="outline" onClick={() => { setShowStatutory((active) => !active); setShowOverview(false); setFocused(null); setError("") }}>
          {showStatutory ? "Arrears register" : "Statutory corrections"}
        </Button>}
        {allow("payroll:arrears-read") && <Button variant="outline" onClick={() => { setShowOverview((active) => !active); setShowStatutory(false); setFocused(null); setError("") }}>
          {showOverview ? "Arrears register" : "Balances and aging"}
        </Button>}
        {!showStatutory && allow("payroll:arrears-generate") && <Button variant="outline" onClick={() => setForm("generate")}>Generate salary arrears</Button>}
        {!showStatutory && allow("payroll:arrears-generate") && <Button variant="outline" onClick={() => setForm("batch")}>Queue generation</Button>}
        {!showStatutory && allow("payroll:arrears-prepare") && <Button onClick={() => setForm("manual")}>New arrears</Button>}
        {!showStatutory && allow("payroll:arrears-prepare") && <Button variant="outline" onClick={() => setForm("correction")}>Correct a locked earning</Button>}
        {!showStatutory && allow("payroll:arrears-approve") && <Button variant="outline" onClick={() => setForm("verify-source")}>Verify source evidence</Button>}
      </div>
    } />
    <PageShellBody>
      {showOverview ? <AdjustmentOverview canExport={allow("payroll:runs-export")} /> : showStatutory ? <PayrollStatutoryCorrections canPrepare={allow("payroll:arrears-prepare")}
        canApprove={allow("payroll:arrears-approve")} membershipId={membershipId} /> : <>
      {totals.length > 0 && <div className="mb-4 grid gap-3 md:grid-cols-3">
        <div className="rounded-lg border p-3"><p className="text-sm text-muted-foreground">Outstanding approved arrears</p>
          {totals.map((total) => <p className="font-semibold" key={total.currency}>{amount(total.currency, total.register_outstanding)}</p>)}</div>
        <div className="rounded-lg border p-3"><p className="text-sm text-muted-foreground">Settled to date</p>
          {totals.map((total) => <p className="font-semibold" key={total.currency}>{amount(total.currency, total.register_settled)}</p>)}</div>
        {!own && <div className="rounded-lg border p-3"><p className="text-sm text-muted-foreground">Pending approval</p>
          <p className="font-semibold">{totals.reduce((sum, total) => sum + total.register_pending, 0)}</p></div>}
      </div>}
      <div className="flex flex-wrap items-end gap-3 pb-4">
        <Input className="max-w-xs" value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)}
          placeholder="Search employee, period or reference" aria-label="Search arrears" />
        <select aria-label="Source module" className={`${selectClass} w-auto`} value={sourceModule} onChange={(event) => setSourceModule(event.target.value)}>
          <option value="">All sources</option>
          {sources.map((source) => <option key={source} value={source}>{source.replaceAll("_", " ").toLowerCase()}</option>)}
        </select>
        {!own && <select aria-label="Approval status" className={`${selectClass} w-auto`} value={approvalStatus}
          onChange={(event) => setApprovalStatus(event.target.value)}>
          <option value="">All statuses</option><option value="DRAFT">Draft</option>
          <option value="SUBMITTED">Pending approval</option><option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option><option value="CANCELLED">Cancelled</option>
        </select>}
        {allow("payroll:runs-export") && <select aria-label="Export register" className={`${selectClass} w-auto`} value=""
          onChange={(event) => { if (event.target.value) void download(event.target.value) }}>
          <option value="">Export register</option><option value="xlsx">Excel</option><option value="pdf">PDF</option><option value="csv">CSV</option>
        </select>}
      </div>
      {register.error || error ? <p role="alert" className="pb-3 text-sm text-destructive">{register.error || error}</p> : null}
      {notice && <p role="status" className="pb-3 text-sm">{notice}</p>}
      {!own && allow("payroll:arrears-prepare") && <HistoricalPayrollReview />}
      {allow("payroll:arrears-generate") && <PayrollAdjustmentJobs />}
      {register.loading ? <p role="status">Loading arrears…</p> : null}
      {!register.loading && !register.error && !visible.length ? <p className="py-8 text-sm text-muted-foreground">No arrears match your filters.</p> : null}
      {visible.length ? <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[46rem] text-sm">
          <thead className="bg-muted/50 text-left"><tr>
            {(!own ? ["Employee", "Earning", "Original period", "Arrears", "Settled", "Outstanding", "Status"]
              : ["Earning", "Original period", "Arrears", "Settled", "Outstanding", "Status"])
              .map((label) => <th scope="col" className="p-3 font-medium" key={label}>{label}</th>)}
          </tr></thead>
          <tbody>{visible.map((record) => <tr key={record.id} className="border-t">
            {!own && <td className="p-3">{record.employee_name}<span className="block text-xs text-muted-foreground">{record.employee_no}</span></td>}
            <td className="p-3"><button className="font-medium text-primary underline-offset-2 hover:underline"
              onClick={() => { setError(""); setFocused(record.id) }}>{record.component_name}</button></td>
            <td className="p-3">{record.original_period}</td>
            {[record.amount, record.settled, record.outstanding].map((value, index) => <td className="whitespace-nowrap p-3 tabular-nums" key={index}>{amount(record.currency, value)}</td>)}
            <td className="p-3">{status(record)}</td>
          </tr>)}</tbody>
        </table>
      </div> : null}
      {(register.data?.length ?? 0) > 500 && <p className="pt-3 text-sm">Showing the latest 500 records. Select a source to narrow the register.</p>}
      </>}
    </PageShellBody>
    {row && <AppDrawer open onOpenChange={(open) => { if (!open) { setError(""); setFocused(null) } }}
      busy={busy} title={row.component_name} description={row.source_reference}
      footer={!own && <div className="flex flex-wrap gap-2">
        {allow("payroll:arrears-prepare") && membershipId === row.prepared_by && row.status === "DRAFT" &&
          <Button onClick={() => void decide("SUBMIT", row)}>Submit for approval</Button>}
        {allow("payroll:arrears-prepare") && membershipId === row.prepared_by && ["DRAFT", "SUBMITTED"].includes(row.status) &&
          <Button variant="outline" onClick={() => void decide("CANCEL", row)}>Cancel arrears</Button>}
        {allow("payroll:arrears-approve") && membershipId !== row.prepared_by && row.status === "SUBMITTED" && <>
          <Button onClick={() => void decide("APPROVE", row)}>Approve and schedule</Button>
          <Button variant="outline" onClick={() => void decide("REJECT", row)}>Reject</Button>
        </>}
      </div>}>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <dl className="grid grid-cols-2 gap-4 py-2 text-sm">
        {[
          ["Original period", row.original_period], ["Starting payroll period", row.scheduled_period],
          ["Original entitlement", amount(row.currency, row.original)], ["Corrected entitlement", amount(row.currency, row.corrected)],
          ["Previously paid", row.previously_paid === null ? "Unconfirmed" : amount(row.currency, row.previously_paid)],
          ["Previous adjustments", amount(row.currency, row.previously_adjusted)],
          ["Allocated", amount(row.currency, row.posted)], ["Settled", amount(row.currency, row.settled)],
          ["Outstanding", amount(row.currency, row.outstanding)], ["Status", status(row)],
        ].map(([label, value]) => <div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="font-medium">{value}</dd></div>)}
      </dl>
      {row.reason && <p className="py-3 text-sm">{row.reason}</p>}
      {!own && row.evidence && <section className="my-4 space-y-2 text-sm">
        <h3 className="font-semibold">Supporting evidence</h3>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p>{row.evidence.title}</p>
            <p className="text-muted-foreground">{row.evidence.is_verified ? "Verified" : "Not verified"}</p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => void openEvidence(row)}>Download</Button>
            {allow("payroll:arrears-approve") && row.status === "SUBMITTED" && !row.evidence.is_verified &&
              membershipId !== row.prepared_by && membershipId !== row.evidence.uploaded_by &&
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void verifyEvidence(row)}>Verify</Button>}
          </div>
        </div>
      </section>}
      <section className="my-4 space-y-2"><h3 className="text-sm font-semibold">Settlement history</h3>
        {row.history.length ? row.history.map((item) => <p className="text-sm" key={`${item.period_id}:${item.run_id ?? ""}:${item.settlement_id ?? ""}`}>
          {item.settlement_reference ?? item.period} · {amount(row.currency, item.amount)} · {item.paid ? "Settled" : "Posted"}</p>)
          : <p className="text-sm text-muted-foreground">No payroll allocations yet.</p>}
      </section>
      {(!!row.schedule?.length || (allow("payroll:arrears-approve") && membershipId !== row.prepared_by &&
        row.status === "APPROVED" && row.posted !== row.amount)) && <section className="my-4 space-y-2 text-sm">
        <h3 className="font-semibold">Settlement schedule</h3>
        {row.schedule?.map((item) => <p key={item.period_id}>{item.period} · {amount(row.currency, item.amount)}</p>)}
        {allow("payroll:arrears-approve") && membershipId !== row.prepared_by && row.status === "APPROVED" && row.posted !== row.amount &&
          <PayrollAdjustmentScheduleEditor key={row.id} record={row} casesPath={path} currency={row.currency}
            onSaved={() => { void register.reload(); void events.reload() }} />}
      </section>}
      {!own && <section className="space-y-2"><h3 className="text-sm font-semibold">Approval history</h3>
        {events.error && <p role="alert" className="text-sm text-destructive">{events.error}</p>}
        {!events.loading && events.data?.map((event) => <p className="text-sm" key={event.id}>
          {event.action.split(".").at(-1)?.replaceAll("_", " ")} · {new Date(event.createdAt).toLocaleDateString("en-TZ")} {event.summary?.reason}
        </p>)}
      </section>}
    </AppDrawer>}
    {form && <ArrearsForm mode={form} close={() => setForm(null)} saved={(message) => {
      setNotice(message); setForm(null); void register.reload()
    }} />}
  </PageShell>
}

function ArrearsForm({ mode, close, saved }: {
  mode: ArrearsFormMode; close: () => void; saved: (message: string) => void;
}) {
  const [employeeId, setEmployeeId] = React.useState("")
  const [uploaded, setUploaded] = React.useState<PayrollDocument[]>([])
  const [search, setSearch] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")
  const params = new URLSearchParams({ search })
  if (employeeId) params.set("employee_id", employeeId)
  const options = useSetupData((token) => adminRequest<Options>(`${path}/options?${params}`, { token }), true, String(params))
  const data = options.data
  const [reviewDocument, setReviewDocument] = React.useState("")
  const correction = mode === "correction"
  const verifySource = mode === "verify-source"
  const manual = mode === "manual" || correction
  const evidencePath = `${path}/source-evidence/${employeeId}/${reviewDocument}`

  async function downloadSource() {
    setError("")
    try {
      const file = await downloadAdminBlob(evidencePath, readToken(), "earning-source-evidence")
      saveBlob(file.blob, file.filename)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not download source evidence.")
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const value = (field: string) => String(values.get(field) ?? "").trim()
    const common = { start_period_id: Number(value("start_period_id")), component_code: value("component_code") }
    setBusy(true)
    setError("")
    try {
      if (verifySource) {
        await adminRequest(`${evidencePath}/verify`, { token: readToken(), method: "POST" })
        saved("Source evidence verified.")
      } else if (manual) {
        const category = value("recovery_category_id")
        const result = await adminRequest<{ id: number; arrears_id?: number; recovery_id?: number }>(correction ? `${path}/source-corrections` : path,
          { token: readToken(), method: "POST", body: {
          ...common, employee_id: Number(employeeId), source_period_id: Number(value("source_period_id")),
          source_module: value("source_module"), source_reference: value("source_reference"),
          earning_code: value("earning_code"), corrected: value("corrected"), reason: value("reason"),
          evidence_id: Number(value("evidence_id")), ...(value("installment") && { installment: value("installment") }),
          ...(correction && value("earned_on") && { earned_on: value("earned_on") }),
          ...(correction && category && { recovery_category_id: Number(category) }),
        } })
        saved(correction ? result.arrears_id ? `Arrears #${result.arrears_id} submitted for review.`
          : result.recovery_id ? `Recovery proposal #${result.recovery_id} is in Employee Deductions.`
          : `Source correction #${result.id} recorded. The entitlement matches the payroll record.` : "Arrears draft created.")
      } else if (mode === "batch") {
        const category = value("recovery_category_id")
        const jobs = values.getAll("compensation_id").map((compensationId) => ({
          ...common, compensation_id: Number(compensationId), ...(category && { recovery_category_id: Number(category) }),
        }))
        const result = await adminRequest<{ jobs: { id: number }[] }>(`${path}/jobs`, {
          token: readToken(), method: "POST", body: { jobs },
        })
        saved(result.jobs.length ? `${result.jobs.length} adjustment jobs queued.` : "These adjustments are already in Generation jobs.")
      } else {
        const category = value("recovery_category_id")
        const result = await adminRequest<{ created: Arrears[]; requires_review: number[]; recovery_proposals: number[] }>(`${path}/generate`, {
          token: readToken(), method: "POST", body: { ...common, compensation_id: Number(value("compensation_id")),
            ...(category && { recovery_category_id: Number(category) }) },
        })
        saved(`${result.created.length} arrears records submitted. ${result.recovery_proposals.length} recovery proposals created. ${result.requires_review.length} periods require manual review.`)
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save arrears.")
    } finally {
      setBusy(false)
    }
  }
  return <AppDrawer open onOpenChange={(open) => { if (!open) close() }} busy={busy}
    title={verifySource ? "Verify source evidence" : correction ? "Correct a locked earning" :
      manual ? "New arrears" : mode === "batch" ? "Queue salary adjustment generation" : "Generate salary arrears"}>
    <form className="space-y-4" onSubmit={submit}>
      {(error || options.error) && <p role="alert" className="text-sm text-destructive">{error || options.error}</p>}
      <FormField label="Find employee"><Input value={search} onChange={(event) => setSearch(event.target.value)} /></FormField>
      <Choice label="Employee" name="employee_id" items={data?.employees ?? []} value={employeeId}
        onChange={(value) => { setUploaded([]); setReviewDocument(""); setEmployeeId(value) }} />
      {verifySource ? <div className="space-y-3">
        <Choice label="Source evidence" name="review_document" value={reviewDocument} onChange={setReviewDocument}
          items={(data?.documents ?? []).filter((document) => !document.is_verified).map((document) => ({ id: document.id, label: document.title }))} />
        <Button type="button" variant="outline" disabled={!reviewDocument} onClick={() => void downloadSource()}>Download for review</Button>
      </div> : <div key={employeeId} className="space-y-4">
        {manual ? <>
          <Choice label="Original period" name="source_period_id" items={data?.periods.filter((period) => period.historical) ?? []} />
          <Choice label="Source module" name="source_module" items={sources.map((source) => ({ id: source, label: source.replaceAll("_", " ") }))} />
          <FormField label="Source reference" required><Input name="source_reference" maxLength={100} required /></FormField>
          <FormField label="Original earning code" required><Input name="earning_code" pattern="[A-Z][A-Z0-9_]{0,79}" placeholder="BASIC" required /></FormField>
          {correction ? <FormField label="Original earning date" hint="Use the date shown on the approved source record, within the original period."><Input type="date" name="earned_on" /></FormField> : null}
          <FormField label="Corrected entitlement" required><Input name="corrected" inputMode="decimal" pattern={moneyPattern} required /></FormField>
          <FormField label="Amount per payroll"><Input name="installment" inputMode="decimal" pattern={moneyPattern} /></FormField>
          <PayrollDocumentField name="evidence_id" label="Supporting evidence" required uploadPath={`${path}/evidence`}
            documents={[...uploaded, ...(data?.documents ?? []).filter(({ id }) => !uploaded.some((item) => item.id === id))]}
            employeeId={employeeId} onError={setError} onUploaded={(document) => setUploaded((current) => [document, ...current])} />
          <FormField label="Reason" required><Input name="reason" maxLength={1000} required /></FormField>
          {correction ? <>
            <p className="text-sm text-muted-foreground">Any newly uploaded evidence needs verification by a different payroll reviewer before you submit this correction.</p>
            {data?.recovery_categories.length ? <FormField label="Recovery policy for an overpayment">
              <select name="recovery_category_id" aria-label="Recovery policy for an overpayment" className={selectClass}>
                <option value="">Choose if the correction is an overpayment</option>
                {data.recovery_categories.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </FormField> : null}
          </> : null}
        </> : <>
          {mode === "batch" ? <FormField label="Approved compensation versions" required>
            <select aria-label="Approved compensation versions" name="compensation_id" className="w-full rounded-md border p-2 text-sm"
              multiple required size={6}>{data?.compensation.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
          </FormField> : <Choice label="Approved compensation" name="compensation_id" items={data?.compensation ?? []} />}
          {data?.recovery_categories.length ? <FormField label="Overpayment proposal policy">
            <select aria-label="Overpayment proposal policy" name="recovery_category_id" className={selectClass}>
              <option value="">Skip recovery detection</option>
              {data.recovery_categories.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </FormField> : null}
        </>}
        <Choice label="Starting payroll period" name="start_period_id" items={data?.periods.filter((period) => !period.historical) ?? []} />
        <Choice label="Arrears component" name="component_code" items={data?.components.map(({ code, name }) => ({ id: code, label: name })) ?? []} />
      </div>}
      <Button type="submit" disabled={busy || !employeeId || options.loading || (verifySource && !reviewDocument)}>
        {verifySource ? "Verify evidence" : correction ? "Reconcile correction" : manual ? "Create draft" : mode === "batch" ? "Queue jobs" : "Generate for review"}
      </Button>
    </form>
  </AppDrawer>
}

type AdjustmentJob = {
  id: number; employee: string; period: string; status: string; error: string | null;
  result: { arrears: number; recoveries: number; periods_to_review: number[] } | null;
}

type AdjustmentOverviewData = {
  company_id: number; company?: string;
  rows: { kind: string; currency: string; outstanding: string; settled: string; pending: number;
    suspended: number; disputed: number; completed: number; current: string; days_1_30: string;
    days_31_60: string; days_61_90: string; over_90: string }[]
}

function AdjustmentOverview({ canExport }: { canExport: boolean }) {
  const [assigned, setAssigned] = React.useState(false)
  const overview = useSetupData((token) => adminRequest<AdjustmentOverviewData[]>(`${path}/overview?assigned_companies=${assigned}`, { token }), true, String(assigned))
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">Outstanding balances by age</h2>
      {canExport && <select aria-label="Reporting companies" className={selectClass + " max-w-56"} value={String(assigned)}
        onChange={(event) => setAssigned(event.target.value === "true")}>
        <option value="false">Active company</option><option value="true">Assigned companies</option>
      </select>}
    </div>
    {overview.error && <p role="alert" className="text-sm text-destructive">{overview.error}</p>}
    {overview.loading && <p role="status" className="text-sm">Loading adjustment balances…</p>}
    {overview.data && !overview.data.some((company) => company.rows.length) && <p className="text-sm text-muted-foreground">No adjustment balances to show.</p>}
    {overview.data?.some((company) => company.rows.length) && <div className="overflow-x-auto rounded-lg border">
      <table className="w-full min-w-[64rem] text-left text-sm">
        <thead className="bg-muted/50"><tr>
          {[...(assigned ? ["Company"] : []), "Type", "Outstanding", "Current", "1–30 days", "31–60 days", "61–90 days", "Over 90 days", "Settled to date", "Pending", "Suspended", "Disputed", "Completed"].map((label) => <th key={label} scope="col" className="p-3 font-medium">{label}</th>)}
        </tr></thead>
        <tbody>{overview.data.flatMap((company) => company.rows.map((item) => <tr className="border-t" key={`${company.company_id}:${item.kind}:${item.currency}`}>
          {assigned && <td className="p-3">{company.company}</td>}<th scope="row" className="p-3">{item.kind}</th>
          {[item.outstanding, item.current, item.days_1_30, item.days_31_60, item.days_61_90, item.over_90, item.settled].map((value, index) =>
            <td key={index} className="whitespace-nowrap p-3 tabular-nums">{amount(item.currency, value)}</td>)}
          {[item.pending, item.suspended, item.disputed, item.completed].map((value, index) => <td key={index} className="p-3 tabular-nums">{value}</td>)}
        </tr>))}</tbody>
      </table>
    </div>}
  </section>
}

function HistoricalPayrollReview() {
  const [open, setOpen] = React.useState(false)
  const queue = useSetupData((token) => adminRequest<{
    source: "ATTENDANCE" | "LEAVE" | "OVERTIME"; requestId: number; employeeId: number; employeeNumber: string; sourceDate: string; periodCode: string; periodId?: number; reviewReason?: string
  }[]>(`${path}/historical-review`, { token }), open)
  return <details className="rounded-lg border border-border p-3" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer font-medium">Closed payroll source corrections</summary>
    {queue.loading && <p className="py-2 text-sm">Loading corrections…</p>}
    {queue.error && <p role="alert" className="py-2 text-sm text-destructive">{queue.error}</p>}
    {queue.data?.length === 0 && <p className="py-2 text-sm text-muted-foreground">No source corrections are waiting for payroll review.</p>}
    {queue.data?.map((item) => <div key={`${item.source}-${item.requestId}-${item.periodCode}`} className="flex flex-wrap items-center justify-between gap-2 border-b py-2 text-sm">
      <div>
        <p>{item.employeeNumber} · {item.source === "ATTENDANCE" ? "Attendance" : item.source === "LEAVE" ? "Leave" : "Overtime"} · {item.sourceDate} · {item.periodCode}</p>
        {item.reviewReason && <p className="text-muted-foreground">{item.reviewReason}</p>}
      </div>
      <HistoricalSourcePayrollCorrection source={item.source === "ATTENDANCE"
        ? { kind: item.source, employeeId: item.employeeId, workDate: item.sourceDate, periodId: item.periodId }
        : { kind: item.source, employeeId: item.employeeId, requestId: item.requestId, periodId: item.periodId }} onSaved={() => void queue.reload()} />
    </div>)}
  </details>
}

function PayrollAdjustmentJobs() {
  const [open, setOpen] = React.useState(false)
  const [retrying, setRetrying] = React.useState<number | null>(null)
  const [error, setError] = React.useState("")
  const jobs = useSetupData((token) => adminRequest<AdjustmentJob[]>(`${path}/jobs`, { token }), open)

  async function retry(id: number) {
    setRetrying(id)
    setError("")
    try {
      await adminRequest(`${path}/jobs/${id}/retry`, { token: readToken(), method: "POST" })
      await jobs.reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The adjustment job could not be retried.")
    } finally {
      setRetrying(null)
    }
  }

  return <details className="mb-4 rounded-lg border p-3 text-sm" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer font-medium">Generation jobs</summary>
    {open && <div className="space-y-2 pt-3">
      <Button variant="outline" size="sm" onClick={() => void jobs.reload()} disabled={jobs.loading}>Refresh jobs</Button>
      {(error || jobs.error) && <p role="alert" className="text-destructive">{error || jobs.error}</p>}
      {jobs.data?.length === 0 && <p className="text-muted-foreground">No adjustment jobs queued.</p>}
      {jobs.data?.map((job) => <div key={job.id} className="flex flex-wrap items-center justify-between gap-2 border-t py-2">
        <div><p>{job.employee} · {job.period} · <span className="capitalize">{job.status.toLowerCase()}</span></p>
          {job.error && <p className="text-destructive">{job.error}</p>}
          {job.result && <p className="text-muted-foreground">{job.result.arrears} arrears · {job.result.recoveries} recovery proposals · {job.result.periods_to_review.length} periods to review</p>}
        </div>
        {job.status === "FAILED" && <Button variant="outline" size="sm" disabled={retrying !== null} onClick={() => void retry(job.id)}>Retry</Button>}
      </div>)}
    </div>}
  </details>
}
