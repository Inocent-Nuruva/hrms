"use client"

import * as React from "react"
import { ShieldCheck } from "lucide-react"

import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { DateInput } from "@/components/ui/date-input"
import {
  editCurrentCompanyRoleAssignments,
  listBranches,
  listDepartments,
  listCurrentCompanyRoleAssignments,
  type RoleAssignmentScopeInput,
} from "@/lib/admin-api"
import {
  readRoleConflicts,
  confirmRoleWarnings,
  listRoleScopeOptions,
  SCOPE_OPTIONS,
  type RoleConflict,
  type ScopeChoice,
  type ScopeOption,
} from "@/components/dashboard/role-scope-fields"
import { requestDashboardAccessRefresh } from "@/lib/dashboard-permissions"

/**
 * Edits the reach and validity of one role assignment (who the role applies
 * to, and for how long). Used from the role editor and company members.
 * Saving re-posts the assignment with its scope; the backend validates ids,
 * dates, delegation and segregation of duties (409 with a conflict list).
 */

type Option = ScopeOption
type Conflict = RoleConflict
const readConflicts = readRoleConflicts

export type RoleAssignmentDrawerProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  token: string
  /** User id of the member (not the membership id). */
  userId: number
  roleId: number
  roleLabel: string
  memberLabel: string
  onSaved?: () => void
}

export function RoleAssignmentDrawer({
  open,
  onOpenChange,
  token,
  userId,
  roleId,
  roleLabel,
  memberLabel,
  onSaved,
}: RoleAssignmentDrawerProps) {
  const [loading, setLoading] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [conflicts, setConflicts] = React.useState<Conflict[]>([])
  const [scopeType, setScopeType] = React.useState<ScopeChoice>("")
  const [scopeIds, setScopeIds] = React.useState<number[]>([])
  const [validFrom, setValidFrom] = React.useState("")
  const [validTo, setValidTo] = React.useState("")
  const [reason, setReason] = React.useState("")
  const [branches, setBranches] = React.useState<Option[]>([])
  const [departments, setDepartments] = React.useState<Option[]>([])
  const [dirty, setDirty] = React.useState(false)
  const [original, setOriginal] = React.useState<RoleAssignmentScopeInput>()

  React.useEffect(() => {
    if (!open) return
    let cancelled = false
    setLoading(true)
    setError(null)
    setConflicts([])
    setDirty(false)
    setOriginal(undefined)
    Promise.all([
      listCurrentCompanyRoleAssignments(token, userId),
      listRoleScopeOptions(token, listBranches).catch(() => []),
      listRoleScopeOptions(token, listDepartments).catch(() => []),
    ])
      .then(([assignments, branchRows, departmentRows]) => {
        if (cancelled) return
        const current = assignments.find((row) => row.role_id === roleId)
        if (!current) throw new Error("This role is no longer assigned to this person.")
        setOriginal(current)
        setScopeType(((current?.scope_type as ScopeChoice | null) ?? "") as ScopeChoice)
        setScopeIds(Array.isArray(current?.scope_ids) ? (current!.scope_ids as number[]) : [])
        setValidFrom(String(current?.valid_from ?? ""))
        setValidTo(String(current?.valid_to ?? ""))
        setReason(String(current?.reason ?? ""))
        setBranches(branchRows)
        setDepartments(departmentRows)
      })
      .catch((loadError: unknown) => {
        if (!cancelled)
          setError(loadError instanceof Error ? loadError.message : "Failed to load this assignment.")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, token, roleId, userId])

  const idOptions = scopeType === "branch" ? branches : scopeType === "department" ? departments : []
  const datesInvalid = Boolean(validFrom && validTo && validFrom > validTo)

  const change = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value)
    setDirty(true)
  }

  const save = async () => {
    if (!original) return
    setSaving(true)
    setError(null)
    setConflicts([])
    const proposed: RoleAssignmentScopeInput = {
      scope_type: scopeType || null,
      scope_ids: (scopeType === "branch" || scopeType === "department") && scopeIds.length ? scopeIds : null,
      valid_from: validFrom || null,
      valid_to: validTo || null,
      reason: reason.trim() || null,
    }
    const scope: RoleAssignmentScopeInput = {}
    if (proposed.scope_type !== original.scope_type ||
      JSON.stringify(proposed.scope_ids ?? []) !== JSON.stringify(original.scope_ids ?? [])) {
      scope.scope_type = proposed.scope_type
      scope.scope_ids = proposed.scope_ids
    }
    if (proposed.valid_from !== original.valid_from) scope.valid_from = proposed.valid_from
    if (proposed.valid_to !== original.valid_to) scope.valid_to = proposed.valid_to
    if (proposed.reason !== original.reason) scope.reason = proposed.reason
    try {
      const assignments = [{ role_id: roleId, ...scope }]
      const result = await editCurrentCompanyRoleAssignments(token, userId, assignments, [], true)
      setConflicts(result.conflicts)
      if (result.conflicts.some((conflict) => conflict.severity === "blocking")) {
        setError("Role assignment breaks segregation of duties.")
        return
      }
      if (!(await confirmRoleWarnings(result.conflicts))) return
      await editCurrentCompanyRoleAssignments(token, userId, assignments)
      requestDashboardAccessRefresh()
      setDirty(false)
      onSaved?.()
      onOpenChange(false)
    } catch (saveError) {
      setConflicts(readConflicts(saveError))
      setError(saveError instanceof Error ? saveError.message : "Failed to save this assignment.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <AppDrawer
      open={open}
      onOpenChange={onOpenChange}
      size="md"
      icon={<ShieldCheck aria-hidden />}
      title="Role reach and dates"
      description={`${roleLabel} for ${memberLabel}`}
      busy={saving}
      dirty={dirty}
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving || loading || !original || !dirty || datesInvalid}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      }
    >
      {loading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : (
        <div className="space-y-6">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Applies to</legend>
            <div className="grid gap-2">
              {SCOPE_OPTIONS.map((option) => (
                <label
                  key={option.value || "default"}
                  className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/5"
                >
                  <input
                    type="radio"
                    name="role-scope"
                    className="mt-1"
                    checked={scopeType === option.value}
                    onChange={() => {
                      change(setScopeType)(option.value)
                      setScopeIds([])
                    }}
                  />
                  <span>
                    <span className="block text-sm font-medium">{option.label}</span>
                    <span className="block text-xs text-muted-foreground">{option.hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          {idOptions.length > 0 ? (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">
                {scopeType === "branch" ? "Branches" : "Departments"}
                <span className="ml-1 font-normal text-muted-foreground">
                  (none selected = the member&apos;s own {scopeType} access)
                </span>
              </legend>
              <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border p-2">
                {idOptions.map((option) => (
                  <label key={option.id} className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-muted">
                    <input
                      type="checkbox"
                      checked={scopeIds.includes(option.id)}
                      onChange={(event) =>
                        change(setScopeIds)(
                          event.target.checked
                            ? [...scopeIds, option.id]
                            : scopeIds.filter((id) => id !== option.id),
                        )
                      }
                    />
                    {option.label}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}

          <fieldset className="grid gap-4 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-medium sm:col-span-2">
              Valid between <span className="font-normal text-muted-foreground">(leave empty for no limit)</span>
            </legend>
            <label className="space-y-1 text-sm">
              <span className="text-muted-foreground">From</span>
              <DateInput value={validFrom} onValueChange={change(setValidFrom)} />
            </label>
            <label className="space-y-1 text-sm">
              <span className="text-muted-foreground">To</span>
              <DateInput value={validTo} onValueChange={change(setValidTo)} />
            </label>
            {datesInvalid ? (
              <p className="text-sm text-destructive sm:col-span-2">The end date must be on or after the start date.</p>
            ) : null}
          </fieldset>

          <label className="block space-y-1 text-sm">
            <span className="font-medium">Reason</span>
            <textarea
              className="min-h-20 w-full rounded-md border bg-background p-2 text-sm"
              maxLength={500}
              value={reason}
              placeholder="e.g. Acting HR officer while on leave cover"
              onChange={(event) => change(setReason)(event.target.value)}
            />
          </label>

          {error ? (
            <div role="alert" className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
              <p className="font-medium text-destructive">{error}</p>
              {conflicts.length ? (
                <ul className="list-disc space-y-1 pl-5">
                  {conflicts.map((conflict, index) => (
                    <li key={`${conflict.rule}-${index}`}>{conflict.message}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </AppDrawer>
  )
}
