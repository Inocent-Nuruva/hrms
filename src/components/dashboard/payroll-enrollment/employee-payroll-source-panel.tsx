"use client"

import * as React from "react"
import Link from "next/link"
import { ProfileErrorState, ProfileInfoCard, ProfileLoadingState, ProfileNotice } from "@/components/dashboard/employee-profile/profile-kit"
import { FormGrid, SelectField, formatDate, humanize, useSetupData, readToken } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { Button } from "@/components/ui/button"
import { DateInput } from "@/components/ui/date-input"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { adminRequest } from "@/lib/admin-api"
import { EMPLOYMENT_TAX_CATEGORIES, TAX_RESIDENCY_CODES } from "./payroll-enrollment-kit"

type DatedRecord = { id: number; effectiveFrom: string; effectiveTo: string | null; version: number }
type TaxDetails = DatedRecord & { taxResidencyCode: string; employmentTaxCategory: string }
type Membership = DatedRecord & {
  schemeCode: string
  membershipNumber: string | null
  verificationReference: string | null
  exceptionReference: string | null
  verifiedAt: string | null
  loanStatement?: { balance_as_of: string; outstanding_amount: string; authority_reference: string } | null
}
type SourceData = { taxDetails: TaxDetails[]; memberships: Membership[]; schemes: { code: string; name: string; schemeType: string }[]; maskedTin: string | null; payrollNumber: string; externalPayrollNumber: string | null }
type Editor =
  | { kind: "tax"; record?: TaxDetails }
  | { kind: "membership"; record?: Membership }
  | { kind: "verify"; record: Membership }
  | { kind: "number"; record?: undefined; externalPayrollNumber: string | null }

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Dar_es_Salaam" }).format(new Date())
const dates = (record: DatedRecord) => `${formatDate(record.effectiveFrom)}${record.effectiveTo ? ` to ${formatDate(record.effectiveTo)}` : " onward"}`

export function EmployeePayrollSourcePanel({ employeeId, employeeNumber, sourceSection, canEdit, onChanged }: {
  employeeId: number; employeeNumber?: string; sourceSection?: string | null; canEdit: boolean; onChanged: () => void
}) {
  const path = `/api/payroll/employees/${employeeId}/source-data`
  const { data, reload, error, loading } = useSetupData((token) => adminRequest<SourceData>(path, { token }))
  const [editor, setEditor] = React.useState<Editor | null>(null)
  const loaded = !!data
  React.useEffect(() => {
    if (loaded && sourceSection) document.getElementById(sourceSection)?.scrollIntoView({ block: "start" })
  }, [loaded, sourceSection])
  if (!data) return loading ? <ProfileLoadingState label="Loading employee payroll records…" /> :
    <ProfileErrorState message={error ?? "Employee payroll records could not be loaded."} onRetry={() => void reload()} />

  return (
    <>
      {editor && <SourceEditor key={`${editor.kind}:${editor.record?.id ?? "new"}`} editor={editor} path={path} schemes={data.schemes}
        onClose={() => setEditor(null)} onSaved={() => { setEditor(null); void reload(); onChanged() }} />}
      <ProfileInfoCard title="Payroll Identifier" actions={canEdit ? <Button appearance="secondary" onClick={() => setEditor({ kind: "number", externalPayrollNumber: data.externalPayrollNumber })}>Edit external identifier</Button> : null}>
        <p className="text-sm">{data.payrollNumber} · {data.externalPayrollNumber ? "External payroll identifier" : "Employee number"}</p>
      </ProfileInfoCard>
      <div id="tax-details" className="scroll-mt-24">
        <ProfileInfoCard title="Tax Details" actions={canEdit ? <Button appearance="secondary" onClick={() => setEditor({ kind: "tax" })}>Add dated tax details</Button> : null}>
          <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
            <span>Verified TIN · {data.maskedTin ?? "Required when PAYE applies"}</span>
            {employeeNumber ? <Link className="text-primary underline" href={`/dashboard/employees/profile/${encodeURIComponent(employeeNumber)}?missing=identifications`}>Open identifications</Link> : null}
          </div>
          <ul className="divide-y divide-border">
            {data.taxDetails.map((record) => <li key={record.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span>{humanize(record.taxResidencyCode)} · {humanize(record.employmentTaxCategory)} · {dates(record)}</span>
              {canEdit ? <Button appearance="secondary" onClick={() => setEditor({ kind: "tax", record })}>Edit tax details</Button> : null}
            </li>)}
          </ul>
          {!data.taxDetails.length ? <p className="text-sm text-muted-foreground">No tax details recorded.</p> : null}
        </ProfileInfoCard>
      </div>
      <div id="statutory-memberships" className="scroll-mt-24">
        <ProfileInfoCard title="Statutory Memberships" actions={canEdit ? <Button appearance="secondary" onClick={() => setEditor({ kind: "membership" })}>Add membership</Button> : null}>
          <ul className="divide-y divide-border">
            {data.memberships.map((record) => <li key={record.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <div><p>{record.schemeCode} · {record.membershipNumber ?? "No membership number"} · {record.verifiedAt ? "Verified" : "Awaiting verification"}</p><p className="text-muted-foreground">{dates(record)}</p></div>
              {record.loanStatement && <p className="text-muted-foreground">Authority balance {record.loanStatement.outstanding_amount} as of {formatDate(record.loanStatement.balance_as_of)} ({record.loanStatement.authority_reference})</p>}
              {canEdit ? <div className="flex gap-2">
                <Button appearance="secondary" onClick={() => setEditor({ kind: "membership", record })}>Edit membership</Button>
                <Button appearance="secondary" onClick={() => setEditor({ kind: "verify", record })}>{record.verifiedAt && data.schemes.some(({ code, schemeType }) => code === record.schemeCode && schemeType === "STUDENT_LOAN") ? "Record loan statement" : record.verifiedAt ? "Review verification" : "Verify membership"}</Button>
              </div> : null}
            </li>)}
          </ul>
          {!data.memberships.length ? <p className="text-sm text-muted-foreground">No statutory memberships recorded.</p> : null}
        </ProfileInfoCard>
      </div>
    </>
  )
}

function SourceEditor({ editor, path, schemes, onClose, onSaved }: { editor: Editor; path: string; schemes: SourceData["schemes"]; onClose: () => void; onSaved: () => void }) {
  const { record, kind } = editor
  const [start, setStart] = React.useState(() => record?.effectiveFrom ?? today())
  const [end, setEnd] = React.useState(record?.effectiveTo ?? "")
  const [residency, setResidency] = React.useState(kind === "tax" ? editor.record?.taxResidencyCode ?? "" : "")
  const [category, setCategory] = React.useState(kind === "tax" ? editor.record?.employmentTaxCategory ?? "" : "")
  const [scheme, setScheme] = React.useState(kind === "membership" ? editor.record?.schemeCode ?? "" : "")
  const [number, setNumber] = React.useState(kind === "number" ? editor.externalPayrollNumber ?? "" : "")
  const studentLoan = kind === "verify" && schemes.some(({ code, schemeType }) => code === editor.record.schemeCode && schemeType === "STUDENT_LOAN")
  const [reference, setReference] = React.useState(kind === "verify" && !studentLoan ? editor.record.verificationReference ?? "" : "")
  const [exception, setException] = React.useState(kind === "verify" ? editor.record.exceptionReference ?? "" : "")
  const [loanOutstanding, setLoanOutstanding] = React.useState("")
  const [loanAsOf, setLoanAsOf] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")
  const dated = { effective_from: start, effective_to: end || null, expected_version: record?.version }
  const schemeOptions = schemes.map(({ code, name }) => ({ value: code, label: `${code} · ${name}` }))
  if (scheme && !schemeOptions.some((option) => option.value === scheme)) schemeOptions.push({ value: scheme, label: scheme })

  async function save(event: React.FormEvent) {
    event.preventDefault()
    const token = readToken()
    if (!token || busy) return
    setBusy(true)
    setError("")
    try {
      if (kind === "number") {
        await adminRequest(`${path}/identifier`, { token, method: "PUT", body: { external_payroll_number: number.trim() || null, expected_external_payroll_number: editor.externalPayrollNumber } })
      } else if (kind === "verify") {
        await adminRequest(`${path}/memberships/${editor.record.id}/verify`, {
          token, method: "POST", body: { expected_version: editor.record.version, verification_reference: reference.trim(), exception_reference: exception.trim() || null,
            ...(studentLoan && loanOutstanding && loanAsOf ? { loan_outstanding: loanOutstanding, loan_balance_as_of: loanAsOf } : {}),
          },
        })
      } else {
        const target = kind === "tax" ? "tax-details" : "memberships"
        const body = kind === "tax"
          ? { ...dated, tax_residency_code: residency, employment_tax_category: category }
          : { ...dated, scheme_code: scheme, ...(number.trim() ? { membership_number: number.trim() } : {}) }
        await adminRequest(`${path}/${target}${record ? `/${record.id}` : ""}`, { token, method: record ? "PUT" : "POST", body })
      }
      onSaved()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The employee payroll record could not be saved.")
    } finally {
      setBusy(false)
    }
  }

  const recordingStatement = kind === "verify" && studentLoan && !!editor.record.verifiedAt
  const missingStatementField = studentLoan && (recordingStatement || loanOutstanding !== "" || !!loanAsOf) && (loanOutstanding === "" || !loanAsOf)
  const incomplete = kind === "number" ? false : kind === "verify" ? !reference.trim() || missingStatementField : !start || (!!end && end < start) || (kind === "tax" ? !residency || !category : !scheme)
  return (
    <ProfileInfoCard title={kind === "number" ? "External payroll identifier" : kind === "verify" ? recordingStatement ? `Record ${editor.record.schemeCode} loan statement` : `Verify ${editor.record.schemeCode} membership` : kind === "tax" ? "Dated tax details" : "Statutory membership"}>
      <form className="space-y-3" onSubmit={save}>
        {error ? <ProfileNotice tone="danger">{error}</ProfileNotice> : null}
        <FormGrid>
          {kind === "number" ? <FormField label="External payroll identifier" hint="Leave blank to use the employee number."><Input value={number} maxLength={60} onChange={(event) => setNumber(event.target.value)} /></FormField> : kind === "verify" ? <>
            <FormField label={studentLoan ? "Authority reference" : "Verification reference"} required><Input value={reference} onChange={(event) => setReference(event.target.value)} maxLength={160} /></FormField>
            {!recordingStatement && <FormField label="Approved exception reference"><Input value={exception} onChange={(event) => setException(event.target.value)} maxLength={160} /></FormField>}
            {studentLoan && <>
              <FormField label="Outstanding balance" required={recordingStatement} hint="Enter zero when the authority confirms clearance or issues a stop order."><Input type="number" min="0" step="0.01" value={loanOutstanding} onChange={(event) => setLoanOutstanding(event.target.value)} /></FormField>
              <FormField label="Balance as of" required={recordingStatement} hint="Use the date through which the authority statement includes payments."><DateInput value={loanAsOf} onValueChange={setLoanAsOf} /></FormField>
            </>}
          </> : <>
            {kind === "tax" ? <>
              <SelectField label="Tax residency" required value={residency} onChange={setResidency} options={TAX_RESIDENCY_CODES.map((value) => ({ value, label: humanize(value) }))} />
              <SelectField label="Employment tax category" required value={category} onChange={setCategory} options={EMPLOYMENT_TAX_CATEGORIES.map((value) => ({ value, label: humanize(value) }))} />
            </> : <>
              <SelectField label="Scheme" required value={scheme} onChange={setScheme} options={schemeOptions} />
              <FormField label="Membership number" hint={editor.record?.membershipNumber ? `Leave blank to keep ${editor.record.membershipNumber}.` : undefined}>
                <Input value={number} onChange={(event) => setNumber(event.target.value)} maxLength={100} />
              </FormField>
            </>}
            <FormField label="Effective from" required><DateInput value={start} onValueChange={setStart} /></FormField>
            <FormField label="Effective to"><DateInput value={end} onValueChange={setEnd} /></FormField>
          </>}
        </FormGrid>
        <div className="flex gap-2">
          <Button type="submit" appearance="primary" disabled={busy || incomplete}>{recordingStatement ? "Save verified statement" : kind === "verify" ? "Confirm verification" : "Save"}</Button>
          <Button type="button" appearance="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </ProfileInfoCard>
  )
}
