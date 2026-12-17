"use client"

import * as React from "react"
import Decimal from "decimal.js"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { componentKinds, defaultReason, earningKinds, formatStatus, settlementReasons, type CaseDocument, type Payment, type PensionReferral, type Version, type Workspace } from "./final-settlement-model"

const select = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
const grid = "grid gap-4 sm:grid-cols-2"

type Submit = (body: Record<string, unknown>) => Promise<void>
function values(event: React.FormEvent<HTMLFormElement>) {
  event.preventDefault()
  const form = new FormData(event.currentTarget)
  const string = (key: string) => String(form.get(key) ?? "").trim()
  return { string, optional: (key: string) => string(key) || undefined, checked: (key: string) => form.has(key) }
}

function Field({ name, label, type = "text", required, defaultValue, step, min, max }: {
  name: string; label: string; type?: string; required?: boolean; defaultValue?: string
  step?: string; min?: string; max?: string
}) {
  return <FormField label={label} required={required}>
    <Input name={name} type={type} required={required} defaultValue={defaultValue} step={step} min={min} max={max} />
  </FormField>
}

export function SettlementDraftForm({ workspace, caseType, submit }: { workspace: Workspace; caseType?: string; submit: Submit }) {
  const [period, setPeriod] = React.useState<Workspace["periods"][number] | undefined>(workspace.periods[0])
  const [earningRows, setEarningRows] = React.useState<number[]>([])
  const [notice, setNotice] = React.useState("")
  const [reviewAnnualLeave, setReviewAnnualLeave] = React.useState(false)
  const [reason, setReason] = React.useState(defaultReason(caseType))
  const [entitlements, setEntitlements] = React.useState(false)
  const zanzibar = workspace.jurisdiction === "TZ_ZANZIBAR"
  const next = React.useRef(0)

  async function save(event: React.FormEvent<HTMLFormElement>) {
    const { string, optional, checked } = values(event)
    await submit({
      period_id: Number(string("period")), route: string("route"), reason, due_date: string("date"),
      employment_evidence: string("review"), prior_payroll_reference: optional("prior_payroll_reference"),
      notice_wage_basis: optional("notice_wage_basis"),
      agreed_notice_days: optional("agreed_notice_days") == null ? undefined : Number(string("agreed_notice_days")),
      retirement_evidence: optional("retirement_evidence"),
      entitlement_review: entitlements ? {
        transport: string("transport_eligible"), employer_gratuity: string("gratuity_eligible"),
        evidence_reference: string("entitlement_evidence"),
      } : undefined,
      authorized_payee: caseType === "deceased" ? {
        name: string("payee"), authority_reference: string("payee_authority"),
      } : undefined,
      statutory_annual_leave: reviewAnnualLeave ? { leave_type_id: Number(string("annual_leave_type")),
        entitled_work_days: Number(string("entitled_work_days")), used_or_prepaid_days: string("used_annual_leave_days"),
        evidence_reference: string("annual_leave_evidence") } : undefined,
      zanzibar_review: zanzibar ? {
        severance_amount: optional("zanzibar_severance"), annual_leave_due: optional("zanzibar_leave"),
        daily_basic_wage: optional("zanzibar_daily_basic"),
        annual_leave_days_due: optional("zanzibar_leave_days"), annual_leave_daily_pay: optional("zanzibar_leave_rate"),
        notice_shortfall_days: optional("zanzibar_notice_days") == null ? undefined : Number(string("zanzibar_notice_days")),
        verified_notice_days: optional("zanzibar_notice_term") == null ? undefined : Number(string("zanzibar_notice_term")),
        evidence_reference: string("zanzibar_evidence"),
      } : undefined,
      notice_treatment: notice || undefined, notice_evidence: optional("notice_evidence"),
      notice_amount: optional("notice_amount"), refused_reasonable_alternative: checked("refused"),
      recovery_authority: optional("recovery_authority"), external_pension_reference: optional("pension"),
      earnings: earningRows.map((index) => ({ kind: string(`kind-${index}`), amount: string(`amount-${index}`),
        title: string(`name-${index}`), reference: string(`reference-${index}`) })),
    })
  }

  return <form id="final-settlement-form" onSubmit={save} className="space-y-5">
    <div className={grid}>
      <FormField label="Original wage period" required>
        <select className={select} name="period" required value={period?.id ?? ""} onChange={(event) => setPeriod(workspace.periods.find((row) => row.id === Number(event.target.value)))}>
          <option value="">Select period</option>{workspace.periods.map((row) => <option key={row.id} value={row.id}>{row.label}</option>)}
        </select>
      </FormField>
      <FormField label="Payment route" required>
        <select name="route" className={select} required>
          {caseType !== "deceased" ? <option value="REGULAR">Regular payroll</option> : null}<option value="OFF_CYCLE">Off-cycle payment</option><option value="INDEPENDENT">Independent settlement</option>
        </select>
      </FormField>
      <FormField label="Payment due" required><Input name="date" type="date" defaultValue={workspace.exit_date}
        min={workspace.exit_date} max={workspace.latest_due_date ?? workspace.exit_date} readOnly={!zanzibar} required /></FormField>
      <FormField label="Separation reason" required>
        <select className={select} value={reason} onChange={(event) => setReason(event.target.value)}>
          {settlementReasons.map((entry) => <option key={entry} value={entry}>{formatStatus(entry)}</option>)}
        </select>
      </FormField>
      <Field name="review" label="Employment decision and evidence reference" required />
      {caseType === "deceased" ? <>
        <Field name="payee" label="Verified recipient name" required />
        <Field name="payee_authority" label="Estate or beneficiary authority reference" required />
      </> : null}
      <Field name="prior_payroll_reference" label="Original payslip reference for a locked payroll correction" />
      {!zanzibar && workspace.paid_leave_types?.length ? <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" checked={reviewAnnualLeave} onChange={(event) => setReviewAnnualLeave(event.target.checked)} />
        Provide reviewed annual leave figures when records are incomplete
      </label> : null}
      {reviewAnnualLeave ? <>
        <FormField label="Annual leave type" required><select name="annual_leave_type" className={select} required>
          {workspace.paid_leave_types?.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select></FormField>
        <Field name="entitled_work_days" label="Days worked or entitled to work" type="number" min="0" max="366" step="1" required />
        <Field name="used_annual_leave_days" label="Annual leave already taken or paid" type="number" min="0" max="366" step="0.01" required />
        <Field name="annual_leave_evidence" label="Annual leave review evidence reference" required />
      </> : null}
      <Field name="recovery_authority" label="Lawful recovery authority or consent reference" />
      {reason.startsWith("RETIREMENT_") ? <Field name="pension" label="External pension referral reference" /> : null}
      {reason.startsWith("RETIREMENT_") && reason !== "RETIREMENT_NORMAL" ? <Field name="retirement_evidence" label="Approved retirement eligibility evidence" required /> : null}
      {["REDUNDANCY", "EMPLOYER_OTHER"].includes(reason) ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="refused" /> Unreasonable refusal of verified alternative employment</label> : null}
    </div>
    {zanzibar ? <section className="space-y-3 rounded-lg border p-4">
      <h3 className="text-sm font-semibold">Zanzibar entitlement review</h3>
      <div className={grid}>
        <Field name="zanzibar_severance" label="Reviewed severance due" type="number" step="0.01" min="0" />
        <Field name="zanzibar_daily_basic" label="Verified daily basic wage for configured redundancy calculation" type="number" step="0.01" min="0" />
        <Field name="zanzibar_leave" label="Total reviewed annual leave pay due" type="number" step="0.01" min="0" />
        <Field name="zanzibar_leave_days" label="Verified annual leave days due" type="number" step="0.01" min="0" max="366" />
        <Field name="zanzibar_leave_rate" label="Verified daily leave remuneration" type="number" step="0.01" min="0" />
        <Field name="zanzibar_notice_days" label="Reviewed notice shortfall days" type="number" step="1" min="0" max="730" />
        <Field name="zanzibar_notice_term" label="Verified notice term in days" type="number" step="1" min="0" max="730" />
        <Field name="zanzibar_evidence" label="Entitlement review evidence reference" required />
      </div>
    </section> : null}
    <section className="space-y-3 rounded-lg border p-4">
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" checked={entitlements} onChange={(event) => setEntitlements(event.target.checked)} />
        Record transport and employer gratuity entitlement
      </label>
      {entitlements ? <div className={grid}>
        {[["transport_eligible", "Transport"], ["gratuity_eligible", "Employer gratuity"]].map(([name, label]) => <FormField key={name} label={label} required>
          <select name={name} className={select} required><option value="">Choose eligibility</option>
            <option value="DUE">Due</option><option value="NOT_DUE">Not due</option>
          </select>
        </FormField>)}
        <Field name="entitlement_evidence" label="Approved evidence reference" required />
      </div> : null}
    </section>
    <section className="space-y-3 rounded-lg border p-4">
      <h3 className="text-sm font-semibold">Notice review</h3>
      <div className={grid}>
        {!zanzibar ? <>
          <FormField label="Verified employment wage basis"><select name="notice_wage_basis" className={select}>
            <option value="">Use the effective signed contract</option>
            <option value="DAILY">Daily</option><option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option>
          </select></FormField>
          <Field name="agreed_notice_days" label="Longer agreed notice in days" type="number" min="0" max="730" />
        </> : null}
        <FormField label="Notice treatment">
          <select className={select} value={notice} onChange={(event) => setNotice(event.target.value)}>
            <option value="">No adjustment recorded</option><option value="EMPLOYER_PAY">Employer pay in lieu</option>
            <option value="EMPLOYEE_RECOVERY">Authorized employee recovery</option><option value="REVIEWED_EXEMPTION">Reviewed legal exception</option>
          </select>
        </FormField>
        {notice || !zanzibar ? <Field name="notice_evidence" label="Notice evidence reference" required={Boolean(notice)} /> : null}
        {notice && notice !== "REVIEWED_EXEMPTION" ? <Field name="notice_amount" label="Reviewed notice amount" type="number" min="0.01" step="0.01" required /> : null}
      </div>
    </section>
    <section className="space-y-3 rounded-lg border p-4">
      <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold">Other earned amounts</h3>
        <Button type="button" size="sm" variant="outline" disabled={earningRows.length >= 40} onClick={() => {
          const id = next.current++
          setEarningRows((rows) => [...rows, id])
        }}>Add earning</Button></div>
      {earningRows.map((index) => <div key={index} className={grid}>
        <FormField label="Earning type" required><select required className={select} name={`kind-${index}`}>{earningKinds.map((kind) => <option value={kind} key={kind}>{formatStatus(kind)}</option>)}</select></FormField>
        <Field name={`amount-${index}`} label="Amount" type="number" step="0.01" min="0.01" required />
        <Field name={`name-${index}`} label="Description" required />
        <Field name={`reference-${index}`} label="Supporting reference" required />
        <Button type="button" size="sm" variant="ghost" onClick={() => setEarningRows((rows) => rows.filter((row) => row !== index))}>Remove earning</Button>
      </div>)}
    </section>
  </form>
}

export function SettlementPolicyForm({ submit }: { submit: Submit }) {
  return <form id="final-settlement-form" className={grid} onSubmit={(event) => {
    const { string, optional, checked } = values(event)
    const components = Object.fromEntries(componentKinds.flatMap((kind) => string(kind) ? [[kind, string(kind).toUpperCase()]] : []))
    void submit({ effective_from: string("from"), effective_to: optional("to"), authority_reference: string("reference"), jurisdiction_code: optional("jurisdiction"),
      ordinary_days_per_week: Number(string("workdays")), severance_days_per_year: Number(string("severance")),
      severance_max_years: Number(string("years")), protected_net: string("floor"),
      recovery_max_percent: string("cap"), allow_independent: checked("independent"), components,
      require_entitlement_review: checked("entitlement"),
      calculate_zanzibar_redundancy_severance: checked("zanzibar_redundancy"),
      require_service_certificate_delivery: checked("certificate"),
      payment_reminder_days: optional("reminder") == null ? undefined : Number(string("reminder")),
    })
  }}>
    <Field name="from" label="Effective from" type="date" required />
    <Field name="to" label="Effective through" type="date" />
    <Field name="reference" label="Approved legal and company review reference" required />
    <FormField label="Jurisdiction"><select className={select} name="jurisdiction">
      <option value="">Use General Payroll Settings</option><option value="TZ_MAINLAND">Tanzania Mainland</option><option value="TZ_ZANZIBAR">Zanzibar</option>
    </select></FormField>
    <Field name="workdays" label="Ordinary days worked per week" type="number" min="1" max="6" required />
    <Field name="severance" label="Severance days per completed year" type="number" min="7" max="365" defaultValue="7" required />
    <Field name="years" label="Maximum credited service years" type="number" min="10" max="100" defaultValue="10" required />
    <Field name="floor" label="Protected net pay" type="number" min="0" step="0.01" required />
    <Field name="cap" label="Maximum recovery as % of gross cash pay" type="number" min="0" max="100" step="0.0001" required />
    <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="independent" /> Allow independently evidenced settlement payments</label>
    <Field name="reminder" label="Payment reminder lead time in days" type="number" min="0" max="30" />
    <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="entitlement" /> Require transport and employer gratuity review</label>
    <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="zanzibar_redundancy" /> Calculate the Zanzibar redundancy severance minimum from the verified daily wage</label>
    <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="certificate" /> Require signed service certificate delivery before case closure</label>
    <h3 className="text-sm font-semibold sm:col-span-2">Payroll component codes</h3>
    {componentKinds.map((kind) => <Field name={kind} key={kind} label={formatStatus(kind)} />)}
  </form>
}

const claimDocuments: Record<string, string> = {
  NSSF: "Review the retirement claim form, membership and service history, retirement letter, identification and fund instructions.",
  PSSSF: "Review PS-BEN.1, retirement notice, last promotion letter, salary slip, certified banking and identification evidence, and totalization if applicable.",
  ZSSF: "Review the claim form, membership and identification evidence, retirement and applicant letters, employer request, photo and bank details.",
  OTHER: "Review the claim and supporting documents against the applicable fund’s instructions.",
}

export function PensionReferralForm({ referral, documents, submit }: {
  referral: PensionReferral | null; documents: CaseDocument[]; submit: Submit
}) {
  const nextStatus = referral?.status === "ACKNOWLEDGED" ? "CLOSED" : referral ? "ACKNOWLEDGED" : "REFERRED"
  const [status, setStatus] = React.useState(nextStatus)
  const [scheme, setScheme] = React.useState(referral?.scheme ?? "NSSF")
  const [selected, setSelected] = React.useState<number[]>([])
  const availableDocuments = documents.filter(({ id, document_type }) =>
    document_type?.startsWith("PENSION_") && !referral?.document_ids?.includes(id))
  return <form id="final-settlement-form" className={grid} onSubmit={(event) => {
    const { string, optional } = values(event)
    void submit({ expected_version: referral?.version ?? 0, status,
      scheme, reference: referral?.reference ?? string("reference"), note: string("note"),
      event_on: string("event_on"), follow_up_on: status === "CLOSED" ? undefined : optional("follow_up_on"),
      fund_reference: optional("fund_reference"), outcome: status === "CLOSED" ? string("outcome") : undefined,
      document_ids: selected.length ? selected : undefined,
    })
  }}>
    {referral ? <p className="text-sm">{referral.scheme} · {referral.reference}</p> : <>
      <FormField label="Pension scheme" required><select value={scheme} onChange={(event) => setScheme(event.target.value)} className={select} required>
        <option value="NSSF">NSSF</option><option value="PSSSF">PSSSF</option><option value="ZSSF">ZSSF</option><option value="OTHER">Other scheme</option>
      </select></FormField>
      <Field name="reference" label="Pension referral reference" required />
    </>}
    {referral ? <FormField label="Referral action" required>
      <select value={status} onChange={(event) => setStatus(event.target.value)} className={select} required>
        <option value={referral.status}>Record follow-up</option>
        <option value={nextStatus}>{formatStatus(nextStatus)}</option>
      </select>
    </FormField> : null}
    <p className="text-sm text-muted-foreground sm:col-span-2">{claimDocuments[scheme]}</p>
    {!availableDocuments.length && !referral ? <p className="text-sm text-muted-foreground sm:col-span-2">
      Upload the claim documents in Offboarding with a document type beginning with PENSION_, such as PENSION_CLAIM.
    </p> : null}
    <FormField label="Link documents from the offboarding case" required={!referral}>
      <select className="min-h-24 rounded-md border border-input bg-background px-3 py-2 text-sm" multiple
        required={!referral} value={selected.map(String)}
        onChange={(event) => setSelected(Array.from(event.target.selectedOptions, (entry) => Number(entry.value)))}>
        {availableDocuments.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
      </select>
    </FormField>
    <Field name="event_on" label="Date submitted or updated" type="date" required />
    {status !== "CLOSED" ? <Field name="follow_up_on" label="Next follow-up date" type="date" defaultValue={referral?.follow_up_on ?? undefined} /> : null}
    <Field name="fund_reference" label="Fund acknowledgement or decision reference" defaultValue={referral?.fund_reference ?? undefined} required={status !== "REFERRED"} />
    {status === "CLOSED" ? <FormField label="Fund outcome" required>
      <select className={select} name="outcome" defaultValue="" required>
        <option value="">Select outcome</option>
        {["ACCEPTED", "RETURNED", "DECLINED", "WITHDRAWN"].map((outcome) => <option value={outcome} key={outcome}>{formatStatus(outcome)}</option>)}
      </select>
    </FormField> : null}
    <Field name="note" label="Handoff or follow-up evidence" required />
  </form>
}

export function CertificateDeliveryForm({ documents, submit }: { documents: CaseDocument[]; submit: Submit }) {
  const eligible = documents.filter(({ document_type }) => document_type === "SIGNED_SERVICE_CERTIFICATE")
  return <form id="final-settlement-form" className={grid} onSubmit={(event) => {
    const { string } = values(event)
    void submit({ document_id: Number(string("document_id")), signed_on: string("signed_on"),
      delivered_on: string("delivered_on"), delivery_reference: string("delivery_reference") })
  }}>
    <p className="text-sm text-muted-foreground sm:col-span-2">Upload the signed PDF in Offboarding documents with document type SIGNED_SERVICE_CERTIFICATE.</p>
    <FormField label="Signed service certificate" required><select name="document_id" className={select} defaultValue="" required>
      <option value="">Select signed certificate</option>
      {eligible.map(({ id, title }) => <option value={id} key={id}>{title}</option>)}
    </select></FormField>
    <Field name="signed_on" label="Signed on" type="date" required />
    <Field name="delivered_on" label="Delivered on" type="date" required />
    <Field name="delivery_reference" label="Delivery receipt or acknowledgement reference" required />
  </form>
}

export function SettlementWithholdingReview({ version, payments, submit }: { version: Version; payments: Payment[]; submit: Submit }) {
  const reversed = new Set(payments.map(({ reverses_id }) => reverses_id))
  const active = payments.filter(({ id, kind }) => kind === "PAYMENT" && !reversed.has(id))
  const months = [...new Set(active.map(({ paid_on }) => paid_on.slice(0, 7)))].sort()
  const report = version.calculation.report
  const schemes = (report?.statutory ?? []).filter(({ scheme_type, generates_liability }) => generates_liability !== false && ["INCOME_TAX", "PENSION"].includes(scheme_type))
  const rows = schemes.flatMap((scheme) => months.map((month) => ({ scheme, month })))
  const nonCash = version.calculation.lines
    .filter(({ category }) => category === "NON_CASH_BENEFIT")
    .reduce((total, item) => total.plus(item.amount), new Decimal(0)).toFixed(2)
  return <form id="final-settlement-form" className="space-y-4" onSubmit={(event) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const get = (key: string) => String(data.get(key) ?? "").trim()
    void submit({
      settlement_ids: active.map(({ id }) => id), evidence_reference: get("evidence_reference"),
      later_payroll_reference: get("later_payroll_reference") || undefined,
      allocations: rows.map(({ scheme, month }, index) => ({
        scheme_code: scheme.scheme_code, month, eligible_base: get(`base-${index}`),
        employee_amount: get(`employee-${index}`), employer_amount: get(`employer-${index}`),
        ...(scheme.paye_special && {
          separate_taxable_base: get(`special-base-${index}`), separate_paye_withheld: get(`special-withheld-${index}`),
        }),
        ...(scheme.scheme_type === "INCOME_TAX" && {
          basic_pay: get(`basic-${index}`), gross_pay: get(`gross-${index}`), non_cash_benefits: get(`benefits-${index}`),
          non_statutory_pre_tax: get(`pretax-${index}`),
        }),
      })),
    })
  }}>
    <p className="text-sm text-muted-foreground">Allocate the approved withholding and earnings across the verified payment months. The allocations must add up to the settlement totals.</p>
    {rows.map(({ scheme, month }, index) => {
      const single = months.length === 1
      return <fieldset key={`${scheme.scheme_code}:${month}`} className="grid gap-3 rounded-md border p-3 sm:grid-cols-2">
        <legend className="px-1 text-sm font-medium">{scheme.scheme_code} · {month}</legend>
        <FormField label="Eligible base" required><Input name={`base-${index}`} inputMode="decimal" required defaultValue={single ? scheme.pay_cycle?.eligible_base ?? scheme.base_amount : undefined} /></FormField>
        <FormField label="Employee withholding" required><Input name={`employee-${index}`} inputMode="decimal" required defaultValue={single ? scheme.employee_amount : undefined} /></FormField>
        <FormField label="Employer contribution" required><Input name={`employer-${index}`} inputMode="decimal" required defaultValue={single || scheme.employer_amount === "0.00" ? scheme.employer_amount : undefined} /></FormField>
        {scheme.paye_special && <>
          <FormField label="Separately assessed taxable base" required><Input name={`special-base-${index}`} inputMode="decimal" required defaultValue={single ? scheme.paye_special.taxable_base : undefined} /></FormField>
          <FormField label="Separately assessed withholding" required><Input name={`special-withheld-${index}`} inputMode="decimal" required defaultValue={single ? scheme.paye_special.withholding : undefined} /></FormField>
        </>}
        {scheme.scheme_type === "INCOME_TAX" && <>
          <FormField label="Basic pay" required><Input name={`basic-${index}`} inputMode="decimal" required defaultValue={single ? version.calculation.basicSalary : undefined} /></FormField>
          <FormField label="Gross pay" required><Input name={`gross-${index}`} inputMode="decimal" required defaultValue={single ? version.calculation.grossSalary : undefined} /></FormField>
          <FormField label="Non-cash benefits" required><Input name={`benefits-${index}`} inputMode="decimal" required defaultValue={single || nonCash === "0.00" ? nonCash : undefined} /></FormField>
          <FormField label="Other pre-tax deductions" required><Input name={`pretax-${index}`} inputMode="decimal" required defaultValue={single || !Number(report?.nonStatutoryPreTax) ? report?.nonStatutoryPreTax ?? "0" : undefined} /></FormField>
        </>}
      </fieldset>
    })}
    <FormField label="Review evidence reference" required><Input name="evidence_reference" maxLength={300} required /></FormField>
    <FormField label="Later payroll reconciliation reference"><Input name="later_payroll_reference" maxLength={300} /></FormField>
  </form>
}

export function SettlementPaymentForm({ payments, payeeAuthority, submit }: { payments: Payment[]; payeeAuthority?: string; submit: Submit }) {
  const [kind, setKind] = React.useState("PAYMENT")
  const [original, setOriginal] = React.useState<Payment>()
  const reversalOptions = payments.filter((row) => row.kind === "PAYMENT" && !payments.some((entry) => entry.reverses_id === row.id))
  return <form id="final-settlement-form" className={grid} onSubmit={(event) => {
    const { string, optional } = values(event)
    void submit({
      kind, amount: kind === "FAILURE" ? "0.00" : kind === "REVERSAL" ? original?.amount : string("amount"),
      paid_on: string("date"), reference: string("reference"), evidence: string("evidence"),
      reverses_id: kind === "REVERSAL" ? original?.id : undefined,
      payee_authority_reference: kind === "PAYMENT" ? optional("payee_authority_reference") : undefined,
    })
  }}>
    <FormField label="Payment event" required><select className={select} value={kind} onChange={(event) => setKind(event.target.value)}>
      <option value="PAYMENT">Payment confirmed</option><option value="FAILURE">Payment failed</option><option value="REVERSAL">Payment reversed</option>
    </select></FormField>
    <Field name="date" label="Evidence date" type="date" required />
    {kind === "PAYMENT" ? <Field name="amount" label="Confirmed amount" type="number" step="0.01" min="0.01" required /> : null}
    {kind === "REVERSAL" ? <FormField label="Payment to reverse" required><select className={select} required value={original?.id ?? ""} onChange={(event) => setOriginal(reversalOptions.find((row) => row.id === Number(event.target.value)))}>
      <option value="">Select payment</option>{reversalOptions.map((row) => <option value={row.id} key={row.id}>{row.reference} · {row.amount}</option>)}
    </select></FormField> : null}
    <Field name="reference" label="Bank or payment evidence reference" required />
    <Field name="evidence" label="Evidence location or receipt reference" required />
    {kind === "PAYMENT" && payeeAuthority ? <>
      <p className="text-sm text-muted-foreground sm:col-span-2">Approved payee authority {payeeAuthority}</p>
      <Field name="payee_authority_reference" label="Authority reference verified from the payment evidence" required />
    </> : null}
  </form>
}
