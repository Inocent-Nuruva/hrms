"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { adminRequest, type AdminRecord } from "@/lib/admin-api"

type SharedProps = {
  token: string
  id: string | number
  editable: boolean
  onChanged?: (record?: AdminRecord) => void
}

type Attempt = { attempt_number: number; started_at: string; finished_at: string | null; status: string; outcome: string | null }
type TemplateVersion = { version: number; created_at: string }
const show = (value: string) => value.toLowerCase().replace(/_/g, " ")
const errorText = (error: unknown) => error instanceof Error ? error.message : "The request failed."

export function NotificationDeliveryActions({ token, id, status, editable, onChanged }: SharedProps & { status: string }) {
  const [attempts, setAttempts] = React.useState<Attempt[] | null>(null)
  const [message, setMessage] = React.useState("")
  const [error, setError] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const path = "/api/notifications/deliveries/" + encodeURIComponent(id)

  async function load() {
    setBusy(true)
    setError("")
    try { setAttempts(await adminRequest<Attempt[]>(path + "/attempts", { token })) }
    catch (error) { setError(errorText(error)) }
    finally { setBusy(false) }
  }
  async function retry() {
    setBusy(true)
    setError("")
    try {
      await adminRequest(path + "/retry", { token, method: "POST" })
      setMessage("The retry was scheduled.")
      onChanged?.()
    } catch (error) { setError(errorText(error)) }
    finally { setBusy(false) }
  }

  return <section className="space-y-3">
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void load()}>Delivery attempts</Button>
      {editable && status === "PERMANENT_FAILURE" && !message &&
        <Button type="button" size="sm" disabled={busy} onClick={() => void retry()}>Retry delivery</Button>}
    </div>
    {message && <p role="status" className="text-sm">{message}</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {attempts && <ol className="space-y-2 text-sm">
      {attempts.map(attempt => <li key={attempt.attempt_number}>
        {new Date(attempt.started_at).toLocaleString()} · Attempt {attempt.attempt_number} · {show(attempt.status)}
        {attempt.outcome && <p className="text-xs text-muted-foreground">{attempt.outcome}</p>}
      </li>)}
      {attempts.length === 0 && <li>No attempts recorded.</li>}
    </ol>}
  </section>
}

export function NotificationTemplateActions({ token, id, editable, onChanged }: SharedProps) {
  const [preview, setPreview] = React.useState<{ title: string; systemMessage: string; emailSubject: string | null; emailBody: string | null; mobileMessage: string | null } | null>(null)
  const [versions, setVersions] = React.useState<TemplateVersion[] | null>(null)
  const [duplicateCode, setDuplicateCode] = React.useState("")
  const [error, setError] = React.useState("")
  const [message, setMessage] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const path = "/api/notifications/templates/" + encodeURIComponent(id)

  async function request(action: () => Promise<void>) {
    setBusy(true)
    setError("")
    setMessage("")
    try { await action() }
    catch (error) { setError(errorText(error)) }
    finally { setBusy(false) }
  }

  return <section className="space-y-3">
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" size="sm" type="button" disabled={busy} onClick={() => void request(async () =>
        setPreview(await adminRequest(path + "/preview", { token }))
      )}>Preview template</Button>
      <Button variant="outline" size="sm" type="button" disabled={busy} onClick={() => void request(async () =>
        setVersions(await adminRequest(path + "/versions", { token }))
      )}>Version history</Button>
    </div>
    {preview && <dl className="space-y-2 rounded-lg border border-border p-3 text-sm">
      {([["Title", preview.title], ["In-app", preview.systemMessage], ["Email subject", preview.emailSubject],
        ["Email body", preview.emailBody], ["Mobile", preview.mobileMessage]] as const).filter(([, value]) => !!value)
        .map(([name, value]) => <div key={name}><dt className="font-medium">{name}</dt><dd className="whitespace-pre-wrap">{value}</dd></div>)}
    </dl>}
    {versions && <ol className="space-y-2 text-sm">
      {versions.map(row => <li className="flex flex-wrap items-center gap-2" key={row.version}>
        <span>Version {row.version} · {new Date(row.created_at).toLocaleString()}</span>
        {editable && row.version !== versions[0]?.version &&
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void request(async () => {
            const restored = await adminRequest<AdminRecord>(path + "/versions/" + row.version + "/restore", { token, method: "POST" })
            onChanged?.(restored)
            setVersions(await adminRequest(path + "/versions", { token }))
            setMessage("Template restored.")
          })}>Restore</Button>}
      </li>)}
      {!versions.length && <li>No versions recorded.</li>}
    </ol>}
    {editable && <form className="flex flex-wrap gap-2" onSubmit={event => {
      event.preventDefault()
      void request(async () => {
        await adminRequest(path + "/duplicate", { token, method: "POST", body: { template_code: duplicateCode.trim() } })
        setDuplicateCode("")
        setMessage("Draft copy created.")
        onChanged?.()
      })
    }}>
      <Input className="max-w-xs" aria-label="Template copy code" placeholder="New template code"
        value={duplicateCode} maxLength={120} onChange={event => setDuplicateCode(event.target.value)} />
      <Button type="submit" variant="outline" size="sm" disabled={busy || !duplicateCode.trim()}>Duplicate template</Button>
    </form>}
    {message && <p role="status" className="text-sm">{message}</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </section>
}
