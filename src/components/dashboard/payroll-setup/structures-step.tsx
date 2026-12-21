"use client"

import * as React from "react"
import Link from "next/link"
import { Switch } from "@fluentui/react-components"
import {
  Add20Regular,
  ArchiveArrowBack20Regular,
  ArrowUndo20Regular,
  Calculator20Regular,
  CheckmarkCircle20Regular,
  Delete20Regular,
  DismissCircle20Regular,
  DocumentCopy20Regular,
  Edit20Regular,
  Send20Regular,
  TableSimple20Regular,
} from "@fluentui/react-icons"

import {
  ProfileErrorState,
  ProfileLoadingState,
  ProfileNotice,
} from "@/components/dashboard/employee-profile/profile-kit"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { DateInput } from "@/components/ui/date-input"
import { fluentConfirm, fluentForm } from "@/components/ui/fluent-dialog-service"
import { toast } from "@/components/ui/fluent-toast-store"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  payrollSetupApi,
  type SalaryBreakdownItem,
  type SalaryComponent,
  type SalaryGrade,
  type PositionGradeAssignment,
  type SalaryStructureDetail,
  type SalaryStructureLine,
  type SalaryStructurePreview,
  type SalaryStructureSummary,
  type SaveSalaryStructureInput,
  type StatutoryScheme,
} from "@/lib/payroll-setup-api"
import { cn } from "@/lib/utils"

import {
  DetailGrid,
  FormGrid,
  SelectField,
  SetupEmptyState,
  SetupStatusTag,
  SetupTable,
  StepSection,
  decimalOrNull,
  formatDate,
  formatDateTime,
  formatMoney,
  formatRate,
  hasErrors,
  humanize,
  isDecimal,
  todayIso,
  useSetupAction,
  useSetupData,
  type FieldErrors,
  type SetupColumn,
  type StepProps,
} from "./payroll-setup-kit"
import {
  StructureLinesEditor,
  checkLines,
  editableDecimal,
  lineFromComponent,
  lineFromStructure,
  toLineInputs,
  type LineDraft,
  STRUCTURE_EMPLOYMENT_TYPE_OPTIONS,
} from "./structure-lines-editor"

const CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]*$/
const NO_GRADE = "__none"

type ReferenceData = {
  structures: SalaryStructureSummary[]
  components: SalaryComponent[]
  grades: SalaryGrade[]
  schemes: StatutoryScheme[]
  positions: PositionGradeAssignment[]
}

async function loadStructures(token: string): Promise<ReferenceData> {
  const [structures, components, grades, schemes, positions] = await Promise.all([
    payrollSetupApi.listStructures(token, "all"),
    payrollSetupApi.listComponents(token),
    payrollSetupApi.listGrades(token),
    payrollSetupApi.listSchemes(token).catch(() => [] as StatutoryScheme[]),
    payrollSetupApi.listPositionGrades(token),
  ])
  return { structures, components, grades, schemes, positions }
}

function basicRange(min: string | null, max: string | null, currency: string) {
  if (!min && !max) return "—"
  if (min && max) return `${formatMoney(min, currency)} – ${formatMoney(max, currency).replace(`${currency} `, "")}`
  return min ? `From ${formatMoney(min, currency)}` : `Up to ${formatMoney(max, currency)}`
}

/** Default sample basic for previews: midpoint of the structure's range. */
function defaultBasic(detail: SalaryStructureDetail) {
  const min = detail.minimumBasic ? Number(detail.minimumBasic) : null
  const max = detail.maximumBasic ? Number(detail.maximumBasic) : null
  if (min !== null && max !== null) return String(Math.round((min + max) / 2))
  if (detail.salaryGrade?.midpointAmount) return editableDecimal(detail.salaryGrade.midpointAmount)
  return editableDecimal(detail.minimumBasic ?? detail.maximumBasic ?? "")
}

/** Step 6: salary structures — versioned, approved pay packages per grade. */
export function StructuresStep({ permissions, onChanged }: StepProps) {
  const query = useSetupData(loadStructures, permissions.ready && permissions.canRead)
  const [showAll, setShowAll] = React.useState(false)
  const [detailId, setDetailId] = React.useState<number | null>(null)
  const [editor, setEditor] = React.useState<SalaryStructureDetail | "new" | null>(null)

  const data = query.data
  const all = React.useMemo(() => data?.structures ?? [], [data])
  const latest = React.useMemo(() => {
    const best = new Map<string, SalaryStructureSummary>()
    for (const row of all) {
      const current = best.get(row.code)
      if (!current || row.versionNumber > current.versionNumber) best.set(row.code, row)
    }
    return [...best.values()].sort((a, b) => a.code.localeCompare(b.code))
  }, [all])
  const rows = showAll
    ? [...all].sort((a, b) => a.code.localeCompare(b.code) || b.versionNumber - a.versionNumber)
    : latest
  const hasActive = all.some((row) => row.is_current || row.status === "ACTIVE")
  const pending = all.filter((row) => row.status === "PENDING_APPROVAL").length

  const { reload } = query
  const refresh = React.useCallback(async () => {
    onChanged()
    await reload()
  }, [reload, onChanged])

  const columns: SetupColumn<SalaryStructureSummary>[] = [
    { key: "code", header: "Code", className: "min-w-20", cell: (row) => <span className="font-medium">{row.code}</span> },
    { key: "name", header: "Name", cell: (row) => row.name, className: "min-w-48" },
    { key: "grade", header: "Grade", cell: (row) => row.salaryGrade?.code ?? "—" },
    {
      key: "range",
      header: "Basic range",
      cell: (row) => <span className="whitespace-nowrap">{basicRange(row.minimumBasic, row.maximumBasic, row.currency)}</span>,
    },
    { key: "version", header: "Version", numeric: true, cell: (row) => `v${row.versionNumber}` },
    {
      key: "effective",
      header: "Effective",
      cell: (row) => (
        <span className="whitespace-nowrap">
          {formatDate(row.effectiveFrom)}
          {row.effectiveTo ? ` – ${formatDate(row.effectiveTo)}` : ""}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => (
        <span className="inline-flex flex-wrap items-center gap-1">
          <SetupStatusTag status={row.status} />
          {row.is_current ? <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">Current</span> : null}
        </span>
      ),
    },
    { key: "count", header: "Components", numeric: true, cell: (row) => row.component_count },
  ]

  const addButton = permissions.canWrite ? (
    <Button appearance="primary" icon={<Add20Regular />} onClick={() => setEditor("new")} disabled={!data}>
      Add structure
    </Button>
  ) : null

  return (
    <StepSection
      title="Salary structures"
      description="Pay packages built from components: basic salary, allowances, statutory deductions and employer contributions. Each change is a new version that must be approved."
      actions={addButton}
    >
      {query.loading && !data ? (
        <ProfileLoadingState label="Loading salary structures…" />
      ) : query.error && !data ? (
        <ProfileErrorState message={query.error} onRetry={() => void query.reload()} />
      ) : (
        <>
          {!hasActive ? (
            <ProfileNotice tone="warning">
              Employees can only be enrolled on an approved (active) structure. Submit a structure for approval to activate it.
            </ProfileNotice>
          ) : null}
          {pending && (permissions.canApproveStructures || permissions.canWrite) ? (
            <ProfileNotice tone="info">
              {pending} structure version{pending === 1 ? " is" : "s are"} waiting for approval. Open one to approve or reject it.
            </ProfileNotice>
          ) : null}
          {all.length ? (
            <Switch
              label="Show all versions"
              checked={showAll}
              onChange={(_event, value) => setShowAll(value.checked)}
            />
          ) : null}
          <SetupTable
            ariaLabel="Salary structures"
            rows={rows}
            columns={columns}
            rowKey={(row) => row.id}
            onRowClick={(row) => setDetailId(row.id)}
            empty={
              <SetupEmptyState
                icon={<TableSimple20Regular />}
                title="No salary structures yet"
                description="Build a structure for each grade: Basic Salary, allowances, statutory deductions and employer contributions."
                action={addButton ?? undefined}
              />
            }
          />
        </>
      )}

      {detailId !== null && data ? (
        <StructureDetailDrawer
          key={detailId}
          id={detailId}
          schemes={data.schemes}
          positions={data.positions}
          permissions={permissions}
          onClose={() => setDetailId(null)}
          onOpenVersion={(id) => setDetailId(id)}
          onEdit={(detail) => {
            setDetailId(null)
            setEditor(detail)
          }}
          onMutated={refresh}
        />
      ) : null}

      {editor && data ? (
        <StructureEditorDrawer
          key={editor === "new" ? "new" : editor.id}
          detail={editor === "new" ? null : editor}
          components={data.components}
          grades={data.grades}
          schemes={data.schemes}
          positions={data.positions}
          onClose={() => setEditor(null)}
          onSaved={(id) => {
            setEditor(null)
            void refresh()
            setDetailId(id)
          }}
        />
      ) : null}
    </StepSection>
  )
}

/* ---------- Detail ---------- */

function lineValue(line: SalaryStructureLine, currency: string) {
  if (line.calculationMethod === "FIXED_AMOUNT") {
    if (line.amount) return formatMoney(line.amount, currency)
    return line.component.defaultAmount ? `${formatMoney(line.component.defaultAmount, currency)} (default)` : "Not set"
  }
  if (line.calculationMethod === "PERCENTAGE") {
    const base = humanize(line.calculationBase ?? line.component.calculationBase ?? "BASIC").toLowerCase()
    if (line.percentage) return `${formatRate(line.percentage)} of ${base}`
    return line.component.defaultPercentage ? `${formatRate(line.component.defaultPercentage)} of ${base} (default)` : "Not set"
  }
  if (line.calculationMethod === "EMPLOYEE_SPECIFIC") return "Set per employee"
  if (line.calculationMethod === "STATUTORY") return `Statutory · ${line.component.statutorySchemeCode ?? "—"}`
  return "Entered each period"
}

function StructureDetailDrawer({
  id,
  schemes,
  positions,
  permissions,
  onClose,
  onOpenVersion,
  onEdit,
  onMutated,
}: {
  id: number
  schemes: StatutoryScheme[]
  positions: PositionGradeAssignment[]
  permissions: StepProps["permissions"]
  onClose: () => void
  onOpenVersion: (id: number) => void
  onEdit: (detail: SalaryStructureDetail) => void
  onMutated: () => Promise<void>
}) {
  const query = useSetupData((token) => payrollSetupApi.getStructure(token, id))
  const { busy, run } = useSetupAction()
  const [confirmingApproval, setConfirmingApproval] = React.useState(false)
  const detail = query.data
  const status = detail?.status

  async function refreshViews() {
    await Promise.all([query.reload(), onMutated()])
  }

  async function act<T>(key: string, action: (token: string) => Promise<T>, success: string) {
    const result = await run(key, async (token) => {
      const updated = await action(token)
      await refreshViews()
      return updated
    }, { success })
    if (result === undefined) return undefined
    return result
  }

  async function submit() {
    if (!detail) return
    const ok = await fluentConfirm(
      `Submit ${detail.code} version ${detail.versionNumber} for approval? It cannot be edited while it waits for a decision.`,
      { title: "Submit structure", confirmLabel: "Submit" },
    )
    if (!ok) { await refreshViews(); return }
    const result = await run("submit", async (token) => {
      const updated = await payrollSetupApi.submitStructure(token, detail.id)
      await refreshViews()
      return updated
    })
    if (!result) return
    toast.success(
      result.status === "ACTIVE"
        ? "Structure activated — this company does not require structure approval."
        : "Structure submitted for approval",
    )
  }

  async function withdraw() {
    if (!detail) return
    const ok = await fluentConfirm(
      `Withdraw ${detail.code} version ${detail.versionNumber} from approval? It returns to draft so it can be edited and submitted again.`,
      { title: "Withdraw structure", confirmLabel: "Withdraw" },
    )
    if (ok) await act("withdraw", (token) => payrollSetupApi.withdrawStructure(token, detail.id), "Structure returned to draft")
    else await refreshViews()
  }

  async function approve() {
    if (!detail) return
    const result = await act("approve", (token) => payrollSetupApi.approveStructure(token, detail.id), "Structure approved")
    if (result !== undefined) setConfirmingApproval(false)
  }

  async function reject() {
    if (!detail) return
    const values = await fluentForm(
      [{ name: "reason", label: "Reason for rejection", type: "textarea", required: true, hint: "The preparer sees this reason." }],
      { title: "Reject structure", confirmLabel: "Reject", message: `Reject ${detail.code} version ${detail.versionNumber}?` },
    )
    if (!values?.reason) { await refreshViews(); return }
    await act("reject", (token) => payrollSetupApi.rejectStructure(token, detail.id, values.reason), "Structure rejected")
  }

  async function retire() {
    if (!detail) return
    const values = await fluentForm(
      [
        { name: "last_active_date", label: "Last active date", type: "date", required: true,
          defaultValue: detail.effectiveTo && detail.effectiveTo < todayIso()
            ? detail.effectiveTo : [todayIso(), detail.effectiveFrom].sort()[1] },
        { name: "reason", label: "Reason (optional)", type: "textarea" },
      ],
      {
        title: "Retire structure",
        confirmLabel: "Check impact",
        message: `Review who would be affected by retiring ${detail.code} version ${detail.versionNumber}.`,
      },
    )
    if (!values) return
    const result = await run("retire-impact", (token) =>
      payrollSetupApi.structureRetirementImpact(token, detail.id, values.last_active_date), {
        failure: "The retirement impact could not be checked",
      })
    if (!result) return
    const blocked = result.employees_requiring_reassignment
    if (blocked.length) {
      toast.error(`Reassign these employees or approve a successor first: ${blocked.map((id) => `#${id}`).join(", ")}.`)
      return
    }
    const confirmed = await fluentConfirm(
      `This version can be used through ${formatDate(result.last_active_date)}. ${result.affected_employee_ids.length} employee assignments have approved coverage after that date.`,
      { title: "Confirm retirement", confirmLabel: "Retire structure" },
    )
    if (confirmed) await act("retire", (token) => payrollSetupApi.retireStructure(token, detail.id, {
      last_active_date: result.last_active_date, reason: values.reason || undefined,
    }), "Structure retired")
  }

  async function newVersion() {
    if (!detail) return
    const values = await fluentForm(
      [
        {
          name: "effective_from",
          label: "Effective from",
          type: "date",
          required: true,
          hint: `Must be after ${formatDate(detail.effectiveFrom)}, when this version starts.`,
        },
        { name: "change_reason", label: "Reason for the change", type: "textarea", required: true },
      ],
      {
        title: "New structure version",
        confirmLabel: "Create draft",
        message: `Copies ${detail.code} version ${detail.versionNumber} into a new draft you can edit and submit.`,
      },
    )
    if (!values) return
    if (!/^\d{4}-\d{2}-\d{2}$/.test(values.effective_from) || values.effective_from <= detail.effectiveFrom) {
      toast.error(`The new version must start after ${formatDate(detail.effectiveFrom)}.`)
      return
    }
    if (values.change_reason.length < 3) {
      toast.error("Enter a reason for the change (at least 3 characters).")
      return
    }
    const created = await run(
      "version",
      (token) =>
        payrollSetupApi.newStructureVersion(token, detail.id, {
          effective_from: values.effective_from,
          change_reason: values.change_reason,
        }),
      { success: "New draft version created" },
    )
    if (!created) return
    void onMutated()
    onOpenVersion(created.id)
  }

  async function remove() {
    if (!detail) return
    const ok = await fluentConfirm(
      `Delete ${detail.code} version ${detail.versionNumber}? This cannot be undone.`,
      { title: "Delete structure version", confirmLabel: "Delete" },
    )
    if (!ok) { await refreshViews(); return }
    const deleted = await run(
      "delete",
      async (token) => {
        await payrollSetupApi.deleteStructure(token, detail.id)
        await onMutated()
        return true
      },
      { success: "Structure version deleted" },
    )
    if (!deleted) return
    onClose()
  }

  const editable = status === "DRAFT" || status === "REJECTED"
  const isBusy = busy !== null
  const footer = (
    <>
      <Button appearance="secondary" onClick={onClose} disabled={isBusy}>
        Close
      </Button>
      {detail && permissions.canWrite && (editable || status === "PENDING_APPROVAL") ? (
          <Button appearance="secondary" icon={<Delete20Regular />} disabled={isBusy} onClick={() => void remove()}>
            {busy === "delete" ? "Deleting…" : "Delete"}
          </Button>
      ) : null}
      {detail && permissions.canWrite && editable ? (
          <Button appearance="secondary" icon={<Edit20Regular />} disabled={isBusy} onClick={() => onEdit(detail)}>
            Edit
          </Button>
      ) : null}
      {detail && permissions.canWrite && status === "DRAFT" ? (
        <Button appearance="primary" icon={<Send20Regular />} disabled={isBusy} onClick={() => void submit()}>
          {busy === "submit" ? "Submitting…" : "Submit"}
        </Button>
      ) : null}
      {detail && permissions.canWrite && status === "PENDING_APPROVAL" ? (
        <Button appearance="secondary" icon={<ArrowUndo20Regular />} disabled={isBusy} onClick={() => void withdraw()}>
          {busy === "withdraw" ? "Withdrawing…" : "Withdraw"}
        </Button>
      ) : null}
      {detail && permissions.canApproveStructures && status === "PENDING_APPROVAL" ? (
        <>
          <Button appearance="secondary" icon={<DismissCircle20Regular />} disabled={isBusy} onClick={() => void reject()}>
            {busy === "reject" ? "Rejecting…" : "Reject"}
          </Button>
        </>
      ) : null}
      {detail && status === "PENDING_APPROVAL" && detail.can_approve && !confirmingApproval ? (
        <Button appearance="primary" icon={<CheckmarkCircle20Regular />} disabled={isBusy} onClick={() => setConfirmingApproval(true)}>
          Approve
        </Button>
      ) : null}
      {detail && status === "PENDING_APPROVAL" && detail.can_approve && confirmingApproval ? (
        <>
          <Button appearance="secondary" disabled={isBusy} onClick={() => { setConfirmingApproval(false); void refreshViews() }}>Cancel approval</Button>
          <Button appearance="primary" icon={<CheckmarkCircle20Regular />} disabled={isBusy} onClick={() => void approve()}>
            {busy === "approve" ? "Approving…" : "Confirm approval"}
          </Button>
        </>
      ) : null}
      {detail && permissions.canWrite && (status === "ACTIVE" || status === "RETIRED") ? (
        <>
          {status === "ACTIVE" ? <Button appearance="secondary" icon={<ArchiveArrowBack20Regular />} disabled={isBusy} onClick={() => void retire()}>
            {busy === "retire" ? "Retiring…" : "Retire"}
          </Button> : null}
          <Button appearance="primary" icon={<DocumentCopy20Regular />} disabled={isBusy} onClick={() => void newVersion()}>
            {busy === "version" ? "Creating…" : "New version"}
          </Button>
        </>
      ) : null}
    </>
  )

  return (
    <AppDrawer
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      size="lg"
      icon={<TableSimple20Regular />}
      title={detail ? `${detail.code} · ${detail.name}` : "Salary structure"}
      description={detail ? `Version ${detail.versionNumber}${detail.salaryGrade ? ` · grade ${detail.salaryGrade.code}` : ""}` : undefined}
      headerAside={detail ? <SetupStatusTag status={detail.status} /> : undefined}
      busy={isBusy}
      footer={footer}
    >
      {confirmingApproval && detail && status === "PENDING_APPROVAL" ? (
        <ProfileNotice tone="info">
          Confirm approval of {detail.code} version {detail.versionNumber}. It becomes active from {formatDate(detail.effectiveFrom)}; any earlier active version ends the day before.
        </ProfileNotice>
      ) : null}
      {query.error && detail ? (
        <ProfileNotice tone="warning">The latest structure details could not be loaded. Close and reopen the structure to retry.</ProfileNotice>
      ) : null}
      {query.loading && !detail ? (
        <ProfileLoadingState label="Loading salary structure…" />
      ) : query.error && !detail ? (
        <ProfileErrorState message={query.error} onRetry={() => void query.reload()} />
      ) : detail ? (
        <StructureDetailBody detail={detail} schemes={schemes} positions={positions} permissions={permissions} onOpenVersion={onOpenVersion} />
      ) : null}
    </AppDrawer>
  )
}

function StructureDetailBody({
  detail,
  schemes,
  positions,
  permissions,
  onOpenVersion,
}: {
  detail: SalaryStructureDetail
  schemes: StatutoryScheme[]
  positions: PositionGradeAssignment[]
  permissions: StepProps["permissions"]
  onOpenVersion: (id: number) => void
}) {
  const unapprovedSchemes = [
    ...new Set(
      detail.lines
        .map((line) => line.component.statutorySchemeCode)
        .filter((code): code is string => Boolean(code))
        .filter((code) => !schemes.find((scheme) => scheme.code === code)?.versions.some((version) => version.status === "APPROVED")),
    ),
  ]

  const lineColumns: SetupColumn<SalaryStructureLine>[] = [
    {
      key: "component",
      header: "Component",
      className: "min-w-48",
      cell: (line) => (
        <div className="min-w-0">
          <div className="font-medium">{line.component.name}</div>
          <div className="text-xs text-muted-foreground">{line.component.code}</div>
        </div>
      ),
    },
    { key: "category", header: "Category", cell: (line) => humanize(line.component.category) },
    { key: "method", header: "Method", cell: (line) => humanize(line.calculationMethod) },
    { key: "value", header: "Amount / percentage", cell: (line) => <span className="whitespace-nowrap">{lineValue(line, detail.currency)}</span> },
    {
      key: "applies",
      header: "Applies",
      cell: (line) => line.applicability === "ALWAYS" ? "Always" :
        STRUCTURE_EMPLOYMENT_TYPE_OPTIONS.find((item) => item.value === line.applicableEmploymentType)?.label ?? "If applicable",
    },
  ]

  return (
    <div className="flex flex-col gap-6">
      {detail.status === "REJECTED" && detail.rejectionReason ? (
        <ProfileNotice tone="danger">
          Rejected: {detail.rejectionReason}
          {permissions.canWrite ? " — edit and save it, then submit again." : ""}
        </ProfileNotice>
      ) : null}
      {detail.status === "PENDING_APPROVAL" ? (
        <ProfileNotice tone="info">
          Waiting for approval{detail.submittedAt ? ` since ${formatDateTime(detail.submittedAt)}` : ""}.
          {!detail.can_approve
            ? " You do not have permission to approve salary structures."
            : ""}
        </ProfileNotice>
      ) : null}
      {unapprovedSchemes.length ? (
        <ProfileNotice tone="warning">
          No approved statutory version yet for {unapprovedSchemes.join(", ")}. These are skipped in calculations until approved in
          step 3.
        </ProfileNotice>
      ) : null}

      <StepSection title="Details">
        <DetailGrid
          columns={3}
          items={[
            { label: "Grade", value: detail.salaryGrade ? `${detail.salaryGrade.code} · ${detail.salaryGrade.name}` : "—" },
            { label: "Target employees", value: detail.targetEmployees || "—" },
            { label: "Frequency", value: humanize(detail.frequency) },
            { label: "Eligible employment type", value: STRUCTURE_EMPLOYMENT_TYPE_OPTIONS.find((item) => item.value === detail.eligibleEmploymentType)?.label ?? "Any" },
            { label: "Eligible position", value: positions.find((item) => item.id === detail.eligiblePositionId)?.name ?? (detail.eligiblePositionId ? `#${detail.eligiblePositionId}` : "Any") },
            { label: "Basic salary range", value: basicRange(detail.minimumBasic, detail.maximumBasic, detail.currency) },
            {
              label: "Effective",
              value: `${formatDate(detail.effectiveFrom)}${detail.effectiveTo ? ` – ${formatDate(detail.effectiveTo)}` : " onwards"}`,
            },
            { label: "Employees with this structure in salary history", value: detail.employee_count },
            { label: "Submitted", value: formatDateTime(detail.submittedAt) },
            { label: "Approved", value: formatDateTime(detail.approvedAt) },
            { label: "Change reason", value: detail.changeReason || "—" },
            ...(detail.description ? [{ label: "Description", value: detail.description }] : []),
          ]}
        />
      </StepSection>

      <StepSection title="Components" description={`${detail.lines.length} line${detail.lines.length === 1 ? "" : "s"}, in payslip order.`}>
        <SetupTable
          ariaLabel="Structure components"
          rows={detail.lines}
          columns={lineColumns}
          rowKey={(line) => line.id}
          empty={<SetupEmptyState icon={<TableSimple20Regular />} title="No components" description="Edit the draft to add components." />}
        />
      </StepSection>

      <StructurePreview detail={detail} />

      <StepSection title="Versions">
        <ol className="flex flex-col gap-2" aria-label="Structure versions">
          {detail.versions.map((version) => {
            const current = version.id === detail.id
            return (
              <li key={version.id}>
                <button
                  type="button"
                  aria-current={current ? "true" : undefined}
                  disabled={current}
                  onClick={() => onOpenVersion(version.id)}
                  className={cn(
                    "flex w-full flex-col gap-1 rounded-lg border px-3 py-2 text-left text-sm sm:flex-row sm:items-center sm:justify-between",
                    current ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40",
                  )}
                >
                  <span className="min-w-0">
                    <span className="font-medium">Version {version.versionNumber}</span>
                    <span className="text-muted-foreground">
                      {" · "}
                      {formatDate(version.effectiveFrom)}
                      {version.effectiveTo ? ` – ${formatDate(version.effectiveTo)}` : " onwards"}
                    </span>
                    {version.changeReason ? <span className="block truncate text-xs text-muted-foreground">{version.changeReason}</span> : null}
                  </span>
                  <SetupStatusTag status={version.status} />
                </button>
              </li>
            )
          })}
        </ol>
      </StepSection>
    </div>
  )
}

/* ---------- Preview ---------- */

function asText(value: unknown): string {
  if (typeof value === "string") return value
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>
    const code = record.scheme_code ?? record.component_code ?? record.code
    const reason = record.reason
    if (typeof code === "string") return typeof reason === "string" ? `${code}: ${reason}` : code
  }
  return String(value)
}

function BreakdownList({
  title,
  items,
  total,
  totalLabel,
  currency,
}: {
  title: string
  items: SalaryBreakdownItem[]
  total: string
  totalLabel: string
  currency: string
}) {
  return (
    <div className="min-w-0 rounded-lg border border-border">
      <h4 className="border-b border-border px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h4>
      {items.length ? (
        <ul className="divide-y divide-border">
          {items.map((item, index) => (
            <li key={`${item.component_code}-${index}`} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="block truncate">{item.component_name}</span>
                <span className="block text-xs text-muted-foreground">{item.calculation}</span>
              </span>
              <span className="shrink-0 tabular-nums">{formatMoney(item.amount, currency)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-3 py-3 text-sm text-muted-foreground">None calculated.</p>
      )}
      <div className="flex items-center justify-between gap-3 border-t border-border bg-muted/30 px-3 py-2 text-sm font-semibold">
        <span>{totalLabel}</span>
        <span className="tabular-nums">{formatMoney(total, currency)}</span>
      </div>
    </div>
  )
}

function StructurePreview({ detail }: { detail: SalaryStructureDetail }) {
  const [basic, setBasic] = React.useState(() => defaultBasic(detail))
  const [asOf, setAsOf] = React.useState(() => {
    const today = todayIso()
    return detail.effectiveFrom > today ? detail.effectiveFrom :
      detail.effectiveTo && detail.effectiveTo < today ? detail.effectiveTo : today
  })
  const [employmentType, setEmploymentType] = React.useState(detail.eligibleEmploymentType ?? "")
  const [preview, setPreview] = React.useState<SalaryStructurePreview | null>(null)
  const { busy, run } = useSetupAction()
  const cleaned = decimalOrNull(basic)
  const valid = cleaned !== null && isDecimal(cleaned)
  const currency = detail.currency
  const outside =
    valid &&
    ((detail.minimumBasic && Number(cleaned) < Number(detail.minimumBasic)) ||
      (detail.maximumBasic && Number(cleaned) > Number(detail.maximumBasic)))

  const calculate = React.useCallback(
    async (value: string, date: string, type: string) => {
      const result = await run("preview", (token) => payrollSetupApi.previewStructure(token, detail.id, value, date, type), {
        failure: "The preview could not be calculated",
      })
      if (result) setPreview(result)
    },
    [detail.id, run],
  )

  const initial = React.useRef({ basic: defaultBasic(detail), date: asOf, type: employmentType })
  React.useEffect(() => {
    const { basic: initialBasic, date, type } = initial.current
    const value = decimalOrNull(initialBasic)
    if (value && isDecimal(value)) void calculate(value, date, type)
  }, [calculate])

  const periodItems = preview?.period_items ?? []
  const excluded = preview?.excluded_components ?? []
  const skipped = preview?.statutory_skipped ?? []

  return (
    <StepSection
      title="Preview"
      description="Sample monthly pay using the salary structure and statutory rates effective on the selected date."
    >
      <form
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={(event) => {
          event.preventDefault()
          if (valid && cleaned && asOf) void calculate(cleaned, asOf, employmentType)
        }}
      >
        <FormField
          label="Basic salary"
          className="sm:w-72"
          error={basic.trim() && !valid ? "Enter a positive number." : null}
          hint={
            outside
              ? `Outside the structure's range (${basicRange(detail.minimumBasic, detail.maximumBasic, currency)}).`
              : `Range: ${basicRange(detail.minimumBasic, detail.maximumBasic, currency)}`
          }
        >
          <Input
            value={basic}
            inputMode="decimal"
            contentBefore={<span className="text-xs text-muted-foreground">{currency}</span>}
            onChange={(_event, data) => setBasic(data.value)}
          />
        </FormField>
        <FormField label="As of" required>
          <DateInput value={asOf} onValueChange={setAsOf} />
        </FormField>
        <SelectField label="Employment type" value={employmentType} onChange={setEmploymentType}
          options={[{ value: "", label: "Unspecified" }, ...STRUCTURE_EMPLOYMENT_TYPE_OPTIONS]} />
        <Button type="submit" appearance="secondary" icon={<Calculator20Regular />} disabled={!valid || !asOf || busy !== null} className="sm:mb-5">
          {busy ? "Calculating…" : "Calculate"}
        </Button>
      </form>
      <p className="text-sm text-muted-foreground">
        For employee-specific memberships and pay periods, use the simulation in{" "}
        <Link href="/dashboard/payroll/enrollment" className="font-medium text-primary underline">Payroll Enrollment</Link>.
      </p>

      {busy && !preview ? <ProfileLoadingState label="Calculating preview…" rows={2} /> : null}

      {preview ? (
        <div className={cn("flex flex-col gap-4", busy && "opacity-60")} aria-busy={busy !== null}>
          {preview.warnings.length ? (
            <ProfileNotice tone="warning">
              <ul className="list-disc space-y-0.5 pl-4">
                {preview.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </ProfileNotice>
          ) : null}
          <div className="grid gap-3 lg:grid-cols-3">
            <BreakdownList title="Earnings" items={preview.earnings} total={preview.gross_pay} totalLabel="Gross pay" currency={currency} />
            <BreakdownList
              title="Deductions"
              items={preview.deductions}
              total={preview.total_deductions}
              totalLabel="Total deductions"
              currency={currency}
            />
            <BreakdownList
              title="Employer contributions"
              items={preview.employer_contributions}
              total={preview.total_employer_contributions}
              totalLabel="Total employer contributions"
              currency={currency}
            />
          </div>
          <div className="rounded-lg border border-border bg-muted/20 p-4">
            <DetailGrid
              columns={4}
              items={[
                { label: "Gross pay", value: <span className="font-semibold tabular-nums">{formatMoney(preview.gross_pay, currency)}</span> },
                { label: "Taxable income", value: <span className="tabular-nums">{formatMoney(preview.taxable_income, currency)}</span> },
                { label: "Total deductions", value: <span className="tabular-nums">{formatMoney(preview.total_deductions, currency)}</span> },
                { label: "Net pay", value: <span className="font-semibold tabular-nums">{formatMoney(preview.net_pay, currency)}</span> },
                {
                  label: "Employer contributions",
                  value: <span className="tabular-nums">{formatMoney(preview.total_employer_contributions, currency)}</span>,
                },
                { label: "Employer cost", value: <span className="font-semibold tabular-nums">{formatMoney(preview.employer_cost, currency)}</span> },
                { label: "Calculated as of", value: formatDate(preview.as_of) },
                { label: "Structure version", value: preview.structure_version_number },
              ]}
            />
          </div>
          {periodItems.length ? (
            <p className="text-xs text-muted-foreground">
              Entered each period (not in this preview): {periodItems.map((item) => item.component_name || item.component_code).join(", ")}.
            </p>
          ) : null}
          {excluded.length ? (
            <p className="text-xs text-muted-foreground">Excluded components: {excluded.map(asText).join(", ")}.</p>
          ) : null}
          {skipped.length ? (
            <p className="text-xs text-muted-foreground">Statutory schemes skipped: {skipped.map(asText).join("; ")}.</p>
          ) : null}
          {preview.note ? <p className="text-xs text-muted-foreground">{preview.note}</p> : null}
        </div>
      ) : null}
    </StepSection>
  )
}

/* ---------- Editor ---------- */

type StructureForm = {
  code: string
  name: string
  gradeCode: string
  targetEmployees: string
  eligibleEmploymentType: string
  eligiblePositionId: string
  frequency: string
  currency: string
  minimumBasic: string
  maximumBasic: string
  effectiveFrom: string
  description: string
  changeReason: string
  lines: LineDraft[]
}

function initialForm(detail: SalaryStructureDetail | null, components: SalaryComponent[]): StructureForm {
  if (detail)
    return {
      code: detail.code,
      name: detail.name,
      gradeCode: detail.salaryGrade?.code ?? NO_GRADE,
      targetEmployees: detail.targetEmployees ?? "",
      eligibleEmploymentType: detail.eligibleEmploymentType ?? "",
      eligiblePositionId: detail.eligiblePositionId?.toString() ?? "",
      frequency: detail.frequency,
      currency: detail.currency,
      minimumBasic: editableDecimal(detail.minimumBasic),
      maximumBasic: editableDecimal(detail.maximumBasic),
      effectiveFrom: detail.effectiveFrom,
      description: detail.description ?? "",
      changeReason: detail.changeReason ?? "",
      lines: [...detail.lines].sort((a, b) => a.displayOrder - b.displayOrder).map(lineFromStructure),
    }
  const basic = components.find((component) => component.code === "BASIC" && component.status === "ACTIVE")
  return {
    code: "",
    name: "",
    gradeCode: NO_GRADE,
    targetEmployees: "",
    eligibleEmploymentType: "",
    eligiblePositionId: "",
    frequency: "MONTHLY",
    currency: "TZS",
    minimumBasic: "",
    maximumBasic: "",
    effectiveFrom: todayIso(),
    description: "",
    changeReason: "",
    lines: basic ? [lineFromComponent(basic)] : [],
  }
}

function StructureEditorDrawer({
  detail,
  components,
  grades,
  schemes,
  positions,
  onClose,
  onSaved,
}: {
  detail: SalaryStructureDetail | null
  components: SalaryComponent[]
  grades: SalaryGrade[]
  schemes: StatutoryScheme[]
  positions: PositionGradeAssignment[]
  onClose: () => void
  onSaved: (id: number) => void
}) {
  const [initial] = React.useState(() => initialForm(detail, components))
  const [form, setForm] = React.useState<StructureForm>(initial)
  const [showErrors, setShowErrors] = React.useState(false)
  const { busy, run } = useSetupAction()
  const isNew = !detail

  const componentsByCode = React.useMemo(() => new Map(components.map((component) => [component.code, component])), [components])
  const datedGrades = useSetupData((token) => payrollSetupApi.listGrades(token, form.effectiveFrom),
    !!form.effectiveFrom, form.effectiveFrom)
  const effectiveGrades = datedGrades.data ?? grades
  const grade = effectiveGrades.find((item) => item.code === form.gradeCode) ?? null
  const lineCheck = checkLines(form.lines, componentsByCode, schemes)
  const dirty = JSON.stringify(form) !== JSON.stringify(initial)

  const errors: FieldErrors = { ...lineCheck.errors }
  const code = form.code.trim().toUpperCase()
  if (isNew) {
    if (!code) errors.code = "Enter a code."
    else if (!CODE_PATTERN.test(code)) errors.code = 'Use capital letters, digits, "_" or "-".'
    else if (code.length > 40) errors.code = "Use at most 40 characters."
  }
  if (form.name.trim().length < 2) errors.name = "Enter a name (at least 2 characters)."
  if (!/^[A-Za-z]{3}$/.test(form.currency.trim())) errors.currency = "Use a 3-letter currency code."
  else if (grade && grade.currency !== form.currency.trim().toUpperCase())
    errors.currency = `Must match grade ${grade.code} (${grade.currency}).`
  if (!form.effectiveFrom) errors.effectiveFrom = "Choose the date the structure starts."
  const min = decimalOrNull(form.minimumBasic)
  const max = decimalOrNull(form.maximumBasic)
  if (min !== null && !isDecimal(min)) errors.minimumBasic = "Enter a positive number."
  if (max !== null && !isDecimal(max)) errors.maximumBasic = "Enter a positive number."
  if (!errors.minimumBasic && !errors.maximumBasic) {
    if (min !== null && max !== null && Number(min) > Number(max)) errors.maximumBasic = "The maximum cannot be below the minimum."
    if (grade && min !== null && Number(min) < Number(grade.minimumAmount))
      errors.minimumBasic = `Below grade ${grade.code}'s minimum (${formatMoney(grade.minimumAmount, grade.currency)}).`
    if (grade && max !== null && Number(max) > Number(grade.maximumAmount))
      errors.maximumBasic = `Above grade ${grade.code}'s maximum (${formatMoney(grade.maximumAmount, grade.currency)}).`
  }
  const fieldError = (key: string) => (showErrors ? errors[key] ?? null : null)
  const linesBlocked = Object.keys(lineCheck.errors).some((key) => lineCheck.errors[key])

  const set = <K extends keyof StructureForm>(key: K, value: StructureForm[K]) =>
    setForm((current) => ({ ...current, [key]: value }))

  function changeGrade(value: string) {
    const next = effectiveGrades.find((item) => item.code === value)
    setForm((current) => ({
      ...current,
      gradeCode: value,
      currency: next?.currency ?? current.currency,
      minimumBasic: next ? editableDecimal(next.minimumAmount) : current.minimumBasic,
      maximumBasic: next ? editableDecimal(next.maximumAmount) : current.maximumBasic,
    }))
  }

  const gradeOptions = [
    { value: NO_GRADE, label: "No grade" },
    ...effectiveGrades
      .filter((item) => item.status === "ACTIVE" || item.code === initial.gradeCode)
      .map((item) => ({
        value: item.code,
        label: `${item.code} — ${item.name}${item.status === "ACTIVE" ? "" : " (inactive)"}`,
      })),
  ]

  async function save() {
    setShowErrors(true)
    if (hasErrors(errors)) {
      toast.error("Fix the highlighted fields before saving.")
      return
    }
    const body: SaveSalaryStructureInput = {
      expected_version: detail?.version,
      code,
      name: form.name.trim(),
      salary_grade_code: form.gradeCode === NO_GRADE ? null : form.gradeCode,
      target_employees: form.targetEmployees.trim() || null,
      eligible_employment_type: form.eligibleEmploymentType || null,
      eligible_position_id: form.eligiblePositionId ? Number(form.eligiblePositionId) : null,
      frequency: form.frequency,
      currency: form.currency.trim().toUpperCase(),
      minimum_basic: min,
      maximum_basic: max,
      effective_from: form.effectiveFrom,
      description: form.description.trim() || null,
      change_reason: form.changeReason.trim() || null,
      lines: toLineInputs(form.lines),
    }
    const saved = await run(
      "save",
      (token) => (detail ? payrollSetupApi.updateStructure(token, detail.id, body) : payrollSetupApi.createStructure(token, body)),
      { success: detail ? "Salary structure saved" : "Salary structure created as a draft", failure: "The structure could not be saved" },
    )
    if (saved) onSaved(saved.id)
  }

  const warningsFor = (suffix: string) =>
    Object.entries(lineCheck.warnings)
      .filter(([key, value]) => key.endsWith(suffix) && Boolean(value))
      .map(([, value]) => value as string)
  const submitHints = [...lineCheck.summary, ...warningsFor(".amount"), ...warningsFor(".percentage")]
  const statutoryHints = [...new Set(warningsFor(".component"))]

  return (
    <AppDrawer
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      size="lg"
      icon={<TableSimple20Regular />}
      title={detail ? `Edit ${detail.code} · version ${detail.versionNumber}` : "Add salary structure"}
      description={
        detail
          ? detail.status === "REJECTED"
            ? "Saving returns this rejected version to draft so it can be submitted again."
            : "Draft version — changes are saved as a draft."
          : "Saved as a draft (version 1). Submit it for approval when it is complete."
      }
      headerAside={detail ? <SetupStatusTag status={detail.status} /> : undefined}
      busy={busy !== null}
      dirty={dirty}
      footer={
        <>
          <Button appearance="secondary" onClick={onClose} disabled={busy !== null}>
            Cancel
          </Button>
          <Button
            appearance="primary"
            disabled={busy !== null || (!isNew && !dirty && detail?.status !== "REJECTED")}
            onClick={() => void save()}
          >
            {busy ? "Saving…" : isNew ? "Create draft" : "Save draft"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-6">
        {showErrors && hasErrors(errors) ? (
          <ProfileNotice tone="danger">
            {linesBlocked ? "Some components need attention. " : ""}Fix the highlighted fields before saving.
          </ProfileNotice>
        ) : null}

        <StepSection title="Structure">
          <FormGrid>
            <FormField
              label="Code"
              required
              error={fieldError("code")}
              hint={isNew ? "For example STR008. It cannot change later." : "The code cannot change; employees are linked to it."}
            >
              <Input value={form.code} disabled={!isNew} maxLength={40} onChange={(_event, data) => set("code", data.value.toUpperCase())} />
            </FormField>
            <FormField label="Name" required error={fieldError("name")}>
              <Input value={form.name} maxLength={150} onChange={(_event, data) => set("name", data.value)} />
            </FormField>
            <SelectField
              label="Salary grade"
              value={form.gradeCode}
              onChange={changeGrade}
              options={gradeOptions}
              hint={grade ? `Band ${basicRange(grade.minimumAmount, grade.maximumAmount, grade.currency)}` : "Choosing a grade fills the basic range from its band."}
            />
            <FormField label="Target employees" hint="Who this structure is for, e.g. Senior officers.">
              <Input value={form.targetEmployees} maxLength={255} onChange={(_event, data) => set("targetEmployees", data.value)} />
            </FormField>
            <SelectField label="Eligible employment type" value={form.eligibleEmploymentType}
              onChange={(value) => set("eligibleEmploymentType", value)}
              options={[{ value: "", label: "Any employment type" }, ...STRUCTURE_EMPLOYMENT_TYPE_OPTIONS]} />
            <SelectField label="Eligible position" value={form.eligiblePositionId}
              onChange={(value) => set("eligiblePositionId", value)}
              options={[{ value: "", label: "Any position" }, ...positions.map((position) => ({
                value: String(position.id), label: position.name,
              }))]} />
            <SelectField
              label="Frequency"
              required
              value={form.frequency}
              onChange={(value) => set("frequency", value)}
              options={[{ value: "MONTHLY", label: "Monthly" }]}
            />
            <FormField label="Currency" required error={fieldError("currency")}>
              <Input value={form.currency} maxLength={3} onChange={(_event, data) => set("currency", data.value.toUpperCase())} />
            </FormField>
            <FormField label="Minimum basic" error={fieldError("minimumBasic")}>
              <Input
                value={form.minimumBasic}
                inputMode="decimal"
                contentBefore={<span className="text-xs text-muted-foreground">{form.currency || "TZS"}</span>}
                onChange={(_event, data) => set("minimumBasic", data.value)}
              />
            </FormField>
            <FormField label="Maximum basic" error={fieldError("maximumBasic")}>
              <Input
                value={form.maximumBasic}
                inputMode="decimal"
                contentBefore={<span className="text-xs text-muted-foreground">{form.currency || "TZS"}</span>}
                onChange={(_event, data) => set("maximumBasic", data.value)}
              />
            </FormField>
            <FormField
              label="Effective from"
              required
              error={fieldError("effectiveFrom")}
              hint={detail && detail.versionNumber > 1 ? "Must be after the start of the current active version." : undefined}
            >
              <DateInput value={form.effectiveFrom} onValueChange={(value) => set("effectiveFrom", value)} className="!max-w-none" />
            </FormField>
          </FormGrid>
          <FormGrid>
            <FormField label="Description">
              <Textarea formatting={false} value={form.description} maxLength={2000} onChange={(_event, data) => set("description", data.value)} />
            </FormField>
            <FormField label="Change reason" hint="Recorded in the version history and audit log.">
              <Textarea formatting={false} value={form.changeReason} maxLength={2000} onChange={(_event, data) => set("changeReason", data.value)} />
            </FormField>
          </FormGrid>
        </StepSection>

        <StepSection
          title="Components"
          description="Order is the payslip order. Fixed and percentage components can switch between the two; other methods are set by the component."
        >
          {submitHints.length ? (
            <ProfileNotice tone="warning">
              <p className="font-medium">Before this structure can be submitted:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {submitHints.map((hint) => (
                  <li key={hint}>{hint}</li>
                ))}
              </ul>
            </ProfileNotice>
          ) : null}
          {statutoryHints.length ? (
            <ProfileNotice tone="info">
              <ul className="list-disc space-y-0.5 pl-4">
                {statutoryHints.map((hint) => (
                  <li key={hint}>{hint}</li>
                ))}
              </ul>
            </ProfileNotice>
          ) : null}
          <StructureLinesEditor
            lines={form.lines}
            onChange={(lines) => set("lines", lines)}
            components={components}
            errors={lineCheck.errors}
            warnings={lineCheck.warnings}
            showErrors={showErrors}
          />
        </StepSection>

        <p className="text-xs text-muted-foreground">
          After saving, the structure details open with a preview of the salary breakdown for a sample basic salary.
        </p>
      </div>
    </AppDrawer>
  )
}
