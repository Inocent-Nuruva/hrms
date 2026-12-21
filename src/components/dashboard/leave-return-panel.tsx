"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { proposeLeaveExtension, recordLeaveReturn } from "@/lib/admin-api";

interface LeaveReturnPanelProps {
  requestId: number;
  token: string;
  expected: string;
  actual: string;
  editable: boolean;
  extendable: boolean;
  onSaved: () => Promise<void>;
}

export function LeaveReturnPanel({
  requestId,
  token,
  expected,
  actual,
  editable,
  extendable,
  onSaved,
}: LeaveReturnPanelProps) {
  const [editing, setEditing] = useState<"return" | "extension" | null>(null);
  const [expectedDate, setExpectedDate] = useState(expected);
  const [actualDate, setActualDate] = useState(actual);
  const [reference, setReference] = useState("");
  const [extensionEnd, setExtensionEnd] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!token) return;
    setBusy(true);
    setError("");
    try {
      if (editing === "extension")
        await proposeLeaveExtension(token, requestId, {
          end_date: extensionEnd,
          reason: reference.trim(),
        });
      else
        await recordLeaveReturn(token, requestId, {
          expected_return_date: expectedDate || undefined,
          actual_return_date: actualDate || undefined,
          evidence_reference: reference.trim(),
        });
      await onSaved();
      setEditing(null);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Unable to record the return.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="space-y-3 rounded-lg border border-border p-3"
      aria-label="Return to work"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Return to work</h3>
        <div className="flex flex-wrap gap-2">
          {editable && !editing ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditing("return")}
            >
              Record return
            </Button>
          ) : null}
          {extendable && !editing && !actual ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditing("extension")}
            >
              Request extension
            </Button>
          ) : null}
        </div>
      </div>
      {editing ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {editing === "return" ? (
            <>
              <label className="space-y-1 text-sm">
                Expected return
                <Input
                  type="date"
                  value={expectedDate}
                  onChange={(event) => setExpectedDate(event.target.value)}
                />
              </label>
              <label className="space-y-1 text-sm">
                Actual return
                <Input
                  type="date"
                  value={actualDate}
                  disabled={Boolean(actual)}
                  onChange={(event) => setActualDate(event.target.value)}
                />
              </label>
            </>
          ) : (
            <label className="space-y-1 text-sm">
              New last day
              <Input
                type="date"
                value={extensionEnd}
                onChange={(event) => setExtensionEnd(event.target.value)}
              />
            </label>
          )}
          <label className="space-y-1 text-sm sm:col-span-2">
            {editing === "return" ? "Evidence reference" : "Reason"}
            <Input
              value={reference}
              maxLength={500}
              onChange={(event) => setReference(event.target.value)}
            />
          </label>
          {error ? (
            <p role="alert" className="text-sm text-destructive sm:col-span-2">
              {error}
            </p>
          ) : null}
          <div className="flex gap-2 sm:col-span-2">
            <Button
              type="button"
              size="sm"
              disabled={
                busy ||
                !reference.trim() ||
                (editing === "extension"
                  ? !extensionEnd
                  : !(expectedDate || actualDate))
              }
              onClick={() => void save()}
            >
              {editing === "extension" ? "Submit extension" : "Save"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => setEditing(null)}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-muted-foreground">Expected</dt>
            <dd>{expected || "Unrecorded"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Actual</dt>
            <dd>{actual || "Unconfirmed"}</dd>
          </div>
        </dl>
      )}
    </section>
  );
}
