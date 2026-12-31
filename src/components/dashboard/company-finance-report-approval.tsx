"use client"

import { useEffect, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { hasPermission } from "@/lib/dashboard-permissions"
import { ApiError } from "@/services/api"
import { getFinanceApproval, updateFinanceApproval, type FinanceApproval } from "@/services/organization-portfolio"

function ApprovalForm({ token }: { token: string }) {
  const [approval, setApproval] = useState<FinanceApproval | null>(null)
  const [reference, setReference] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")

  useEffect(() => {
    const controller = new AbortController()
    getFinanceApproval(token, controller.signal).then((state) => {
      if (!controller.signal.aborted) setApproval(state)
    }, (failure: unknown) => {
      if (controller.signal.aborted || (failure instanceof ApiError && failure.status === 404)) return
      setError(failure instanceof Error ? failure.message : "Could not load Finance approval.")
    })
    return () => controller.abort()
  }, [token])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!approval || reference.trim().length < 3) return
    setPending(true)
    setError("")
    setNotice("")
    try {
      const saved = await updateFinanceApproval(token, !approval.active, reference.trim())
      setApproval(saved)
      setReference("")
      setNotice(saved.active ? "Group payroll approval recorded." : "Group payroll approval revoked.")
    } catch (failure) {
      if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) setApproval(null)
      setError(failure instanceof Error ? failure.message : "Could not save Finance approval.")
    } finally {
      setPending(false)
    }
  }

  if (!approval && !error) return null
  return <section aria-labelledby="finance-report-approval" className="space-y-2 rounded-md border p-4">
    <h3 id="finance-report-approval" className="text-sm font-semibold">Finance approval for group payroll</h3>
    {approval && <>
      <p className="text-sm text-muted-foreground">{approval.name} · {approval.active ? "Approved" : "Awaiting approval"}{approval.approval_reference ? ` · ${approval.approval_reference}` : ""}</p>
      <form onSubmit={(event) => void save(event)} className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">{approval.active ? "Revocation reference" : "Approval reference"}
          <Input required minLength={3} maxLength={250} value={reference} disabled={pending} onChange={(event) => setReference(event.target.value)} />
        </label>
        <Button type="submit" variant={approval.active ? "outline" : "default"} disabled={pending || reference.trim().length < 3}>
          {approval.active ? "Revoke group payroll approval" : "Approve group payroll"}
        </Button>
      </form>
    </>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
  </section>
}

export function CompanyFinanceReportApproval({ token }: { token: string }) {
  const actor = useDashboardActor()
  if (!actor.ready || actor.scope !== "company" || !hasPermission(actor.companyWidePermissionLabels ?? [], {
    mode: "all", permissions: ["analytics:reports", "analytics:exports", "payroll:runs-read", "payroll:runs-export", "payroll:workflow-manage"],
  })) return null

  return <ApprovalForm key={token} token={token} />
}
