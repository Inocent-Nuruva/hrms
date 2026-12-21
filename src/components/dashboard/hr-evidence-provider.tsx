"use client"

import * as React from "react"
import { Button, Field, Input, Textarea } from "@fluentui/react-components"
import { adminRequest } from "@/lib/admin-api"

type Provider = { code: string; issuerName: string | null; publicKey: string; active: boolean; connectionCode: string | null; lastPollAt: string | null; pollStatus: string | null }

export function HrEvidenceProvider({ token, purpose }: { token: string; purpose: "KPI" | "CREDENTIAL" }) {
  const [busy, setBusy] = React.useState(false)
  const [message, setMessage] = React.useState("")
  const [error, setError] = React.useState(false)
  const [opened, setOpened] = React.useState(false)
  const [providers, setProviders] = React.useState<Provider[]>([])
  const [editing, setEditing] = React.useState<Provider | null>(null)
  const refresh = React.useCallback(async () => setProviders(await adminRequest<Provider[]>(`/api/hr/evidence/providers?purpose=${purpose}`, { token, dedupe: false })), [purpose, token])
  React.useEffect(() => {
    if (opened) void refresh().catch((cause: Error) => { setError(true); setMessage(cause.message) })
  }, [opened, refresh])

  async function submit(event: React.FormEvent<HTMLFormElement>, configure: boolean) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const code = String(data.get("code")).trim().toUpperCase()
    setBusy(true)
    setMessage("")
    setError(false)
    try {
      await adminRequest("/api/hr/evidence/" + (configure ? "providers" : "kpi-observations"), {
        token, method: "POST", body: configure
          ? { code, purpose, publicKey: data.get("publicKey"), active: data.get("active") === "on",
            connectionCode: String(data.get("connectionCode") ?? "").trim().toUpperCase() || null,
            issuerName: purpose === "CREDENTIAL" ? data.get("issuerName") : undefined }
          : { providerCode: code, evidence: String(data.get("evidence")).trim() },
      })
      setMessage(configure ? "Evidence provider saved." : "Signed KPI observation accepted.")
      form.reset()
      if (configure) { setEditing(null); await refresh() }
    } catch (cause) {
      setError(true)
      setMessage(cause instanceof Error ? cause.message : "Could not save the evidence.")
    } finally {
      setBusy(false)
    }
  }

  async function synchronize(code: string) {
    setBusy(true); setError(false); setMessage("")
    try {
      const result = await adminRequest<{ status: string; imported?: number }>(`/api/hr/development/kpi-connections/${encodeURIComponent(code)}/sync`, { token, method: "POST" })
      setError(result.status === "RETRY")
      setMessage(result.status === "SYNCED" ? `Imported ${result.imported ?? 0} new observations.` : result.status === "RUNNING" ? "Synchronization is already running." : "Synchronization failed and will retry.")
      await refresh()
    } catch (cause) { setError(true); setMessage(cause instanceof Error ? cause.message : "Synchronization failed.") }
    finally { setBusy(false) }
  }

  return <details className="rounded-lg border p-3" onToggle={event => setOpened(event.currentTarget.open)}>
    <summary className="cursor-pointer font-medium">{purpose === "KPI" ? "KPI evidence providers" : "Credential issuers"}</summary>
    {providers.length > 0 && <ul className="mt-3 space-y-2">
      {providers.map(provider => <li className="flex flex-wrap items-center gap-2" key={provider.code}>
        <span>{provider.code} · {provider.active ? provider.connectionCode ?? "Manual evidence" : "Inactive"}
          {provider.lastPollAt && <> · {provider.pollStatus === "SYNCED" ? "Synced" : "Retry pending"} {new Date(provider.lastPollAt).toLocaleString("en-TZ", { timeZone: "Africa/Dar_es_Salaam" })}</>}
        </span>
        <Button size="small" disabled={busy} onClick={() => setEditing(provider)}>Edit {provider.code}</Button>
        {purpose === "KPI" && provider.active && provider.connectionCode && <Button size="small" disabled={busy} onClick={() => void synchronize(provider.code)}>Sync now</Button>}
      </li>)}
    </ul>}
    <div className="mt-3 grid gap-4 md:grid-cols-2">
      <form key={editing?.code ?? "create"} className="space-y-2" onSubmit={(event) => void submit(event, true)}>
        <Field label="Provider code" required><Input name="code" maxLength={60} defaultValue={editing?.code} readOnly={Boolean(editing)} required /></Field>
        {purpose === "CREDENTIAL" && <Field label="Issuing organization name" required><Input name="issuerName" maxLength={150} defaultValue={editing?.issuerName ?? ""} required /></Field>}
        <Field label="Issuer Ed25519 public key (PEM)" required><Textarea name="publicKey" maxLength={1000} defaultValue={editing?.publicKey} required /></Field>
        <Field label="Approved connection code"><Input name="connectionCode" maxLength={60} defaultValue={editing?.connectionCode ?? ""} /></Field>
        <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={editing?.active ?? true} />Provider active</label>
        <Button type="submit" disabled={busy}>Save provider</Button>
        {editing && <Button disabled={busy} onClick={() => setEditing(null)}>Cancel edit</Button>}
      </form>
      {purpose === "KPI" && <form className="space-y-2" onSubmit={(event) => void submit(event, false)}>
        <Field label="Observation provider code" required><Input name="code" maxLength={60} required /></Field>
        <Field label="Signed daily KPI observation" required><Textarea name="evidence" maxLength={12000} required /></Field>
        <Button type="submit" disabled={busy}>Import observation</Button>
      </form>}
    </div>
    {message && <p className={error ? "mt-2 text-sm text-red-700" : "mt-2 text-sm"} role={error ? "alert" : "status"}>{message}</p>}
  </details>
}
