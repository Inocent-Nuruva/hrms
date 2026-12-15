"use client"

import { useEffect, useState, type FormEvent } from "react"
import { z } from "zod"
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { adminRequest } from "@/lib/admin-api"
import { hasPermission } from "@/lib/dashboard-permissions"
import { readStoredSessionTokens } from "@/lib/session-client"

const kinds = [
  { value: "SHIFT", label: "Shift", permission: "shifts:update" },
  { value: "WORK_SCHEDULE", label: "Work schedule", permission: "timetables:update" },
  { value: "POLICY", label: "Attendance policy", permission: "attendance_policies:update" },
] as const
const root = "/api/attendance/configuration-versions"
const field = "grid gap-1.5 text-sm font-medium"
const select = "h-9 rounded-md border bg-background px-3 font-normal"
type Kind = typeof kinds[number]["value"]
const versionListSchema = z.object({
  options: z.array(z.object({ id: z.number(), name: z.string() })),
  scheduled: z.array(z.object({ id: z.string(), configuration_id: z.number(), effective_on: z.string(), name: z.string().nullable() })),
})
type VersionList = z.output<typeof versionListSchema>

export function AttendanceConfigurationVersionsView() {
  const actor = useDashboardActor()
  const available = kinds.filter(({ permission }) => hasPermission(actor.companyWidePermissionLabels ?? actor.permissionLabels, permission))
  const [kind, setKind] = useState<Kind>()
  const [data, setData] = useState<VersionList>()
  const [target, setTarget] = useState("")
  const [draft, setDraft] = useState("")
  const [date, setDate] = useState("")
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)
  const selectedKind = available.find((option) => option.value === kind)?.value ?? available[0]?.value

  useEffect(() => {
    if (!selectedKind) return
    const controller = new AbortController()
    const token = readStoredSessionTokens().accessToken ?? undefined
    void adminRequest(`${root}/${selectedKind}`, versionListSchema, { token, signal: controller.signal, cacheTtlMs: 0 })
      .then((result) => { if (!controller.signal.aborted) setData(result) })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Could not load configuration revisions.")
      })
    return () => controller.abort()
  }, [selectedKind])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedKind || !target || !draft || !date || target === draft) return
    setSaving(true)
    setError("")
    setMessage("")
    const token = readStoredSessionTokens().accessToken ?? undefined
    try {
      await adminRequest(`${root}/${selectedKind}/${target}`, {
        token, method: "POST", body: { source_id: Number(draft), effective_on: date },
      })
      setMessage("Revision scheduled.")
      setData(await adminRequest(`${root}/${selectedKind}`, versionListSchema, { token, cacheTtlMs: 0 }))
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not schedule this revision.")
    } finally {
      setSaving(false)
    }
  }

  return <PageShell>
    <PageShellHeader title="Scheduled Configuration Changes" description="Apply a prepared configuration to existing assignments from a future date." />
    <PageShellBody className="space-y-6">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="text-sm">{message}</p>}
      {actor.ready && !selectedKind && <p className="text-sm text-muted-foreground">This page requires company-wide permission to update attendance configuration.</p>}
      {selectedKind && <form onSubmit={save} className="grid gap-4 rounded-lg border p-5 md:grid-cols-2 xl:grid-cols-4">
        <label className={field}>Configuration type
          <select value={selectedKind} disabled={saving} className={select} onChange={(event) => {
            setKind(event.target.value as Kind); setTarget(""); setDraft(""); setData(undefined); setError(""); setMessage("")
          }}>
            {available.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
        <label className={field}>Existing configuration
          <select value={target} className={select} required onChange={(event) => setTarget(event.target.value)}>
            <option value="">Select configuration</option>
            {data?.options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
          </select>
        </label>
        <label className={field}>Prepared configuration to copy
          <select value={draft} className={select} required onChange={(event) => setDraft(event.target.value)}>
            <option value="">Select configuration</option>
            {data?.options.filter((option) => String(option.id) !== target).map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
          </select>
        </label>
        <label className={field}>Effective date<Input type="date" required value={date} onChange={(event) => setDate(event.target.value)} /></label>
        <Button type="submit" className="w-fit" disabled={saving || !target || !draft || target === draft || !date}>Schedule revision</Button>
      </form>}
      {data && <section className="overflow-auto rounded-lg border" aria-label="Scheduled revisions">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-muted/40"><tr><th scope="col" className="p-3">Configuration</th><th scope="col" className="p-3">Effective date</th></tr></thead>
          <tbody>{data.scheduled.map((version) => <tr key={version.id} className="border-b last:border-b-0">
            <td className="p-3">{version.name || data.options.find((option) => option.id === version.configuration_id)?.name || version.configuration_id}</td>
            <td className="p-3">{version.effective_on}</td>
          </tr>)}</tbody>
        </table>
        {!data.scheduled.length && <p className="p-4 text-sm text-muted-foreground">No revisions have been scheduled.</p>}
      </section>}
    </PageShellBody>
  </PageShell>
}
