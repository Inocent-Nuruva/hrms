"use client"

import * as React from "react"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ProfileErrorState, RecordStatusTag } from "@/components/dashboard/employee-profile/profile-kit"
import { formatDate, useSetupAction, useSetupData } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { adminRequest, decideOvertimeRequest } from "@/lib/admin-api"
import { HistoricalSourcePayrollCorrection } from "../historical-source-payroll-correction"

type Overtime = {
  id: number
  workDate: string
  requestedMinutes: number
  reason: string
  status: string
  hrReviewBlockedReason: string | null
  hrComments?: string | null
  historicalPeriodId?: number | null
  closedPayrollPeriodId?: number | null
}

export function EmployeeOvertimeRequests({ employeeId, canReview, onChanged }: {
  employeeId: number; canReview: boolean; onChanged: () => void
}) {
  const query = useSetupData((token) => adminRequest<Overtime[]>(`/api/payroll/overtime-requests/employees/${employeeId}`, { token }))
  const [review, setReview] = React.useState<Overtime | null>(null)
  const [comments, setComments] = React.useState("")
  const [nightMinutes, setNightMinutes] = React.useState("")
  const { busy, run } = useSetupAction()
  if (query.error) return <ProfileErrorState message={query.error} onRetry={() => void query.reload()} />
  if (!Array.isArray(query.data) || !query.data.length) return null
  const decide = async (action: "approve" | "reject") => {
    if (review && await run(action, (token) => decideOvertimeRequest(token, "hr", review.id, action, comments.trim(),
      action === "approve" && nightMinutes ? Number(nightMinutes) : undefined))) {
      setReview(null)
      void query.reload()
      onChanged()
    }
  }
  return <div className="mt-3 border-t pt-3">
    <h3 className="text-sm font-semibold">Overtime requests</h3>
    <ul className="divide-y divide-border">{query.data.map((row) => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
      <div>
        <p>{formatDate(row.workDate)} · {Math.floor(row.requestedMinutes / 60)}h {row.requestedMinutes % 60}m</p>
        <p className="text-muted-foreground">{row.hrComments || row.reason}</p>
        {row.historicalPeriodId && row.status === "APPROVED" ? <p className="text-muted-foreground">Closed payroll review</p> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <RecordStatusTag status={row.status} />
        {row.closedPayrollPeriodId && row.status === "APPROVED" ? <HistoricalSourcePayrollCorrection
          source={{ kind: "OVERTIME", employeeId, requestId: row.id, periodId: row.closedPayrollPeriodId }}
          onSaved={() => { void query.reload(); onChanged() }} /> : null}
        {canReview && row.status === "PENDING_HR" ? <Button appearance="secondary" onClick={() => { setReview(row); setComments(""); setNightMinutes("") }}>Review overtime</Button> : null}
      </div>
    </li>)}</ul>
    {review ? <AppDrawer open title="Review overtime" onOpenChange={(open) => { if (!open) setReview(null) }}
      busy={busy !== null} footer={<div className="flex gap-2">
        <Button appearance="secondary" disabled={busy !== null || Boolean(review.hrReviewBlockedReason) || !comments.trim()}
          onClick={() => void decide("reject")}>Reject</Button>
        <Button appearance="primary" disabled={busy !== null || Boolean(review.hrReviewBlockedReason) ||
          (Boolean(nightMinutes) && (!/^\d+$/.test(nightMinutes) || Number(nightMinutes) > review.requestedMinutes))}
          onClick={() => void decide("approve")}>Approve</Button>
      </div>}>
      <p className="mb-3 text-sm">{formatDate(review.workDate)} · {review.reason}</p>
      {review.hrReviewBlockedReason ? <p className="mb-3 text-sm">{review.hrReviewBlockedReason}</p> : null}
      <FormField label="Verified overtime minutes worked at night">
        <Input type="number" min={0} max={review.requestedMinutes} step={1} value={nightMinutes}
          onChange={(event) => setNightMinutes(event.target.value)} />
      </FormField>
      <FormField label="Review notes"><Textarea formatting={false} value={comments} onChange={(event) => setComments(event.target.value)} /></FormField>
    </AppDrawer> : null}
  </div>
}
