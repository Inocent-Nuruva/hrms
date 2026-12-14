"use client";

import * as React from "react";
import {
  Add16Regular,
  Database20Regular,
  Delete16Regular,
  LockClosed20Regular,
} from "@fluentui/react-icons";
import {
  createAttendanceRetentionHold,
  getAttendanceRetentionGovernanceReadiness,
  listAttendanceRetentionHolds,
  listAttendanceRetentionPurgeApprovals,
  listAttendanceLocationAccessLogs,
  releaseAttendanceRetentionHold,
  requestAttendanceRetentionPurgeApproval,
  reviewAttendanceRetentionPurgeApproval,
  type AdminRecord,
} from "@/lib/admin-api";
import {
  ProfileStatGrid,
  RecordFilterChips,
  RecordStatusTag,
} from "@/components/dashboard/employee-profile/profile-kit";
import {
  PageShellFilters,
  PageShellRefreshButton,
} from "@/components/dashboard/page-shell";
import { AppDrawer } from "@/components/ui/app-drawer";
import { Button } from "@/components/ui/button";
import { FluentSelect } from "@/components/ui/fluent-select";
import { IconBadge } from "@/components/ui/icon-badge";
import { Input } from "@/components/ui/input";
import { ResizableTable, type Column } from "@/components/ui/resizable-table";
import { Textarea } from "@/components/ui/textarea";

type Category =
  | "RAW_HIKVISION_LOG"
  | "MOBILE_SELFIE"
  | "ATTENDANCE_LOCATION"
  | "FIELD_VISIT_LOCATION";

type ListView = "holds" | "approvals" | "locations";

const HOLD_CATEGORY_OPTIONS = [
  { value: "RAW_HIKVISION_LOG", label: "Raw Hikvision log" },
  { value: "MOBILE_SELFIE", label: "Mobile punch selfie" },
  { value: "ATTENDANCE_LOCATION", label: "Attendance location data" },
  { value: "FIELD_VISIT_LOCATION", label: "Field visit location data" },
];

const PURGE_CATEGORY_OPTIONS = [
  { value: "RAW_HIKVISION_LOG", label: "Raw Hikvision logs" },
  { value: "MOBILE_SELFIE", label: "Mobile selfies" },
  { value: "ATTENDANCE_LOCATION", label: "Attendance location data" },
  { value: "FIELD_VISIT_LOCATION", label: "Field visit location data" },
];

function records(input: unknown): AdminRecord[] {
  return Array.isArray(input)
    ? input.filter(
        (row): row is AdminRecord => typeof row === "object" && row !== null,
      )
    : [];
}

function display(record: AdminRecord, key: string) {
  const value = record[key];
  return value === undefined || value === null || value === ""
    ? "—"
    : String(value);
}

function categoryLabel(value: unknown) {
  return (
    HOLD_CATEGORY_OPTIONS.find((option) => option.value === value)?.label ??
    (value ? String(value) : "—")
  );
}

function DetailList({ items }: { items: Array<[string, React.ReactNode]> }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
      {items.map(([label, text]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="mt-0.5 wrap-break-word font-medium text-foreground">
            {text}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function FormField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="grid gap-1.5 text-sm">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

const TABLE_PROPS = {
  compact: true,
  modern: true,
  fluent: true,
  showToolbar: false,
  showSort: false,
  showExport: false,
  itemsPerPage: 20,
  frameClassName: "rounded-none border-0 shadow-none",
} as const;

function EmptyList({ text }: { text: string }) {
  return (
    <div className="flex min-h-32 flex-col items-center justify-center gap-3 whitespace-normal px-6 py-8 text-center">
      <IconBadge icon={Database20Regular} size="empty" tone="muted" />
      <p className="text-sm font-semibold text-foreground">{text}</p>
    </div>
  );
}

/** Legal holds, purge approvals and location-access history for attendance evidence. */
export function AttendanceRetentionGovernance({
  token,
  canManage,
  canReview,
  canViewLocation,
  canReadGovernance,
}: {
  token: string;
  canManage: boolean;
  canReview: boolean;
  canViewLocation: boolean;
  canReadGovernance: boolean;
}) {
  const [readiness, setReadiness] = React.useState<AdminRecord>({});
  const [holds, setHolds] = React.useState<AdminRecord[]>([]);
  const [approvals, setApprovals] = React.useState<AdminRecord[]>([]);
  const [locationAccessLogs, setLocationAccessLogs] = React.useState<
    AdminRecord[]
  >([]);
  const [category, setCategory] = React.useState<Category>("RAW_HIKVISION_LOG");
  const [recordId, setRecordId] = React.useState("");
  const [holdReason, setHoldReason] = React.useState("");
  const [purgeCategory, setPurgeCategory] =
    React.useState<Category>("RAW_HIKVISION_LOG");
  const [retentionDays, setRetentionDays] = React.useState("180");
  const [purgeReason, setPurgeReason] = React.useState("");
  const [reasonById, setReasonById] = React.useState<Record<string, string>>(
    {},
  );
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [view, setView] = React.useState<ListView>(
    canReadGovernance ? "holds" : "locations",
  );
  const [drawer, setDrawer] = React.useState<
    | { kind: "hold-form" }
    | { kind: "purge-form" }
    | { kind: "hold"; id: string }
    | { kind: "approval"; id: string }
    | null
  >(null);

  const refresh = React.useCallback(async () => {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const [status, holdRows, approvalRows, locationRows] = await Promise.all([
        canReadGovernance
          ? getAttendanceRetentionGovernanceReadiness(token)
          : Promise.resolve(null),
        canReadGovernance
          ? listAttendanceRetentionHolds(token)
          : Promise.resolve([]),
        canReadGovernance
          ? listAttendanceRetentionPurgeApprovals(token)
          : Promise.resolve([]),
        canViewLocation
          ? listAttendanceLocationAccessLogs(token)
          : Promise.resolve([]),
      ]);
      const readinessStatus = status ?? {};
      setReadiness(readinessStatus);
      setHolds(records(holdRows));
      setApprovals(records(approvalRows));
      setLocationAccessLogs(records(locationRows));
      const defaultDays =
        purgeCategory === "RAW_HIKVISION_LOG"
          ? readinessStatus.raw_log_retention_days
          : purgeCategory === "MOBILE_SELFIE"
            ? readinessStatus.selfie_retention_days
            : purgeCategory === "ATTENDANCE_LOCATION"
              ? readinessStatus.location_retention_days
              : readinessStatus.field_location_retention_days;
      if (typeof defaultDays === "number" && defaultDays > 0)
        setRetentionDays(String(defaultDays));
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not load attendance retention controls.",
      );
    } finally {
      setBusy(false);
    }
  }, [canReadGovernance, canViewLocation, purgeCategory, token]);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  const runAction = async (
    action: () => Promise<unknown>,
    success: string,
  ): Promise<boolean> => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      setNotice(success);
      await refresh();
      return true;
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The attendance retention action failed.",
      );
      return false;
    } finally {
      setBusy(false);
    }
  };

  const closeDrawer = () => {
    setDrawer(null);
    setError(null);
  };

  const submitHold = (event: React.FormEvent) => {
    event.preventDefault();
    const id = Number(recordId);
    if (!Number.isInteger(id) || id < 1) {
      setError("Enter a valid attendance record ID.");
      return;
    }
    if (holdReason.trim().length < 5) {
      setError("Enter a legal-hold reason with at least 5 characters.");
      return;
    }
    void runAction(
      () =>
        createAttendanceRetentionHold(token, {
          category,
          recordId: id,
          reason: holdReason.trim(),
        }),
      "Legal hold recorded.",
    ).then((ok) => {
      if (ok) setDrawer(null);
    });
    setRecordId("");
    setHoldReason("");
  };

  const submitPurge = (event: React.FormEvent) => {
    event.preventDefault();
    if (purgeReason.trim().length < 10) {
      setError("Enter a purge request reason with at least 10 characters.");
      return;
    }
    void runAction(
      () =>
        requestAttendanceRetentionPurgeApproval(token, {
          category: purgeCategory,
          retentionDays: Number(retentionDays),
          reason: purgeReason.trim(),
        }),
      "One-time purge approval request submitted. A different operator must review it.",
    ).then((ok) => {
      if (ok) setDrawer(null);
    });
    setPurgeReason("");
  };

  const canEdit = canManage && canReadGovernance;
  const selectedHold =
    drawer?.kind === "hold"
      ? holds.find((hold) => String(hold.id ?? "") === drawer.id) ?? null
      : null;
  const selectedApproval =
    drawer?.kind === "approval"
      ? approvals.find((row) => String(row.id ?? "") === drawer.id) ?? null
      : null;

  const views = [
    ...(canReadGovernance
      ? [
          { value: "holds" as const, label: "Legal holds", count: holds.length },
          { value: "approvals" as const, label: "Purge requests", count: approvals.length },
        ]
      : []),
    ...(canViewLocation
      ? [{ value: "locations" as const, label: "Location access", count: locationAccessLogs.length }]
      : []),
  ];

  const holdColumns: Column<AdminRecord>[] = [
    {
      key: "record",
      label: "Record",
      defaultWidth: 220,
      render: (hold) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-foreground">{categoryLabel(hold.category)}</div>
          <div className="truncate text-xs text-muted-foreground">#{display(hold, "recordId")}</div>
        </div>
      ),
    },
    {
      key: "active",
      label: "Status",
      defaultWidth: 110,
      render: (hold) => <RecordStatusTag status={hold.active === true ? "Active" : "Released"} />,
    },
    { key: "reason", label: "Reason", defaultWidth: 280, render: (hold) => <span className="truncate">{display(hold, "reason")}</span> },
  ];

  const approvalColumns: Column<AdminRecord>[] = [
    {
      key: "category",
      label: "Category",
      defaultWidth: 200,
      render: (row) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-foreground">{categoryLabel(row.category)}</div>
          <div className="truncate text-xs text-muted-foreground">{display(row, "retentionDays")} days</div>
        </div>
      ),
    },
    { key: "status", label: "Status", defaultWidth: 110, render: (row) => <RecordStatusTag status={display(row, "status")} /> },
    { key: "requestedByCompanyUserId", label: "Requested by", defaultWidth: 120, render: (row) => display(row, "requestedByCompanyUserId") },
    { key: "reason", label: "Reason", defaultWidth: 260, render: (row) => <span className="truncate">{display(row, "reason")}</span> },
  ];

  const locationColumns: Column<AdminRecord>[] = [
    { key: "accessType", label: "Access", defaultWidth: 130, render: (row) => <span className="font-medium text-foreground">{display(row, "accessType")}</span> },
    { key: "actorCompanyUserId", label: "Actor", defaultWidth: 90, render: (row) => display(row, "actorCompanyUserId") },
    { key: "employeeId", label: "Employee", defaultWidth: 90, render: (row) => display(row, "employeeId") },
    { key: "recordCount", label: "Records", defaultWidth: 80, numeric: true, render: (row) => display(row, "recordCount") },
    { key: "purpose", label: "Purpose", defaultWidth: 200, render: (row) => <span className="truncate">{display(row, "purpose")}</span> },
    { key: "accessedAt", label: "Accessed", defaultWidth: 160, render: (row) => <span className="whitespace-nowrap tabular-nums">{display(row, "accessedAt")}</span> },
  ];

  const purgeFlag = (key: string) =>
    readiness[key] === true ? "Purge enabled" : "Purge off";

  return (
    <div className="min-w-0">
      <PageShellFilters
        summary={notice ? <span role="status" className="text-emerald-700 dark:text-emerald-300">{notice}</span> : null}
        actions={
          <>
            {canEdit ? (
              <>
                <Button type="button" appearance="secondary" size="small" className="!min-h-8" icon={<LockClosed20Regular />} onClick={() => { setError(null); setDrawer({ kind: "hold-form" }); }}>
                  Place hold
                </Button>
                <Button type="button" appearance="secondary" size="small" className="!min-h-8" icon={<Add16Regular />} onClick={() => { setError(null); setDrawer({ kind: "purge-form" }); }}>
                  Request purge
                </Button>
              </>
            ) : null}
            <PageShellRefreshButton onClick={() => void refresh()} loading={busy} label="Refresh retention safeguards" />
          </>
        }
      />

      {error && drawer === null ? (
        <p role="alert" className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700 sm:px-6 dark:border-rose-900/60 dark:bg-rose-950/25 dark:text-rose-300">
          {error}
        </p>
      ) : null}

      <div className="grid gap-4 px-4 py-4 sm:px-6">
        {canReadGovernance ? (
          <ProfileStatGrid
            items={[
              { label: "Raw Hikvision", value: `${display(readiness, "raw_log_retention_days")} days`, hint: purgeFlag("raw_log_purge_enabled") },
              { label: "Mobile selfies", value: `${display(readiness, "selfie_retention_days")} days`, hint: purgeFlag("selfie_purge_enabled") },
              { label: "Attendance locations", value: `${display(readiness, "location_retention_days")} days`, hint: purgeFlag("location_purge_enabled") },
              { label: "Field visit locations", value: `${display(readiness, "field_location_retention_days")} days`, hint: purgeFlag("field_location_purge_enabled") },
            ]}
          />
        ) : null}
        {views.length > 1 ? (
          <RecordFilterChips ariaLabel="Retention records" options={views} value={view} onChange={setView} />
        ) : null}
      </div>

      <div className="border-t border-border">
        {view === "holds" && canReadGovernance ? (
          <ResizableTable<AdminRecord>
            {...TABLE_PROPS}
            title="Legal holds"
            data={holds}
            columns={holdColumns}
            getRowId={(row, index) => String(row.id ?? index)}
            loading={busy && holds.length === 0}
            onRowSelect={(_id, row) => { if (row) { setError(null); setDrawer({ kind: "hold", id: String(row.id ?? "") }); } }}
            storageKey="attendance-retention-holds"
            emptyContent={<EmptyList text="No retention holds recorded" />}
          />
        ) : null}
        {view === "approvals" && canReadGovernance ? (
          <ResizableTable<AdminRecord>
            {...TABLE_PROPS}
            title="Purge requests"
            data={approvals}
            columns={approvalColumns}
            getRowId={(row, index) => String(row.id ?? index)}
            loading={busy && approvals.length === 0}
            onRowSelect={(_id, row) => { if (row) { setError(null); setDrawer({ kind: "approval", id: String(row.id ?? "") }); } }}
            storageKey="attendance-retention-approvals"
            emptyContent={<EmptyList text="No purge requests recorded" />}
          />
        ) : null}
        {view === "locations" && canViewLocation ? (
          <ResizableTable<AdminRecord>
            {...TABLE_PROPS}
            title="Location access"
            data={locationAccessLogs}
            columns={locationColumns}
            getRowId={(row, index) => String(row.id ?? index)}
            loading={busy && locationAccessLogs.length === 0}
            storageKey="attendance-retention-locations"
            emptyContent={<EmptyList text="No attendance location reads recorded" />}
          />
        ) : null}
      </div>

      <AppDrawer
        open={drawer?.kind === "hold-form"}
        onOpenChange={(open) => { if (!open) closeDrawer(); }}
        size="sm"
        icon={<LockClosed20Regular />}
        title="Place a legal hold"
        busy={busy}
        dirty={Boolean(recordId || holdReason)}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={closeDrawer} disabled={busy}>Cancel</Button>
            <Button type="submit" form="attendance-retention-hold-form" disabled={busy}>Place hold</Button>
          </div>
        }
      >
        <form id="attendance-retention-hold-form" className="grid gap-4" onSubmit={submitHold}>
          {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
          <FormField label="Category">
            <FluentSelect ariaLabel="Retention hold category" value={category} onChange={(value) => setCategory(value as Category)} options={HOLD_CATEGORY_OPTIONS} />
          </FormField>
          <FormField label="Source record ID">
            <Input type="number" min={1} value={recordId} onChange={(event) => setRecordId(event.target.value)} placeholder="Source record ID" />
          </FormField>
          <FormField label="Reason">
            <Textarea value={holdReason} onChange={(event) => setHoldReason(event.target.value)} maxLength={1000} required placeholder="Legal or investigation reference and reason" className="min-h-20 text-sm" />
          </FormField>
        </form>
      </AppDrawer>

      <AppDrawer
        open={drawer?.kind === "purge-form"}
        onOpenChange={(open) => { if (!open) closeDrawer(); }}
        size="sm"
        icon={<Delete16Regular />}
        title="Request one purge run"
        description="A different operator must approve it."
        busy={busy}
        dirty={Boolean(purgeReason)}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={closeDrawer} disabled={busy}>Cancel</Button>
            <Button type="submit" form="attendance-retention-purge-form" disabled={busy}>Request approval</Button>
          </div>
        }
      >
        <form id="attendance-retention-purge-form" className="grid gap-4" onSubmit={submitPurge}>
          {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
          <FormField label="Category">
            <FluentSelect ariaLabel="Purge category" value={purgeCategory} onChange={(value) => setPurgeCategory(value as Category)} options={PURGE_CATEGORY_OPTIONS} />
          </FormField>
          <FormField label="Retention period (days)">
            <Input type="number" min={1} max={3650} value={retentionDays} onChange={(event) => setRetentionDays(event.target.value)} aria-label="Approved retention period in days" />
          </FormField>
          <FormField label="Reason">
            <Textarea value={purgeReason} onChange={(event) => setPurgeReason(event.target.value)} maxLength={1000} required placeholder="Business/privacy approval reference and requested deletion scope" className="min-h-20 text-sm" />
          </FormField>
        </form>
      </AppDrawer>

      <AppDrawer
        open={selectedHold !== null}
        onOpenChange={(open) => { if (!open) closeDrawer(); }}
        size="sm"
        icon={<LockClosed20Regular />}
        title="Legal hold"
        headerAside={selectedHold ? <RecordStatusTag status={selectedHold.active === true ? "Active" : "Released"} /> : null}
        busy={busy}
        footer={selectedHold && selectedHold.active === true && canManage ? (
          <div className="flex justify-end">
            <Button
              type="button"
              disabled={busy}
              onClick={() => {
                const id = String(selectedHold.id ?? "");
                void runAction(
                  () => releaseAttendanceRetentionHold(token, id, reasonById[id] ?? ""),
                  "Legal hold released.",
                ).then((ok) => { if (ok) setDrawer(null); });
              }}
            >
              Release hold
            </Button>
          </div>
        ) : undefined}
      >
        {selectedHold ? (
          <div className="grid gap-5">
            {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
            <DetailList
              items={[
                ["Category", categoryLabel(selectedHold.category)],
                ["Record", `#${display(selectedHold, "recordId")}`],
                ["Reason", display(selectedHold, "reason")],
              ]}
            />
            {selectedHold.active === true && canManage ? (
              <FormField label="Release reason">
                <Input
                  value={reasonById[String(selectedHold.id ?? "")] ?? ""}
                  onChange={(event) => {
                    const id = String(selectedHold.id ?? "");
                    setReasonById((previous) => ({ ...previous, [id]: event.target.value }));
                  }}
                  placeholder="Release reason"
                />
              </FormField>
            ) : null}
          </div>
        ) : null}
      </AppDrawer>

      <AppDrawer
        open={selectedApproval !== null}
        onOpenChange={(open) => { if (!open) closeDrawer(); }}
        size="sm"
        icon={<Database20Regular />}
        title="Purge request"
        headerAside={selectedApproval ? <RecordStatusTag status={display(selectedApproval, "status")} /> : null}
        busy={busy}
        footer={selectedApproval && String(selectedApproval.status ?? "").toUpperCase() === "PENDING" && canReview ? (
          <div className="flex justify-end gap-2">
            {(["REJECT", "APPROVE"] as const).map((decision) => (
              <Button
                key={decision}
                type="button"
                variant={decision === "REJECT" ? "outline" : "default"}
                disabled={busy}
                onClick={() => {
                  const id = String(selectedApproval.id ?? "");
                  void runAction(
                    () =>
                      reviewAttendanceRetentionPurgeApproval(token, id, {
                        decision,
                        note: reasonById[`approval-${id}`] ?? "",
                      }),
                    decision === "APPROVE"
                      ? "Purge request approved for a single run."
                      : "Purge request rejected.",
                  ).then((ok) => { if (ok) setDrawer(null); });
                }}
              >
                {decision === "APPROVE" ? "Approve" : "Reject"}
              </Button>
            ))}
          </div>
        ) : undefined}
      >
        {selectedApproval ? (
          <div className="grid gap-5">
            {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
            <DetailList
              items={[
                ["Category", categoryLabel(selectedApproval.category)],
                ["Retention", `${display(selectedApproval, "retentionDays")} days`],
                ["Requested by", display(selectedApproval, "requestedByCompanyUserId")],
                ["Reason", display(selectedApproval, "reason")],
              ]}
            />
            {String(selectedApproval.status ?? "").toUpperCase() === "PENDING" && canReview ? (
              <FormField label="Review note (required)">
                <Textarea
                  value={reasonById[`approval-${String(selectedApproval.id ?? "")}`] ?? ""}
                  onChange={(event) => {
                    const key = `approval-${String(selectedApproval.id ?? "")}`;
                    setReasonById((previous) => ({ ...previous, [key]: event.target.value }));
                  }}
                  placeholder="Review note (required)"
                  className="min-h-16 text-sm"
                />
              </FormField>
            ) : null}
          </div>
        ) : null}
      </AppDrawer>
    </div>
  );
}
