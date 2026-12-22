"use client"

import * as React from "react"
import { ChevronDown } from "lucide-react"

import { DateInput } from "@/components/ui/date-input"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { listBranches, listDepartments, type RoleAssignmentScopeInput, type RoleAssignmentScopeType } from "@/lib/admin-api"

/**
 * Shared pieces for a role assignment's reach and validity. Used by the
 * role-assignment drawer and by the role pickers in employee registration
 * and onboarding provisioning.
 */

export type ScopeChoice = "" | RoleAssignmentScopeType

export const SCOPE_OPTIONS: Array<{ value: ScopeChoice; label: string; hint: string }> = [
  { value: "", label: "Role default", hint: "Use the reach built into the role." },
  { value: "self", label: "Own records", hint: "Only the member's own employee record." },
  { value: "direct_reports", label: "Direct reports", hint: "Employees who report directly to this member. The member's own record is excluded." },
  { value: "team", label: "Team (direct and indirect reports)", hint: "Everyone below the member in the reporting line, plus the member's own record." },
  { value: "department", label: "Departments", hint: "Chosen departments, or the member's department access." },
  { value: "branch", label: "Branches", hint: "Chosen branches, or the member's branch access." },
  { value: "company", label: "Whole company", hint: "Every employee in this company." },
]

export type ScopeOption = { id: number; label: string }

export type RoleConflict = { rule?: string; message?: string; roles?: string[]; severity?: string }

/** Segregation-of-duties conflicts from a 409 API error. */
export function readRoleConflicts(error: unknown): RoleConflict[] {
  const payload = (error as { payload?: unknown })?.payload as
    | {
        conflicts?: RoleConflict[]
        error?: { conflicts?: RoleConflict[] }
        message?: { conflicts?: RoleConflict[] }
      }
    | undefined
  const list = payload?.conflicts ?? payload?.error?.conflicts ?? payload?.message?.conflicts
  return Array.isArray(list) ? list : []
}

export function readAssignmentWarnings(response: unknown): RoleConflict[] {
  const payload = response as { segregation_warnings?: RoleConflict[]; data?: { segregation_warnings?: RoleConflict[] } } | null
  const warnings = payload?.segregation_warnings ?? payload?.data?.segregation_warnings
  return Array.isArray(warnings) ? warnings : []
}

export function useRoleScopeOptions(token: string | undefined | null, active: boolean) {
  const [options, setOptions] = React.useState<{ branches: ScopeOption[]; departments: ScopeOption[] }>({ branches: [], departments: [] })
  React.useEffect(() => {
    if (!active || !token) return
    let current = true
    Promise.allSettled([
      listRoleScopeOptions(token, listBranches),
      listRoleScopeOptions(token, listDepartments),
    ]).then(([branches, departments]) => {
      if (current) setOptions({
        branches: branches.status === "fulfilled" ? branches.value : [],
        departments: departments.status === "fulfilled" ? departments.value : [],
      })
    })
    return () => { current = false }
  }, [token, active])
  return options
}

export function toScopeOptions(rows: Array<Record<string, unknown>>): ScopeOption[] {
  return rows
    .map((row) => ({
      id: Number(row.id),
      label: String(row.name ?? row.display_name ?? row.code ?? row.id),
    }))
    .filter((option) => Number.isFinite(option.id))
    .sort((a, b) => a.label.localeCompare(b.label))
}

export function RoleConflictList({ conflicts }: { conflicts: RoleConflict[] }) {
  if (!conflicts.length) return null
  return (
    <ul className="list-disc space-y-1 pl-5">
      {conflicts.map((conflict, index) => (
        <li key={`${conflict.rule}-${index}`}>{conflict.message}</li>
      ))}
    </ul>
  )
}

export async function confirmRoleWarnings(conflicts: RoleConflict[]) {
  const warnings = conflicts.filter((conflict) => conflict.severity === "warning")
  if (!warnings.length) return true
  return fluentConfirm(warnings.map((warning) => warning.message).join("\n"), {
    title: "Review role assignment warnings",
    confirmLabel: "Continue assignment",
  })
}

export async function listRoleScopeOptions(token: string, list: typeof listBranches | typeof listDepartments) {
  const rows: Array<Record<string, unknown>> = []
  const limit = 100
  for (let page = 1; page <= 50; page += 1) {
    const result = await list(token, { page, limit })
    rows.push(...result.rows)
    if (result.rows.length < limit || (result.totalPages !== null && page >= result.totalPages)) break
  }
  return toScopeOptions(rows)
}

/** Reach and dates picked for one role during registration/onboarding. */
export type RoleScopeValue = {
  scope_type: ScopeChoice
  scope_ids: number[]
  valid_from: string
  valid_to: string
  changed?: ("reach" | "from" | "to")[]
}

export const EMPTY_ROLE_SCOPE: RoleScopeValue = {
  scope_type: "",
  scope_ids: [],
  valid_from: "",
  valid_to: "",
}

export type RoleScopePayload = {
  role_id: number
  scope_type?: RoleAssignmentScopeType | null
  scope_ids?: number[] | null
  valid_from?: string | null
  valid_to?: string | null
}

/** Builds `role_scopes` for the picked roles, skipping roles left at default. */
export function buildRoleScopesPayload(
  roleIds: number[],
  scopes: Record<number, RoleScopeValue | undefined>,
): RoleScopePayload[] | undefined {
  const result = roleIds.flatMap((roleId) => {
    const scope = scopes[roleId]
    if (!scope) return []
    const hasIds = (scope.scope_type === "branch" || scope.scope_type === "department") && scope.scope_ids.length > 0
    if (!scope.changed?.length && !scope.scope_type && !scope.valid_from && !scope.valid_to) return []
    const changes = scope.changed ?? ["reach", "from", "to"]
    return [
      {
        role_id: roleId,
        ...(changes.includes("reach") && { scope_type: scope.scope_type || null, scope_ids: hasIds ? scope.scope_ids : null }),
        ...(changes.includes("from") && { valid_from: scope.valid_from || null }),
        ...(changes.includes("to") && { valid_to: scope.valid_to || null }),
      },
    ]
  })
  return result.length ? result : undefined
}

export function roleScopeFromAssignment(value: RoleAssignmentScopeInput): RoleScopeValue {
  return {
    scope_type: value.scope_type ?? "",
    scope_ids: value.scope_ids ?? [],
    valid_from: value.valid_from ?? "",
    valid_to: value.valid_to ?? "",
  }
}

export function roleScopeDatesInvalid(scope: RoleScopeValue | undefined) {
  return Boolean(scope?.valid_from && scope.valid_to && scope.valid_from > scope.valid_to)
}

export function summarizeRoleScope(scope: RoleScopeValue | undefined): string {
  if (!scope) return "Role default"
  const label = SCOPE_OPTIONS.find((option) => option.value === scope.scope_type)?.label ?? "Role default"
  const ids = scope.scope_ids.length ? ` (${scope.scope_ids.length})` : ""
  const dates =
    scope.valid_from || scope.valid_to ? ` · ${scope.valid_from || "…"} → ${scope.valid_to || "…"}` : ""
  return `${label}${ids}${dates}`
}

/**
 * Compact, collapsed-by-default "Reach & dates" control for one picked role.
 */
export function RoleScopeInline({
  value,
  onChange,
  branches,
  departments,
  idPrefix,
  disabled,
}: {
  value: RoleScopeValue | undefined
  onChange: (value: RoleScopeValue) => void
  branches: ScopeOption[]
  departments: ScopeOption[]
  idPrefix: string
  disabled?: boolean
}) {
  const [open, setOpen] = React.useState(false)
  const current = value ?? EMPTY_ROLE_SCOPE
  const idOptions =
    current.scope_type === "branch" ? branches : current.scope_type === "department" ? departments : []
  const datesInvalid = roleScopeDatesInvalid(current)
  function update(field: NonNullable<RoleScopeValue["changed"]>[number], values: Partial<RoleScopeValue>) {
    onChange({ ...current, ...values, changed: [...new Set([...(current.changed ?? []), field])] })
  }

  return (
    <div className="mt-1 text-xs">
      <button
        type="button"
        className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
        aria-expanded={open}
        aria-controls={`${idPrefix}-scope`}
        onClick={() => setOpen((next) => !next)}
        disabled={disabled}
      >
        <ChevronDown className={`size-3 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        Reach &amp; dates: <span className="font-medium">{summarizeRoleScope(value)}</span>
      </button>
      {open ? (
        <div id={`${idPrefix}-scope`} className="mt-2 space-y-3 rounded-md border bg-muted/30 p-3">
          <label className="block space-y-1">
            <span className="text-muted-foreground">Applies to</span>
            <select
              className="h-8 w-full rounded-md border bg-background px-2 text-xs"
              value={current.scope_type}
              disabled={disabled}
              onChange={(event) => update("reach", { scope_type: event.target.value as ScopeChoice, scope_ids: [] })}
            >
              {SCOPE_OPTIONS.map((option) => (
                <option key={option.value || "default"} value={option.value} title={option.hint}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          {idOptions.length > 0 ? (
            <fieldset className="space-y-1">
              <legend className="text-muted-foreground">
                {current.scope_type === "branch" ? "Branches" : "Departments"} (none selected = the
                member&apos;s own {current.scope_type} access)
              </legend>
              <div className="max-h-36 space-y-1 overflow-y-auto rounded-md border bg-background p-2">
                {idOptions.map((option) => (
                  <label key={option.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={current.scope_ids.includes(option.id)}
                      onChange={(event) =>
                        update("reach", {
                          scope_ids: event.target.checked
                            ? [...current.scope_ids, option.id]
                            : current.scope_ids.filter((id) => id !== option.id),
                        })
                      }
                    />
                    {option.label}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-muted-foreground">Valid from</span>
              <DateInput
                value={current.valid_from}
                disabled={disabled}
                onValueChange={(next) => update("from", { valid_from: next })}
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Valid to</span>
              <DateInput
                value={current.valid_to}
                disabled={disabled}
                onValueChange={(next) => update("to", { valid_to: next })}
              />
            </label>
          </div>
          {datesInvalid ? (
            <p className="text-destructive">The end date must be on or after the start date.</p>
          ) : null}
          <button type="button" disabled={disabled} className="underline" onClick={() => onChange({ ...EMPTY_ROLE_SCOPE, changed: ["reach", "from", "to"] })}>
            Use role default and clear dates
          </button>
        </div>
      ) : null}
    </div>
  )
}
