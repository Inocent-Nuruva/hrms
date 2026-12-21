"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { adminRequest, downloadAdminBlob, fileToBase64UploadDto } from "@/lib/admin-api"
import { saveBlob } from "@/lib/contracts-api"
import { formatDate, readToken, useSetupData } from "./payroll-setup/payroll-setup-kit"

const path = "/api/payroll/paye-certificates/employees"
type Evidence = { through: string; evidence_hash: string; gross_payments: string; non_cash_benefits: string; paye_withheld: string; currency: string }
type Summary = {
  id: number; tax_year: number; through: string; reference: string; issued_at: string | null
  authority_reference: string; evidence: Omit<Evidence, "evidence_hash">
  prepared_by: number; rejected_at: string | null; superseded_at: string | null; served_at: string | null
}

export function PayrollPayeCertificates({ canPrepare, canApprove, membershipId }: {
  canPrepare: boolean; canApprove: boolean; membershipId?: number | null
}) {
  const [search, setSearch] = React.useState("")
  const [employee, setEmployee] = React.useState("")
  const [year, setYear] = React.useState(String(Number(new Intl.DateTimeFormat("en", { timeZone: "Africa/Dar_es_Salaam", year: "numeric" }).format(new Date())) - 1))
  const [through, setThrough] = React.useState("")
  const [preview, setPreview] = React.useState<Evidence | null>(null)
  const [file, setFile] = React.useState<File | null>(null)
  const [error, setError] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [delivery, setDelivery] = React.useState<number | null>(null)
  const searchKey = React.useDeferredValue(search)
  const options = useSetupData((token) => adminRequest<{ employees: Array<{ id: number; label: string }> }>(
    `/api/payroll/statutory-corrections/paye/inputs/options?${new URLSearchParams({ search: searchKey })}`, { token },
  ), true, searchKey)
  const records = useSetupData((token) => adminRequest<Summary[]>(`${path}/${employee}`, { token }), Boolean(employee), employee)
  const period = { year: Number(year), ...(through && { through }) }

  async function act(callback: () => Promise<void>) {
    setBusy(true)
    setError("")
    try { await callback() }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not complete the certificate action.") }
    finally { setBusy(false) }
  }

  return <div className="space-y-4">
    <FormField label="Find employee"><Input value={search} disabled={busy} onChange={(event) => setSearch(event.target.value)} /></FormField>
    <FormField label="Employee">
      <select className="h-9 w-full rounded border border-input bg-background px-2" value={employee} disabled={busy}
        onChange={(event) => { setEmployee(event.target.value); setPreview(null); setFile(null); setDelivery(null) }}>
        <option value="">Select employee</option>
        {options.data?.employees.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
      </select>
    </FormField>
    {(error || options.error || (employee && records.error)) && <p role="alert" className="text-sm text-destructive">{error || options.error || records.error}</p>}
    {canPrepare && employee && <form className="space-y-3 rounded border p-3" onSubmit={(event) => {
      event.preventDefault()
      if (!file || !preview) return
      const values = new FormData(event.currentTarget)
      void act(async () => {
        const upload = await fileToBase64UploadDto(file)
        await adminRequest(`${path}/${employee}`, { token: readToken(), method: "POST", body: {
          ...period, reference: values.get("reference"), authority_reference: values.get("authority_reference"),
          evidence_hash: preview.evidence_hash, pdf_base64: upload.fileString,
        } })
        setPreview(null); setFile(null); void records.reload()
      })
    }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="PAYE year" required><Input type="number" min={1900} max={2199} value={year} disabled={busy} onChange={(event) => { setYear(event.target.value); setPreview(null) }} /></FormField>
        <FormField label="Leaver certificate date" hint="Leave blank to use the completed year or today for a leaver."><Input type="date" value={through} disabled={busy} onChange={(event) => { setThrough(event.target.value); setPreview(null) }} /></FormField>
      </div>
      <Button type="button" variant="outline" disabled={busy || !/^\d{4}$/.test(year)} onClick={() => void act(async () => {
        setPreview(null)
        setPreview(await adminRequest<Evidence>(`${path}/${employee}/preview`, { token: readToken(), method: "POST", body: period }))
      })}>Check verified totals</Button>
      {preview && <>
        <p role="status" className="text-sm">Through {formatDate(preview.through)} · Gross {preview.currency} {preview.gross_payments} · Benefits {preview.non_cash_benefits} · PAYE {preview.paye_withheld}</p>
        <FormField label="Certificate reference" required><Input name="reference" maxLength={100} required /></FormField>
        <FormField label="Form or authority reference" required><Input name="authority_reference" maxLength={300} required /></FormField>
        <FormField label="Completed prescribed certificate PDF" required><Input type="file" accept="application/pdf,.pdf" required onChange={(event) => setFile(event.target.files?.[0] ?? null)} /></FormField>
        <Button type="submit" disabled={busy || !file}>Send for review</Button>
      </>}
    </form>}
    {records.data?.map((record) => <section key={record.id} className="space-y-2 rounded border p-3">
      <p className="text-sm font-medium">{record.tax_year} · {record.reference}</p>
      <p className="text-sm">Through {formatDate(record.through)} · Gross {record.evidence.currency} {record.evidence.gross_payments} · Benefits {record.evidence.non_cash_benefits} · PAYE {record.evidence.paye_withheld}</p>
      <p className="text-sm text-muted-foreground">{record.authority_reference}</p>
      <p className="text-sm text-muted-foreground">{record.superseded_at ? "Superseded" : record.rejected_at ? "Rejected" : record.issued_at ? record.served_at ? `Delivered ${formatDate(record.served_at)}` : "Issued" : "Awaiting review"}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy} onClick={() => void act(async () => {
          const { blob, filename } = await downloadAdminBlob(`${path}/${employee}/${record.id}/download`, readToken(), `paye-certificate-${record.id}.pdf`)
          saveBlob(blob, filename)
        })}>Download PDF</Button>
        {canApprove && !record.issued_at && !record.rejected_at && record.prepared_by !== membershipId &&
          (["ISSUE", "REJECT"] as const).map((action) => <Button key={action} variant="outline" disabled={busy} onClick={() => void act(async () => {
            await adminRequest(`${path}/${employee}/${record.id}/decision`, { token: readToken(), method: "POST", body: { action } })
            void records.reload()
          })}>{action === "ISSUE" ? "Approve and issue" : "Reject"}</Button>)}
        {canApprove && record.issued_at && !record.served_at && <Button variant="outline" onClick={() => setDelivery(record.id)}>Record delivery</Button>}
      </div>
      {delivery === record.id && <form className="space-y-2" onSubmit={(event) => {
        event.preventDefault()
        const body = Object.fromEntries(new FormData(event.currentTarget))
        void act(async () => {
          await adminRequest(`${path}/${employee}/${record.id}/delivery`, { token: readToken(), method: "POST", body })
          setDelivery(null); void records.reload()
        })
      }}>
        <FormField label="Delivered on" required><Input name="served_on" type="date" required /></FormField>
        <FormField label="Delivery evidence reference" required><Input name="reference" maxLength={300} required /></FormField>
        <Button type="submit" disabled={busy}>Save delivery evidence</Button>
      </form>}
    </section>)}
  </div>
}

export function MyPayeCertificates({ token }: { token: string }) {
  const [error, setError] = React.useState("")
  const [downloading, setDownloading] = React.useState<number | null>(null)
  const result = useSetupData(() => adminRequest<Array<Pick<Summary, "id" | "tax_year" | "reference">>>("/api/me/finance/paye-certificates", { token }), Boolean(token), token)
  if (!result.data?.length && !result.error) return null
  return <section className="space-y-2 rounded-lg border p-4">
    <h3 className="font-medium">PAYE withholding certificates</h3>
    {(error || result.error) && <p role="alert" className="text-sm text-destructive">{error || result.error}</p>}
    {result.data?.map(({ id, tax_year, reference }) => <div key={id} className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-sm">{tax_year} · {reference}</span>
      <Button variant="outline" disabled={downloading !== null} onClick={() => {
        setDownloading(id); setError("")
        void downloadAdminBlob(`/api/me/finance/paye-certificates/${id}/download`, token, `paye-certificate-${id}.pdf`)
          .then(({ blob, filename }) => saveBlob(blob, filename))
          .catch((cause) => setError(cause instanceof Error ? cause.message : "Could not download the certificate."))
          .finally(() => setDownloading(null))
      }}>Download PDF</Button>
    </div>)}
  </section>
}
