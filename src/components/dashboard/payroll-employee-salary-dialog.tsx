"use client";

import { FluentLoadingIndicator } from "@/components/common/FluentLoadingIndicator";
import { DateInput } from "@/components/ui/date-input";
import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Badge,
  Button,
  Card,
  Field,
  Input,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
} from "@fluentui/react-components";

import { toast } from "@/components/ui/fluent-toast-store";
import { AppDrawer } from "@/components/ui/app-drawer";
import { Money20Regular } from "@fluentui/react-icons";

import { formatAdminValue } from "@/components/dashboard/admin-view-shared";
import { FluentSelect } from "@/components/ui/fluent-select";
import {
  assignEmployeePayrollSalary,
  assignablePayrollSalaryStructures,
  approveEmployeePayrollSalary,
  describeStructureLineDefault,
  fetchPayrollSalaryStructure,
  getEmployeePayrollSalary,
  isOverridableStructureLine,
  listEligibleSalaryApprovers,
  PAYROLL_SETUP_STRUCTURES_HREF,
  structureLineOverrideValue,
  type AdminRecord,
  type PayrollSalaryBreakdown,
  type PayrollSalaryStructureDetail,
  type PayrollSalaryStructurePreview,
  type PayrollSalaryStructureSummary,
} from "@/lib/admin-api";
import { readStoredSessionTokens } from "@/lib/session-client";
import { fluentConfirm, fluentForm, fluentPrompt } from "@/components/ui/fluent-dialog-service";
import { employeeSalaryApi } from "@/lib/employee-salary-api";
import { useSetupData } from "./payroll-setup/payroll-setup-kit";
import { useDashboardActor } from "@/hooks/use-dashboard-actor";
import { canPerformPermission } from "@/lib/dashboard-permissions";

const WARNING_LABELS: Record<string, string> = {
  NO_COMPENSATION:
    "No active compensation. Assign a starting salary so payroll can pay this employee.",
  NO_SALARY_STRUCTURE:
    "Compensation has no salary structure, so only the base salary is known.",
  SALARY_STRUCTURE_NOT_EFFECTIVE:
    "The assigned structure has no approved version effective on this date.",
  CURRENCY_MISMATCH:
    "Compensation currency differs from the structure currency.",
};

type OverrideDraft = {
  mode: "default" | "amount" | "rate" | "exclude";
  value: string;
};

function str(row: AdminRecord | null | undefined, ...keys: string[]) {
  if (!row) return "";
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value))
      return String(value);
  }
  return "";
}

function rec(value: unknown): AdminRecord | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as AdminRecord)
    : null;
}

function recs(value: unknown): AdminRecord[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is AdminRecord => rec(entry) !== null)
    : [];
}

function money(value: unknown, currency: string) {
  const parsed = Number(value);
  if (value === null || value === undefined || !Number.isFinite(parsed)) {
    return "—";
  }
  return `${currency} ${parsed.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function prettify(value: string) {
  return value
    .replace(/[_-]+/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function basicRange(structure: PayrollSalaryStructureSummary) {
  const format = (value: string | null) =>
    value === null || value === undefined || value === ""
      ? null
      : Number(value).toLocaleString(undefined, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });
  const min = format(structure.minimumBasic);
  const max = format(structure.maximumBasic);
  if (!min && !max) return "no limit";
  return `${min ?? "0.00"} – ${max ?? "no maximum"} ${structure.currency}`;
}

export function PayrollEmployeeSalaryDialog({
  open,
  onOpenChange,
  employeeId,
  employeeLabel,
  structures,
  canEdit,
  canStartRevision = false,
  canApprove = canEdit,
  onChanged,
  drawer = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employeeId: string;
  employeeLabel: string;
  /** Salary structures (all versions); only ACTIVE ones can be assigned. */
  structures: PayrollSalaryStructureSummary[];
  canEdit: boolean;
  canStartRevision?: boolean;
  canApprove?: boolean;
  onChanged?: () => void;
  drawer?: boolean;
}) {
  const router = useRouter();
  const actor = useDashboardActor();
  const managesPayroll = canPerformPermission(actor.permissionLabels, "payroll:workflow-manage");
  const canOverride = canPerformPermission(actor.permissionLabels, "payroll:workflow-override");
  const [dirty, setDirty] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [salary, setSalary] = React.useState<AdminRecord | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [structureCode, setStructureCode] = React.useState("");
  const [structureDetail, setStructureDetail] =
    React.useState<PayrollSalaryStructureDetail | null>(null);
  const [preview, setPreview] =
    React.useState<PayrollSalaryStructurePreview | null>(null);
  const [previewing, setPreviewing] = React.useState(false);
  const [baseSalary, setBaseSalary] = React.useState("");
  const [salaryStep, setSalaryStep] = React.useState("");
  const [effectiveFrom, setEffectiveFrom] = React.useState(today());
  const [justification, setJustification] = React.useState("");
  const [overrides, setOverrides] = React.useState<
    Record<string, OverrideDraft>
  >({});
  const [approvers, setApprovers] = React.useState<AdminRecord[]>([]);
  const [assignedApproverId, setAssignedApproverId] = React.useState("");
  const componentOverrides = Object.entries(overrides)
    .filter(([, draft]) => draft.mode !== "default")
    .map(([code, draft]) => ({
      component_code: code,
      ...(draft.mode === "exclude" ? { excluded: true } : {}),
      ...(draft.mode === "amount" ? { amount: draft.value.trim() } : {}),
      ...(draft.mode === "rate" ? { rate: draft.value.trim() } : {}),
    }));
  const previewInput = {
    salary_structure_code: structureCode,
    base_salary: baseSalary.trim(),
    ...(salaryStep ? { salary_step_number: Number(salaryStep) } : {}),
    effective_from: effectiveFrom,
    component_overrides: componentOverrides,
  };
  const previewKey = JSON.stringify(previewInput);
  const [displayedPreviewKey, setDisplayedPreviewKey] = React.useState("");

  const closeSalary = async (nextOpen: boolean) => {
    if (!nextOpen && saving) return;
    if (
      !nextOpen &&
      dirty &&
      !(await fluentConfirm("Discard unsaved salary changes?", {
        title: "Discard salary changes?",
        confirmLabel: "Discard changes",
      }))
    )
      return;
    onOpenChange(nextOpen);
  };
  React.useEffect(() => {
    if (!open || !dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [open, dirty]);

  const activeStructures = React.useMemo(
    () => assignablePayrollSalaryStructures(structures, effectiveFrom),
    [structures, effectiveFrom],
  );
  const overridableLines = React.useMemo(
    () => (structureDetail?.lines ?? []).filter(isOverridableStructureLine),
    [structureDetail],
  );

  const load = React.useCallback(async () => {
    const token = readStoredSessionTokens().accessToken.trim();
    if (!token || !employeeId) return;
    setLoading(true);
    setError(null);
    try {
      const [salaryResult, approverRows] = await Promise.all([
        getEmployeePayrollSalary(token, employeeId),
        canEdit ? listEligibleSalaryApprovers(token) : Promise.resolve([]),
      ]);
      setSalary(salaryResult);
      setApprovers(approverRows);
    } catch (errorObject) {
      setError(
        errorObject instanceof Error
          ? errorObject.message
          : "Failed to load employee salary.",
      );
    } finally {
      setLoading(false);
    }
  }, [canEdit, employeeId]);

  React.useEffect(() => {
    if (!open) return;
    setDirty(false);
    setStructureCode("");
    setStructureDetail(null);
    setPreview(null);
    setBaseSalary("");
    setSalaryStep("");
    setEffectiveFrom(today());
    setJustification("");
    setOverrides({});
    setAssignedApproverId("");
    void load();
  }, [open, load]);

  const selectedStructure =
    activeStructures.find((item) => item.code === structureCode) ?? null;
  const gradeOptions = useSetupData((token) => employeeSalaryApi.gradeOptions(token, employeeId, {
    salary_structure_code: structureCode, effective_from: effectiveFrom,
  }), open && !!selectedStructure && !!effectiveFrom, `${employeeId}:${structureCode}:${effectiveFrom}`);
  const effectiveGrade = !gradeOptions.loading && !gradeOptions.error ? gradeOptions.data?.grade : null;
  const basicRangeError = React.useMemo(() => {
    const value = Number(baseSalary);
    if (!selectedStructure || !baseSalary.trim() || !Number.isFinite(value)) {
      return null;
    }
    const min = selectedStructure.minimumBasic;
    const max = selectedStructure.maximumBasic;
    if ((min && value < Number(min)) || (max && value > Number(max))) {
      return `Base salary must be within ${selectedStructure.code}'s range (${basicRange(selectedStructure)}).`;
    }
    return null;
  }, [baseSalary, selectedStructure]);

  async function onSelectStructure(code: string) {
    setDirty(true);
    setStructureCode(code);
    setOverrides({});
    setStructureDetail(null);
    setPreview(null);
    const row = activeStructures.find((item) => item.code === code);
    const token = readStoredSessionTokens().accessToken.trim();
    if (!row || !token) return;
    try {
      setStructureDetail(await fetchPayrollSalaryStructure(token, row.id));
    } catch (errorObject) {
      toast.error(
        errorObject instanceof Error
          ? errorObject.message
          : "Failed to load structure lines.",
      );
    }
  }

  async function onPreview() {
    const token = readStoredSessionTokens().accessToken.trim();
    if (!token || !selectedStructure) return;
    setPreviewing(true);
    try {
      const result = await employeeSalaryApi.preview(token, Number(employeeId), previewInput);
      setPreview(result.breakdown);
      setDisplayedPreviewKey(previewKey);
    } catch (errorObject) {
      toast.error(
        errorObject instanceof Error
          ? errorObject.message
          : "Failed to preview the salary breakdown.",
      );
    } finally {
      setPreviewing(false);
    }
  }

  async function onAssign() {
    if (!canEdit) {
      setError("Assign starting salary permission is required.");
      return;
    }
    const token = readStoredSessionTokens().accessToken.trim();
    if (!token) return;
    if (
      !structureCode ||
      !baseSalary.trim() ||
      !effectiveFrom ||
      (!assignedApproverId && !managesPayroll)
    ) {
      setError(
        managesPayroll ? "Structure, base salary and effective date are required."
          : "Structure, base salary, effective date and salary approver are required.",
      );
      return;
    }
    if (basicRangeError) {
      setError(basicRangeError);
      return;
    }
    // Same grammar and rate bound the server applies to overrides.
    const isNumber = (value: string | undefined) =>
      /^\+?(\d+(\.\d+)?|\.\d+)$/.test(value ?? "");
    if (
      componentOverrides.some(
        (item) =>
          ("amount" in item && !isNumber(item.amount)) ||
          ("rate" in item &&
            (!isNumber(item.rate) || Number(item.rate) > 1000)),
      )
    ) {
      setError(
        "Enter a non-negative number for every amount override, and a rate between 0 and 1000 for every percentage override.",
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await assignEmployeePayrollSalary(token, employeeId, {
        salary_structure_code: structureCode,
        base_salary: baseSalary.trim(),
        ...(salaryStep ? { salary_step_number: Number(salaryStep) } : {}),
        effective_from: effectiveFrom,
        ...(assignedApproverId && { assigned_approver_company_user_id: Number(assignedApproverId) }),
        justification: justification.trim() || undefined,
        component_overrides: componentOverrides.length
          ? componentOverrides
          : undefined,
      });
      // The server answers with the saved compensation only; reload the view.
      await load();
      toast.success("Salary structure assigned.");
      setDirty(false);
      onChanged?.();
    } catch (errorObject) {
      setError(
        errorObject instanceof Error
          ? errorObject.message
          : "Failed to assign salary.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function onApprove() {
    const token = readStoredSessionTokens().accessToken.trim();
    if (!token) return;
    setSaving(true);
    setError(null);
    try {
      await approveEmployeePayrollSalary(token, employeeId);
      await load();
      toast.success("Starting salary approved and available to payroll.");
      setDirty(false);
      onChanged?.();
    } catch (errorObject) {
      setError(
        errorObject instanceof Error
          ? errorObject.message
          : "Failed to approve salary.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function onReject() {
    const token = readStoredSessionTokens().accessToken.trim();
    if (!token) return;
    const reason = (await fluentPrompt("Enter a reason for the requester.", "", {
      title: "Reject starting salary", confirmLabel: "Reject",
    }))?.trim();
    if (!reason) return;
    setSaving(true);
    setError(null);
    try {
      await employeeSalaryApi.reject(token, employeeId, reason);
      await load();
      toast.success("Starting salary rejected.");
      onChanged?.();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Failed to reject salary.");
    } finally {
      setSaving(false);
    }
  }

  async function onOverride() {
    const token = readStoredSessionTokens().accessToken.trim();
    const id = str(compensation, "id");
    const version = Number(compensation?.version);
    if (!token || !id || !Number.isInteger(version)) return;
    const form = await fluentForm([{ name: "reason", label: "Reason", type: "textarea", required: true }], {
      title: "Override starting salary approval", confirmLabel: "Override approval",
      message: "The reason will be recorded in the salary approval history.",
    });
    if (!form?.reason) return;
    setSaving(true);
    setError(null);
    try {
      await employeeSalaryApi.override(token, employeeId, id, version, form.reason);
      await load();
      toast.success("Starting salary approval overridden.");
      onChanged?.();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Failed to override salary approval.");
    } finally {
      setSaving(false);
    }
  }

  const compensation = rec(salary?.compensation)
    ?? rec(salary?.pending_compensation)
    ?? recs(salary?.scheduled_compensation)[0]
    ?? null;
  const structure = rec(salary?.salary_structure);
  const breakdown = rec(salary?.breakdown) as PayrollSalaryBreakdown | null;
  const rawWarnings = salary?.warnings;
  const warnings = Array.isArray(rawWarnings)
    ? rawWarnings.filter((item): item is string => typeof item === "string")
    : [];
  const history = recs(salary?.history);
  const currency = str(compensation, "currency") || "TZS";
  const overrideMap = rec(compensation?.componentOverrides) ?? {};
  const approval = rec(compensation?.approval);
  const submittedBy = rec(approval?.submitted_by);
  const assignedTo = rec(approval?.assigned_to);
  const approvedBy = rec(approval?.approved_by);

  return (
    <SalarySurface
      open={open}
      onOpenChange={(nextOpen) => void closeSalary(nextOpen)}
      drawer={drawer}
      employeeLabel={employeeLabel}
      footer={
        <>
          <Button onClick={() => void closeSalary(false)}>Close</Button>
          {salary && !compensation && canEdit ? (
            <Button
              appearance="primary"
              disabled={saving || activeStructures.length === 0}
              onClick={() => void onAssign()}
            >
              {saving ? (
                <FluentLoadingIndicator className="size-4 animate-spin" />
              ) : null}
              Assign salary
            </Button>
          ) : null}
        </>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden">
        {error ? (
          <MessageBar intent="error">
            <MessageBarBody>{error}</MessageBarBody>
          </MessageBar>
        ) : null}
        <div
          onChangeCapture={() => setDirty(true)}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1"
        >
          {loading && !salary ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <FluentLoadingIndicator className="size-4 animate-spin" />
              Loading salary…
            </div>
          ) : null}

          {warnings.length > 0 ? (
            <MessageBar intent="warning">
              <MessageBarBody className="space-y-1">
                {warnings.map((code) => (
                  <p key={code}>{WARNING_LABELS[code] ?? prettify(code)}</p>
                ))}
              </MessageBarBody>
            </MessageBar>
          ) : null}

          {compensation ? (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              <SummaryField
                label="Base salary"
                value={money(compensation.baseSalary, currency)}
              />
              <SummaryField
                label="Structure"
                value={
                  structure
                    ? `${str(structure, "code")} · v${str(structure, "version_number")}`
                    : str(compensation, "salaryStructureCode") || "—"
                }
              />
              <SummaryField
                label="Effective from"
                value={formatAdminValue(compensation.effectiveFrom)}
              />
              {compensation.salaryStepNumber ? (
                <SummaryField label="Salary step" value={`Step ${compensation.salaryStepNumber}`} />
              ) : null}
              <SummaryField
                label="Status"
                value={prettify(str(compensation, "status"))}
              />
            </div>
          ) : null}

          {compensation ? (
            <Card className="p-4">
              <h3 className="text-sm font-semibold text-foreground">
                Approval trail
              </h3>
              <div className="mt-3 grid gap-3 md:grid-cols-3">
                <SummaryField
                  label="Submitted by"
                  value={str(submittedBy, "name") || "Not recorded"}
                />
                <SummaryField
                  label="Assigned approver"
                  value={
                    str(assignedTo, "name") || "Any eligible salary approver"
                  }
                />
                <SummaryField
                  label="Approved by"
                  value={str(approvedBy, "name") || "Awaiting approval"}
                />
              </div>
            </Card>
          ) : null}

          {breakdown ? (
            <SalaryBreakdownCard
              title="Monthly breakdown"
              breakdown={breakdown}
              currency={currency}
              overriddenCodes={Object.keys(overrideMap)}
            />
          ) : null}

          {compensation && canEdit ? (
            <MessageBar intent="info">
              <MessageBarBody>
                <span className="font-semibold">
                  Need to change this salary?
                </span>{" "}
                Start a salary revision to update the base salary, structure, or
                employee overrides. The revision will follow the movement
                approval workflow before payroll uses it.
              </MessageBarBody>
              {canStartRevision ? (
                <MessageBarActions>
                  <Button
                    appearance="primary"
                    onClick={() => {
                      router.push(
                        `/dashboard/movements/cases?create=salary-revision&employee_id=${encodeURIComponent(employeeId)}`,
                      );
                    }}
                  >
                    Start salary revision
                  </Button>
                </MessageBarActions>
              ) : (
                <p className="mt-2 text-xs font-medium text-muted-foreground">
                  The Employee movements: create permission is required to start
                  a revision.
                </p>
              )}
            </MessageBar>
          ) : null}

          {salary && !compensation && canEdit && activeStructures.length === 0 ? (
            <MessageBar intent="warning">
              <MessageBarBody>
                No approved salary structures yet — set them up in Payroll →
                Setup before assigning a starting salary.
              </MessageBarBody>
              <MessageBarActions>
                <Button
                  appearance="primary"
                  onClick={() =>
                    window.location.assign(PAYROLL_SETUP_STRUCTURES_HREF)
                  }
                >
                  Open Payroll setup
                </Button>
              </MessageBarActions>
            </MessageBar>
          ) : null}

          {salary && !compensation && canEdit && activeStructures.length > 0 ? (
            <Card className="space-y-4 p-4">
              <h3 className="text-sm font-semibold text-foreground">
                Assign salary structure
              </h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Structure">
                  <FluentSelect
                    ariaLabel="Structure"
                    className="w-full"
                    value={structureCode}
                    onChange={(value) => { setSalaryStep(""); void onSelectStructure(value); }}
                    placeholder="Select structure"
                    options={[
                      { value: "", label: "Select structure" },
                      ...activeStructures.map((row) => ({
                        value: row.code,
                        label: `${row.code} · ${row.name}`,
                      })),
                    ]}
                  />
                </Field>
                {effectiveGrade?.steps.length ? (
                  <Field label={`Salary step for ${effectiveGrade.code}`}>
                    <FluentSelect ariaLabel="Salary step" value={salaryStep}
                      options={[{ value: "", label: "Individual salary" }, ...effectiveGrade.steps.map((amount, index) => ({
                        value: String(index + 1), label: `Step ${index + 1} · ${effectiveGrade.currency} ${amount}`,
                      }))]}
                      onChange={(value) => {
                        setSalaryStep(value);
                        if (value) setBaseSalary(effectiveGrade.steps[Number(value) - 1]);
                        setPreview(null);
                      }} />
                  </Field>
                ) : null}
                <Field
                  label="Base salary"
                  hint={
                    selectedStructure
                      ? `Allowed range: ${basicRange(selectedStructure)}`
                      : undefined
                  }
                  validationState={basicRangeError ? "error" : "none"}
                  validationMessage={basicRangeError ?? undefined}
                >
                  <Input
                    inputMode="decimal"
                    value={baseSalary}
                    readOnly={!!salaryStep}
                    onChange={(_, data) => {
                      setBaseSalary(data.value);
                      setPreview(null);
                    }}
                  />
                </Field>
                <Field label="Effective from">
                  <DateInput
                    className="max-w-none"
                    value={effectiveFrom}
                    onValueChange={(value) => { setSalaryStep(""); setEffectiveFrom(value); }}
                  />
                </Field>
              </div>
              <Field
                label="Salary approver"
                hint={managesPayroll ? "Leave unassigned to complete the salary in HR. Assigned approvers are notified." : "Only users granted “Approve starting salaries” can be selected. They are notified immediately."}
              >
                <FluentSelect
                  ariaLabel="Salary approver"
                  className="w-full"
                  value={assignedApproverId}
                  onChange={setAssignedApproverId}
                  placeholder={managesPayroll ? "Unassigned" : "Select the independent approver"}
                  options={[
                    { value: "", label: managesPayroll ? "Unassigned" : "Select the independent approver" },
                    ...approvers.map((row) => ({
                      value: str(row, "company_user_id"),
                      label: str(row, "name") || str(row, "email"),
                    })),
                  ]}
                />
              </Field>
              <Field label="Justification">
                <Input
                  value={justification}
                  placeholder="Initial salary structure assignment"
                  onChange={(_, data) => setJustification(data.value)}
                />
              </Field>

              {overridableLines.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Employee overrides
                  </p>
                  {overridableLines.map((line) => {
                    const code = line.component.code;
                    const name = line.component.name || code;
                    const valueKind = structureLineOverrideValue(line);
                    const draft = overrides[code] ?? {
                      mode: "default",
                      value: "",
                    };
                    return (
                      <div
                        key={code}
                        className="grid items-center gap-2 rounded-lg bg-muted/40 px-3 py-2 md:grid-cols-[minmax(0,1fr)_160px_160px]"
                      >
                        <div className="min-w-0 text-sm">
                          <p className="truncate font-medium">{name}</p>
                          <p className="text-xs text-muted-foreground">
                            Default {describeStructureLineDefault(line)}
                          </p>
                        </div>
                        <FluentSelect
                          ariaLabel={`${name} override`}
                          className="w-full"
                          value={draft.mode}
                          onChange={(value) =>
                            setOverrides((current) => ({
                              ...current,
                              [code]: {
                                mode: value as OverrideDraft["mode"],
                                value: "",
                              },
                            }))
                          }
                          options={[
                            { value: "default", label: "Use default" },
                            ...(valueKind === "amount"
                              ? [{ value: "amount", label: "Fixed amount" }]
                              : []),
                            ...(valueKind === "rate"
                              ? [{ value: "rate", label: "Percentage" }]
                              : []),
                            { value: "exclude", label: "Exclude" },
                          ]}
                        />
                        <Input
                          inputMode="decimal"
                          disabled={
                            draft.mode === "default" || draft.mode === "exclude"
                          }
                          value={draft.value}
                          placeholder={
                            draft.mode === "rate" ? "Rate %" : "Amount"
                          }
                          onChange={(_, data) =>
                            setOverrides((current) => ({
                              ...current,
                              [code]: { ...draft, value: data.value },
                            }))
                          }
                        />
                      </div>
                    );
                  })}
                </div>
              ) : null}

              {selectedStructure ? (
                <div className="space-y-3">
                  <Button
                    disabled={previewing || Boolean(basicRangeError)}
                    onClick={() => void onPreview()}
                  >
                    {previewing ? (
                      <FluentLoadingIndicator className="size-4 animate-spin" />
                    ) : null}
                    Preview monthly breakdown
                  </Button>
                  {preview && displayedPreviewKey === previewKey ? (
                    <SalaryBreakdownCard
                      title="Salary structure preview"
                      breakdown={preview}
                      currency={selectedStructure.currency || currency}
                    />
                  ) : null}
                </div>
              ) : null}
            </Card>
          ) : null}
          {str(compensation, "status").toUpperCase() === "PENDING_APPROVAL" &&
          (canApprove || canOverride) ? (
            <div className="flex flex-wrap gap-2">
            {canApprove ? <>
            <Button appearance="secondary" disabled={saving} onClick={() => void onReject()}>Reject starting salary</Button>
            <Button
              appearance="primary"
              disabled={saving}
              onClick={() => void onApprove()}
            >
              {saving ? (
                <FluentLoadingIndicator className="size-4 animate-spin" />
              ) : null}
              Approve starting salary
            </Button>
            </> : null}
            {canOverride ? <Button appearance="secondary" disabled={saving} onClick={() => void onOverride()}>Override approval</Button> : null}
            </div>
          ) : null}

          {history.length > 0 ? (
            <Card className="p-4">
              <h3 className="text-sm font-semibold text-foreground">
                Compensation history
              </h3>
              <div className="mt-3 grid gap-1.5">
                {history.map((item) => (
                  <div
                    key={str(item, "id")}
                    className="grid gap-1 rounded-lg bg-muted/40 px-3 py-2 text-xs md:grid-cols-4"
                  >
                    <span className="font-medium text-foreground">
                      {money(
                        item.baseSalary,
                        str(item, "currency") || currency,
                      )}
                    </span>
                    <span>
                      {str(item, "salaryStructureCode") || "No structure"}
                    </span>
                    <span>
                      {formatAdminValue(item.effectiveFrom)} →{" "}
                      {formatAdminValue(item.effectiveTo)}
                    </span>
                    <span>{prettify(str(item, "status"))}</span>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}
        </div>
      </div>
    </SalarySurface>
  );
}

function SalarySurface({
  open,
  onOpenChange,
  drawer,
  employeeLabel,
  footer,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  drawer: boolean;
  employeeLabel: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  // Unsaved-change and in-flight guards live in the caller's onOpenChange.
  return (
    <AppDrawer
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      icon={<Money20Regular />}
      title={drawer ? "Joining salary & payroll" : "Salary & structure"}
      description={employeeLabel}
      footer={footer}
      bodyClassName="flex min-h-0 flex-col gap-4"
    >
      {children}
    </AppDrawer>
  );
}

const CATEGORY_LABELS: Record<string, string> = {
  EARNING: "Earning",
  DEDUCTION: "Deduction",
  EMPLOYER_CONTRIBUTION: "Employer contribution",
};

function SalaryBreakdownCard({
  title,
  breakdown,
  currency,
  overriddenCodes = [],
}: {
  title: string;
  breakdown: PayrollSalaryBreakdown;
  currency: string;
  overriddenCodes?: string[];
}) {
  const lines = [
    ...(breakdown.earnings ?? []),
    ...(breakdown.deductions ?? []),
    ...(breakdown.employer_contributions ?? []),
  ];
  const notes = [
    ...(breakdown.excluded_components ?? []).map(
      (code) => `${code}: excluded for this employee`,
    ),
    ...(breakdown.period_items ?? []).map(
      (item) =>
        `${item.component_name || item.component_code}: calculated each payroll period`,
    ),
    ...(breakdown.statutory_skipped ?? []).map(
      (item) => `${item.scheme_code}: ${prettify(item.reason)}`,
    ),
    ...(breakdown.warnings ?? []),
  ];
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        <p className="text-xs text-muted-foreground">{breakdown.note}</p>
      </div>
      <div className="mt-3 grid gap-1.5">
        {lines.map((line) => (
          <div
            key={`${line.category}-${line.component_code}`}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg bg-muted/40 px-3 py-2 text-sm"
          >
            <div className="min-w-0">
              <p className="truncate font-medium text-foreground">
                {line.component_name || line.component_code}
                {overriddenCodes.includes(line.component_code) ? (
                  <Badge appearance="outline" className="ml-2">
                    Override
                  </Badge>
                ) : null}
              </p>
              <p className="text-xs text-muted-foreground">
                {CATEGORY_LABELS[line.category] ?? prettify(line.category)} ·{" "}
                {line.calculation}
              </p>
            </div>
            <p className="font-medium tabular-nums">
              {money(line.amount, currency)}
            </p>
          </div>
        ))}
      </div>
      {notes.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {notes.map((note) => (
            <Badge key={note} appearance="outline">
              {note}
            </Badge>
          ))}
        </div>
      ) : null}
      <div className="mt-4 grid gap-3 md:grid-cols-4">
        <SummaryField label="Gross" value={money(breakdown.gross_pay, currency)} />
        <SummaryField
          label="Deductions"
          value={money(breakdown.total_deductions, currency)}
        />
        <SummaryField label="Net pay" value={money(breakdown.net_pay, currency)} />
        <SummaryField
          label="Employer cost"
          value={money(breakdown.employer_cost, currency)}
        />
      </div>
    </Card>
  );
}

function SummaryField({ label, value }: { label: string; value: string }) {
  return (
    <Card className="px-3 py-3">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 text-sm font-medium text-foreground">{value}</p>
    </Card>
  );
}
