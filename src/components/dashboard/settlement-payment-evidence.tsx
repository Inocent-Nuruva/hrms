"use client";

import { useState, type FormEvent } from "react";
import { Button, Field, Input, Textarea } from "@fluentui/react-components";
import {
  downloadPayrollFinalSettlementEvidence,
  fileToBase64UploadDto,
  payrollFinalSettlementAction,
  type AdminRecord,
} from "@/lib/admin-api";
import { saveBlob } from "@/lib/contracts-api";
import { asRecord, asRecordArray } from "./talent-visuals";

export function settlementHasVerifiedEvidence(settlement: AdminRecord | null | undefined) {
  const history = asRecordArray(asRecord(settlement?.snapshot)?.workflow_history);
  return history.some(
    (event) => event.action === "PAYMENT" && Boolean(event.verified_by_company_user_id),
  );
}

export function SettlementPaymentEvidence({
  settlement,
  canRecord,
  canReview,
  getToken,
  onChanged,
}: {
  settlement: AdminRecord;
  canRecord: boolean;
  canReview: boolean;
  getToken: () => string;
  onChanged: (settlement: AdminRecord) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [date, setDate] = useState("");
  const [reference, setReference] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [reason, setReason] = useState("");
  const history = asRecordArray(asRecord(settlement.snapshot)?.workflow_history);
  const uploaded = [...history]
    .reverse()
    .find((entry) => entry.action === "PAYMENT_EVIDENCE_SUBMITTED");
  const last = history.at(-1);
  const status = String(settlement.status);
  const verified = settlementHasVerifiedEvidence(settlement);
  const awaitingReview = status === "PAYMENT_REVIEW" && uploaded?.document_id;
  const id = Number(settlement.id);
  const net = String(settlement.netSettlement ?? settlement.net_settlement ?? "");
  const canSubmit =
    canRecord && (status === "APPROVED" || (!verified && ["PAID", "RECONCILED"].includes(status)));

  async function change(
    action: "payment-evidence" | "payment-evidence/decision",
    body: () => Promise<AdminRecord>,
  ) {
    setBusy(true);
    setError("");
    try {
      const result = asRecord(
        await payrollFinalSettlementAction(getToken(), id, action, await body()),
      );
      if (!result) throw new Error("Reload the settlement to see the saved evidence.");
      onChanged(result);
      setReference("");
      setDate("");
      setFile(null);
      setReason("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update payment evidence.");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || !reference.trim() || !date) return;
    void change("payment-evidence", async () => ({
      amount: net,
      paid_on: date,
      reference: reference.trim(),
      file: await fileToBase64UploadDto(file),
    }));
  }

  async function download() {
    if (!uploaded?.document_id) return;
    setError("");
    try {
      const result = await downloadPayrollFinalSettlementEvidence(
        getToken(),
        id,
        Number(uploaded.document_id),
      );
      saveBlob(result.blob, result.filename);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not download evidence.");
    }
  }

  if (!canSubmit && !uploaded) return null;
  return (
    <section className="space-y-3 border-t py-3" aria-label="Settlement payment evidence">
      <h3 className="text-sm font-semibold">Payment evidence</h3>
      {last?.action === "PAYMENT_EVIDENCE_RETURNED" && (
        <p className="whitespace-pre-wrap text-sm">Returned: {String(last.reason)}</p>
      )}
      {uploaded && (
        <div className="space-y-2 text-sm">
          <p>
            {String(uploaded.payment_reference)} · {String(uploaded.paid_on)} ·{" "}
            {String(uploaded.amount)} {String(uploaded.currency ?? "")}
          </p>
          {verified && <p>Verified by Finance</p>}
          <Button size="small" onClick={() => void download()}>
            Download evidence
          </Button>
        </div>
      )}
      {canSubmit && (
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
          <p className="text-sm text-muted-foreground sm:col-span-2">
            {Number(net) > 0
              ? "Attach payment confirmation for the net settlement amount."
              : "Attach the approved reconciliation of the zero or negative balance."}
          </p>
          <Field label="Payment or reconciliation reference" required>
            <Input
              required
              maxLength={150}
              value={reference}
              onChange={(_, data) => setReference(data.value)}
            />
          </Field>
          <Field label="Evidence date" required>
            <Input type="date" required value={date} onChange={(_, data) => setDate(data.value)} />
          </Field>
          <Field label="Evidence file" required>
            <input
              type="file"
              required
              onChange={(event) => setFile(event.currentTarget.files?.[0] ?? null)}
            />
          </Field>
          <div className="sm:col-span-2">
            <Button type="submit" disabled={busy || !file || !date || !reference.trim()}>
              Submit evidence for verification
            </Button>
          </div>
        </form>
      )}
      {Boolean(awaitingReview) &&
        (canReview ? (
          <div className="space-y-2">
            <p className="text-sm">
              Check that the evidence matches the employee, amount, date and reference before
              verifying.
            </p>
            <Field label="Reason for returning evidence">
              <Textarea
                maxLength={1000}
                value={reason}
                onChange={(_, data) => setReason(data.value)}
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button
                appearance="primary"
                disabled={busy}
                onClick={() =>
                  void change("payment-evidence/decision", async () => ({
                    decision: "APPROVE",
                    document_id: uploaded?.document_id,
                  }))
                }
              >
                Verify payment evidence
              </Button>
              <Button
                disabled={busy || !reason.trim()}
                onClick={() =>
                  void change("payment-evidence/decision", async () => ({
                    decision: "REJECT",
                    document_id: uploaded?.document_id,
                    comments: reason.trim(),
                  }))
                }
              >
                Return evidence
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-sm">Awaiting verification by Finance.</p>
        ))}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
