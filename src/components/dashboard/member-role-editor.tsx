"use client"

import { Checkbox } from "@/components/ui/checkbox"
import { buildRoleScopesPayload, RoleScopeInline, SCOPE_OPTIONS, type RoleScopeValue, type ScopeOption } from "./role-scope-fields"
import type { RoleAssignmentInput } from "@/lib/admin-api"

type MemberRole = { id: number; label: string; defaultScope?: string | null }

export function memberRoleChanges(saved: RoleAssignmentInput[], selected: string[], scopes: Record<number, RoleScopeValue>) {
  const previous = new Set(saved.map(({ role_id }) => role_id))
  const next = selected.map(Number)
  const updates = new Map((buildRoleScopesPayload(next.filter((id) => scopes[id]?.changed?.length), scopes) ?? [])
    .map((entry) => [entry.role_id, entry]))
  return {
    assignments: next.flatMap((role_id): RoleAssignmentInput[] => {
      const change = updates.get(role_id)
      return change ? [change] : previous.has(role_id) ? [] : [{ role_id }]
    }),
    remove_role_ids: [...previous].filter((id) => !next.includes(id)),
  }
}

export function MemberRoleEditor({ roles, savedIds, selected, setSelected, scopes, setScopes, options, editable, idPrefix = "member-role" }: {
  roles: MemberRole[]
  savedIds: string[]
  selected: string[]
  setSelected: (values: string[]) => void
  scopes: Record<number, RoleScopeValue>
  setScopes: (scopes: Record<number, RoleScopeValue>) => void
  options: { branches: ScopeOption[]; departments: ScopeOption[] }
  editable: boolean
  idPrefix?: string
}) {
  const displayed = roles.filter(({ id, label }) => editable
    ? savedIds.includes(String(id)) || !/\(deprecated\)\s*$/i.test(label)
    : selected.includes(String(id)))

  return (
    <fieldset className="grid gap-2">
      <legend className="text-sm font-semibold">Company roles</legend>
      {displayed.length ? <div className="max-h-72 space-y-1 overflow-y-auto rounded-md border border-border p-2">
        {displayed.map(({ id, label, defaultScope }) => {
          const value = String(id)
          const checked = selected.includes(value)
          const scope = scopes[id]
          const scopeLabel = SCOPE_OPTIONS.find(({ value }) => value === (scope?.scope_type || defaultScope))?.label
          return <div key={id} className="rounded px-2 py-1.5 text-sm">
            <label className="flex items-center gap-2">
              <Checkbox checked={checked} disabled={!editable} onCheckedChange={(on) => setSelected(on ? [...selected, value] : selected.filter((entry) => entry !== value))} />
              {label}
            </label>
            {checked && (scopeLabel || scope?.valid_from || scope?.valid_to) ? <p className="mt-1 pl-6 text-xs text-muted-foreground">
              {[scopeLabel, scope?.valid_from && `From ${scope.valid_from}`, scope?.valid_to && `Until ${scope.valid_to}`].filter(Boolean).join(" · ")}
            </p> : null}
            {editable && checked ? <RoleScopeInline {...options} idPrefix={`${idPrefix}-${id}`} value={scope}
              onChange={(next) => setScopes({ ...scopes, [id]: next })} /> : null}
          </div>
        })}
      </div> : <p className="text-sm text-muted-foreground">No roles assigned.</p>}
    </fieldset>
  )
}
