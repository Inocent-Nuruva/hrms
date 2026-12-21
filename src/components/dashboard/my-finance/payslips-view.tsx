"use client"

import { payrollProrationFields } from "@/components/dashboard/payroll-proration-fields"

import * as React from "react"
import {
  ArrowDownload20Regular,
  ArrowLeft20Regular,
  ArrowRight20Regular,
  DocumentText20Regular,
  Eye20Regular,
  Print20Regular,
} from "@fluentui/react-icons"

import { ProfileErrorState, ProfileInfoCard, ProfileLoadingState, ProfileNotice } from "@/components/dashboard/employee-profile/profile-kit"
import { ProfileRecordEmpty, RecordFieldGrid, RecordTag } from "@/components/dashboard/employee-profile/profile-record-views"
import { SetupTable, type SetupColumn } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { DateInput } from "@/components/ui/date-input"
import { FluentSelect } from "@/components/ui/fluent-select"
import { toast } from "@/components/ui/fluent-toast-store"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import {
  FINANCE_EARNING_CATEGORIES,
  formatFinanceDate,
  formatFinanceMoney,
  formatPayslipPeriod,
  myFinanceApi,
  type FinancePaymentStatus,
  type FinancePayslip,
  type FinancePayslipPage,
  type FinanceSalaryLine,
} from "@/lib/my-finance-api"

const PAGE_SIZE = 15
const EMPTY_FILTERS = { year: "", month: "", from: "", to: "", paymentStatus: "", search: "" }
const MONTH_OPTIONS = Array.from({ length: 12 }, (_, index) => ({
  value: String(index + 1),
  label: new Intl.DateTimeFormat(undefined, { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, index, 1))),
}))
const PAYMENT_STATES: Record<FinancePaymentStatus, { label: string; tone: "success" | "warning" | "danger" }> = {
  PAID: { label: "Paid", tone: "success" },
  PENDING: { label: "Pending", tone: "warning" },
  FAILED: { label: "Failed", tone: "danger" },
}

export function FinancePaymentTag({ status }: { status: FinancePaymentStatus }) {
  const state = PAYMENT_STATES[status]
  return <RecordTag tone={state.tone}>{state.label}</RecordTag>
}

type QueryResult<T> = { data: T; error?: never } | { error: string; data?: never }

function messageOf(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

export function MyFinancePayslips({ token }: { token: string }) {
  const [draft, setDraft] = React.useState(EMPTY_FILTERS)
  const [filters, setFilters] = React.useState(EMPTY_FILTERS)
  const [page, setPage] = React.useState(1)
  const [revision, setRevision] = React.useState(0)
  const [filterError, setFilterError] = React.useState<string | null>(null)
  const [loaded, setLoaded] = React.useState<({ token: string; key: string } & QueryResult<FinancePayslipPage>) | null>(null)
  const [selected, setSelected] = React.useState<{ token: string; row: FinancePayslip } | null>(null)
  const reportKey = JSON.stringify([filters, page, revision])
  const result = loaded?.token === token && loaded.key === reportKey ? loaded : null

  React.useEffect(() => {
    const abort = new AbortController()
    myFinanceApi.listPayslips(token, {
      year: filters.year ? Number(filters.year) : undefined,
      month: filters.month ? Number(filters.month) : undefined,
      from: filters.from,
      to: filters.to,
      payment_status: filters.paymentStatus ? filters.paymentStatus as FinancePaymentStatus : undefined,
      search: filters.search,
      page,
      limit: PAGE_SIZE,
    }, abort.signal).then(
      (data) => { if (!abort.signal.aborted) setLoaded({ token, key: reportKey, data }) },
      (cause) => { if (!abort.signal.aborted) setLoaded({ token, key: reportKey, error: messageOf(cause, "Payslips could not be loaded.") }) },
    )
    return () => abort.abort()
  }, [filters, page, reportKey, token])

  function setField(key: keyof typeof draft, value: string) {
    setDraft((current) => ({ ...current, [key]: value }))
    setFilterError(null)
  }

  function applyFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (draft.year && (!/^\d{4}$/.test(draft.year) || Number(draft.year) < 1900 || Number(draft.year) > 2199)) {
      setFilterError("Enter a payroll year from 1900 to 2199.")
      return
    }
    if (draft.from && draft.to && draft.from > draft.to) {
      setFilterError("The end date must be on or after the start date.")
      return
    }
    setPage(1)
    setFilters({ ...draft, search: draft.search.trim() })
  }

  function clearFilters() {
    setDraft(EMPTY_FILTERS)
    setFilters(EMPTY_FILTERS)
    setFilterError(null)
    setPage(1)
  }

  const pageCount = Math.max(1, Math.ceil((result?.data?.total ?? 0) / (result?.data?.limit ?? PAGE_SIZE)))
  const rows = result?.data?.items ?? []
  const columns: SetupColumn<FinancePayslip>[] = [
    { key: "period", header: "Payroll period", cell: (row) => <div>
      <div className="font-semibold text-foreground">{formatPayslipPeriod(row)}</div>
      <div className="text-xs text-muted-foreground">{row.reference}</div>
    </div> },
    { key: "gross", header: "Gross salary", numeric: true, cell: (row) => formatFinanceMoney(row.grossSalary, row.currency) },
    { key: "deductions", header: "Deductions", numeric: true, cell: (row) => formatFinanceMoney(row.totalDeductions, row.currency) },
    { key: "net", header: "Net salary", numeric: true, cell: (row) => <span className="font-semibold">{formatFinanceMoney(row.netSalary, row.currency)}</span> },
    { key: "status", header: "Payment", cell: (row) => <FinancePaymentTag status={row.paymentStatus} /> },
    { key: "date", header: "Payment date", cell: (row) => formatFinanceDate(row.paymentDate) },
    { key: "open", header: "Actions", cell: (row) => <Button appearance="subtle" size="sm" icon={<Eye20Regular aria-hidden="true" />}
      aria-label={`View payslip for ${formatPayslipPeriod(row)}`} onClick={() => setSelected({ token, row })}>
      Details
    </Button> },
  ]

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <ProfileInfoCard title="Find payslips">
        <form aria-label="Payslip filters" onSubmit={applyFilters} className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <FormField label="Search payslips">
            <Input type="search" value={draft.search} maxLength={80} onChange={(_event, data) => setField("search", data.value)} />
          </FormField>
          <FormField label="Year">
            <Input inputMode="numeric" value={draft.year} maxLength={4} onChange={(_event, data) => setField("year", data.value)} />
          </FormField>
          <FormField label="Month">
            <FluentSelect ariaLabel="Month" options={[{ value: "", label: "All months" }, ...MONTH_OPTIONS]}
              value={draft.month} onChange={(value) => setField("month", value)} />
          </FormField>
          <FormField label="From date">
            <DateInput className="min-w-0 max-w-none" value={draft.from} onValueChange={(value) => setField("from", value)} />
          </FormField>
          <FormField label="To date">
            <DateInput className="min-w-0 max-w-none" value={draft.to} onValueChange={(value) => setField("to", value)} />
          </FormField>
          <FormField label="Payment status">
            <FluentSelect ariaLabel="Payment status" value={draft.paymentStatus} onChange={(value) => setField("paymentStatus", value)}
              options={[{ value: "", label: "All statuses" }, ...Object.entries(PAYMENT_STATES).map(([value, state]) => ({ value, label: state.label }))]} />
          </FormField>
          {filterError ? <div className="sm:col-span-full"><ProfileNotice tone="danger">{filterError}</ProfileNotice></div> : null}
          <div className="flex flex-wrap justify-end gap-2 sm:col-span-full">
            <Button appearance="secondary" type="button" onClick={clearFilters}>Clear filters</Button>
            <Button appearance="primary" type="submit">Apply filters</Button>
          </div>
        </form>
      </ProfileInfoCard>

      {!result ? <ProfileLoadingState label="Loading payslips…" />
        : result.error ? <ProfileErrorState message={result.error} onRetry={() => setRevision((value) => value + 1)} />
        : !rows.length ? <ProfileRecordEmpty title="Payslips" message={Object.values(filters).some(Boolean)
            ? "No published payslips match these filters." : "Your published payslips will appear here."} />
        : <SetupTable rows={rows} columns={columns} rowKey={(row) => row.id} ariaLabel="My payslips" tableClassName="!min-w-[54rem]" />}

      {pageCount > 1 ? <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span aria-live="polite">Page {page} of {pageCount}</span>
        <div className="flex gap-2">
          <Button appearance="secondary" icon={<ArrowLeft20Regular aria-hidden="true" />} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
          <Button appearance="secondary" icon={<ArrowRight20Regular aria-hidden="true" />} disabled={page >= pageCount} onClick={() => setPage(page + 1)}>Next</Button>
        </div>
      </div> : null}

      {selected?.token === token ? <PayslipDrawer key={selected.row.id} token={token} row={selected.row} close={() => setSelected(null)} /> : null}
    </div>
  )
}

function PayslipDrawer({ token, row, close }: {
  token: string
  row: FinancePayslip
  close: () => void
}) {
  const [busy, setBusy] = React.useState(false)
  const [password, setPassword] = React.useState("")
  const [newPassword, setNewPassword] = React.useState("")
  const [confirmReset, setConfirmReset] = React.useState(false)
  const [revision, setRevision] = React.useState(0)
  const [loaded, setLoaded] = React.useState<({ token: string; revision: number } & QueryResult<FinancePayslip>) | null>(null)
  const result = loaded?.token === token && loaded.revision === revision ? loaded : null
  const details = result?.data
  const mounted = React.useRef(false)

  React.useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  React.useEffect(() => {
    const abort = new AbortController()
    myFinanceApi.getPayslip(token, row.id, abort.signal).then(
      (data) => { if (!abort.signal.aborted) setLoaded({ token, revision, data }) },
      (cause) => { if (!abort.signal.aborted) setLoaded({ token, revision, error: messageOf(cause, "Payslip details could not be loaded.") }) },
    )
    return () => abort.abort()
  }, [revision, row.id, token])

  async function openPdf(print: boolean) {
    const protectedPdf = details?.template?.protectPdf
    if (protectedPdf && !/^[A-Za-z0-9_-]{24}$/.test(password)) {
      toast.error("Enter your payslip PDF password.")
      return
    }
    const viewer = print ? window.open("about:blank", "_blank") : null
    if (viewer) viewer.opener = null
    if (print && !viewer) {
      toast.error("Allow pop-ups to open the payslip for printing.")
      return
    }
    setBusy(true)
    try {
      const file = await myFinanceApi.downloadPayslip(token, row.id, protectedPdf ? password : undefined)
      if (!mounted.current) {
        viewer?.close()
        return
      }
      if (file.contentType?.split(";")[0].trim().toLowerCase() !== "application/pdf") throw new Error("The server did not return a PDF payslip.")
      const url = URL.createObjectURL(file.blob)
      window.setTimeout(() => URL.revokeObjectURL(url), viewer ? 300_000 : 30_000)
      if (viewer) {
        viewer.location.replace(url)
        toast.info("Use the PDF viewer’s Print button.")
      } else {
        const link = document.createElement("a")
        link.href = url
        link.download = file.filename
        link.click()
      }
    } catch (cause) {
      viewer?.close()
      if (mounted.current) toast.error(messageOf(cause, "The payslip PDF could not be opened."))
    } finally {
      if (mounted.current) setBusy(false)
    }
  }

  async function generatePassword() {
    setBusy(true)
    try {
      const result = await myFinanceApi.resetPayslipPassword(token)
      if (!mounted.current) return
      setPassword(result.password)
      setNewPassword(result.password)
      setConfirmReset(false)
    } catch (cause) {
      if (mounted.current) toast.error(messageOf(cause, "Could not generate a PDF password."))
    } finally {
      if (mounted.current) setBusy(false)
    }
  }

  return (
    <AppDrawer open onOpenChange={(open) => { if (!open) close() }} size="lg" busy={busy} title={`${details?.template?.title ?? "Payslip"} · ${formatPayslipPeriod(row)}`}
      description={row.reference} icon={<DocumentText20Regular aria-hidden="true" />}
      headerAside={<FinancePaymentTag status={details?.paymentStatus ?? row.paymentStatus} />}
      footer={<>
        <Button appearance="secondary" disabled={!details || busy} icon={<Print20Regular aria-hidden="true" />} onClick={() => void openPdf(true)}>Print PDF</Button>
        <Button appearance="primary" disabled={!details || busy} icon={<ArrowDownload20Regular aria-hidden="true" />} onClick={() => void openPdf(false)}>Download PDF</Button>
      </>}>
      {!result ? <ProfileLoadingState label="Loading payslip…" />
        : result.error ? <ProfileErrorState message={result.error} onRetry={() => setRevision((value) => value + 1)} />
        : details ? <div className="flex min-w-0 flex-col gap-4">
          {details.template?.protectPdf ? <ProfileInfoCard title="PDF password">
            <div className="space-y-2">
              <FormField label="Enter your payslip PDF password">
                <Input type="password" autoComplete="off" maxLength={24} value={password} onChange={(event) => setPassword(event.target.value)} />
              </FormField>
              {newPassword ? <p role="status">Save this password for your downloaded file. <code className="break-all">{newPassword}</code></p> : null}
              {confirmReset ? <><p className="text-sm text-muted-foreground">A new password applies to future downloads. Earlier files keep the password used when downloaded.</p>
                <div className="flex gap-2"><Button disabled={busy} onClick={() => void generatePassword()}>Confirm new password</Button>
                  <Button appearance="secondary" onClick={() => setConfirmReset(false)}>Cancel</Button></div></>
                : <Button appearance="secondary" disabled={busy} onClick={() => setConfirmReset(true)}>Generate a new PDF password</Button>}
            </div>
          </ProfileInfoCard> : null}
          <ProfileInfoCard title="Pay summary">
            <RecordFieldGrid fields={[
              ...(details.proration ? payrollProrationFields(details.proration, details.currency) : []),
              { label: details.proration ? "Prorated basic salary" : "Basic salary", value: formatFinanceMoney(details.basicSalary, details.currency) },
              { label: "Gross salary", value: formatFinanceMoney(details.grossSalary, details.currency) },
              { label: "Total deductions", value: formatFinanceMoney(details.totalDeductions, details.currency) },
              { label: "Net salary", value: formatFinanceMoney(details.netSalary, details.currency) },
              ...(details.wageAdjustment?.hold ? [{
                label: "Salary held", value: formatFinanceMoney(details.wageAdjustment.hold.amount, details.currency),
              }] : []),
              ...(details.wageAdjustment?.hold?.releaseDueOn ? [{
                label: "Held wages release due", value: formatFinanceDate(details.wageAdjustment.hold.releaseDueOn),
              }] : []),
              ...(details.wageAdjustment?.releases.map((release) => ({
                label: ["Held salary approved for release", release.reference, release.originalPeriod, release.holdReference].filter(Boolean).join(" · "),
                value: formatFinanceMoney(release.amount, details.currency),
              })) ?? []),
              ...(details.wageAdjustment ? [{ label: "Amount payable", value: formatFinanceMoney(details.wageAdjustment.payable, details.currency) }] : []),
              { label: "Employer contributions", value: formatFinanceMoney(details.employerContributions, details.currency) },
              ...(details.employeeDisplay && details.template?.layout !== "COMPACT" ? [
                { label: "Department at issue", value: details.employeeDisplay.department ?? "—" },
                { label: "Branch at issue", value: details.employeeDisplay.branch ?? "—" },
              ] : []),
              ...(details.scheduledPaymentDate ? [{ label: "Scheduled payment date", value: formatFinanceDate(details.scheduledPaymentDate) }] : []),
              { label: "Confirmed payment date", value: formatFinanceDate(details.paymentDate) },
              { label: "Released", value: formatFinanceDate(details.releasedAt ?? details.publishedAt) },
              ...(details.issuanceRevision && details.issuanceRevision > 1 ? [{ label: "Issue", value: String(details.issuanceRevision) }] : []),
            ]} />
          </ProfileInfoCard>
          {details.ytd?.map((total) => <ProfileInfoCard key={total.basis} title={`${total.basis === "FINANCIAL" ? "Financial" : "Calendar"} year to date`} description={`${formatFinanceDate(total.from)} to ${formatFinanceDate(total.through)} · ${total.statements} released statements${total.openingEntries ? " · Includes approved opening balances" : ""}`}>
            <RecordFieldGrid fields={[
              { label: "Gross pay", value: formatFinanceMoney(total.gross, details.currency) },
              { label: "Taxable pay", value: formatFinanceMoney(total.taxable, details.currency) },
              { label: "PAYE", value: formatFinanceMoney(total.paye, details.currency) },
              { label: "Employee contributions", value: formatFinanceMoney(total.employeeContributions, details.currency) },
              { label: "Net pay", value: formatFinanceMoney(total.net, details.currency) },
            ]} />
          </ProfileInfoCard>)}
          {details.gradeVersions?.length ? <ProfileInfoCard title="Salary grade and step">
            <RecordFieldGrid fields={details.gradeVersions.map(({ code, versionNumber, step, from, to }) => ({
              label: `${formatFinanceDate(from)} – ${formatFinanceDate(to)}`,
              value: `${code} · Version ${versionNumber} · ${step === null ? "Salary band" : `Step ${step}`}`,
            }))} />
          </ProfileInfoCard> : null}
          {details.wagePayment ? <ProfileInfoCard title="Wage payment reconciliation">
            <RecordFieldGrid fields={[
              { label: "Confirmed payroll payments", value: formatFinanceMoney(details.wagePayment.confirmedPayroll, details.currency) },
              ...(details.wagePayment.heldBalance === null ? [] : [{
                label: "Current held balance", value: formatFinanceMoney(details.wagePayment.heldBalance, details.currency),
              }]),
              ...(details.wageAdjustment?.releases.flatMap((release) => {
                const paid = details.wagePayment?.confirmedReleases[release.id]
                return paid === undefined ? [] : [{
                  label: `Confirmed release payment · ${release.reference}`, value: formatFinanceMoney(paid, details.currency),
                }]
              }) ?? []),
            ]} />
          </ProfileInfoCard> : null}
          <PayslipLines title="Earnings" currency={details.currency} lines={details.lines.filter((line) => FINANCE_EARNING_CATEGORIES.has(line.category))} />
          <PayslipLines title="Deductions" currency={details.currency} lines={details.lines.filter((line) => !FINANCE_EARNING_CATEGORIES.has(line.category) && line.category !== "EMPLOYER_CONTRIBUTION" && line.category !== "NON_CASH_BENEFIT")} />
          {details.lines.some((line) => line.category === "NON_CASH_BENEFIT") ? (
            <PayslipLines title="Benefits in kind" currency={details.currency} lines={details.lines.filter((line) => line.category === "NON_CASH_BENEFIT")} />
          ) : null}
          <PayslipLines title="Employer contributions" currency={details.currency} lines={details.lines.filter((line) => line.category === "EMPLOYER_CONTRIBUTION")} />
          {details.template?.footer ? <p className="text-sm text-muted-foreground">{details.template.footer}</p> : null}
        </div> : null}
    </AppDrawer>
  )
}

function PayslipLines({ title, lines, currency }: { title: string; lines: FinanceSalaryLine[]; currency: string }) {
  if (!lines.length) return null
  return <ProfileInfoCard title={title}>
    <dl className="divide-y divide-border">
      {lines.map((line, index) => <div key={`${line.code}-${index}`} className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-2 text-sm first:pt-0 last:pb-0">
        <dt>{line.label}</dt>
        <dd className="tabular-nums">{formatFinanceMoney(line.amount, currency)}</dd>
      </div>)}
    </dl>
  </ProfileInfoCard>
}
