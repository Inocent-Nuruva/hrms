"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { adminRequest } from "@/lib/admin-api"
import { readToken, useSetupData } from "./payroll-setup-kit"

const path = "/api/payroll/setup/arrears-policies"

type Policy = {
  id: number; jurisdiction: string; effective_from: string;
  automatic_salary: boolean; automatic_recovery: boolean; treatment_reference: string;
}

export function ArrearsPolicyStep() {
  const query = useSetupData((token) => adminRequest<Policy[]>(path, { token }))
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState("")
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    setSaving(true)
    setError("")
    try {
      await adminRequest(path, { token: readToken(), method: "POST", body: {
        effective_from: values.get("effective_from"),
        treatment_reference: values.get("treatment_reference"),
        automatic_salary: values.has("automatic_salary"),
        automatic_recovery: values.has("automatic_recovery"),
      } })
      form.reset()
      await query.reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the arrears policy.")
    } finally {
      setSaving(false)
    }
  }
  return <section className="max-w-3xl space-y-5">
    <h2 className="font-semibold">Arrears statutory treatment</h2>
    {(error || query.error) && <p role="alert" className="text-sm text-destructive">{error || query.error}</p>}
    <form className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2" onSubmit={save}>
      <FormField label="Effective from" required><Input name="effective_from" type="date" required /></FormField>
      <FormField label="Approved treatment reference" required hint="Cite the approved treatment for the configured arrears components.">
        <Input name="treatment_reference" maxLength={300} required />
      </FormField>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="automatic_salary" /> Enable salary arrears generation
      </label>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="automatic_recovery" /> Enable salary overpayment detection
      </label>
      <Button type="submit" disabled={saving} className="justify-self-start">Save policy version</Button>
    </form>
    {query.loading && <p role="status" className="text-sm">Loading arrears policies…</p>}
    {query.data?.length === 0 && <p className="text-sm text-muted-foreground">No arrears policy is configured.</p>}
    {query.data?.map((policy) => <div key={policy.id} className="flex flex-wrap items-center gap-3 border-b py-3 text-sm">
      <p className="font-medium">{policy.effective_from} · {policy.jurisdiction}</p>
      <p>{policy.treatment_reference}</p>
      <p className="text-muted-foreground">Salary generation {policy.automatic_salary ? "enabled" : "disabled"}</p>
      <p className="text-muted-foreground">Overpayment detection {policy.automatic_recovery ? "enabled" : "disabled"}</p>
    </div>)}
  </section>
}
