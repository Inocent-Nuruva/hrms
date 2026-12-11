"use client"

import * as React from "react"
import { CheckmarkStarburst20Regular, People20Regular, PauseCircle20Regular } from "@fluentui/react-icons"

import {
  ProfileErrorState,
  ProfileLoadingState,
  ProfileNotice,
} from "@/components/dashboard/employee-profile/profile-kit"
import {
  SetupEmptyState,
  SetupTable,
  StepSection,
  formatDate,
  formatDateTime,
  formatMoney,
  useSetupAction,
  type SetupColumn,
} from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { Button } from "@/components/ui/button"
import { FluentSelect } from "@/components/ui/fluent-select"
import { toast } from "@/components/ui/fluent-toast-store"
import { Input } from "@/components/ui/input"
import {
  payrollActivationApi,
  type ActivationEnrollmentQuery,
  type EnrollmentSummary,
  type ValidateAllResult,
} from "@/lib/payroll-activation-api"

import { summaryOnHold } from "./activation-helpers"
import {
  EnrollmentStatusTag,
  ReadinessTag,
  employeeLine,
  useKeyedData,
  type PayrollActivationPermissions,
} from "./activation-kit"
import { EnrollmentValidationDrawer } from "./enrollment-validation-drawer"

const STATUS_OPTIONS = [
  { value: "all", label: "All activation statuses" },
  { value: "APPROVED", label: "Approved (awaiting activation)" },
  { value: "SCHEDULED", label: "Scheduled" },
  { value: "ACTIVE", label: "Active" },
]

const READY_OPTIONS = [
  { value: "all", label: "Any readiness" },
  { value: "true", label: "Ready" },
  { value: "false", label: "Not ready" },
]

/** Debounced copy of a value, for search boxes. */
function useDebounced<T>(value: T, delay = 300) {
  const [debounced, setDebounced] = React.useState(value)
  React.useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return debounced
}

/**
 * Employees tab: approved, scheduled, and active enrollments with their last validation.
 * A row opens the validation drawer, where enrollments are activated, held,
 * released or ended.
 */
export function EmployeesTab({
  permissions,
  onChanged,
  linkedEnrollmentId,
}: {
  permissions: PayrollActivationPermissions
  /** Refreshes the page header counts. */
  onChanged: () => void
  linkedEnrollmentId?: number
}) {
  const [status, setStatus] = React.useState("all")
  const [ready, setReady] = React.useState("all")
  const [search, setSearch] = React.useState("")
  const debouncedSearch = useDebounced(search)
  const [selected, setSelected] = React.useState<EnrollmentSummary | null>(null)
  const [lastRun, setLastRun] = React.useState<ValidateAllResult | null>(null)
  const { busy, run } = useSetupAction()

  const query: ActivationEnrollmentQuery = {
    status: status === "all" ? undefined : (status as ActivationEnrollmentQuery["status"]),
    ready: ready === "all" ? undefined : ready === "true",
    search: debouncedSearch.trim() || undefined,
  }
  const queryKey = JSON.stringify(query)
  const list = useKeyedData(
    (token) => payrollActivationApi.listEnrollments(token, query),
    queryKey,
    permissions.ready && permissions.canReadEnrollments,
  )

  const { reload } = list
  const openedLink = React.useRef<number | null>(null)
  React.useEffect(() => {
    if (!linkedEnrollmentId || openedLink.current === linkedEnrollmentId || !list.data) return
    const row = list.data.find(item => item.id === linkedEnrollmentId)
    if (row) { openedLink.current = linkedEnrollmentId; setSelected(row) }
  }, [linkedEnrollmentId, list.data])
  const refresh = React.useCallback(() => {
    void reload()
    onChanged()
  }, [reload, onChanged])

  async function validateAll() {
    const scope = query.status
    const result = await run("validate-all", (token) => payrollActivationApi.validateAll(token, scope), {
      failure: "Validation could not be run",
    })
    if (!result) return
    setLastRun(result)
    toast.success(`Validated ${result.validated}: ${result.ready} ready, ${result.notReady} not ready`)
    refresh()
  }

  const rows = list.data ?? []
  const filtered = status !== "all" || ready !== "all" || Boolean(query.search)

  const columns: SetupColumn<EnrollmentSummary>[] = [
    {
      key: "employee",
      header: "Employee",
      className: "min-w-56",
      cell: (row) => (
        <div className="min-w-0">
          <div className="font-medium">{row.employee.fullName}</div>
          <div className="text-xs text-muted-foreground">{employeeLine(row.employee) || "—"}</div>
        </div>
      ),
    },
    { key: "status", header: "Status", cell: (row) => <EnrollmentStatusTag status={row.status} /> },
    { key: "structure", header: "Structure", cell: (row) => row.salaryStructureCode || "—" },
    {
      key: "salary",
      header: "Base salary",
      numeric: true,
      cell: (row) => <span className="whitespace-nowrap">{formatMoney(row.baseSalary, row.currency)}</span>,
    },
    { key: "effective", header: "Effective from", cell: (row) => <span className="whitespace-nowrap">{formatDate(row.effectiveFrom)}</span> },
    {
      key: "readiness",
      header: "Readiness",
      cell: (row) => (
        <span className="inline-flex flex-col gap-0.5">
          <ReadinessTag validation={row.validation} />
          {row.validation ? (
            <span className="whitespace-nowrap text-[11px] text-muted-foreground">{formatDateTime(row.validation.checkedAt)}</span>
          ) : null}
        </span>
      ),
    },
    {
      key: "hold",
      header: "On hold",
      cell: (row) => {
        const onHold = summaryOnHold(row)
        if (onHold === null) return <span className="text-muted-foreground">—</span>
        return onHold ? (
          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
            <PauseCircle20Regular aria-hidden="true" className="size-4" />
            On hold
          </span>
        ) : (
          <span className="text-muted-foreground">No</span>
        )
      },
    },
  ]

  return (
    <StepSection
      title="Enrollments to activate"
      description="Approved enrollments are validated against the company payroll configuration, then activated. Active enrollments are validated again before each period opens."
      actions={
        permissions.canActivate ? (
          <Button
            appearance="primary"
            icon={<CheckmarkStarburst20Regular />}
            disabled={busy !== null || !list.data}
            onClick={() => void validateAll()}
          >
            {busy === "validate-all" ? "Validating…" : query.status ? `Validate all ${query.status.toLowerCase()}` : "Validate all"}
          </Button>
        ) : null
      }
    >
      {!permissions.canActivate ? (
        <ProfileNotice tone="info">
          Read only: you need the payroll activation permission to validate and activate enrollments.
        </ProfileNotice>
      ) : null}
      {lastRun ? (
        <ProfileNotice tone={lastRun.notReady ? "warning" : "info"}>
          Last validation run: {lastRun.validated} checked, {lastRun.ready} ready, {lastRun.notReady} not ready.
        </ProfileNotice>
      ) : null}

      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,14rem)_minmax(0,12rem)]">
        <Input
          type="search"
          placeholder="Search name or employee number"
          aria-label="Search enrollments"
          className="sm:col-span-2 xl:col-span-1"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <FluentSelect value={status} onChange={setStatus} options={STATUS_OPTIONS} ariaLabel="Enrollment status" />
        <FluentSelect value={ready} onChange={setReady} options={READY_OPTIONS} ariaLabel="Readiness" />
      </div>

      {list.loading && !list.data ? (
        <ProfileLoadingState label="Loading enrollments…" />
      ) : list.error && !list.data ? (
        <ProfileErrorState message={list.error} onRetry={() => void list.reload()} />
      ) : (
        <SetupTable
          ariaLabel="Enrollments"
          rows={rows}
          columns={columns}
          rowKey={(row) => row.id}
          onRowClick={(row) => setSelected(row)}
          empty={
            <SetupEmptyState
              icon={<People20Regular />}
              title={filtered ? "No enrollments match these filters" : "No approved or active enrollments"}
              description={
                filtered
                  ? "Change the filters or clear the search."
                  : "Enrollments appear here once they are approved in Payroll → Enrollment."
              }
            />
          }
        />
      )}

      {selected ? (
        <EnrollmentValidationDrawer
          key={selected.id}
          row={selected}
          permissions={permissions}
          onClose={() => setSelected(null)}
          onChanged={refresh}
        />
      ) : null}
    </StepSection>
  )
}
