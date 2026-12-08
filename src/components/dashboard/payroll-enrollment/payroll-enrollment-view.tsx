"use client"

import * as React from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import {
  Add20Regular,
  ArrowClockwise20Regular,
  CheckmarkCircle20Regular,
  DismissCircle20Regular,
  DocumentEdit20Regular,
  HourglassHalf20Regular,
  PeopleList20Regular,
  PersonAvailable20Regular,
  PersonClock20Regular,
  PersonMoney20Regular,
} from "@fluentui/react-icons"

import { ProfileErrorState, ProfileLoadingState } from "@/components/dashboard/employee-profile/profile-kit"
import { PageShell, PageShellBody, PageShellHeader, PageShellTabs, type PageShellTab } from "@/components/dashboard/page-shell"
import {
  SetupEmptyState,
  SetupTable,
  formatDate,
  readToken,
  type SetupColumn,
} from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  payrollEnrollmentApi,
  type EnrollmentStatus,
  type EnrollmentSummary,
} from "@/lib/payroll-enrollment-api"

import { EnrollEmployeesDrawer } from "./enroll-employees-drawer"
import { ContractWarningNotice } from "./contract-warning"
import {
  ENROLLMENT_LIST_URL,
  EnrollmentStatusTag,
  OnHoldTag,
  ValidationBadge,
  baseSalaryText,
  employeeSubtitle,
  enrollmentUrl,
  useEnrollmentPermissions,
} from "./payroll-enrollment-kit"

const PAGE_SIZE = 25

export type EnrollmentTabId = "all" | "drafts" | "pending" | "returned" | "approved" | "scheduled" | "active" | "rejected" | "cancelled" | "mine"

type TabDefinition = {
  id: EnrollmentTabId
  label: string
  icon: PageShellTab<EnrollmentTabId>["icon"]
  status?: EnrollmentStatus
}

const TABS: TabDefinition[] = [
  { id: "all", label: "All", icon: PeopleList20Regular },
  { id: "drafts", label: "Drafts", icon: DocumentEdit20Regular, status: "DRAFT" },
  { id: "pending", label: "Pending approval", icon: HourglassHalf20Regular, status: "PENDING_APPROVAL" },
  { id: "returned", label: "Returned", icon: DocumentEdit20Regular, status: "RETURNED" },
  { id: "approved", label: "Approved", icon: CheckmarkCircle20Regular, status: "APPROVED" },
  { id: "scheduled", label: "Scheduled", icon: PersonClock20Regular, status: "SCHEDULED" },
  { id: "active", label: "Active", icon: PersonAvailable20Regular, status: "ACTIVE" },
  { id: "rejected", label: "Rejected", icon: DismissCircle20Regular, status: "REJECTED" },
  { id: "cancelled", label: "Cancelled", icon: DismissCircle20Regular, status: "CANCELLED" },
  { id: "mine", label: "My approvals", icon: PersonClock20Regular },
]

const TAB_IDS = new Set<EnrollmentTabId>(TABS.map((tab) => tab.id))
const COUNTED_STATUSES = TABS.flatMap((tab) => tab.status ? [tab.status] : [])

function isTabId(value: string | null): value is EnrollmentTabId {
  return value !== null && TAB_IDS.has(value as EnrollmentTabId)
}

type Counts = { total: number; byStatus: Partial<Record<EnrollmentStatus, number>>; mine: number | null }

function useDebounced<T>(value: T, delay = 300) {
  const [debounced, setDebounced] = React.useState(value)
  React.useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return debounced
}

function matchesSearch(row: EnrollmentSummary, search: string) {
  const needle = search.trim().toLowerCase()
  if (!needle) return true
  return [row.employee.fullName, row.employee.employeeNumber, row.employee.departmentName, row.salaryStructureCode]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(needle))
}

/**
 * Payroll → Enrollment (phase 2): HR prepares one enrollment per employee and
 * sends it through the EMPLOYEE_ENROLLMENT approval chain. `?tab=` keeps the
 * open tab in the URL; "My approvals" lists what waits for the signed-in user.
 */
export function PayrollEnrollmentView({ approvalsOnly = false }: { approvalsOnly?: boolean }) {
  const permissions = useEnrollmentPermissions()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const requested = searchParams?.get("tab") ?? null
  // Approvers without the read permission only see their own queue.
  const active: EnrollmentTabId = approvalsOnly || (!permissions.canRead && permissions.ready)
    ? "mine"
    : isTabId(requested) ? requested : "all"
  const tab = TABS.find((item) => item.id === active) ?? TABS[0]

  const [search, setSearch] = React.useState("")
  const debouncedSearch = useDebounced(search)
  const [page, setPage] = React.useState(1)
  const [rows, setRows] = React.useState<EnrollmentSummary[] | null>(null)
  const [total, setTotal] = React.useState(0)
  const [error, setError] = React.useState<string | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [counts, setCounts] = React.useState<Counts | null>(null)
  const [enrolling, setEnrolling] = React.useState(false)
  const [revision, setRevision] = React.useState(0)

  const openTab = React.useCallback(
    (id: EnrollmentTabId) => {
      const params = new URLSearchParams(searchParams?.toString() ?? "")
      if (id === "all") params.delete("tab")
      else params.set("tab", id)
      const query = params.toString()
      setPage(1)
      router.replace(`${pathname ?? ENROLLMENT_LIST_URL}${query ? `?${query}` : ""}`, { scroll: false })
    },
    [pathname, router, searchParams],
  )

  // Page 1 again whenever the search changes.
  const [lastSearch, setLastSearch] = React.useState(debouncedSearch)
  if (lastSearch !== debouncedSearch) {
    setLastSearch(debouncedSearch)
    setPage(1)
  }

  const canLoad = permissions.ready
  const canRead = permissions.canRead && !approvalsOnly

  React.useEffect(() => {
    if (!canLoad) return
    const token = readToken()
    if (!token) return
    let cancelled = false
    setLoading(true)
    const load =
      active === "mine"
        ? payrollEnrollmentApi.myApprovals(token).then((items) => ({ items, total: items.length }))
        : payrollEnrollmentApi.list(token, { status: tab.status, search: debouncedSearch.trim(), page, limit: PAGE_SIZE })
    load
      .then((result) => {
        if (cancelled) return
        setRows(result.items)
        setTotal(result.total)
        setError(null)
      })
      .catch((cause) => {
        if (cancelled) return
        setError(cause instanceof Error && cause.message ? cause.message : "Enrollments could not be loaded")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [active, canLoad, debouncedSearch, page, revision, tab.status])

  // Counts for the header and tabs: one small request per status.
  React.useEffect(() => {
    if (!canLoad) return
    const token = readToken()
    if (!token) return
    let cancelled = false
    const countOf = (status?: EnrollmentStatus) =>
      payrollEnrollmentApi
        .list(token, { status, page: 1, limit: 1 })
        .then((result) => result.total)
        .catch(() => null)
    void Promise.all([
      canRead ? countOf() : Promise.resolve(null),
      ...COUNTED_STATUSES.map((status) => (canRead ? countOf(status) : Promise.resolve(null))),
      payrollEnrollmentApi
        .myApprovals(token)
        .then((items) => items.length)
        .catch(() => null),
    ]).then(([all, ...rest]) => {
      if (cancelled) return
      const mine = rest.pop() ?? null
      const byStatus: Counts["byStatus"] = {}
      COUNTED_STATUSES.forEach((status, index) => {
        const value = rest[index]
        if (typeof value === "number") byStatus[status] = value
      })
      setCounts({ total: all ?? 0, byStatus, mine })
    })
    return () => {
      cancelled = true
    }
  }, [canLoad, canRead, revision])

  const refresh = React.useCallback(() => setRevision((value) => value + 1), [])

  if (!permissions.ready) {
    return (
      <PageShell>
        <PageShellBody>
          <ProfileLoadingState label="Loading payroll enrollment…" />
        </PageShellBody>
      </PageShell>
    )
  }

  const visibleTabs = canRead ? TABS : TABS.filter((item) => item.id === "mine")
  const tabs: PageShellTab<EnrollmentTabId>[] = visibleTabs.map((item) => ({
    id: item.id,
    label: item.label,
    icon: item.icon,
    count: item.id === "mine" ? (counts?.mine ?? undefined) : item.status ? counts?.byStatus[item.status] : undefined,
  }))

  const shown = active === "mine" ? (rows ?? []).filter((row) => matchesSearch(row, debouncedSearch)) : (rows ?? [])
  const pageCount = active === "mine" ? 1 : Math.max(1, Math.ceil(total / PAGE_SIZE))

  const columns: SetupColumn<EnrollmentSummary>[] = [
    {
      key: "employee",
      header: "Employee",
      className: "min-w-56",
      cell: (row) => (
        <div className="min-w-0">
          <div className="font-medium">{row.employee.fullName}</div>
          <div className="text-xs text-muted-foreground">{employeeSubtitle(row.employee) || "—"}</div>
        </div>
      ),
    },
    { key: "structure", header: "Structure", cell: (row) => row.salaryStructureCode || "—" },
    {
      key: "salary",
      header: "Base salary",
      numeric: true,
      cell: (row) => (
        <span className={row.baseSalary === null ? "text-xs text-muted-foreground" : "whitespace-nowrap"}>
          {baseSalaryText(row.baseSalary, row.currency)}
        </span>
      ),
    },
    {
      key: "effective",
      header: "Effective from",
      cell: (row) => (
        <span className="whitespace-nowrap">
          {formatDate(row.effectiveFrom)}
          {row.effectiveTo ? ` – ${formatDate(row.effectiveTo)}` : ""}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => (
        <span className="inline-flex flex-wrap items-center gap-1">
          <EnrollmentStatusTag status={row.status} />
          <OnHoldTag record={row} />
        </span>
      ),
    },
    {
      key: "level",
      header: "Current level",
      cell: (row) =>
        row.status === "PENDING_APPROVAL" && row.currentLevelName ? (
          <span className="whitespace-nowrap">
            {row.currentLevelOrder !== null ? `${row.currentLevelOrder}. ` : ""}
            {row.currentLevelName}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    { key: "validation", header: "Validation", cell: (row) => <ValidationBadge validation={row.validation} /> },
    ...(shown.some((row) => row.contractWarning) ? [{
      key: "contract",
      header: "Contract warning",
      className: "min-w-56",
      cell: (row: EnrollmentSummary) => <ContractWarningNotice warning={row.contractWarning} />,
    }] : []),
  ]

  const enrollButton = permissions.canWrite && !approvalsOnly ? (
    <Button appearance="primary" icon={<Add20Regular />} onClick={() => setEnrolling(true)}>
      Enroll employees
    </Button>
  ) : null

  const emptyText: Record<EnrollmentTabId, { title: string; description: string }> = {
    all: { title: "No enrollments yet", description: "Enroll employees to put them on payroll. Each enrollment is approved before activation." },
    drafts: { title: "No drafts", description: "Enrollments being prepared appear here until they are submitted." },
    pending: { title: "Nothing waiting for approval", description: "Submitted enrollments appear here while they move through the approval levels." },
    returned: { title: "No returned enrollments", description: "Returned enrollments can be corrected and submitted again." },
    approved: {
      title: "No approved enrollments",
      description: "Approved enrollments appear here while activation is pending.",
    },
    scheduled: { title: "No scheduled enrollments", description: "Future enrollments activate on their effective date when validation passes." },
    active: { title: "No one is on payroll yet", description: "Activated enrollments appear here." },
    rejected: { title: "No rejected enrollments", description: "Rejected enrollments can be edited and submitted again." },
    cancelled: { title: "No cancelled enrollments", description: "Cancelled enrollment history appears here." },
    mine: { title: "Nothing waiting for you", description: "Enrollments waiting for your decision at their current approval level appear here." },
  }

  const pending = counts?.byStatus.PENDING_APPROVAL
  const stats = canRead
    ? [
        { label: "Enrollments", value: counts ? String(counts.total) : "—" },
        { label: "Pending approval", value: typeof pending === "number" ? String(pending) : "—", tone: pending ? ("warning" as const) : ("default" as const) },
        {
          label: "Active",
          value: typeof counts?.byStatus.ACTIVE === "number" ? String(counts.byStatus.ACTIVE) : "—",
          tone: counts?.byStatus.ACTIVE ? ("success" as const) : ("default" as const),
        },
        ...(counts?.mine ? [{ label: "Waiting for me", value: String(counts.mine), tone: "warning" as const }] : []),
      ]
    : [{ label: "Waiting for me", value: counts?.mine === null || counts?.mine === undefined ? "—" : String(counts.mine) }]

  return (
    <PageShell>
      <PageShellHeader
        withTabs={!approvalsOnly}
        icon={PersonMoney20Regular}
        title={approvalsOnly ? "My payroll approvals" : "Payroll enrollment"}
        description={approvalsOnly ? undefined : "Prepare and validate enrollments before approval. Approved enrollments activate on their effective date."}
        stats={stats}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={refresh} disabled={loading} aria-label="Refresh enrollments">
              <ArrowClockwise20Regular aria-hidden="true" />
              Refresh
            </Button>
            {enrollButton}
          </div>
        }
      />
      {!approvalsOnly ? <PageShellTabs tabs={tabs} active={active} onChange={openTab} ariaLabel="Enrollment status" idPrefix="payroll-enrollment" /> : null}
      <PageShellBody idPrefix={approvalsOnly ? undefined : "payroll-enrollment"} tabId={approvalsOnly ? undefined : active}>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <Input
              type="search"
              value={search}
              placeholder="Search by employee name or number"
              aria-label="Search enrollments"
              className="w-full sm:max-w-sm"
              onChange={(_event, data) => setSearch(data.value)}
            />
            {!loading && rows ? (
              <p role="status" className="text-xs text-muted-foreground">
                {active === "mine"
                  ? `${shown.length} waiting for your decision`
                  : total
                    ? `Showing ${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, total)} of ${total}`
                    : "No results"}
              </p>
            ) : null}
          </div>

          {loading && !rows ? (
            <ProfileLoadingState label="Loading enrollments…" />
          ) : error && !rows ? (
            <ProfileErrorState message={error} onRetry={refresh} />
          ) : (
            <div className={loading ? "opacity-60" : undefined} aria-busy={loading}>
              {error ? <ProfileErrorState message={error} onRetry={refresh} /> : null}
              <SetupTable
                ariaLabel={`${tab.label} enrollments`}
                rows={shown}
                columns={columns}
                rowKey={(row) => row.id}
                onRowClick={(row) => router.push(approvalsOnly ? `/dashboard/payroll/approvals/${row.id}` : enrollmentUrl(row.id))}
                empty={
                  <SetupEmptyState
                    icon={<PersonMoney20Regular />}
                    title={debouncedSearch.trim() ? "No enrollments match your search" : emptyText[active].title}
                    description={debouncedSearch.trim() ? "Try another name or employee number." : emptyText[active].description}
                    action={active === "all" && !debouncedSearch.trim() ? (enrollButton ?? undefined) : undefined}
                  />
                }
              />
            </div>
          )}

          {active !== "mine" && pageCount > 1 ? (
            <nav aria-label="Enrollment pages" className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
              <p className="text-xs text-muted-foreground">
                Page {page} of {pageCount}
              </p>
              <div className="flex gap-2">
                <Button appearance="secondary" size="small" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>
                  Previous page
                </Button>
                <Button appearance="secondary" size="small" disabled={page >= pageCount || loading} onClick={() => setPage(page + 1)}>
                  Next page
                </Button>
              </div>
            </nav>
          ) : null}
        </div>
      </PageShellBody>

      {enrolling ? (
        <EnrollEmployeesDrawer
          onClose={() => setEnrolling(false)}
          onCreated={(id) => {
            setEnrolling(false)
            router.push(enrollmentUrl(id))
          }}
          onBulkDone={refresh}
        />
      ) : null}
    </PageShell>
  )
}
