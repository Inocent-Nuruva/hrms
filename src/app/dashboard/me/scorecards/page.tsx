"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button, Dropdown, Option, Tab, TabList } from "@fluentui/react-components"
import { UmojaSpinner as Spinner } from "@/components/ui/umoja-loader"
import { readKpiToken } from "@/lib/kpi-session";
import { scorecardApi, type Scorecard } from "@/lib/scorecard-api";
import { selectVisiblePersonalScorecards } from "@/lib/personal-performance";
import { ClipboardTask20Regular, Grid20Regular, TableSimple20Regular } from "@fluentui/react-icons";
import { PageShell, PageShellField, PageShellHeader } from "@/components/dashboard/page-shell";
import { PageShellToolbar, type PageShellActiveFilter } from "@/components/dashboard/page-shell-toolbar";
import { FluentSearchBox } from "@/components/common/fluent-search-box";
import { IconBadge } from "@/components/ui/icon-badge";
import { KpiFeedback } from "@/components/dashboard/kpi/kpi-page-elements";
import { ScorecardCollection } from "@/components/dashboard/kpi/scorecard-collection";
import { scorecardDisplay, type ScorecardCollectionView } from "@/components/dashboard/kpi/scorecard-collection-model";

export default function MyScorecardsPage() {
  const router = useRouter();
  const [rows, setRows] = React.useState<Scorecard[]>([]);
  const [view, setView] = React.useState<ScorecardCollectionView>("grid");
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const load = React.useCallback(async () => {
    const token = readKpiToken();
    if (!token) { setError("Sign in to view your scorecards."); setLoading(false); return; }
    setLoading(true);
    try { setRows(await scorecardApi.mine(token)); setError(""); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load your scorecards."); }
    finally { setLoading(false); }
  }, []);
  React.useEffect(() => {
    void load();
    const refresh = () => void load();
    window.addEventListener("hrms:refresh-page-data", refresh);
    window.addEventListener("focus", refresh);
    return () => { window.removeEventListener("hrms:refresh-page-data", refresh); window.removeEventListener("focus", refresh); };
  }, [load]);

  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const currentScorecards = selectVisiblePersonalScorecards(rows, today);
  const hasActivePeriod = currentScorecards.some((row) => !!row.period?.startDate && !!row.period?.endDate && row.period.startDate <= today && today <= row.period.endDate);
  const currentIds = new Set(currentScorecards.map((row) => row.id));
  const history = rows.filter((row) => !currentIds.has(row.id)).sort((a, b) =>
    (b.period?.endDate ?? "").localeCompare(a.period?.endDate ?? "") ||
    (b.currentVersion?.publishedAt ?? "").localeCompare(a.currentVersion?.publishedAt ?? "") || b.id - a.id,
  );
  const searchTerm = search.trim().toLocaleLowerCase();
  const matches = (row: Scorecard) => {
    const display = scorecardDisplay(row);
    return (statusFilter === "all" || display.status === statusFilter) &&
      (!searchTerm || `${display.name} ${row.code} ${row.period?.label ?? ""}`.toLocaleLowerCase().includes(searchTerm));
  };
  const visibleCurrent = currentScorecards.filter(matches);
  const visibleHistory = history.filter(matches);
  const grouped = new Map<string, Scorecard[]>();
  visibleHistory.forEach((row) => {
    const key = `${row.periodId}:${row.period?.label ?? "Period unavailable"}`;
    grouped.set(key, [...(grouped.get(key) ?? []), row]);
  });

  const statuses = [...new Set(rows.map((row) => scorecardDisplay(row).status))].sort();
  const activeFilters: PageShellActiveFilter[] = statusFilter === "all" ? [] : [{
    key: "status", label: `Status: ${statusFilter.replaceAll("_", " ")}`, clear: () => setStatusFilter("all"),
  }];
  const visibleCount = visibleCurrent.length + visibleHistory.length;

  return <PageShell spacing="tight" className="overflow-hidden">
    <PageShellHeader title="My Scorecards" icon={ClipboardTask20Regular} dense />
    <PageShellToolbar
      search={<FluentSearchBox size="small" aria-label="Search my scorecards" placeholder="Search scorecard or reporting period" value={search} onChange={(_, data) => setSearch(data.value)} className="w-full !max-w-none" />}
      view={<TabList size="small" aria-label="Scorecard view" selectedValue={view} onTabSelect={(_, data) => setView(data.value as ScorecardCollectionView)}><Tab icon={<Grid20Regular />} value="grid">Cards</Tab><Tab icon={<TableSimple20Regular />} value="list">Table</Tab></TabList>}
      filters={<PageShellField label="Status"><Dropdown aria-label="Filter scorecard status" value={statusFilter === "all" ? "All statuses" : statusFilter.replaceAll("_", " ")} selectedOptions={[statusFilter]} onOptionSelect={(_, data) => setStatusFilter(data.optionValue ?? "all")} className="w-full"><Option value="all">All statuses</Option>{statuses.map((status) => <Option key={status} value={status}>{status.replaceAll("_", " ")}</Option>)}</Dropdown></PageShellField>}
      activeFilters={activeFilters}
      onClearFilters={() => setStatusFilter("all")}
      summary={loading ? "Loading…" : `Showing ${visibleCount} of ${rows.length}`}
      onRefresh={() => void load()}
      refreshing={loading}
    />
    {loading && <div className="px-4 py-8 sm:px-6"><Spinner size="small" label="Loading your scorecards" /></div>}
    {error && <div className="px-4 py-3 sm:px-6"><KpiFeedback intent="error">{error}</KpiFeedback></div>}
    {!loading && !error && rows.length === 0 && <div className="flex flex-col items-start gap-3 px-4 py-8 sm:px-6"><IconBadge icon={ClipboardTask20Regular} size="empty" tone="muted" /><h2 className="text-base font-semibold">No scorecards yet</h2><p className="text-sm text-muted-foreground">Your published scorecards will appear here when they are ready.</p><Button appearance="secondary" onClick={() => router.push("/dashboard/me/kpi")}>View My KPIs</Button></div>}
    {!loading && !error && rows.length > 0 && visibleCount === 0 && <p className="px-4 py-8 text-sm text-muted-foreground sm:px-6">No scorecards match your search or filters.</p>}
    {!loading && !error && rows.length > 0 && <>
      {visibleCurrent.length > 0 && <section className="min-w-0"><div className="flex items-center gap-2 border-b border-border px-4 py-2.5 sm:px-6"><h2 className="text-sm font-semibold">{hasActivePeriod ? "Current scorecards" : "Latest scorecards"}</h2><span className="text-xs tabular-nums text-muted-foreground">{visibleCurrent.length}</span></div><div className={view === "grid" ? "px-4 py-4 sm:px-6" : ""}><ScorecardCollection scorecards={visibleCurrent} view={view} label={hasActivePeriod ? "Current scorecards" : "Latest scorecards"} /></div></section>}
      {visibleHistory.length > 0 && <section className="min-w-0"><div className="flex items-center gap-2 border-y border-border px-4 py-2.5 sm:px-6"><h2 className="text-sm font-semibold">History</h2><span className="text-xs tabular-nums text-muted-foreground">{visibleHistory.length}</span></div>{[...grouped].map(([key, periodRows]) => <div key={key} className="min-w-0"><h3 className="break-words border-b border-border/60 px-4 py-2 text-xs font-medium text-muted-foreground sm:px-6">{periodRows[0].period?.label ?? "Period unavailable"}</h3><div className={view === "grid" ? "px-4 py-4 sm:px-6" : ""}><ScorecardCollection scorecards={periodRows} view={view} label={`${periodRows[0].period?.label ?? "Period"} scorecards`} /></div></div>)}</section>}
    </>}
  </PageShell>;
}
