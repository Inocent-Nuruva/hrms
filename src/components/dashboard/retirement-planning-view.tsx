"use client"

import * as React from "react"
import Link from "next/link"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { readToken } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { adminRequest, downloadAdminBlob } from "@/lib/admin-api"
import { canPerformPermission } from "@/lib/dashboard-permissions"

type Candidate = {
  employee_id: number
  employee_no: string
  employee_name: string
  expected_date: string
  overdue: boolean
}

type Policy = {
  id: number
  effective_from: string
  effective_to: string | null
  normal_age_years: number
  early_age_years?: number | null
  notice_days: number
  authority_reference: string
  approved_at: string | null
}

const base = "/api/offboarding/retirement"

export function RetirementPlanningView() {
  const actor = useDashboardActor()
  return <RetirementPlanningViewContent key={actor.version} actor={actor} />
}

function RetirementPlanningViewContent({ actor }: { actor: ReturnType<typeof useDashboardActor> }) {
  const canRead = actor.ready && canPerformPermission(actor.permissionLabels, "offboarding_requests:read")
  const canManage = actor.ready && canPerformPermission(actor.permissionLabels, "offboarding_retirement:policy")
  const canExport = actor.ready && canPerformPermission(actor.permissionLabels, "reports:export")
  const [candidates, setCandidates] = React.useState<Candidate[]>([])
  const [policies, setPolicies] = React.useState<Policy[]>([])
  const [page, setPage] = React.useState(1)
  const [search, setSearch] = React.useState("")
  const [revision, reload] = React.useReducer((value: number) => value + 1, 0)
  const [open, setOpen] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState("")
  const [formError, setFormError] = React.useState("")

  React.useEffect(() => {
    if (!canRead) return
    let active = true
    void Promise.all([
      adminRequest<Candidate[]>(`${base}/upcoming?${new URLSearchParams({ page: String(page), search })}`, { token: readToken() }),
      canManage ? adminRequest<Policy[]>(`${base}/policies`, { token: readToken() }) : Promise.resolve([]),
    ]).then(([rows, settings]) => {
      if (!active) return
      setCandidates(rows)
      setPolicies(settings)
      setError("")
    }).catch((err: unknown) => {
      if (active) setError(err instanceof Error ? err.message : "Could not load retirement planning.")
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [actor.version, canManage, canRead, page, revision, search])

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setSaving(true)
    setFormError("")
    try {
      await adminRequest(`${base}/policies`, {
        token: readToken(),
        method: "POST",
        body: {
          effective_from: form.get("effective_from"),
          effective_to: form.get("effective_to") || undefined,
          normal_age_years: Number(form.get("normal_age_years")),
          early_age_years: form.get("early_age_years") ? Number(form.get("early_age_years")) : undefined,
          notice_days: Number(form.get("notice_days")),
          authority_reference: String(form.get("authority_reference")).trim(),
        },
      })
      setOpen(false)
      reload()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save the retirement policy.")
    } finally {
      setSaving(false)
    }
  }

  async function approve(policy: Policy) {
    const confirmed = await fluentConfirm(
      `Use retirement age ${policy.normal_age_years} for this policy from ${policy.effective_from.slice(0, 10)}?`,
      { title: "Approve retirement policy", confirmLabel: "Approve" },
    )
    if (!confirmed) return
    setSaving(true)
    setError("")
    try {
      await adminRequest(`${base}/policies/${policy.id}/approve`, { token: readToken(), method: "POST" })
      reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not approve the retirement policy.")
    } finally {
      setSaving(false)
    }
  }

  async function exportUpcoming() {
    const token = readToken()
    if (!token) return
    try {
      await downloadAdminBlob(`${base}/upcoming.xlsx?${new URLSearchParams({ search })}`, token, "upcoming-retirement.xlsx")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not download the upcoming retirement report.")
    }
  }

  if (!canRead) return null
  return <div className="space-y-4 p-4 md:p-6">
    <header><h1 className="text-xl font-semibold">Retirement</h1></header>
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    <section className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Upcoming retirement</h2>
        <div className="flex flex-wrap items-center gap-3">
          {canExport ? <Button size="sm" variant="outline" onClick={() => void exportUpcoming()}>Export Excel</Button> : null}
          <Link href="/dashboard/employees/offboarding" className="text-sm font-medium text-primary">Open offboarding</Link>
        </div>
      </div>
      <FormField label="Find employee">
        <Input value={search} onChange={(event) => { setPage(1); setLoading(true); setSearch(event.target.value) }} />
      </FormField>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[400px] text-left text-sm">
          <thead className="border-b text-muted-foreground">
            <tr><th className="p-2">Employee</th><th className="p-2">Expected date</th><th className="p-2">Status</th></tr>
          </thead>
          <tbody>{candidates.map((candidate) => <tr className="border-b" key={candidate.employee_id}>
            <td className="p-2">{candidate.employee_name}<span className="block text-xs text-muted-foreground">{candidate.employee_no}</span></td>
            <td className="p-2">{candidate.expected_date}</td>
            <td className="p-2">{candidate.overdue ? "Overdue" : "Upcoming"}</td>
          </tr>)}</tbody>
        </table>
      </div>
      {loading || !candidates.length ? <p className="text-sm text-muted-foreground">{loading ? "Loading candidates…" : "No candidates match an approved policy in the current notice window."}</p> : null}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" disabled={page === 1 || loading} onClick={() => { setLoading(true); setPage(page - 1) }}>Previous</Button>
        <Button size="sm" variant="outline" disabled={candidates.length < 50 || loading} onClick={() => { setLoading(true); setPage(page + 1) }}>Next</Button>
      </div>
    </section>
    {canManage ? <section className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Retirement policies</h2>
        <Button onClick={() => { setFormError(""); setOpen(true) }}>New policy</Button>
      </div>
      {policies.length ? <ul className="divide-y">{policies.map((policy) => <li className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm" key={policy.id}>
        <div>
          <p>Normal retirement age {policy.normal_age_years} · {policy.notice_days} days of notice
            {policy.early_age_years ? ` · Early or voluntary retirement from age ${policy.early_age_years}` : null}</p>
          <p className="text-muted-foreground">
            {policy.effective_from.slice(0, 10)}{policy.effective_to ? ` to ${policy.effective_to.slice(0, 10)}` : ""} · {policy.authority_reference}
          </p>
        </div>
        {!policy.approved_at ? <Button size="sm" variant="outline" disabled={saving} onClick={() => void approve(policy)}>Approve draft</Button> : <span>Approved</span>}
      </li>)}</ul> : <p className="text-sm text-muted-foreground">No retirement policies configured.</p>}
    </section> : null}
    <AppDrawer open={open && canManage} onOpenChange={setOpen} title="New retirement policy" busy={saving} footer={<Button type="submit" form="retirement-policy" disabled={saving}>Save draft</Button>}>
      {formError ? <p role="alert" className="mb-3 text-sm text-destructive">{formError}</p> : null}
      <form id="retirement-policy" onSubmit={create} className="grid gap-4 sm:grid-cols-2" key={String(open)}>
        <FormField label="Effective from" required><Input name="effective_from" type="date" required /></FormField>
        <FormField label="Effective through"><Input name="effective_to" type="date" /></FormField>
        <FormField label="Normal retirement age (years)" required><Input name="normal_age_years" type="number" min="1" max="120" required /></FormField>
        <FormField label="Earliest approved early or voluntary retirement age"><Input name="early_age_years" type="number" min="1" max="119" /></FormField>
        <FormField label="Upcoming notice window (days)" required><Input name="notice_days" type="number" min="1" max="730" required /></FormField>
        <FormField label="Approved company policy reference" required><Input name="authority_reference" maxLength={300} required /></FormField>
      </form>
    </AppDrawer>
  </div>
}
