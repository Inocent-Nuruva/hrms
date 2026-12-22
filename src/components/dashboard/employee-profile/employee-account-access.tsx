"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { MemberRoleEditor, memberRoleChanges } from "../member-role-editor"
import { readRoleConflicts, RoleConflictList, roleScopeDatesInvalid, roleScopeFromAssignment, SCOPE_OPTIONS, useRoleScopeOptions, type RoleScopeValue } from "../role-scope-fields"
import { editEmployeeAccountRoles, getEmployeeAccountAccess, type EmployeeAccountAccess } from "@/lib/admin-api"

type Preview = Awaited<ReturnType<typeof editEmployeeAccountRoles>>

function moduleLabel(value: string) {
  return value.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase())
}

export function EmployeeAccountAccessPanel({ employeeId, token }: { employeeId: number; token: string }) {
  const [account, setAccount] = useState<EmployeeAccountAccess | null>(null)
  const [selection, setSelection] = useState<string[]>([])
  const [scopes, setScopes] = useState<Record<number, RoleScopeValue>>({})
  const [preview, setPreview] = useState<Preview | null>(null)
  const [search, setSearch] = useState("")
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [refresh, setRefresh] = useState(0)
  const options = useRoleScopeOptions(token, Boolean(account?.can_edit))

  useEffect(() => {
    const controller = new AbortController()
    getEmployeeAccountAccess(token, employeeId, controller.signal).then(({ account }) => {
      if (controller.signal.aborted) return
      const roles = account?.roles ?? []
      setAccount(account ?? null)
      setSelection(roles.map(({ role_id }) => String(role_id)))
      setScopes(Object.fromEntries(roles.map((role) => [role.role_id, roleScopeFromAssignment(role)])))
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Account access could not be loaded.")
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [employeeId, refresh, token])

  function reload() {
    setAccount(null)
    setLoading(true)
    setError("")
    setPreview(null)
    setRefresh((current) => current + 1)
  }

  if (loading) return <p role="status" className="text-sm">Loading account access…</p>
  if (!account) return error ? <div className="space-y-2"><p role="alert">{error}</p><Button variant="outline" onClick={reload}>Reload access</Button></div> : <p className="text-sm text-muted-foreground">No login account is linked.</p>

  const changes = memberRoleChanges(account.roles, selection, scopes)
  const canPreview = (changes.assignments.length > 0 || changes.remove_role_ids.length > 0)
    && !selection.some((id) => roleScopeDatesInvalid(scopes[Number(id)]))

  async function submit(isPreview: boolean) {
    if (!account || busy) return
    setBusy(true)
    setError("")
    setNotice("")
    try {
      const result = await editEmployeeAccountRoles(token, employeeId, account, changes, isPreview)
      if (isPreview) setPreview(result)
      else {
        setNotice("Role changes saved.")
        reload()
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "The role changes could not be applied.")
      const conflicts = readRoleConflicts(error)
      if (conflicts.length) setPreview({ conflicts: conflicts.map((item) => ({
        rule: item.rule ?? "role-conflict", severity: "blocking", roles: item.roles ?? [], message: item.message ?? "Conflicting roles",
      })), gained: [], lost: [] })
      else setPreview(null)
    } finally {
      setBusy(false)
    }
  }

  const groups = new Map<string, EmployeeAccountAccess["effective_permissions"]>()
  const query = search.trim().toLowerCase()
  for (const permission of account.effective_permissions) {
    const module = permission.key.split(":")[0]
    if (![permission.key, moduleLabel(module), ...permission.sources.map((source) => source.role_display_name ?? "Direct grant")]
      .some((value) => value.toLowerCase().includes(query))) continue
    groups.set(module, [...(groups.get(module) ?? []), permission])
  }

  return <section className="space-y-4 rounded-lg border border-border bg-card p-4" aria-label="Account access">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="font-semibold">Account access</h2>
      {account.last_login_at ? <p className="text-sm text-muted-foreground">Last sign-in {new Date(account.last_login_at).toLocaleString()}</p> : null}
    </div>
    <MemberRoleEditor
      roles={account.role_catalog.map(({ id, display_name, name, default_scope_type }) => ({ id, label: display_name || name, defaultScope: default_scope_type }))}
      savedIds={account.roles.map(({ role_id }) => String(role_id))}
      selected={selection} setSelected={(value) => { setSelection(value); setPreview(null) }}
      scopes={scopes} setScopes={(value) => { setScopes(value); setPreview(null) }}
      options={options} editable={account.can_edit && !busy} idPrefix="account-role"
    />
    {account.can_edit ? <div className="flex flex-wrap gap-2">
      <Button variant="outline" disabled={!canPreview || busy} onClick={() => void submit(true)}>Preview role changes</Button>
      <Button variant="ghost" disabled={busy} onClick={reload}>Reload access</Button>
    </div> : <p className="text-sm text-muted-foreground">View-only access</p>}
    {notice ? <p role="status" className="text-sm">{notice}</p> : null}
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    {preview ? <div className="space-y-3 rounded-md border border-border p-3" aria-label="Role change preview">
      <p className="text-sm font-semibold">Role change preview</p>
      <div className="grid gap-3 text-sm sm:grid-cols-2">
        <PermissionChangeList title="Permissions gained" keys={preview.gained} />
        <PermissionChangeList title="Permissions lost" keys={preview.lost} />
      </div>
      {!preview.gained.length && !preview.lost.length ? <p className="text-sm">Role changes can affect which records these permissions reach.</p> : null}
      <RoleConflictList conflicts={preview.conflicts} />
      <Button disabled={busy || preview.conflicts.some(({ severity }) => severity === "blocking")} onClick={() => void submit(false)}>Save role changes</Button>
    </div> : null}
    <div className="space-y-2">
      <label className="grid gap-1 text-sm font-semibold">Find an effective permission
        <Input type="search" value={search} onChange={(_, data) => setSearch(data.value)} />
      </label>
      {groups.size ? [...groups].map(([module, permissions]) => <details key={module} open={query ? true : undefined} className="rounded-md border border-border px-3 py-2">
        <summary className="cursor-pointer text-sm font-medium">{moduleLabel(module)} ({permissions.length})</summary>
        <ul className="divide-y divide-border text-sm">{permissions.map(({ key, sources }) => <li key={key} className="space-y-1 py-2">
          <p className="font-medium">{key}</p>
          <ul className="space-y-1 text-xs text-muted-foreground">{sources.map((source, index) => <li key={`${source.via}-${source.role_id}-${index}`}>
            {[source.role_display_name ?? "Direct grant", source.grant.scopes.map((scope) => SCOPE_OPTIONS.find(({ value }) => value === scope)?.label ?? scope).join(", ") || "No assigned data scope",
              source.scope_ids?.length ? `IDs ${source.scope_ids.join(", ")}` : "", source.valid_from ? `From ${source.valid_from}` : "", source.valid_to ? `Until ${source.valid_to}` : ""].filter(Boolean).join(" · ")}
          </li>)}</ul>
        </li>)}</ul>
      </details>) : <p className="text-sm text-muted-foreground">{query ? "No matching permissions." : "No active permissions."}</p>}
    </div>
    {account.direct_permissions.length ? <details className="text-sm">
      <summary className="cursor-pointer font-medium">Direct grants ({account.direct_permissions.length})</summary>
      <ul className="space-y-1 pt-2">{account.direct_permissions.map(({ id, permission, scope_type, valid_from, valid_to }) => <li key={id}>
        {[permission, SCOPE_OPTIONS.find(({ value }) => value === scope_type)?.label ?? "No assigned data scope", valid_from && `From ${valid_from}`, valid_to && `Until ${valid_to}`].filter(Boolean).join(" · ")}
      </li>)}</ul>
    </details> : null}
  </section>
}

function PermissionChangeList({ title, keys }: { title: string; keys: string[] }) {
  return <div><p className="font-medium">{title}</p>{keys.length ? <ul className="list-disc pl-5">
    {keys.map((key) => <li key={key}>{key}</li>)}
  </ul> : <p className="text-muted-foreground">None</p>}</div>
}
