"use client"

import { useState, type FormEvent } from "react"
import { Add16Regular, Timer20Regular } from "@fluentui/react-icons"

import { ATTENDANCE_TABLE_PROPS, AttendanceListError } from "@/components/dashboard/attendance-ops-ui"
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell"
import { PageShellToolbar } from "@/components/dashboard/page-shell-toolbar"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ResizableTable, type Column } from "@/components/ui/resizable-table"
import { useAdminResource } from "@/hooks/use-admin-resource"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { adminRequest } from "@/lib/admin-api"
import { hasPermission } from "@/lib/dashboard-permissions"
import { readStoredSessionTokens } from "@/lib/session-client"

const path = "/api/attendance/working-time/rules"
// Limits are stored in minutes; people think about them in hours.
const limits = [
  { key: "max_daily_minutes", label: "Most work in a day", unit: "hours", perUnit: 60, max: 24 },
  { key: "max_weekly_minutes", label: "Most work in a week", unit: "hours", perUnit: 60, max: 168 },
  { key: "min_shift_rest_minutes", label: "Least rest between shifts", unit: "hours", perUnit: 60, max: 48 },
  { key: "min_weekly_rest_minutes", label: "Least unbroken rest in a week", unit: "hours", perUnit: 60, max: 168 },
  { key: "max_consecutive_days", label: "Most work days in a row", unit: "days", perUnit: 1, max: 31 },
  { key: "max_daily_availability_minutes", label: "Most on-call and standby in a day", unit: "hours", perUnit: 60, max: 24 },
] as const
const flags = [
  { key: "on_call_counts_as_work", label: "Count on-call time as work" },
  { key: "standby_counts_as_work", label: "Count standby time as work" },
  { key: "block_period", label: "Stop a month from closing while a limit is broken" },
] as const
type Rule = { id: number; effective_on: string } & Record<typeof limits[number]["key"], number | null> & Record<typeof flags[number]["key"], boolean>

const amount = (rule: Rule, { key, unit, perUnit }: typeof limits[number]) => {
  const value = rule[key]
  return value === null ? "No limit" : `${Number((value / perUnit).toFixed(2))} ${unit}`
}

const columns: Column<Rule>[] = [
  { key: "effective_on", label: "Effective from", defaultWidth: 140 },
  ...limits.map((limit) => ({ key: limit.key, label: limit.label, defaultWidth: 190, render: (row: Rule) => amount(row, limit) })),
  { key: "block_period", label: "Other rules", defaultWidth: 300, render: (row) => flags.filter(({ key }) => row[key]).map(({ label }) => label).join(", ") || "—" },
]

export function WorkingTimeLimitsView() {
  const actor = useDashboardActor()
  const canSet = hasPermission(actor.companyWidePermissionLabels ?? actor.permissionLabels, "attendance_policies:update")
  const { data: rules, error, loading, refresh } = useAdminResource<Rule[]>(path, "Could not load working-time limits.")
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState("")
  const latest = rules?.[0]

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const body: Record<string, string | number | boolean> = { effective_on: String(form.get("effective_on")) }
    for (const { key, perUnit } of limits) if (form.get(key)) body[key] = Math.round(Number(form.get(key)) * perUnit)
    for (const { key } of flags) body[key] = form.has(key)
    setSaving(true)
    setSaveError("")
    try {
      await adminRequest(path, { token: readStoredSessionTokens().accessToken ?? undefined, method: "POST", body })
      setOpen(false)
      await refresh()
    } catch (problem) {
      setSaveError(problem instanceof Error ? problem.message : "Could not save these limits.")
    } finally {
      setSaving(false)
    }
  }

  return <PageShell spacing="tight-top">
    <PageShellHeader
      dense
      icon={Timer20Regular}
      title="Working-time limits"
      description="Company limits on hours, rest and on-call. Plans that break a limit are listed under Extra Shifts & On-call."
      actions={canSet ? <Button size="sm" onClick={() => { setSaveError(""); setOpen(true) }}><Add16Regular />Set limits</Button> : undefined}
    />
    <PageShellToolbar
      summary={rules ? `${rules.length} ${rules.length === 1 ? "version" : "versions"}` : null}
      onRefresh={() => void refresh()}
      refreshing={loading}
    />
    <AttendanceListError>{error}</AttendanceListError>
    <PageShellBody flush>
      <ResizableTable
        {...ATTENDANCE_TABLE_PROPS}
        title="Working-time limits"
        data={rules ?? []}
        columns={columns}
        getRowId={(row) => String(row.id)}
        itemsPerPage={20}
        loading={loading && !rules}
        storageKey="attendance-working-time-limits"
        emptyContent={<p className="py-8 text-center text-sm text-muted-foreground">No limits are set.</p>}
      />
    </PageShellBody>
    {open && <AppDrawer
      open
      onOpenChange={setOpen}
      size="sm"
      busy={saving}
      icon={<Timer20Regular />}
      title="Set working-time limits"
      footer={<Button type="submit" form="working-time-limits" disabled={saving}>{saving ? "Saving…" : "Save limits"}</Button>}
    >
      <form id="working-time-limits" className="grid gap-4 text-sm" onSubmit={(event) => void save(event)}>
        {saveError && <p role="alert" className="text-destructive">{saveError}</p>}
        <label className="grid gap-1">Effective from<Input type="date" name="effective_on" required /></label>
        {limits.map(({ key, label, unit, perUnit, max }) => <label key={key} className="grid gap-1">
          {label} ({unit})
          <Input type="number" name={key} min={0} max={max} step={perUnit === 1 ? 1 : "any"} placeholder="No limit"
            defaultValue={latest && latest[key] !== null ? String(Number((latest[key] / perUnit).toFixed(2))) : undefined} />
        </label>)}
        {flags.map(({ key, label }) => <label key={key} className="flex items-center gap-2">
          <input type="checkbox" name={key} defaultChecked={latest?.[key]} />{label}
        </label>)}
      </form>
    </AppDrawer>}
  </PageShell>
}
