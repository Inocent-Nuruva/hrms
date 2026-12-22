"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button, Field, Input, Textarea } from "@fluentui/react-components";
import { ShieldCheck } from "lucide-react";
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell";
import { AppDrawer } from "@/components/ui/app-drawer";
import { ServerSearchSelect, searchLocalOptions } from "@/components/ui/server-search-select";
import { FluentSelect } from "@/components/ui/fluent-select";
import { toast } from "@/components/ui/fluent-toast-store";
import { useDashboardActor } from "@/hooks/use-dashboard-actor";
import { adminRequest } from "@/lib/admin-api";
import { canPerformPermission } from "@/lib/dashboard-permissions";
import { readStoredSessionTokens } from "@/lib/session-client";

type RequestType = "ACCESS" | "CORRECTION" | "ERASURE";
type PrivacyCase = {
  id: number;
  request_type: RequestType;
  status: "OPEN" | "IN_REVIEW" | "FULFILLED" | "DECLINED";
  created_at: string;
  due_on: string | null;
  description?: string;
  requester_message?: string;
  requester_name?: string;
  requester_contact?: string;
  assignee_name?: string;
  assigned_company_user_id?: number;
  verified_at?: string;
  can_decide?: boolean;
  can_assign?: boolean;
  history?: {
    id: number;
    action: string;
    actor_name?: string;
    created_at: string;
    details: Record<string, unknown>;
  }[];
};
const labels: Record<RequestType, string> = {
  ACCESS: "Access to personal data",
  CORRECTION: "Correction of personal data",
  ERASURE: "Erasure of personal data",
};
const statusLabels: Record<PrivacyCase["status"], string> = {
  OPEN: "Received",
  IN_REVIEW: "In review",
  FULFILLED: "Fulfilled",
  DECLINED: "Declined",
};
const root = "/api/data-protection/requests";
const token = () => readStoredSessionTokens().accessToken;
const message = (cause: unknown) =>
  cause instanceof Error ? cause.message : "Something went wrong. Try again.";

export function DataProtectionWorkspace({ staff = false }: { staff?: boolean }) {
  const actor = useDashboardActor();
  const allowed =
    actor.scope === "company" &&
    (!staff || canPerformPermission(actor.permissionLabels, "privacy_requests:manage"));
  const [rows, setRows] = useState<PrivacyCase[]>([]);
  const [officers, setOfficers] = useState<{ id: number; label: string }[]>([]);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<PrivacyCase | null>(null);
  const [compose, setCompose] = useState(false);
  const [type, setType] = useState<RequestType>("ACCESS");
  const [description, setDescription] = useState("");
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [assignee, setAssignee] = useState("");
  const [due, setDue] = useState("");
  const [verification, setVerification] = useState("");
  const [decision, setDecision] = useState("");
  const [outcome, setOutcome] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [requests, people] = await Promise.all([
        adminRequest<PrivacyCase[]>(staff ? `${root}?page=${page}` : `${root}/mine`, {
          token: token(),
          dedupe: false,
        }),
        staff
          ? adminRequest<{ id: number; label: string }[]>(`${root}/officers`, {
              token: token(),
              dedupe: false,
            })
          : [],
      ]);
      setRows(requests);
      setOfficers(people);
    } catch (cause) {
      setError(message(cause));
    } finally {
      setLoading(false);
    }
  }, [staff, page]);

  useEffect(() => {
    if (actor.ready && allowed) void load();
  }, [actor.ready, allowed, load]);

  async function open(row: PrivacyCase) {
    if (!staff) {
      setSelected(row);
      return;
    }
    setBusy(true);
    try {
      const record = await adminRequest<PrivacyCase>(`${root}/${row.id}`, {
        token: token(),
        dedupe: false,
      });
      setSelected(record);
      setAssignee(String(record.assigned_company_user_id ?? ""));
      setDue(record.due_on ?? "");
      setVerification("");
      setOutcome("");
      setDecision("");
    } catch (cause) {
      toast.error(message(cause));
    } finally {
      setBusy(false);
    }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    try {
      const body = {
        request_type: type,
        description: description.trim(),
        ...(staff && { requester_name: name.trim(), requester_contact: contact.trim() }),
      };
      await adminRequest(`${root}/${staff ? "external" : "mine"}`, {
        token: token(),
        method: "POST",
        body,
        dedupe: false,
      });
      setCompose(false);
      setDescription("");
      setName("");
      setContact("");
      await load();
      toast.success("Request recorded.");
    } catch (cause) {
      toast.error(message(cause));
    } finally {
      setBusy(false);
    }
  }

  async function change(
    action: "assignment" | "verify" | "resolve",
    body: Record<string, unknown>,
  ) {
    if (!selected) return;
    setBusy(true);
    try {
      const record = await adminRequest<PrivacyCase>(`${root}/${selected.id}/${action}`, {
        token: token(),
        method: action === "assignment" ? "PATCH" : "POST",
        body,
        dedupe: false,
      });
      setSelected(record);
      await load();
    } catch (cause) {
      toast.error(message(cause));
    } finally {
      setBusy(false);
    }
  }

  const closed = selected?.status === "FULFILLED" || selected?.status === "DECLINED";
  return (
    <PageShell>
      <PageShellHeader
        icon={ShieldCheck}
        title={staff ? "Data protection requests" : "My data requests"}
        actions={
          allowed && (
            <Button appearance="primary" onClick={() => setCompose(true)}>
              {staff ? "Log received request" : "New request"}
            </Button>
          )
        }
      />
      <PageShellBody>
        {!actor.ready ? (
          <p role="status">Loading…</p>
        ) : !allowed ? (
          <p>This page is available to authorized company users.</p>
        ) : (
          <div className="space-y-4">
            {error && (
              <p role="alert" className="text-destructive">
                {error} <Button onClick={() => void load()}>Retry</Button>
              </p>
            )}
            {loading ? (
              <p role="status">Loading requests…</p>
            ) : rows.length ? (
              <ul className="divide-y rounded border border-border">
                {rows.map((row) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void open(row)}
                      className="grid w-full gap-1 px-4 py-3 text-left hover:bg-muted"
                    >
                      <span className="font-medium">
                        #{row.id} · {labels[row.request_type]}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {[
                          staff ? (row.requester_name ?? "Requester") : row.created_at.slice(0, 10),
                          statusLabels[row.status],
                          row.assignee_name,
                          row.due_on && `Due ${row.due_on}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p>No requests to show.</p>
            )}
            {staff && (
              <div className="flex items-center gap-3">
                <Button
                  disabled={loading || page === 1}
                  onClick={() => setPage((value) => value - 1)}
                >
                  Previous
                </Button>
                <span>Page {page}</span>
                <Button
                  disabled={loading || rows.length < 25}
                  onClick={() => setPage((value) => value + 1)}
                >
                  Next
                </Button>
              </div>
            )}
          </div>
        )}
      </PageShellBody>
      <AppDrawer
        open={compose}
        onOpenChange={setCompose}
        busy={busy}
        title={staff ? "Log received request" : "Request action on my data"}
        footer={
          <Button
            appearance="primary"
            type="submit"
            form="privacy-request-form"
            disabled={busy || !description.trim() || (staff && (!name.trim() || !contact.trim()))}
          >
            Record request
          </Button>
        }
      >
        <form id="privacy-request-form" onSubmit={create} className="space-y-4">
          {staff && (
            <>
              <Field label="Requester name" required>
                <Input
                  required
                  maxLength={180}
                  value={name}
                  onChange={(_, data) => setName(data.value)}
                />
              </Field>
              <Field label="Requester contact" required>
                <Input
                  required
                  maxLength={250}
                  value={contact}
                  onChange={(_, data) => setContact(data.value)}
                />
              </Field>
            </>
          )}
          <FluentSelect
            label="Request type"
            value={type}
            onChange={(value) => setType(value as RequestType)}
            options={Object.entries(labels).map(([value, label]) => ({ value, label }))}
          />
          <Field
            label="What should we review?"
            hint="Describe the request without attaching identity or financial documents."
            required
          >
            <Textarea
              required
              rows={5}
              maxLength={3000}
              value={description}
              onChange={(_, data) => setDescription(data.value)}
            />
          </Field>
        </form>
      </AppDrawer>
      <AppDrawer
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        busy={busy}
        title={selected ? `Request #${selected.id}` : "Request"}
        description={selected && labels[selected.request_type]}
      >
        {selected && (
          <div className="space-y-5">
            <p>
              {statusLabels[selected.status]}
              {selected.due_on ? ` · Due ${selected.due_on}` : ""}
            </p>
            {staff && (
              <p className="text-sm">
                {selected.requester_name}{" "}
                {selected.requester_contact && `· ${selected.requester_contact}`}
              </p>
            )}
            <p className="whitespace-pre-wrap break-words">{selected.description}</p>
            {selected.requester_message && (
              <p className="whitespace-pre-wrap break-words">
                <strong>Outcome:</strong> {selected.requester_message}
              </p>
            )}
            {staff && !closed && selected.can_assign && (
              <section className="space-y-3 border-t pt-4" aria-label="Assignment">
                <ServerSearchSelect<{ id: number; label: string }>
                  label="Case officer"
                  placeholder="Select a case officer"
                  minChars={0}
                  debounceMs={0}
                  value={assignee}
                  onChange={(value) => setAssignee(value)}
                  selectedOption={officers.find((officer) => String(officer.id) === assignee) ?? null}
                  search={searchLocalOptions(officers, (officer) => officer.label)}
                  getOptionValue={(officer) => String(officer.id)}
                  getOptionLabel={(officer) => officer.label}
                />
                <Field
                  label="Response due date"
                  hint="Use the deadline in your approved privacy process."
                >
                  <Input type="date" value={due} onChange={(_, data) => setDue(data.value)} />
                </Field>
                <Button
                  disabled={busy || !assignee || !due}
                  onClick={() =>
                    void change("assignment", {
                      assigned_company_user_id: Number(assignee),
                      due_on: due,
                    })
                  }
                >
                  Save assignment
                </Button>
              </section>
            )}
            {staff && selected.can_decide && (
              <section className="space-y-3 border-t pt-4" aria-label="Verification and decision">
                {selected.verified_at ? (
                  <p>Identity verified</p>
                ) : (
                  <>
                    <Field label="Identity verification reference">
                      <Input
                        maxLength={500}
                        value={verification}
                        onChange={(_, data) => setVerification(data.value)}
                      />
                    </Field>
                    <Button
                      disabled={busy || !verification.trim()}
                      onClick={() =>
                        void change("verify", { verification_reference: verification.trim() })
                      }
                    >
                      Record identity verification
                    </Button>
                  </>
                )}
                <Field
                  label="Decision reference"
                  hint="Required for erasure requests. Use the reference from the approved privacy decision."
                >
                  <Input
                    maxLength={500}
                    value={decision}
                    onChange={(_, data) => setDecision(data.value)}
                  />
                </Field>
                <Field label="Message to the requester" required>
                  <Textarea
                    rows={3}
                    maxLength={2000}
                    value={outcome}
                    onChange={(_, data) => setOutcome(data.value)}
                  />
                </Field>
                <div className="flex flex-wrap gap-2">
                  {(["FULFILLED", "DECLINED"] as const).map((status) => (
                    <Button
                      key={status}
                      disabled={
                        busy ||
                        !outcome.trim() ||
                        (status === "FULFILLED" && !selected.verified_at) ||
                        (selected.request_type === "ERASURE" && !decision.trim())
                      }
                      appearance={status === "FULFILLED" ? "primary" : "secondary"}
                      onClick={() =>
                        void change("resolve", {
                          status,
                          decision_reference: decision.trim(),
                          requester_message: outcome.trim(),
                        })
                      }
                    >
                      {status === "FULFILLED" ? "Record as fulfilled" : "Decline request"}
                    </Button>
                  ))}
                </div>
              </section>
            )}
            {staff && (
              <section className="border-t pt-4">
                <h3 className="font-semibold">History</h3>
                <ul className="divide-y">
                  {selected.history?.map((entry) => (
                    <li key={entry.id} className="py-2 text-sm">
                      <p>
                        {entry.action.toLowerCase().replaceAll("_", " ")} ·{" "}
                        {entry.actor_name ?? "Former account"} ·{" "}
                        {new Date(entry.created_at).toLocaleString()}
                      </p>
                      {Object.entries(entry.details)
                        .filter(
                          ([key, value]) =>
                            value &&
                            ["officer_name", "due_on", "reference", "decision_reference"].includes(
                              key,
                            ),
                        )
                        .map(([key, value]) => (
                          <p key={key} className="text-muted-foreground">
                            {key.replaceAll("_", " ")}: {String(value)}
                          </p>
                        ))}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </AppDrawer>
    </PageShell>
  );
}
