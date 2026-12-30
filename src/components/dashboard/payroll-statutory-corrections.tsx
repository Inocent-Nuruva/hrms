"use client"

import * as React from "react"
import {
  Add16Regular,
  ArrowSwap16Regular,
  ArrowSwap20Regular,
  CalculatorArrowClockwise20Regular,
  DocumentRibbon16Regular,
  DocumentRibbon20Regular,
  Eye16Regular,
} from "@fluentui/react-icons"
import { ATTENDANCE_TABLE_PROPS, AttendanceListError } from "@/components/dashboard/attendance-ops-ui"
import { ProfileErrorState, RecordStatusTag } from "@/components/dashboard/employee-profile/profile-kit"
import { PageShellField } from "@/components/dashboard/page-shell"
import { PageShellToolbar, type PageShellToolbarAction } from "@/components/dashboard/page-shell-toolbar"
import { AppDrawer } from "@/components/ui/app-drawer"
import { FluentSelect } from "@/components/ui/fluent-select"
import { ResizableTable, type Column } from "@/components/ui/resizable-table"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { adminRequest } from "@/lib/admin-api"
import { PayrollPayeInputs } from "./payroll-paye-inputs"
import { PayrollPayeCertificates } from "./payroll-paye-certificates"
import { formatArrearsAmount } from "./payroll-arrears/arrears-kit"
import { formatDate, humanize, readToken, useSetupData } from "./payroll-setup/payroll-setup-kit"

const path = "/api/payroll/statutory-corrections"
const selectClass = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm"

type Lookup = { id: number; label: string }
type PayeCalculation = {
  version_id: number; version_number: number; legal_reference: string | null;
  scheduled_payment_date: string; frequency: string; method: string; withholding_month: string;
  eligible_base: string; assessed_base: string; earlier_eligible_base: string;
  earlier_paye_withheld: string; locked_paye: string; recalculated_paye: string;
  original_eligible_base?: string;
  adjustments?: PayeInputChange[];
}
const adjustmentKinds = ["BASIC_PAY", "TAXABLE_EARNING", "TAXABLE_BENEFIT", "PRE_TAX_DEDUCTION", "ARREARS", "SEPARATELY_ASSESSED_EARNING"] as const
const earningSources = ["BONUS", "ARREARS", "FINAL_SETTLEMENT"] as const
type PayeInputChange = {
  kind: (typeof adjustmentKinds)[number]; amount: string; evidence_reference: string; arrears_id?: number
  earning_source?: (typeof earningSources)[number]; component_code?: string
}
type PayePreview = {
  scheme_code: string; currency: string; current_paye: string; employee_difference: string;
  has_difference: boolean; can_submit: boolean; paye_calculation: PayeCalculation; calculation_fingerprint: string;
}
type Correction = {
  id: number; version: number; prepared_by: number; status: string; reason: string;
  employee_no: string; employee_name: string; original_period: string; currency: string;
  reference: string; authority_reference: string; jurisdiction: string; scheme_code: string;
  employee_difference: string; employer_difference: string;
  prior_employee: string; corrected_employee: string; prior_employer: string; corrected_employer: string;
  paye_calculation: PayeCalculation | null;
  payment_rule_evidence?: Array<{ date: string; scheme_code: string; version_number: number }> | null;
  earning_source_correction_id?: number | null;
  filing_reference: string | null; filed_on: string | null;
  reconciliation_reference: string | null; reconciled_on: string | null;
}

export function PayrollStatutoryCorrections({ canPrepare, canApprove, membershipId }: {
  canPrepare: boolean; canApprove: boolean; membershipId?: number | null
}) {
  const data = useSetupData((token) => adminRequest<Correction[]>(path, { token }))
  const [selected, setSelected] = React.useState<number | "paye" | "manual" | null>(null)
  const [showInputs, setShowInputs] = React.useState(false)
  const [showCertificates, setShowCertificates] = React.useState(false)
  const [search, setSearch] = React.useState("")
  const [status, setStatus] = React.useState("")
  const row = data.data?.find(({ id }) => id === selected)
  const statusLabel = (item: Correction) => item.paye_calculation && item.status === "DRAFT" ? "Pending approval" : humanize(item.status)
  const needle = search.trim().toLowerCase()
  const rows = (data.data ?? []).filter((item) => (!status || statusLabel(item) === status) && (!needle ||
    [item.reference, item.employee_name, item.employee_no, item.original_period, item.scheme_code].join(" ").toLowerCase().includes(needle)))
  const statuses = [...new Set((data.data ?? []).map(statusLabel))].sort()

  function saved() {
    setSelected(null)
    void data.reload()
  }

  const money = (key: "employee_difference" | "employer_difference", label: string): Column<Correction> => ({
    key, label, numeric: true, defaultWidth: 170, sortValue: (item) => Number(item[key]),
    render: (item) => <span className="whitespace-nowrap tabular-nums">{formatArrearsAmount(item.currency, item[key])}</span>,
  })
  const columns: Column<Correction>[] = [
    { key: "reference", label: "Reference", defaultWidth: 170, render: (item) => <span className="font-medium">{item.reference}</span> },
    {
      key: "employee_name", label: "Employee", defaultWidth: 210,
      render: (item) => <div className="min-w-0"><div className="truncate">{item.employee_name}</div><div className="truncate text-xs text-muted-foreground">{item.employee_no}</div></div>,
    },
    { key: "original_period", label: "Original period", defaultWidth: 150 },
    { key: "scheme_code", label: "Scheme", defaultWidth: 110 },
    money("employee_difference", "Employee difference"),
    money("employer_difference", "Employer difference"),
    {
      key: "status", label: "Status", defaultWidth: 150, sortValue: statusLabel,
      render: (item) => <RecordStatusTag status={statusLabel(item)} />,
    },
    {
      key: "actions", label: "Actions", defaultWidth: 100, sortable: false,
      render: (item) => <Button size="sm" variant="outline" className="max-lg:!min-h-9" aria-label={`View ${item.reference}`}
        onClick={(event) => { event.stopPropagation(); setSelected(item.id) }}><Eye16Regular aria-hidden="true" />View</Button>,
    },
  ]
  const actions: PageShellToolbarAction[] = [
    ...(canPrepare ? [
      { id: "paye", label: "Recalculate PAYE", icon: <CalculatorArrowClockwise20Regular className="size-4" />, primary: true, onClick: () => setSelected("paye") },
      { id: "manual", label: "Manual correction", icon: <Add16Regular />, showFrom: "medium" as const, onClick: () => setSelected("manual") },
    ] : []),
    { id: "inputs", label: "PAYE relief and transfers", icon: <ArrowSwap16Regular />, showFrom: "extra-wide", onClick: () => setShowInputs(true) },
    { id: "certificates", label: "PAYE certificates", icon: <DocumentRibbon16Regular />, showFrom: "extra-wide", onClick: () => setShowCertificates(true) },
  ]

  return <>
    <PageShellToolbar
      search={<Input type="search" className="w-full !max-w-none" value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)}
        placeholder="Search reference, employee or period" aria-label="Search statutory corrections" />}
      filters={<PageShellField label="Status">
        <FluentSelect ariaLabel="Correction status" value={status} onChange={setStatus}
          options={[{ value: "", label: "All statuses" }, ...statuses.map((value) => ({ value, label: value }))]} />
      </PageShellField>}
      activeFilters={status ? [{ key: "status", label: `Status: ${status}`, clear: () => setStatus("") }] : []}
      onClearFilters={() => setStatus("")}
      summary={data.data ? <span className="text-xs whitespace-nowrap text-muted-foreground">{rows.length} {rows.length === 1 ? "correction" : "corrections"}</span> : null}
      actions={actions}
      onRefresh={() => void data.reload()}
      refreshing={data.loading && !!data.data}
    />
    {data.error && !data.data ? (
      <div className="px-4 py-4 sm:px-6"><ProfileErrorState message={data.error} onRetry={() => void data.reload()} /></div>
    ) : <>
      <AttendanceListError>{data.error}</AttendanceListError>
      <ResizableTable
        {...ATTENDANCE_TABLE_PROPS}
        title="Statutory corrections"
        data={rows}
        columns={columns}
        getRowId={(item) => String(item.id)}
        onRowSelect={(_id, item) => { if (item) setSelected(item.id) }}
        itemsPerPage={20}
        loading={data.loading && !data.data}
        storageKey="payroll-statutory-corrections"
        emptyContent={<p className="py-8 text-center text-sm text-muted-foreground">
          {needle || status ? "No statutory corrections match your search or filter." : "No statutory corrections recorded."}
        </p>}
      />
    </>}
    {(selected === "paye" || selected === "manual") && <NewCorrection key={selected} mode={selected} saved={saved} close={() => setSelected(null)} />}
    {showInputs && <AppDrawer open icon={<ArrowSwap20Regular />} title="PAYE relief and transfers" onOpenChange={(open) => { if (!open) setShowInputs(false) }}>
      <PayrollPayeInputs canPrepare={canPrepare} canApprove={canApprove} membershipId={membershipId} />
    </AppDrawer>}
    {showCertificates && <AppDrawer open icon={<DocumentRibbon20Regular />} title="PAYE withholding certificates" onOpenChange={(open) => { if (!open) setShowCertificates(false) }}>
      <PayrollPayeCertificates canPrepare={canPrepare} canApprove={canApprove} membershipId={membershipId} />
    </AppDrawer>}
    {row && <CorrectionDetails key={row.id} row={row} canApprove={canApprove && row.prepared_by !== membershipId}
      saved={saved} close={() => setSelected(null)} />}
  </>
}

function NewCorrection({ mode, saved, close }: { mode: "paye" | "manual"; saved: () => void; close: () => void }) {
  const automated = mode === "paye"
  const [employee, setEmployee] = React.useState("")
  const [period, setPeriod] = React.useState("")
  const [independent, setIndependent] = React.useState(false)
  const [settlement, setSettlement] = React.useState("")
  const [search, setSearch] = React.useState("")
  const searchValue = React.useDeferredValue(search)
  const request = new URLSearchParams({ search: searchValue })
  if (employee && !automated) request.set("employee_id", employee)
  const options = useSetupData((token) => adminRequest<{
    employees: Lookup[]; periods: (Lookup & { historical: boolean })[];
  }>(`/api/payroll/arrears/options?${request}`, { token }), true, String(request))
  const lockedPeriods = useSetupData((token) => adminRequest<Lookup[]>(
    `${path}/paye/periods?${new URLSearchParams({ employee_id: employee })}`, { token },
  ), automated && Boolean(employee), employee)
  const settlements = useSetupData((token) => adminRequest<Array<Lookup & { period_id: number; scheme_code: string }>>(
    `${path}/paye/settlements?employee_id=${encodeURIComponent(employee)}`, { token },
  ), !automated && independent && Boolean(employee), employee)
  const selectedSettlement = settlements.data?.find((row) => String(row.id) === settlement)
  const sourcePeriod = selectedSettlement?.period_id ?? Number(period)
  const earningCorrections = useSetupData((token) => adminRequest<Lookup[]>(
    `${path}/earning-options?${new URLSearchParams({ employee_id: employee, original_period_id: String(sourcePeriod) })}`, { token },
  ), Boolean(employee && sourcePeriod), `${employee}:${sourcePeriod}`)
  const [saving, setSaving] = React.useState(false)
  const [calculating, setCalculating] = React.useState(false)
  const [preview, setPreview] = React.useState<PayePreview | null>(null)
  const [adjustments, setAdjustments] = React.useState<Array<PayeInputChange & { key: number }>>([])
  const nextAdjustment = React.useRef(0)
  const [error, setError] = React.useState("")
  const busy = saving || calculating
  const periods = automated ? lockedPeriods.data : options.data?.periods.filter(({ historical }) => historical)

  function selectPeriod(value: string) {
    setPeriod(value)
    setPreview(null)
    setError("")
  }

  function adjust(key: number, patch: Partial<PayeInputChange>) {
    setPreview(null)
    setAdjustments((rows) => rows.map((row) => row.key === key ? { ...row, ...patch } : row))
  }

  const proposedChanges = adjustments.map(({ kind, amount, evidence_reference, arrears_id, earning_source, component_code }) => ({
    kind, amount: amount.trim(), evidence_reference: evidence_reference.trim(), ...(kind === "ARREARS" && { arrears_id }),
    ...(kind === "SEPARATELY_ASSESSED_EARNING" && { earning_source: earning_source ?? "BONUS", component_code: component_code?.trim() || undefined }),
  }))

  async function recalculate() {
    setCalculating(true)
    setError("")
    setPreview(null)
    try {
      const result = await adminRequest<PayePreview>(`${path}/paye/preview`, {
        token: readToken(), method: "POST", body: { employee_id: Number(employee), original_period_id: Number(period), adjustments: proposedChanges },
      })
      setPreview(result)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not recalculate PAYE.")
    } finally {
      setCalculating(false)
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (automated && !preview?.can_submit) return
    const values = new FormData(event.currentTarget)
    const earningCorrectionId = Number(values.get("earning_source_correction_id"))
    values.delete("earning_source_correction_id")
    setSaving(true)
    setError("")
    try {
      await adminRequest(automated ? `${path}/paye` : path, { token: readToken(), method: "POST", body: {
        ...Object.fromEntries(values), employee_id: Number(employee), original_period_id: selectedSettlement?.period_id ?? Number(period),
        ...(earningCorrectionId && { earning_source_correction_id: earningCorrectionId }),
        ...(independent && selectedSettlement && { settlement_id: selectedSettlement.id, scheme_code: selectedSettlement.scheme_code, corrected_employer: "0.00" }),
        ...(values.get("use_actual_payment_rules") && { use_actual_payment_rules: true }),
        ...(automated && { calculation_fingerprint: preview?.calculation_fingerprint, adjustments: proposedChanges }),
      } })
      saved()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the correction.")
    } finally {
      setSaving(false)
    }
  }

  const formError = error || options.error || (automated && employee && lockedPeriods.error) || (independent && settlements.error) || earningCorrections.error
  return <AppDrawer open busy={busy} title={automated ? "Recalculate historical PAYE" : "New manual statutory correction"} onOpenChange={(open) => { if (!open) close() }}>
    <form onSubmit={submit} className="space-y-4">
      {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
      <FormField label="Find employee"><Input value={search} onChange={(event) => setSearch(event.target.value)} /></FormField>
      <FormField label="Employee" required><select aria-label="Employee" value={employee} required className={selectClass} disabled={busy}
        onChange={(event) => { setEmployee(event.target.value); selectPeriod(""); setSettlement("") }}>
        <option value="">Select employee</option>
        {options.data?.employees.map(({ id, label }) => <option value={id} key={id}>{label}</option>)}
      </select></FormField>
      {!automated && <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={independent} disabled={busy} onChange={(event) => { setIndependent(event.target.checked); setSettlement(""); selectPeriod("") }} />
        Correct an independently paid final settlement
      </label>}
      {independent ? <FormField label="Paid final settlement" required>
        <select className={selectClass} value={settlement} required disabled={busy || !employee || settlements.loading} onChange={(event) => setSettlement(event.target.value)}>
          <option value="">Select a paid settlement</option>
          {settlements.data?.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
      </FormField> : <FormField label="Original payroll period" required>
        <select aria-label="Original payroll period" value={period} onChange={(event) => selectPeriod(event.target.value)}
          required className={selectClass} disabled={busy || !employee || (automated ? lockedPeriods.loading : options.loading)}>
          <option value="">{automated ? "Select locked payroll period" : "Select closed payroll period"}</option>
          {periods?.map(({ id, label }) => <option value={id} key={id}>{label}</option>)}
        </select>
      </FormField>}
      {earningCorrections.data?.length ? <FormField label="Approved earning or recovery correction">
        <select key={`${employee}:${sourcePeriod}`} className={selectClass} name="earning_source_correction_id" disabled={busy}>
          <option value="">Select a related correction</option>
          {earningCorrections.data.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
      </FormField> : null}
      {automated ? <>
        <div className="space-y-3 rounded-md border p-3">
          <h3 className="text-sm font-medium">Corrected taxable inputs</h3>
          <p className="text-xs text-muted-foreground">Enter signed changes with supporting evidence. Positive pre-tax deduction changes reduce taxable pay. An arrears adjustment requires its approved case ID.</p>
          {adjustments.map((row) => <div key={row.key} className="space-y-2 rounded border p-2">
            <FormField label="Input type"><select className={selectClass} value={row.kind} disabled={busy}
              onChange={(event) => adjust(row.key, { kind: event.target.value as PayeInputChange["kind"] })}>
              {adjustmentKinds.map((kind) => <option key={kind} value={kind}>{humanize(kind)}</option>)}
            </select></FormField>
            <FormField label="Change amount"><Input inputMode="decimal" value={row.amount} disabled={busy} onChange={(event) => adjust(row.key, { amount: event.target.value })} /></FormField>
            <FormField label="Evidence reference"><Input value={row.evidence_reference} maxLength={300} disabled={busy} onChange={(event) => adjust(row.key, { evidence_reference: event.target.value })} /></FormField>
            {row.kind === "SEPARATELY_ASSESSED_EARNING" && <>
              <FormField label="Earning source"><select className={selectClass} value={row.earning_source ?? "BONUS"} disabled={busy}
                onChange={(event) => adjust(row.key, { earning_source: event.target.value as PayeInputChange["earning_source"] })}>
                {earningSources.map((source) => <option key={source} value={source}>{humanize(source)}</option>)}
              </select></FormField>
              <FormField label="Payroll component code" hint="Leave blank to use the original rule for all components in this source.">
                <Input value={row.component_code ?? ""} maxLength={80} disabled={busy} onChange={(event) => adjust(row.key, { component_code: event.target.value.toUpperCase() })} />
              </FormField>
            </>}
            {row.kind === "ARREARS" && <FormField label="Approved arrears case ID"><Input type="number" min={1} value={row.arrears_id == null ? "" : String(row.arrears_id)} disabled={busy} onChange={(event) => adjust(row.key, { arrears_id: Number(event.target.value) || undefined })} /></FormField>}
            <Button type="button" variant="ghost" disabled={busy} onClick={() => { setPreview(null); setAdjustments((rows) => rows.filter(({ key }) => key !== row.key)) }}>Remove input</Button>
          </div>)}
          <Button type="button" variant="outline" disabled={busy || adjustments.length >= 30} onClick={() => {
            setPreview(null)
            const key = ++nextAdjustment.current
            setAdjustments((rows) => [...rows, { key, kind: "TAXABLE_EARNING", amount: "", evidence_reference: "" }])
          }}>Add corrected input</Button>
        </div>
        <Button type="button" variant="outline" disabled={busy || !employee || !period || lockedPeriods.loading}
          onClick={() => void recalculate()}>{calculating ? "Recalculating…" : "Recalculate from locked payroll"}</Button>
        {preview ? <div aria-live="polite" className="space-y-3 rounded-md border p-4">
          <p className="text-sm font-medium">{preview.scheme_code} recalculation</p>
          <HistoricalPayeDetails calculation={preview.paye_calculation} currency={preview.currency}
            currentPaye={preview.current_paye} difference={preview.employee_difference} />
          {!preview.has_difference && <p className="text-sm text-muted-foreground">{preview.can_submit ? "The inputs changed and PAYE stayed the same. Send the corrected inputs for review." : "The recalculated amount matches the current PAYE. No correction is needed."}</p>}
        </div> : null}
      </> : <>
        {!independent && <FormField label="Statutory scheme code" required><Input name="scheme_code" pattern="[A-Z][A-Z0-9_]{0,79}" required /></FormField>}
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Corrected employee amount" required><Input name="corrected_employee" inputMode="decimal" pattern="[0-9]{1,16}([.][0-9]{1,2})?" required /></FormField>
          {!independent && <FormField label="Corrected employer amount" required><Input name="corrected_employer" inputMode="decimal" pattern="[0-9]{1,16}([.][0-9]{1,2})?" required /></FormField>}
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="use_actual_payment_rules" />
          Record approved PAYE rules for the verified payment dates
        </label>
      </>}
      {(!automated || preview?.can_submit) && <>
        <FormField label="Correction reference" required><Input name="reference" maxLength={100} required /></FormField>
        <FormField label="Authority reference" required><Input name="authority_reference" defaultValue={preview?.paye_calculation.legal_reference ?? ""} maxLength={300} required /></FormField>
        <FormField label="Reason" required><Input name="reason" maxLength={1000} required /></FormField>
        <Button type="submit" disabled={busy || options.loading || !employee || (independent ? !selectedSettlement : !period)}>
          {automated ? "Send for approval" : "Create draft"}
        </Button>
      </>}
    </form>
  </AppDrawer>
}

function HistoricalPayeDetails({ calculation, currency, currentPaye, difference }: {
  calculation: PayeCalculation; currency: string; currentPaye: string; difference: string;
}) {
  const amount = (value: string) => `${currency} ${value}`
  const values = [
    ["Historical rule version", String(calculation.version_number)],
    ["Original scheduled payment", formatDate(calculation.scheduled_payment_date)],
    ["Calculation method", calculation.method === "MONTHLY" ? humanize(calculation.method) : `${humanize(calculation.frequency)} · ${humanize(calculation.method)}`],
    ["Withholding month", calculation.withholding_month],
    ...(calculation.original_eligible_base ? [["Original eligible base", amount(calculation.original_eligible_base)]] : []),
    ["Recorded eligible base", amount(calculation.eligible_base)],
    ["Recalculated assessment base", amount(calculation.assessed_base)],
    ...(calculation.method === "MONTH_TO_DATE" ? [
      ["Earlier eligible base", amount(calculation.earlier_eligible_base)],
      ["Earlier PAYE withheld", amount(calculation.earlier_paye_withheld)],
    ] : []),
    ["Originally withheld PAYE", amount(calculation.locked_paye)],
    ["Current recorded PAYE", amount(currentPaye)],
    ["Recalculated PAYE", amount(calculation.recalculated_paye)],
    ["Difference for approval", amount(difference)],
    ...(calculation.adjustments ?? []).map((row, index) => [`${index + 1}. ${humanize(row.kind)} · ${row.evidence_reference}`, amount(row.amount)]),
  ]
  return <dl className="grid grid-cols-2 gap-3 text-sm">
    {values.map(([label, value]) => <div key={label}>
      <dt className="text-muted-foreground">{label}</dt><dd className="font-medium tabular-nums">{value}</dd>
    </div>)}
  </dl>
}

function CorrectionDetails({ row, canApprove, saved, close }: {
  row: Correction; canApprove: boolean; saved: () => void; close: () => void
}) {
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState("")
  const actions = row.status === "DRAFT" ? ["APPROVE", "REJECT"] : row.status === "APPROVED" ? ["FILE"] : row.status === "FILED" ? ["RECONCILE"] : []

  async function decide(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const button = (event.nativeEvent as SubmitEvent).submitter
    if (!(button instanceof HTMLButtonElement) || !button.dataset.action) return
    const values = new FormData(event.currentTarget)
    setSaving(true)
    setError("")
    try {
      await adminRequest(`${path}/${row.id}/decision`, { method: "POST", token: readToken(), body: {
        ...Object.fromEntries(values), expected_version: row.version, action: button.dataset.action,
      } })
      saved()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the correction.")
    } finally {
      setSaving(false)
    }
  }

  return <AppDrawer open busy={saving} title={row.reference} description={`${row.employee_name} · ${row.original_period}`}
    onOpenChange={(open) => { if (!open) close() }}>
    <dl className="grid grid-cols-2 gap-4 pb-5 text-sm">
      {[["Jurisdiction", row.jurisdiction], ["Scheme", row.scheme_code], ["Authority reference", row.authority_reference],
        ["Earning source correction", row.earning_source_correction_id && `#${row.earning_source_correction_id}`],
        ...(!row.paye_calculation ? [
          ["Original employee amount", `${row.currency} ${row.prior_employee}`], ["Corrected employee amount", `${row.currency} ${row.corrected_employee}`],
          ["Original employer amount", `${row.currency} ${row.prior_employer}`], ["Corrected employer amount", `${row.currency} ${row.corrected_employer}`],
        ] : []),
        ["Filing", row.filing_reference && `${row.filed_on?.slice(0, 10)} · ${row.filing_reference}`],
        ["Reconciliation", row.reconciliation_reference && `${row.reconciled_on?.slice(0, 10)} · ${row.reconciliation_reference}`],
      ].filter(([, value]) => value).map(([label, value]) => <div key={label}>
        <dt className="text-muted-foreground">{label}</dt><dd>{value}</dd>
      </div>)}
    </dl>
    {row.paye_calculation && <div className="mb-4 rounded-md border p-4"><HistoricalPayeDetails
      calculation={row.paye_calculation} currency={row.currency} currentPaye={row.prior_employee} difference={row.employee_difference} />
    </div>}
    {row.payment_rule_evidence?.length ? <div className="mb-4 rounded-md border p-4 text-sm">
      <h3 className="font-medium">PAYE rules on verified payment dates</h3>
      <ul className="mt-2 space-y-1">
        {row.payment_rule_evidence.map(({ date, scheme_code, version_number }) =>
          <li key={date}>{formatDate(date)} · {scheme_code} · Version {version_number}</li>)}
      </ul>
    </div> : null}
    <p className="pb-4 text-sm">{row.reason}</p>
    {canApprove && actions.length > 0 && <form className="space-y-4" onSubmit={decide}>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {row.status !== "DRAFT" && <>
        <FormField label="Evidence reference" required><Input name="evidence_reference" maxLength={300} required /></FormField>
        <FormField label="Date" required><Input name="date" type="date" required /></FormField>
      </>}
      {row.status === "FILED" && <>
        <FormField label="Confirmed employee difference" required><Input name="employee_difference" inputMode="decimal" required /></FormField>
        <FormField label="Confirmed employer difference" required><Input name="employer_difference" inputMode="decimal" required /></FormField>
      </>}
      <FormField label="Reason" required><Input name="reason" maxLength={1000} required /></FormField>
      <div className="flex gap-2">{actions.map((action) => <Button type="submit" data-action={action} key={action} disabled={saving}
        variant={action === "REJECT" ? "outline" : "default"} className="capitalize">{action.toLowerCase()}</Button>)}</div>
    </form>}
  </AppDrawer>
}
