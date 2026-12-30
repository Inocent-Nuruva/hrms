"use client"

import * as React from "react"
import { Badge, Button, Card, Field, Input, Text, Textarea } from "@fluentui/react-components"
import { Add20Regular, Mail20Regular, Search20Regular } from "@fluentui/react-icons"
import { PageShell } from "@/components/dashboard/page-shell"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { searchHrBroadcastRecipients, sendHrBroadcast, type AdminRecord } from "@/lib/admin-api"
import { readStoredToken } from "@/components/dashboard/employee-profile/profile-shared"

type Recipient = { id: number; firstName: string; lastName: string; employeeNo: string }
const text = (value: unknown) => value == null ? "" : String(value)
const toRecipient = (row: AdminRecord): Recipient => ({
  id: Number(row.id),
  firstName: text(row.first_name),
  lastName: text(row.last_name),
  employeeNo: text(row.employee_no),
})
const recipientName = (recipient: Recipient) => `${recipient.firstName} ${recipient.lastName}`.trim() || recipient.employeeNo

function previewMessage(message: string, recipient: Recipient) {
  const hasNameToken = message.includes("{{first_name}}") || message.includes("{{full_name}}")
  const personalized = message.replaceAll("{{first_name}}", recipient.firstName).replaceAll("{{full_name}}", recipientName(recipient))
  return hasNameToken ? personalized : `Hello ${recipient.firstName || "colleague"},\n\n${personalized}`
}

export function HrBroadcastView({ embedded = false }: { embedded?: boolean }) {
  const actor = useDashboardActor()
  const authorized = actor.ready && canPerformPermission(actor.permissionLabels, "notifications:send")
  const [search, setSearch] = React.useState("")
  const [results, setResults] = React.useState<Recipient[]>([])
  const [selected, setSelected] = React.useState<Recipient[]>([])
  const [searching, setSearching] = React.useState(false)
  const [sending, setSending] = React.useState(false)
  const [title, setTitle] = React.useState("")
  const [message, setMessage] = React.useState("")
  const [error, setError] = React.useState("")
  const [outcome, setOutcome] = React.useState("")
  const [complete, setComplete] = React.useState(false)
  const requestId = React.useRef<string | null>(null)

  function changed() {
    setComplete(false)
    setOutcome("")
    requestId.current = null
  }

  async function findRecipients() {
    const token = readStoredToken()
    if (!token || !authorized) return
    if (search.trim().length < 2) { setError("Enter at least two characters to find employees."); return }
    setSearching(true)
    setError("")
    try {
      setResults((await searchHrBroadcastRecipients(token, search.trim())).map(toRecipient))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not search employees.")
    } finally {
      setSearching(false)
    }
  }

  async function send() {
    const token = readStoredToken()
    if (!token || !authorized || sending || complete) return
    if (!selected.length || !title.trim() || !message.trim()) { setError("Select at least one employee and enter a title and message."); return }
    const confirmed = await fluentConfirm(`Record a personalized notification for ${selected.length} selected employee${selected.length === 1 ? "" : "s"}?`, {
      title: "Send HR broadcast?", confirmLabel: "Send", cancelLabel: "Review message",
    })
    if (!confirmed) return
    setSending(true)
    setError("")
    try {
      requestId.current ??= crypto.randomUUID()
      const result = await sendHrBroadcast(token, {
        requestId: requestId.current,
        employeeIds: selected.map((recipient) => recipient.id),
        title: title.trim(),
        message: message.trim(),
      })
      setOutcome(`${result.accepted} notification${result.accepted === 1 ? "" : "s"} recorded or already present. ${result.skipped} skipped by configuration or preferences. ${result.failed} failed to queue.`)
      if (result.failed === 0) setComplete(true)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send the broadcast.")
    } finally {
      setSending(false)
    }
  }

  const content =
    <div className="space-y-5 py-5">
      <div>
        <Text as="h1" size={700} weight="semibold">HR Broadcast</Text>
        <p className="text-sm text-muted-foreground">Send one HR message to selected employees. Each notification addresses the employee by name and follows their enabled notification channels.</p>
      </div>
      {!actor.ready ? <Text role="status">Checking access…</Text> : !authorized ? <Card><Text role="alert">You do not have permission to send HR broadcasts.</Text></Card> : <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(18rem,0.8fr)]">
        <div className="space-y-4">
          <Card className="space-y-3">
            <Text as="h2" size={500} weight="semibold">1. Select recipients</Text>
            <Field label="Find employees" hint="Search by name or employee number. Results are limited to employees in your authorized scope.">
              <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); void findRecipients() }}>
                <Input className="min-w-0 flex-1" value={search} onChange={(_event, data) => setSearch(data.value)} contentBefore={<Search20Regular />} maxLength={100} />
                <Button type="submit" disabled={searching}>{searching ? "Searching…" : "Search"}</Button>
              </form>
            </Field>
            {results.length ? <div className="max-h-60 space-y-2 overflow-auto" aria-label="Employee search results">
              {results.map((recipient) => <div key={recipient.id} className="flex items-center justify-between gap-3 rounded-md border border-border p-2">
                <div><Text weight="semibold">{recipientName(recipient)}</Text><p className="text-xs text-muted-foreground">{recipient.employeeNo}</p></div>
                <Button size="small" icon={<Add20Regular />} disabled={selected.length >= 100 || selected.some((row) => row.id === recipient.id)} onClick={() => { setSelected((current) => [...current, recipient]); changed() }}>Add</Button>
              </div>)}
            </div> : search.trim().length >= 2 && !searching ? <Text size={200}>No results yet. Search to find eligible employees.</Text> : null}
            <div className="flex flex-wrap items-center gap-2"><Text weight="semibold">Selected</Text><Badge>{selected.length} / 100</Badge></div>
            {!selected.length ? <Text size={200}>Add one or more employees before sending.</Text> : <div className="flex flex-wrap gap-2">
              {selected.map((recipient) => <Button key={recipient.id} appearance="outline" size="small" onClick={() => { setSelected((current) => current.filter((row) => row.id !== recipient.id)); changed() }} aria-label={`Remove ${recipientName(recipient)}`}>{recipientName(recipient)} ×</Button>)}
            </div>}
          </Card>
          <Card className="space-y-3">
            <Text as="h2" size={500} weight="semibold">2. Write the message</Text>
            <Field label="Title" required><Input value={title} maxLength={120} onChange={(_event, data) => { setTitle(data.value); changed() }} /></Field>
            <Field label="Message" required hint="A greeting with each employee's first name is added automatically. You may also write {{first_name}} or {{full_name}} where the name should appear."><Textarea value={message} maxLength={2000} rows={7} onChange={(_event, data) => { setMessage(data.value); changed() }} /></Field>
            <Text size={200} className="text-muted-foreground">Notifications are recorded in-app and queued for enabled channels. Email, SMS, or push delivery is confirmed separately by their delivery logs.</Text>
            {error ? <Text role="alert">{error}</Text> : null}
            {outcome ? <Text role="status">{outcome}</Text> : null}
            <Button appearance="primary" icon={<Mail20Regular />} disabled={sending || complete || !selected.length || !title.trim() || !message.trim()} onClick={() => void send()}>{sending ? "Recording…" : complete ? "Broadcast processed" : "Send broadcast"}</Button>
          </Card>
        </div>
        <Card className="h-fit space-y-3 xl:sticky xl:top-20">
          <Text as="h2" size={500} weight="semibold">Recipient preview</Text>
          <Text size={200}>Example for {selected[0] ? recipientName(selected[0]) : "the first selected employee"}</Text>
          <Text weight="semibold">{title || "Message title"}</Text>
          <p className="whitespace-pre-wrap text-sm">{selected[0] && message ? previewMessage(message, selected[0]) : "Select an employee and write a message to preview their personalized notification."}</p>
        </Card>
      </div>}
    </div>
  return embedded ? content : <PageShell>{content}</PageShell>
}
