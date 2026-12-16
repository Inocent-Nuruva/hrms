"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { adminRequest } from "@/lib/admin-api"
import { readToken } from "./payroll-setup/payroll-setup-kit"

type Period = { id: number; label: string }
type ScheduleOptions = Period[] | { periods: Period[]; available: string }

export function PayrollAdjustmentScheduleEditor({
  record, casesPath, onSaved, currency,
}: {
  record: { id: number; version: number }
  casesPath: string
  onSaved: () => void
  currency?: string
}) {
  const [open, setOpen] = React.useState(false)
  const [options, setOptions] = React.useState<ScheduleOptions | null>(null)
  const [installments, setInstallments] = React.useState([1])
  const [error, setError] = React.useState("")
  const [saving, setSaving] = React.useState(false)
  const nextKey = React.useRef(2)
  const schedulePath = `${casesPath}/${record.id}/schedule`
  const periods = Array.isArray(options) ? options : options?.periods ?? []

  React.useEffect(() => {
    if (!open) return
    const request = new AbortController()
    void adminRequest<ScheduleOptions>(`${schedulePath}-options`, {
      token: readToken(), signal: request.signal,
    }).then((result) => {
      if (!request.signal.aborted) setOptions(result)
    }).catch((cause: unknown) => {
      if (!request.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load payroll periods.")
    })
    return () => request.abort()
  }, [open, record.version, schedulePath])

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    setSaving(true)
    setError("")
    try {
      await adminRequest(schedulePath, {
        token: readToken(), method: "POST", body: {
          expected_version: record.version,
          reason: values.get("reason"),
          installments: installments.map((key) => ({
            period_id: Number(values.get(`period-${key}`)),
            amount: values.get(`amount-${key}`),
          })),
        },
      })
      setOpen(false)
      setInstallments([nextKey.current++])
      onSaved()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the schedule.")
    } finally {
      setSaving(false)
    }
  }

  return <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer text-primary">Replace future installments</summary>
    {open && <form className="space-y-3 py-3" onSubmit={save}>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {currency && options && !Array.isArray(options) && <p>Available to schedule {currency} {options.available}</p>}
      {installments.map((key) => <div key={key} className="grid gap-2 sm:grid-cols-[1fr_8rem_auto]">
        <select name={`period-${key}`} aria-label="Payroll period" required defaultValue=""
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm">
          <option value="">Select payroll period</option>
          {periods.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
        <Input name={`amount-${key}`} aria-label="Scheduled amount" placeholder="Amount" inputMode="decimal"
          pattern="[0-9]{1,16}(\.[0-9]{1,2})?" required />
        <Button type="button" size="sm" variant="ghost" disabled={installments.length === 1}
          onClick={() => setInstallments((items) => items.filter((item) => item !== key))}>Remove</Button>
      </div>)}
      <FormField label="Reason" required><Input name="reason" maxLength={1000} required /></FormField>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" disabled={installments.length >= periods.length}
          onClick={() => { const key = nextKey.current++; setInstallments((items) => [...items, key]) }}>Add installment</Button>
        <Button type="submit" size="sm" disabled={saving || !periods.length}>Save installments</Button>
      </div>
    </form>}
  </details>
}
