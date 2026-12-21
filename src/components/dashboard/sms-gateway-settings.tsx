"use client"

import * as React from "react"
import { getSmsGateway, inheritSmsGateway, saveSmsGateway, type SmsGatewaySettings } from "@/lib/admin-api"
import { readStoredSessionTokens } from "@/lib/session-client"
import { primaryButtonClass } from "@/components/dashboard/talent-visuals"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { FluentSelect } from "@/components/ui/fluent-select"
import { Checkbox } from "@/components/ui/checkbox"

function EndpointSelect({ initial, endpoints, disabled }: { initial: string; endpoints: string[]; disabled?: boolean }) {
  const [value, setValue] = React.useState(initial)
  return <>
    <FluentSelect id="sms-endpoint" ariaLabel="Provider endpoint" value={value} onChange={setValue} disabled={disabled}
      placeholder="Choose an approved endpoint" options={endpoints.map(url => ({ value: url, label: url }))} />
    <input type="hidden" name="endpoint" value={value} />
  </>
}

export function CompanySmsGatewaySettings({ canEdit }: { canEdit: boolean }) {
  const [open, setOpen] = React.useState(false)
  return <details onToggle={event => setOpen(event.currentTarget.open)} className="rounded-lg border p-4">
    <summary className="cursor-pointer text-sm font-semibold">Company gateway and SMS tariff</summary>
    {open && <div className="mt-3"><SmsGatewaySettingsPanel canEdit={canEdit} company /></div>}
  </details>
}

export function SmsGatewaySettingsPanel({ canEdit, company = false }: { canEdit: boolean; company?: boolean }) {
  const [settings, setSettings] = React.useState<SmsGatewaySettings | null>(null)
  const [error, setError] = React.useState("")
  const [saved, setSaved] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [revision, setRevision] = React.useState(0)
  React.useEffect(() => {
    let active = true
    getSmsGateway(readStoredSessionTokens().accessToken, company).then(result => {
      if (active) setSettings(result)
    }).catch(err => { if (active) setError(err instanceof Error ? err.message : "Could not load the SMS gateway.") })
    return () => { active = false }
  }, [company])

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!settings || !canEdit || busy) return
    const fields = new FormData(event.currentTarget)
    if (!String(fields.get("endpoint") ?? "")) { setError("Choose an approved endpoint."); return }
    const password = String(fields.get("password") ?? "")
    const currency = String(fields.get("currency") ?? "").trim().toUpperCase()
    const perSegment = String(fields.get("per_segment") ?? "").trim()
    if (Boolean(currency) !== Boolean(perSegment)) { setError("Enter both SMS tariff fields or leave both blank."); return }
    setBusy(true)
    setError("")
    setSaved(false)
    try {
      const result = await saveSmsGateway(readStoredSessionTokens().accessToken, {
        endpoint: fields.get("endpoint"), username: fields.get("username"), shortcode: fields.get("shortcode"),
        channel: fields.get("channel"), enabled: fields.has("enabled"), ...(password ? { password } : {}),
        tariff: currency && perSegment ? { currency, per_segment: perSegment } : null,
      }, company)
      setSettings(result)
      setRevision(n => n + 1)
      setSaved(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the SMS gateway.")
    } finally { setBusy(false) }
  }

  async function inherit() {
    setBusy(true)
    setError("")
    try {
      setSettings(await inheritSmsGateway(readStoredSessionTokens().accessToken))
      setRevision(n => n + 1)
      setSaved(true)
    } catch (error) { setError(error instanceof Error ? error.message : "Could not restore the platform gateway.") }
    finally { setBusy(false) }
  }

  return <section aria-label="SMS gateway" className="space-y-3 rounded-xl border border-border bg-card p-4">
    <h2 className="font-semibold">SMS gateway</h2>
    {company && settings?.source === "inherited" && <p className="text-sm text-muted-foreground">This company uses the platform gateway. Save provider credentials here to use a company account.</p>}
    {error && <p role="alert">{error}</p>}
    {saved && <p role="status">SMS gateway saved.</p>}
    {!settings && !error && <p role="status">Loading SMS gateway…</p>}
    {settings && <form key={revision} onSubmit={submit} onChange={() => setSaved(false)}>
      <fieldset disabled={!canEdit || busy} className="grid gap-3 sm:grid-cols-2">
        <FormField label="Provider endpoint" htmlFor="sms-endpoint" required>
          <EndpointSelect initial={settings.endpoint || ""} endpoints={settings.approved_endpoints} disabled={!canEdit || busy} />
        </FormField>
        <FormField label="Provider account" htmlFor="sms-username" required><Input id="sms-username" name="username" autoComplete="off" required maxLength={160} defaultValue={settings.username} /></FormField>
        <FormField label="Gateway password" htmlFor="sms-password" hint={settings.password_configured ? "A password is configured. Leave blank to keep it for this account." : "Enter the password supplied by your provider."}>
          <Input id="sms-password" name="password" type="password" autoComplete="new-password" maxLength={2048} disabled={!settings.password_storage_ready} />
        </FormField>
        <FormField label="Sender short code" htmlFor="sms-shortcode" required><Input id="sms-shortcode" name="shortcode" required maxLength={80} defaultValue={settings.shortcode} /></FormField>
        <FormField label="Channel" htmlFor="sms-channel"><Input id="sms-channel" name="channel" maxLength={80} defaultValue={settings.channel} /></FormField>
        <FormField label="Tariff currency" htmlFor="sms-currency"><Input id="sms-currency" name="currency" maxLength={3} placeholder="TZS" defaultValue={settings.tariff?.currency ?? ""} /></FormField>
        <FormField label="Cost per SMS segment" htmlFor="sms-per-segment"><Input id="sms-per-segment" name="per_segment" inputMode="decimal" maxLength={15} defaultValue={settings.tariff?.per_segment ?? ""} /></FormField>
        <label className="flex items-center gap-2 text-sm"><Checkbox name="enabled" defaultChecked={settings.enabled} disabled={!canEdit || busy} onCheckedChange={() => setSaved(false)} />Enable gateway</label>
        {canEdit && !settings.password_storage_ready && <p className="text-sm sm:col-span-2">Ask the installation administrator to configure the field-encryption key to store a new password.</p>}
        {canEdit && !settings.approved_endpoints.length && <p className="text-sm sm:col-span-2">Ask the installation administrator to register the provider endpoint.</p>}
        {canEdit && <div><button className={primaryButtonClass} type="submit" disabled={!settings.approved_endpoints.length}>{busy ? "Saving…" : "Save gateway"}</button></div>}
        {company && canEdit && settings.source === "company" && <button type="button" className="justify-self-start text-sm underline" onClick={() => void inherit()}>Use platform gateway</button>}
      </fieldset>
    </form>}
  </section>
}
