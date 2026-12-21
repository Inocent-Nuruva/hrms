"use client"

import { useEffect, useReducer, useState } from "react"
import { ProfileSectionHeader, RecordTag } from "@/components/dashboard/employee-profile/profile-record-views"
import { Button } from "@/components/ui/button"
import { fluentPrompt } from "@/components/ui/fluent-dialog-service"
import { adminRequest, fileToBase64UploadDto } from "@/lib/admin-api"
import { formatFinanceMoney } from "@/lib/my-finance-api"

type Notice = {
  id: number
  version: number
  reference: string
  category: string
  reason: string
  notified_on: string
  consent_requested_on?: string | null
  consent_received?: boolean
  status: string
  settlement_status?: string
  amount: string
  currency: string
  acknowledged_at: string | null
  dispute_reason: string | null
  installment_amount: string | null
  starting_period: string
  payroll_collected: string
  direct: string
  outstanding: string
  upcoming_installments: { period_id: number; period: string; amount: string }[]
}

const noticesPath = "/api/payroll/my-deductions"

export function DeductionNotices({ token }: { token: string }) {
  const [notices, setNotices] = useState<Notice[]>([])
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState("")
  const [revision, reload] = useReducer((value: number) => value + 1, 0)

  useEffect(() => {
    const request = new AbortController()
    void adminRequest<Notice[]>(noticesPath, { token, signal: request.signal })
      .then((rows) => {
        if (!Array.isArray(rows)) throw new Error("Deduction notices could not be loaded.")
        if (!request.signal.aborted) setNotices(rows)
      })
      .catch((cause: unknown) => {
        if (!request.signal.aborted) setError(cause instanceof Error ? cause.message : "Deduction notices could not be loaded.")
      })
      .finally(() => { if (!request.signal.aborted) setLoaded(true) })
    return () => request.abort()
  }, [token, revision])

  async function respond(notice: Notice, decision: "ACKNOWLEDGE" | "DISPUTE") {
    const reason = decision === "DISPUTE" ? (await fluentPrompt("Describe what you dispute."))?.trim() : undefined
    if (decision === "DISPUTE" && !reason) return
    setBusy(true)
    setError("")
    try {
      await adminRequest(`${noticesPath}/${notice.id}/response`, { token, method: "POST", body: {
        decision, reason, expected_version: notice.version,
      } })
      reload()
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Your response could not be recorded.")
    } finally {
      setBusy(false)
    }
  }

  async function uploadConsent(notice: Notice, event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const file = new FormData(event.currentTarget).get("consent")
    if (!(file instanceof File) || !file.size) return
    setBusy(true)
    setError("")
    try {
      await adminRequest(`${noticesPath}/${notice.id}/consent`, { token, method: "POST", body: {
        expected_version: notice.version, file: await fileToBase64UploadDto(file),
      } })
      reload()
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Consent could not be uploaded.")
    } finally {
      setBusy(false)
    }
  }

  return <section aria-label="Deduction notices" className="space-y-3">
    <ProfileSectionHeader title="Deduction notices" />
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    {loaded && !error && !notices.length ? <p className="text-sm text-muted-foreground">You have no deduction notices.</p> : null}
    {notices.map((notice) => {
      const canRespond = ["SUBMITTED", "APPROVED", "SUSPENDED"].includes(notice.status)
      return <article key={notice.id} className="rounded-lg border p-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">{notice.category} · {formatFinanceMoney(notice.amount, notice.currency)}</h3>
          <RecordTag tone={notice.status === "DISPUTED" ? "warning" : "neutral"}>{notice.settlement_status ?? notice.status}</RecordTag>
        </div>
        <p className="mt-1 text-muted-foreground">{notice.reference} · {notice.notified_on}</p>
        <p className="mt-2">{notice.reason}</p>
        {notice.status === "DRAFT" && notice.consent_requested_on && (notice.consent_received
          ? <p className="mt-3" role="status">Signed consent received. Payroll will review the document.</p>
          : <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(event) => void uploadConsent(notice, event)}>
            <label className="grid gap-1">Signed consent document
              <input type="file" name="consent" accept=".pdf,.docx,.jpg,.jpeg,.png" required />
            </label>
            <Button size="sm" type="submit" disabled={busy}>Upload signed consent</Button>
          </form>)}
        {["APPROVED", "SUSPENDED", "DISPUTED"].includes(notice.status) &&
          <dl className="mt-3 grid gap-2 sm:grid-cols-2">
            <div><dt className="text-muted-foreground">Starting period</dt><dd>{notice.starting_period}</dd></div>
            {notice.installment_amount && <div><dt className="text-muted-foreground">Scheduled installment</dt>
              <dd>{formatFinanceMoney(notice.installment_amount, notice.currency)}</dd></div>}
            <div><dt className="text-muted-foreground">Collected through payroll</dt><dd>{formatFinanceMoney(notice.payroll_collected, notice.currency)}</dd></div>
            <div><dt className="text-muted-foreground">Direct repayments</dt><dd>{formatFinanceMoney(notice.direct, notice.currency)}</dd></div>
            <div><dt className="text-muted-foreground">Outstanding</dt><dd>{formatFinanceMoney(notice.outstanding, notice.currency)}</dd></div>
          </dl>}
        {notice.upcoming_installments?.length > 0 && ["APPROVED", "SUSPENDED", "DISPUTED"].includes(notice.status) &&
          <details className="mt-3">
            <summary className="cursor-pointer font-medium">Upcoming installments</summary>
            <ul className="mt-2 space-y-1">{notice.upcoming_installments.map((item) =>
              <li key={item.period_id}>{item.period} · {formatFinanceMoney(item.amount, notice.currency)}</li>)}</ul>
          </details>}
        {notice.dispute_reason ? <p className="mt-2 text-muted-foreground">Your dispute · {notice.dispute_reason}</p> : null}
        {canRespond ? <div className="mt-3 flex flex-wrap gap-2">
          {!notice.acknowledged_at ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void respond(notice, "ACKNOWLEDGE")}>Acknowledge receipt</Button> : null}
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void respond(notice, "DISPUTE")}>Dispute deduction</Button>
        </div> : null}
      </article>
    })}
  </section>
}
