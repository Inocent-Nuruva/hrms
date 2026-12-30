"use client"
import { kpiIdentifierFromName } from "./kpi-identifier";
import { Badge, Button, Card, Checkbox, Dropdown, Option, Table, TableHeader, TableBody, TableRow, TableHeaderCell, TableCell, Text } from "@fluentui/react-components"
import { UmojaSpinner as Spinner } from "@/components/ui/umoja-loader"
import { KpiFluentInput, KpiFluentSelect, KpiFluentTextarea } from "./kpi-fluent-fields";
import * as React from "react";
import { useRouter } from "next/navigation";
import { KpiFluentButton } from "./kpi-fluent-button";
import { KpiFeedback, KpiPage, KpiStatusBadge } from "./kpi-page-elements";
import { AdditionalEvaluationTasks } from "./evaluation-development";
import { FluentSearchBox } from "@/components/common/fluent-search-box";
import { PageShell, PageShellField, PageShellHeader } from "@/components/dashboard/page-shell";
import { PageShellToolbar, type PageShellActiveFilter } from "@/components/dashboard/page-shell-toolbar";
import { ResizableTable, type Column } from "@/components/ui/resizable-table";
import type { PageStat } from "@/components/ui/page-header";
import { CalendarClock20Regular, ClipboardTextLtr20Regular, PersonStar20Regular } from "@fluentui/react-icons";
import { KpiModeSelector, KpiWizardControls, KpiWizardProgress, type KpiEntryMode } from "./kpi-guided-flow";
import { useDashboardActor } from "@/hooks/use-dashboard-actor";
import { KPI_PERMISSIONS, kpiCan, mayHoldKpiPermission } from "@/lib/kpi-permissions";
import { evaluationApi, type Evaluation, type EvaluationCycle, type EvaluationTemplate } from "@/lib/evaluation-api";
import { kpiApi, type KpiPeriod } from "@/lib/kpi-api";
import { listCurrentCompanyUsers, listEmployees, type AdminRecord } from "@/lib/admin-api";
import { scorecardApi, type Scorecard } from "@/lib/scorecard-api";
import { evaluationsEnabled, readKpiToken } from "@/lib/kpi-session";
import { KpiSearchSelect, type KpiChoice } from "./kpi-search-select";
import { scorecardEmployeeNames } from "./scorecard-subject-names";
import { kpiEmployeeLabel } from "./kpi-employee-label";

const input = "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900";
const button = "rounded-md bg-[var(--primary)] px-4 py-2 text-sm font-medium text-white disabled:opacity-50";
function message(error: unknown) { return error instanceof Error ? error.message : "Request failed"; }
function personName(row: AdminRecord): string {
  const first = String(row.first_name ?? row.firstName ?? "").trim();
  const last = String(row.last_name ?? row.lastName ?? "").trim();
  return [first, last].filter(Boolean).join(" ") || String(row.full_name ?? row.name ?? row.email ?? `#${row.id}`);
}
function employeeChoices(rows: AdminRecord[]): KpiChoice[] {
  return rows.map((row) => ({ id: Number(row.id), label: kpiEmployeeLabel(row) })).filter((row) => Number.isInteger(row.id) && row.id > 0);
}
function useEvaluationAccess() {
  const actor = useDashboardActor();
  return { actor, token: readKpiToken(), canHr: kpiCan(actor.permissionLabels, KPI_PERMISSIONS.administer) && actor.scope === "company", canManager: kpiCan(actor.permissionLabels, KPI_PERMISSIONS.evaluationManagerReview) };
}
function Frame({ children, title, description, personal = false, icon, stats }: { children: React.ReactNode; title: string; description: string; personal?: boolean; icon?: React.ComponentType<{ className?: string }>; stats?: PageStat[] }) {
  return <KpiPage personal={personal} title={title} description={description} icon={icon} stats={stats}>
    <div className="flex min-w-0 flex-col gap-5">{children}</div>
  </KpiPage>;
}
export function EvaluationList({ personal = false }: { personal?: boolean }) {
  const router = useRouter();
  const { actor, token, canHr } = useEvaluationAccess();
  const [rows, setRows] = React.useState<Evaluation[]>([]), [stats, setStats] = React.useState<{ total: number; finalized: number; pendingSelf: number; pendingManager: number; pendingHr: number; activeCycles: number; overdue: number; ratingDistribution: Record<string, number>; compositeRatingDistribution?: Record<string, number>; completionPercent: number } | null>(null), [loading, setLoading] = React.useState(true), [error, setError] = React.useState("");
  const [employeeNames, setEmployeeNames] = React.useState<Record<number, string>>({});
  const [cycleNames, setCycleNames] = React.useState<Record<number, string>>({});
  const [personalSearch, setPersonalSearch] = React.useState("");
  const [personalStatus, setPersonalStatus] = React.useState("all");
  const load = React.useCallback(async () => {
    if (!actor.ready || !token || !evaluationsEnabled) return;
    setLoading(true);
    setError("");
    try {
      const [items, dashboardSummary] = await Promise.all([
        personal ? evaluationApi.mine(token) : evaluationApi.list(token),
        personal ? Promise.resolve(null) : evaluationApi.dashboard(token),
      ]);
      const summary = dashboardSummary ?? {
        total: items.length,
        finalized: items.filter((item) => item.status === "finalized").length,
        pendingSelf: items.filter((item) => ["self_draft", "self_returned"].includes(item.status)).length,
        pendingManager: items.filter((item) => ["self_submitted", "manager_draft"].includes(item.status)).length,
        pendingHr: items.filter((item) => ["manager_submitted", "hr_reviewed", "approved"].includes(item.status)).length,
        activeCycles: 0,
        overdue: items.filter((item) => item.deadlineInfo?.overdue).length,
        ratingDistribution: {},
        completionPercent: items.length ? Math.round(items.filter((item) => item.status === "finalized").length / items.length * 100) : 0,
      };
      const cycleRepresentatives = [...new Map(items.filter((item) => !item.cycle?.name).map((item) => [item.cycleId, item])).values()];
      const [names, cycleDetails] = await Promise.all([
        personal ? Promise.resolve({}) : scorecardEmployeeNames(token, items.map((item) => item.employeeId)),
        Promise.allSettled(cycleRepresentatives.map((item) => evaluationApi.get(token, item.id))),
      ]);
      const resolvedCycleNames = Object.fromEntries(cycleDetails.flatMap((result, index) =>
        result.status === "fulfilled" && result.value.cycle?.name
          ? [[cycleRepresentatives[index].cycleId, result.value.cycle.name]]
          : []));
      setRows(items);
      setStats(summary);
      setEmployeeNames(names);
      setCycleNames(resolvedCycleNames);
    } catch (cause: unknown) {
      setError(message(cause));
    } finally {
      setLoading(false);
    }
  }, [actor.ready, token, personal]);
  React.useEffect(() => {
    void load();
    window.addEventListener("hrms:refresh-page-data", load);
    return () => window.removeEventListener("hrms:refresh-page-data", load);
  }, [load]);
  if (!evaluationsEnabled) return <p className="p-6">Performance reviews are unavailable right now.</p>;
  const overview: [string, number][] = stats ? [["Employee reviews", stats.total], ["Waiting for employees", stats.pendingSelf], ["Waiting for managers", stats.pendingManager], ["Finished", stats.finalized]] : [];
  if (personal) {
    const term = personalSearch.trim().toLocaleLowerCase();
    const visibleRows = rows.filter((row) =>
      (personalStatus === "all" || row.status === personalStatus) &&
      (!term || `#${row.id} ${row.cycle?.name ?? cycleNames[row.cycleId] ?? `Period #${row.cycleId}`} ${row.status}`.toLocaleLowerCase().includes(term)),
    );
    const statuses = [...new Set(rows.map((row) => row.status))].sort();
    const activeFilters: PageShellActiveFilter[] = personalStatus === "all" ? [] : [{ key: "status", label: `Stage: ${personalStatus.replaceAll("_", " ")}`, clear: () => setPersonalStatus("all") }];
    const columns: Column<Evaluation>[] = [
      { key: "review", label: "Review", defaultWidth: 110, sortable: true, sortValue: (row) => row.id, render: (row) => <span className="font-medium text-foreground">#{row.id}</span> },
      { key: "period", label: "Review period", defaultWidth: 280, sortable: true, sortValue: (row) => row.cycle?.name ?? cycleNames[row.cycleId] ?? "", render: (row) => <span className="font-medium text-foreground">{row.cycle?.name ?? cycleNames[row.cycleId] ?? `Period #${row.cycleId}`}</span> },
      { key: "stage", label: "Stage", defaultWidth: 170, render: (row) => <KpiStatusBadge status={row.status} /> },
      { key: "response", label: "Your response", defaultWidth: 180, render: (row) => row.ackStatus === "acknowledged" ? "Confirmed" : row.ackStatus === "disputed" ? "Raised a concern" : "No response yet" },
      { key: "action", label: "Action", defaultWidth: 130, render: (row) => <Button type="button" size="small" appearance="subtle" onClick={() => router.push(`/dashboard/me/evaluations/${row.id}`)}>Open review</Button> },
    ];
    return <PageShell spacing="tight" className="overflow-hidden">
      <PageShellHeader title="My Evaluations" icon={PersonStar20Regular} dense />
      <PageShellToolbar
        search={<FluentSearchBox size="small" aria-label="Search my evaluations" placeholder="Search review or period" value={personalSearch} onChange={(_, data) => setPersonalSearch(data.value)} className="w-full !max-w-none" />}
        filters={<PageShellField label="Stage"><Dropdown aria-label="Filter evaluation stage" value={personalStatus === "all" ? "All stages" : personalStatus.replaceAll("_", " ")} selectedOptions={[personalStatus]} onOptionSelect={(_, data) => setPersonalStatus(data.optionValue ?? "all")} className="w-full"><Option value="all">All stages</Option>{statuses.map((status) => <Option key={status} value={status}>{status.replaceAll("_", " ")}</Option>)}</Dropdown></PageShellField>}
        activeFilters={activeFilters}
        onClearFilters={() => setPersonalStatus("all")}
        summary={loading ? "Loading…" : `Showing ${visibleRows.length} of ${rows.length}`}
        onRefresh={() => void load()}
        refreshing={loading}
      />
      {stats && rows.length > 0 && <dl aria-label="Review overview" className="grid grid-cols-2 border-b border-border sm:grid-cols-4">{overview.map(([label, value], index) => <div key={label} className={`min-w-0 px-4 py-3 sm:px-6 ${index > 0 ? "sm:border-l sm:border-border" : ""}`}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5 text-xl font-semibold tabular-nums text-foreground">{value}</dd></div>)}</dl>}
      <AdditionalEvaluationTasks />
      {loading && <div className="px-4 py-8 sm:px-6"><Spinner size="small" label="Loading performance reviews" /></div>}
      {error && <div className="px-4 py-3 sm:px-6"><KpiFeedback intent="error">{error}</KpiFeedback></div>}
      {!loading && !error && <ResizableTable
        title="My evaluations"
        data={visibleRows}
        columns={columns}
        getRowId={(row) => String(row.id)}
        onRowSelect={(_, row) => { if (row) router.push(`/dashboard/me/evaluations/${row.id}`); }}
        itemsPerPage={20}
        showExport={false}
        showToolbar={false}
        enableColumnVisibility
        storageKey="my-evaluations"
        compact modern fluent wrapCells pinFirstColumn
        emptyContent={rows.length ? "No evaluations match your search or filters." : "Your reviews will appear here when you are added to a review period."}
        frameClassName="rounded-none border-0 shadow-none"
      />}
    </PageShell>;
  }
  return <Frame personal={personal} icon={PersonStar20Regular} title={personal ? "My performance reviews" : "Performance reviews"} description={personal ? "See your review progress and complete any step waiting for you." : "See employee reviews and open any that need your attention."} stats={!personal && stats ? overview.map(([label, value]) => ({ label, value })) : undefined}>
    {loading && <div className="py-4"><Spinner size="small" label="Loading performance reviews" /></div>}{error && <KpiFeedback intent="error">{error}</KpiFeedback>}
    {stats && (stats.total > 0 || (!personal && stats.activeCycles > 0)) && <section aria-label="Review overview" className="space-y-3">
      {personal && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{overview.map(([label, value]) => <Card key={label} appearance="outline" className="space-y-1 rounded-lg p-4"><Text as="p" size={200} className="text-muted-foreground">{label}</Text><Text as="p" size={500} weight="semibold">{value}</Text></Card>)}</div>}
      <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">{!personal && <span>Review periods in progress: <strong className="text-foreground">{stats.activeCycles}</strong></span>}<span>Waiting for HR: <strong className="text-foreground">{stats.pendingHr}</strong></span><span>Past due: <strong className="text-foreground">{stats.overdue}</strong></span><span>Finished: <strong className="text-foreground">{stats.completionPercent}%</strong></span></p>
    </section>}
    {canHr && stats && Object.keys(stats.ratingDistribution).length > 0 && <Card appearance="outline" className="space-y-2 rounded-lg p-4"><Text as="h2" size={300} weight="semibold">Final KPI ratings</Text><div className="flex flex-wrap gap-2">{Object.entries(stats.ratingDistribution).map(([rating, count]) => <Badge key={rating} appearance="tint" color="brand">{rating}: {count}</Badge>)}</div></Card>}
    {canHr && stats?.compositeRatingDistribution && Object.keys(stats.compositeRatingDistribution).length > 0 && <Card appearance="outline" className="space-y-2 rounded-lg p-4"><Text as="h2" size={300} weight="semibold">Final appraisal ratings</Text><div className="flex flex-wrap gap-2">{Object.entries(stats.compositeRatingDistribution).map(([rating, count]) => <Badge key={rating} appearance="tint" color="brand">{rating} · {count}</Badge>)}</div></Card>}
    {!loading && !error && !rows.length && <div className="rounded-lg border border-border bg-card p-6 text-center"><h2 className="font-semibold">No performance reviews yet</h2><p className="mt-1 text-sm text-muted-foreground">{personal ? "Your reviews will appear here when you are added to a review period." : "Set up a review period and add employees. Their reviews will appear here."}</p>{canHr && !personal && <Button type="button" onClick={() => router.push("/dashboard/kpi/evaluation-cycles")} appearance="primary" className="mt-4">Set up a review period</Button>}</div>}
    {!loading && !error && rows.length > 0 && <Card appearance="outline" className="overflow-hidden rounded-xl p-0 shadow-sm"><div className="overflow-x-auto"><Table aria-label="Performance reviews" size="small" className="w-full text-left text-sm"><TableHeader><TableRow><TableHeaderCell className="p-3">Review</TableHeaderCell><TableHeaderCell className="p-3">Employee</TableHeaderCell><TableHeaderCell className="p-3">Review period</TableHeaderCell><TableHeaderCell className="p-3">Stage</TableHeaderCell><TableHeaderCell className="p-3">Employee response</TableHeaderCell><TableHeaderCell className="p-3">Action</TableHeaderCell></TableRow></TableHeader><TableBody>{rows.map((row) => <TableRow key={row.id}><TableCell className="p-3">#{row.id}</TableCell><TableCell className="p-3">{personal ? "You" : employeeNames[row.employeeId] ?? `Employee #${row.employeeId}`}</TableCell><TableCell className="p-3">{row.cycle?.name ?? cycleNames[row.cycleId] ?? `Period #${row.cycleId}`}</TableCell><TableCell className="p-3"><KpiStatusBadge status={row.status} /></TableCell><TableCell className="p-3">{row.ackStatus === "acknowledged" ? "Confirmed" : row.ackStatus === "disputed" ? "Raised a concern" : "No response yet"}</TableCell><TableCell className="p-3"><Button type="button" appearance="subtle" onClick={() => router.push(`${personal ? "/dashboard/me/evaluations" : "/dashboard/kpi/evaluations"}/${row.id}`)}>Open review</Button></TableCell></TableRow>)}</TableBody></Table></div></Card>}
  </Frame>;
}
export function EvaluationTemplates() {
  const { actor, token, canHr } = useEvaluationAccess();
  const [rows, setRows] = React.useState<EvaluationTemplate[]>([]), [code, setCode] = React.useState(""), [name, setName] = React.useState(""), [competencies, setCompetencies] = React.useState("Job knowledge\nQuality of work\nCommunication\nTeamwork\nProblem solving\nAccountability"), [scale, setScale] = React.useState("1:Below Expectations\n2:Needs Improvement\n3:Meets Expectations\n4:Exceeds Expectations\n5:Outstanding"), [requireHr, setRequireHr] = React.useState(false), [busy, setBusy] = React.useState(false), [error, setError] = React.useState(""), [notice, setNotice] = React.useState("");
  const [enableComposite, setEnableComposite] = React.useState(false);
  const [kpiWeight, setKpiWeight] = React.useState("60");
  const [bands, setBands] = React.useState("0:60:Unsatisfactory\n60:70:Needs Improvement\n70:80:Meets Expectations\n80:90:Exceeds Expectations\n90:100:Outstanding");
  const load = React.useCallback(async () => { if (token && canHr) setRows(await evaluationApi.templates(token)); }, [token, canHr]);
  React.useEffect(() => { if (actor.ready) void load().catch((e: unknown) => setError(message(e))); }, [actor.ready, load]);
  async function run(task: () => Promise<unknown>, success: string) { setBusy(true); setError(""); try { await task(); await load(); setNotice(success); } catch (e) { setError(message(e)); } finally { setBusy(false); } }
  function config() {
    const criteria = competencies.split("\n").map((line, index) => {
      const [label, weight] = line.split("|");
      return { code: `COMP_${index + 1}`, name: label.trim(), ...(weight?.trim() ? { weight: Number(weight) } : {}) };
    }).filter((criterion) => criterion.name);
    return { name, competencies: criteria, scale: scale.split("\n").map((s) => {
      const [value, ...rest] = s.split(":");
      return { value: Number(value), label: rest.join(":").trim() };
    }), requireHrReview: requireHr, ...(enableComposite ? {
      sectionWeights: { kpi: Number(kpiWeight), competency: 100 - Number(kpiWeight) },
      compositeRatingBands: bands.split("\n").filter((line) => line.trim()).map((line) => {
        const [from, to, ...label] = line.split(":");
        return { from: Number(from), to: Number(to), label: label.join(":").trim() };
      }),
    } : {}) };
  }
  if (!evaluationsEnabled || !canHr) return <p className="p-6">HR appraisal template access required.</p>;
  return <Frame icon={ClipboardTextLtr20Regular} title="Review criteria" description="Choose what employees will be rated on and how scores are described."><p className="text-sm text-muted-foreground">A template is a reusable set of skills and rating labels. Once published, create a new version to make changes. KPI scores and skills ratings stay separate until a policy combines them.</p>{error && <KpiFeedback intent="error">{error}</KpiFeedback>}{notice && <KpiFeedback intent="success">{notice}</KpiFeedback>}
    <form className="grid gap-3 rounded-lg border p-4 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void run(() => evaluationApi.createTemplate(token, { code, ...config() }), "Template draft created"); }}><label>Identifier<KpiFluentInput className={input} required value={code} onChange={(e) => setCode(e.target.value)} /></label><label>Name<KpiFluentInput className={input} required value={name} onChange={(e) => { if (!code || code === kpiIdentifierFromName(name)) setCode(kpiIdentifierFromName(e.target.value)); setName(e.target.value) }} /></label><label>Competencies (one per line, optionally name | weight %)<KpiFluentTextarea className={input} rows={6} value={competencies} onChange={(e) => setCompetencies(e.target.value)} /></label><label>Scale (value:label per line)<KpiFluentTextarea className={input} rows={6} value={scale} onChange={(e) => setScale(e.target.value)} /></label><Checkbox label="Require HR review" checked={requireHr} onChange={(_, data) => setRequireHr(data.checked === true)} /><Checkbox label="Calculate a composite appraisal" checked={enableComposite} onChange={(_, data) => setEnableComposite(data.checked === true)} />{enableComposite && <><label>KPI weight (%)<KpiFluentInput className={input} type="number" min="0" max="100" step="0.01" value={kpiWeight} onChange={(e) => setKpiWeight(e.target.value)} /></label><label>Composite rating bands (from:to:label)<KpiFluentTextarea className={input} rows={5} value={bands} onChange={(e) => setBands(e.target.value)} /></label></>}<div><KpiFluentButton className={button} disabled={busy}>Create template draft</KpiFluentButton></div></form>
    <div className="space-y-3">{rows.map((row) => <div key={row.id} className="rounded-lg border p-4"><b>{row.code}</b>{row.versions.map((v) => <div key={v.id} className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm"><span>{v.name} · version {v.version} · {v.publishedAt ? "Published" : "Draft"}</span><div className="flex gap-3">{!v.publishedAt && <KpiFluentButton className="text-primary underline" disabled={busy} onClick={() => void run(() => evaluationApi.publishTemplate(token, v.id), "Template published")}>Publish</KpiFluentButton>}<KpiFluentButton className="text-primary underline" disabled={busy} onClick={() => void run(() => evaluationApi.reviseTemplate(token, row.id, config()), "New template version created")}>New version from form</KpiFluentButton></div></div>)}</div>)}{!rows.length && <p className="text-muted-foreground">No appraisal templates yet.</p>}</div>
  </Frame>;
}
export function EvaluationCycles() {
  const { actor, token, canHr } = useEvaluationAccess();
  const [rows, setRows] = React.useState<EvaluationCycle[]>([]), [templates, setTemplates] = React.useState<EvaluationTemplate[]>([]), [periods, setPeriods] = React.useState<KpiPeriod[]>([]), [scorecards, setScorecards] = React.useState<Scorecard[]>([]), [code, setCode] = React.useState(""), [name, setName] = React.useState(""), [frequency, setFrequency] = React.useState("monthly"), [periodId, setPeriodId] = React.useState(""), [templateVersionId, setTemplateVersionId] = React.useState(""), [startDate, setStartDate] = React.useState(""), [endDate, setEndDate] = React.useState(""), [selfDeadline, setSelfDeadline] = React.useState(""), [managerDeadline, setManagerDeadline] = React.useState(""), [hrDeadline, setHrDeadline] = React.useState(""), [ackDeadline, setAckDeadline] = React.useState(""), [hrReviewerId, setHrReviewerId] = React.useState(""), [selectedCycle, setSelectedCycle] = React.useState(""), [employeeId, setEmployeeId] = React.useState(""), [managerId, setManagerId] = React.useState(""), [scorecardId, setScorecardId] = React.useState(""), [busy, setBusy] = React.useState(false), [error, setError] = React.useState(""), [notice, setNotice] = React.useState("");
  const [entryMode, setEntryMode] = React.useState<KpiEntryMode>("choose"), [wizardStep, setWizardStep] = React.useState(0);
  const [policyCycleId, setPolicyCycleId] = React.useState(""), [policyMode, setPolicyMode] = React.useState<"soft" | "hard">("soft"), [policyReason, setPolicyReason] = React.useState("");
  const cycleFormRef = React.useRef<HTMLFormElement>(null);
  const cycleSteps = [
    { title: "Cycle information", description: "Name the cycle and choose its reporting frequency." },
    { title: "Period and template", description: "Use an existing KPI period and published evaluation template." },
    { title: "Review stages", description: "Set optional soft deadlines and an authorized HR reviewer." },
    { title: "Review", description: "Confirm dates and template before creating a draft." },
  ];
  const loadEmployeeChoices = React.useCallback(async (search: string): Promise<KpiChoice[]> => {
    const result = await listEmployees(token, { limit: 100, search: search || undefined });
    return employeeChoices(result.rows);
  }, [token]);
  const loadReviewerChoices = React.useCallback(async (search: string): Promise<KpiChoice[]> => {
    const result = await listCurrentCompanyUsers(token, { limit: 100, search: search || undefined });
    return result.rows.filter((row) => mayHoldKpiPermission(row, KPI_PERMISSIONS.evaluationHrReview)).map((row) => ({
      id: Number(row.company_user_id),
      label: personName(row),
    })).filter((row) => Number.isInteger(row.id) && row.id > 0);
  }, [token]);
  function advanceCycle() { if (wizardStep === 0 && (!code.trim() || !name.trim())) { setError("Enter a cycle identifier and name."); return } if (wizardStep === 1 && (!periodId || !templateVersionId)) { setError("Select a period and published template."); return } if (wizardStep === 2 && (!startDate || !endDate || endDate < startDate)) { setError("Check the cycle start and end dates."); return } setError(""); setWizardStep((step) => step + 1) }
  const load = React.useCallback(async () => { if (!token || !canHr) return; const [cycles, templateRows, periodRows, cardRows] = await Promise.all([evaluationApi.cycles(token), evaluationApi.templates(token), kpiApi.periods(token), scorecardApi.list(token)]); setRows(cycles); setTemplates(templateRows); setPeriods(periodRows); setScorecards(cardRows); }, [token, canHr]);
  React.useEffect(() => { if (actor.ready) void load().catch((e: unknown) => setError(message(e))); }, [actor.ready, load]);
  async function run(task: () => Promise<unknown>, success: string) { if (busy) return false; setBusy(true); setError(""); try { await task(); await load(); setNotice(success); return true; } catch (e) { setError(message(e)); return false; } finally { setBusy(false); } }
  if (!evaluationsEnabled || !canHr) return <p className="p-6">HR evaluation cycle access required.</p>;
  return <Frame icon={CalendarClock20Regular} title="Review periods" description="Choose when reviews happen and which employees take part."><p className="text-sm text-muted-foreground">Each review period uses a KPI reporting period and published review criteria. The employee&apos;s current manager is assigned to review them.</p>{error && <KpiFeedback intent="error">{error}</KpiFeedback>}{notice && <KpiFeedback intent="success">{notice}</KpiFeedback>}
    {entryMode === "choose" && <KpiModeSelector title="Evaluation Cycle" description="Configure the reporting period, published template and optional soft deadlines step by step." onSelect={setEntryMode} blockedReason={!periods.length ? "Create a reporting period before starting an evaluation cycle." : !templates.some((row) => row.versions.some((version) => !!version.publishedAt)) ? "Publish an appraisal template before starting an evaluation cycle." : undefined} resolveHref={!periods.length ? "/dashboard/kpi/periods" : "/dashboard/kpi/evaluation-templates"} owner="HR" />}
    {entryMode === "guided" && <KpiWizardProgress steps={cycleSteps} step={wizardStep} />}
    {entryMode !== "choose" && <form ref={cycleFormRef} className="grid gap-3 rounded-lg border p-4 md:grid-cols-3" onSubmit={(e) => { e.preventDefault(); void run(() => evaluationApi.createCycle(token, { code, name, frequency, periodId: Number(periodId), templateVersionId: Number(templateVersionId), startDate, endDate, ...(selfDeadline ? { selfDeadline } : {}), ...(managerDeadline ? { managerDeadline } : {}), ...(hrDeadline ? { hrDeadline } : {}), ...(ackDeadline ? { ackDeadline } : {}), ...(hrReviewerId ? { hrReviewerCompanyUserId: Number(hrReviewerId) } : {}) }), "Cycle draft created").then((success) => { if (success) { setEntryMode("choose"); setWizardStep(0); setCode(""); setName(""); } }); }}><label hidden={entryMode === "guided" && wizardStep !== 0}>Identifier<KpiFluentInput className={input} required value={code} onChange={(e) => setCode(e.target.value)} /></label><label hidden={entryMode === "guided" && wizardStep !== 0}>Name<KpiFluentInput className={input} required value={name} onChange={(e) => { if (!code || code === kpiIdentifierFromName(name)) setCode(kpiIdentifierFromName(e.target.value)); setName(e.target.value) }} /></label><label hidden={entryMode === "guided" && wizardStep !== 0}>Frequency<KpiFluentSelect className={input} value={frequency} onChange={(e) => setFrequency(e.target.value)}>{["monthly", "quarterly", "semiannual", "annual"].map((x) => <option key={x}>{x}</option>)}</KpiFluentSelect></label><label hidden={entryMode === "guided" && wizardStep !== 1}>Reporting period<KpiFluentSelect className={input} required value={periodId} onChange={(e) => { setPeriodId(e.target.value); const p = periods.find((x) => x.id === Number(e.target.value)); if (p) { setStartDate(p.startDate); setEndDate(p.endDate); setFrequency(p.frequency); } }}><option value="">Select period</option>{periods.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</KpiFluentSelect></label><label hidden={entryMode === "guided" && wizardStep !== 1}>Published template<KpiFluentSelect className={input} required value={templateVersionId} onChange={(e) => setTemplateVersionId(e.target.value)}><option value="">Select template</option>{templates.flatMap((t) => t.versions.filter((v) => v.publishedAt).map((v) => <option key={v.id} value={v.id}>{v.name} v{v.version}</option>))}</KpiFluentSelect></label><label hidden={entryMode === "guided" && wizardStep !== 2}>Start<KpiFluentInput className={input} type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} /></label><label hidden={entryMode === "guided" && wizardStep !== 2}>End<KpiFluentInput className={input} type="date" required value={endDate} onChange={(e) => setEndDate(e.target.value)} /></label><label hidden={entryMode === "guided" && wizardStep !== 2}>Employee deadline<KpiFluentInput className={input} type="date" value={selfDeadline} onChange={(e) => setSelfDeadline(e.target.value)} /></label><label hidden={entryMode === "guided" && wizardStep !== 2}>Manager deadline<KpiFluentInput className={input} type="date" value={managerDeadline} onChange={(e) => setManagerDeadline(e.target.value)} /></label><label hidden={entryMode === "guided" && wizardStep !== 2}>HR review deadline<KpiFluentInput className={input} type="date" value={hrDeadline} onChange={(e) => setHrDeadline(e.target.value)} /></label><label hidden={entryMode === "guided" && wizardStep !== 2}>Acknowledgement deadline<KpiFluentInput className={input} type="date" value={ackDeadline} onChange={(e) => setAckDeadline(e.target.value)} /></label><div hidden={entryMode === "guided" && wizardStep !== 2}><KpiSearchSelect label="HR reviewer (optional)" value={hrReviewerId} onChange={setHrReviewerId} load={loadReviewerChoices} emptyLabel="Use cycle creator" /></div><p hidden={entryMode === "guided" && wizardStep !== 2} className="text-sm text-muted-foreground md:col-span-3">Deadlines are soft by default. Late actions are recorded; hard cutoffs require an approved organization policy.</p>{entryMode === "guided" && wizardStep === 3 && <div className="md:col-span-3 rounded-lg border p-4 text-sm" aria-label="Cycle review"><p><b>{name}</b> · {code} · {frequency}</p><p>Period #{periodId} · template version #{templateVersionId}</p><p>{startDate} to {endDate} · soft deadlines</p><p>Participants are enrolled after the cycle is opened.</p></div>}<div>{entryMode === "manual" && <KpiFluentButton className={button} disabled={busy}>Create cycle</KpiFluentButton>}</div></form>}{entryMode === "guided" && <KpiWizardControls steps={cycleSteps} step={wizardStep} busy={busy} error={error} onBack={() => setWizardStep((step) => step - 1)} onNext={advanceCycle} onCancel={() => setEntryMode("choose")} onFinish={() => cycleFormRef.current?.requestSubmit()} finishLabel="Create cycle draft" confirmFinish />}
    <div className="space-y-2">{rows.map((row) => <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 text-sm"><span><b>{row.name}</b> · {row.frequency} · {row.startDate} to {row.endDate} · {row.status} · {row.deadlinePolicy?.mode ?? "soft"} deadlines</span><div className="flex gap-3">{row.status === "draft" && <KpiFluentButton className="text-primary underline" disabled={busy} onClick={() => void run(() => evaluationApi.cycleAction(token, row.id, "open"), "Cycle opened")}>Open cycle</KpiFluentButton>}{row.status === "open" && <KpiFluentButton className="text-primary underline" disabled={busy} onClick={() => void run(() => evaluationApi.cycleAction(token, row.id, "in-progress"), "Cycle in progress")}>Start cycle</KpiFluentButton>}{row.status === "in_progress" && <KpiFluentButton className="text-primary underline" disabled={busy} onClick={() => void run(() => evaluationApi.cycleAction(token, row.id, "review"), "Cycle in review")}>Review stage</KpiFluentButton>}{["open", "in_progress", "review"].includes(row.status) && <KpiFluentButton className="text-primary underline" disabled={busy} onClick={() => void run(() => evaluationApi.cycleAction(token, row.id, "close"), "Cycle closed")}>Close</KpiFluentButton>}</div></div>)}{!rows.length && <p className="text-muted-foreground">No evaluation cycles yet.</p>}</div>
    <form className="grid gap-3 rounded-lg border p-4 md:grid-cols-3" onSubmit={(e) => { e.preventDefault(); void run(() => evaluationApi.setDeadlinePolicy(token, Number(policyCycleId), policyMode, policyReason), "Deadline policy saved").then((success) => { if (success) setPolicyReason(""); }); }}><h2 className="md:col-span-3 font-semibold">Draft cycle deadline policy</h2><p className="md:col-span-3 text-sm text-muted-foreground">Hard deadlines require an approved organization policy already recorded by an authorized administrator. The server will reject a hard cutoff without it.</p><label>Draft cycle<KpiFluentSelect className={input} required value={policyCycleId} onChange={(e) => setPolicyCycleId(e.target.value)}><option value="">Select cycle</option>{rows.filter((row) => row.status === "draft").map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</KpiFluentSelect></label><label>Mode<KpiFluentSelect className={input} value={policyMode} onChange={(e) => setPolicyMode(e.target.value as "soft" | "hard")}><option value="soft">Soft: record late actions</option><option value="hard">Hard: enforce approved cutoff</option></KpiFluentSelect></label><label>Reason<KpiFluentInput className={input} required maxLength={1000} value={policyReason} onChange={(e) => setPolicyReason(e.target.value)} /></label><div className="md:col-span-3"><KpiFluentButton className={button} disabled={busy || !policyCycleId || !policyReason.trim()}>Save deadline policy</KpiFluentButton></div></form>
    <form className="grid gap-3 rounded-lg border p-4 md:grid-cols-4" onSubmit={(e) => { e.preventDefault(); void run(() => evaluationApi.enroll(token, Number(selectedCycle), Number(employeeId), Number(managerId), Number(scorecardId)), "Employee enrolled"); }}><h2 className="md:col-span-4 font-semibold">Assign an employee</h2><label>Open cycle<KpiFluentSelect className={input} required value={selectedCycle} onChange={(e) => { setSelectedCycle(e.target.value); setScorecardId(""); }}><option value="">Select</option>{rows.filter((x) => ["open", "in_progress"].includes(x.status)).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</KpiFluentSelect></label><KpiSearchSelect label="Employee" value={employeeId} onChange={(value) => { setEmployeeId(value); setScorecardId(""); }} load={loadEmployeeChoices} required /><KpiSearchSelect label="Current manager" value={managerId} onChange={setManagerId} load={loadEmployeeChoices} required /><label>Published personal scorecard<KpiFluentSelect className={input} required value={scorecardId} disabled={!selectedCycle || !employeeId} onChange={(e) => setScorecardId(e.target.value)}><option value="">Select scorecard</option>{scorecards.filter((card) => card.subjectType === "employee" && card.subjectId === Number(employeeId) && card.periodId === rows.find((cycle) => cycle.id === Number(selectedCycle))?.periodId && ["published", "active"].includes(card.status)).map((card) => <option key={card.id} value={card.id}>{card.currentVersion.name} · {card.code}</option>)}</KpiFluentSelect></label><KpiFluentButton className={button} disabled={busy || !selectedCycle || !employeeId || !managerId || !scorecardId}>Assign evaluation</KpiFluentButton></form>
  </Frame>;
}
