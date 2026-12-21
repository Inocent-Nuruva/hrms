"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { adminRequest, type AdminRecord } from "@/lib/admin-api"
import {
  classificationLabel,
  CONTRACT_TYPES,
  EMPLOYEE_CATEGORIES,
  FIXED_TERM_REASONS,
  WORKING_ARRANGEMENTS,
} from "@/lib/employment-classification"
import { asRecord, formatLabelValue, formatProfileDate, readStoredToken } from "./profile-shared"

const NOT_RECORDED = "not-recorded"

function ClassificationSelect({ id, label, options, value, onChange }: {
  id: string
  label: string
  options: Record<string, string>
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <Select value={value} onValueChange={(next) => onChange(next ?? NOT_RECORDED)}>
        <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={NOT_RECORDED}>Not recorded</SelectItem>
          {Object.entries(options).map(([code, name]) => <SelectItem key={code} value={code}>{name}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  )
}

export function EmploymentClassificationSection({ employee, employeeId, canEdit, onSaved }: {
  employee: AdminRecord
  employeeId: number
  canEdit: boolean
  onSaved: () => Promise<void>
}) {
  const active = asRecord(employee.active_contract)
  const currentCategory = String(employee.employee_category ?? NOT_RECORDED)
  const currentArrangement = String(employee.working_arrangement ?? NOT_RECORDED)
  const [category, setCategory] = React.useState(currentCategory)
  const [arrangement, setArrangement] = React.useState(currentArrangement)
  const [reason, setReason] = React.useState("")
  const [effectiveDate, setEffectiveDate] = React.useState("")
  const [error, setError] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const dirty = category !== currentCategory || arrangement !== currentArrangement
  const facts = [
    ["Contract type", active ? classificationLabel(CONTRACT_TYPES, active.contract_type) : "No active contract"],
    ...(!active && employee.proposed_contract_type ? [["Proposed contract type", classificationLabel(CONTRACT_TYPES, employee.proposed_contract_type)]] : []),
    ["Contract dates", active ? [formatProfileDate(active.start_date), active.end_date ? formatProfileDate(active.end_date) : "Open-ended"].join(" – ") : "—"],
    ["Fixed-term reason", active?.contract_type === "FIXED_TERM" ? classificationLabel(FIXED_TERM_REASONS, active.fixed_term_reason) : "Not applicable"],
    ["Nationality classification", employee.nationality_classification ? formatLabelValue(String(employee.nationality_classification)) : "Not recorded"],
    ["Employment status", formatLabelValue(String(employee.employment_status ?? ""))],
    ["Probation status", employee.probation_status ? formatLabelValue(String(employee.probation_status)) : "Review required"],
  ]

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canEdit || !dirty || !reason.trim() || busy) return
    setBusy(true)
    setError("")
    try {
      await adminRequest(`/api/employees/${employeeId}`, {
        token: readStoredToken(),
        method: "PATCH",
        body: {
          employee_category: category === NOT_RECORDED ? null : category,
          working_arrangement: arrangement === NOT_RECORDED ? null : arrangement,
          classification_change_reason: reason.trim(),
          classification_effective_date: effectiveDate || undefined,
        },
      })
      await onSaved()
      setReason("")
      setEffectiveDate("")
      if (effectiveDate) {
        setCategory(currentCategory)
        setArrangement(currentArrangement)
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the employment classification.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-5">
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {facts.map(([label, value]) => (
          <div key={label}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="font-medium">{value}</dd></div>
        ))}
      </dl>
      {canEdit ? (
        <form onSubmit={(event) => void save(event)} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <ClassificationSelect id="employment-category" label="Employee category" value={category} options={EMPLOYEE_CATEGORIES} onChange={setCategory} />
            <ClassificationSelect id="employment-arrangement" label="Working arrangement" value={arrangement} options={WORKING_ARRANGEMENTS} onChange={setArrangement} />
          </div>
          {dirty && <>
            <label htmlFor="classification-date" className="text-sm font-medium">Effective date</label>
            <Input id="classification-date" type="date" value={effectiveDate} onChange={(event) => setEffectiveDate(event.target.value)} />
            <label htmlFor="classification-reason" className="text-sm font-medium">Reason for change</label>
            <Input id="classification-reason" value={reason} onChange={(event) => setReason(event.target.value)} required maxLength={500} />
            <Button type="submit" disabled={busy || !reason.trim()}>{busy ? "Saving…" : "Save classification"}</Button>
          </>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </form>
      ) : (
        <dl className="grid gap-4 sm:grid-cols-2">
          <div><dt className="text-sm text-muted-foreground">Employee category</dt><dd>{classificationLabel(EMPLOYEE_CATEGORIES, employee.employee_category)}</dd></div>
          <div><dt className="text-sm text-muted-foreground">Working arrangement</dt><dd>{classificationLabel(WORKING_ARRANGEMENTS, employee.working_arrangement)}</dd></div>
        </dl>
      )}
    </section>
  )
}
