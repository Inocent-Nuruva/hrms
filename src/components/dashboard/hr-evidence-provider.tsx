"use client"

import * as React from "react"
import { Badge, Button, Field, MessageBar, MessageBarBody, Switch, Input, Textarea } from "@fluentui/react-components"
import { UmojaSpinner as Spinner } from "@/components/ui/umoja-loader"
import { ArrowSync20Regular, ChevronDown20Regular, DocumentArrowUp20Regular, Edit20Regular, Save20Regular, ShieldKeyhole20Regular } from "@fluentui/react-icons"
import { adminRequest } from "@/lib/admin-api"

type Provider = { code: string; issuerName: string | null; publicKey: string; active: boolean; connectionCode: string | null; lastPollAt: string | null; pollStatus: string | null }

export function HrEvidenceProvider({ token, purpose }: { token: string; purpose: "KPI" | "CREDENTIAL" }) {
  const [busy, setBusy] = React.useState(false)
  const [message, setMessage] = React.useState("")
  const [error, setError] = React.useState(false)
  const [opened, setOpened] = React.useState(false)
  const [loading, setLoading] = React.useState(false)
  const [loadError, setLoadError] = React.useState(false)
  const [providers, setProviders] = React.useState<Provider[]>([])
  const [editing, setEditing] = React.useState<Provider | null>(null)
  const panelId = React.useId()
  const refresh = React.useCallback(async () => setProviders(await adminRequest<Provider[]>(`/api/hr/evidence/providers?purpose=${purpose}`, { token, dedupe: false })), [purpose, token])
  const loadProviders = React.useCallback(async () => {
    setLoading(true)
    setLoadError(false)
    setError(false)
    setMessage("")
    try { await refresh() }
    catch (cause) { setLoadError(true); setError(true); setMessage(cause instanceof Error ? cause.message : "Could not load providers.") }
    finally { setLoading(false) }
  }, [refresh])
  React.useEffect(() => {
    if (!opened) return
    void loadProviders()
  }, [opened, loadProviders])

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

  return <section className="overflow-hidden rounded-xl border border-border bg-card text-foreground" aria-label={purpose === "KPI" ? "KPI evidence providers" : "Credential issuers"}>
    <button type="button" aria-expanded={opened} aria-controls={panelId} onClick={() => setOpened((value) => !value)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/30 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary sm:px-5">
      <span className="flex min-w-0 items-center gap-3"><ShieldKeyhole20Regular aria-hidden="true" className="size-5 shrink-0 text-primary" /><span className="min-w-0"><span className="block font-semibold">{purpose === "KPI" ? "KPI evidence providers" : "Credential issuers"}</span><span className="block text-xs text-muted-foreground">Manage trusted issuers and signed evidence.</span></span></span>
      <ChevronDown20Regular aria-hidden="true" className={`size-5 shrink-0 text-muted-foreground transition-transform ${opened ? "rotate-180" : ""}`} />
    </button>
    {opened && <div id={panelId} className="space-y-5 border-t border-border px-4 pb-20 pt-4 sm:px-5 sm:pb-5">
      {message && <MessageBar intent={error ? "error" : "success"} role={error ? "alert" : "status"}><MessageBarBody>{message}</MessageBarBody></MessageBar>}
      <div>
        <h3 className="text-sm font-semibold">Configured providers</h3>
        {loading ? <div className="py-4"><Spinner size="small" label="Loading providers…" /></div> : loadError ? <Button type="button" className="mt-2" appearance="secondary" icon={<ArrowSync20Regular aria-hidden="true" />} onClick={() => void loadProviders()}>Retry loading providers</Button> : providers.length > 0 ? <ul className="mt-2 divide-y divide-border rounded-lg border border-border">
          {providers.map(provider => <li className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5" key={provider.code}>
            <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="font-mono text-sm font-semibold">{provider.code}</span><Badge appearance="outline" color={provider.active ? "success" : "subtle"}>{provider.active ? "Active" : "Inactive"}</Badge></div><p className="mt-0.5 text-xs text-muted-foreground">{provider.connectionCode ? `Connection ${provider.connectionCode}` : "Manual evidence"}{provider.lastPollAt && <> · {provider.pollStatus === "SYNCED" ? "Synced" : "Retry pending"} {new Date(provider.lastPollAt).toLocaleString("en-TZ", { timeZone: "Africa/Dar_es_Salaam" })}</>}</p></div>
            <div className="flex flex-wrap gap-2"><Button type="button" size="small" appearance="subtle" icon={<Edit20Regular aria-hidden="true" />} disabled={busy} onClick={() => setEditing(provider)}>Edit</Button>{purpose === "KPI" && provider.active && provider.connectionCode && <Button type="button" size="small" appearance="secondary" icon={<ArrowSync20Regular aria-hidden="true" />} disabled={busy} onClick={() => void synchronize(provider.code)}>Sync now</Button>}</div>
          </li>)}
        </ul> : <p className="mt-2 rounded-lg border border-dashed border-border px-4 py-5 text-sm text-muted-foreground">No providers configured yet.</p>}
      </div>
      <div className={`grid gap-5 ${purpose === "KPI" ? "xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]" : ""}`}>
        <form key={editing?.code ?? "create"} className="min-w-0 space-y-4 rounded-lg border border-border p-4" onSubmit={(event) => void submit(event, true)}>
          <div><h3 className="text-sm font-semibold">{editing ? `Edit ${editing.code}` : "Add a provider"}</h3><p className="mt-0.5 text-xs text-muted-foreground">Register a trusted public key for signed evidence.</p></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Provider code" required hint="A stable identifier for this issuer."><Input className="w-full" name="code" maxLength={60} defaultValue={editing?.code} readOnly={Boolean(editing)} required /></Field>
            {purpose === "CREDENTIAL" && <Field label="Issuing organization name" required><Input className="w-full" name="issuerName" maxLength={150} defaultValue={editing?.issuerName ?? ""} required /></Field>}
            <Field label="Approved connection code" hint="Leave blank for manual evidence."><Input className="w-full" name="connectionCode" maxLength={60} defaultValue={editing?.connectionCode ?? ""} /></Field>
          </div>
          <Field label="Issuer Ed25519 public key (PEM)" required hint="Paste the complete PEM public key, including its BEGIN and END lines."><Textarea className="w-full font-mono text-xs" name="publicKey" maxLength={1000} defaultValue={editing?.publicKey} rows={5} required /></Field>
          <Switch name="active" label="Provider active" defaultChecked={editing?.active ?? true} />
          <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">{editing && <Button type="button" appearance="secondary" disabled={busy} onClick={() => setEditing(null)}>Cancel edit</Button>}<Button type="submit" appearance="primary" icon={<Save20Regular aria-hidden="true" />} disabled={busy} data-hrms-button-tone="brand" style={{ backgroundColor: "var(--primary)", color: "var(--primary-foreground)" }}>{busy ? "Saving…" : "Save provider"}</Button></div>
        </form>
        {purpose === "KPI" && <form className="min-w-0 space-y-4 rounded-lg border border-border p-4" onSubmit={(event) => void submit(event, false)}>
          <div><h3 className="text-sm font-semibold">Import signed observation</h3><p className="mt-0.5 text-xs text-muted-foreground">Submit a provider-signed daily KPI observation.</p></div>
          <Field label="Observation provider code" required><Input className="w-full" name="code" maxLength={60} required /></Field>
          <Field label="Signed daily KPI observation" required><Textarea className="w-full font-mono text-xs" name="evidence" maxLength={12000} rows={5} required /></Field>
          <div className="flex justify-end border-t border-border pt-3"><Button type="submit" appearance="secondary" icon={<DocumentArrowUp20Regular aria-hidden="true" />} disabled={busy}>Import observation</Button></div>
        </form>}
      </div>
    </div>}
  </section>
}
