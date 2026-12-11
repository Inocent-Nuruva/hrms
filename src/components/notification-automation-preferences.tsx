"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { FluentSelect } from "@/components/ui/fluent-select"
import { Input } from "@/components/ui/input"
import { notificationAutomationApi, type AutomationPreferences, type Birthday } from "@/lib/notification-automation-api"
import { readStoredSessionTokens } from "@/lib/session-client"
import type { NotificationChannel } from "@/lib/admin-api"

const channels: { value: NotificationChannel; label: string }[] = [
  { value: "IN_APP", label: "In-app" }, { value: "EMAIL", label: "Email" },
  { value: "SMS", label: "SMS" }, { value: "PUSH", label: "Push" },
]

export function NotificationAutomationPreferences() {
  const [token] = React.useState(() => readStoredSessionTokens().accessToken)
  const [settings, setSettings] = React.useState<AutomationPreferences | null>(null)
  const [calendar, setCalendar] = React.useState<Birthday[] | null>(null)
  const [days, setDays] = React.useState("31")
  const [error, setError] = React.useState("")
  const [saving, setSaving] = React.useState(false)
  const [saved, setSaved] = React.useState(false)
  const [greetings, setGreetings] = React.useState<Record<number, "sending" | "sent">>({})

  React.useEffect(() => {
    let current = true
    if (!token) return
    void notificationAutomationApi.preferences(token)
      .then(value => { if (current) setSettings(value) })
      .catch(error => { if (current) setError(error instanceof Error ? error.message : "Unable to load preferences.") })
    return () => { current = false }
  }, [token])

  React.useEffect(() => {
    let current = true
    if (token) void notificationAutomationApi.birthdays(token, Number(days))
      .then(value => { if (current) setCalendar(value.enabled ? value.birthdays : null) })
      .catch(() => { if (current) setCalendar(null) })
    return () => { current = false }
  }, [days, token, saved])

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!settings || saving) return
    setSaving(true)
    setError("")
    try { setSettings(await notificationAutomationApi.savePreferences(token, settings)); setSaved(true) }
    catch (error) { setError(error instanceof Error ? error.message : "Unable to save preferences.") }
    finally { setSaving(false) }
  }

  async function greet(employeeId: number) {
    setGreetings(current => ({ ...current, [employeeId]: "sending" }))
    setError("")
    try {
      await notificationAutomationApi.greet(token, employeeId)
      setGreetings(current => ({ ...current, [employeeId]: "sent" }))
    } catch (error) {
      setGreetings(current => { const updated = { ...current }; delete updated[employeeId]; return updated })
      setError(error instanceof Error ? error.message : "Unable to send the birthday greeting.")
    }
  }

  return <section className="space-y-3 border-b border-border pb-4">
    <h4 className="text-sm font-semibold">Birthday privacy and quiet hours</h4>
    {settings && <form className="space-y-3" onSubmit={event => void submit(event)}>
      <fieldset disabled={saving} className="grid gap-3 sm:grid-cols-2">
        <fieldset className="sm:col-span-2 space-y-1"><legend className="text-sm font-medium">Scheduled reminder channels</legend>
          <div className="flex flex-wrap gap-3">{channels.map(({ value, label }) => {
            const allowed = settings.allowedChannels ?? channels.map(entry => entry.value)
            return <label key={value} className="flex items-center gap-1 text-sm">
              <Checkbox checked={allowed.includes(value)} onCheckedChange={checked => {
                setSaved(false)
                setSettings({ ...settings, allowedChannels: checked === true
                  ? [...allowed, value] : allowed.filter(channel => channel !== value) })
              }} />{label}
            </label>
          })}</div>
        </fieldset>
        {([
          ["birthdayGreetings", "Receive a private birthday greeting", true],
          ["birthdayPublication", "Allow my birthday to be shared with the configured audience", false],
          ["birthdayAnnouncements", "Receive other employees’ birthday announcements", false],
        ] as const).map(([field, label, fallback]) =>
          <label key={field} className="flex items-center gap-2 text-sm sm:col-span-2">
            <Checkbox checked={settings[field] ?? fallback}
              onCheckedChange={checked => { setSaved(false); setSettings({ ...settings, [field]: checked === true }) }} />
            {label}
          </label>,
        )}
        <label className="space-y-1 text-sm"><span>Quiet hours start</span><Input type="time" value={settings.quietFrom ?? ""}
          onChange={event => { setSaved(false); setSettings({ ...settings, quietFrom: event.target.value || null }) }} /></label>
        <label className="space-y-1 text-sm"><span>Quiet hours end</span><Input type="time" value={settings.quietTo ?? ""}
          onChange={event => { setSaved(false); setSettings({ ...settings, quietTo: event.target.value || null }) }} /></label>
        <FluentSelect label="Preferred language" value={settings.language ?? "en"} onChange={value => {
          setSaved(false); setSettings({ ...settings, language: value === "sw" ? "sw" : "en" })
        }} options={[{ value: "en", label: "English" }, { value: "sw", label: "Swahili" }]} disabled={saving} />
      </fieldset>
      <Button type="submit" size="sm" disabled={saving}>{saving ? "Saving…" : "Save preferences"}</Button>
      {saved && <span role="status" className="ml-2 text-sm text-muted-foreground">Preferences saved.</span>}
    </form>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {calendar && <div className="space-y-2">
      <FluentSelect label="Birthday calendar" value={days} onChange={setDays}
        options={[{ value: "1", label: "Today" }, { value: "7", label: "Next 7 days" }, { value: "31", label: "Next 31 days" }]} />
      {calendar.length ? <ul className="text-sm">{calendar.map(({ name, month, day, greetingId }, index) =>
        <li key={name + ":" + month + ":" + day + ":" + index} className="flex flex-wrap items-center justify-between gap-2 border-t py-1">
          {new Intl.DateTimeFormat(undefined, { month: "long", day: "numeric", timeZone: "UTC" })
            .format(new Date(Date.UTC(2000, month - 1, day)))} · {name}
          {greetingId && <Button type="button" size="sm" variant="outline" disabled={Boolean(greetings[greetingId])}
            aria-label={`Send a birthday greeting to ${name}`} onClick={() => void greet(greetingId)}>
            {greetings[greetingId] === "sent" ? "Greeting sent" : greetings[greetingId] === "sending" ? "Sending…" : "Send greeting"}
          </Button>}
        </li>,
      )}</ul> : <p className="text-sm text-muted-foreground">No visible birthdays in this period.</p>}
    </div>}
  </section>
}
