"use client";

import { useCallback, useEffect, useState } from "react";
import { AppDrawer } from "@/components/ui/app-drawer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDashboardActor } from "@/hooks/use-dashboard-actor";
import {
  canAccessDashboardRoute,
  canPerformPermission,
} from "@/lib/dashboard-permissions";
import {
  listIntercompanyHandoffs,
  listIntercompanyReceivingCompanies,
  saveIntercompanyHandoff,
  type AdminRecord,
} from "@/lib/admin-api";
import { readStoredSessionTokens } from "@/lib/session-client";
import {
  getIntercompanyWorkflows,
  type IntercompanyWorkflows,
} from "@/services/intercompany-workflows";
import { IntercompanyEmploymentWorkflows } from "./intercompany-employment-workflows";

const modes = {
  SAME_EMPLOYER: "Same employer",
  SECONDMENT: "Secondment",
  EMPLOYER_CHANGE: "Change of legal employer",
  SEPARATION_AND_REHIRE: "Separation and rehire",
};
const actionLabels: Record<string, string> = {
  APPROVE_SOURCE: "Approve source case",
  ACCEPT_RECEIVING: "Accept receiving case",
  CONFIRM_FINANCE: "Confirm finance evidence",
  COMPLETE: "Complete handoff",
  CANCEL: "Cancel case",
  DECLINE_RECEIVING: "Decline receiving case",
};
const labels: Record<string, string> = {
  source_employee_id: "Source employee ID",
  receiving_company_id: "Receiving company ID",
  receiving_employee_id: "Receiving employee ID",
  effective_date: "Effective date",
  end_date: "End date",
  legal_employer_reference: "Company registration number",
  evidence_reference: "Supporting evidence reference",
  evidence_document_id: "Supporting document or movement letter ID (optional)",
  reason: "Transfer reason",
  source_offboarding_id: "Completed source offboarding ID",
  receiving_contract_id: "Signed receiving contract ID",
  leave_disposition: "Leave treatment",
  loan_advance_disposition: "Loans and advances treatment",
  wage_hold_disposition: "Wage holds treatment",
  final_settlement_disposition: "Final settlement decision",
  payroll_disposition: "Payroll treatment",
};
const changesEmployer = (mode: unknown) =>
  mode === "EMPLOYER_CHANGE" || mode === "SEPARATION_AND_REHIRE";

function record(value: unknown): AdminRecord | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as AdminRecord)
    : undefined;
}

export function IntercompanyEmploymentView() {
  const actor = useDashboardActor();
  const canReview = canPerformPermission(
    actor.companyWidePermissionLabels ?? [],
    "employee_movements:intercompany-review",
  );
  const canFinance = canPerformPermission(
    actor.companyWidePermissionLabels ?? [],
    "employee_movements:intercompany-finance",
  );
  const canRegister = canPerformPermission(
    actor.companyWidePermissionLabels ?? [],
    "employees:create",
  );
  const [rows, setRows] = useState<AdminRecord[]>([]);
  const [companies, setCompanies] = useState<AdminRecord[]>([]);
  const [selected, setSelected] = useState<AdminRecord | null>(null);
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const drawerOpen = draft !== null;
  const [workflowRefresh, setWorkflowRefresh] = useState(0);
  const [workflowResult, setWorkflowResult] = useState<{
    selection: AdminRecord;
    actorVersion: number;
    refresh: number;
    data?: IntercompanyWorkflows;
    error?: string;
  } | null>(null);
  const load = useCallback(async () => {
    if (!canReview && !canFinance) return;
    try {
      const next = await listIntercompanyHandoffs(
        readStoredSessionTokens().accessToken,
      );
      setRows(next);
      setSelected((current) =>
        current ? (next.find((row) => row.id === current.id) ?? null) : null,
      );
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Unable to load employment handoffs.",
      );
    }
  }, [canFinance, canReview]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (!canFinance || !selected || !drawerOpen) return;
    const controller = new AbortController();
    const key = {
      selection: selected,
      actorVersion: actor.version,
      refresh: workflowRefresh,
    };
    void getIntercompanyWorkflows(
      readStoredSessionTokens().accessToken,
      Number(selected.id),
      controller.signal,
    ).then(
      (data) => {
        if (!controller.signal.aborted) setWorkflowResult({ ...key, data });
      },
      (failure: unknown) => {
        if (!controller.signal.aborted)
          setWorkflowResult({
            ...key,
            error:
              failure instanceof Error
                ? failure.message
                : "Unable to load company workflow status.",
          });
      },
    );
    return () => controller.abort();
  }, [actor.version, canFinance, selected, drawerOpen, workflowRefresh]);
  const workflowState =
    workflowResult &&
    workflowResult.selection === selected &&
    workflowResult.actorVersion === actor.version &&
    workflowResult.refresh === workflowRefresh
      ? workflowResult
      : null;

  const isSource = selected?.side === "SOURCE";
  const placement = record(selected?.receiving_placement);
  const placementNames = [
    record(placement?.branch)?.name,
    record(placement?.department)?.name,
    record(placement?.position)?.name,
  ].filter((name): name is string => typeof name === "string");
  const decisions = Array.isArray(selected?.decisions)
    ? selected.decisions.map(record).filter((item) => item !== undefined)
    : [];
  const openCase =
    selected && !["COMPLETED", "CANCELLED"].includes(String(selected.status));
  const actions = selected
    ? [
        ...(canReview &&
        !selected.requires_replacement &&
        isSource &&
        selected.status === "SUBMITTED"
          ? ["APPROVE_SOURCE"]
          : []),
        ...(canReview &&
        !selected.requires_replacement &&
        !isSource &&
        selected.status === "SOURCE_APPROVED"
          ? ["ACCEPT_RECEIVING"]
          : []),
        ...(canFinance &&
        !selected.requires_replacement &&
        selected.status === "RECEIVING_APPROVED" &&
        !(isSource
          ? selected.source_finance_confirmed
          : selected.receiving_finance_confirmed)
          ? ["CONFIRM_FINANCE"]
          : []),
        ...(canFinance &&
        !selected.requires_replacement &&
        isSource &&
        selected.status === "READY" &&
        workflowState?.data?.can_complete !== false
          ? ["COMPLETE"]
          : []),
        ...(canReview && openCase && isSource ? ["CANCEL"] : []),
        ...(canReview &&
        openCase &&
        !isSource &&
        selected.status !== "SUBMITTED"
          ? ["DECLINE_RECEIVING"]
          : []),
      ]
    : [];

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!draft) return;
    setBusy(true);
    setError("");
    try {
      const payload = Object.fromEntries(
        Object.entries(draft)
          .filter(([, value]) => value.trim())
          .map(([key, value]) => [
            key,
            ["register_receiving_employee", "verified_same_person"].includes(
              key,
            )
              ? true
              : key.endsWith("_id")
                ? Number(value)
                : value.trim(),
          ]),
      );
      await saveIntercompanyHandoff(
        readStoredSessionTokens().accessToken,
        payload,
        selected ? Number(selected.id) : undefined,
      );
      setDraft(null);
      await load();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Unable to save the handoff.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function openNew() {
    setSelected(null);
    setError("");
    setBusy(true);
    try {
      setCompanies(
        await listIntercompanyReceivingCompanies(
          readStoredSessionTokens().accessToken,
        ),
      );
      setDraft({ mode: "SAME_EMPLOYER" });
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Unable to load receiving companies.",
      );
    } finally {
      setBusy(false);
    }
  }

  const fields = !selected
    ? [
        "source_employee_id",
        "effective_date",
        ...(draft?.mode === "SECONDMENT" ? ["end_date"] : []),
        "legal_employer_reference",
        "reason",
        "evidence_reference",
      ]
    : draft?.action === "ACCEPT_RECEIVING"
      ? [
          ...(draft.register_receiving_employee
            ? []
            : ["receiving_employee_id"]),
          ...(selected.mode !== "SECONDMENT" &&
          !draft.register_receiving_employee
            ? ["receiving_contract_id"]
            : []),
          "legal_employer_reference",
          "evidence_reference",
        ]
      : draft?.action === "CONFIRM_FINANCE"
        ? [
            ...(isSource && changesEmployer(selected.mode)
              ? ["source_offboarding_id"]
              : []),
            "leave_disposition",
            "loan_advance_disposition",
            "wage_hold_disposition",
            "final_settlement_disposition",
            "payroll_disposition",
            "evidence_reference",
          ]
        : ["evidence_reference"];

  return (
    <section className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Intercompany transfers</h1>
        {canReview ? (
          <Button disabled={busy} onClick={() => void openNew()}>
            New handoff
          </Button>
        ) : null}
      </div>
      {error && !draft ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted">
            <tr>
              {[
                "Case",
                "Mode",
                "Company role",
                "Effective date",
                "Status",
                "",
              ].map((label) => (
                <th key={label} scope="col" className="px-3 py-2">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={String(row.id)} className="border-t">
                <td className="px-3 py-2">#{String(row.id)}</td>
                <td className="px-3 py-2">
                  {modes[row.mode as keyof typeof modes]}
                </td>
                <td className="px-3 py-2">{String(row.side).toLowerCase()}</td>
                <td className="px-3 py-2">{String(row.effective_date)}</td>
                <td className="px-3 py-2">
                  {String(row.status).replaceAll("_", " ").toLowerCase()}
                </td>
                <td className="px-3 py-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSelected(row);
                      setDraft({});
                      setError("");
                    }}
                  >
                    Open
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length ? (
          <p className="p-3 text-sm text-muted-foreground">
            No handoffs to display.
          </p>
        ) : null}
      </div>
      <AppDrawer
        open={Boolean(draft)}
        onOpenChange={(open) => {
          if (!open && !busy) setDraft(null);
        }}
        title={
          selected
            ? `Handoff #${String(selected.id)}`
            : "New intercompany handoff"
        }
      >
        {draft ? (
          <form
            className="space-y-4 p-4"
            onSubmit={(event) => void save(event)}
          >
            {!selected ? (
              <>
                <label className="block space-y-1 text-sm">
                  Receiving company
                  <select
                    required
                    className="block w-full rounded-md border bg-background p-2"
                    value={draft.receiving_company_id ?? ""}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        receiving_company_id: event.target.value,
                      })
                    }
                  >
                    <option value="">
                      {companies.length
                        ? "Select company"
                        : "No receiving companies available"}
                    </option>
                    {companies.map((company) => (
                      <option
                        key={String(company.id)}
                        value={String(company.id)}
                      >
                        {String(company.name)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1 text-sm">
                  Transfer mode
                  <select
                    className="block w-full rounded-md border bg-background p-2"
                    value={draft.mode}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        mode: event.target.value,
                        end_date: "",
                      })
                    }
                  >
                    {Object.entries(modes).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            ) : (
              <>
                <p className="text-sm">
                  {modes[selected.mode as keyof typeof modes]} ·{" "}
                  {String(selected.effective_date)}
                </p>
                <dl className="space-y-1 text-sm">
                  <div>
                    Source company #{String(selected.source_company_id)}
                  </div>
                  <div>
                    Receiving company #{String(selected.receiving_company_id)}
                  </div>
                  {typeof selected.reason === "string" ? (
                    <div>Reason: {selected.reason}</div>
                  ) : null}
                  {typeof selected.end_date === "string" ? (
                    <div>End date: {selected.end_date}</div>
                  ) : null}
                  {selected.mode === "SECONDMENT" &&
                  selected.status === "COMPLETED" ? (
                    <div>
                      {selected.secondment_active
                        ? "Secondment in effect"
                        : "Secondment ended"}
                    </div>
                  ) : null}
                  {typeof placement?.employee_no === "string" ? (
                    <div>Receiving employee: {placement.employee_no}</div>
                  ) : null}
                  {placementNames.length ? (
                    <div>Receiving placement: {placementNames.join(" / ")}</div>
                  ) : null}
                  {typeof selected.receiving_contract_reference === "string" ? (
                    <div>
                      Receiving contract:{" "}
                      {selected.receiving_contract_reference}
                    </div>
                  ) : null}
                  {selected.identity_verified ? (
                    <div>Employee identity verified</div>
                  ) : null}
                  <div>
                    Finance reconciliation{" "}
                    {selected.source_finance_confirmed &&
                    selected.receiving_finance_confirmed
                      ? "confirmed by both companies"
                      : "pending"}
                  </div>
                </dl>
                {canFinance && (
                  <IntercompanyEmploymentWorkflows
                    data={workflowState?.data}
                    error={workflowState?.error}
                    refresh={() => setWorkflowRefresh((current) => current + 1)}
                    canOpen={(path) =>
                      canAccessDashboardRoute(
                        path.split("?")[0],
                        actor.permissionLabels,
                        actor.accessMode,
                      )
                    }
                  />
                )}
                {decisions.length ? (
                  <details className="space-y-2 text-sm">
                    <summary className="cursor-pointer">
                      Decision history
                    </summary>
                    <ul className="space-y-2">
                      {decisions.map((decision) => {
                        const disposition = record(
                          decision.finance_disposition,
                        );
                        return (
                          <li
                            key={`${String(decision.company_id)}-${String(decision.action)}`}
                          >
                            <div>
                              {actionLabels[String(decision.action)] ??
                                "Submitted"}{" "}
                              · Company #{String(decision.company_id)}
                            </div>
                            {typeof decision.evidence_reference === "string" ? (
                              <div>{decision.evidence_reference}</div>
                            ) : null}
                            {typeof decision.evidence_document_id ===
                            "number" ? (
                              <div>
                                Supporting document #
                                {decision.evidence_document_id}
                              </div>
                            ) : null}
                            {disposition ? (
                              <dl className="grid grid-cols-[auto_1fr] gap-x-2 text-muted-foreground">
                                <dt>Leave</dt>
                                <dd>{String(disposition.leave)}</dd>
                                <dt>Loans and advances</dt>
                                <dd>{String(disposition.loan_advance)}</dd>
                                <dt>Wage holds</dt>
                                <dd>{String(disposition.wage_hold)}</dd>
                                {typeof disposition.final_settlement ===
                                  "string" && (
                                  <>
                                    <dt>Final settlement</dt>
                                    <dd>{disposition.final_settlement}</dd>
                                  </>
                                )}
                                <dt>Payroll</dt>
                                <dd>{String(disposition.payroll)}</dd>
                              </dl>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </details>
                ) : null}
                {selected.requires_replacement ? (
                  <p className="text-sm">
                    Cancel this case and submit a verified handoff.
                  </p>
                ) : null}
                {actions.length ? (
                  <label className="block space-y-1 text-sm">
                    Action
                    <select
                      aria-label="Handoff action"
                      className="block w-full rounded-md border bg-background p-2"
                      value={draft.action ?? ""}
                      onChange={(event) =>
                        setDraft({ action: event.target.value })
                      }
                    >
                      <option value="">Select action</option>
                      {actions.map((action) => (
                        <option key={action} value={action}>
                          {actionLabels[action]}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </>
            )}
            {draft.action === "ACCEPT_RECEIVING" &&
            canRegister &&
            selected?.mode === "SAME_EMPLOYER" ? (
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={Boolean(draft.register_receiving_employee)}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      receiving_employee_id: "",
                      verified_same_person: "",
                      register_receiving_employee: event.target.checked
                        ? "yes"
                        : "",
                    })
                  }
                />
                <span>
                  Register a receiving profile and assign its employee number.
                  The employee needs an active account in the receiving company.
                </span>
              </label>
            ) : null}
            {draft.action === "ACCEPT_RECEIVING" &&
            !draft.register_receiving_employee ? (
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={Boolean(draft.verified_same_person)}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      verified_same_person: event.target.checked ? "yes" : "",
                    })
                  }
                />
                <span>
                  I verified that both profiles belong to the same person using
                  the supporting evidence. Required when the profiles do not
                  share an active account.
                </span>
              </label>
            ) : null}
            {!selected || draft.action
              ? [...fields, "evidence_document_id"].map((field) =>
                  field === "source_offboarding_id" && workflowState?.data ? (
                    <label key={field} className="block space-y-1 text-sm">
                      {labels[field]}
                      <select
                        aria-label="Completed source offboarding ID"
                        required
                        className="block w-full rounded-md border bg-background p-2"
                        value={draft[field] ?? ""}
                        onChange={(event) =>
                          setDraft({ ...draft, [field]: event.target.value })
                        }
                      >
                        <option value="">
                          {workflowState.data.source_separations.length
                            ? "Select the completed separation"
                            : "No eligible completed separation"}
                        </option>
                        {workflowState.data.source_separations.map(
                          (separation) => (
                            <option key={separation.id} value={separation.id}>
                              {separation.reference} ·{" "}
                              {separation.last_working_date}
                            </option>
                          ),
                        )}
                      </select>
                    </label>
                  ) : (
                    <label key={field} className="block space-y-1 text-sm">
                      {labels[field]}
                      {field === "receiving_contract_id" &&
                      !changesEmployer(selected?.mode)
                        ? " (optional)"
                        : ""}
                      <Input
                        required={
                          field !== "evidence_document_id" &&
                          (field !== "receiving_contract_id" ||
                            changesEmployer(selected?.mode))
                        }
                        type={
                          field.endsWith("_date")
                            ? "date"
                            : field.endsWith("_id")
                              ? "number"
                              : "text"
                        }
                        min={field.endsWith("_id") ? 1 : undefined}
                        value={draft[field] ?? ""}
                        onChange={(event) =>
                          setDraft({ ...draft, [field]: event.target.value })
                        }
                      />
                    </label>
                  ),
                )
              : null}
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            {!selected || draft.action ? (
              <Button
                type="submit"
                disabled={
                  busy ||
                  (!selected && !companies.length) ||
                  (draft.action === "COMPLETE" &&
                    workflowState?.data?.can_complete === false)
                }
              >
                Save handoff
              </Button>
            ) : null}
          </form>
        ) : null}
      </AppDrawer>
    </section>
  );
}
