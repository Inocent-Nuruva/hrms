"use client"

import { useEffect, useReducer, useState } from "react"
import { ProfileSectionHeader, RecordTag } from "@/components/dashboard/employee-profile/profile-record-views"
import { Button } from "@/components/ui/button"
import { fluentPrompt } from "@/components/ui/fluent-dialog-service"
import { adminRequest } from "@/lib/admin-api"
import { formatFinanceMoney } from "@/lib/my-finance-api"

type Notice = {
  id: number
  version: number
  reference: string
  category: string
  reason: string
  notified_on: string
  status: string
  amount: string
  currency: string
  acknowledged_at: string | null
  dispute_reason: string | null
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

  return <section aria-label="Deduction notices" className="space-y-3">
    <ProfileSectionHeader title="Deduction notices" />
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    {loaded && !error && !notices.length ? <p className="text-sm text-muted-foreground">You have no deduction notices.</p> : null}
    {notices.map((notice) => {
      const canRespond = ["SUBMITTED", "APPROVED", "SUSPENDED"].includes(notice.status)
      return <article key={notice.id} className="rounded-lg border p-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">{notice.category} · {formatFinanceMoney(notice.amount, notice.currency)}</h3>
          <RecordTag tone={notice.status === "DISPUTED" ? "warning" : "neutral"}>{notice.status}</RecordTag>
        </div>
        <p className="mt-1 text-muted-foreground">{notice.reference} · {notice.notified_on}</p>
        <p className="mt-2">{notice.reason}</p>
        {notice.dispute_reason ? <p className="mt-2 text-muted-foreground">Your dispute · {notice.dispute_reason}</p> : null}
        {canRespond ? <div className="mt-3 flex flex-wrap gap-2">
          {!notice.acknowledged_at ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void respond(notice, "ACKNOWLEDGE")}>Acknowledge receipt</Button> : null}
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void respond(notice, "DISPUTE")}>Dispute deduction</Button>
        </div> : null}
      </article>
    })}
  </section>
}
