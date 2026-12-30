"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
  Add16Regular,
  ArrowDownload16Regular,
  BranchFork16Regular,
  CalculatorArrowClockwise20Regular,
  CheckmarkCircle16Regular,
  ChartMultiple20Regular,
  DocumentBulletList20Regular,
  DocumentSearch16Regular,
  DocumentSync20Regular,
  Eye16Regular,
  MoneyHand16Regular,
  Money20Regular,
  MoreHorizontal20Regular,
  Settings16Regular,
  TaskListLtr20Regular,
  Wrench16Regular,
} from "@fluentui/react-icons"

import { ATTENDANCE_TABLE_PROPS, AttendanceListError } from "@/components/dashboard/attendance-ops-ui"
import {
  ProfileErrorState,
  ProfileStatGrid,
  RecordFilterChips,
  RecordStatusTag,
  type ProfileStat,
} from "@/components/dashboard/employee-profile/profile-kit"
import { PageShell, PageShellBody, PageShellField, PageShellHeader, PageShellTabs, type PageShellTab } from "@/components/dashboard/page-shell"
import { PageShellToolbar, type PageShellToolbarAction } from "@/components/dashboard/page-shell-toolbar"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { fluentPrompt } from "@/components/ui/fluent-dialog-service"
import { FluentSelect } from "@/components/ui/fluent-select"
import { toast } from "@/components/ui/fluent-toast-store"
import { Input } from "@/components/ui/input"
import { ResizableTable, type Column } from "@/components/ui/resizable-table"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { adminRequest, downloadAdminBlob } from "@/lib/admin-api"
import { saveBlob } from "@/lib/contracts-api"
import { canPerformPermission } from "@/lib/dashboard-permissions"

import { ArrearsDetailsDrawer } from "./payroll-arrears/arrears-details-drawer"
import { ArrearsFormDrawer } from "./payroll-arrears/arrears-form-drawer"
import {
  ARREARS_PATH,
  ARREARS_SOURCES,
  DECISION_LABELS,
  arrearsDecisions,
  arrearsStatusLabel,
  arrearsStatusTone,
  errorText,
  formatArrearsAmount,
  sourceLabel,
  type AdjustmentOverviewData,
  type Arrears,
  type ArrearsFormMode,
  type AuditEvent,
  type Decision,
} from "./payroll-arrears/arrears-kit"
import { ArrearsBalancesPanel, ArrearsGenerationJobsPanel, ArrearsSourceCorrectionsPanel } from "./payroll-arrears/arrears-side-panels"
import { PayrollStatutoryCorrections } from "./payroll-statutory-corrections"
import { readToken, usePayrollSetupPermissions, useSetupData } from "./payroll-setup/payroll-setup-kit"

type ArrearsTab = "register" | "statutory" | "balances" | "source-corrections" | "jobs"
const TAB_IDS: ArrearsTab[] = ["register", "statutory", "balances", "source-corrections", "jobs"]
const LIST_LIMIT = 500

const STATUS_FILTERS = [
  { value: "", label: "All" },
  { value: "DRAFT", label: "Draft" },
  { value: "SUBMITTED", label: "Pending approval" },
  { value: "APPROVED", label: "Approved" },
  { value: "REJECTED", label: "Rejected" },
  { value: "CANCELLED", label: "Cancelled" },
] as const
type StatusFilter = (typeof STATUS_FILTERS)[number]["value"]

/** Amounts per currency, one line each (most registers have one currency). */
function MoneyLines({ values }: { values: { currency: string; value: string }[] }) {
  if (!values.length) return <>0.00</>
  return <>{values.map(({ currency, value }) => <span key={currency} className="block truncate">{formatArrearsAmount(currency, value)}</span>)}</>
}

export function PayrollArrearsView({ own = false, initialView }: { own?: boolean; initialView?: string }) {
  const actor = useDashboardActor()
  return <ArrearsWorkspace key={actor.version} own={own} actor={actor} initialView={initialView} />
}

function ArrearsWorkspace({ own, actor, initialView }: {
  own: boolean; actor: ReturnType<typeof useDashboardActor>; initialView?: string;
}) {
  const router = useRouter()
  const can = React.useCallback((permission: string) => !own && canPerformPermission(actor.permissionLabels, permission), [actor, own])
  const { membershipId } = usePayrollSetupPermissions()

  // ---- tabs ----
  const tabs: PageShellTab<ArrearsTab>[] = own ? [] : [
    { id: "register", label: "Arrears", icon: DocumentBulletList20Regular },
    ...(can("payroll:arrears-read") ? [
      { id: "statutory" as const, label: "Statutory corrections", icon: CalculatorArrowClockwise20Regular },
      { id: "balances" as const, label: "Balances & aging", icon: ChartMultiple20Regular },
    ] : []),
    ...(can("payroll:arrears-prepare") ? [{ id: "source-corrections" as const, label: "Source corrections", icon: DocumentSync20Regular }] : []),
    ...(can("payroll:arrears-generate") ? [{ id: "jobs" as const, label: "Generation jobs", icon: TaskListLtr20Regular }] : []),
  ]
  const [selectedTab, setSelectedTab] = React.useState<ArrearsTab>(() =>
    TAB_IDS.includes(initialView as ArrearsTab) ? initialView as ArrearsTab : "register")
  const active: ArrearsTab = tabs.some((tab) => tab.id === selectedTab) ? selectedTab : "register"

  function openTab(id: ArrearsTab) {
    setSelectedTab(id)
    const url = new URL(window.location.href)
    if (id === "register") url.searchParams.delete("view")
    else url.searchParams.set("view", id)
    window.history.replaceState(null, "", url)
  }

  // ---- register ----
  const [search, setSearch] = React.useState("")
  const deferredSearch = React.useDeferredValue(search.trim())
  const [sourceModule, setSourceModule] = React.useState("")
  const [approvalStatus, setApprovalStatus] = React.useState<StatusFilter>("")
  const [focused, setFocused] = React.useState<number | null>(null)
  const [form, setForm] = React.useState<ArrearsFormMode | null>(null)
  const [jobsRevision, bumpJobs] = React.useReducer((value: number) => value + 1, 0)
  const [busy, setBusy] = React.useState(false)
  const [actionError, setActionError] = React.useState("")
  const listPath = own ? "/api/payroll/my-arrears" : ARREARS_PATH
  const filters = new URLSearchParams()
  if (sourceModule) filters.set("source_module", sourceModule)
  if (approvalStatus) filters.set("status", approvalStatus)
  if (deferredSearch) filters.set("search", deferredSearch)
  const query = filters.size ? `?${filters}` : ""
  const onRegister = active === "register"
  const register = useSetupData((token) => adminRequest<Arrears[]>(listPath + query, { token }), actor.ready && onRegister, query)
  // Company totals for the cards: the same for every tab, search and filter.
  const overview = useSetupData((token) => adminRequest<AdjustmentOverviewData[]>(`${ARREARS_PATH}/overview?assigned_companies=false`, { token }),
    actor.ready && onRegister && can("payroll:arrears-read"))
  const row = register.data?.find(({ id }) => id === focused)
  const events = useSetupData((token) => adminRequest<AuditEvent[]>(`${ARREARS_PATH}/${focused}/history`, { token }),
    !!focused && !own, String(focused))
  const records = React.useMemo(() => (register.data ?? []).slice(0, LIST_LIMIT), [register.data])
  const truncated = (register.data?.length ?? 0) > LIST_LIMIT

  function refresh() {
    void register.reload()
    void overview.reload()
  }

  function openRecord(id: number | null) {
    setActionError("")
    setFocused(id)
  }

  async function decide(action: Decision, record: Arrears) {
    const reason = await fluentPrompt("Enter a reason for this decision.", "", { title: DECISION_LABELS[action] })
    if (!reason?.trim()) return
    setBusy(true)
    setActionError("")
    try {
      await adminRequest(`${ARREARS_PATH}/${record.id}/decision`, {
        token: readToken(), method: "POST", body: { action, reason: reason.trim(), expected_version: record.version },
      })
      toast.success(`${DECISION_LABELS[action]}: done.`)
      await Promise.all([register.reload(), overview.reload(), focused ? events.reload() : null])
    } catch (cause) {
      setActionError(errorText(cause, "Could not save the decision."))
    } finally {
      setBusy(false)
    }
  }

  async function downloadEvidence(record: Arrears) {
    setActionError("")
    try {
      const file = await downloadAdminBlob(`${ARREARS_PATH}/${record.id}/evidence`, readToken(), record.evidence?.file_name ?? "evidence")
      saveBlob(file.blob, file.filename)
    } catch (cause) {
      setActionError(errorText(cause, "Could not open the document."))
    }
  }

  async function verifyEvidence(record: Arrears) {
    setBusy(true)
    setActionError("")
    try {
      await adminRequest(`${ARREARS_PATH}/${record.id}/evidence/verify`, { token: readToken(), method: "POST" })
      toast.success("Evidence verified.")
      await Promise.all([register.reload(), events.reload()])
    } catch (cause) {
      setActionError(errorText(cause, "Could not verify the document."))
    } finally {
      setBusy(false)
    }
  }

  async function download(format: string) {
    setActionError("")
    try {
      const file = await downloadAdminBlob(`${ARREARS_PATH}/export/${format}${query}`, readToken(), `payroll-arrears.${format}`)
      saveBlob(file.blob, file.filename)
    } catch (cause) {
      setActionError(errorText(cause, "Could not download the report."))
    }
  }

  // ---- summary cards ----
  const arrearsTotals = (Array.isArray(overview.data) ? overview.data : []).flatMap((company) => company.rows.filter((item) => item.kind === "Arrears"))
  const registerTotals = [...new Map(register.data?.map((item) => [item.currency, item])).values()]
  const pendingCount = arrearsTotals.reduce((sum, item) => sum + item.pending, 0)
  const stats: ProfileStat[] = own
    ? [
        { label: "Outstanding", value: register.data ? <MoneyLines values={registerTotals.map((item) => ({ currency: item.currency, value: item.register_outstanding }))} /> : "—", hint: "Approved, not yet paid" },
        { label: "Paid to date", value: register.data ? <MoneyLines values={registerTotals.map((item) => ({ currency: item.currency, value: item.register_settled }))} /> : "—", tone: "success" },
      ]
    : [
        { label: "Outstanding", value: overview.data ? <MoneyLines values={arrearsTotals.map((item) => ({ currency: item.currency, value: item.outstanding }))} /> : "—", hint: "Approved, not yet paid" },
        { label: "Settled to date", value: overview.data ? <MoneyLines values={arrearsTotals.map((item) => ({ currency: item.currency, value: item.settled }))} /> : "—", tone: "success" },
        { label: "Pending approval", value: overview.data ? pendingCount : "—", tone: pendingCount ? "warning" : "neutral", hint: "Waiting for a decision" },
        { label: "Completed", value: overview.data ? arrearsTotals.reduce((sum, item) => sum + item.completed, 0) : "—", hint: "Fully paid" },
      ]

  // ---- toolbar ----
  const toolbarActions: PageShellToolbarAction[] = [
    ...(can("payroll:runs-export") ? [{
      id: "export", label: "Export", icon: <ArrowDownload16Regular />, showFrom: "medium" as const, disabled: !records.length,
      onClick: () => undefined,
      items: [
        { id: "xlsx", label: "Excel", onClick: () => void download("xlsx") },
        { id: "pdf", label: "PDF", onClick: () => void download("pdf") },
        { id: "csv", label: "CSV", onClick: () => void download("csv") },
      ],
    }] : []),
    ...(can("payroll:arrears-generate") ? [
      { id: "generate", label: "Generate salary arrears", icon: <MoneyHand16Regular />, showFrom: "extra-wide" as const, onClick: () => setForm("generate") },
      { id: "batch", label: "Queue generation", icon: <BranchFork16Regular />, menuOnly: true, onClick: () => setForm("batch") },
    ] : []),
    ...(can("payroll:arrears-prepare") ? [
      { id: "correction", label: "Correct a locked earning", icon: <Wrench16Regular />, menuOnly: true, onClick: () => setForm("correction") },
    ] : []),
    ...(can("payroll:arrears-approve") ? [
      { id: "verify-source", label: "Verify source evidence", icon: <DocumentSearch16Regular />, menuOnly: true, onClick: () => setForm("verify-source") },
    ] : []),
    ...(can("payroll:deductions-read") ? [
      { id: "recoveries", label: "Recovery register", icon: <DocumentBulletList20Regular className="size-4" />, menuOnly: true, onClick: () => router.push("/dashboard/payroll/deductions") },
    ] : []),
    ...(can("payroll:config") ? [
      { id: "settings", label: "Arrears settings", icon: <Settings16Regular />, menuOnly: true, onClick: () => router.push("/dashboard/payroll/setup?step=arrears") },
    ] : []),
  ]

  // ---- table ----
  const money = (key: "amount" | "settled" | "outstanding", label: string): Column<Arrears> => ({
    key, label, numeric: true, defaultWidth: 135,
    sortValue: (record) => Number(record[key]),
    render: (record) => <span className="whitespace-nowrap tabular-nums">{formatArrearsAmount(record.currency, record[key])}</span>,
  })
  const columns: Column<Arrears>[] = [
    ...(!own ? [{
      key: "employee_name", label: "Employee", defaultWidth: 190,
      render: (record: Arrears) => (
        <div className="min-w-0 max-w-44" title={`${record.employee_name} · ${record.employee_no}`}>
          <div className="truncate font-medium">{record.employee_name}</div>
          <div className="truncate text-xs font-normal text-muted-foreground">{record.employee_no}</div>
        </div>
      ),
    }] : []),
    {
      key: "component_name", label: "Earning", defaultWidth: 200,
      render: (record) => (
        <div className="min-w-0 max-w-48" title={`${sourceLabel(record.source_module)} · ${record.source_reference}`}>
          <div className={own ? "truncate font-medium" : "truncate"}>{record.component_name}</div>
          <div className="truncate text-xs font-normal text-muted-foreground">{sourceLabel(record.source_module)} · {record.source_reference}</div>
        </div>
      ),
    },
    { key: "original_period", label: "Original period", defaultWidth: 125 },
    { key: "scheduled_period", label: "Starts in", defaultWidth: 105 },
    money("amount", "Arrears"),
    money("settled", "Settled"),
    money("outstanding", "Outstanding"),
    {
      key: "status", label: "Status", defaultWidth: 150, sortValue: arrearsStatusLabel,
      render: (record) => <RecordStatusTag status={record.status} label={arrearsStatusLabel(record)} tone={arrearsStatusTone(record)} />,
    },
    {
      key: "actions", label: "Actions", defaultWidth: 120, sortable: false,
      render: (record) => <RowActions record={record} own={own} busy={busy} decisions={own ? [] : arrearsDecisions(record, can, membershipId)}
        onOpen={() => openRecord(record.id)} onDecide={(action) => void decide(action, record)}
        onDownloadEvidence={() => void downloadEvidence(record)} />,
    },
  ]

  const filtered = Boolean(deferredSearch || sourceModule || approvalStatus)
  const clearFilters = () => { setSearch(""); setSourceModule(""); setApprovalStatus("") }
  const emptyContent = (
    <div className="flex flex-col items-center gap-3 py-8 text-center">
      <p className="text-sm text-muted-foreground">
        {filtered ? "No arrears match your search or filters." : own ? "You have no arrears." : "No arrears recorded yet."}
      </p>
      {filtered ? <Button size="sm" variant="outline" onClick={clearFilters}>Clear search and filters</Button>
        : can("payroll:arrears-prepare") ? <Button size="sm" onClick={() => setForm("manual")}><Add16Regular />New arrears</Button> : null}
    </div>
  )

  const newArrears = can("payroll:arrears-prepare") ? (
    <Button size="sm" className="!min-h-8 max-lg:!min-h-9" onClick={() => setForm("manual")}><Add16Regular aria-hidden="true" />New arrears</Button>
  ) : undefined

  return (
    <PageShell>
      <PageShellHeader
        compact
        withTabs={tabs.length > 0}
        icon={Money20Regular}
        title={own ? "My arrears" : "Arrears & corrections"}
        description={own ? "Back pay owed to you and the payrolls that paid it." : "Back pay owed to employees, statutory corrections and closed-payroll fixes."}
        actions={newArrears}
      />
      {tabs.length ? <PageShellTabs tabs={tabs} active={active} onChange={openTab} ariaLabel="Arrears sections" idPrefix="payroll-arrears" /> : null}

      <PageShellBody flush idPrefix={tabs.length ? "payroll-arrears" : undefined} tabId={active}>
        {active === "register" ? (
          <>
            <div className="flex flex-col gap-3 px-4 py-4 sm:px-6">
              <ProfileStatGrid items={stats} columns={own ? 2 : 4} stackOnPhone />
              {!own ? (
                <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
                  <RecordFilterChips<StatusFilter> ariaLabel="Approval status" value={approvalStatus} onChange={setApprovalStatus}
                    options={STATUS_FILTERS.map((option) => ({
                      ...option,
                      count: option.value === "SUBMITTED" && overview.data ? pendingCount : undefined,
                    }))} />
                </div>
              ) : null}
            </div>
            <PageShellToolbar
              className="border-t"
              search={<Input type="search" className="w-full !max-w-none" value={search} maxLength={100}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search employee, period or reference" aria-label="Search arrears" />}
              filters={
                <PageShellField label="Source">
                  <FluentSelect ariaLabel="Source module" value={sourceModule} onChange={setSourceModule}
                    options={[{ value: "", label: "All sources" }, ...ARREARS_SOURCES.map((source) => ({ value: source, label: sourceLabel(source) }))]} />
                </PageShellField>
              }
              activeFilters={sourceModule ? [{ key: "source", label: `Source: ${sourceLabel(sourceModule)}`, clear: () => setSourceModule("") }] : []}
              onClearFilters={() => setSourceModule("")}
              summary={register.data ? (
                <span className="text-xs whitespace-nowrap text-muted-foreground">
                  {truncated ? `Latest ${LIST_LIMIT} shown` : `${records.length} ${records.length === 1 ? "record" : "records"}`}
                </span>
              ) : null}
              actions={toolbarActions}
              onRefresh={refresh}
              refreshing={register.loading && !!register.data}
            />
            <AttendanceListError>
              {(!row && actionError) || (register.data ? register.error : "") ||
                (truncated ? "More than 500 records match. Search or choose a source to narrow the list." : "")}
            </AttendanceListError>
            {register.error && !register.data ? (
              <div className="px-4 py-4 sm:px-6"><ProfileErrorState message={register.error} onRetry={refresh} /></div>
            ) : (
              <ResizableTable
                {...ATTENDANCE_TABLE_PROPS}
                title={own ? "My arrears" : "Arrears"}
                data={records}
                columns={columns}
                getRowId={(record) => String(record.id)}
                onRowSelect={(_id, record) => { if (record) openRecord(record.id) }}
                itemsPerPage={20}
                loading={register.loading && !register.data}
                storageKey={own ? "payroll-my-arrears" : "payroll-arrears-register"}
                emptyContent={emptyContent}
              />
            )}
          </>
        ) : active === "statutory" ? (
          <PayrollStatutoryCorrections canPrepare={can("payroll:arrears-prepare")} canApprove={can("payroll:arrears-approve")} membershipId={membershipId} />
        ) : active === "balances" ? (
          <ArrearsBalancesPanel canExport={can("payroll:runs-export")} />
        ) : active === "source-corrections" ? (
          <ArrearsSourceCorrectionsPanel />
        ) : (
          <ArrearsGenerationJobsPanel revision={jobsRevision} />
        )}
      </PageShellBody>

      {row ? (
        <ArrearsDetailsDrawer
          row={row}
          own={own}
          can={can}
          membershipId={membershipId}
          busy={busy}
          error={actionError}
          events={events}
          onClose={() => openRecord(null)}
          onDecide={(action, record) => void decide(action, record)}
          onDownloadEvidence={(record) => void downloadEvidence(record)}
          onVerifyEvidence={(record) => void verifyEvidence(record)}
          onScheduleSaved={() => { void register.reload(); void events.reload() }}
        />
      ) : null}
      {form ? (
        <ArrearsFormDrawer mode={form} close={() => setForm(null)} saved={(message) => {
          toast.success(message)
          setForm(null)
          if (form === "batch") bumpJobs()
          refresh()
        }} />
      ) : null}
    </PageShell>
  )
}

function RowActions({ record, own, busy, decisions, onOpen, onDecide, onDownloadEvidence }: {
  record: Arrears
  own: boolean
  busy: boolean
  decisions: Decision[]
  onOpen: () => void
  onDecide: (action: Decision) => void
  onDownloadEvidence: () => void
}) {
  const hasEvidence = !own && !!record.evidence
  const forward = decisions.filter((action) => action === "SUBMIT" || action === "APPROVE")
  const stop = decisions.filter((action) => action === "REJECT" || action === "CANCEL")
  return (
    // Keep clicks here (and in the menu, which React treats as a child) from also opening the row.
    <div className="flex items-center justify-end gap-1" onClick={(event) => event.stopPropagation()}>
      <Button size="sm" variant="outline" className="max-lg:!min-h-9" aria-label={`View ${record.component_name} for ${record.employee_name || "you"}`} onClick={onOpen}>
        <Eye16Regular aria-hidden="true" />View
      </Button>
      {hasEvidence || decisions.length ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground max-lg:size-9 transition hover:bg-muted hover:text-foreground disabled:opacity-40"
            aria-label={`More actions for ${record.component_name}, ${record.employee_name || record.source_reference}`}
            disabled={busy}
          >
            <MoreHorizontal20Regular className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-52">
            {hasEvidence ? (
              <DropdownMenuItem onClick={onDownloadEvidence}>
                <ArrowDownload16Regular className="size-4" />Download evidence
              </DropdownMenuItem>
            ) : null}
            {forward.map((action) => (
              <DropdownMenuItem key={action} onClick={() => onDecide(action)}>
                <CheckmarkCircle16Regular className="size-4" />{DECISION_LABELS[action]}
              </DropdownMenuItem>
            ))}
            {(hasEvidence || forward.length) && stop.length ? <DropdownMenuSeparator /> : null}
            {stop.map((action) => (
              <DropdownMenuItem key={action} variant="destructive" onClick={() => onDecide(action)}>
                {DECISION_LABELS[action]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  )
}
