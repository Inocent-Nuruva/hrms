"use client"

import * as React from "react"
import Link from "next/link"
import { Badge, Button, Combobox, Field, Input, Option, Tab, TabList, Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow, Text } from "@fluentui/react-components"
import { Add20Regular, Box20Regular, Search20Regular } from "@fluentui/react-icons"
import { Archive, Package, RotateCcw, TriangleAlert } from "lucide-react"
import { PageShell } from "@/components/dashboard/page-shell"
import { AppDrawer } from "@/components/ui/app-drawer"
import { FluentSelect } from "@/components/ui/fluent-select"
import { UmojaLoader } from "@/components/ui/umoja-loader"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { createEmployeeAsset, listAssetRegister, listEmployees, type AdminRecord } from "@/lib/admin-api"
import { readStoredToken } from "@/components/dashboard/employee-profile/profile-shared"
import { AssetInventorySection } from "@/components/dashboard/asset-inventory-section"

const assetTypes = [
  { value: "laptop", label: "Laptop" },
  { value: "phone", label: "Phone" },
  { value: "sim_card", label: "SIM card" },
  { value: "id_card", label: "ID card" },
  { value: "access_card", label: "Access card" },
  { value: "keys", label: "Keys" },
  { value: "vehicle", label: "Vehicle" },
  { value: "other", label: "Other" },
]
const statusOptions = [
  { value: "", label: "All statuses" },
  { value: "ACTIVE", label: "Issued" },
  { value: "RETURNED", label: "Returned" },
  { value: "MISSING", label: "Missing" },
  { value: "RETIRED", label: "Retired" },
]
const statusStats = [
  { value: "ACTIVE", label: "Issued", Icon: Package },
  { value: "RETURNED", label: "Returned", Icon: RotateCcw },
  { value: "MISSING", label: "Missing", Icon: TriangleAlert },
  { value: "RETIRED", label: "Retired", Icon: Archive },
] as const
const value = (input: unknown) => input == null ? "" : String(input)
const employeeName = (row: AdminRecord) => [value(row.first_name), value(row.last_name)].filter(Boolean).join(" ") || value(row.employee_no)

function AssetErrorIllustration() {
  return <svg viewBox="0 0 176 116" fill="none" className="h-28 w-44 max-w-full text-primary" aria-hidden="true">
    <ellipse cx="88" cy="107" rx="68" ry="8" fill="currentColor" opacity=".10" />
    <rect x="35" y="13" width="106" height="77" rx="7" stroke="currentColor" strokeWidth="2.5" />
    <rect x="42" y="20" width="92" height="63" rx="3" fill="currentColor" opacity=".06" />
    <path d="M29 91h118l-4 10H33l-4-10Z" fill="var(--card)" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
    <path d="M77 96h22" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    <path d="m88 34-20 35a4 4 0 0 0 3.5 6h33a4 4 0 0 0 3.5-6L88 34Z" fill="var(--card)" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
    <path d="M88 48v13M88 67h.01" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    <path d="M145 8v9m9-5-5 7m10 4-8 4" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" opacity=".55" />
  </svg>
}

export function AssetsWorkspace() {
  const [activeTab, setActiveTab] = React.useState<"inventory" | "issued">("inventory")
  const actor = useDashboardActor()
  const canIssue = actor.ready && canPerformPermission(actor.permissionLabels, "employees:update")
  const canCreateInventory = actor.ready && canPerformPermission(actor.companyWidePermissionLabels?.length ? actor.companyWidePermissionLabels : actor.permissionLabels, "employees:update") && canPerformPermission(actor.permissionLabels, "data_scope:company")
  const [rows, setRows] = React.useState<AdminRecord[]>([])
  const [statuses, setStatuses] = React.useState<Record<string, number>>({})
  const [total, setTotal] = React.useState(0)
  const [page, setPage] = React.useState(1)
  const [searchDraft, setSearchDraft] = React.useState("")
  const [search, setSearch] = React.useState("")
  const [status, setStatus] = React.useState("")
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState("")
  const [issueOpen, setIssueOpen] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [employeeSearch, setEmployeeSearch] = React.useState("")
  const [employeeOptions, setEmployeeOptions] = React.useState<AdminRecord[]>([])
  const [employeeLoading, setEmployeeLoading] = React.useState(false)
  const [employeeSearchError, setEmployeeSearchError] = React.useState("")
  const [employeeId, setEmployeeId] = React.useState("")
  const [selectedEmployee, setSelectedEmployee] = React.useState<AdminRecord | null>(null)
  const [assetType, setAssetType] = React.useState("")
  const [label, setLabel] = React.useState("")
  const [identifier, setIdentifier] = React.useState("")
  const [condition, setCondition] = React.useState("")
  const [formError, setFormError] = React.useState("")
  const [refreshKey, setRefreshKey] = React.useState(0)

  React.useEffect(() => {
    const token = readStoredToken()
    if (!actor.ready || !token) return
    let cancelled = false
    void (async () => {
      setLoading(true)
      try {
        const result = await listAssetRegister(token, { page, limit: 20, status, search })
        if (cancelled) return
        setRows(result.rows)
        setTotal(result.total)
        setStatuses(result.statuses)
        setError("")
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "Could not load assets.")
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [actor.ready, page, status, search, refreshKey])

  React.useEffect(() => {
    const query = employeeSearch.trim()
    if (!issueOpen || employeeId || (query.length > 0 && query.length < 2)) return
    let cancelled = false
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      const token = readStoredToken()
      if (!token) {
        if (!cancelled) { setEmployeeSearchError("Sign in again to search employees."); setEmployeeLoading(false) }
        return
      }
      void listEmployees(token, { page: 1, limit: 20, search: query || undefined }, { signal: controller.signal })
        .then((result) => {
          if (cancelled) return
          setEmployeeOptions(result.rows)
          if (result.rows.length === 0) setEmployeeSearchError(query ? "No authorized employees matched that search." : "No employees are available in your authorized scope.")
        })
        .catch((cause) => {
          if (!cancelled) setEmployeeSearchError(cause instanceof Error ? cause.message : "Could not search employees.")
        })
        .finally(() => { if (!cancelled) setEmployeeLoading(false) })
    }, query ? 300 : 0)
    return () => { cancelled = true; window.clearTimeout(timer); controller.abort() }
  }, [employeeSearch, employeeId, issueOpen])

  function closeIssue() {
    if (saving) return
    if (!employeeId && !assetType && !label && !identifier && !condition) { setIssueOpen(false); return }
    void fluentConfirm("Discard the asset registration details?", {
      title: "Discard changes?", confirmLabel: "Discard", cancelLabel: "Keep editing",
    }).then((confirmed) => { if (confirmed) setIssueOpen(false) })
  }

  async function issue() {
    const token = readStoredToken()
    if (!token || !canIssue || saving) return
    if (!employeeId || !assetType || !label.trim()) { setFormError("Select an employee, asset type, and asset name."); return }
    setSaving(true)
    setFormError("")
    try {
      await createEmployeeAsset(token, Number(employeeId), {
        asset_type: assetType,
        asset_label: label.trim(),
        asset_identifier: identifier.trim() || undefined,
        condition_at_issue: condition.trim() || undefined,
      })
      setIssueOpen(false)
      setEmployeeId("")
      setSelectedEmployee(null)
      setEmployeeSearch("")
      setEmployeeOptions([])
      setEmployeeLoading(false)
      setEmployeeSearchError("")
      setAssetType("")
      setLabel("")
      setIdentifier("")
      setCondition("")
      setPage(1)
      setRefreshKey((key) => key + 1)
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : "Could not register the asset.")
    } finally {
      setSaving(false)
    }
  }

  return <PageShell surface="plain">
    <div className="assets-workspace min-w-0 px-4 pb-6 pt-2 sm:px-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="assets-workspace-title text-3xl font-semibold tracking-tight text-primary sm:text-4xl">Assets</h1>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">Register company assets, issue them to employees, and track returns across onboarding and offboarding.</p>
        </div>
      </header>
      <TabList className="mt-5" selectedValue={activeTab} onTabSelect={(_event, data) => setActiveTab(data.value as "inventory" | "issued")} aria-label="Asset workspace sections">
        <Tab value="inventory">Inventory</Tab><Tab value="issued">Issued assets</Tab>
      </TabList>
      {activeTab === "inventory" ? <AssetInventorySection canManage={canIssue} canCreate={canCreateInventory} onIssued={() => { setRefreshKey((key) => key + 1); setActiveTab("issued") }} /> : <div>
      <div className="mt-7 flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold">Issued assets</h2>{canIssue ? <Button appearance="primary" icon={<Add20Regular />} onClick={() => { setEmployeeLoading(true); setIssueOpen(true) }}>Register issued asset</Button> : null}</div>
      <dl className="mt-5 grid grid-cols-2 gap-y-5 border-b border-border pb-7 lg:grid-cols-4">
        {statusStats.map(({ value: stat, label: statLabel, Icon }, index) => <div key={stat} className={`flex min-w-0 items-center gap-3 px-2 sm:px-4 ${index % 2 === 0 ? "border-r border-border" : ""} ${index === 1 ? "lg:border-r lg:border-border" : ""}`}>
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary" aria-hidden="true"><Icon className="size-6" strokeWidth={1.8} /></span>
          <div className="min-w-0">
            <dt className="text-sm text-muted-foreground">{statLabel}</dt>
            <dd className="assets-workspace-stat-value mt-0.5 text-3xl font-semibold tabular-nums leading-none text-primary">{loading ? "—" : statuses[stat] ?? 0}</dd>
          </div>
        </div>)}
      </dl>

      <form className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-stretch" onSubmit={(event) => { event.preventDefault(); setPage(1); setSearch(searchDraft.trim()) }}>
        <Input aria-label="Search assets or employees" className="!min-w-0 !w-full lg:!flex-[2]" size="large" value={searchDraft} onChange={(_event, data) => setSearchDraft(data.value)} contentBefore={<Search20Regular />} placeholder="Name, tag, or employee number" maxLength={100} />
        <FluentSelect ariaLabel="Status" className="lg:flex-1" size="large" value={status} onChange={(next) => { setPage(1); setStatus(next) }} options={statusOptions} />
        <div className="flex gap-2 sm:justify-end">
          <Button appearance="primary" size="large" className="min-w-24 flex-1 sm:flex-none" type="submit">Search</Button>
          <Button appearance="secondary" size="large" className="min-w-24 flex-1 !bg-primary/10 !text-primary hover:!bg-primary/15 sm:flex-none" type="button" onClick={() => { setSearchDraft(""); setSearch(""); setStatus(""); setPage(1) }}>Reset</Button>
        </div>
      </form>

      {error && !loading ? <div role="alert" className="flex min-h-[300px] flex-col items-center justify-center gap-2 py-8 text-center">
        <AssetErrorIllustration />
        <h2 className="assets-workspace-state-title mt-2 text-xl font-semibold text-primary">Unable to load assets</h2>
        <p className="text-sm text-muted-foreground">Please try again.</p>
        <Button appearance="primary" size="large" className="mt-3 min-w-28" onClick={() => setRefreshKey((key) => key + 1)}>Retry</Button>
        <details className="mt-2 max-w-lg text-xs text-muted-foreground"><summary className="cursor-pointer">Error details</summary><p className="mt-1 break-words">{error}</p></details>
      </div> : null}
      {loading ? <UmojaLoader variant="content" label="Loading assets" className="min-h-64" /> : null}
      {!loading && !error && rows.length === 0 ? <div className="flex min-h-[260px] flex-col items-center justify-center gap-2 py-8 text-center">
        <span className="flex size-16 items-center justify-center rounded-full bg-primary/10 text-primary" aria-hidden="true"><Box20Regular className="size-8" /></span>
        <h2 className="assets-workspace-state-title mt-2 text-lg font-semibold text-foreground">No assets found</h2>
        <p className="text-sm text-muted-foreground">No issued assets match these filters.</p>
      </div> : null}
      {!loading && !error && rows.length > 0 ? <div className="mt-6 overflow-x-auto rounded-lg border border-border bg-card">
        <Table aria-label="Issued asset register" size="small">
          <TableHeader><TableRow>
            <TableHeaderCell>Asset</TableHeaderCell><TableHeaderCell>Employee</TableHeaderCell><TableHeaderCell>Tag / serial</TableHeaderCell><TableHeaderCell>Issued</TableHeaderCell><TableHeaderCell>Status</TableHeaderCell><TableHeaderCell>Action</TableHeaderCell>
          </TableRow></TableHeader>
          <TableBody>{rows.map((row) => <TableRow key={value(row.id)}>
            <TableCell><div className="font-medium">{value(row.asset_label)}</div><div className="text-xs text-muted-foreground">{value(row.asset_type).replaceAll("_", " ")} · #{value(row.id)}</div></TableCell>
            <TableCell>{employeeName(row)}<div className="text-xs text-muted-foreground">{value(row.employee_no)}</div></TableCell>
            <TableCell>{value(row.asset_identifier) || "—"}</TableCell>
            <TableCell>{value(row.issued_at)}</TableCell>
            <TableCell><Badge appearance="tint" color={row.status === "ACTIVE" ? "success" : row.status === "MISSING" ? "danger" : "informative"}>{value(row.status)}</Badge></TableCell>
            <TableCell><Link className="text-primary underline-offset-2 hover:underline" href={`/dashboard/employees/profile/${encodeURIComponent(value(row.employee_no))}`}>Employee profile</Link></TableCell>
          </TableRow>)}</TableBody>
        </Table>
      </div> : null}
      {!loading && !error && total > 20 ? <div className="flex items-center justify-end gap-2">
        <Text size={200}>Page {page} of {Math.ceil(total / 20)} · {total} assets</Text>
        <Button disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</Button>
        <Button disabled={page * 20 >= total} onClick={() => setPage((current) => current + 1)}>Next</Button>
      </div> : null}
      <p className="mt-6 border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground sm:text-sm">Asset returns and missing-item decisions are completed in the existing Offboarding workflow. This register reflects those decisions.</p>
      </div>}
    </div>
    <AppDrawer open={issueOpen} onOpenChange={(open) => { setIssueOpen(open); if (!open) setEmployeeLoading(false) }} title="Register issued asset" description="Record an item that has already been handed to an employee. Onboarding handovers are registered automatically." size="sm" busy={saving} dirty={Boolean(employeeId || assetType || label || identifier || condition)} footer={<>
      <Button disabled={saving} onClick={closeIssue}>Cancel</Button>
      <Button appearance="primary" disabled={saving} onClick={() => void issue()}>{saving ? "Registering…" : "Register asset"}</Button>
    </>}>
      <div className="grid gap-4">
        <Field label="Employee" required hint="Select an employee or type a name or employee number. Results are limited to your authorized scope.">
          <Combobox
            aria-label="Employee"
            className="!w-full"
            placeholder="Search employees"
            value={employeeSearch || (selectedEmployee ? `${employeeName(selectedEmployee)} (${value(selectedEmployee.employee_no)})` : "")}
            selectedOptions={employeeId ? [employeeId] : []}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => {
              const query = event.target.value
              setEmployeeSearch(query)
              setEmployeeId("")
              setSelectedEmployee(null)
              setEmployeeOptions([])
              setEmployeeSearchError("")
              setEmployeeLoading(query.trim().length >= 2)
            }}
            onOptionSelect={(_event, data) => {
              const employee = employeeOptions.find((option) => value(option.id) === data.optionValue)
              if (!employee) return
              setEmployeeId(value(employee.id))
              setSelectedEmployee(employee)
              setEmployeeSearch("")
              setEmployeeLoading(false)
              setEmployeeSearchError("")
            }}
            positioning="below"
            listbox={{ style: { maxHeight: 240, overflowY: "auto", zIndex: 100000 } }}
          >
            {employeeOptions.map((employee) => <Option key={value(employee.id)} value={value(employee.id)} text={`${employeeName(employee)} (${value(employee.employee_no)})`}>{employeeName(employee)} ({value(employee.employee_no)})</Option>)}
          </Combobox>
        </Field>
        {employeeLoading ? <Text size={200} role="status">Searching employees…</Text> : employeeSearchError ? <Text size={200} role="alert">{employeeSearchError}</Text> : null}
        <FluentSelect label="Asset type *" value={assetType} onChange={setAssetType} placeholder="Select type" options={assetTypes} />
        <Field label="Asset name" required><Input value={label} onChange={(_event, data) => setLabel(data.value)} maxLength={180} /></Field>
        <Field label="Asset tag or serial number" hint="Optional; must be unique within the company."><Input value={identifier} onChange={(_event, data) => setIdentifier(data.value)} maxLength={120} /></Field>
        <Field label="Condition when issued"><Input value={condition} onChange={(_event, data) => setCondition(data.value)} maxLength={50} /></Field>
        {formError ? <Text role="alert">{formError}</Text> : null}
      </div>
    </AppDrawer>
  </PageShell>
}
