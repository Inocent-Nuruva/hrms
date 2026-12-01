"use client"

import * as React from "react"
import { evidenceRuleText } from "@/lib/leave-evidence"
import { Switch } from "@/components/ui/switch"
import { Pencil, Trash2 } from "lucide-react"
import { CalendarLtr20Regular, TagMultiple20Regular } from "@fluentui/react-icons"

import { LeaveCatalogFrame } from "@/components/dashboard/leave-catalog-frame"
import { AppDrawer } from "@/components/ui/app-drawer"
import type { AdminRecord } from "@/lib/admin-api"
import { cn } from "@/lib/utils"

type LeaveTypesCatalogProps = {
  types: AdminRecord[]
  loading: boolean
  canEdit: boolean
  canDelete: boolean
  onRefresh: () => void
  onCreate: () => void
  onEdit: (row: AdminRecord) => void
  onDelete: (row: AdminRecord) => void
  onToggleStatus: (row: AdminRecord) => void
}

function asRecord(value: unknown): AdminRecord | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as AdminRecord) : null
}

function readText(row: AdminRecord | null | undefined, keys: string[], fallback = ""): string {
  if (!row) return fallback
  for (const key of keys) {
    const value = row[key]
    if (typeof value === "string" && value.trim() && value.trim() !== "-") return value.trim()
    if (typeof value === "number" && Number.isFinite(value)) return String(value)
  }
  return fallback
}

function readBool(row: AdminRecord | null | undefined, keys: string[]): boolean {
  if (!row) return false
  for (const key of keys) {
    const value = row[key]
    if (typeof value === "boolean") return value
    if (typeof value === "number") {
      if (value === 1) return true
      if (value === 0) return false
    }
    if (typeof value === "string") {
      const normalized = value.trim().toLowerCase()
      if (["true", "1", "yes", "y"].includes(normalized)) return true
      if (["false", "0", "no", "n"].includes(normalized)) return false
    }
  }
  return false
}

function formatDays(value: string, suffix = "days / year"): string {
  if (!value) return ""
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) return ""
  const amount = Number.isInteger(parsed) ? String(parsed) : String(parsed)
  return `${amount} ${suffix}`
}

function formatGender(value: string): string {
  const normalized = value.trim().toLowerCase()
  if (normalized === "female") return "Female"
  if (normalized === "male") return "Male"
  return ""
}

function formatDateTime(value: string): string {
  if (!value) return "—"
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return parsed.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function metaParts(item: {
  paid: boolean
  status: string
  maxDays: string
  gender: string
  attachment: boolean
  carry: boolean
}): string[] {
  const parts = [
    item.paid ? "Paid" : "Unpaid",
    item.status === "active" ? "Active" : "Inactive",
  ]
  if (item.gender) parts.push(item.gender)
  if (item.maxDays) parts.push(item.maxDays)
  if (item.attachment) parts.push("Attachment required")
  if (item.carry) parts.push("Carry forward")
  return parts
}

function LeaveTypeTitle({ name, paid }: { name: string; paid: boolean }) {
  return (
    <span
      className={cn(
        "block min-w-0 max-w-full truncate text-sm font-semibold",
        paid
          ? "text-emerald-700 dark:text-emerald-300"
          : "text-amber-700 dark:text-amber-300",
      )}
    >
      {name}
    </span>
  )
}

export function LeaveTypesCatalog({
  types,
  loading,
  canEdit,
  canDelete,
  onRefresh,
  onCreate,
  onEdit,
  onDelete,
  onToggleStatus,
}: LeaveTypesCatalogProps) {
  const [search, setSearch] = React.useState("")
  const [statusFilter, setStatusFilter] = React.useState("all")
  const [payFilter, setPayFilter] = React.useState("all")
  const [selected, setSelected] = React.useState<AdminRecord | null>(null)

  const rows = React.useMemo(() => {
    return types
      .map((row) => {
        const name = readText(row, ["name", "title"], "Untitled type")
        const code = readText(row, ["code"])
        const status = readText(row, ["status"], "active").toLowerCase()
        return {
          row,
          name,
          code,
          status,
          paid: readBool(row, ["is_paid", "isPaid"]),
          description: readText(row, ["description"]),
          maxDays: formatDays(readText(row, ["max_days_per_year", "maxDaysPerYear"])),
          gender: formatGender(readText(row, ["gender_restriction", "genderRestriction"])),
          attachment: readBool(row, ["requires_attachment", "requiresAttachment"]),
          carry: readBool(row, ["is_carry_forward_allowed", "isCarryForwardAllowed"]),
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
  }, [types])

  const visible = rows.filter((item) => {
    if (statusFilter !== "all" && item.status !== statusFilter) return false
    if (payFilter === "paid" && !item.paid) return false
    if (payFilter === "unpaid" && item.paid) return false
    const query = search.trim().toLowerCase()
    if (!query) return true
    return `${item.name} ${item.code} ${item.description}`.toLowerCase().includes(query)
  })

  const activeCount = rows.filter((item) => item.status === "active").length
  const filtersActive = statusFilter !== "all" || payFilter !== "all"
  const selectedName = readText(selected, ["name", "title"], "Leave type")
  const selectedCode = readText(selected, ["code"])
  const selectedActive = readText(selected, ["status"], "active").toLowerCase() !== "inactive"

  return (
    <>
    <LeaveCatalogFrame
      icon={TagMultiple20Regular}
      title="Leave types"
      subtitle="Kinds of leave employees can request, with their pay, evidence and carry-forward rules."
      stats={rows.length ? [
        { label: "Types", value: rows.length },
        { label: "Active", value: activeCount, tone: "success" },
      ] : undefined}
      search={search}
      onSearchChange={setSearch}
      searchPlaceholder="Search leave types"
      searchAriaLabel="Search leave types"
      filterAriaLabel="Filter leave types"
      filtersActive={filtersActive}
      filterGroups={[
        {
          key: "status",
          label: "Status",
          value: statusFilter,
          options: [
            { value: "all", label: "All" },
            { value: "active", label: "Active" },
            { value: "inactive", label: "Inactive" },
          ],
        },
        {
          key: "pay",
          label: "Pay",
          value: payFilter,
          options: [
            { value: "all", label: "All" },
            { value: "paid", label: "Paid" },
            { value: "unpaid", label: "Unpaid" },
          ],
        },
      ]}
      onFilterChange={(key, value) => (key === "pay" ? setPayFilter(value) : setStatusFilter(value))}
      onRefresh={onRefresh}
      loading={loading}
      createLabel="Create leave type"
      onCreate={onCreate}
      canCreate={canEdit}
      emptyTitle="No leave types"
      emptyDescription={
        rows.length === 0 ? "Create a type before employees can request leave." : "Nothing matches these filters."
      }
      isEmpty={visible.length === 0}
      showSkeleton={loading && rows.length === 0}
    >
        <ul className="divide-y divide-slate-100 dark:divide-border">
          {visible.map((item) => {
            const inactive = item.status !== "active"
            const meta = metaParts(item)
            return (
              <li key={readText(item.row, ["id", "code", "name"]) || item.name}>
                <div
                  className={cn(
                    "flex items-center gap-3 px-4 py-2.5 sm:px-6 hover:bg-slate-50 dark:hover:bg-muted/40",
                    inactive && "opacity-60",
                  )}
                >
                  <button
                    type="button"
                    className="min-w-0 flex-1 text-left"
                    onClick={() => setSelected(item.row)}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <LeaveTypeTitle name={item.name} paid={item.paid} />
                      {item.code ? (
                        <span className="hidden shrink-0 text-[11px] text-slate-400 sm:inline">
                          {item.code}
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-slate-500">
                      {meta.join(" · ")}
                    </span>
                  </button>
                  <div className="flex shrink-0 items-center gap-1">
                    {canEdit ? (
                      <Switch
                        checked={!inactive}
                        onCheckedChange={() => onToggleStatus(item.row)}
                        size="sm"
                        aria-label={`${inactive ? "Activate" : "Deactivate"} ${item.name}`}
                      />
                    ) : null}
                    {canEdit ? (
                      <button
                        type="button"
                        className="inline-flex size-7 items-center justify-center rounded-md text-slate-400 hover:bg-white hover:text-slate-700 dark:hover:bg-background"
                        onClick={() => onEdit(item.row)}
                        aria-label={`Edit ${item.name}`}
                      >
                        <Pencil className="size-3.5" />
                      </button>
                    ) : null}
                    {canDelete ? (
                      <button
                        type="button"
                        className="inline-flex size-7 items-center justify-center rounded-md text-slate-400 hover:bg-white hover:text-rose-600 dark:hover:bg-background"
                        onClick={() => onDelete(item.row)}
                        aria-label={`Delete ${item.name}`}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    ) : null}
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
    </LeaveCatalogFrame>

      <AppDrawer
        open={Boolean(selected)}
        onOpenChange={(open) => !open && setSelected(null)}
        size="sm"
        icon={<CalendarLtr20Regular />}
        title={selectedName}
        description={selectedCode || "Leave type"}
        headerAside={
              selected ? (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 text-[11px] font-medium",
                    selectedActive ? "text-emerald-600" : "text-slate-500",
                  )}
                >
                  <span className={cn("size-1.5 rounded-full", selectedActive ? "bg-emerald-500" : "bg-slate-400")} />
                  {selectedActive ? "Active" : "Inactive"}
                </span>
              ) : null
        }
        footer={
          <>
            <button
              type="button"
              className="inline-flex h-8 items-center rounded-md border border-slate-300 px-3 text-xs font-medium text-slate-700 dark:border-border dark:text-foreground"
              onClick={() => setSelected(null)}
            >
              Close
            </button>
            {canEdit && selected ? (
              <button
                type="button"
                className="inline-flex h-8 items-center rounded-md bg-primary px-3 text-xs font-semibold !text-white"
                onClick={() => {
                  const row = selected
                  setSelected(null)
                  onEdit(row)
                }}
              >
                Edit
              </button>
            ) : null}
          </>
        }
      >
            {selected ? (
              <div className="space-y-3">
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {readText(selected, ["description"]) || "No description."}
                </p>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                  {[
                    { label: "Pay", value: readBool(selected, ["is_paid", "isPaid"]) ? "Paid" : "Unpaid" },
                    {
                      label: "Yearly maximum",
                      value: formatDays(readText(selected, ["max_days_per_year", "maxDaysPerYear"])) || "Not fixed",
                    },
                    {
                      label: "Who can use it",
                      value: formatGender(readText(selected, ["gender_restriction", "genderRestriction"])) || "Everyone",
                    },
                    {
                      label: "Attachment",
                      value: evidenceRuleText({ ...selected, requires_attachment: readBool(selected, ["requires_attachment", "requiresAttachment"]), allow_deferred_attachment: readBool(selected, ["allow_deferred_attachment"]) }),
                    },
                    {
                      label: "Carry forward",
                      value: readBool(selected, ["is_carry_forward_allowed", "isCarryForwardAllowed"])
                        ? formatDays(readText(selected, ["max_carry_forward_days", "maxCarryForwardDays"]), "days") || "Allowed"
                        : "Not allowed",
                    },
                    {
                      label: "Company",
                      value:
                        readText(asRecord(selected.company), ["name", "company_name"]) ||
                        readText(selected, ["company_name", "companyName"]) ||
                        "—",
                    },
                    { label: "Updated", value: formatDateTime(readText(selected, ["updated_at", "updatedAt"])) },
                    { label: "Created", value: formatDateTime(readText(selected, ["created_at", "createdAt"])) },
                  ].map((fact) => (
                    <div key={fact.label} className="min-w-0">
                      <dt className="text-[11px] text-slate-500">{fact.label}</dt>
                      <dd className="mt-0.5 truncate font-medium text-slate-900 dark:text-white" title={fact.value}>
                        {fact.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : null}
      </AppDrawer>
    </>
  )
}
