"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Dropdown, Option, Spinner, Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow } from "@fluentui/react-components";
import { Add20Regular, Target20Regular } from "@fluentui/react-icons";
import { EmployeeKpiProposalDialog } from "./employee-kpi-proposal-dialog";
import primaryButtonStyles from "./kpi-primary-button.module.css";
import { FluentSearchBox } from "@/components/common/fluent-search-box";
import { fluentConfirm } from "@/components/ui/fluent-dialog-service";
import { achievementApi, type Achievement } from "@/lib/achievement-api";
import { kpiApi, type KpiAssignment, type KpiProposal } from "@/lib/kpi-api";
import { readKpiToken } from "@/lib/kpi-session";
import { KpiFeedback, KpiPage, KpiStatusBadge } from "./kpi-page-elements";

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
  return <section className="min-w-0 space-y-3" aria-label={title}>
    {showHeading && <div className="flex items-center gap-2 border-t border-border pt-5">
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      <span className="text-sm tabular-nums text-muted-foreground">{rows.length}</span>
    </div>}
    {rows.length === 0 ? <p className="py-4 text-sm text-muted-foreground">{empty ?? "No KPIs match your filters."}</p> : <div className="max-w-full overflow-x-auto border border-border bg-card">
      <Table aria-label={title} size="small" className="w-full min-w-[680px] text-sm">
        <TableHeader className="bg-muted/30"><TableRow>
          <TableHeaderCell className="px-4 py-3">KPI</TableHeaderCell>
          <TableHeaderCell className="px-4 py-3">Reporting period</TableHeaderCell>
          <TableHeaderCell className="px-4 py-3">Target</TableHeaderCell>
          <TableHeaderCell className="px-4 py-3">Actual</TableHeaderCell>
          <TableHeaderCell className="px-4 py-3">Status</TableHeaderCell>
        </TableRow></TableHeader>
        <TableBody>{rows.map((assignment) => {
          const achievement = achievements.get(assignment.id);
          const unit = assignment.definitionVersion?.measurementUnit;
          const href = `/dashboard/me/kpi/${assignment.id}`;
          return <TableRow
            key={assignment.id}
            tabIndex={0}
            aria-label={`Open ${assignment.definitionVersion?.name ?? "assigned KPI"}`}
            className="cursor-pointer border-b border-border/70 last:border-b-0 hover:bg-primary/[0.05] focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            onClick={() => router.push(href)}
            onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); router.push(href); } }}
          >
            <TableCell className="max-w-64 px-4 py-3 font-semibold text-foreground"><Link href={href} onClick={(event) => event.stopPropagation()} className="break-words no-underline hover:text-primary hover:no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">{assignment.definitionVersion?.name ?? "Assigned KPI"}</Link></TableCell>
            <TableCell className="max-w-72 px-4 py-3"><span className="block break-words font-medium text-foreground">{assignment.period?.label ?? "Reporting period"}</span>{assignment.period?.startDate && assignment.period?.endDate && <span className="mt-1 block text-xs text-muted-foreground">{formatDate(assignment.period.startDate)} – {formatDate(assignment.period.endDate)}</span>}</TableCell>
            <TableCell className="px-4 py-3 font-medium tabular-nums text-foreground">{displayValue(assignment.currentTarget?.target, unit)}</TableCell>
            <TableCell className="px-4 py-3 tabular-nums text-foreground">{displayValue(achievement?.current?.actual, unit)}</TableCell>
            <TableCell className="px-4 py-3"><KpiStatusBadge status={achievement?.current?.status ?? (assignment.status === "active" ? "Not submitted" : assignment.status)} /></TableCell>
          </TableRow>;
        })}</TableBody>
      </Table>
    </div>}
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

  return <KpiPage
    personal
    icon={Target20Regular}
    title="My KPIs"
    description="Your assigned KPIs, results and proposals for each reporting period."
    actions={<Button appearance="primary" className={primaryButtonStyles.button} icon={<Add20Regular />} onClick={() => setProposalOpen(true)}>Propose a KPI</Button>}
  >
    <div className="flex min-w-0 flex-col gap-5" aria-label="My Performance">
      <EmployeeKpiProposalDialog
        key={editingProposal?.id ?? "new"}
        open={proposalOpen}
        proposal={editingProposal}
        onClose={() => { setProposalOpen(false); setEditingProposal(undefined); }}
        onCreated={() => { setProposalError(""); void load(); }}
      />
      {loading && <div className="py-8"><Spinner label="Loading your performance" size="medium" /></div>}
      {error && <KpiFeedback intent="error">{error}</KpiFeedback>}
      {!loading && !error && data && <>
        <div className="flex min-w-0 flex-wrap items-center gap-2 border-b border-border pb-4" aria-label="Filter my KPIs">
          <FluentSearchBox aria-label="Search my KPIs" placeholder="Search KPI or reporting period" value={kpiSearch} onChange={(_, value) => setKpiSearch(value.value)} className="w-full sm:max-w-sm" />
          <Dropdown aria-label="Filter result status" value={{ all: "All statuses", not_submitted: "Not submitted", draft: "Draft", submitted: "Submitted", under_review: "In review", returned: "Returned", approved: "Approved", rejected: "Rejected" }[statusFilter] ?? "All statuses"} selectedOptions={[statusFilter]} onOptionSelect={(_, value) => setStatusFilter(value.optionValue ?? "all")} className="w-full sm:!w-44"><Option value="all">All statuses</Option><Option value="not_submitted">Not submitted</Option><Option value="draft">Draft</Option><Option value="submitted">Submitted</Option><Option value="under_review">In review</Option><Option value="returned">Returned</Option><Option value="approved">Approved</Option><Option value="rejected">Rejected</Option></Dropdown>
          <Dropdown aria-label="Filter reporting period" value={periodFilter === "all" ? "All periods" : periodOptions.find((item) => String(item.id) === periodFilter)?.label ?? "All periods"} selectedOptions={[periodFilter]} onOptionSelect={(_, value) => setPeriodFilter(value.optionValue ?? "all")} className="w-full sm:!w-56"><Option value="all">All periods</Option>{periodOptions.map((item) => <Option key={item.id} value={String(item.id)}>{item.label}</Option>)}</Dropdown>
          {hasKpiFilters && <Button appearance="subtle" onClick={() => { setKpiSearch(""); setStatusFilter("all"); setPeriodFilter("all"); }}>Clear filters</Button>}
          <span className="ml-auto whitespace-nowrap text-xs tabular-nums text-muted-foreground" aria-live="polite">Showing {filteredCurrent.length + filteredUpcoming.length + filteredPrevious.length} of {allAssignments.length}</span>
        </div>
        <AssignmentList title="Current KPIs" showHeading={false} rows={filteredCurrent} achievements={achievements} empty={hasKpiFilters ? "No current KPIs match your filters." : allAssignments.length ? "No KPIs are due in the current reporting period." : "Your manager has not assigned a KPI yet. New assignments will appear here."} />
        {proposals.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-lg font-semibold">Your KPI proposals</h2>
            {proposalError && <KpiFeedback intent="error">{proposalError}</KpiFeedback>}
            <div className="overflow-x-auto border border-border">
              <Table aria-label="Your KPI proposals" size="small" className="min-w-[38rem] w-full">
                <TableHeader><TableRow>
                  <TableHeaderCell>KPI</TableHeaderCell><TableHeaderCell>Reporting period</TableHeaderCell>
                  <TableHeaderCell>Target</TableHeaderCell><TableHeaderCell>Status</TableHeaderCell><TableHeaderCell>Actions</TableHeaderCell>
                </TableRow></TableHeader>
                <TableBody>{proposals.map((proposal) => {
                  const pending = proposal.status === "pending_approval";
                  return <TableRow key={proposal.id}>
                    <TableCell>{proposal.definitionVersion?.name ?? "—"}</TableCell>
                    <TableCell>{proposal.period?.label ?? "—"}</TableCell>
                    <TableCell>{displayValue(proposal.currentTarget?.target, proposal.definitionVersion?.measurementUnit)}</TableCell>
                    <TableCell>
                      <KpiStatusBadge status={pending ? "Awaiting manager approval" : proposal.status === "rejected" ? "Rejected" : "Withdrawn"} />
                      {proposal.rejectionReason && <p className="mt-1 max-w-60 whitespace-pre-wrap break-words text-sm">{proposal.rejectionReason}</p>}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-2">
                        {!proposal.organizationSnapshot?.generation && !proposal.organizationSnapshot?.assignmentProposal && proposal.status !== "withdrawn" && <Button size="small" disabled={withdrawBusy !== null} onClick={() => { setEditingProposal(proposal); setProposalOpen(true); }}>{pending ? "Edit" : "Revise and resubmit"}</Button>}
                        {!proposal.organizationSnapshot?.generation && !proposal.organizationSnapshot?.assignmentProposal && pending && <Button size="small" disabled={withdrawBusy !== null} onClick={() => void withdraw(proposal)}>Withdraw</Button>}
                      </div>
                    </TableCell>
                  </TableRow>;
                })}</TableBody>
              </Table>
            </div>
          </section>
        )}
        {(upcoming.length > 0 || filteredUpcoming.length > 0) && <AssignmentList title="Upcoming KPIs" rows={filteredUpcoming} achievements={achievements} />}
        {(previous.length > 0 || filteredPrevious.length > 0) && <AssignmentList title="Previous KPIs" rows={filteredPrevious} achievements={achievements} />}
      </>}
    </div>
  </KpiPage>;
}
