"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { UmojaLoader } from "@/components/ui/umoja-loader"
import { Input } from "@/components/ui/input"
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Textarea } from "@/components/ui/textarea"
import { MemberRoleEditor, memberRoleChanges } from "../member-role-editor"
import { readRoleConflicts, RoleConflictList, roleScopeDatesInvalid, roleScopeFromAssignment, SCOPE_OPTIONS, useRoleScopeOptions, type RoleScopeValue } from "../role-scope-fields"
import { editEmployeeAccountRoles, editEmployeePermissionBlock, getEmployeeAccountAccess, type EmployeeAccountAccess } from "@/lib/admin-api"
import { EmployeeAccountHistory } from "./employee-account-history"

type Preview = Awaited<ReturnType<typeof editEmployeeAccountRoles>>
type BlockOption = EmployeeAccountAccess["block_options"][number]

function moduleLabel(value: string) {
  return value.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase())
}

export function EmployeeAccountAccessPanel({ employeeId, token }: { employeeId: number; token: string }) {
  const [account, setAccount] = useState<EmployeeAccountAccess | null>(null)
  const [selection, setSelection] = useState<string[]>([])
  const [scopes, setScopes] = useState<Record<number, RoleScopeValue>>({})
  const [preview, setPreview] = useState<Preview | null>(null)
  const [roleReason, setRoleReason] = useState("")
  const [search, setSearch] = useState("")
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [refresh, setRefresh] = useState(0)
  const [blockAction, setBlockAction] = useState<{ option: BlockOption; blocked: boolean } | null>(null)
  const [reason, setReason] = useState("")
  const [expiry, setExpiry] = useState("")
  const [blockError, setBlockError] = useState("")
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
    setRoleReason("")
    setRefresh((current) => current + 1)
  }

  if (loading) return <UmojaLoader variant="content" compact label="Loading account access" />
  if (!account) return error ? <div className="space-y-2"><p role="alert">{error}</p><Button variant="outline" onClick={reload}>Reload access</Button></div> : <p className="text-sm text-muted-foreground">No login account is linked.</p>

  const changes = memberRoleChanges(account.roles, selection, scopes)
  const blocks = account.blocks ?? []
  const blockOptions = new Map((account.block_options ?? []).map((option) => [option.key, option]))
  const canPreview = (changes.assignments.length > 0 || changes.remove_role_ids.length > 0)
    && !selection.some((id) => roleScopeDatesInvalid(scopes[Number(id)]))

  async function submit(isPreview: boolean) {
    if (!account || busy) return
    setBusy(true)
    setError("")
    setNotice("")
    try {
      const result = await editEmployeeAccountRoles(token, employeeId, account, changes, isPreview, isPreview ? undefined : roleReason.trim())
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

  function openBlock(option: BlockOption, blocked: boolean) {
    setReason("")
    setExpiry("")
    setBlockError("")
    setBlockAction({ option, blocked })
  }

  async function submitBlock() {
    if (!account || !blockAction || busy || !reason.trim()) return
    const expiresAt = expiry ? new Date(expiry) : null
    if (expiresAt && (!Number.isFinite(expiresAt.getTime()) || expiresAt <= new Date())) {
      setBlockError("Enter an expiry in the future.")
      return
    }
    setBusy(true)
    setBlockError("")
    try {
      const { option, blocked } = blockAction
      await editEmployeePermissionBlock(token, employeeId, account, option.permission_id, {
        blocked, reason: reason.trim(), ...(blocked && expiresAt ? { expires_at: expiresAt.toISOString() } : {}),
      })
      setNotice(blocked ? "Permission blocked." : "Permission unblocked.")
      setBlockAction(null)
      reload()
    } catch (error) {
      setBlockError(error instanceof Error ? error.message : "The permission block could not be changed.")
    } finally {
      setBusy(false)
    }
  }

  const groups = new Map<string, EmployeeAccountAccess["effective_permissions"]>()
  const query = search.trim().toLowerCase()
  for (const permission of account.effective_permissions) {
    const moduleKey = permission.key.split(":")[0]
    if (![permission.key, moduleLabel(moduleKey), ...permission.sources.map((source) => source.role_display_name ?? "Direct grant")]
      .some((value) => value.toLowerCase().includes(query))) continue
    groups.set(moduleKey, [...(groups.get(moduleKey) ?? []), permission])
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
      <div className="grid gap-1 text-sm">
        <label htmlFor="employee-role-change-reason">Reason for the role changes</label>
        <Textarea id="employee-role-change-reason" aria-label="Reason for the role changes" value={roleReason} required maxLength={500} disabled={busy} onChange={(_, data) => setRoleReason(data.value)} />
      </div>
      <Button disabled={busy || !roleReason.trim() || preview.conflicts.some(({ severity }) => severity === "blocking")} onClick={() => void submit(false)}>Save role changes</Button>
    </div> : null}
    <div className="space-y-2">
      <label className="grid gap-1 text-sm font-semibold">Find an effective permission
        <Input type="search" value={search} onChange={(_, data) => setSearch(data.value)} />
      </label>
      {groups.size ? [...groups].map(([moduleKey, permissions]) => <details key={moduleKey} open={query ? true : undefined} className="rounded-md border border-border px-3 py-2">
        <summary className="cursor-pointer text-sm font-medium">{moduleLabel(moduleKey)} ({permissions.length})</summary>
        <ul className="divide-y divide-border text-sm">{permissions.map(({ key, sources }) => <li key={key} className="space-y-1 py-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">{key}</p>
            {blockOptions.has(key) && !blocks.some((block) => block.key === key) ? <Button variant="outline" size="sm" disabled={busy} onClick={() => openBlock(blockOptions.get(key)!, true)} aria-label={`Block ${key}`}>Block</Button> : null}
          </div>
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
    {blocks.length ? <section className="space-y-2" aria-label="Permission blocks">
      <h3 className="text-sm font-semibold">Permission blocks</h3>
      <ul className="divide-y divide-border rounded-md border border-border px-3">
        {blocks.map((block) => <li key={block.permission_id} className="flex flex-wrap items-start justify-between gap-2 py-2 text-sm">
          <div className="space-y-1">
            <p className="font-medium">{block.key} · {block.active ? "Blocked" : "Expired"}</p>
            <p>{block.reason}</p>
            <p className="text-xs text-muted-foreground">Blocked by {block.denied_by_name || `User ${block.denied_by}`} · {block.expires_at ? `Expires ${new Date(block.expires_at).toLocaleString()}` : "No expiry"}</p>
          </div>
          {blockOptions.has(block.key) ? <Button variant="outline" size="sm" disabled={busy} onClick={() => openBlock(blockOptions.get(block.key)!, !block.active)}>
            {block.active ? "Unblock" : "Renew block"}
          </Button> : null}
        </li>)}
      </ul>
    </section> : null}
    <AlertDialog open={blockAction !== null} onOpenChange={(open) => { if (!open && !busy) setBlockAction(null) }}>
      {blockAction ? <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{blockAction.blocked ? "Block permission" : "Unblock permission"}</AlertDialogTitle>
          <AlertDialogDescription>{blockAction.option.key}</AlertDialogDescription>
        </AlertDialogHeader>
        {blockAction.blocked && blockAction.option.also_blocks.length ? <PermissionChangeList title="Also blocked" keys={blockAction.option.also_blocks} /> : null}
        <div className="grid gap-1 text-sm">
          <label htmlFor="permission-block-reason">Reason</label>
          <Textarea id="permission-block-reason" aria-label="Reason" value={reason} required maxLength={500} disabled={busy} onChange={(_, data) => setReason(data.value)} />
        </div>
        {blockAction.blocked ? <div className="grid gap-1 text-sm">
          <label htmlFor="permission-block-expiry">Expiry (optional)</label>
          <Input id="permission-block-expiry" type="datetime-local" value={expiry} disabled={busy} onChange={(_, data) => setExpiry(data.value)} />
        </div> : null}
        {blockError ? <p role="alert" className="text-sm text-destructive">{blockError}</p> : null}
        <AlertDialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => setBlockAction(null)}>Cancel</Button>
          <Button variant={blockAction.blocked ? "destructive" : "default"} disabled={busy || !reason.trim()} onClick={() => void submitBlock()}>
            {blockAction.blocked ? "Block permission" : "Unblock permission"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent> : null}
    </AlertDialog>
    {account.can_view_history ? <EmployeeAccountHistory key={account.revision} token={token} employeeId={employeeId} /> : null}
  </section>
}

function PermissionChangeList({ title, keys }: { title: string; keys: string[] }) {
  return <div><p className="font-medium">{title}</p>{keys.length ? <ul className="list-disc pl-5">
    {keys.map((key) => <li key={key}>{key}</li>)}
  </ul> : <p className="text-muted-foreground">None</p>}</div>
}
