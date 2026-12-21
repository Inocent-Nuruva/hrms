"use client";

import { useCallback, useEffect, useState } from "react";
import { AppDrawer } from "@/components/ui/app-drawer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDashboardActor } from "@/hooks/use-dashboard-actor";
import { canPerformPermission } from "@/lib/dashboard-permissions";
import {
  listIntercompanyHandoffs,
  saveIntercompanyHandoff,
  type AdminRecord,
} from "@/lib/admin-api";
import { readStoredSessionTokens } from "@/lib/session-client";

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
};
const labels: Record<string, string> = {
  source_employee_id: "Source employee ID",
  receiving_company_id: "Receiving company ID",
  receiving_employee_id: "Receiving employee ID",
  effective_date: "Effective date",
  end_date: "End date",
  legal_employer_reference: "Verified legal employer reference",
  evidence_reference: "Supporting evidence reference",
  source_offboarding_id: "Completed source offboarding ID",
};

export function IntercompanyEmploymentView() {
  const actor = useDashboardActor();
  const canReview = canPerformPermission(
    actor.permissionLabels,
    "employee_movements:intercompany-review",
  );
  const canFinance = canPerformPermission(
    actor.permissionLabels,
    "employee_movements:intercompany-finance",
  );
  const canRegister = canPerformPermission(
    actor.companyWidePermissionLabels ?? [], "employees:create",
  );
  const [rows, setRows] = useState<AdminRecord[]>([]);
  const [selected, setSelected] = useState<AdminRecord | null>(null);
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (!canReview && !canFinance) return;
    try {
      setRows(
        await listIntercompanyHandoffs(readStoredSessionTokens().accessToken),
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

  const isSource = selected?.side === "SOURCE";
  const actions = selected
    ? [
        ...(canReview && isSource && selected.status === "SUBMITTED"
          ? ["APPROVE_SOURCE", "CANCEL"]
          : []),
        ...(canReview && !isSource && selected.status === "SOURCE_APPROVED"
          ? ["ACCEPT_RECEIVING"]
          : []),
        ...(canFinance &&
        selected.status === "RECEIVING_APPROVED" &&
        !(isSource
          ? selected.source_finance_confirmed
          : selected.receiving_finance_confirmed)
          ? ["CONFIRM_FINANCE"]
          : []),
        ...(canFinance && isSource && selected.status === "READY"
          ? ["COMPLETE"]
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
            key === "register_receiving_employee" ? true : key.endsWith("_id") ? Number(value) : value.trim(),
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

  const fields = !selected
    ? [
        "source_employee_id",
        "receiving_company_id",
        "effective_date",
        ...(draft?.mode === "SECONDMENT" ? ["end_date"] : []),
        "legal_employer_reference",
        "evidence_reference",
      ]
    : draft?.action === "ACCEPT_RECEIVING"
      ? [
          ...(draft.register_receiving_employee ? [] : ["receiving_employee_id"]),
          "legal_employer_reference",
          "evidence_reference",
        ]
      : draft?.action === "CONFIRM_FINANCE" &&
          isSource &&
          ["EMPLOYER_CHANGE", "SEPARATION_AND_REHIRE"].includes(
            String(selected.mode),
          )
        ? ["source_offboarding_id", "evidence_reference"]
        : ["evidence_reference"];

  return (
    <section className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Intercompany transfers</h1>
        {canReview ? (
          <Button
            onClick={() => {
              setSelected(null);
              setDraft({ mode: "SAME_EMPLOYER" });
              setError("");
            }}
          >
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
              <label className="block space-y-1 text-sm">
                Transfer mode
                <select
                  className="block w-full rounded-md border bg-background p-2"
                  value={draft.mode}
                  onChange={(event) =>
                    setDraft({ ...draft, mode: event.target.value })
                  }
                >
                  {Object.entries(modes).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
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
                  <div>
                    Finance reconciliation{" "}
                    {selected.source_finance_confirmed &&
                    selected.receiving_finance_confirmed
                      ? "confirmed by both companies"
                      : "pending"}
                  </div>
                </dl>
                {actions.length ? (
                  <label className="block space-y-1 text-sm">
                    Action
                    <select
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
            {draft.action === "ACCEPT_RECEIVING" && canRegister ? (
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={Boolean(draft.register_receiving_employee)}
                  onChange={(event) => setDraft({
                    ...draft,
                    receiving_employee_id: "",
                    register_receiving_employee: event.target.checked ? "yes" : "",
                  })}
                />
                <span>Register a receiving profile and assign its employee number. The employee needs an active account in the receiving company.</span>
              </label>
            ) : null}
            {!selected || draft.action
              ? fields.map((field) => (
                  <label key={field} className="block space-y-1 text-sm">
                    {labels[field]}
                    <Input
                      required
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
                ))
              : null}
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            {!selected || draft.action ? (
              <Button type="submit" disabled={busy}>
                Save handoff
              </Button>
            ) : null}
          </form>
        ) : null}
      </AppDrawer>
    </section>
  );
}
