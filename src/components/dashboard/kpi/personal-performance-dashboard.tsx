"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button as FluentButton, Dropdown, Option } from "@fluentui/react-components"
import { UmojaSpinner as Spinner } from "@/components/ui/umoja-loader"
import { Add16Regular, Target20Regular } from "@fluentui/react-icons";
import { EmployeeKpiProposalDialog } from "./employee-kpi-proposal-dialog";
import { FluentSearchBox } from "@/components/common/fluent-search-box";
import { PageShell, PageShellHeader, PageShellField } from "@/components/dashboard/page-shell";
import { PageShellToolbar, type PageShellActiveFilter } from "@/components/dashboard/page-shell-toolbar";
import { ResizableTable, type Column } from "@/components/ui/resizable-table";
import { Button } from "@/components/ui/button";
import { fluentConfirm } from "@/components/ui/fluent-dialog-service";
import { achievementApi, type Achievement } from "@/lib/achievement-api";
import { kpiApi, type KpiAssignment, type KpiProposal } from "@/lib/kpi-api";
import { readKpiToken } from "@/lib/kpi-session";
import { KpiFeedback, KpiStatusBadge } from "./kpi-page-elements";

type PersonalData = { assignments: (KpiAssignment & Partial<KpiProposal>)[]; achievements: Achievement[] };
const proposalStatuses = ["pending_approval", "rejected", "withdrawn"];

function displayValue(value: unknown, unit?: string | null): string {
  if (value == null || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    if ("value" in record) return displayValue(record.value, unit);
    if ("min" in record && "max" in record) return `${record.min}–${record.max}${unit ? ` ${unit}` : ""}`;
    if ("description" in record) return String(record.description);
    return Object.values(record).map(String).join(" · ");
  }
  return `${String(value)}${unit ? ` ${unit}` : ""}`;
}

function formatDate(value?: string): string {
  if (!value) return "";
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function AssignmentList({ title, rows, achievements, empty, showHeading = true }: {
  title: string; rows: KpiAssignment[]; achievements: Map<number, Achievement>; empty?: string; showHeading?: boolean;
}) {
  const router = useRouter();
  const columns: Column<KpiAssignment>[] = [
    { key: "kpi", label: "KPI", defaultWidth: 260, sortable: true, sortValue: (row) => row.definitionVersion?.name ?? "", render: (row) => <Link href={`/dashboard/me/kpi/${row.id}`} onClick={(event) => event.stopPropagation()} className="font-medium text-foreground hover:text-primary focus-visible:outline-2 focus-visible:outline-primary">{row.definitionVersion?.name ?? "Assigned KPI"}</Link> },
    { key: "period", label: "Reporting period", defaultWidth: 270, sortable: true, sortValue: (row) => row.period?.startDate ?? "", render: (row) => <><span className="block font-medium text-foreground">{row.period?.label ?? "Reporting period"}</span>{row.period?.startDate && row.period?.endDate && <span className="block text-xs text-muted-foreground">{formatDate(row.period.startDate)} – {formatDate(row.period.endDate)}</span>}</> },
    { key: "target", label: "Target", defaultWidth: 135, render: (row) => <span className="tabular-nums">{displayValue(row.currentTarget?.target, row.definitionVersion?.measurementUnit)}</span> },
    { key: "actual", label: "Actual", defaultWidth: 135, render: (row) => <span className="tabular-nums">{displayValue(achievements.get(row.id)?.current?.actual, row.definitionVersion?.measurementUnit)}</span> },
    { key: "status", label: "Status", defaultWidth: 160, render: (row) => <KpiStatusBadge status={achievements.get(row.id)?.current?.status ?? (row.status === "active" ? "Not submitted" : row.status)} /> },
  ];
  return <section className="min-w-0" aria-label={title}>
    {showHeading && <div className="flex items-center gap-2 border-y border-border px-4 py-2.5 sm:px-6">
      <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      <span className="text-xs tabular-nums text-muted-foreground">{rows.length}</span>
    </div>}
    <ResizableTable
      title={title}
      data={rows}
      columns={columns}
      getRowId={(row) => String(row.id)}
      onRowSelect={(_, row) => { if (row) router.push(`/dashboard/me/kpi/${row.id}`); }}
      itemsPerPage={20}
      showExport={false}
      showToolbar={false}
      enableColumnVisibility
      storageKey={`my-kpis-${title.toLowerCase().replaceAll(" ", "-")}`}
      compact modern fluent wrapCells pinFirstColumn
      emptyContent={empty ?? "No KPIs match your filters."}
      frameClassName="rounded-none border-0 shadow-none"
    />
  </section>;
}

export function PersonalPerformanceDashboard() {
  const [proposalOpen, setProposalOpen] = React.useState(false);
  const [editingProposal, setEditingProposal] = React.useState<KpiProposal>();
  const [withdrawBusy, setWithdrawBusy] = React.useState<number | null>(null);
  const [proposalError, setProposalError] = React.useState("");
  const [data, setData] = React.useState<PersonalData | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [kpiSearch, setKpiSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [periodFilter, setPeriodFilter] = React.useState("all");
  const load = React.useCallback(async () => {
    const token = readKpiToken();
    if (!token) { setError("Sign in to view your performance."); setLoading(false); return; }
    setLoading(true);
    try {
      const [assignments, achievements] = await Promise.all([kpiApi.mine(token), achievementApi.mine(token)]);
      setData({ assignments, achievements });
      setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Your performance could not be loaded."); }
    finally { setLoading(false); }
  }, []);
  React.useEffect(() => {
    void load();
    const refresh = () => void load();
    window.addEventListener("focus", refresh);
    window.addEventListener("hrms:refresh-page-data", refresh);
    return () => { window.removeEventListener("focus", refresh); window.removeEventListener("hrms:refresh-page-data", refresh); };
  }, [load]);

  const date = new Date();
  const today = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const allAssignments = data?.assignments ?? [];
  const proposals = allAssignments.filter((row): row is KpiProposal => Boolean(row.proposalRevision) && proposalStatuses.includes(row.status));
  const current = allAssignments.filter((row) => row.status === "active" && (!row.period?.startDate || row.period.startDate <= today) && (!row.period?.endDate || row.period.endDate >= today));
  const upcoming = allAssignments.filter((row) => row.status === "active" && !!row.period?.startDate && row.period.startDate > today);
  const previous = allAssignments.filter((row) => !proposalStatuses.includes(row.status) && (row.status !== "active" || (!!row.period?.endDate && row.period.endDate < today))).sort((a, b) => (b.period?.endDate ?? "").localeCompare(a.period?.endDate ?? ""));
  const achievements = new Map<number, Achievement>(data?.achievements.map((item) => [item.assignmentId, item]) ?? []);
  const periodOptions = [...new Map(allAssignments.filter((row) => row.period).map((row) => [row.period.id, row.period])).values()];
  const searchTerm = kpiSearch.trim().toLocaleLowerCase();
  const matchesKpiFilters = (row: KpiAssignment) => {
    const status = achievements.get(row.id)?.current?.status ?? "not_submitted";
    return (periodFilter === "all" || String(row.periodId) === periodFilter) &&
      (statusFilter === "all" || status === statusFilter) &&
      (!searchTerm || `${row.definitionVersion?.name ?? ""} ${row.period?.label ?? ""}`.toLocaleLowerCase().includes(searchTerm));
  };
  const filteredCurrent = current.filter(matchesKpiFilters);
  const filteredUpcoming = upcoming.filter(matchesKpiFilters);
  const filteredPrevious = previous.filter(matchesKpiFilters);
  const hasKpiFilters = !!searchTerm || statusFilter !== "all" || periodFilter !== "all";
  const assignedCount = current.length + upcoming.length + previous.length;
  const visibleCount = filteredCurrent.length + filteredUpcoming.length + filteredPrevious.length;
  const clearFilters = () => { setKpiSearch(""); setStatusFilter("all"); setPeriodFilter("all"); };
  const activeFilters: PageShellActiveFilter[] = [
    ...(statusFilter === "all" ? [] : [{ key: "status", label: `Status: ${{ not_submitted: "Not submitted", draft: "Draft", submitted: "Submitted", under_review: "In review", returned: "Returned", approved: "Approved", rejected: "Rejected" }[statusFilter] ?? statusFilter}`, clear: () => setStatusFilter("all") }]),
    ...(periodFilter === "all" ? [] : [{ key: "period", label: `Period: ${periodOptions.find((item) => String(item.id) === periodFilter)?.label ?? periodFilter}`, clear: () => setPeriodFilter("all") }]),
  ];

  async function withdraw(proposal: KpiProposal) {
    if (!(await fluentConfirm(`Withdraw the proposal for ${proposal.definitionVersion?.name ?? "this KPI"}?`))) return;
    const token = readKpiToken();
    if (!token) return;
    setProposalError("");
    setWithdrawBusy(proposal.id);
    try {
      await kpiApi.withdrawMyProposal(token, proposal.id, proposal.proposalRevision);
      await load();
    } catch (cause) {
      setProposalError(cause instanceof Error ? cause.message : "Could not withdraw this proposal.");
    } finally {
      setWithdrawBusy(null);
    }
  }

  const proposalColumns: Column<KpiProposal>[] = [
    { key: "name", label: "KPI", defaultWidth: 250, sortable: true, sortValue: (row) => row.definitionVersion?.name ?? "", render: (row) => <span className="font-medium text-foreground">{row.definitionVersion?.name ?? "—"}</span> },
    { key: "period", label: "Reporting period", defaultWidth: 240, render: (row) => row.period?.label ?? "—" },
    { key: "target", label: "Target", defaultWidth: 140, render: (row) => <span className="tabular-nums">{displayValue(row.currentTarget?.target, row.definitionVersion?.measurementUnit)}</span> },
    { key: "status", label: "Status", defaultWidth: 200, render: (row) => <><KpiStatusBadge status={row.status === "pending_approval" ? "Awaiting manager approval" : row.status === "rejected" ? "Rejected" : "Withdrawn"} />{row.rejectionReason && <p className="mt-1 max-w-60 whitespace-pre-wrap break-words text-xs text-muted-foreground">{row.rejectionReason}</p>}</> },
    { key: "actions", label: "Actions", defaultWidth: 205, render: (row) => <div className="flex flex-wrap gap-1.5">
      {!row.organizationSnapshot?.generation && !row.organizationSnapshot?.assignmentProposal && row.status !== "withdrawn" && <FluentButton size="small" disabled={withdrawBusy !== null} onClick={() => { setEditingProposal(row); setProposalOpen(true); }}>{row.status === "pending_approval" ? "Edit" : "Revise and resubmit"}</FluentButton>}
      {!row.organizationSnapshot?.generation && !row.organizationSnapshot?.assignmentProposal && row.status === "pending_approval" && <FluentButton size="small" disabled={withdrawBusy !== null} onClick={() => void withdraw(row)}>Withdraw</FluentButton>}
    </div> },
  ];

  return <PageShell spacing="tight" className="overflow-hidden">
    <PageShellHeader
      title="My KPIs"
      icon={Target20Regular}
      dense
      actions={<Button size="sm" onClick={() => setProposalOpen(true)}><Add16Regular data-icon="inline-start" />Propose a KPI</Button>}
    />
      <EmployeeKpiProposalDialog
        key={editingProposal?.id ?? "new"}
        open={proposalOpen}
        proposal={editingProposal}
        onClose={() => { setProposalOpen(false); setEditingProposal(undefined); }}
        onCreated={() => { setProposalError(""); void load(); }}
      />
      <PageShellToolbar
        search={<FluentSearchBox size="small" aria-label="Search my KPIs" placeholder="Search KPI or reporting period" value={kpiSearch} onChange={(_, value) => setKpiSearch(value.value)} className="w-full !max-w-none" />}
        filters={<>
          <PageShellField label="Result status"><Dropdown aria-label="Filter result status" value={{ all: "All statuses", not_submitted: "Not submitted", draft: "Draft", submitted: "Submitted", under_review: "In review", returned: "Returned", approved: "Approved", rejected: "Rejected" }[statusFilter] ?? "All statuses"} selectedOptions={[statusFilter]} onOptionSelect={(_, value) => setStatusFilter(value.optionValue ?? "all")} className="w-full"><Option value="all">All statuses</Option><Option value="not_submitted">Not submitted</Option><Option value="draft">Draft</Option><Option value="submitted">Submitted</Option><Option value="under_review">In review</Option><Option value="returned">Returned</Option><Option value="approved">Approved</Option><Option value="rejected">Rejected</Option></Dropdown></PageShellField>
          <PageShellField label="Reporting period"><Dropdown aria-label="Filter reporting period" value={periodFilter === "all" ? "All periods" : periodOptions.find((item) => String(item.id) === periodFilter)?.label ?? "All periods"} selectedOptions={[periodFilter]} onOptionSelect={(_, value) => setPeriodFilter(value.optionValue ?? "all")} className="w-full"><Option value="all">All periods</Option>{periodOptions.map((item) => <Option key={item.id} value={String(item.id)}>{item.label}</Option>)}</Dropdown></PageShellField>
        </>}
        activeFilters={activeFilters}
        onClearFilters={clearFilters}
        summary={loading ? "Loading…" : `Showing ${visibleCount} of ${assignedCount}`}
        onRefresh={() => void load()}
        refreshing={loading}
      />
      {loading && <div className="px-4 py-8 sm:px-6"><Spinner label="Loading your performance" size="medium" /></div>}
      {error && <div className="px-4 py-3 sm:px-6"><KpiFeedback intent="error">{error}</KpiFeedback></div>}
      {!loading && !error && data && <>
        <AssignmentList title="Current KPIs" rows={filteredCurrent} achievements={achievements} empty={hasKpiFilters ? "No current KPIs match your filters." : allAssignments.length ? "No KPIs are due in the current reporting period." : "Your manager has not assigned a KPI yet. New assignments will appear here."} />
        {proposals.length > 0 && (
          <section className="min-w-0" aria-label="Your KPI proposals">
            <div className="flex items-center gap-2 border-y border-border px-4 py-2.5 sm:px-6"><h2 className="text-sm font-semibold text-foreground">Your KPI proposals</h2><span className="text-xs tabular-nums text-muted-foreground">{proposals.length}</span></div>
            {proposalError && <div className="px-4 py-2 sm:px-6"><KpiFeedback intent="error">{proposalError}</KpiFeedback></div>}
            <ResizableTable title="Your KPI proposals" data={proposals} columns={proposalColumns} getRowId={(row) => String(row.id)} itemsPerPage={20} showExport={false} showToolbar={false} compact modern fluent wrapCells pinFirstColumn emptyContent="No proposals yet." frameClassName="rounded-none border-0 shadow-none" />
          </section>
        )}
        {(upcoming.length > 0 || filteredUpcoming.length > 0) && <AssignmentList title="Upcoming KPIs" rows={filteredUpcoming} achievements={achievements} />}
        {(previous.length > 0 || filteredPrevious.length > 0) && <AssignmentList title="Previous KPIs" rows={filteredPrevious} achievements={achievements} />}
      </>}
  </PageShell>;
}
