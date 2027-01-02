"use client";

import {
  AttendanceStatusStack,
  downloadAttendanceCsv,
} from "@/components/dashboard/attendance-ops-ui";
import { readAttendanceDimensions } from "@/lib/attendance-status"
import { FluentLoadingIndicator } from "@/components/common/FluentLoadingIndicator";
import { DateInput } from "@/components/ui/date-input";
import * as React from "react";
import { RefreshCwIcon } from "lucide-react";
import { SearchToggleField } from "@/components/common/search-toggle-field";
import { RecordDetailsDialog } from "@/components/dashboard/admin-view-shared";
import {
  HeroBand,
  MetricTile,
  StatusChip,
  TalentDoodleSprites,
  employeeLabel,
  formatDate,
  optionLabel,
  prettify,
  readNumber,
  readString,
  rowId,
  secondaryButtonClass,
} from "@/components/dashboard/talent-visuals";
import {
  getManagerDashboard,
  getManagerActivitySummary,
  getManagerTeamMember,
  listManagerActionItems,
  listManagerTeam,
  listManagerTeamAttendance,
  type AdminRecord,
} from "@/lib/admin-api";
import { useDashboardActor } from "@/hooks/use-dashboard-actor";
import {
  useForbiddenRouteGuard,
  useLeaveIfForbidden,
} from "@/hooks/use-forbidden-route-guard";
import { canAccessDashboardRoute } from "@/lib/dashboard-permissions";
import {
  getServerSessionSnapshot,
  getSessionSnapshot,
  subscribeSession,
} from "@/lib/auth-session-store";
import { readStoredSessionTokens } from "@/lib/session-client";
import { FluentSelect } from "@/components/ui/fluent-select";
import { ResizableTable, type Column } from "@/components/ui/resizable-table";
import { Checkbox } from "@/components/ui/checkbox"
import { Button as FluentButton } from "@fluentui/react-components";
import {
  ArrowClockwise20Regular,
  CalendarPerson20Regular,
  DataUsage20Regular,
  PeopleTeam20Regular,
  TaskListSquareLtr20Regular,
} from "@fluentui/react-icons";
import { EyeIcon } from "lucide-react";
import { FormField } from "@/components/ui/form-field";
import { SelfServicePage, SelfServiceStack } from "@/components/dashboard/self-service/self-service-page";
import {
  ProfileRecordCollection,
  ProfileRecordEmpty,
  ProfileSectionHeader,
  RecordActionButton,
  RecordBadges,
  useProfileRecordView,
  type ProfileRecordDisplay,
} from "@/components/dashboard/employee-profile/profile-record-views";
import {
  ProfileErrorState,
  ProfileLoadingState,
  ProfileStatGrid,
  RecordFilterChips,
  RecordStatusTag,
} from "@/components/dashboard/employee-profile/profile-kit";

export type ManagerSelfTab =
  "overview" | "members" | "attendance" | "actions" | "activity-summary";

function formatClock(value: unknown) {
  if (!value) return "—";
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function readStoredToken() {
  return readStoredSessionTokens().accessToken.trim();
}

const TAB_META: Record<
  Exclude<ManagerSelfTab, "overview">,
  {
    title: string;
    description: string;
    sectionTitle: string;
    empty: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  members: {
    title: "My team members",
    description: "The people who report to you.",
    sectionTitle: "Team members",
    empty: "No team members match.",
    icon: PeopleTeam20Regular,
  },
  attendance: {
    title: "My team attendance",
    description: "Daily attendance for your department or assigned attendance access. Pick a date range to narrow it down.",
    sectionTitle: "Team attendance",
    empty: "No attendance records for this period.",
    icon: CalendarPerson20Regular,
  },
  actions: {
    title: "My team actions",
    description: "Open items for the people you manage.",
    sectionTitle: "Team actions",
    empty: "No action items.",
    icon: TaskListSquareLtr20Regular,
  },
  "activity-summary": {
    title: "My team activity summary",
    description: "Daily report submissions and planned work for your team.",
    sectionTitle: "Team activity",
    empty: "No activity for this period.",
    icon: DataUsage20Regular,
  },
};

type AttendanceBucket = "" | "present" | "late" | "absent" | "leave" | "other";

/** Groups a team attendance row for the summary cards and status filter. */
function attendanceBucket(row: AdminRecord): Exclude<AttendanceBucket, ""> {
  const status = readString(row, ["status", "attendanceStatus", "attendance_status", "day_status"], "").toLowerCase();
  if (status.includes("leave") || status.includes("holiday")) return "leave";
  if (status.includes("absent")) return "absent";
  if ((readNumber(row, ["late_minutes"]) ?? 0) > 0 || status.includes("late")) return "late";
  if (status.includes("present") || status.includes("checked") || status.includes("complete")) return "present";
  return "other";
}

function countAttendance(rows: AdminRecord[]) {
  const counts = { present: 0, late: 0, absent: 0, leave: 0, other: 0 };
  for (const row of rows) counts[attendanceBucket(row)] += 1;
  return counts;
}

export function ManagerSelfView({ activeTab }: { activeTab: ManagerSelfTab }) {
  const actor = useDashboardActor();
  const leaveIfForbidden = useLeaveIfForbidden();
  const session = React.useSyncExternalStore(
    subscribeSession,
    getSessionSnapshot,
    getServerSessionSnapshot,
  );
  const attendanceVersion = activeTab === "attendance" ? session.credentialVersion : "";
  const canAccess = canAccessDashboardRoute(
    `/dashboard/me/team/${activeTab}`,
    actor.permissionLabels,
    actor.accessMode,
  );
  useForbiddenRouteGuard(canAccess);
  const [dashboard, setDashboard] = React.useState<AdminRecord | null>(null);
  const [members, setMembers] = React.useState<AdminRecord[]>([]);
  const [attendanceResult, setAttendanceResult] = React.useState<{
    version: string;
    rows: AdminRecord[];
  } | null>(null);
  const attendanceRequest = React.useRef<AbortController | null>(null);
  const attendance = actor.ready && canAccess && attendanceResult?.version === attendanceVersion
    ? attendanceResult.rows
    : [];
  const [actions, setActions] = React.useState<AdminRecord[]>([]);
  const [detail, setDetail] = React.useState<AdminRecord | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState("");
  const [directOnly, setDirectOnly] = React.useState(true);
  const [actionStatus, setActionStatus] = React.useState("");
  const [dateFrom, setDateFrom] = React.useState("");
  const [dateTo, setDateTo] = React.useState("");
  const [summaryPeriodType, setSummaryPeriodType] = React.useState("MONTHLY");
  const [summaryAnchorDate, setSummaryAnchorDate] = React.useState("");
  const [activitySummaryPage, setActivitySummaryPage] = React.useState(1);
  const [activitySummary, setActivitySummary] =
    React.useState<AdminRecord | null>(null);
  const [recordView, setRecordView] = useProfileRecordView();
  const [attendanceFilter, setAttendanceFilter] =
    React.useState<AttendanceBucket>("");

  const openMember = React.useCallback(
    (row: AdminRecord) => {
      setDetail(row);
      const token = readStoredToken();
      const id = rowId(row, ["employeeId", "employee_id"]);
      if (token && id && activeTab === "members") {
        void getManagerTeamMember(token, id)
          .then((record) => record && setDetail(record))
          .catch(() => undefined);
      }
    },
    [activeTab],
  );

  React.useEffect(() => {
    setActivitySummaryPage(1);
  }, [summaryPeriodType, summaryAnchorDate]);

  const load = React.useCallback(async () => {
    // Do not make manager API calls until the current access context is ready.
    // A fast 403 during actor hydration can otherwise be treated as a route
    // denial using an empty permission list and redirect the user to Profile.
    if (!actor.ready || !canAccess) return;

    const token = readStoredToken();
    if (!token) {
      setError("Authentication required. Please log in again.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const tasks: Array<Promise<unknown>> = [];
    let attendanceSignal: AbortSignal | undefined;
    if (activeTab === "overview") {
      tasks.push(
        getManagerDashboard(token, {
          ...(dateFrom ? { date_from: dateFrom } : {}),
          ...(dateTo ? { date_to: dateTo } : {}),
        })
          .then(setDashboard)
          .catch((errorObject) => {
            setDashboard(null);
            throw errorObject;
          }),
        listManagerActionItems(token, { limit: 20 })
          .then(setActions)
          .catch(() => setActions([])),
        listManagerTeam(token, { limit: 20, direct_reports_only: true })
          .then(setMembers)
          .catch(() => setMembers([])),
      );
    }
    if (activeTab === "members") {
      tasks.push(
        listManagerTeam(token, {
          limit: 50,
          direct_reports_only: directOnly,
        })
          .then(setMembers)
          .catch((errorObject) => {
            setMembers([]);
            throw errorObject;
          }),
      );
    }
    if (activeTab === "attendance") {
      attendanceRequest.current?.abort();
      const request = new AbortController();
      attendanceRequest.current = request;
      attendanceSignal = request.signal;
      setAttendanceResult(null);
      setDetail(null);
      tasks.push(
        listManagerTeamAttendance(
          token,
          { limit: 50, date_from: dateFrom, date_to: dateTo },
          request.signal,
        ).then((rows) => {
          if (!request.signal.aborted) {
            setAttendanceResult({ version: attendanceVersion, rows });
          }
        }),
      );
    }
    if (activeTab === "actions") {
      tasks.push(
        listManagerActionItems(token, {
          limit: 50,
          ...(actionStatus ? { status: actionStatus } : {}),
        })
          .then(setActions)
          .catch((errorObject) => {
            setActions([]);
            throw errorObject;
          }),
      );
    }
    if (activeTab === "activity-summary") {
      tasks.push(
        getManagerActivitySummary(token, {
          period_type: summaryPeriodType,
          ...(summaryAnchorDate ? { anchor_date: summaryAnchorDate } : {}),
          page: activitySummaryPage,
          limit: 25,
        })
          .then(setActivitySummary)
          .catch((errorObject) => {
            setActivitySummary(null);
            throw errorObject;
          }),
      );
    }
    const results = await Promise.allSettled(tasks);
    if (attendanceSignal?.aborted) return;
    const first = results.find((result) => result.status === "rejected");
    if (first && first.status === "rejected") {
      if (leaveIfForbidden(first.reason)) {
        setLoading(false);
        return;
      }
      setError(
        first.reason instanceof Error
          ? first.reason.message
          : "Could not load manager data.",
      );
    }
    setLoading(false);
  }, [
    actionStatus,
    activeTab,
    activitySummaryPage,
    actor.ready,
    attendanceVersion,
    canAccess,
    dateFrom,
    dateTo,
    directOnly,
    leaveIfForbidden,
    summaryAnchorDate,
    summaryPeriodType,
  ]);

  React.useEffect(() => {
    void load();
    return () => attendanceRequest.current?.abort();
  }, [load]);

  const activitySummaryRows = Array.isArray(activitySummary?.data)
    ? activitySummary.data.filter(
        (row): row is AdminRecord =>
          typeof row === "object" && row !== null && !Array.isArray(row),
      )
    : [];
  const rows =
    activeTab === "attendance"
      ? attendance
      : activeTab === "actions"
        ? actions
        : activeTab === "activity-summary"
          ? activitySummaryRows
          : members;
  const visible = rows.filter(
    (row) =>
      !search ||
      JSON.stringify(row).toLowerCase().includes(search.toLowerCase()),
  );

  const columns = React.useMemo<Column<AdminRecord>[]>(() => {
    if (activeTab === "activity-summary") {
      return [
        {
          key: "employee",
          label: "Employee",
          render: (row) =>
            readString(row, ["employee_name"], employeeLabel(row)),
        },
        {
          key: "submitted",
          label: "Submitted days",
          render: (row) => readNumber(row, ["submitted_days"]) ?? 0,
        },
        {
          key: "missing",
          label: "Missing days",
          render: (row) => readNumber(row, ["missing_days"]) ?? 0,
        },
        {
          key: "approved",
          label: "Approved reports",
          render: (row) => readNumber(row, ["approved_reports"]) ?? 0,
        },
        {
          key: "late",
          label: "Late reports",
          render: (row) => readNumber(row, ["late_reports"]) ?? 0,
        },
        {
          key: "states",
          label: "Report states",
          render: (row) => {
            const counts = row.report_status_counts;
            if (!counts || typeof counts !== "object" || Array.isArray(counts))
              return "—";
            const entries = Object.entries(counts as Record<string, unknown>)
              .filter(([, count]) => typeof count === "number" && count > 0)
              .map(([status, count]) => `${prettify(status)} ${count}`);
            return entries.length ? entries.join(" · ") : "—";
          },
        },
        {
          key: "planned",
          label: "Planned work",
          render: (row) => readNumber(row, ["planned_activities"]) ?? 0,
        },
        {
          key: "completed",
          label: "Completed",
          render: (row) => readNumber(row, ["completed_activities"]) ?? 0,
        },
        {
          key: "rate",
          label: "Completion",
          render: (row) => {
            const rate = readNumber(row, ["completion_rate"]);
            return rate === null ? "—" : `${rate}%`;
          },
        },
      ];
    }
    if (activeTab === "attendance") {
      return [
        {
          key: "employee",
          label: "Employee",
          render: (row) => {
            const name = employeeLabel(row);
            const number = readString(row, ["employee_no", "employeeNo"], "");
            const photo = readString(row, ["profile_photo_url"], "");
            const initials = name
              .split(" ")
              .filter(Boolean)
              .slice(0, 2)
              .map((part) => part[0]?.toUpperCase())
              .join("");
            return (
              <div className="flex min-w-0 items-center gap-2.5">
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={photo}
                    alt=""
                    className="size-8 shrink-0 rounded-full object-cover"
                  />
                ) : (
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                    {initials || "?"}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">{name}</p>
                  {number ? (
                    <p className="truncate text-xs text-muted-foreground">
                      {number}
                    </p>
                  ) : null}
                </div>
              </div>
            );
          },
        },
        {
          key: "date",
          label: "Date",
          render: (row) =>
            formatDate(row.date ?? row.attendanceDate ?? row.attendance_date),
        },
        {
          key: "status",
          label: "Status",
          render: (row) =>
            readAttendanceDimensions(row) ? (
              <AttendanceStatusStack row={row} />
            ) : (
              <StatusChip
                value={prettify(
                  readString(
                    row,
                    ["status", "attendanceStatus", "attendance_status"],
                    "—",
                  ),
                )}
              />
            ),
        },
        {
          key: "in",
          label: "Check in",
          render: (row) => formatClock(row.check_in_at ?? row.checkInAt),
        },
        {
          key: "out",
          label: "Check out",
          render: (row) => formatClock(row.check_out_at ?? row.checkOutAt),
        },
        {
          key: "late",
          label: "Late / early",
          render: (row) => {
            const late = readNumber(row, ["late_minutes"]) ?? 0;
            const early = readNumber(row, ["early_departure_minutes"]) ?? 0;
            if (!late && !early)
              return <span className="text-muted-foreground">—</span>;
            return (
              <span className="text-xs text-amber-700 dark:text-amber-300">
                {[late ? `${late}m late` : "", early ? `${early}m early` : ""]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            );
          },
        },
      ];
    }
    if (activeTab === "actions") {
      return [
        {
          key: "item",
          label: "Action",
          render: (row) =>
            readString(
              row,
              ["title", "summary", "name"],
              `Item #${rowId(row)}`,
            ),
        },
        {
          key: "module",
          label: "Module",
          render: (row) =>
            prettify(
              readString(row, ["sourceModule", "source_module", "module"], "—"),
            ),
        },
        {
          key: "status",
          label: "Status",
          render: (row) => (
            <StatusChip value={readString(row, ["status"], "OPEN")} />
          ),
        },
        {
          key: "employee",
          label: "Employee",
          render: (row) => employeeLabel(row),
        },
      ];
    }
    return [
      {
        key: "employee",
        label: "Employee",
        render: (row) => employeeLabel(row),
      },
      {
        key: "position",
        label: "Position",
        render: (row) =>
          readString(
            row,
            ["positionName", "position_name", "jobTitle", "job_title"],
            "—",
          ),
      },
      {
        key: "department",
        label: "Department",
        render: (row) =>
          readString(row, ["departmentName", "department_name"], "—"),
      },
      {
        key: "status",
        label: "Status",
        render: (row) => (
          <StatusChip
            value={readString(
              row,
              ["status", "employmentStatus", "employment_status"],
              "ACTIVE",
            )}
          />
        ),
      },
    ];
  }, [activeTab]);

  const visibleDetail = activeTab === "attendance" && detail && !attendance.includes(detail)
    ? null
    : detail;
  const detailDialog = (
    <RecordDetailsDialog
      open={Boolean(visibleDetail)}
      onOpenChange={(open) => !open && setDetail(null)}
      title={optionLabel(visibleDetail) || employeeLabel(visibleDetail)}
      row={visibleDetail}
    />
  );

  if (activeTab === "overview") {
    return (
      <section className="space-y-4">
        <TalentDoodleSprites />
        <HeroBand
          eyebrow="My team"
          title="Manager workspace"
          description="Your dashboard, direct reports, and open action items from /api/manager."
          actions={
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={() => void load()}
              disabled={loading}
            >
              {loading ? (
                <FluentLoadingIndicator className="size-4 animate-spin" />
              ) : (
                <RefreshCwIcon className="size-4" />
              )}
              Refresh
            </button>
          }
        />
        {error ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300">
            {error}
          </div>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <MetricTile
            label="Team"
            value={
              readNumber(dashboard, ["team_count", "teamCount", "direct_reports"]) ??
              members.length
            }
          />
          <MetricTile
            label="Open actions"
            value={
              readNumber(dashboard, ["open_actions", "openActions", "pending_actions"]) ??
              actions.length
            }
          />
          <MetricTile
            label="Present today"
            value={readNumber(dashboard, ["present_today", "presentToday"]) ?? "—"}
          />
          <MetricTile
            label="Exceptions"
            value={readNumber(dashboard, ["exceptions", "attendance_exceptions"]) ?? "—"}
          />
        </div>
        {detailDialog}
      </section>
    );
  }

  const meta = TAB_META[activeTab];
  const supportsCards = activeTab === "attendance" || activeTab === "members";
  const showCards = supportsCards && recordView === "cards";
  const attendanceCounts = countAttendance(attendance);
  const filteredRows =
    activeTab === "attendance" && attendanceFilter
      ? visible.filter((row) => attendanceBucket(row) === attendanceFilter)
      : visible;

  const cardRecords: ProfileRecordDisplay[] = filteredRows.map((row, index) => {
    const name = employeeLabel(row);
    const number = readString(row, ["employee_no", "employeeNo"], "");
    if (activeTab === "attendance") {
      const late = readNumber(row, ["late_minutes"]) ?? 0;
      const early = readNumber(row, ["early_departure_minutes"]) ?? 0;
      return {
        key: `attendance-${rowId(row) || index}`,
        heading: name,
        badges: (
          <RecordBadges inline>
            {readAttendanceDimensions(row) ? (
              <AttendanceStatusStack row={row} />
            ) : (
              <RecordStatusTag status={readString(row, ["status", "attendanceStatus", "attendance_status"], "")} />
            )}
          </RecordBadges>
        ),
        fields: [
          ...(number ? [{ label: "Employee no.", value: number }] : []),
          { label: "Date", value: formatDate(row.date ?? row.attendanceDate ?? row.attendance_date) },
          { label: "Check in", value: formatClock(row.check_in_at ?? row.checkInAt) },
          { label: "Check out", value: formatClock(row.check_out_at ?? row.checkOutAt) },
          ...(late || early
            ? [{ label: "Late / early", value: [late ? `${late}m late` : "", early ? `${early}m early` : ""].filter(Boolean).join(" · ") }]
            : []),
        ],
        actions: (
          <RecordActionButton label="View" icon={<EyeIcon className="size-3.5" />} onClick={() => setDetail(row)} iconOnly />
        ),
      };
    }
    return {
      key: `member-${rowId(row) || index}`,
      heading: name,
      badges: (
        <RecordBadges inline>
          <RecordStatusTag status={readString(row, ["status", "employmentStatus", "employment_status"], "ACTIVE")} />
        </RecordBadges>
      ),
      fields: [
        ...(number ? [{ label: "Employee no.", value: number }] : []),
        { label: "Position", value: readString(row, ["positionName", "position_name", "jobTitle", "job_title"], "—") },
        { label: "Department", value: readString(row, ["departmentName", "department_name"], "—") },
      ],
      actions: (
        <RecordActionButton label="View" icon={<EyeIcon className="size-3.5" />} onClick={() => openMember(row)} iconOnly />
      ),
    };
  });

  const period = activitySummary?.period as AdminRecord | null;
  const totals = activitySummary?.totals as AdminRecord | null;
  const pagination = activitySummary?.pagination as AdminRecord | null;

  function exportAttendance() {
    if (attendanceVersion !== getSessionSnapshot().credentialVersion || !filteredRows.length) return;
    downloadAttendanceCsv("team-attendance.csv", [
      { label: "Employee", value: employeeLabel },
      { label: "Employee number", value: (row) => row.employee_no },
      { label: "Date", value: (row) => row.attendance_date ?? row.date },
      { label: "Status", value: (row) => row.status },
      { label: "Check in", value: (row) => row.check_in_at },
      { label: "Check out", value: (row) => row.check_out_at },
      { label: "Late minutes", value: (row) => row.late_minutes },
      { label: "Early departure minutes", value: (row) => row.early_departure_minutes },
    ], filteredRows);
  }

  return (
    <SelfServicePage
      surface="plain"
      icon={meta.icon}
      title={meta.title}
      description={meta.description}
      actions={
        <FluentButton
          appearance="secondary"
          icon={loading ? <FluentLoadingIndicator className="size-4 animate-spin" /> : <ArrowClockwise20Regular />}
          onClick={() => void load()}
          disabled={loading}
        >
          Refresh
        </FluentButton>
      }
    >
      <SelfServiceStack>
        {activeTab === "attendance" ? (
          <ProfileStatGrid
            columns={6}
            items={[
              { label: "Records", value: loading ? "…" : attendance.length, hint: dateFrom || dateTo ? `${dateFrom || "…"} – ${dateTo || "…"}` : "Latest 50" },
              { label: "Present", value: loading ? "…" : attendanceCounts.present, tone: "success" },
              { label: "Late", value: loading ? "…" : attendanceCounts.late, tone: attendanceCounts.late ? "warning" : "neutral" },
              { label: "Absent", value: loading ? "…" : attendanceCounts.absent, tone: attendanceCounts.absent ? "danger" : "neutral" },
              { label: "On leave", value: loading ? "…" : attendanceCounts.leave, tone: "primary" },
              { label: "Other", value: loading ? "…" : attendanceCounts.other },
            ]}
          />
        ) : null}
        {activeTab === "activity-summary" ? (
          <ProfileStatGrid
            items={[
              { label: "Team members", value: readNumber(totals, ["team_members"]) ?? 0 },
              { label: "Eligible days", value: readNumber(totals, ["eligible_days"]) ?? 0 },
              { label: "Missing days", value: readNumber(totals, ["missing_days"]) ?? 0, tone: (readNumber(totals, ["missing_days"]) ?? 0) ? "warning" : "neutral" },
              {
                label: "Planned / completed",
                value: `${readNumber(totals, ["planned_activities"]) ?? 0} / ${readNumber(totals, ["completed_activities"]) ?? 0}`,
                hint: [readString(period, ["date_from"], ""), readString(period, ["date_to"], "")].filter(Boolean).join(" – ") || null,
              },
            ]}
          />
        ) : null}

        <section className="min-w-0">
          <ProfileSectionHeader
            title={meta.sectionTitle}
            count={loading ? undefined : filteredRows.length}
            description={loading ? "Loading…" : undefined}
            view={supportsCards ? recordView : undefined}
            onViewChange={supportsCards ? setRecordView : undefined}
          />
          <div className="mb-3 flex flex-wrap items-end gap-3">
            {activeTab === "members" ? (
              <>
                <SearchToggleField value={search} onChange={setSearch} placeholder="Search team" />
                <label className="flex h-9 items-center gap-2 text-sm">
                  <Checkbox checked={directOnly} onCheckedChange={(next) => setDirectOnly(Boolean(next))} />
                  Direct reports only
                </label>
              </>
            ) : null}
            {activeTab === "attendance" || activeTab === "activity-summary" || activeTab === "actions" ? (
              <SearchToggleField value={search} onChange={setSearch} placeholder="Search records" />
            ) : null}
            {activeTab === "attendance" ? (
              <>
                <FormField label="From" className="w-full sm:w-40">
                  <DateInput className="max-w-none" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
                </FormField>
                <FormField label="To" className="w-full sm:w-40">
                  <DateInput className="max-w-none" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
                </FormField>
                <FluentButton appearance="secondary" onClick={exportAttendance} disabled={loading || !filteredRows.length}>
                  Export CSV
                </FluentButton>
              </>
            ) : null}
            {activeTab === "activity-summary" ? (
              <>
                <FormField label="Period" className="w-full sm:w-44">
                  <FluentSelect
                    ariaLabel="Summary period"
                    className="w-full"
                    value={summaryPeriodType}
                    onChange={setSummaryPeriodType}
                    options={[
                      { value: "WEEKLY", label: "Calendar week" },
                      { value: "MONTHLY", label: "Calendar month" },
                    ]}
                  />
                </FormField>
                <FormField label="Anchor date" className="w-full sm:w-40">
                  <DateInput className="max-w-none" value={summaryAnchorDate} onChange={(event) => setSummaryAnchorDate(event.target.value)} />
                </FormField>
              </>
            ) : null}
            {activeTab === "actions" ? (
              <FormField label="Status" className="w-full sm:w-40">
                <FluentSelect
                  ariaLabel="Action status"
                  className="w-full"
                  value={actionStatus}
                  placeholder="All statuses"
                  onChange={setActionStatus}
                  options={[
                    { value: "", label: "All statuses" },
                    { value: "OPEN", label: "Open" },
                    { value: "PENDING", label: "Pending" },
                    { value: "DONE", label: "Done" },
                  ]}
                />
              </FormField>
            ) : null}
          </div>
          {activeTab === "attendance" && attendance.length ? (
            <div className="mb-3">
              <RecordFilterChips<AttendanceBucket>
                ariaLabel="Filter by attendance status"
                value={attendanceFilter}
                onChange={setAttendanceFilter}
                options={[
                  { value: "", label: "All", count: attendance.length },
                  { value: "present", label: "Present", count: attendanceCounts.present },
                  { value: "late", label: "Late", count: attendanceCounts.late },
                  { value: "absent", label: "Absent", count: attendanceCounts.absent },
                  { value: "leave", label: "On leave", count: attendanceCounts.leave },
                ]}
              />
            </div>
          ) : null}
          {error ? (
            <div className="mb-3">
              <ProfileErrorState message={error} onRetry={() => void load()} />
            </div>
          ) : null}
          {showCards ? (
            loading ? (
              <ProfileLoadingState />
            ) : cardRecords.length ? (
              <ProfileRecordCollection title={meta.sectionTitle} view="cards" records={cardRecords} pageSize={24} />
            ) : (
              <ProfileRecordEmpty title={meta.sectionTitle} message={meta.empty} />
            )
          ) : (
            <ResizableTable
              title={meta.sectionTitle}
              data={filteredRows}
              columns={columns}
              loading={loading}
              itemsPerPage={activeTab === "activity-summary" ? 25 : 20}
              showExport={false}
              storageKey={`manager-${activeTab}`}
              emptyContent={<ProfileRecordEmpty title={meta.sectionTitle} message={meta.empty} />}
              onRowSelect={(_, row) => {
                if (!row) return;
                openMember(row);
              }}
            />
          )}
          {activeTab === "activity-summary" ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
              <span>
                Page {readNumber(pagination, ["page"]) ?? 1} of {readNumber(pagination, ["total_pages"]) ?? 0} ·{" "}
                {readNumber(pagination, ["total"]) ?? 0} team members
              </span>
              <div className="flex gap-2">
                <FluentButton
                  appearance="secondary"
                  size="small"
                  disabled={activitySummaryPage <= 1 || loading}
                  onClick={() => setActivitySummaryPage((page) => Math.max(1, page - 1))}
                >
                  Previous
                </FluentButton>
                <FluentButton
                  appearance="secondary"
                  size="small"
                  disabled={activitySummaryPage >= (readNumber(pagination, ["total_pages"]) ?? 0) || loading}
                  onClick={() => setActivitySummaryPage((page) => page + 1)}
                >
                  Next
                </FluentButton>
              </div>
            </div>
          ) : null}
        </section>
      </SelfServiceStack>
      {detailDialog}
    </SelfServicePage>
  );
}
