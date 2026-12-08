"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button, Spinner, Tab, TabList } from "@fluentui/react-components";
import { readKpiToken } from "@/lib/kpi-session";
import { scorecardApi, type Scorecard } from "@/lib/scorecard-api";
import { selectVisiblePersonalScorecards } from "@/lib/personal-performance";
import { CalendarLtr20Regular, ClipboardTask20Regular, History20Regular } from "@fluentui/react-icons";
import { SelfServicePage } from "@/components/dashboard/self-service/self-service-page";
import { IconBadge } from "@/components/ui/icon-badge";
import { KpiFeedback } from "@/components/dashboard/kpi/kpi-page-elements";
import { ScorecardCollection } from "@/components/dashboard/kpi/scorecard-collection";
import type { ScorecardCollectionView } from "@/components/dashboard/kpi/scorecard-collection-model";
import styles from "@/components/dashboard/kpi/scorecard-collection.module.css";

export default function MyScorecardsPage() {
  const router = useRouter();
  const [rows, setRows] = React.useState<Scorecard[]>([]);
  const [view, setView] = React.useState<ScorecardCollectionView>("grid");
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
  const grouped = new Map<string, Scorecard[]>();
  history.forEach((row) => {
    const key = `${row.periodId}:${row.period?.label ?? "Period unavailable"}`;
    grouped.set(key, [...(grouped.get(key) ?? []), row]);
  });

  const stats = loading || error ? undefined : [
    { icon: <ClipboardTask20Regular />, label: "Scorecards", value: String(rows.length) },
    { icon: <CalendarLtr20Regular />, label: hasActivePeriod ? "Current period" : "Latest", value: String(currentScorecards.length) },
    { icon: <History20Regular />, label: "History", value: String(history.length) },
  ];

  return <SelfServicePage icon={ClipboardTask20Regular} title="My Scorecards" description="Your published KPI scorecards, current and past." facts={rows.length ? stats : undefined}><div className={`flex min-w-0 flex-col gap-6 ${styles.page}`}>
    {loading && <Spinner size="small" label="Loading your scorecards" />}
    {error && <KpiFeedback intent="error">{error}</KpiFeedback>}
    {!loading && !error && rows.length === 0 && <div className="flex flex-col items-start gap-3 py-8"><IconBadge icon={ClipboardTask20Regular} size="empty" tone="muted" /><h2 className="text-lg font-semibold">No scorecards yet</h2><p className="text-sm text-muted-foreground">Your published scorecards will appear here when they are ready.</p><Button appearance="secondary" onClick={() => router.push("/dashboard/me/kpi")}>View My KPIs</Button></div>}
    {!loading && !error && rows.length > 0 && <>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <h2 className={`font-semibold ${styles.sectionHeading}`}>{currentScorecards.length > 0 ? (hasActivePeriod ? "Current scorecards" : "Latest scorecards") : "My scorecards"} <span className="font-normal text-muted-foreground">({currentScorecards.length || rows.length})</span></h2>
        <TabList size="small" aria-label="Scorecard view" selectedValue={view} onTabSelect={(_, data) => setView(data.value as ScorecardCollectionView)}><Tab value="grid">Grid</Tab><Tab value="list">List</Tab></TabList>
      </div>
      {currentScorecards.length > 0 && <ScorecardCollection scorecards={currentScorecards} view={view} label={hasActivePeriod ? "Current scorecards" : "Latest scorecards"} />}
      {history.length > 0 && <div className="space-y-5 pt-2"><h3 className={`border-b border-border pb-3 font-semibold ${styles.groupHeading}`}>History ({history.length})</h3>{[...grouped].map(([key, periodRows]) => <div key={key} className="space-y-3"><h4 className="break-words text-sm font-medium text-muted-foreground [overflow-wrap:anywhere]">{periodRows[0].period?.label ?? "Period unavailable"}</h4><ScorecardCollection scorecards={periodRows} view={view} label={`${periodRows[0].period?.label ?? "Period"} scorecards`} /></div>)}</div>}
    </>}
  </div></SelfServicePage>;
}
