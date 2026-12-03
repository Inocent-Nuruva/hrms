"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button, Field, Input, Textarea } from "@fluentui/react-components";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  listPayrollRemittances,
  recordPayrollRemittance,
  reversePayrollRemittance,
  type AdminRecord,
} from "@/lib/admin-api";

const emptyPayment = {
  component: "",
  amount: "",
  date: "",
  reference: "",
  replaces: null as number | null,
};

export function PayrollRemittanceForm({
  rows,
  getToken,
  refresh,
}: {
  rows: AdminRecord[];
  getToken: () => string;
  refresh: () => Promise<void>;
}) {
  const [run, setRun] = useState("");
  const [payments, setPayments] = useState<AdminRecord[]>([]);
  const [payment, setPayment] = useState(emptyPayment);
  const [reversing, setReversing] = useState<AdminRecord | null>(null);
  const [reason, setReason] = useState("");
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const runOptions = [
    ...new Map(
      rows.map((row) => [
        String(row.payroll_run_id),
        String(row.run_label ?? `Payroll run ${row.payroll_run_id}`),
      ]),
    ).entries(),
  ].map(([value, label]) => ({ value, label }));
  const liabilities = rows.filter(
    (row) => String(row.payroll_run_id) === run && Number(row.outstanding_amount) > 0,
  );

  useEffect(() => {
    if (!run) return;
    let current = true;
    setLoading(true);
    setPayments([]);
    listPayrollRemittances(getToken(), Number(run))
      .then((result) => {
        if (current) setPayments(result);
      })
      .catch((cause) => {
        if (current) setError(cause instanceof Error ? cause.message : "Could not load payments.");
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [getToken, revision, run]);

  async function afterChange(success: string) {
    setMessage(success);
    setRevision((value) => value + 1);
    try {
      await refresh();
    } catch {
      setError("The payment change was saved. Reload the report to refresh outstanding balances.");
    }
  }

  async function record(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!run || !payment.component || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await recordPayrollRemittance(getToken(), Number(run), {
        component_code: payment.component,
        amount: payment.amount,
        paid_on: payment.date,
        reference: payment.reference.trim(),
        replaces_remittance_id: payment.replaces ?? undefined,
      });
      setPayment(emptyPayment);
      await afterChange("Payment recorded.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Payment could not be recorded.");
    } finally {
      setBusy(false);
    }
  }

  async function reverse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reversing || !reason.trim() || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await reversePayrollRemittance(getToken(), Number(run), Number(reversing.id), reason.trim());
      setReversing(null);
      setReason("");
      await afterChange(
        "Payment record reversed. The balance has been restored to the outstanding liability.",
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Payment could not be reversed.");
    } finally {
      setBusy(false);
    }
  }

  if (!runOptions.length) return null;
  return (
    <details className="space-y-4 rounded border p-3">
      <summary className="cursor-pointer font-semibold">Statutory payments</summary>
      <Field label="Payroll run">
        <SearchableSelect
          ariaLabel="Payroll run"
          value={run}
          onChange={(value) => {
            setRun(value);
            setPayment(emptyPayment);
            setReversing(null);
            setError("");
            setMessage("");
          }}
          options={runOptions}
          disabled={busy}
        />
      </Field>
      {run && liabilities.length > 0 && (
        <form
          className="grid gap-3 sm:grid-cols-2"
          aria-label="Record statutory payment"
          onSubmit={record}
        >
          <Field label="Liability" required>
            <SearchableSelect
              ariaLabel="Liability"
              value={payment.component}
              onChange={(component) => setPayment((current) => ({ ...current, component }))}
              options={liabilities.map((row) => ({
                value: String(row.component_code),
                label: `${row.component_code} · ${row.outstanding_amount} outstanding`,
              }))}
              disabled={busy}
            />
          </Field>
          <Field label="Amount paid" required>
            <Input
              type="number"
              min="0.01"
              step="0.01"
              required
              value={payment.amount}
              onChange={(_, data) => setPayment((current) => ({ ...current, amount: data.value }))}
            />
          </Field>
          <Field label="Payment date" required>
            <Input
              type="date"
              required
              value={payment.date}
              onChange={(_, data) => setPayment((current) => ({ ...current, date: data.value }))}
            />
          </Field>
          <Field label="Receipt or payment reference" required>
            <Input
              required
              maxLength={150}
              value={payment.reference}
              onChange={(_, data) =>
                setPayment((current) => ({ ...current, reference: data.value }))
              }
            />
          </Field>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Button
              type="submit"
              disabled={busy || !payment.component || !payment.reference.trim()}
            >
              {payment.replaces ? "Record replacement" : "Record payment"}
            </Button>
            {payment.replaces && (
              <Button type="button" disabled={busy} onClick={() => setPayment(emptyPayment)}>
                Cancel replacement
              </Button>
            )}
          </div>
        </form>
      )}
      {run && (
        <section className="space-y-2" aria-label="Recorded statutory payments">
          <h3 className="text-sm font-semibold">Recorded payments</h3>
          {loading ? (
            <p>Loading payments…</p>
          ) : !payments.length ? (
            <p>No payments recorded for this run.</p>
          ) : (
            <ul className="divide-y">
              {payments.map((receipt) => (
                <li
                  key={String(receipt.id)}
                  className="flex flex-wrap items-start justify-between gap-2 py-2 text-sm"
                >
                  <div>
                    <p>
                      {String(receipt.reference)} · {String(receipt.component_code)} ·{" "}
                      {String(receipt.amount)} · {String(receipt.paid_on)}
                    </p>
                    {Boolean(receipt.reversed_at) && (
                      <p className="text-muted-foreground">
                        Reversed · {String(receipt.reversal_reason)}
                      </p>
                    )}
                  </div>
                  {receipt.reversed_at ? (
                    !payments.some((row) => row.replaces_remittance_id === receipt.id) &&
                    liabilities.length > 0 && (
                      <Button
                        size="small"
                        disabled={busy}
                        onClick={() =>
                          setPayment({
                            component: liabilities.some(
                              (row) => row.component_code === receipt.component_code,
                            )
                              ? String(receipt.component_code)
                              : "",
                            amount: String(receipt.amount),
                            date: String(receipt.paid_on),
                            reference: String(receipt.reference),
                            replaces: Number(receipt.id),
                          })
                        }
                      >
                        Replace
                      </Button>
                    )
                  ) : (
                    <Button
                      size="small"
                      disabled={busy}
                      onClick={() => {
                        setReversing(receipt);
                        setReason("");
                      }}
                    >
                      Reverse record
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {reversing && (
        <form
          aria-label="Reverse payment"
          className="space-y-2 rounded border p-3"
          onSubmit={reverse}
        >
          <p>
            Reverse {String(reversing.reference)}. This updates the HRMS ledger. Any bank or
            authority correction must be made separately.
          </p>
          <Field label="Reversal reason" required>
            <Textarea
              required
              maxLength={1000}
              value={reason}
              onChange={(_, data) => setReason(data.value)}
            />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" appearance="primary" disabled={busy || !reason.trim()}>
              Confirm reversal
            </Button>
            <Button type="button" disabled={busy} onClick={() => setReversing(null)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </details>
  );
}
