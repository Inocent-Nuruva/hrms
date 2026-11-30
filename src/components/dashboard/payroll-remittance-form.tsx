"use client";

import { useState } from "react";
import { Button } from "@fluentui/react-components";
import { recordPayrollRemittance, type AdminRecord } from "@/lib/admin-api";

export function PayrollRemittanceForm({
  rows,
  getToken,
  refresh,
}: {
  rows: AdminRecord[];
  getToken: () => string;
  refresh: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const open = rows.filter((row) => Number(row.outstanding_amount) > 0);
  if (!open.length) return null;
  return (
    <details className="rounded border p-3">
      <summary className="cursor-pointer font-semibold">
        Record a statutory remittance
      </summary>
      <form
        className="mt-3 grid gap-3 sm:grid-cols-2"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const values = new FormData(form);
          const row = open.find(
            (item) =>
              item.payroll_run_id + "/" + item.component_code ===
              values.get("liability"),
          );
          if (!row) return;
          setBusy(true);
          setMessage("");
          try {
            await recordPayrollRemittance(
              getToken(),
              Number(row.payroll_run_id),
              {
                component_code: row.component_code,
                amount: values.get("amount"),
                paid_on: values.get("date"),
                reference: String(values.get("reference")).trim(),
              },
            );
            form.reset();
            setMessage("Payment recorded.");
            await refresh();
          } catch (e) {
            setMessage(
              e instanceof Error ? e.message : "Payment could not be recorded.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Liability
          <select
            required
            name="liability"
            className="block w-full rounded border p-2"
          >
            {open.map((row) => {
              const key = row.payroll_run_id + "/" + row.component_code;
              return (
                <option key={key} value={key}>
                  {String(row.component_code)} · Run{" "}
                  {String(row.payroll_run_id)} ·{" "}
                  {String(row.outstanding_amount)} outstanding
                </option>
              );
            })}
          </select>
        </label>
        <label>
          Amount paid
          <input
            name="amount"
            type="number"
            min="0.01"
            step="0.01"
            required
            className="block w-full rounded border p-2"
          />
        </label>
        <label>
          Payment date
          <input
            name="date"
            type="date"
            required
            className="block w-full rounded border p-2"
          />
        </label>
        <label>
          Receipt or payment reference
          <input
            name="reference"
            maxLength={150}
            required
            className="block w-full rounded border p-2"
          />
        </label>
        <div>
          <Button type="submit" disabled={busy}>
            Record payment
          </Button>
        </div>
        {message && <p role="status">{message}</p>}
      </form>
    </details>
  );
}
