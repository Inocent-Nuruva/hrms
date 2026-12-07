"use client";

import { TableScrollContainer } from "@/components/common/table-scroll-container";

import * as React from "react";
import { Button, Card, Table, TableHeader, TableBody, TableRow, TableHeaderCell, TableCell, TeachingPopover, TeachingPopoverTrigger, TeachingPopoverSurface, TeachingPopoverHeader, TeachingPopoverBody, TeachingPopoverTitle, TeachingPopoverFooter } from "@fluentui/react-components";
import { Info20Regular, ArrowClockwise20Regular, Checkmark20Regular, Dismiss20Regular, Money20Regular, Settings20Regular, Wrench20Regular } from "@fluentui/react-icons";

function PayrollGuide({ title, children, inverse = false }: { title: string; children: React.ReactNode; inverse?: boolean }) {
  return (
    <TeachingPopover positioning="below-start">
      <TeachingPopoverTrigger>
        <Button appearance="subtle" size="small" className={inverse ? "!text-primary-foreground hover:!bg-primary-foreground/10" : undefined} icon={<Info20Regular />} aria-label={`About ${title}`} />
      </TeachingPopoverTrigger>
      <TeachingPopoverSurface>
        <TeachingPopoverHeader>Quick guide</TeachingPopoverHeader>
        <TeachingPopoverBody>
          <TeachingPopoverTitle>{title}</TeachingPopoverTitle>
          {children}
        </TeachingPopoverBody>
        <TeachingPopoverFooter primary="Got it" />
      </TeachingPopoverSurface>
    </TeachingPopover>
  );
}

import { FluentLoadingIndicator } from "@/components/common/FluentLoadingIndicator";
import { DateInput } from "@/components/ui/date-input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/fluent-toast-store";
import {
  StatusChip,
  actionButtonClass,
  asRecord,
  prettify,
  primaryButtonClass,
  readString,
  rowId,
  secondaryButtonClass,
} from "@/components/dashboard/talent-visuals";
import { AppDrawer } from "@/components/ui/app-drawer";
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useDashboardActor } from "@/hooks/use-dashboard-actor";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import {
  useForbiddenRouteGuard,
  useLeaveIfForbidden,
} from "@/hooks/use-forbidden-route-guard";
import { canAccessDashboardRoute, canPerformPermission } from "@/lib/dashboard-permissions";
import { readStoredSessionTokens } from "@/lib/session-client";
import {
  backfillEmployeeFinanceInterest,
  confirmEmployeeFinanceExitRecovery,
  createEmployeeFinanceDelegation,
  decideEmployeeFinanceAdjustment,
  decideEmployeeFinanceDeferment,
  decideEmployeeFinanceReschedule,
  getEmployeeFinanceSanctionTemplate,
  listEmployeeFinanceAdjustments,
  listEmployeeFinanceDelegations,
  listEmployeeFinanceExitRecoveries,
  listPendingEmployeeFinanceDeferments,
  listPendingEmployeeFinanceReschedules,
  previewEmployeeFinanceSanctionTemplate,
  revokeEmployeeFinanceDelegation,
  searchEmployeeFinanceDelegates,
  runEmployeeFinanceEscalationSweep,
  runEmployeeFinanceOverdueSweep,
  saveEmployeeFinanceSanctionTemplate,
  type AdminRecord,
} from "@/lib/admin-api";

export type FinanceServicingTab = "servicing" | "settings";

const APPROVAL_STAGES = ["MANAGER", "HR", "FINANCE", "MANAGEMENT"] as const;

function token() {
  return readStoredSessionTokens().accessToken.trim();
}

function errorText(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function Section({
  title,
  description,
  actions,
  guide = false,
  children,
}: {
  title: string;
  description?: string;
  guide?: boolean;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card className="min-w-0 !gap-0 !p-0">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="min-w-0 flex-[1_1_20rem] wrap-anywhere">
          <div className="flex items-center gap-2"><h2 className="text-sm font-semibold">{title}</h2>{guide && description ? <PayrollGuide title={title}>{description}</PayrollGuide> : null}</div>
          {description && !guide ? (
            <p className="text-xs text-muted-foreground">{description}</p>
          ) : null}
        </div>
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
      <div className="min-w-0 p-4">{children}</div>
    </Card>
  );
}

function SimpleTable({
  title,
  columns,
  rows,
  empty,
}: {
  title: string;
  columns: Array<{ key: string; label: string; numeric?: boolean; render: (row: AdminRecord) => React.ReactNode }>;
  rows: AdminRecord[];
  empty: string;
}) {
  if (!rows.length) {
    return <p className="text-sm text-muted-foreground">{empty}</p>;
  }
  return (
    <TableScrollContainer responsive role="region" aria-label={`${title} scroll area`} tabIndex={0}>
      <Table aria-label={title} className="min-w-[32rem] text-left text-sm">
        <TableHeader className="bg-muted text-xs text-muted-foreground">
          <TableRow>
            {columns.map((column) => (
              <TableHeaderCell key={column.key} scope="col" data-numeric={column.numeric || undefined}>
                {column.label}
              </TableHeaderCell>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody className="divide-y divide-border">
          {rows.map((row, index) => (
            <TableRow key={rowId(row) || index}>
              {columns.map((column) => (
                <TableCell key={column.key} data-numeric={column.numeric || undefined}>
                  {column.render(row)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableScrollContainer>
  );
}

type DecisionTarget = {
  kind: "deferment" | "reschedule" | "adjustment";
  row: AdminRecord;
  decision: "APPROVED" | "REJECTED";
};

export function FinanceServicingView({
  activeTab,
}: {
  activeTab: FinanceServicingTab;
}) {
  const actor = useDashboardActor();
  const canAccess =
    actor.ready &&
    canAccessDashboardRoute(
      `/dashboard/finance/${activeTab}`,
      actor.permissionLabels,
      actor.accessMode,
    );
  const leaveIfForbidden = useLeaveIfForbidden();
  useForbiddenRouteGuard(canAccess);

  const [loading, setLoading] = React.useState(false);
  const [busy, setBusy] = React.useState("");

  // Servicing queues
  const [deferments, setDeferments] = React.useState<AdminRecord[]>([]);
  const [reschedules, setReschedules] = React.useState<AdminRecord[]>([]);
  const [adjustments, setAdjustments] = React.useState<AdminRecord[]>([]);
  const [recoveries, setRecoveries] = React.useState<AdminRecord[]>([]);
  const [decision, setDecision] = React.useState<DecisionTarget | null>(null);
  const [decisionComments, setDecisionComments] = React.useState("");
  const [recoveryTarget, setRecoveryTarget] = React.useState<AdminRecord | null>(null);
  const [recoveryForm, setRecoveryForm] = React.useState<Record<string, string>>({});
  const [lastRun, setLastRun] = React.useState<AdminRecord | null>(null);

  // Settings
  const [template, setTemplate] = React.useState<Record<string, string>>({});
  const [placeholders, setPlaceholders] = React.useState<string[]>([]);
  const [templatePreview, setTemplatePreview] = React.useState("");
  const [delegations, setDelegations] = React.useState<AdminRecord[]>([]);
  const [delegationForm, setDelegationForm] = React.useState<Record<string, string>>({});
  const [delegationStages, setDelegationStages] = React.useState<string[]>([]);
  const [delegateUsers, setDelegateUsers] = React.useState<AdminRecord[]>([]);
  const [delegateQuery, setDelegateQuery] = React.useState("");
  const [selectedDelegate, setSelectedDelegate] = React.useState<AdminRecord>();
  const delegateSearch = useDebouncedValue(delegateQuery, 250);
  const canDelegate = actor.ready && canPerformPermission(actor.permissionLabels, "employee_finance:delegations");

  React.useEffect(() => {
    if (activeTab !== "settings" || !canDelegate || !token()) return;
    let active = true;
    searchEmployeeFinanceDelegates(token(), delegateSearch).then((rows) => {
      if (active) setDelegateUsers(rows);
    }).catch(() => {
      if (active) toast.error("Delegates could not be loaded.");
    });
    return () => { active = false; };
  }, [activeTab, canDelegate, delegateSearch]);

  const loadServicing = React.useCallback(async () => {
    const accessToken = token();
    if (!accessToken) return;
    setLoading(true);
    const results = await Promise.allSettled([
      listPendingEmployeeFinanceDeferments(accessToken),
      listPendingEmployeeFinanceReschedules(accessToken),
      listEmployeeFinanceAdjustments(accessToken),
      listEmployeeFinanceExitRecoveries(accessToken),
    ]);
    const [deferred, rescheduled, adjusted, recovered] = results;
    setDeferments(deferred.status === "fulfilled" ? deferred.value : []);
    setReschedules(rescheduled.status === "fulfilled" ? rescheduled.value : []);
    setAdjustments(adjusted.status === "fulfilled" ? adjusted.value : []);
    setRecoveries(recovered.status === "fulfilled" ? recovered.value : []);
    const failed = results.find((result) => result.status === "rejected");
    if (failed && failed.status === "rejected" && leaveIfForbidden(failed.reason)) {
      setLoading(false);
      return;
    }
    setLoading(false);
  }, [leaveIfForbidden]);

  const loadSettings = React.useCallback(async () => {
    const accessToken = token();
    if (!accessToken) return;
    setLoading(true);
    const [templateResult, delegationResult] = await Promise.allSettled([
      getEmployeeFinanceSanctionTemplate(accessToken),
      listEmployeeFinanceDelegations(accessToken),
    ]);
    if (templateResult.status === "fulfilled") {
      const payload = asRecord(templateResult.value);
      const current = asRecord(payload?.template);
      setTemplate({
        letterhead: readString(current, ["letterhead"], ""),
        body: readString(current, ["body"], readString(payload, ["default_body"], "")),
        signatory_name: readString(current, ["signatoryName", "signatory_name"], ""),
        signatory_title: readString(current, ["signatoryTitle", "signatory_title"], ""),
      });
      const keys = payload?.placeholders;
      setPlaceholders(Array.isArray(keys) ? keys.map(String) : []);
    }
    setDelegations(
      delegationResult.status === "fulfilled" ? delegationResult.value : [],
    );
    setLoading(false);
  }, []);

  React.useEffect(() => {
    if (!canAccess) return;
    if (activeTab === "servicing") void loadServicing();
    if (activeTab === "settings") void loadSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, canAccess]);

  async function run(key: string, task: () => Promise<unknown>, success: string) {
    setBusy(key);
    try {
      const result = await task();
      toast.success(success);
      return result;
    } catch (error) {
      toast.error(errorText(error, "Action failed."));
      return null;
    } finally {
      setBusy("");
    }
  }

  async function submitDecision() {
    if (!decision) return;
    const id = rowId(decision.row);
    const payload = {
      decision: decision.decision,
      comments: decisionComments.trim() || undefined,
    };
    const task =
      decision.kind === "deferment"
        ? () => decideEmployeeFinanceDeferment(token(), id, payload)
        : decision.kind === "reschedule"
          ? () => decideEmployeeFinanceReschedule(token(), id, payload)
          : () => decideEmployeeFinanceAdjustment(token(), id, payload);
    const done = await run(
      `decision-${id}`,
      task,
      decision.decision === "APPROVED" ? "Approved." : "Rejected.",
    );
    if (done) {
      setDecision(null);
      setDecisionComments("");
      await loadServicing();
    }
  }

  async function submitRecovery() {
    if (!recoveryTarget) return;
    const done = await run(
      "recovery",
      () =>
        confirmEmployeeFinanceExitRecovery(token(), rowId(recoveryTarget), {
          amount: recoveryForm.amount,
          payment_reference: recoveryForm.payment_reference || undefined,
          payment_date: recoveryForm.payment_date || undefined,
        }),
      "Recovery posted to the loan.",
    );
    if (done) {
      setRecoveryTarget(null);
      await loadServicing();
    }
  }

  const decisionButtons = (kind: DecisionTarget["kind"], row: AdminRecord) => (
    <div className="flex flex-wrap gap-1">
      <button
        type="button"
        className={actionButtonClass}
        onClick={() => setDecision({ kind, row, decision: "APPROVED" })}
      >
        Approve
      </button>
      <button
        type="button"
        className={actionButtonClass}
        onClick={() => setDecision({ kind, row, decision: "REJECTED" })}
      >
        Reject
      </button>
    </div>
  );

  if (!canAccess) return null;

  const pendingAdjustments = adjustments.filter(
    (row) => readString(row, ["status"]).toUpperCase() === "PENDING",
  );
  const decidedAdjustments = adjustments.filter(
    (row) => readString(row, ["status"]).toUpperCase() !== "PENDING",
  );

  return (
    <>
    <PageShell surface="plain">
      <PageShellHeader
        icon={activeTab === "servicing" ? Wrench20Regular : Settings20Regular}
        title={
          activeTab === "servicing" ? "Loan servicing" : "Loan settings"
        }
        description={
          activeTab === "servicing"
            ? "Approve deferments, reschedules, penalties, waivers, write-offs, and exit recoveries. Requests need a second person to approve."
            : "Sanction letter wording and approval delegation while approvers are away."
        }
        stats={
          activeTab === "servicing"
            ? [
                { label: "Deferments waiting", value: deferments.length },
                { label: "Reschedules waiting", value: reschedules.length },
                { label: "Adjustments waiting", value: pendingAdjustments.length },
                {
                  label: "Open exit recoveries",
                  value: recoveries.filter((row) =>
                    ["OPEN", "PARTIALLY_RECOVERED"].includes(
                      readString(row, ["status"]).toUpperCase(),
                    ),
                  ).length,
                },
              ]
            : undefined
        }
        actions={
          <Button
            type="button"
            appearance="secondary"
            disabled={loading}
            onClick={() =>
              activeTab === "servicing"
                ? void loadServicing()
                : void loadSettings()
            }
          >
            {loading ? (
              <FluentLoadingIndicator className="size-4 animate-spin" />
            ) : (
              <ArrowClockwise20Regular />
            )}
            Refresh
          </Button>
        }
      />
      <PageShellBody className="space-y-4">
      {activeTab === "servicing" ? (
        <>
          <Section
            title="Scheduled jobs"
            description="These run automatically every night (overdue) and every hour (approval reminders). Run them now if you need fresh figures."
            actions={
              <>
                <button
                  type="button"
                  className={actionButtonClass}
                  disabled={busy === "overdue"}
                  onClick={async () => {
                    const result = await run("overdue", () => runEmployeeFinanceOverdueSweep(token()), "Overdue check finished.");
                    setLastRun(asRecord(result));
                    await loadServicing();
                  }}
                >
                  Check overdue now
                </button>
                <button
                  type="button"
                  className={actionButtonClass}
                  disabled={busy === "escalation"}
                  onClick={async () => {
                    const result = await run("escalation", () => runEmployeeFinanceEscalationSweep(token()), "Approval reminders sent.");
                    setLastRun(asRecord(result));
                  }}
                >
                  Send approval reminders
                </button>
                <button
                  type="button"
                  className={actionButtonClass}
                  disabled={busy === "backfill"}
                  onClick={async () => {
                    const result = await run("backfill", () => backfillEmployeeFinanceInterest(token(), true), "Interest check finished.");
                    setLastRun(asRecord(result));
                  }}
                >
                  Check older loans for missing interest
                </button>
              </>
            }
          >
            {lastRun ? (
              <div className="space-y-2 text-sm">
                <pre className="max-h-48 overflow-auto rounded-md bg-muted p-3 text-xs">
                  {JSON.stringify(lastRun, null, 2)}
                </pre>
                {lastRun.dry_run === true && Number(lastRun.account_count ?? 0) > 0 ? (
                  <button
                    type="button"
                    className={primaryButtonClass}
                    disabled={busy === "backfill-apply"}
                    onClick={async () => {
                      const result = await run(
                        "backfill-apply",
                        () => backfillEmployeeFinanceInterest(token(), false),
                        "Missing interest booked.",
                      );
                      setLastRun(asRecord(result));
                    }}
                  >
                    Book missing interest on {String(lastRun.account_count)} loans
                  </button>
                ) : null}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No job run in this session.</p>
            )}
          </Section>

          <Section title="Deferment requests" description="Moving an instalment to after the last scheduled instalment.">
            <SimpleTable
              title="Deferment requests"
              rows={deferments}
              empty="No deferments waiting."
              columns={[
                { key: "account", label: "Account", render: (row) => readString(row, ["accountId", "account_id"]) },
                { key: "due", label: "Current due date", render: (row) => readString(row, ["originalDueDate", "original_due_date"]) },
                { key: "reason", label: "Reason", render: (row) => readString(row, ["reason"]) },
                { key: "requested", label: "Requested", render: (row) => readString(row, ["createdAt", "created_at"]).slice(0, 10) },
                { key: "actions", label: "Actions", render: (row) => decisionButtons("deferment", row) },
              ]}
            />
          </Section>

          <Section title="Reschedule requests" description="The approver sees the replacement schedule before anything changes.">
            <SimpleTable
              title="Reschedule requests"
              rows={reschedules}
              empty="No reschedules waiting."
              columns={[
                { key: "account", label: "Account", render: (row) => readString(row, ["accountId", "account_id"]) },
                {
                  key: "term",
                  label: "Term",
                  render: (row) =>
                    `${readString(row, ["oldTermMonths", "old_term_months"], "?")} → ${readString(row, ["newTermMonths", "new_term_months"])} months`,
                },
                {
                  key: "preview",
                  label: "New schedule",
                  render: (row) => {
                    const previewRow = asRecord(row.schedulePreview ?? row.schedule_preview);
                    return (
                      <div className="text-xs">
                        <p>Instalment {readString(previewRow, ["new_installment"], "—")}</p>
                        <p className="text-muted-foreground">
                          Principal {readString(previewRow, ["outstanding_principal"], "—")} · interest rebate{" "}
                          {readString(previewRow, ["unearned_interest_rebate"], "0.00")} · new interest{" "}
                          {readString(previewRow, ["new_interest_total"], "0.00")}
                        </p>
                      </div>
                    );
                  },
                },
                { key: "reason", label: "Reason", render: (row) => readString(row, ["reason"]) },
                { key: "actions", label: "Actions", render: (row) => decisionButtons("reschedule", row) },
              ]}
            />
          </Section>

          <Section title="Penalties, waivers, and write-offs" description="Raised by Finance or by the overdue rule; posted only after approval.">
            <SimpleTable
              title="Pending adjustments"
              rows={pendingAdjustments}
              empty="No adjustments waiting."
              columns={[
                { key: "type", label: "Type", render: (row) => prettify(readString(row, ["adjustmentType", "adjustment_type"])) },
                { key: "account", label: "Account", render: (row) => readString(row, ["accountId", "account_id"]) },
                {
                  key: "amount",
                  label: "Amount",
                  render: (row) =>
                    [
                      ["principal", readString(row, ["principalAmount", "principal_amount"], "0.00")],
                      ["interest", readString(row, ["interestAmount", "interest_amount"], "0.00")],
                      ["fees", readString(row, ["feeAmount", "fee_amount"], "0.00")],
                    ]
                      .filter(([, value]) => Number(value) > 0)
                      .map(([label, value]) => `${label} ${value}`)
                      .join(", ") || "—",
                },
                { key: "source", label: "Source", render: (row) => prettify(readString(row, ["source"])) },
                { key: "reason", label: "Reason", render: (row) => readString(row, ["reason"]) },
                { key: "actions", label: "Actions", render: (row) => decisionButtons("adjustment", row) },
              ]}
            />
            {decidedAdjustments.length ? (
              <details className="mt-4">
                <summary className="cursor-pointer text-sm text-muted-foreground">
                  Decided adjustments ({decidedAdjustments.length})
                </summary>
                <div className="mt-2">
                  <SimpleTable
                    title="Decided adjustments"
                    rows={decidedAdjustments}
                    empty=""
                    columns={[
                      { key: "type", label: "Type", render: (row) => prettify(readString(row, ["adjustmentType", "adjustment_type"])) },
                      { key: "account", label: "Account", render: (row) => readString(row, ["accountId", "account_id"]) },
                      { key: "status", label: "Status", render: (row) => <StatusChip value={readString(row, ["status"])} /> },
                      { key: "reason", label: "Reason", render: (row) => readString(row, ["reason"]) },
                    ]}
                  />
                </div>
              </details>
            ) : null}
          </Section>

          <Section title="Exit recoveries" description="Loans of leavers, recovered from the final settlement. Record what was actually deducted.">
            <SimpleTable
              title="Exit recoveries"
              rows={recoveries}
              empty="No exit recoveries."
              columns={[
                { key: "offboarding", label: "Offboarding", render: (row) => readString(row, ["offboardingRequestId", "offboarding_request_id"]) },
                { key: "account", label: "Account", render: (row) => readString(asRecord(row.snapshot), ["account_no"], readString(row, ["accountId"])) },
                { key: "due", label: "To recover", numeric: true, render: (row) => readString(row, ["recoveryAmount", "recovery_amount"]) },
                { key: "done", label: "Recovered", numeric: true, render: (row) => readString(row, ["recoveredAmount", "recovered_amount"], "0.00") },
                { key: "status", label: "Status", render: (row) => <StatusChip value={readString(row, ["status"], "OPEN")} /> },
                {
                  key: "actions",
                  label: "Actions",
                  render: (row) =>
                    ["OPEN", "PARTIALLY_RECOVERED"].includes(readString(row, ["status"], "OPEN").toUpperCase()) ? (
                      <button
                        type="button"
                        className={actionButtonClass}
                        onClick={() => {
                          setRecoveryTarget(row);
                          setRecoveryForm({ payment_date: new Date().toISOString().slice(0, 10) });
                        }}
                      >
                        Record recovery
                      </button>
                    ) : null,
                },
              ]}
            />
          </Section>
        </>
      ) : null}

      {activeTab === "settings" ? (
        <>
          <Section
            title="Sanction letter template"
            description="Used for letters issued from now on. Letters already issued keep the wording they were approved with."
            actions={
              <>
                <button
                  type="button"
                  className={actionButtonClass}
                  disabled={!template.body || busy === "template-preview"}
                  onClick={async () => {
                    const result = await run(
                      "template-preview",
                      () => previewEmployeeFinanceSanctionTemplate(token(), template.body ?? ""),
                      "Preview ready.",
                    );
                    setTemplatePreview(readString(asRecord(result), ["content"], ""));
                  }}
                >
                  Preview
                </button>
                <button
                  type="button"
                  className={primaryButtonClass}
                  disabled={busy === "template-save"}
                  onClick={() =>
                    void run(
                      "template-save",
                      () => saveEmployeeFinanceSanctionTemplate(token(), template),
                      "Template saved.",
                    )
                  }
                >
                  Save template
                </button>
              </>
            }
          >
            <div className="grid gap-3 lg:grid-cols-2">
              <div className="grid gap-3">
                <label className="grid gap-1.5 text-sm">
                  <span className="font-medium">Letterhead</span>
                  <Input
                    value={template.letterhead ?? ""}
                    onChange={(event) => setTemplate((current) => ({ ...current, letterhead: event.target.value }))}
                  />
                </label>
                <label className="grid gap-1.5 text-sm">
                  <span className="font-medium">Letter body</span>
                  <Textarea
                    className="min-h-64 font-mono text-xs"
                    value={template.body ?? ""}
                    onChange={(event) => setTemplate((current) => ({ ...current, body: event.target.value }))}
                  />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-1.5 text-sm">
                    <span className="font-medium">Signatory name</span>
                    <Input
                      value={template.signatory_name ?? ""}
                      onChange={(event) => setTemplate((current) => ({ ...current, signatory_name: event.target.value }))}
                    />
                  </label>
                  <label className="grid gap-1.5 text-sm">
                    <span className="font-medium">Signatory title</span>
                    <Input
                      value={template.signatory_title ?? ""}
                      onChange={(event) => setTemplate((current) => ({ ...current, signatory_title: event.target.value }))}
                    />
                  </label>
                </div>
                {placeholders.length ? (
                  <p className="text-xs text-muted-foreground">
                    Placeholders: {placeholders.map((key) => `{{${key}}}`).join(" ")}
                  </p>
                ) : null}
              </div>
              <div>
                <p className="mb-1.5 text-sm font-medium">Preview with sample data</p>
                <pre className="min-h-64 whitespace-pre-wrap rounded-md bg-muted p-3 text-xs leading-relaxed">
                  {templatePreview || "Select Preview to see the filled-in letter."}
                </pre>
              </div>
            </div>
          </Section>

          <Section
            title="Approval delegation"
            description="Let a colleague decide your loan approval stages while you are away. Their decisions are recorded as made on your behalf."
          >
            <div className="grid gap-3 lg:grid-cols-[1fr_1.4fr]">
              <div className="grid gap-3">
                <label className="grid gap-1.5 text-sm">
                  <span className="font-medium">Delegate</span>
                  <SearchableSelect
                    ariaLabel="Delegate"
                    disabled={!canDelegate}
                    value={delegationForm.delegate_company_user_id ?? ""}
                    onSearch={setDelegateQuery}
                    onChange={(value) => {
                      setSelectedDelegate(delegateUsers.find((row) => rowId(row) === value));
                      setDelegationForm((current) => ({ ...current, delegate_company_user_id: value }));
                    }}
                    options={[
                      ...delegateUsers,
                      ...(!selectedDelegate || delegateUsers.some((row) => row.id === selectedDelegate.id) ? [] : [selectedDelegate]),
                    ].map((row) => ({ value: rowId(row), label: readString(row, ["label"], "Company member") }))}
                  />
                </label>
                <div className="grid gap-1.5 text-sm">
                  <span className="font-medium">Stages</span>
                  <div className="flex flex-wrap gap-3">
                    {APPROVAL_STAGES.map((stage) => (
                      <label key={stage} className="flex items-center gap-1.5">
                        <Checkbox
                          checked={delegationStages.includes(stage)}
                          onCheckedChange={(checked) =>
                            setDelegationStages((current) =>
                              checked
                                ? [...current, stage]
                                : current.filter((item) => item !== stage),
                            )
                          }
                        />
                        {prettify(stage)}
                      </label>
                    ))}
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-1.5 text-sm">
                    <span className="font-medium">From</span>
                    <DateInput
                      value={delegationForm.starts_on ?? ""}
                      onChange={(event) => setDelegationForm((current) => ({ ...current, starts_on: event.target.value }))}
                    />
                  </label>
                  <label className="grid gap-1.5 text-sm">
                    <span className="font-medium">To</span>
                    <DateInput
                      value={delegationForm.ends_on ?? ""}
                      onChange={(event) => setDelegationForm((current) => ({ ...current, ends_on: event.target.value }))}
                    />
                  </label>
                </div>
                <label className="grid gap-1.5 text-sm">
                  <span className="font-medium">Reason</span>
                  <Input
                    value={delegationForm.reason ?? ""}
                    onChange={(event) => setDelegationForm((current) => ({ ...current, reason: event.target.value }))}
                  />
                </label>
                <button
                  type="button"
                  className={primaryButtonClass}
                  disabled={
                    busy === "delegate" ||
                    !delegationForm.delegate_company_user_id ||
                    !delegationForm.starts_on ||
                    !delegationForm.ends_on ||
                    !delegationStages.length
                  }
                  onClick={async () => {
                    const done = await run(
                      "delegate",
                      () =>
                        createEmployeeFinanceDelegation(token(), {
                          delegate_company_user_id: Number(delegationForm.delegate_company_user_id),
                          stages: delegationStages,
                          starts_on: delegationForm.starts_on,
                          ends_on: delegationForm.ends_on,
                          reason: delegationForm.reason || undefined,
                        }),
                      "Delegation created.",
                    );
                    if (done) {
                      setDelegationForm({});
                      setDelegationStages([]);
                      await loadSettings();
                    }
                  }}
                >
                  Delegate
                </button>
              </div>
              <SimpleTable
                title="Delegations"
                rows={delegations}
                empty="No delegations."
                columns={[
                  { key: "from", label: "Delegator", render: (row) => readString(row, ["delegatorCompanyUserId", "delegator_company_user_id"]) },
                  { key: "to", label: "Delegate", render: (row) => readString(row, ["delegateCompanyUserId", "delegate_company_user_id"]) },
                  { key: "stages", label: "Stages", render: (row) => (Array.isArray(row.stages) ? row.stages.map(String).map(prettify).join(", ") : "") },
                  {
                    key: "dates",
                    label: "Dates",
                    render: (row) => `${readString(row, ["startsOn", "starts_on"])} – ${readString(row, ["endsOn", "ends_on"])}`,
                  },
                  { key: "status", label: "Status", render: (row) => <StatusChip value={readString(row, ["status"])} /> },
                  {
                    key: "actions",
                    label: "Actions",
                    render: (row) =>
                      readString(row, ["status"]) === "ACTIVE" ? (
                        <button
                          type="button"
                          className={actionButtonClass}
                          onClick={async () => {
                            const done = await run(`revoke-${rowId(row)}`, () => revokeEmployeeFinanceDelegation(token(), rowId(row)), "Delegation revoked.");
                            if (done) await loadSettings();
                          }}
                        >
                          Revoke
                        </button>
                      ) : null,
                  },
                ]}
              />
            </div>
          </Section>
        </>
      ) : null}
      </PageShellBody>
    </PageShell>

      <AppDrawer
        open={Boolean(decision)} onOpenChange={(open) => !open && setDecision(null)}
        size="sm"
        busy={Boolean(decision) && busy === `decision-${rowId(decision?.row)}`}
        icon={decision?.decision === "APPROVED" ? <Checkmark20Regular /> : <Dismiss20Regular />}
        title={<>{decision?.decision === "APPROVED" ? "Approve" : "Reject"} {decision ? prettify(decision.kind) : ""}</>}
        description={decision?.decision === "APPROVED"
                ? "Approving posts the change to the loan immediately."
                : "Rejecting leaves the loan unchanged."}
        footer={
          <>
            <button type="button" className={secondaryButtonClass} onClick={() => setDecision(null)}>
              Cancel
            </button>
            <button type="button" className={primaryButtonClass} disabled={Boolean(busy)} onClick={() => void submitDecision()}>
              Confirm
            </button>
          
          </>
        }
      >
          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">Comments</span>
            <Textarea
              value={decisionComments}
              onChange={(event) => setDecisionComments(event.target.value)}
            />
          </label>
          
      </AppDrawer>

      <AppDrawer
        open={Boolean(recoveryTarget)} onOpenChange={(open) => !open && setRecoveryTarget(null)}
        size="sm"
        busy={busy === "recovery"}
        icon={<Money20Regular />}
        title="Record exit recovery"
        description="Enter the amount actually deducted from the final settlement. Anything short stays open for direct collection or write-off."
        footer={
          <>
            <button type="button" className={secondaryButtonClass} onClick={() => setRecoveryTarget(null)}>
              Cancel
            </button>
            <button
              type="button"
              className={primaryButtonClass}
              disabled={!recoveryForm.amount || busy === "recovery"}
              onClick={() => void submitRecovery()}
            >
              Post recovery
            </button>
          
          </>
        }
      >
          <div className="grid gap-3">
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Amount recovered</span>
              <Input
                value={recoveryForm.amount ?? ""}
                onChange={(event) => setRecoveryForm((current) => ({ ...current, amount: event.target.value }))}
              />
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Reference</span>
              <Input
                value={recoveryForm.payment_reference ?? ""}
                onChange={(event) => setRecoveryForm((current) => ({ ...current, payment_reference: event.target.value }))}
              />
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Date</span>
              <DateInput
                value={recoveryForm.payment_date ?? ""}
                onChange={(event) => setRecoveryForm((current) => ({ ...current, payment_date: event.target.value }))}
              />
            </label>
          </div>
          
      </AppDrawer>

    </>
  );
}
