"use client"

import { useState, type FormEvent } from "react"
import { CalendarClock20Regular } from "@fluentui/react-icons"

import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { Input } from "@/components/ui/input"
import { useAdminResource } from "@/hooks/use-admin-resource"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { adminRequest } from "@/lib/admin-api"
import { addDays, dateToday } from "@/lib/company-time"
import { hasPermission } from "@/lib/dashboard-permissions"
import { readStoredSessionTokens } from "@/lib/session-client"

export type ScheduledChangeKind = "SHIFT" | "WORK_SCHEDULE" | "POLICY"
type ScheduledChange = {
  id: string
  configuration_id: number
  effective_on: string
  name: string | null
  changed_fields: Record<string, unknown> | null
  pending: boolean
}
type VersionList = { options: Array<{ id: number; name: string }>; scheduled: ScheduledChange[] }

const root = "/api/attendance/configuration-versions"
const control = "h-9 rounded-md border bg-background px-3 text-sm"
const permissions: Record<ScheduledChangeKind, string> = {
  SHIFT: "shifts:update",
  WORK_SCHEDULE: "timetables:update",
  POLICY: "attendance_policies:update",
}

/** Dated changes cover the whole company, so a role limited to part of it cannot use them. */
export function useCanScheduleChanges(kind: ScheduledChangeKind) {
  const actor = useDashboardActor()
  return actor.ready && hasPermission(actor.companyWidePermissionLabels ?? actor.permissionLabels, permissions[kind])
}

function describe(field: string, value: unknown) {
  const name = field.replace(/_(minutes|id)$/, "").replaceAll("_", " ")
  const label = name.charAt(0).toUpperCase() + name.slice(1)
  if (value === null) return `${label}: uses the policy`
  if (typeof value === "boolean") return `${label}: ${value ? "yes" : "no"}`
  if (typeof value === "object") return `${label}: changed`
  return `${label}: ${String(value)}${field.endsWith("_minutes") ? " min" : ""}`
}

function ChangeList({ kind, changes, names, onCancelled }: {
  kind: ScheduledChangeKind
  changes: ScheduledChange[]
  names?: VersionList["options"]
  onCancelled: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function cancel(change: ScheduledChange) {
    const confirmed = await fluentConfirm("The values in use now stay as they are.", {
      title: `Cancel the change from ${change.effective_on}?`,
      confirmLabel: "Cancel the change",
      cancelLabel: "Keep it",
    })
    if (!confirmed) return
    setBusy(true)
    setError("")
    try {
      await adminRequest(`${root}/${kind}/${change.id}`, { token: readStoredSessionTokens().accessToken ?? undefined, method: "DELETE" })
      await onCancelled()
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not cancel this change.")
    } finally {
      setBusy(false)
    }
  }

  return <>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <ul className="divide-y text-sm">{changes.map((change) => <li key={change.id} className="flex items-start justify-between gap-3 py-2">
      <div className="min-w-0">
        <p className="font-medium">{names ? `${names.find(({ id }) => id === change.configuration_id)?.name ?? change.name ?? `Record ${change.configuration_id}`} · ` : "From "}{change.effective_on}</p>
        <p className="text-muted-foreground">{change.changed_fields
          ? Object.entries(change.changed_fields).map(([field, value]) => describe(field, value)).join(" · ")
          : "All settings copied from another record"}</p>
      </div>
      {change.pending
        ? <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void cancel(change)}>Cancel</Button>
        : <span className="shrink-0 text-muted-foreground">Applied</span>}
    </li>)}</ul>
  </>
}

/** Warns inside an edit form that this record already changes on a later date. */
export function PendingScheduledChanges({ kind, configurationId }: { kind: ScheduledChangeKind; configurationId: number }) {
  const allowed = useCanScheduleChanges(kind)
  const { data, refresh } = useAdminResource<VersionList>(allowed ? `${root}/${kind}` : null, "Could not load scheduled changes.")
  const pending = data?.scheduled.filter((change) => change.pending && change.configuration_id === configurationId) ?? []
  if (!pending.length) return null
  return <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm dark:border-amber-900 dark:bg-amber-950/25">
    <p>A later change is already scheduled. From its date it replaces what you save now.</p>
    <ChangeList kind={kind} changes={pending} onCancelled={refresh} />
  </div>
}

/** Every dated change of one kind, with the ones still waiting first. */
export function ScheduledChangesDrawer({ kind, onClose }: { kind: ScheduledChangeKind; onClose: () => void }) {
  const list = useAdminResource<VersionList>(`${root}/${kind}`, "Could not load scheduled changes.")
  const [target, setTarget] = useState("")
  const [source, setSource] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const pending = list.data?.scheduled.filter((change) => change.pending) ?? []
  const applied = list.data?.scheduled.filter((change) => !change.pending) ?? []

  async function copy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    setBusy(true)
    setError("")
    try {
      await adminRequest(`${root}/${kind}/${target}`, {
        token: readStoredSessionTokens().accessToken ?? undefined,
        method: "POST",
        body: { source_id: Number(source), effective_on: new FormData(form).get("date") },
      })
      form.reset()
      setTarget("")
      setSource("")
      await list.refresh()
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not schedule this change.")
    } finally {
      setBusy(false)
    }
  }

  return <AppDrawer open onOpenChange={(open) => { if (!open) onClose() }} size="md" busy={busy} icon={<CalendarClock20Regular />} title="Scheduled changes"
    description="Changes saved with a later start date.">
    <div className="space-y-6 text-sm">
      {list.error && <p role="alert" className="text-destructive">{list.error}</p>}
      {list.loading && !list.data && <p role="status" className="text-muted-foreground">Loading…</p>}
      {list.data && <section aria-label="Waiting">
        <h3 className="font-semibold">Waiting</h3>
        {pending.length
          ? <ChangeList kind={kind} changes={pending} names={list.data.options} onCancelled={list.refresh} />
          : <p className="text-muted-foreground">Nothing is waiting. To schedule a change, edit a record and choose a later start date.</p>}
      </section>}
      {applied.length > 0 && <details>
        <summary className="cursor-pointer font-semibold">Already applied ({applied.length})</summary>
        <ChangeList kind={kind} changes={applied} names={list.data?.options} onCancelled={list.refresh} />
      </details>}
      {kind === "WORK_SCHEDULE" && list.data && list.data.options.length > 1 && <details>
        <summary className="cursor-pointer font-semibold">Change the days from a later date</summary>
        <form className="mt-3 grid gap-3" onSubmit={(event) => void copy(event)}>
          <p className="text-muted-foreground">Prepare another work schedule with the new days, then copy it here. People keep their assignment.</p>
          {error && <p role="alert" className="text-destructive">{error}</p>}
          <label className="grid gap-1">Work schedule to change
            <select required className={control} value={target} onChange={(event) => setTarget(event.target.value)}>
              <option value="">Choose</option>
              {list.data.options.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select></label>
          <label className="grid gap-1">Copy the days and rules from
            <select required className={control} value={source} onChange={(event) => setSource(event.target.value)}>
              <option value="">Choose</option>
              {list.data.options.filter(({ id }) => String(id) !== target).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select></label>
          <label className="grid gap-1">From<Input type="date" name="date" required min={addDays(dateToday(), 1)} /></label>
          <Button type="submit" size="sm" className="w-fit" disabled={busy || !target || !source || target === source}>{busy ? "Saving…" : "Schedule"}</Button>
        </form>
      </details>}
    </div>
  </AppDrawer>
}
