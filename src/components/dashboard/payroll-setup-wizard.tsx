"use client";

import { useEffect, useState } from "react";
import { Button } from "@fluentui/react-components";
import {
  activatePayrollSetup,
  getPayrollSetup,
  savePayrollSetup,
  type PayrollSetup,
} from "@/lib/admin-api";

export function PayrollSetupWizard({
  getToken,
  canManage,
  onConfigure,
}: {
  getToken: () => string | null;
  canManage: boolean;
  onConfigure: (step: number) => void;
}) {
  const [data, setData] = useState<PayrollSetup | null>(null);
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let mounted = true;
    const token = getToken();
    if (!token) {
      setError("Sign in to load payroll setup.");
      return;
    }
    getPayrollSetup(token)
      .then((result) => {
        if (mounted) {
          setData(result);
          setStep(result.progress?.current_step ?? 1);
        }
      })
      .catch((e) => {
        if (mounted) setError(e.message);
      });
    return () => {
      mounted = false;
    };
  }, [getToken]);

  async function save(next: number, action: "save" | "open" | "activate") {
    const token = getToken();
    if (!token || !data) return;
    setBusy(true);
    setError("");
    try {
      if (action === "activate") {
        if (!data.rehearsal?.calculation_hash) return;
        await activatePayrollSetup(
          token,
          data.rehearsal.id,
          data.rehearsal.calculation_hash,
        );
      } else if (canManage && (action !== "open" || data.progress))
        await savePayrollSetup(token, next);
      if (action === "open") {
        onConfigure(next);
        return;
      }
      const result = await getPayrollSetup(token);
      setData(result);
      setStep(next);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Payroll setup could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  }
  const check = data?.checks[step - 1];
  return (
    <section className="space-y-4 rounded-xl border bg-card p-5">
      <h2 className="text-lg font-semibold">Company payroll setup</h2>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p role="status">Loading company setup…</p>}
      {data && check && (
        <>
          <p>
            {data.progress?.activated_at
              ? "Activated with a verified parallel payroll run."
              : data.progress
                ? "Setup in progress"
                : "Starting setup for a new payroll company requires a successful parallel test before live processing."}
          </p>
          <div className="grid gap-5 md:grid-cols-[minmax(12rem,1fr)_2fr]">
            <ol className="space-y-1">
              {data.checks.map((item, i) => (
                <li key={item.title}>
                  <button
                    type="button"
                    aria-current={step === i + 1 ? "step" : undefined}
                    className="w-full rounded px-2 py-1.5 text-left hover:bg-muted aria-[current=step]:bg-muted"
                    disabled={busy}
                    onClick={() => setStep(i + 1)}
                  >
                    {i + 1}. {item.title}
                  </button>
                </li>
              ))}
            </ol>
            <div className="space-y-3">
              <h3 className="font-semibold">{check.title}</h3>
              <p>{check.detail}</p>
              <p className="text-sm text-muted-foreground">
                {check.ok ? "Check passed" : "Action required"}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button disabled={busy} onClick={() => void save(step, "open")}>
                  {step === 12 ? "Open payroll runs" : "Open configuration"}
                </Button>
                {canManage && (
                  <Button
                    disabled={busy}
                    onClick={() =>
                      void save(
                        data.progress ? Math.min(12, step + 1) : step,
                        "save",
                      )
                    }
                  >
                    {data.progress
                      ? "Save and continue"
                      : "Start payroll setup"}
                  </Button>
                )}
                {step === 12 && canManage && (
                  <Button
                    appearance="primary"
                    disabled={
                      busy ||
                      !data.progress ||
                      data.checks.some((c) => !c.ok) ||
                      data.progress.activated_run_id === data.rehearsal?.id
                    }
                    onClick={() => void save(12, "activate")}
                  >
                    Activate payroll
                  </Button>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
