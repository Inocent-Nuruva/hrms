"use client"

import * as React from "react"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { adminRequest } from "@/lib/admin-api"
import { showSuccessAlert } from "@/lib/success-alert"
import { PayrollDocumentField, type PayrollDocument } from "./payroll-document-field"
import { useSetupAction, useSetupData } from "./payroll-setup/payroll-setup-kit"

type Source = { employeeId: number; periodId?: number } & (
  { kind: "ATTENDANCE"; workDate: string } | { kind: "LEAVE" | "OVERTIME"; requestId: number }
)

export function HistoricalSourcePayrollCorrection({ source, onSaved }: { source: Source; onSaved?: () => void }) {
  const actor = useDashboardActor()
  const [open, setOpen] = React.useState(false)
  if (!canPerformPermission(actor.permissionLabels, "payroll:arrears-prepare")) return null
  return <>
    <Button appearance="secondary" onClick={() => setOpen(true)}>Correct closed payroll</Button>
    {open ? <CorrectionForm source={source} onClose={() => setOpen(false)} onSaved={onSaved} /> : null}
  </>
}

function CorrectionForm({ source, onClose, onSaved }: { source: Source; onClose: () => void; onSaved?: () => void }) {
  const { busy, run } = useSetupAction()
  const [error, setError] = React.useState("")
  const [uploaded, setUploaded] = React.useState<PayrollDocument[]>([])
  const options = useSetupData((token) => adminRequest<{
    documents: PayrollDocument[]
    recovery_categories: { id: number; label: string }[]
  }>(`/api/payroll/arrears/options?employee_id=${source.employeeId}`, { token }), true, String(source.employeeId))

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const evidence = Number(form.get("evidence_id"))
    if (!options.data?.documents.some((item) => item.id === evidence && item.is_verified)) {
      setError("Have a separate payroll reviewer verify the selected evidence before submitting the correction.")
      return
    }
    const result = await run("source", (token) => adminRequest<{
      id: number; arrears_id: number | null; recovery_id: number | null
    }>("/api/payroll/arrears/source-records", {
      token, method: "POST", body: {
        source: source.kind, employee_id: source.employeeId,
        ...(source.kind === "ATTENDANCE" ? { work_date: source.workDate }
          : source.kind === "LEAVE" ? { leave_request_id: source.requestId } : { overtime_request_id: source.requestId }),
        ...(source.periodId && { source_period_id: source.periodId }),
        earning_code: String(form.get("earning_code")).trim().toUpperCase(),
        corrected: String(form.get("corrected")).trim(), reason: String(form.get("reason")).trim(),
        evidence_id: evidence,
        recovery_category_id: Number(form.get("recovery_category_id")) || undefined,
      },
    }), { onError: setError })
    if (result) {
      showSuccessAlert(result.arrears_id ? `Arrears #${result.arrears_id} is ready for payroll review.`
        : result.recovery_id ? `Recovery proposal #${result.recovery_id} is ready for consent review.`
          : `Correction #${result.id} matches the original entitlement.`)
      onSaved?.()
      onClose()
    }
  }

  return <AppDrawer open onOpenChange={(open) => { if (!open) onClose() }} busy={busy !== null}
    title="Correct closed payroll" description={source.kind === "ATTENDANCE" ? source.workDate
      : `${source.kind === "LEAVE" ? "Leave" : "Overtime"} request #${source.requestId}`}>
    <form className="space-y-4" onSubmit={(event) => void submit(event)}>
      {(error || options.error) ? <p role="alert" className="text-sm text-destructive">{error || options.error}</p> : null}
      <FormField label="Original payroll component code" hint={source.kind === "OVERTIME"
        ? "Use the component code for ordinary overtime, call-out pay, or the night supplement."
        : "Use UNPAID_LEAVE to correct an unpaid-time deduction."} required><Input name="earning_code" required maxLength={80} /></FormField>
      <FormField label="Corrected component total for the original payroll period" required>
        <Input name="corrected" required inputMode="decimal" pattern={String.raw`\d{1,16}(\.\d{1,2})?`} />
      </FormField>
      <PayrollDocumentField name="evidence_id" label="Verified correction evidence" required uploadPath="/api/payroll/arrears/evidence"
        employeeId={String(source.employeeId)} onError={setError}
        documents={[...(options.data?.documents ?? []), ...uploaded.filter(({ id }) => !options.data?.documents.some((entry) => entry.id === id))]}
        onUploaded={(document) => { setUploaded((current) => [...current, document]); void options.reload() }} />
      <Button type="button" appearance="secondary" onClick={() => void options.reload()}>Refresh verification status</Button>
      <FormField label="Reason" required><Input name="reason" required maxLength={1000} /></FormField>
      {(options.data?.recovery_categories.length ?? 0) > 1 ? <FormField label="Recovery policy for an overpayment">
        <select className="h-9 w-full rounded-md border bg-background px-3 text-sm" name="recovery_category_id" aria-label="Recovery policy for an overpayment">
          <option value="">Select a policy if needed</option>
          {options.data?.recovery_categories.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
      </FormField> : null}
      <Button type="submit" appearance="primary" disabled={busy !== null || options.loading}>Send correction to Payroll</Button>
    </form>
  </AppDrawer>
}
