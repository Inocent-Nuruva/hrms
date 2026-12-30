"use client";

import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  Badge,
  Button,
  Card,
  Divider,
  Field,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Text,
  tokens,
} from "@fluentui/react-components";
import * as React from "react";
import { KpiLinkedDailyActivities } from "./kpi-linked-daily-activities";
import { useRouter } from "next/navigation";
import { useDashboardActor } from "@/hooks/use-dashboard-actor";
import { achievementApi, type Achievement, type AchievementActivity } from "@/lib/achievement-api";
import { kpiApi, type KpiAssignment } from "@/lib/kpi-api";
import { achievementsEnabled, readKpiToken } from "@/lib/kpi-session";
import { fluentConfirm } from "@/components/ui/fluent-dialog-service";
import { AppDrawer } from "@/components/ui/app-drawer";
import { IconBadge } from "@/components/ui/icon-badge";
import { SelfServicePage } from "@/components/dashboard/self-service/self-service-page";
import { KpiFluentInput, KpiFluentTextarea } from "./kpi-fluent-fields";
import { KpiFeedback, KpiStatusBadge } from "./kpi-page-elements";
import styles from "./achievement-workspace.module.css";
import { Add20Regular, ArrowSwap20Regular, ArrowUpload20Regular, Attach20Regular, CalendarLtr20Regular, Delete20Regular, Document20Regular, DocumentBulletList20Regular, Edit20Regular, Target20Regular } from "@fluentui/react-icons";

type AchievementFlowStep = "mode" | "quick" | "activities";
type ActivityForm = {
  activityDate: string;
  title: string;
  details: string;
  measurableResult: string;
  comments: string;
};
function localToday() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function defaultActivityDate(period?: KpiAssignment["period"]) {
  const today = localToday();
  const start = period?.startDate?.slice(0, 10) ?? today;
  const end = period?.endDate?.slice(0, 10) ?? today;
  return today < start ? start : today > end ? end : today;
}
function emptyActivity(): ActivityForm {
  return {
  activityDate: "",
  title: "",
  details: "",
  measurableResult: "",
  comments: "",
  };
}

function format(value: unknown) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") {
    const row = value as Record<string, unknown>;
    if ("completed" in row && "eligible" in row) {
      const completed = Number(row.completed);
      const eligible = Number(row.eligible);
      return `${completed} completed / ${eligible} eligible`;
    }
    return Object.entries(row).map(([key, item]) => `${key}: ${String(item)}`).join(" · ");
  }
  return String(value);
}
function formatActivityResult(value: unknown, unit?: string | null) {
  const formatted = format(value);
  if (!unit || value === null || value === undefined || value === "") return formatted;
  if (typeof value === "object" && value && "completed" in value && "eligible" in value) return formatted;
  return `${formatted} ${unit}`;
}
function formatTarget(target: Record<string, unknown> | null, unit?: string | null) {
  if (!target) return "Not set";
  const entries = Object.entries(target);
  if (entries.length === 1 && entries[0][0] === "value") {
    return `${String(entries[0][1])}${unit ? ` ${unit}` : ""}`;
  }
  return entries.map(([key, value]) => `${key}: ${String(value)}`).join(" · ");
}
function isNumericValue(value: unknown): value is number | string {
  return typeof value === "number" && Number.isFinite(value) ||
    typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value));
}
function displayPeriodDate(value?: string | null) {
  if (!value) return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? `${Number(match[3])} ${months[month - 1]} ${match[1]}` : value;
}
function displayDateTime(value: string) {
  return new Date(value).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}
function friendlyStatus(status: string) {
  return status.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());
}
function ActivityProgressBadge({ status }: { status: string }) {
  return status === "draft" ? <Badge appearance="outline" color="success">Saved</Badge> : <KpiStatusBadge status={status} />;
}
function parseActual(type: string, raw: string): unknown {
  if (!raw.trim()) return undefined;
  if (["numeric", "percentage", "currency", "duration"].includes(type)) {
    const n = Number(raw);
    if (!Number.isFinite(n)) throw new Error("Enter a finite numeric actual");
    return n;
  }
  if (type === "binary") {
    if (!["true", "false"].includes(raw.toLowerCase())) throw new Error("Enter true or false");
    return raw.toLowerCase() === "true";
  }
  if (type === "milestone") {
    if (!["true", "false"].includes(raw.toLowerCase())) throw new Error("Enter true or false for completion");
    return { completed: raw.toLowerCase() === "true" };
  }
  return raw.trim();
}
function initialActual(value: unknown) {
  if (value === null || value === undefined) return "";
  if (typeof value === "object" && value && "completed" in value) return String(value.completed);
  return String(value);
}
function parseActivityResult(raw: string, measurementType: string): unknown {
  if (!raw.trim()) return undefined;
  if (measurementType === "percentage" && raw.includes("/")) {
    const [completedText, eligibleText, ...extra] = raw.split("/");
    const completed = Number(completedText.trim());
    const eligible = Number(eligibleText?.trim());
    if (extra.length || !Number.isFinite(completed) || !Number.isFinite(eligible) || eligible <= 0 || completed < 0 || completed > eligible) {
      throw new Error("Enter completed/eligible quantities, for example 18/20");
    }
    return { completed, eligible };
  }
  const numeric = Number(raw);
  return Number.isFinite(numeric) ? numeric : raw.trim();
}
function activityResultInput(value: unknown) {
  if (value === null || value === undefined) return "";
  if (typeof value === "object" && "completed" in value && "eligible" in value) {
    const result = value as Record<string, unknown>;
    return `${String(result.completed)}/${String(result.eligible)}`;
  }
  return String(value);
}
function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("Unable to read file"));
    reader.readAsDataURL(file);
  });
}

export function EmployeeAchievement({ assignmentId, startAction }: { assignmentId: number; startAction?: "add-activity" | "record-achievement" }) {
  const router = useRouter();
  const actor = useDashboardActor();
  const token = readKpiToken();
  const [assignment, setAssignment] = React.useState<KpiAssignment | null>(null);
  const [availableAssignments, setAvailableAssignments] = React.useState<KpiAssignment[]>([]);
  const [switcherOpen, setSwitcherOpen] = React.useState(false);
  const [record, setRecord] = React.useState<Achievement | null>(null);
  const [actual, setActual] = React.useState("");
  const [activityPreview, setActivityPreview] = React.useState<Awaited<ReturnType<typeof kpiApi.activityResultPreview>> | null>(null);
  const [previewLoading, setPreviewLoading] = React.useState(false);
  const [previewError, setPreviewError] = React.useState("");
  const [comments, setComments] = React.useState("");
  const [modePickerOpen, setModePickerOpen] = React.useState(false);
  const [flowStep, setFlowStep] = React.useState<AchievementFlowStep>("mode");
  const [activityOpen, setActivityOpen] = React.useState(false);
  const [selectedActivityId, setSelectedActivityId] = React.useState<number | null>(null);
  const [editingActivity, setEditingActivity] = React.useState<AchievementActivity | null>(null);
  const [activityForm, setActivityForm] = React.useState<ActivityForm>(emptyActivity);
  const [activityEvidenceFile, setActivityEvidenceFile] = React.useState<File | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [activityFormError, setActivityFormError] = React.useState("");
  const [notice, setNotice] = React.useState("");
  const [trainingProgress, setTrainingProgress] = React.useState<Awaited<ReturnType<typeof achievementApi.verifiedTraining>>>(null);
  const loadSequence = React.useRef(0);
  const initialFlowStarted = React.useRef(false);

  const load = React.useCallback(async () => {
    if (!token || !achievementsEnabled) return;
    const sequence = ++loadSequence.current;
    setLoading(true);
    setAssignment(null);
    setTrainingProgress(null);
    setRecord(null);
    setSelectedActivityId(null);
    setActivityOpen(false);
    setModePickerOpen(false);
    try {
      const [assignments, records] = await Promise.all([kpiApi.mine(token), achievementApi.mine(token)]);
      const item = assignments.find((row) => row.id === assignmentId);
      if (!item) throw new Error("This KPI is not directly assigned to you");
      if (sequence !== loadSequence.current) return;
      setAssignment(item);
      setAvailableAssignments(assignments);
      const found = records.find((row) => row.assignmentId === assignmentId) ?? null;
      setRecord(found);
      setActual(initialActual(found?.current?.actual));
      setComments(found?.current?.comments ?? "");
      setError("");
      const source = item.organizationSnapshot?.generation;
      if (source?.trainingProgramCode || source?.operationalSource) {
        const loadProgress = source.operationalSource ? achievementApi.verifiedOperational : achievementApi.verifiedTraining;
        void loadProgress(token, item.id).then((progress) => {
          if (sequence === loadSequence.current) setTrainingProgress(progress);
        }).catch((cause: Error) => {
          if (sequence === loadSequence.current) setError(cause.message);
        });
      }
    } catch (e) {
      if (sequence === loadSequence.current) setError(e instanceof Error ? e.message : "Unable to load achievement");
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
    }
  }, [token, assignmentId]);
  React.useEffect(() => {
    if (actor.ready) void load();
  }, [actor.ready, load]);
  React.useEffect(() => {
    if (loading || !assignment || !startAction || initialFlowStarted.current) return;
    initialFlowStarted.current = true;
    if (assignment.status !== "active" || !assignment.currentTarget || (record && record.current.status !== "draft")) return;
    if (startAction === "record-achievement") {
      setFlowStep("mode");
      setModePickerOpen(true);
      return;
    }
    setEditingActivity(null);
    setActivityForm({ ...emptyActivity(), activityDate: defaultActivityDate(assignment.period) });
    setActivityEvidenceFile(null);
    setActivityFormError("");
    setActivityOpen(true);
  }, [loading, assignment, record, startAction]);

  const draft = !record || record.current?.status === "draft";
  const blockedAchievement = !assignment ? undefined : assignment.status !== "active"
    ? "This KPI assignment is inactive."
    : !assignment.currentTarget
      ? "An authorized manager must configure the assignment target before achievement submission."
      : undefined;
  const canEditDraft = draft && !blockedAchievement;
  const measurementType = assignment?.definitionVersion?.measurementType ?? "numeric";
  const activities = record?.current?.activities ?? [];
  React.useEffect(() => {
    if (!modePickerOpen || !assignment || !["sum", "ratio"].includes(assignment.definitionVersion?.activityAggregation ?? "manual")) return;
    let active = true;
    setActivityPreview(null); setPreviewLoading(true); setPreviewError("");
    void kpiApi.activityResultPreview(token, assignmentId).then((result) => { if (active) setActivityPreview(result); }).catch((error: unknown) => { if (active) setPreviewError(error instanceof Error ? error.message : "Could not load approved activities."); }).finally(() => { if (active) setPreviewLoading(false); });
    return () => { active = false; };
  }, [modePickerOpen, assignment, assignmentId, token]);
  const previousRevisions = record?.revisions.filter((revision) => revision.id !== record.current.id) ?? [];
  const selectedActivity = activities.find((activity) => activity.id === selectedActivityId) ?? null;
  const hasFinalResult = record?.current.actual !== null && record?.current.actual !== undefined;
  const targetValue = assignment?.currentTarget?.target?.value;
  const actualValue = record?.current.actual;
  const simpleTarget = isNumericValue(targetValue);

  function openActivityForm() {
    setEditingActivity(null);
    setActivityForm({ ...emptyActivity(), activityDate: defaultActivityDate(assignment?.period) });
    setActivityEvidenceFile(null);
    setActivityFormError("");
    setModePickerOpen(false);
    setActivityOpen(true);
  }

  async function action(task: () => Promise<Achievement>, message: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await task();
      ++loadSequence.current;
      setRecord(result);
      setActual(initialActual(result.current.actual));
      setComments(result.current.comments ?? "");
      setNotice(message);
      window.dispatchEvent(new Event("hrms:refresh-page-data"));
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed");
      return false;
    } finally {
      setBusy(false);
    }
  }
  function enteredActual() {
    return parseActual(measurementType, actual);
  }
  async function saveActivity() {
    if (!assignment) return;
    setActivityFormError("");
    if (!activityForm.title.trim() || !activityForm.details.trim()) {
      setActivityFormError("Add an activity title and work performed before saving.");
      return;
    }
    let measurableResult: unknown;
    try {
      measurableResult = parseActivityResult(activityForm.measurableResult, measurementType);
    } catch (e) {
      setActivityFormError(e instanceof Error ? e.message : "Check the measurable result");
      return;
    }
    const periodStart = assignment.period?.startDate?.slice(0, 10) ?? "";
    const periodEnd = assignment.period?.endDate?.slice(0, 10) ?? "";
    if (!activityForm.activityDate || activityForm.activityDate < periodStart || activityForm.activityDate > periodEnd) {
      setActivityFormError("Choose a date within the assigned reporting period.");
      return;
    }
    if (activityEvidenceFile && activityEvidenceFile.size > 10 * 1024 * 1024) {
      setActivityFormError("Evidence must be 10 MB or smaller.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    let savedActivityForRetry: AchievementActivity | null = null;
    try {
      let current = record;
      if (!current) current = await achievementApi.create(token, assignmentId);
      const priorActivityIds = new Set(record?.current.activities?.map((activity) => activity.id) ?? []);
      const payload = {
        activityDate: activityForm.activityDate,
        title: activityForm.title,
        details: activityForm.details,
        measurableResult,
        comments: activityForm.comments,
      };
      const result = editingActivity
        ? achievementApi.updateActivity(token, current.id, editingActivity.id, { ...payload, rowVersion: editingActivity.rowVersion })
        : achievementApi.addActivity(token, current.id, payload);
      const saved = await result;
      let latest = saved;
      setRecord(saved);
      if (activityEvidenceFile) {
        savedActivityForRetry = saved.current.activities?.find((activity) => activity.id === editingActivity?.id)
          ?? saved.current.activities?.find((activity) => !priorActivityIds.has(activity.id) && activity.activityDate === payload.activityDate && activity.title === payload.title)
          ?? null;
        if (!savedActivityForRetry) throw new Error("Activity saved, but its evidence could not be attached. Reload and attach it from the activity list.");
        setEditingActivity(savedActivityForRetry);
        latest = await achievementApi.uploadActivityEvidence(token, saved.id, savedActivityForRetry.id, savedActivityForRetry.rowVersion, {
          fileName: activityEvidenceFile.name,
          fileSize: activityEvidenceFile.size,
          mimeType: activityEvidenceFile.type,
          fileString: await fileToBase64(activityEvidenceFile),
        });
      }
      ++loadSequence.current;
      setRecord(latest);
      setActual(initialActual(latest.current.actual));
      setComments(latest.current.comments ?? "");
      setNotice(editingActivity ? "Activity updated" : "Activity recorded");
      setActivityEvidenceFile(null);
      setEditingActivity(null);
      setActivityOpen(false);
      if (modePickerOpen) setFlowStep("activities");
      window.dispatchEvent(new Event("hrms:refresh-page-data"));
    } catch (e) {
      if (savedActivityForRetry) setEditingActivity(savedActivityForRetry);
      const message = e instanceof Error ? e.message : "Unable to save activity";
      setError(message);
      setActivityFormError(message);
    } finally {
      setBusy(false);
    }
  }
  async function removeActivity(activity: AchievementActivity) {
    if (!record) return false;
    const confirmed = await fluentConfirm(`Remove “${activity.title}” from this draft? Its evidence will also be removed unless another revision retains a reference.`, {
      title: "Remove activity",
      confirmLabel: "Remove activity",
    });
    if (!confirmed) return false;
    return action(() => achievementApi.removeActivity(token, record.id, activity.id, activity.rowVersion), "Activity removed");
  }
  async function uploadActivityFile(activity: AchievementActivity, file?: File) {
    if (!record || !file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError("Evidence must be 10 MB or smaller.");
      return;
    }
    await action(async () => achievementApi.uploadActivityEvidence(token, record.id, activity.id, activity.rowVersion, {
      fileName: file.name,
      fileSize: file.size,
      mimeType: file.type,
      fileString: await fileToBase64(file),
    }), "Activity evidence uploaded");
  }
  async function submitAchievement() {
    if (!assignment) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const submittedActual = enteredActual();
      if (submittedActual === undefined || actual.trim() === "") {
        throw new Error("Enter the final actual achievement before requesting review.");
      }
      const draft = record
        ? await achievementApi.update(token, record.id, record.current.rowVersion, submittedActual, comments)
        : await achievementApi.create(token, assignmentId, submittedActual, comments);
      const submitted = await achievementApi.submit(token, draft.id, draft.current.rowVersion);
      ++loadSequence.current;
      setRecord(submitted);
      setActual(initialActual(submitted.current.actual));
      setComments(submitted.current.comments ?? "");
      setModePickerOpen(false);
      setNotice("Achievement submitted to your manager for review");
      window.dispatchEvent(new Event("hrms:refresh-page-data"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to submit the achievement");
    } finally {
      setBusy(false);
    }
  }

  if (!achievementsEnabled) return <p className="p-6">Achievement submissions are disabled in this environment.</p>;

  return (
    <SelfServicePage
      icon={Target20Regular}
      title={loading ? "Loading KPI…" : assignment?.definitionVersion?.name ?? "KPI achievement"}
      description={assignment?.definitionVersion?.description ? <span className="block max-w-3xl break-words">{assignment.definitionVersion.description}</span> : undefined}
      badges={assignment ? <KpiStatusBadge status={assignment.status} /> : undefined}
      back={{ href: "/dashboard/me/kpi", label: "My KPIs" }}
      actions={<Button type="button" appearance="secondary" icon={<ArrowSwap20Regular />} disabled={loading} onClick={() => setSwitcherOpen(true)}>Switch KPI</Button>}
    >
    <div className="flex min-w-0 flex-col gap-4">
      {!loading && assignment && <>
        {assignment.status === "active" && (assignment.acknowledgedAt
          ? <p className="text-sm">Acknowledged on {displayDateTime(assignment.acknowledgedAt)}</p>
          : <Button className="self-start" disabled={busy} onClick={() => {
            setBusy(true);
            setError("");
            void kpiApi.acknowledgeAssignment(token, assignment.id).then(({ acknowledgedAt }) => {
              setAssignment((current) => current ? { ...current, acknowledgedAt } : current);
            }).catch((cause: Error) => setError(cause.message)).finally(() => setBusy(false));
          }}>Acknowledge assignment</Button>)}
        <section aria-label="KPI performance summary" className="grid min-w-0 gap-2 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="flex min-w-0 flex-col justify-between rounded-xl bg-primary p-4 text-primary-foreground">
            <div className="flex items-center justify-between gap-3"><p className="text-sm font-medium opacity-85">Assigned target</p><Target20Regular aria-hidden="true" /></div>
            <p className={`${styles.targetValue} my-2 break-words font-semibold tabular-nums`}>{simpleTarget ? <>{String(targetValue)}{assignment.definitionVersion?.measurementUnit && <span className={`${styles.targetUnit} ml-2 inline-block`}>{assignment.definitionVersion.measurementUnit}</span>}</> : formatTarget(assignment.currentTarget?.target ?? null, assignment.definitionVersion?.measurementUnit)}</p>
            <div className="flex items-start gap-2 border-t border-primary-foreground/25 pt-3"><CalendarLtr20Regular className="shrink-0" aria-hidden="true" /><div><p className="text-xs opacity-80">Reporting period</p><p className="mt-0.5 break-words text-sm font-medium">{displayPeriodDate(assignment.period?.startDate)} – {displayPeriodDate(assignment.period?.endDate)}</p></div></div>
          </div>
          <div className="grid min-w-0 gap-2 sm:grid-cols-2 md:grid-cols-1">
            <div className="flex min-w-0 flex-col justify-between rounded-xl border border-border bg-card p-3">
              <div className="flex items-center justify-between gap-2"><p className="text-sm text-muted-foreground">Final result</p><Target20Regular className="text-primary" aria-hidden="true" /></div>
              <div><p className={`${styles.metricValue} mt-1 break-words font-semibold tabular-nums text-foreground`}>{hasFinalResult ? formatActivityResult(actualValue, assignment.definitionVersion?.measurementUnit) : "Not entered"}</p><p className="text-xs text-muted-foreground">{!record ? "Awaiting submission" : friendlyStatus(record.current.status)}</p></div>
            </div>
            <div className="flex min-w-0 flex-col justify-between rounded-xl border border-border bg-card p-3">
              <div className="flex items-center justify-between gap-2"><p className="text-sm text-muted-foreground">Activities recorded</p><DocumentBulletList20Regular className="text-primary" aria-hidden="true" /></div>
              <div><p className={`${styles.metricValue} mt-1 font-semibold tabular-nums text-foreground`}>{activities.length}</p><p className="text-xs text-muted-foreground">This reporting period</p></div>
            </div>
          </div>
        </section>
        {(canEditDraft || (record && ["returned", "rejected"].includes(record.current.status))) && <div className="flex flex-wrap items-center justify-end gap-2">
          {canEditDraft && <><Button type="button" size="small" appearance="secondary" icon={<Add20Regular />} className="!min-h-8" onClick={openActivityForm}>Add activity</Button><Button type="button" size="small" appearance="primary" icon={<ArrowUpload20Regular />} className={`${styles.submitKpiButton} !min-h-8`} disabled={busy} onClick={() => { setFlowStep("quick"); setModePickerOpen(true); }}>Submit KPI</Button></>}
          {record && ["returned", "rejected"].includes(record.current.status) && <Button type="button" size="small" appearance="primary" className="!min-h-8" disabled={busy} onClick={() => void action(() => achievementApi.create(token, assignmentId), "Correction draft created")}>Start a correction</Button>}
        </div>}
      </>}
      {record?.current.reviewComment && <Card appearance="outline" className="p-4 sm:p-5" aria-label="Manager feedback"><Text as="h2" size={400} weight="semibold">Manager feedback</Text><Text as="p" size={300} className="whitespace-pre-wrap">{record.current.reviewComment}</Text></Card>}
      {!!record?.current.evidence.length && <div className="flex flex-wrap items-center gap-2"><Text size={200} style={{ color: tokens.colorNeutralForeground2 }}>Supporting files</Text>{record.current.evidence.map((evidence) => <Button key={evidence.id} size="small" appearance="subtle" icon={<Document20Regular />} onClick={() => void achievementApi.download(token, record.id, evidence).catch((e: unknown) => setError(e instanceof Error ? e.message : "Download failed"))}>{evidence.fileName}</Button>)}</div>}
      {loading && <p>Loading achievement…</p>}
      {error && <KpiFeedback intent="error">{error}</KpiFeedback>}
      {notice && <KpiFeedback intent="success">{notice}</KpiFeedback>}
      {blockedAchievement && <KpiFeedback intent="warning">{blockedAchievement}</KpiFeedback>}
      {assignment?.status !== "active" && assignment && !!assignment.targetHistory?.length && <Card appearance="outline" className="p-5" aria-label="Target history"><Text as="h2" size={400} weight="semibold">Target changes</Text><div className="mt-3 space-y-2">{assignment.targetHistory.map((item) => <Text as="p" size={300} key={item.revision} style={{ color: tokens.colorNeutralForeground2 }}>Revision {item.revision} · {formatTarget(item.target, assignment.definitionVersion?.measurementUnit)} · {item.reason} · {displayDateTime(item.changedAt)}</Text>)}</div></Card>}
      {!loading && assignment && <section className="space-y-2 border-t border-border pt-3" aria-label="KPI activity journal">
        <div className="flex flex-wrap items-end justify-between gap-2"><div><h2 className={`${styles.journalHeading} font-semibold text-foreground`}>Activity journal</h2><p className="mt-1 text-sm text-muted-foreground">Work recorded during this reporting period.</p></div><span className="text-sm text-muted-foreground">{activities.length} {activities.length === 1 ? "entry" : "entries"}</span></div>
        {activities.length === 0 ? <div className="flex flex-col items-center rounded-xl border border-dashed border-border bg-card px-4 py-5 text-center"><IconBadge icon={DocumentBulletList20Regular} size="md" /><h3 className="mt-2 text-base font-semibold">Start your activity journal</h3><p className="mt-1 text-sm text-muted-foreground">Keep a record of your work throughout the reporting period.</p>{canEditDraft && <Button type="button" appearance="secondary" className="mt-2" icon={<Add20Regular />} onClick={openActivityForm}>Add your first activity</Button>}</div> : <ActivityJournal activities={activities} unit={assignment.definitionVersion?.measurementUnit} onOpen={(activityId) => { setError(""); setNotice(""); setSelectedActivityId(activityId); }} />}
      </section>}
      {!loading && assignment && <KpiLinkedDailyActivities assignmentId={assignment.id} />}

      <ActivityDetailsDialog
        activity={selectedActivity}
        unit={assignment?.definitionVersion?.measurementUnit}
        canEdit={canEditDraft}
        busy={busy}
        error={error}
        notice={notice}
        onClose={() => setSelectedActivityId(null)}
        onDownload={(activity, file) => { if (record) void achievementApi.downloadActivityEvidence(token, record.id, activity, file).catch((e: unknown) => setError(e instanceof Error ? e.message : "Download failed")); }}
        onUpload={(activity, file) => void uploadActivityFile(activity, file)}
        onEdit={(activity) => { setSelectedActivityId(null); setEditingActivity(activity); setActivityForm({ activityDate: activity.activityDate.slice(0, 10), title: activity.title, details: activity.details, measurableResult: activityResultInput(activity.measurableResult), comments: activity.comments ?? "" }); setActivityEvidenceFile(null); setActivityFormError(""); setActivityOpen(true); }}
        onRemove={(activity) => { void removeActivity(activity).then((removed) => { if (removed) setSelectedActivityId(null); }); }}
      />

      <AppDrawer open={switcherOpen} onOpenChange={setSwitcherOpen} size="sm" icon={<ArrowSwap20Regular />} title="Switch KPI" description="Choose another KPI to open its activities and progress." bodyClassName="flex flex-col gap-3 !px-0">
          {!!availableAssignments.length && <Table aria-label="Available KPI assignments" size="small" className="w-full table-fixed">
            <TableHeader><TableRow><TableHeaderCell className="w-auto !px-4">KPI</TableHeaderCell><TableHeaderCell className="w-24 !px-2">Status</TableHeaderCell></TableRow></TableHeader>
            <TableBody>{availableAssignments.map((item) => {
              const current = item.id === assignmentId;
              return <TableRow key={item.id} aria-current={current ? "page" : undefined} className={current ? "bg-primary/10" : "cursor-pointer hover:bg-muted/50"} onClick={() => { if (current) return; setSwitcherOpen(false); router.push(`/dashboard/me/kpi/${item.id}`); }}>
                <TableCell className="!px-4 !py-3"><button type="button" className="block w-full text-left" disabled={current} onClick={(event) => { event.stopPropagation(); setSwitcherOpen(false); router.push(`/dashboard/me/kpi/${item.id}`); }}><span className="block truncate text-sm font-semibold">{item.definitionVersion?.name ?? `KPI #${item.id}`}</span><span className="mt-0.5 block truncate text-xs text-muted-foreground">{item.period?.label ?? "Reporting period unavailable"}{current ? " · Current KPI" : ""}</span></button></TableCell>
                <TableCell className="!px-2 !py-3"><KpiStatusBadge status={item.status} /></TableCell>
              </TableRow>;
            })}</TableBody>
          </Table>}
          {!availableAssignments.length && <Text as="p" size={300}>No KPI assignments are available.</Text>}
      </AppDrawer>

      {record && previousRevisions.length > 0 && <Card appearance="outline" className="p-3 sm:p-4" aria-label="Previous submissions">
        <Text as="h2" size={400} weight="semibold">Previous submissions</Text>
        <Accordion collapsible multiple className="mt-2">
          {previousRevisions.map((revision) => <AccordionItem value={`revision-${revision.id}`} key={revision.id}><AccordionHeader>Submission {revision.revision} · {friendlyStatus(revision.effectiveStatus)}</AccordionHeader><AccordionPanel><Text as="p" size={300}>Final result: {formatActivityResult(revision.actual, assignment?.definitionVersion?.measurementUnit)}</Text>{revision.reviewComment && <Text as="p" size={300} className="mt-2 block">Manager feedback: {revision.reviewComment}</Text>}<ActivityReadOnlyList activities={revision.activities ?? []} achievementId={record.id} token={token} onError={setError} />{revision.evidence.map((evidence) => <Button key={evidence.id} appearance="subtle" size="small" onClick={() => void achievementApi.download(token, record.id, evidence).catch((e: unknown) => setError(e instanceof Error ? e.message : "Download failed"))}>{evidence.fileName}</Button>)}</AccordionPanel></AccordionItem>)}
        </Accordion>
      </Card>}

      <AppDrawer
        open={modePickerOpen}
        onOpenChange={(open) => { if (!busy) setModePickerOpen(open); }}
        size="md"
        busy={busy}
        icon={flowStep === "activities" ? <DocumentBulletList20Regular /> : <ArrowUpload20Regular />}
        title={flowStep === "mode" ? "Record achievement" : flowStep === "quick" ? "Submit KPI" : flowStep === "activities" ? "Detailed Activity Log" : editingActivity ? "Edit activity" : "Add activity"}
        footer={flowStep === "mode" ? <><Button appearance="secondary" onClick={() => setModePickerOpen(false)}>Cancel</Button></> : flowStep === "quick" ? <><Button appearance="secondary" onClick={() => setModePickerOpen(false)}>Cancel</Button><Button appearance="secondary" disabled={busy} onClick={() => { setModePickerOpen(false); void action(() => record ? achievementApi.update(token, record.id, record.current.rowVersion, enteredActual(), comments) : achievementApi.create(token, assignmentId, enteredActual(), comments), "Draft saved"); }}>Save for later</Button><Button appearance="primary" disabled={busy || !actual.trim()} onClick={() => void submitAchievement()}>{busy ? "Submitting…" : "Submit to manager"}</Button></> : flowStep === "activities" ? <><Button size="medium" className="!min-w-24 !whitespace-nowrap" appearance="secondary" onClick={() => setFlowStep("mode")}>Back</Button><Button size="medium" className="!min-w-36 !whitespace-nowrap" appearance="secondary" onClick={openActivityForm}>+ Add Activity</Button><Button size="medium" className="!min-w-40 !whitespace-nowrap" appearance="primary" disabled={busy || !actual.trim()} onClick={() => void submitAchievement()}>{busy ? "Submitting…" : "Submit to manager"}</Button></> : undefined}
      >
          {flowStep === "mode" && <>
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">Choose how you want to record this KPI result. Your choice opens the entry form here.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Card appearance="outline" className="h-full overflow-hidden"><Button appearance="subtle" size="large" className="!h-full !min-h-28 !w-full !justify-start !whitespace-normal !px-4 !py-4 !text-left" onClick={() => { setFlowStep("quick"); }}><span className="flex w-full items-start gap-3"><Edit20Regular aria-hidden className="mt-0.5 shrink-0" /><span className="block min-w-0"><span className="block font-semibold">Quick Entry</span><span className="mt-1 block text-sm font-normal text-muted-foreground">Enter the final achievement and supporting comments.</span></span></span></Button></Card>
                <Card appearance="outline" className="h-full overflow-hidden"><Button appearance="subtle" size="large" className="!h-full !min-h-28 !w-full !justify-start !whitespace-normal !px-4 !py-4 !text-left" onClick={openActivityForm}><span className="flex w-full items-start gap-3"><DocumentBulletList20Regular aria-hidden className="mt-0.5 shrink-0" /><span className="block min-w-0"><span className="block font-semibold">Add Activity</span><span className="mt-1 block text-sm font-normal text-muted-foreground">Open the dated activity form to record work, a result and evidence.</span></span></span></Button></Card>
              </div>
            </div>
                      </>}
          {flowStep === "quick" && <>
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">{assignment!.definitionVersion?.name} · {assignment!.period?.label}</p>
              <KpiFeedback intent="info">Your {activities.length === 1 ? "activity is" : `${activities.length} activities are`} saved as supporting work. Enter the final result, then submit the complete achievement to your manager.</KpiFeedback>
              {trainingProgress && <div className="flex flex-wrap items-center gap-2 rounded border p-3 text-sm">
                <span>{trainingProgress.value === null ? "Verified result unavailable for this period" :
                  "Verified result " + trainingProgress.value} · {trainingProgress.programCode}</span>
                {trainingProgress.value !== null && <Button size="small" onClick={() => {
                  setActual(String(trainingProgress.value));
                  const references = trainingProgress.evidence.slice(0, 20).map(({ id, reference, trainingDate }) => (reference ?? id) + " (" + trainingDate + ")").join(", ");
                  const evidenceComment = "Verified source " + trainingProgress.programCode + "\n" + references;
                  setComments((current) => current.includes(evidenceComment) ? current : [current, evidenceComment].filter(Boolean).join("\n").slice(0, 4000));
                }}>Use verified result</Button>}
              </div>}
              {["sum", "ratio"].includes(assignment?.definitionVersion?.activityAggregation ?? "manual") && <section className="space-y-2 border border-border p-3" aria-label="Approved daily activity suggestion"><h3 className="font-semibold">Approved daily activity suggestion</h3>{previewLoading ? <p className="text-sm text-muted-foreground">Loading approved activities…</p> : previewError ? <p role="alert" className="text-sm text-destructive">{previewError}</p> : activityPreview?.available && activityPreview.value !== null ? <><p className="text-lg font-semibold tabular-nums">{activityPreview.value}{activityPreview.mode === "ratio" ? "%" : ` ${activityPreview.unit ?? ""}`}</p>{activityPreview.mode === "ratio" && <p className="text-sm text-muted-foreground">{activityPreview.numerator} completed of {activityPreview.denominator} eligible</p>}<ul className="list-inside list-disc text-sm">{activityPreview.sources.map((source) => <li key={source.id}>{source.activityDate} · {source.title} · {activityPreview.mode === "sum" ? source.measurement.value : `${source.measurement.numerator}/${source.measurement.denominator}`}</li>)}</ul><Button appearance="secondary" size="small" onClick={() => setActual(String(activityPreview.value))}>Use suggested result</Button></> : <p className="text-sm text-muted-foreground">{activityPreview?.reason ?? "No suggestion available."}</p>}{activityPreview?.excluded.length ? <p className="text-xs text-muted-foreground">{activityPreview.excluded.length} activities excluded: {activityPreview.excluded.map((item) => `${item.title} (${item.reason})`).join("; ")}</p> : null}<p className="text-xs text-muted-foreground">Using the suggestion copies the number. If evidence is required, attach it to the KPI result before submitting.</p></section>}
              <div className="grid gap-3 sm:grid-cols-2"><Field label={`Final actual achievement${assignment!.definitionVersion?.measurementUnit ? ` (${assignment!.definitionVersion.measurementUnit})` : ""}`} required><KpiFluentInput value={actual} onChange={(event) => setActual(event.target.value)} placeholder="Enter the reporting-period result" /></Field><Field label="Supporting comments"><KpiFluentTextarea value={comments} onChange={(event) => setComments(event.target.value)} maxLength={4000} rows={3} /></Field></div>
            </div>
                      </>}
          {flowStep === "activities" && <>
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">{assignment!.definitionVersion?.name} · {assignment!.period?.label}. Activity results support your final actual; they are not automatically aggregated for this KPI.</p>
              <div className="grid gap-3 sm:grid-cols-2"><Card appearance="filled-alternative" className="p-3"><p className="text-sm text-muted-foreground">Target</p><p className="text-2xl font-bold text-sky-700 dark:text-sky-300">{formatTarget(assignment!.currentTarget?.target ?? null, assignment!.definitionVersion?.measurementUnit)}</p></Card><Card appearance="filled-alternative" className="p-3"><p className="text-sm text-muted-foreground">Recorded actual</p><p className="text-2xl font-bold text-violet-700 dark:text-violet-300">{actual.trim() ? `${actual} ${assignment!.definitionVersion?.measurementUnit ?? ""}` : "—"}</p></Card></div>
              <div className="flex items-center justify-between"><h3 className="font-semibold">Activity records</h3><span className="text-sm text-muted-foreground">{activities.length} recorded</span></div>
              {activities.length ? <Card appearance="outline" className="overflow-x-auto"><Table aria-label="Activity records" className="w-full min-w-[32rem]"><TableHeader><TableRow><TableHeaderCell>Date</TableHeaderCell><TableHeaderCell>Activity</TableHeaderCell><TableHeaderCell className="text-right">Result</TableHeaderCell></TableRow></TableHeader><TableBody>{activities.map((activity) => <TableRow key={activity.id}><TableCell>{new Date(`${activity.activityDate}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</TableCell><TableCell><details><summary className="cursor-pointer font-medium">{activity.title}</summary><p className="mt-1 text-sm text-muted-foreground">{activity.details}</p></details></TableCell><TableCell className="text-right">{formatActivityResult(activity.measurableResult, assignment!.definitionVersion?.measurementUnit)}</TableCell></TableRow>)}</TableBody></Table></Card> : <Card appearance="outline" className="p-4 text-center text-sm text-muted-foreground">No activity records yet. Add your first activity to begin.</Card>}
            </div>
                      </>}
      </AppDrawer>

      <AppDrawer
        open={activityOpen}
        onOpenChange={(open) => { if (!busy) setActivityOpen(open); }}
        size="md"
        busy={busy}
        icon={editingActivity ? <Edit20Regular /> : <Add20Regular />}
        title={editingActivity ? "Edit activity" : "Add activity"}
        footer={<><Button appearance="secondary" disabled={busy} onClick={() => setActivityOpen(false)}>Cancel</Button><Button appearance="primary" disabled={busy || !activityForm.title.trim() || !activityForm.details.trim()} onClick={() => void saveActivity()}>{busy ? "Saving…" : "Save activity"}</Button></>}
      >
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">Activity date must be within {assignment?.period?.label} ({assignment?.period?.startDate?.slice(0, 10)} – {assignment?.period?.endDate?.slice(0, 10)}).</p>
            {activityFormError && <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">{activityFormError}</div>}
            <section className="space-y-2" aria-label="Activity details">
              <h3 className="text-sm font-semibold">Activity details</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Activity date" required><KpiFluentInput type="date" min={assignment?.period?.startDate?.slice(0, 10)} max={assignment?.period?.endDate?.slice(0, 10)} value={activityForm.activityDate} aria-invalid={Boolean(activityFormError && activityFormError.toLowerCase().includes("date"))} onChange={(event) => { setActivityFormError(""); setActivityForm((value) => ({ ...value, activityDate: event.target.value })); }} /></Field>
                <Field label="Activity title" required><KpiFluentInput value={activityForm.title} maxLength={180} aria-invalid={Boolean(activityFormError && activityFormError.toLowerCase().includes("title"))} onChange={(event) => { setActivityFormError(""); setActivityForm((value) => ({ ...value, title: event.target.value })); }} /></Field>
              </div>
              <Field label="Work performed" required><KpiFluentTextarea value={activityForm.details} maxLength={10000} rows={3} aria-invalid={Boolean(activityFormError && activityFormError.toLowerCase().includes("work performed"))} onChange={(event) => { setActivityFormError(""); setActivityForm((value) => ({ ...value, details: event.target.value })); }} /></Field>
            </section>
            <section className="space-y-2 border-t pt-3" aria-label="Measurable result">
              <h3 className="text-sm font-semibold">Measurable result</h3>
              <Field label={`Result${assignment?.definitionVersion?.measurementUnit ? ` (${assignment.definitionVersion.measurementUnit})` : ""}`} hint={measurementType === "percentage" ? "Use a percentage value or completed/eligible quantities, such as 18/20. Percentages are not added together." : "Enter a result supported by this KPI’s measurement type; explain context in comments."}>
                <KpiFluentInput value={activityForm.measurableResult} aria-invalid={Boolean(activityFormError)} onChange={(event) => { setActivityFormError(""); setActivityForm((value) => ({ ...value, measurableResult: event.target.value })); }} placeholder={measurementType === "percentage" ? "18/20" : assignment?.definitionVersion?.measurementUnit ?? "Optional"} />
              </Field>
            </section>
            <section className="space-y-2 border-t pt-3" aria-label="Supporting information">
              <h3 className="text-sm font-semibold">Supporting information</h3>
              <Field label="Comments"><KpiFluentTextarea value={activityForm.comments} maxLength={4000} rows={2} onChange={(event) => setActivityForm((value) => ({ ...value, comments: event.target.value }))} /></Field>
              <Field label="Evidence attachment" hint="Private evidence is available to authorized reviewers. Maximum 10 MB.">
                <KpiFluentInput type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.txt" disabled={busy} onChange={(event) => setActivityEvidenceFile(event.target.files?.[0] ?? null)} />
                {activityEvidenceFile && <p role="status" className="text-xs text-muted-foreground">Selected: {activityEvidenceFile.name}</p>}
              </Field>
            </section>
          </div>
      </AppDrawer>
    </div>
    </SelfServicePage>
  );
}

function ActivityJournal({ activities, unit, onOpen }: { activities: AchievementActivity[]; unit?: string | null; onOpen: (activityId: number) => void }) {
  const ordered = [...activities].sort((a, b) => b.activityDate.localeCompare(a.activityDate) || b.id - a.id);
  return <div className="grid min-w-0 gap-2 lg:grid-cols-2" aria-label="Recorded activities">
    {ordered.map((activity) => <button
      key={activity.id}
      type="button"
      className="min-w-0 rounded-xl border border-border bg-card p-3 text-left text-foreground transition-colors hover:border-primary/50 hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
      onClick={() => onOpen(activity.id)}
      aria-label={`Open ${activity.title}, ${friendlyStatus(activity.status)}`}
    >
      <span className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <span className="min-w-0"><span className={`${styles.activityHeading} block break-words font-semibold`}>{activity.title}</span><span className="block text-xs text-muted-foreground">{displayPeriodDate(activity.activityDate.slice(0, 10))}</span></span>
        <ActivityProgressBadge status={activity.status} />
      </span>
      <span className="mt-2 block whitespace-pre-wrap break-words text-sm text-muted-foreground">{activity.details}</span>
      <span className="mt-2 flex min-w-0 flex-wrap items-end justify-between gap-2 border-t border-border pt-2">
        <span className="min-w-0"><span className="block text-xs text-muted-foreground">Measured result</span><span className={`${styles.activityResult} block break-words font-semibold tabular-nums`}>{activity.measurableResult === null || activity.measurableResult === undefined || activity.measurableResult === "" ? "Not entered" : formatActivityResult(activity.measurableResult, unit)}</span></span>
        <span className="text-xs text-muted-foreground">{activity.evidence.length} {activity.evidence.length === 1 ? "attachment" : "attachments"}</span>
      </span>
      {activity.comments?.trim() && <span className="mt-2 block break-words text-xs text-muted-foreground">Comment: {activity.comments}</span>}
    </button>)}
  </div>;
}

function ActivityDetailsDialog({
  activity,
  unit,
  canEdit,
  busy,
  error,
  notice,
  onClose,
  onDownload,
  onUpload,
  onEdit,
  onRemove,
}: {
  activity: AchievementActivity | null;
  unit?: string | null;
  canEdit: boolean;
  busy: boolean;
  error: string;
  notice: string;
  onClose: () => void;
  onDownload: (activity: AchievementActivity, file: AchievementActivity["evidence"][number]) => void;
  onUpload: (activity: AchievementActivity, file: File) => void;
  onEdit: (activity: AchievementActivity) => void;
  onRemove: (activity: AchievementActivity) => void;
}) {
  const fileInput = React.useRef<HTMLInputElement>(null);
  const hasResult = activity?.measurableResult !== null && activity?.measurableResult !== undefined && activity?.measurableResult !== "";
  return <AppDrawer
    open={!!activity}
    onOpenChange={(open) => { if (!open && !busy) onClose(); }}
    size="md"
    busy={busy}
    icon={<DocumentBulletList20Regular />}
    title={activity?.title ?? "Activity details"}
    footer={activity ? <><Button type="button" appearance="secondary" onClick={onClose} disabled={busy}>Close</Button>{canEdit && <><Button type="button" appearance="subtle" icon={<Delete20Regular />} disabled={busy} onClick={() => onRemove(activity)}>Remove</Button><Button type="button" appearance="primary" icon={<Edit20Regular />} disabled={busy} onClick={() => onEdit(activity)}>Edit activity</Button></>}</> : undefined}
  >
      {activity && <div className="space-y-4">
        {error && <KpiFeedback intent="error">{error}</KpiFeedback>}
        {notice && <KpiFeedback intent="success">{notice}</KpiFeedback>}
        <div className="flex flex-wrap items-center gap-2"><Text size={200} style={{ color: tokens.colorNeutralForeground2 }}>{displayPeriodDate(activity.activityDate.slice(0, 10))}</Text><ActivityProgressBadge status={activity.status} /></div>
        <Divider />
        <div><Text as="p" size={200} weight="semibold" style={{ color: tokens.colorNeutralForeground2, display: "block" }}>WORK COMPLETED</Text><Text as="p" size={300} className="mt-1 whitespace-pre-wrap break-words leading-relaxed" style={{ display: "block" }}>{activity.details}</Text></div>
        {activity.comments && <div><Text as="p" size={200} weight="semibold" style={{ color: tokens.colorNeutralForeground2, display: "block" }}>ADDITIONAL NOTE</Text><Text as="p" size={300} className="mt-1 whitespace-pre-wrap break-words leading-relaxed" style={{ display: "block" }}>{activity.comments}</Text></div>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Card appearance="filled-alternative" className="p-4"><Target20Regular aria-hidden style={{ color: tokens.colorBrandForeground1 }} /><Text as="p" size={200} style={{ color: tokens.colorNeutralForeground2, display: "block" }}>Result for this activity</Text><Text as="p" size={300} weight="semibold" style={{ display: "block" }}>{hasResult ? formatActivityResult(activity.measurableResult, unit) : "No result entered"}</Text></Card>
          <Card appearance="filled-alternative" className="p-4"><Attach20Regular aria-hidden style={{ color: tokens.colorBrandForeground1 }} /><Text as="p" size={200} style={{ color: tokens.colorNeutralForeground2, display: "block" }}>Supporting files</Text>{activity.evidence.length ? <div className="flex flex-wrap gap-2">{activity.evidence.map((file) => <Button type="button" key={file.id} appearance="subtle" size="small" icon={<Document20Regular />} onClick={() => onDownload(activity, file)}>{file.fileName}</Button>)}</div> : <Text as="p" size={300} style={{ display: "block" }}>No files attached yet</Text>}</Card>
        </div>
        {canEdit && <div><input ref={fileInput} type="file" className="sr-only" tabIndex={-1} aria-label={`Attach evidence to ${activity.title}`} accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.txt" disabled={busy} onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) onUpload(activity, file); event.currentTarget.value = ""; }} /><Button type="button" appearance="secondary" size="small" className="!whitespace-nowrap !px-3" icon={<ArrowUpload20Regular />} disabled={busy} onClick={() => fileInput.current?.click()}>{busy ? "Uploading…" : "Attach evidence"}</Button><Text as="p" size={200} className="mt-1" style={{ color: tokens.colorNeutralForeground2, display: "block" }}>Documents or images up to 10 MB</Text></div>}
      </div>}
  </AppDrawer>;
}

function ActivityReadOnlyList({
  activities,
  achievementId,
  token,
  onError,
}: {
  activities: AchievementActivity[];
  achievementId: number;
  token: string;
  onError: (message: string) => void;
}) {
  if (!activities.length) return null;
  return <div className="my-3 space-y-3">
    {activities.map((activity) => <Card key={activity.id} appearance="filled-alternative" className="p-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><Text weight="semibold">{displayPeriodDate(activity.activityDate.slice(0, 10))} · {activity.title}</Text><ActivityProgressBadge status={activity.status} /></div>
      <Text as="p" size={300} className="whitespace-pre-wrap">{activity.details}</Text>
      <Text as="p" size={200} style={{ color: tokens.colorNeutralForeground2 }}>Result: {activity.measurableResult === null || activity.measurableResult === undefined ? "Not entered" : formatActivityResult(activity.measurableResult)}{activity.comments ? ` · Note: ${activity.comments}` : ""}</Text>
      <div className="flex flex-wrap gap-2">{activity.evidence.map((file) => <Button key={file.id} appearance="subtle" size="small" icon={<Document20Regular />} onClick={() => void achievementApi.downloadActivityEvidence(token, achievementId, activity, file).catch((e: unknown) => onError(e instanceof Error ? e.message : "Download failed"))}>{file.fileName}</Button>)}</div>
    </Card>)}
  </div>;
}
