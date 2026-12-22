"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { FluentSelect, type FluentSelectOption } from "@/components/ui/fluent-select"
import { ServerSearchSelect, searchLocalOptions, type ServerSearchFn } from "@/components/ui/server-search-select"
import { Checkbox } from "@/components/ui/checkbox"
import { listCurrentCompanyUsers, type NotificationChannel, type NotificationPriority } from "@/lib/admin-api"
import {
  notificationAutomationApi, type AutomationConfig, type AutomationEvent,
  type AutomationPolicy, type OccurrenceHistory,
} from "@/lib/notification-automation-api"

const channels: NotificationChannel[] = ["IN_APP", "EMAIL", "SMS", "PUSH"]
const title = (value: string) => value === "IN_APP" ? "In-app" : value.toLowerCase()
  .replace(/_/g, " ").replace(/^./, letter => letter.toUpperCase())
const options = (values: string[]): FluentSelectOption[] => values.map(value => ({ value, label: title(value) }))
const message = (error: unknown) => error instanceof Error ? error.message : "The notification request failed."

type Props = { token: string; canEdit: boolean; canViewHistory: boolean; canExport: boolean }
type CompanyGroupRow = Awaited<ReturnType<typeof notificationAutomationApi.groups>>[number]
type GroupMember = Awaited<ReturnType<typeof notificationAutomationApi.groupMembers>>[number]
type Recipient = { value: string; label: string }

export function NotificationCompanyGroups({ token, canEdit }: { token: string; canEdit: boolean }) {
  const [rows, setRows] = React.useState<Awaited<ReturnType<typeof notificationAutomationApi.groups>>>([])
  const [company, setCompany] = React.useState("")
  const [groupKey, setGroupKey] = React.useState("")
  const [open, setOpen] = React.useState(false)
  const [error, setError] = React.useState("")
  const [saving, setSaving] = React.useState(false)
  const [saved, setSaved] = React.useState(false)
  const assignedGroup = rows.find(row => String(row.company_id) === company)?.group_key

  React.useEffect(() => {
    if (!open || !token) return
    let current = true
    void notificationAutomationApi.groups(token).then(value => {
      if (current) setRows(Array.isArray(value) ? value : [])
    }).catch(error => { if (current) setError(message(error)) })
    return () => { current = false }
  }, [open, token])

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    setError("")
    try {
      const updated = await notificationAutomationApi.updateGroup(token, Number(company), groupKey.trim() || null)
      setRows(old => old.map(row => row.company_id === updated.company_id
        ? { ...row, group_key: updated.group_key } : row))
      setSaved(true)
    } catch (error) { setError(message(error)) }
    finally { setSaving(false) }
  }

  return <details className="border-y border-border p-4 sm:px-6" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer text-sm font-semibold">Notification company groups</summary>
    <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={event => void submit(event)}>
      <ServerSearchSelect<CompanyGroupRow> label="Company" placeholder="Select a company" minChars={0} debounceMs={0}
        value={company} selectedOption={rows.find(row => String(row.company_id) === company) ?? null}
        search={searchLocalOptions(rows, row => row.name)}
        getOptionValue={row => String(row.company_id)} getOptionLabel={row => row.name}
        getOptionDescription={row => row.group_key ? "Group " + row.group_key : null}
        onChange={value => {
          setCompany(value)
          setGroupKey(rows.find(row => String(row.company_id) === value)?.group_key ?? "")
          setSaved(false)
        }} disabled={saving} />
      <FormField label="Group key">
        <Input aria-label="Group key" value={groupKey} maxLength={48} disabled={!company || !canEdit || saving}
          onChange={event => { setGroupKey(event.target.value); setSaved(false) }} />
      </FormField>
      <p className="text-xs text-muted-foreground sm:col-span-2">Companies with the same key can explicitly opt in to group birthday sharing. Clear the key to remove the company from its group.</p>
      {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
      {canEdit && <Button type="submit" className="w-fit" disabled={!company || saving}>{saving ? "Saving…" : "Save group membership"}</Button>}
      {saved && <span role="status" className="text-sm text-muted-foreground">Group membership saved.</span>}
    </form>
    {assignedGroup && <GroupPolicySettings key={assignedGroup} token={token} group={assignedGroup} canEdit={canEdit} />}
  </details>
}

function GroupPolicySettings({ token, group, canEdit }: { token: string; group: string; canEdit: boolean }) {
  const [events, setEvents] = React.useState<AutomationEvent[]>([])
  const [policies, setPolicies] = React.useState<AutomationPolicy[]>([])
  const [members, setMembers] = React.useState<Awaited<ReturnType<typeof notificationAutomationApi.groupMembers>>>([])
  const [active, setActive] = React.useState("")
  const [member, setMember] = React.useState("")
  const [error, setError] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const event = events.find(value => value.code === active)
  const policy = policies.find(value => value.event_code === active)
  const delegate = members.find(value => String(value.member_id) === member)

  React.useEffect(() => {
    let stale = false
    void Promise.all([notificationAutomationApi.groupEvents(token), notificationAutomationApi.groupPolicies(token, group),
      notificationAutomationApi.groupMembers(token, group)]).then(([catalogue, rules, eligible]) => {
      if (stale) return
      setEvents(catalogue); setPolicies(rules); setMembers(eligible); setActive(catalogue[0]?.code ?? "")
    }).catch(error => { if (!stale) setError(message(error)) })
    return () => { stale = true }
  }, [group, token])

  async function toggleAccess() {
    if (!delegate) return
    setBusy(true)
    setError("")
    try {
      const updated = await notificationAutomationApi.setGroupAccess(token, group, delegate.member_id, !delegate.granted)
      setMembers(current => current.map(row => row.member_id === updated.member_id ? { ...row, granted: updated.granted } : row))
    } catch (error) { setError(message(error)) } finally { setBusy(false) }
  }

  return <div className="mt-4 space-y-4 border-t pt-4">
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <details><summary className="cursor-pointer text-sm font-semibold">Group default rules</summary>
      <div className="mt-3 space-y-3">
        <FluentSelect label="Group notification event" value={active} onChange={setActive} options={events.map(row => ({ value: row.code, label: row.name }))} />
        {event && <AutomationPolicyForm key={active + ":" + (policy?.version ?? 0)} event={event} policy={policy} canEdit={canEdit}
          token={token} group={group} onSave={updated => setPolicies(current => [...current.filter(row => row.event_code !== updated.event_code), updated])} />}
      </div>
    </details>
    <details><summary className="cursor-pointer text-sm font-semibold">Group reporting access</summary>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <ServerSearchSelect<GroupMember> aria-label="Group reporting member" placeholder="Select a member" minChars={0} debounceMs={0}
          className="min-w-64 flex-1" value={member} onChange={value => setMember(value)} disabled={busy}
          selectedOption={delegate ?? null}
          search={searchLocalOptions(members, row => `${row.name} ${row.company}`)}
          getOptionValue={row => String(row.member_id)} getOptionLabel={row => row.name}
          getOptionDescription={row => `${row.company}${row.granted ? " · Has access" : ""}`} />
        {canEdit && <Button type="button" size="sm" variant="outline" disabled={!delegate || busy}
          onClick={() => void toggleAccess()}>{delegate?.granted ? "Revoke reporting access" : "Grant reporting access"}</Button>}
      </div>
    </details>
  </div>
}

export function NotificationAutomationPanel({ token, canEdit, canViewHistory, canExport }: Props) {
  const [events, setEvents] = React.useState<AutomationEvent[]>([])
  const [policies, setPolicies] = React.useState<AutomationPolicy[]>([])
  const [active, setActive] = React.useState("")
  const [history, setHistory] = React.useState<OccurrenceHistory[] | null>(null)
  const [versions, setVersions] = React.useState<AutomationPolicy[] | null>(null)
  const [error, setError] = React.useState("")
  const [loading, setLoading] = React.useState(false)
  const [groupEvents, setGroupEvents] = React.useState<string[]>([])
  const currentEvent = events.find(event => event.code === active)
  const current = policies.find(policy => policy.event_code === active)

  React.useEffect(() => {
    let stale = false
    if (!token) return
    setLoading(true)
    setError("")
    void Promise.all([notificationAutomationApi.events(token), notificationAutomationApi.policies(token)])
      .then(([catalogue, configured]) => {
        if (stale) return
        setEvents(Array.isArray(catalogue) ? catalogue : [])
        setPolicies(Array.isArray(configured) ? configured : [])
        setActive(Array.isArray(catalogue) ? catalogue[0]?.code ?? "" : "")
      })
      .catch(error => { if (!stale) setError(message(error)) })
      .finally(() => { if (!stale) setLoading(false) })
    return () => { stale = true }
  }, [token])

  React.useEffect(() => {
    let current = true
    if (token) void notificationAutomationApi.companyGroupEvents(token)
      .then(value => { if (current && Array.isArray(value)) setGroupEvents(value) }).catch(() => undefined)
    return () => { current = false }
  }, [token])

  async function showHistory() {
    try { setHistory(await notificationAutomationApi.history(token, active)) }
    catch (error) { setError(message(error)) }
  }

  async function download(format: "csv" | "xlsx" | "pdf") {
    try {
      const blob = await notificationAutomationApi.download(token, active, format)
      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      link.download = "notification-automation." + format
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1_000)
    } catch (error) { setError(message(error)) }
  }

  return <details className="border-y border-border p-4 sm:px-6">
    <summary className="cursor-pointer text-sm font-semibold">Scheduled reminders and birthday settings</summary>
    <div className="mt-4 space-y-4">
      {loading && <p role="status" className="text-sm text-muted-foreground">Loading event settings…</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {events.length > 0 &&
        <FluentSelect label="Notification event" ariaLabel="Notification event" value={active}
          options={events.map(event => ({ value: event.code, label: event.name }))}
          onChange={code => { setActive(code); setHistory(null); setVersions(null); setError("") }} />}
      {currentEvent && <AutomationPolicyForm key={active + ":" + (current?.version ?? 0)}
        event={currentEvent} policy={current} canEdit={canEdit} token={token}
        onSave={policy => {
          setPolicies(old => [...old.filter(row => row.event_code !== policy.event_code), policy])
          setVersions(null)
        }} />}
      {current?.inherited_group_key && groupEvents.includes(active) && <p className="text-sm text-muted-foreground">
        Inherited from {current.inherited_group_key}. Saving a company schedule overrides the group default.
      </p>}
      {canEdit && current && !current.inherited_group_key && groupEvents.includes(active) && <Button type="button" size="sm" variant="outline"
        onClick={() => void notificationAutomationApi.inheritGroupPolicy(token, active, current.version).then(policy => {
          setPolicies(old => [...old.filter(row => row.event_code !== policy.event_code), policy]); setVersions(null)
        }).catch(error => setError(message(error)))}>Use group default</Button>}
      {current && <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" onClick={() =>
          void notificationAutomationApi.versions(token, active).then(setVersions).catch(error => setError(message(error)))
        }>Policy history</Button>
        {canViewHistory && <Button type="button" size="sm" variant="outline" onClick={() => void showHistory()}>Delivery history</Button>}
        {canExport && (["csv", "xlsx", "pdf"] as const).map(format =>
          <Button key={format} type="button" size="sm" variant="outline" onClick={() => void download(format)}>
            Export {format === "xlsx" ? "Excel" : format.toUpperCase()}
          </Button>,
        )}
      </div>}
      {versions && <ul className="space-y-1 text-sm" aria-label="Policy history">{versions.map(row =>
        <li key={row.version}>Version {row.version} · {row.enabled ? "Enabled" : "Disabled"} · {new Date(row.updated_at).toLocaleString()}</li>,
      )}</ul>}
      {history && <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead><tr>{["Scheduled", "Channel", "Status", "Attempts", "Action"].map(value => <th key={value} className="p-2">{value}</th>)}</tr></thead>
          <tbody>{history.map(row =>
            <tr key={row.occurrence_id + ":" + (row.channel ?? "")} className="border-t">
              <td className="p-2">{new Date(row.scheduled_at).toLocaleString()}</td>
              <td className="p-2">{row.channel ? title(row.channel) : "—"}</td>
              <td className="p-2">{title(row.delivery_status ?? row.state)}</td>
              <td className="p-2">{row.attempt_count ?? 0}</td>
              <td className="p-2">{canEdit && (row.state === "PENDING" ||
                (row.state === "QUEUED" && row.delivery_status === "PENDING")) &&
                <Button size="sm" variant="outline" type="button" onClick={() => void
                  notificationAutomationApi.cancel(token, row.occurrence_id).then(showHistory).catch(error => setError(message(error)))
                }>Cancel</Button>}</td>
            </tr>,
          )}</tbody>
        </table>
        {history.length === 0 && <p className="p-2 text-sm text-muted-foreground">No scheduled deliveries recorded.</p>}
      </div>}
    </div>
  </details>
}

function AutomationPolicyForm({ event, policy, canEdit, token, onSave, group }: {
  event: AutomationEvent; policy?: AutomationPolicy; canEdit: boolean; token: string;
  group?: string;
  onSave: (policy: AutomationPolicy) => void
}) {
  const initial: AutomationConfig = policy?.settings ?? {
    slots: [{ offsetMinutes: 0 }], audience: event.allowedAudiences[0], channels: ["IN_APP"],
  }
  const birthday = event.code === "hr.employee.birthday"
  const [enabled, setEnabled] = React.useState(policy?.enabled ?? false)
  const [config, setConfig] = React.useState(initial)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")
  const [memberLabels, setMemberLabels] = React.useState<Record<number, string>>({})
  const needsMembers = config.audience === "CUSTOM" || config.slots.some(slot => slot.audience === "CUSTOM") ||
    (birthday && config.birthdayVisibilityEnabled && config.birthdayVisibility === "CUSTOM")
  const set = <K extends keyof AutomationConfig>(key: K, value: AutomationConfig[K]) =>
    setConfig(old => ({ ...old, [key]: value }))
  const addOffset = () => {
    const used = new Set(config.slots.map(slot => slot.offsetMinutes))
    const interval = event.code === "hr.task.overdue" ? 1440 : -1440
    let offsetMinutes = interval
    while (used.has(offsetMinutes)) offsetMinutes += interval
    set("slots", [...config.slots, { offsetMinutes }])
  }
  const searchMembers = React.useCallback<ServerSearchFn<Recipient>>(async (query, { page, limit, signal }) => {
    const result = await listCurrentCompanyUsers(token, { page, limit, search: query }, { signal })
    const items = result.rows.map(user => ({
      value: String(user.company_user_id ?? user.companyUserId ?? user.id ?? ""),
      label: String(user.name ?? user.full_name ?? user.email ?? "Company user"),
    })).filter(option => /^[1-9]\d*$/.test(option.value))
    return { items, hasMore: result.totalPages !== null ? page < result.totalPages : result.rows.length >= limit }
  }, [token])

  async function save(eventObject: React.FormEvent) {
    eventObject.preventDefault()
    setBusy(true)
    setError("")
    try {
      const payload = { ...config, version: policy?.version ?? 0, enabled }
      const updated = await (group ? notificationAutomationApi.saveGroupPolicy(token, group, event.code, payload)
        : notificationAutomationApi.update(token, event.code, payload))
      onSave(updated)
    } catch (error) { setError(message(error)) }
    finally { setBusy(false) }
  }
  const disabled = busy || !canEdit
  return <form className="space-y-4" onSubmit={eventObject => void save(eventObject)}>
    <fieldset disabled={disabled} className="grid gap-3 lg:grid-cols-2">
      <label className="flex items-center gap-2"><Checkbox checked={enabled} onCheckedChange={checked => setEnabled(checked === true)} />Enable scheduled delivery</label>
      <FluentSelect label="Recipients" value={config.audience} onChange={value => set("audience", value)} options={options(event.allowedAudiences)} disabled={disabled} />
      <fieldset className="space-y-1"><legend className="text-sm font-medium">Channels</legend>
        <div className="flex flex-wrap gap-3">{channels.map(channel =>
          <label key={channel} className="flex items-center gap-1 text-sm"><Checkbox
            checked={config.channels.includes(channel)}
            onCheckedChange={checked => set("channels", checked === true ? [...config.channels, channel] : config.channels.filter(value => value !== channel))}
          />{title(channel)}</label>,
        )}</div>
      </fieldset>
      <FluentSelect label="Fallback channel" value={config.fallbackChannel ?? "NONE"}
        onChange={value => set("fallbackChannel", value === "EMAIL" || value === "SMS" ? value : undefined)}
        options={[{ value: "NONE", label: "None" }, ...options(["EMAIL", "SMS"].filter(channel =>
          !config.channels.includes(channel as NotificationChannel)))]} disabled={disabled} />
      {(config.channels.includes("EMAIL") || config.fallbackChannel === "EMAIL") &&
        <label className="flex items-center gap-2"><Checkbox checked={config.useCompanySmtp ?? false}
          onCheckedChange={checked => set("useCompanySmtp", checked === true)} />Use the company’s tested SMTP profile</label>}
      <FluentSelect label="Priority" value={config.priority ?? "MEDIUM"} onChange={value => set("priority", value as NotificationPriority)}
        options={options(["LOW", "MEDIUM", "HIGH", "URGENT"])} disabled={disabled} />
      <FormField label="Local delivery time"><Input aria-label="Local delivery time" type="time" value={config.deliveryTime ?? "08:00"}
        onChange={event => set("deliveryTime", event.target.value || undefined)} /></FormField>
      <FluentSelect label="Calendar" value={config.calendar ?? "CALENDAR"}
        onChange={value => set("calendar", value === "WORKING" ? "WORKING" : "CALENDAR")}
        options={options(["CALENDAR", "WORKING"])} disabled={disabled} />
      {config.calendar === "WORKING" && <fieldset className="lg:col-span-2"><legend className="text-sm font-medium">Working days</legend>
        <div className="flex flex-wrap gap-3">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, index) =>
          <label key={day} className="flex items-center gap-1 text-sm"><Checkbox
            checked={(config.workingDays ?? [1, 2, 3, 4, 5]).includes(index)}
            onCheckedChange={checked => {
              const days = config.workingDays ?? [1, 2, 3, 4, 5]
              set("workingDays", checked === true ? [...days, index] : days.filter(value => value !== index))
            }}
          />{day}</label>,
        )}</div>
      </fieldset>}
      {!group && <FormField label="Template code"><Input aria-label="Template code" value={config.templateCode ?? ""}
        onChange={event => set("templateCode", event.target.value || undefined)} maxLength={80} /></FormField>}
      <FormField label="Catch-up window (minutes)"><Input aria-label="Catch-up window (minutes)" type="number" min={1} max={10080}
        placeholder="1440" value={String(config.catchUpMinutes ?? "")} onChange={event => set("catchUpMinutes", event.target.value ? Number(event.target.value) : undefined)} /></FormField>
      {event.code === "hr.task.overdue" && <FormField label="SLA when no due date exists (minutes)">
        <Input aria-label="SLA when no due date exists (minutes)" type="number" min={1} max={525600}
          value={config.slaMinutes === undefined ? "" : String(config.slaMinutes)}
          onChange={event => set("slaMinutes", event.target.value ? Number(event.target.value) : undefined)} />
      </FormField>}
      {birthday && <>
        <FluentSelect label="29 February in other years" value={config.leapDay ?? "LEAP_YEARS_ONLY"}
          onChange={value => set("leapDay", value as AutomationConfig["leapDay"])}
          options={[{ value: "LEAP_YEARS_ONLY", label: "Leap years only" }, { value: "FEB_28", label: "28 February" }, { value: "MAR_01", label: "1 March" }]} disabled={disabled} />
        <label className="flex items-center gap-2"><Checkbox checked={config.birthdayVisibilityEnabled ?? false}
          onCheckedChange={checked => set("birthdayVisibilityEnabled", checked === true)} />Show birthday calendar</label>
        {config.birthdayVisibilityEnabled && <FluentSelect label="Birthday calendar audience"
          value={config.birthdayVisibility ?? "EMPLOYEE"} onChange={value => set("birthdayVisibility", value)}
          options={options(event.allowedAudiences)} disabled={disabled} />}
        {config.birthdayVisibilityEnabled && <label className="flex items-center gap-2"><Checkbox checked={config.allowPeerBirthdayGreetings ?? false}
          onCheckedChange={checked => set("allowPeerBirthdayGreetings", checked === true)} />Allow employees to send birthday greetings</label>}
        {!group && <><label className="flex items-center gap-2"><Checkbox checked={config.acceptGroupBirthdays ?? false}
          onCheckedChange={checked => set("acceptGroupBirthdays", checked === true)} />Receive group birthday announcements</label>
        <label className="flex items-center gap-2"><Checkbox checked={config.acceptGroupBirthdayVisibility ?? false}
          onCheckedChange={checked => set("acceptGroupBirthdayVisibility", checked === true)} />Show authorized group birthdays in the calendar</label></>}
      </>}
      {needsMembers && <div className="space-y-2 lg:col-span-2">
        <ServerSearchSelect<Recipient> multiple label="Recipients" placeholder="Add recipients" searchPlaceholder="Search company members"
          disabled={disabled} value={(config.companyMemberIds ?? []).map(String)}
          selectedOptions={(config.companyMemberIds ?? []).map(id => ({ value: String(id), label: memberLabels[id] ?? "Membership " + id }))}
          search={searchMembers} getOptionValue={option => option.value} getOptionLabel={option => option.label}
          onChange={(values, chosen) => {
            setMemberLabels(current => ({ ...current, ...Object.fromEntries(chosen.map(option => [option.value, option.label])) }))
            set("companyMemberIds", values.map(Number).filter(id => Number.isInteger(id) && id > 0))
          }} />
      </div>}
      <fieldset className="space-y-2 lg:col-span-2">
        <legend className="text-sm font-medium">Reminder offsets in minutes</legend>
        <p className="text-xs text-muted-foreground">Use a negative value before the deadline, zero at the deadline, or a positive value after it.</p>
        {config.slots.map((slot, index) => <div key={index} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <Input type="number" aria-label={"Offset " + (index + 1)} value={String(slot.offsetMinutes)} min={-525600} max={525600}
            onChange={event => set("slots", config.slots.map((current, pos) =>
              pos === index ? { ...current, offsetMinutes: Number(event.target.value) } : current))} />
          <FluentSelect ariaLabel={"Audience for offset " + (index + 1)} value={slot.audience ?? "DEFAULT"}
            onChange={value => set("slots", config.slots.map((current, pos) =>
              pos === index ? { ...current, audience: value === "DEFAULT" ? undefined : value } : current))}
            options={[{ value: "DEFAULT", label: "Default recipients" }, ...options(event.allowedAudiences)]} disabled={disabled} />
          <Button variant="outline" type="button" size="sm" disabled={disabled || config.slots.length === 1}
            onClick={() => set("slots", config.slots.filter((_, pos) => pos !== index))}>Remove</Button>
        </div>)}
        <Button variant="outline" type="button" size="sm" disabled={disabled || config.slots.length >= 24 || !!config.repeatEveryMinutes}
          onClick={addOffset}>Add offset</Button>
      </fieldset>
      {!birthday && config.slots.length === 1 && <>
        <FormField label="Repeat every (minutes)"><Input aria-label="Repeat every (minutes)" type="number" min={0} max={525600}
          value={String(config.repeatEveryMinutes ?? 0)} onChange={event => set("repeatEveryMinutes", Number(event.target.value))} /></FormField>
        {Boolean(config.repeatEveryMinutes) && <FormField label="Maximum occurrences"><Input aria-label="Maximum occurrences" type="number" min={1} max={24}
          value={String(config.maximumOccurrences ?? 1)} onChange={event => set("maximumOccurrences", Number(event.target.value))} /></FormField>}
      </>}
    </fieldset>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {canEdit && <Button type="submit" disabled={disabled || !config.channels.length}>{busy ? "Saving…" : "Save schedule"}</Button>}
  </form>
}
