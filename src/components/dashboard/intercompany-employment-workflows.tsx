import Link from "next/link";
import { Button } from "@/components/ui/button";
import type {
  IntercompanyWorkflowItem,
  IntercompanyWorkflows,
} from "@/services/intercompany-workflows";

const labels: Record<IntercompanyWorkflowItem["kind"], string> = {
  leave: "Leave",
  loan_advance: "Loans and advances",
  wage_hold: "Wage holds and releases",
  final_settlement: "Final settlement",
  payroll: "Payroll enrollment",
};

const statusLabels: Record<IntercompanyWorkflowItem["status"], string> = {
  ACTION_REQUIRED: "Action required",
  LOCAL_WORKFLOW: "In company workflow",
  RETAINED: "Retained by company",
  RESOLVED: "Resolved",
  NOT_APPLICABLE: "Not applicable",
};

const recordLabels: Record<string, string> = {
  offboarding: "Separation",
  leave_exit: "Exit leave",
  leave_balance: "Leave balance",
  leave_item: "Leave settlement item",
  loan: "Finance account",
  exit_recovery: "Exit recovery",
  wage_hold: "Wage hold",
  wage_release: "Wage release",
  payroll_profile: "Payroll profile",
  final_settlement: "Payroll final settlement",
  final_salary: "Final salary item",
  settlement_item: "Separation settlement item",
  enrollment: "Enrollment",
};

function companyWorkflow(item: IntercompanyWorkflowItem) {
  const separation = item.records.find(
    (record) => record.kind === "offboarding",
  )?.id;
  switch (item.kind) {
    case "leave":
      return separation
        ? `/dashboard/employees/offboarding?request_id=${separation}`
        : "/dashboard/leave-management/operations";
    case "loan_advance":
      return "/dashboard/finance/accounts";
    case "wage_hold":
      return "/dashboard/payroll/activation";
    case "final_settlement":
      return separation
        ? `/dashboard/payroll/final-settlements?case=${separation}`
        : "/dashboard/payroll/final-settlements";
    case "payroll": {
      const enrollment = item.records
        .filter(
          (record) => record.kind === "enrollment" && record.status !== "ENDED",
        )
        .at(-1);
      return enrollment
        ? `/dashboard/payroll/enrollment/${enrollment.id}`
        : "/dashboard/payroll/enrollment";
    }
  }
}

export function IntercompanyEmploymentWorkflows({
  data,
  error,
  refresh,
  canOpen,
}: {
  data?: IntercompanyWorkflows;
  error?: string;
  refresh: () => void;
  canOpen: (path: string) => boolean;
}) {
  return (
    <section
      aria-label="Company workflow handoffs"
      className="space-y-3 rounded-lg border bg-card p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Company workflow handoffs</h2>
        {!data?.archived && (
          <Button type="button" variant="outline" size="sm" onClick={refresh}>
            Refresh workflow status
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!data && !error && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading company workflows…
        </p>
      )}
      {data?.archived && (
        <p className="text-sm text-muted-foreground">
          {data.snapshot
            ? "Recorded company workflow evidence."
            : "This case has no recorded workflow checklist."}
        </p>
      )}
      {data && !data.archived && !data.snapshot?.employee_id && (
        <p className="text-sm text-muted-foreground">
          The receiving employee will be available after receiving HR accepts
          the case.
        </p>
      )}
      {data?.blockers.some((blocker) => blocker.side !== data.side) && (
        <p className="text-sm text-destructive">
          The receiving company has a workflow to resolve before completion.
        </p>
      )}
      {data?.snapshot?.items.length ? (
        <ul className="space-y-2">
          {data.snapshot.items.map((item) => {
            const href = companyWorkflow(item);
            return (
              <li
                className="space-y-1 rounded-md border px-3 py-2 text-sm"
                key={item.kind}
              >
                <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                  <span className="font-medium">{labels[item.kind]}</span>
                  <span
                    className={
                      item.status === "ACTION_REQUIRED"
                        ? "text-destructive"
                        : "text-muted-foreground"
                    }
                  >
                    {statusLabels[item.status]}
                  </span>
                </div>
                <p className="text-muted-foreground">{item.detail}</p>
                {item.records.length > 0 && (
                  <details>
                    <summary className="cursor-pointer">
                      Linked records ({item.records.length})
                    </summary>
                    <ul className="mt-1 space-y-1 pl-3">
                      {item.records.map((record) => (
                        <li key={`${record.kind}:${record.id}`}>
                          {recordLabels[record.kind] ?? "Workflow record"} #
                          {record.id} ·{" "}
                          {record.status.toLowerCase().replaceAll("_", " ")}
                          {record.effective_from &&
                            ` · ${record.effective_from}${record.effective_to ? ` to ${record.effective_to}` : ""}`}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {item.status !== "NOT_APPLICABLE" && canOpen(href) && (
                  <Link
                    href={href}
                    className="inline-block text-primary underline"
                  >
                    Open company workflow
                    <span className="sr-only"> for {labels[item.kind]}</span>
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
