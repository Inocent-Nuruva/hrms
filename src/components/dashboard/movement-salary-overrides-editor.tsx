"use client";

import { FluentLoadingIndicator } from "@/components/common/FluentLoadingIndicator";
import * as React from "react";
import { Badge, Card, Field, Input } from "@fluentui/react-components";
import { Money20Regular } from "@fluentui/react-icons";

import {
  describeStructureLineDefault,
  fetchPayrollSalaryStructure,
  getEmployeePayrollSalary,
  isOverridableStructureLine,
  structureLineOverrideValue,
  type AdminRecord,
  type PayrollSalaryStructureSummary,
} from "@/lib/admin-api";
import { readStoredSessionTokens } from "@/lib/session-client";
import { FluentSelect } from "@/components/ui/fluent-select";

/** Non-negative decimal accepted by the server's @IsNumberString. */
const NUMBER_PATTERN = /^\+?(\d+(\.\d+)?|\.\d+)$/;
/** Same upper bound the server applies to structure and override rates. */
const MAX_RATE = 1000;

export type SalaryOverridePayload = {
  component_code: string;
  amount?: string;
  rate?: string;
  excluded?: boolean;
};

/** Override map as stored on compensation versions and movement changes. */
export type StoredSalaryOverrides = Record<
  string,
  { amount?: string | null; rate?: string | null; excluded?: boolean }
>;

export type SalaryOverridesState = {
  /**
   * The overrides to send, or null to leave them to the server: it keeps the
   * overrides saved on the movement (edit) or carries the employee's current
   * ones over on apply (create). Null until the user changes an override.
   */
  overrides: SalaryOverridePayload[] | null;
  /** Override edits exist but the target structure's lines are loading. */
  pending: boolean;
  /** Why the edits can't be saved, when they can't. */
  error: string | null;
};

type DraftMode = "default" | "amount" | "rate" | "exclude";
type Draft = { mode: DraftMode; value: string };

type StructureLine = {
  code: string;
  name: string;
  /** The structure default in words, e.g. "10% of basic". */
  defaultLabel: string;
  /** The override value the line takes; null lines can only be excluded. */
  valueKind: "amount" | "rate" | null;
};

const DEFAULT_DRAFT: Draft = { mode: "default", value: "" };

function str(row: AdminRecord | null | undefined, ...keys: string[]) {
  if (!row) return "";
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) {
      return String(value);
    }
  }
  return "";
}

function asRecord(value: unknown): AdminRecord | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as AdminRecord)
    : null;
}

function draftFromStored(
  stored: StoredSalaryOverrides[string] | undefined,
): Draft {
  if (!stored) return DEFAULT_DRAFT;
  if (stored.excluded) return { mode: "exclude", value: "" };
  if (stored.amount) return { mode: "amount", value: stored.amount };
  if (stored.rate) return { mode: "rate", value: stored.rate };
  return DEFAULT_DRAFT;
}

function draftsFromStored(stored: StoredSalaryOverrides | null | undefined) {
  const drafts: Record<string, Draft> = {};
  for (const [code, value] of Object.entries(stored ?? {})) {
    const draft = draftFromStored(value);
    if (draft.mode !== "default") drafts[code.toUpperCase()] = draft;
  }
  return drafts;
}

function draftError(draft: Draft) {
  if (draft.mode !== "amount" && draft.mode !== "rate") return null;
  const value = draft.value.trim();
  if (!NUMBER_PATTERN.test(value)) return "Enter a non-negative number.";
  if (draft.mode === "rate" && Number(value) > MAX_RATE) {
    return `A rate can be at most ${MAX_RATE}%.`;
  }
  return null;
}

/**
 * Picks the structure version in effect on a date, as the server resolves it:
 * ACTIVE versions, plus RETIRED ones when the employee keeps their current
 * structure (payroll still pays from a retired version inside its range).
 */
function pickStructureVersion(
  structures: PayrollSalaryStructureSummary[],
  code: string,
  onDate: string,
  includeRetired: boolean,
) {
  const statuses = includeRetired ? ["ACTIVE", "RETIRED"] : ["ACTIVE"];
  return structures
    .filter(
      (row) =>
        row.code === code &&
        statuses.includes(String(row.status).toUpperCase()),
    )
    .sort(
      (left, right) =>
        String(right.effectiveFrom ?? "").localeCompare(
          String(left.effectiveFrom ?? ""),
        ) || Number(right.versionNumber) - Number(left.versionNumber),
    )
    .find((row) => {
      const from = String(row.effectiveFrom ?? "");
      const to = String(row.effectiveTo ?? "");
      return !onDate || (from <= onDate && (!to || to >= onDate));
    });
}

/**
 * Edits an employee's per-component overrides for a salary revision. Starts
 * from the overrides saved on the movement (when editing) or the employee's
 * current ones. Edits live in one map keyed by component code, so they
 * survive any number of structure switches; components missing from the
 * shown structure are listed as dropped.
 */
export function MovementSalaryOverridesEditor({
  employeeId,
  targetStructureCode,
  effectiveDate,
  structures,
  initialOverrides,
  onChange,
}: {
  employeeId: string;
  targetStructureCode: string;
  effectiveDate: string;
  /** Salary structures, all versions (`versions: "all"`). */
  structures: PayrollSalaryStructureSummary[];
  /** Overrides saved on the movement being edited, for this employee. */
  initialOverrides?: StoredSalaryOverrides | null;
  /** Must be stable (useCallback); called whenever the state changes. */
  onChange: (state: SalaryOverridesState) => void;
}) {
  const [currentCode, setCurrentCode] = React.useState("");
  const [currentOverrides, setCurrentOverrides] =
    React.useState<StoredSalaryOverrides | null>(null);
  const [salaryState, setSalaryState] = React.useState<
    "idle" | "loading" | "ready" | "unavailable"
  >("idle");
  const [lines, setLines] = React.useState<StructureLine[] | null>(null);
  const [linesState, setLinesState] = React.useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");
  // null until the user changes an override; then it holds every edit.
  const [edited, setEdited] = React.useState<Record<string, Draft> | null>(
    null,
  );

  React.useEffect(() => {
    setEdited(null);
    setCurrentCode("");
    setCurrentOverrides(null);
    const token = readStoredSessionTokens().accessToken.trim();
    if (!token || !employeeId) {
      setSalaryState("idle");
      return;
    }
    let cancelled = false;
    setSalaryState("loading");
    getEmployeePayrollSalary(token, employeeId)
      .then((salary) => {
        if (cancelled) return;
        const compensation = asRecord(salary?.compensation);
        setCurrentCode(str(compensation, "salaryStructureCode"));
        setCurrentOverrides(
          (asRecord(
            compensation?.componentOverrides,
          ) as StoredSalaryOverrides | null) ?? null,
        );
        setSalaryState("ready");
      })
      .catch(() => {
        if (!cancelled) setSalaryState("unavailable");
      });
    return () => {
      cancelled = true;
    };
  }, [employeeId]);

  const requestedCode = targetStructureCode.trim().toUpperCase();
  const resolvedCode = requestedCode || currentCode;
  const keepsCurrentCode = !requestedCode || requestedCode === currentCode;
  const structureRow = React.useMemo(
    () =>
      resolvedCode
        ? pickStructureVersion(
            structures,
            resolvedCode,
            effectiveDate,
            keepsCurrentCode,
          )
        : undefined,
    [structures, resolvedCode, effectiveDate, keepsCurrentCode],
  );
  const structureId = structureRow ? String(structureRow.id) : "";

  React.useEffect(() => {
    const token = readStoredSessionTokens().accessToken.trim();
    setLines(null);
    if (salaryState !== "ready" || !structureId || !token) {
      setLinesState("idle");
      return;
    }
    let cancelled = false;
    setLinesState("loading");
    fetchPayrollSalaryStructure(token, structureId)
      .then((detail) => {
        if (cancelled) return;
        // Only lines whose component allows employee overrides (never the
        // employee-specific basic or statutory lines) can be adjusted.
        setLines(
          (Array.isArray(detail?.lines) ? detail.lines : [])
            .filter(
              (line) => line.component?.code && isOverridableStructureLine(line),
            )
            .map((line) => ({
              code: line.component.code.toUpperCase(),
              name: line.component.name || line.component.code,
              defaultLabel: describeStructureLineDefault(line),
              valueKind: structureLineOverrideValue(line),
            })),
        );
        setLinesState("ready");
      })
      .catch(() => {
        if (!cancelled) setLinesState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [salaryState, structureId]);

  const baseline = React.useMemo(
    () => draftsFromStored(initialOverrides ?? currentOverrides),
    [initialOverrides, currentOverrides],
  );
  const drafts = edited ?? baseline;
  const touched = edited !== null;
  const editable = salaryState === "ready" && linesState === "ready" && !!lines;
  const lineCodes = React.useMemo(
    () => new Set((lines ?? []).map((line) => line.code)),
    [lines],
  );
  const dropped = editable
    ? Object.keys(drafts).filter((code) => !lineCodes.has(code))
    : [];
  const noVersion = salaryState === "ready" && !!resolvedCode && !structureRow;

  const state = React.useMemo<SalaryOverridesState>(() => {
    if (!touched) return { overrides: null, pending: false, error: null };
    if (salaryState === "loading" || linesState === "loading") {
      return { overrides: null, pending: true, error: null };
    }
    if (!editable) {
      return {
        overrides: null,
        pending: false,
        error: noVersion
          ? `${resolvedCode} has no version effective on ${effectiveDate || "the effective date"}, so the override edits can't be saved.`
          : "The structure lines couldn't be loaded, so the override edits can't be saved.",
      };
    }
    const overrides: SalaryOverridePayload[] = [];
    let error: string | null = null;
    for (const line of lines ?? []) {
      const draft = drafts[line.code];
      if (!draft || draft.mode === "default") continue;
      if (draft.mode === "exclude") {
        overrides.push({ component_code: line.code, excluded: true });
        continue;
      }
      const message =
        draft.mode !== line.valueKind
          ? line.valueKind
            ? `use ${line.valueKind === "rate" ? "a percentage" : "a fixed amount"} or exclude it.`
            : "it can only be excluded."
          : draftError(draft);
      if (message && !error) error = `${line.name}: ${message}`;
      overrides.push({
        component_code: line.code,
        ...(draft.mode === "amount"
          ? { amount: draft.value.trim() }
          : { rate: draft.value.trim() }),
      });
    }
    return { overrides, pending: false, error };
  }, [
    touched,
    salaryState,
    linesState,
    editable,
    noVersion,
    resolvedCode,
    effectiveDate,
    lines,
    drafts,
  ]);

  React.useEffect(() => {
    onChange(state);
  }, [state, onChange]);

  function updateDraft(code: string, next: Draft) {
    const updated = { ...drafts };
    if (next.mode === "default") delete updated[code];
    else updated[code] = next;
    setEdited(updated);
  }

  if (!employeeId) return null;

  return (
    <Card
      appearance="outline"
      className="overflow-hidden !border-[color:rgb(var(--primary-rgb)/0.22)] !bg-[color:rgb(var(--primary-rgb)/0.035)] !p-0 text-sm shadow-sm md:col-span-2"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[color:rgb(var(--primary-rgb)/0.16)] bg-[color:rgb(var(--primary-rgb)/0.065)] px-4 py-4">
        <div className="flex min-w-0 items-start gap-3">
          <Money20Regular className="mt-0.5 size-5 shrink-0 text-primary" />
          <div className="min-w-0">
            <h3 className="font-semibold text-foreground">
              Salary component adjustments
            </h3>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              Customize allowances and deductions for{" "}
              {resolvedCode || "the selected salary structure"}. Components left
              unchanged continue using their structure defaults.
            </p>
          </div>
        </div>
        {editable ? (
          <Badge appearance="tint" color="informative">
            {lines.length} adjustable{" "}
            {lines.length === 1 ? "component" : "components"}
          </Badge>
        ) : null}
      </div>

      <div className="bg-background/55 px-4 py-2">
        {salaryState === "loading" || linesState === "loading" ? (
          <div
            className="flex items-center gap-2 text-xs text-muted-foreground"
            role="status"
          >
            <FluentLoadingIndicator className="size-3.5 animate-spin" />
            Loading structure lines…
          </div>
        ) : null}

        {salaryState === "unavailable" ? (
          <p className="text-xs text-muted-foreground">
            You don&apos;t have access to payroll salary details, so overrides
            can&apos;t be edited here. Overrides already saved on this movement
            are kept; otherwise the employee&apos;s current overrides carry over
            for components the new structure shares.
          </p>
        ) : null}

        {salaryState === "ready" && !resolvedCode ? (
          <p className="text-xs text-muted-foreground">
            This employee has no salary structure. Choose one above to set
            overrides.
          </p>
        ) : null}

        {noVersion ? (
          <p className="text-xs text-amber-700 dark:text-amber-300">
            {resolvedCode} has no {keepsCurrentCode ? "" : "active "}version
            effective on {effectiveDate || "the effective date"}.
          </p>
        ) : null}

        {linesState === "error" ? (
          <p className="text-xs text-rose-600">
            Couldn&apos;t load the lines of {resolvedCode}.
          </p>
        ) : null}

        {dropped.length > 0 ? (
          <p className="rounded-md border border-amber-300/70 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
            Not in {resolvedCode}, so these overrides will be dropped:{" "}
            {dropped.join(", ")}.
          </p>
        ) : null}

        {editable && lines.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {resolvedCode} has no components that allow employee overrides.
          </p>
        ) : null}

        {editable
          ? lines.map((line) => {
              const draft = drafts[line.code] ?? DEFAULT_DRAFT;
              const needsValue =
                draft.mode === "amount" || draft.mode === "rate";
              const invalid = needsValue && draftError(draft) !== null;
              return (
                <div
                  key={line.code}
                  className="grid items-start gap-3 border-t border-border/70 py-3 first:border-t-0 md:grid-cols-[minmax(0,1fr)_170px_180px]"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{line.name}</p>
                    <p className="text-xs text-muted-foreground">
                      Default {line.defaultLabel}
                    </p>
                  </div>
                  <FluentSelect
                    ariaLabel={`${line.name} override`}
                    className="w-full"
                    value={draft.mode}
                    onChange={(value) =>
                      updateDraft(line.code, {
                        mode: value as DraftMode,
                        value: "",
                      })
                    }
                    options={[
                      { value: "default", label: "Use default" },
                      ...(line.valueKind === "amount" || draft.mode === "amount"
                        ? [{ value: "amount", label: "Fixed amount" }]
                        : []),
                      ...(line.valueKind === "rate" || draft.mode === "rate"
                        ? [{ value: "rate", label: "Percentage" }]
                        : []),
                      { value: "exclude", label: "Exclude" },
                    ]}
                  />
                  <Field
                    validationState={invalid ? "error" : "none"}
                    validationMessage={invalid ? draftError(draft) : undefined}
                  >
                    <Input
                      className="w-full"
                      aria-label={`${line.name} override value`}
                      inputMode="decimal"
                      disabled={!needsValue}
                      placeholder={draft.mode === "rate" ? "Rate %" : "Amount"}
                      value={draft.value}
                      onChange={(_event, data) =>
                        updateDraft(line.code, {
                          ...draft,
                          value: data.value,
                        })
                      }
                    />
                  </Field>
                </div>
              );
            })
          : null}
      </div>
    </Card>
  );
}
