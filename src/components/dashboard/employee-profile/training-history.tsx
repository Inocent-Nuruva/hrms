"use client"

import * as React from "react"
import Link from "next/link"
import { Button, Field, Input, Textarea } from "@fluentui/react-components"
import { AppDrawer } from "@/components/ui/app-drawer"
import { adminRequest, downloadAdminBlob } from "@/lib/admin-api"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { readKpiWorkspace } from "@/lib/kpi-session"

type HistoryRecord = {
  id: number
  title: string
  status: string
  trainingDate: string
  certificateId: number | null
  expiresOn: string | null
}

type Credential = {
  id: number
  title: string
  issuer: string
  expiresOn: string | null
  status: string
  credentialType: string | null
  renewalLeadDays: number | null
  reviews?: Array<{ id: number; action: string; reviewedAt: string; expiresOn: string | null; evidenceReference: string | null }>
}

export function ProfileTrainingHistory({
  token,
  employeeId,
}: {
  token: string
  employeeId?: number
}) {
  const actor = useDashboardActor()
  const personal = employeeId === undefined
  const allowed =
    actor.ready &&
    canPerformPermission(
      actor.permissionLabels,
      personal ? "training:own" : "training:manage",
    )
  const certificateAccess =
    personal || canPerformPermission(actor.permissionLabels, "training:certify")
  const credentialAccess = actor.ready && (personal ? allowed : certificateAccess)
  const [rows, setRows] = React.useState<HistoryRecord[]>([])
  const [credentials, setCredentials] = React.useState<Credential[]>([])
  const [reviewing, setReviewing] = React.useState<Credential | null>(null)
  const [reviewAction, setReviewAction] = React.useState("VERIFY")
  const [evidenceMode, setEvidenceMode] = React.useState("manual")
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")
  const credentialPath = "/api/hr/training/" + (personal ? "my-credentials" : "employees/" + employeeId + "/credentials")
  const loadCredentials = React.useCallback(() => readKpiWorkspace(token, () =>
    adminRequest<Credential[]>(credentialPath, { token, dedupe: false }),
  ), [credentialPath, token])
  React.useEffect(() => {
    let active = true
    if (credentialAccess && token) {
      void loadCredentials().then((items) => {
        if (active) setCredentials(items)
      }).catch((cause: Error) => {
        if (active) setError(cause.message)
      })
    }
    return () => { active = false }
  }, [credentialAccess, loadCredentials, token])
  React.useEffect(() => {
    let active = true
    if (allowed && token) {
      const path = personal ? "my-history" : `employees/${employeeId}/history`
      void readKpiWorkspace(token, () => adminRequest<HistoryRecord[]>(`/api/hr/training/${path}`, {
        token,
        dedupe: false,
      }))
        .then((items) => {
          if (active) setRows(items)
        })
        .catch((cause: Error) => {
          if (active) setError(cause.message)
        })
    }
    return () => {
      active = false
    }
  }, [allowed, employeeId, personal, token])
  if (!allowed && !credentialAccess) return null
  async function submitCredential(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!reviewing) return
    const values = new FormData(event.currentTarget)
    const days = values.get("renewalLeadDays")
    setBusy(true)
    setError("")
    try {
      await adminRequest(credentialPath + "/" + reviewing.id + "/reviews", {
        method: "POST",
        token,
        body: {
          action: reviewAction,
          credentialType: values.get("credentialType"),
          issuerReference: values.get("issuerReference"),
          evidenceReference: evidenceMode === "manual" ? values.get("evidenceReference") : undefined,
          providerCode: evidenceMode !== "manual" ? String(values.get("providerCode")).trim().toUpperCase() : undefined,
          signedEvidence: evidenceMode === "signed" ? String(values.get("signedEvidence")).trim() : undefined,
          lookupIssuer: evidenceMode === "issuer" || undefined,
          reason: values.get("reason") || undefined,
          renewalLeadDays: days ? Number(days) : undefined,
        },
      })
      setReviewing(null)
      setCredentials(await loadCredentials())
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not record the credential review.")
    } finally {
      setBusy(false)
    }
  }
  async function download(id: number) {
    try {
      const { blob, filename } = await downloadAdminBlob(
        `/api/hr/training/certificates/${id}/download`,
        token,
        `TRN-${id}.pdf`,
      )
      const link = document.createElement("a")
      link.href = URL.createObjectURL(blob)
      link.download = filename
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not download the certificate.",
      )
    }
  }
  return (
    <section
      aria-label="Training history"
      className="mt-4 rounded-lg border p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Training history</h3>
        <Link
          href={personal ? "/dashboard/me/training" : "/dashboard/training"}
          className="text-sm text-primary underline"
        >
          Training calendar
        </Link>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {allowed && (rows.length ? (
        <ul className="mt-2 divide-y">
          {rows.map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
            >
              <div>
                <p className="font-medium">{row.title}</p>
                <p>
                  {row.trainingDate} ·{" "}
                  {row.status.toLowerCase().replaceAll("_", " ")}
                </p>
              </div>
              {certificateAccess && row.certificateId && (
                <Button
                  size="small"
                  onClick={() => void download(row.certificateId!)}
                >
                  Certificate
                  {row.expiresOn ? ` · expires ${row.expiresOn}` : ""}
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">
          No training has been recorded.
        </p>
      ))}
      {credentialAccess && (
        <div className="mt-4 border-t pt-3">
          <h4 className="font-semibold">Professional credential verification</h4>
          {credentials.length ? (
            <ul className="divide-y">
              {credentials.map((credential) => (
                <li key={credential.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <div>
                    <p className="font-medium">{credential.title}</p>
                    <p>{credential.issuer} · {credential.status.toLowerCase()}
                      {credential.expiresOn && " · expires " + credential.expiresOn}</p>
                    {Boolean(credential.reviews?.length) && <details className="mt-1">
                      <summary>Review history</summary>
                      <ul className="mt-1 space-y-1">
                        {credential.reviews?.map((entry) => <li key={entry.id}>
                          {entry.action === "VERIFY" ? "Verified" : entry.action === "REJECT" ? "Rejected" : "Revoked"} ·{" "}
                          {new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Africa/Dar_es_Salaam" }).format(new Date(entry.reviewedAt))}
                          {entry.expiresOn && " · expiry " + entry.expiresOn}
                          {entry.evidenceReference && " · " + entry.evidenceReference}
                        </li>)}
                      </ul>
                    </details>}
                  </div>
                  {!personal && (
                    <Button size="small" onClick={() => {
                      setError("")
                      setReviewAction("VERIFY")
                      setEvidenceMode("manual")
                      setReviewing(credential)
                    }}>Review credential</Button>
                  )}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">No professional credentials are on file.</p>}
        </div>
      )}
      {!personal && reviewing && (
        <AppDrawer open onOpenChange={(open) => { if (!open && !busy) setReviewing(null) }}
          title="Review professional credential">
          <form key={reviewing.id} className="space-y-3 p-4" onSubmit={submitCredential}>
            <p className="font-medium">{reviewing.title}</p>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <Field label="Decision">
              <select className="rounded border bg-background p-2" value={reviewAction} onChange={(event) => {
                setReviewAction(event.target.value)
                if (event.target.value === "REJECT") setEvidenceMode("manual")
              }}>
                <option value="VERIFY">Verify or renew</option>
                <option value="REJECT">Reject</option>
                {["VERIFIED", "EXPIRED"].includes(reviewing.status) && <option value="REVOKE">Revoke</option>}
              </select>
            </Field>
            <Field label="Credential type" required>
              <select className="rounded border bg-background p-2" name="credentialType" defaultValue={reviewing.credentialType ?? "CERTIFICATE"}>
                <option value="CERTIFICATE">Certificate</option>
                <option value="LICENSE">Professional licence</option>
                <option value="CPD">Continuing professional development</option>
              </select>
            </Field>
            <Field label="Issuing body or register reference" required><Input name="issuerReference" maxLength={300} required /></Field>
            {reviewAction !== "REJECT" && <Field label="Evidence source">
              <select aria-label="Evidence source" className="rounded border bg-background p-2" value={evidenceMode} onChange={event => setEvidenceMode(event.target.value)}>
                <option value="manual">Manual evidence</option><option value="signed">Signed evidence</option><option value="issuer">Check with issuer</option>
              </select>
            </Field>}
            {evidenceMode !== "manual" ? <>
              <Field label="Issuer provider code" required><Input name="providerCode" maxLength={60} required /></Field>
              {evidenceMode === "signed" && <Field label="Signed issuer evidence" required><Textarea name="signedEvidence" maxLength={12000} required /></Field>}
            </> : <Field label="Verification evidence reference" required><Input name="evidenceReference" maxLength={300} required /></Field>}
            <Field label="Reason" required={reviewAction !== "VERIFY"}><Textarea name="reason" maxLength={1000} required={reviewAction !== "VERIFY"} /></Field>
            {reviewAction === "VERIFY" && reviewing.expiresOn && (
              <Field label="Renewal reminder days before expiry">
                <Input name="renewalLeadDays" type="number" min={1} max={365} defaultValue={String(reviewing.renewalLeadDays ?? 30)} />
              </Field>
            )}
            <Button type="submit" appearance="primary" disabled={busy}>Save review</Button>
          </form>
        </AppDrawer>
      )}
    </section>
  )
}
