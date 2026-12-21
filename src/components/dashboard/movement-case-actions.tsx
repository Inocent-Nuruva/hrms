"use client";

import { useState } from "react";
import { AppDrawer } from "@/components/ui/app-drawer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  createMovementRestoration,
  recordMovementCaseDecision,
  type AdminRecord,
} from "@/lib/admin-api";
import { useDashboardActor } from "@/hooks/use-dashboard-actor";
import { canPerformPermission } from "@/lib/dashboard-permissions";

export function MovementCaseActions({
  row,
  token,
  onSaved,
}: {
  row: AdminRecord;
  token: string;
  onSaved: () => Promise<void>;
}) {
  const actor = useDashboardActor();
  const canReview = canPerformPermission(
    actor.permissionLabels,
    "employee_movements:legal-review",
  );
  const canAppeal = canPerformPermission(
    actor.permissionLabels,
    "employee_movements:appeal-review",
  );
  const canRestore =
    row.status === "APPLIED" &&
    canPerformPermission(actor.permissionLabels, "employee_movements:create");
  const [open, setOpen] = useState(false);
  const [action, setAction] = useState("");
  const [evidence, setEvidence] = useState("");
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!canReview && !canAppeal && !canRestore) return null;

  async function save() {
    if (!token) return;
    setBusy(true);
    setError("");
    try {
      if (action === "RESTORE") {
        await createMovementRestoration(token, Number(row.id), {
          effective_date: date,
          reason: evidence.trim(),
        });
      } else {
        await recordMovementCaseDecision(token, Number(row.id), {
          action,
          evidence_reference: evidence.trim(),
        });
      }
      await onSaved();
      setOpen(false);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Unable to save the movement decision.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => {
          setError("");
          setAction("");
          setEvidence("");
          setOpen(true);
        }}
      >
        Case actions
      </Button>
      <AppDrawer
        open={open}
        onOpenChange={setOpen}
        title="Movement case actions"
      >
        <div className="space-y-4 p-4">
          <label className="block space-y-1 text-sm">
            Action
            <select
              className="block w-full rounded-md border bg-background p-2"
              value={action}
              onChange={(event) => setAction(event.target.value)}
            >
              <option value="">Select action</option>
              {canReview && row.status !== "APPLIED" ? (
                <option value="LEGAL_APPROVED">Confirm legal review</option>
              ) : null}
              {canAppeal ? (
                <>
                  <option value="APPEAL_OPENED">Record appeal</option>
                  <option value="APPEAL_UPHELD">Uphold appeal</option>
                  <option value="APPEAL_DISMISSED">Dismiss appeal</option>
                </>
              ) : null}
              {canRestore ? (
                <option value="RESTORE">Create restoration draft</option>
              ) : null}
            </select>
          </label>
          {action === "RESTORE" ? (
            <label className="block space-y-1 text-sm">
              Effective date
              <Input
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </label>
          ) : null}
          <label className="block space-y-1 text-sm">
            Evidence reference or decision reason
            <Input
              value={evidence}
              maxLength={1000}
              onChange={(event) => setEvidence(event.target.value)}
            />
          </label>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <Button
            type="button"
            onClick={() => void save()}
            disabled={
              busy ||
              !action ||
              !evidence.trim() ||
              (action === "RESTORE" && !date)
            }
          >
            Save decision
          </Button>
        </div>
      </AppDrawer>
    </>
  );
}
