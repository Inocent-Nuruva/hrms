"use client"

import * as React from "react"
import { ArrowUpRight20Regular } from "@fluentui/react-icons"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/ui/form-field"
import { FluentSelect } from "@/components/ui/fluent-select"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ProfileErrorState, ProfileInfoCard, ProfileLoadingState, RecordStatusTag } from "@/components/dashboard/employee-profile/profile-kit"
import { MovementSalaryOverridesEditor, type SalaryOverridesState, type StoredSalaryOverrides } from "@/components/dashboard/movement-salary-overrides-editor"
import { formatDate, formatMoney, useSetupData, useSetupAction } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import {
  adminRequest, applyEmployeeMovement, approveEmployeeMovement,
  createEmployeeMovement, downloadAdminBlob, fileToBase64UploadDto, getEmployeeMovement,
  listEmployeeGrades, listEmployeeMovements, listPositions, overridePrimarySalaryApproval,
  overrideSalaryApproval, rejectEmployeeMovement, returnEmployeeMovement, submitEmployeeMovement,
  updateEmployeeMovement, type AdminRecord,
} from "@/lib/admin-api"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { employeeSalaryApi, type SalaryProposal, type SalaryVersion } from "@/lib/employee-salary-api"
import { payrollSetupApi } from "@/lib/payroll-setup-api"
import { fluentForm, fluentPrompt } from "@/components/ui/fluent-dialog-service"

const MOVEMENT_OPTIONS = [
  { value: "SALARY_REVISION", label: "Salary, structure or component change" },
  { value: "PROMOTION", label: "Promotion" },
  { value: "DEMOTION", label: "Demotion" },
  { value: "GRADE_CHANGE", label: "Grade adjustment" },
]
const EDITABLE = ["DRAFT", "RETURNED_FOR_CORRECTION"]

function record(value: unknown): AdminRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as AdminRecord : {}
}

function text(value: unknown) {
  return value == null ? "" : String(value)
}

function salaryChange(row: AdminRecord) {
  return (Array.isArray(row.changes) ? row.changes : []).map(record).find((item) => item.field === "BASE_SALARY")
}

export function SalaryAdjustments({ employeeId, current, openRequest = 0, onChanged }: {
  employeeId: number; current: SalaryVersion | null; openRequest?: number; onChanged: () => void
}) {
  const actor = useDashboardActor()
  const has = (permission: string) => canPerformPermission(actor.permissionLabels, permission)
  const canRead = has("employee_movements:read")
  const canCreate = has("employee_movements:create")
  const rows = useSetupData(
    async (token) => (await listEmployeeMovements(token, { employee_id: employeeId }))
      .filter((row) => row.movementType === "SALARY_REVISION" ||
        record(row.metadata).salary_adjustment === true ||
        record(row.currentSnapshot).base_salary !== record(row.proposedSnapshot).base_salary),
    actor.ready && canRead,
  )
  const [selected, setSelected] = React.useState<number | null>(null)
  const [creating, setCreating] = React.useState(false)
  React.useEffect(() => {
    if (openRequest) setCreating(true)
  }, [openRequest])
  const changed = () => { void rows.reload(); onChanged() }
  return (
    <ProfileInfoCard title="Salary Adjustments" actions={canRead && canCreate && current ? (
      <Button appearance="primary" onClick={() => setCreating(true)}>New adjustment</Button>
    ) : null}>
      {!canRead ? <p className="text-sm text-muted-foreground">Salary adjustments use Employee Movements approval.</p>
        : rows.error ? <ProfileErrorState message={rows.error} onRetry={() => void rows.reload()} />
        : rows.loading && !rows.data ? <ProfileLoadingState label="Loading salary adjustments…" />
        : rows.data?.length ? (
          <ul className="divide-y divide-border">
            {rows.data.map((row) => (
              <li key={text(row.id)} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div>
                  <p className="font-medium">{text(row.title) || "Salary adjustment"}</p>
                  <p className="text-muted-foreground">{formatDate(text(row.effectiveDate))} · {text(row.movementNo)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <RecordStatusTag status={text(row.status)} />
                  <Button appearance="secondary" icon={<ArrowUpRight20Regular />} onClick={() => setSelected(Number(row.id))}>Open</Button>
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">No salary adjustments recorded.</p>}
      {creating && current ? <AdjustmentForm employeeId={employeeId} current={current}
        onClose={() => setCreating(false)}
        onSaved={(id) => { setCreating(false); setSelected(id); changed() }} /> : null}
      {selected ? <AdjustmentReview key={selected} id={selected} employeeId={employeeId} current={current}
        onClose={() => setSelected(null)} onChanged={changed} /> : null}
    </ProfileInfoCard>
  )
}

function AdjustmentForm({ employeeId, current, existing, onClose, onSaved }: {
  employeeId: number; current: SalaryVersion; existing?: AdminRecord; onClose: () => void; onSaved: (id: number) => void
}) {
  const { busy, run } = useSetupAction()
  const saved = record(existing && salaryChange(existing)?.newValue)
  const proposed = record(existing?.proposedSnapshot)
  const [type, setType] = React.useState(text(existing?.movementType) || "SALARY_REVISION")
  const [title, setTitle] = React.useState(text(existing?.title))
  const [reason, setReason] = React.useState(text(existing?.reason))
  const [structure, setStructure] = React.useState(text(saved.salary_structure_code) || current.salaryStructureCode || "")
  const [amount, setAmount] = React.useState(text(saved.amount) || current.baseSalary)
  const [salaryStep, setSalaryStep] = React.useState(text(saved.salary_step_number))
  const [effectiveFrom, setEffectiveFrom] = React.useState(text(existing?.effectiveDate) ||
    new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Dar_es_Salaam" }).format(new Date()))
  const [effectiveTo, setEffectiveTo] = React.useState(text(saved.effective_to))
  const [initialOverrides] = React.useState(
    () => saved.component_overrides as StoredSalaryOverrides | null | undefined,
  )
  const [overrides, setOverrides] = React.useState<SalaryOverridesState | null>(null)
  const [grade, setGrade] = React.useState(text(proposed.grade_id))
  const [position, setPosition] = React.useState(text(proposed.position_id))
  const [simulated, setSimulated] = React.useState<{ signature: string; gross: string; deductions: string; net: string; currency: string } | null>(null)
  const [actionError, setActionError] = React.useState<string | null>(null)
  const structures = useSetupData((token) => payrollSetupApi.listStructures(token, "all"))
  const jobs = useSetupData((token) => listPositions(token, { page: 1, limit: 200 }), type === "PROMOTION" || type === "DEMOTION")
  const grades = useSetupData((token) => listEmployeeGrades(token), type !== "SALARY_REVISION")
  const activeStructures = (structures.data ?? []).filter((item) => item.status === "ACTIVE" &&
    item.effectiveFrom <= effectiveFrom && (!item.effectiveTo || item.effectiveTo >= effectiveFrom))
  const selected = activeStructures.find((item) => item.code === structure)
  const gradeOptions = useSetupData((token) => employeeSalaryApi.gradeOptions(token, employeeId, {
    salary_structure_code: structure, effective_from: effectiveFrom,
    ...(position && type !== "GRADE_CHANGE" ? { position_id: Number(position) } : {}),
    ...(grade ? { employment_grade_id: Number(grade) } : {}),
  }), !!selected && !!effectiveFrom, `${employeeId}:${structure}:${effectiveFrom}:${position}:${grade}:${type}`)
  const scale = !gradeOptions.loading && !gradeOptions.error ? gradeOptions.data?.grade : null
  const enteredAmount = amount.trim()
  const basic = /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(enteredAmount) ? enteredAmount.replaceAll(",", "") : enteredAmount
  const payload: SalaryProposal = {
    salary_structure_code: selected?.code ?? "",
    base_salary: basic,
    effective_from: effectiveFrom,
    salary_step_number: salaryStep ? Number(salaryStep) : null,
    ...(position && type !== "GRADE_CHANGE" ? { position_id: Number(position) } : {}),
    ...(grade ? { employment_grade_id: Number(grade) } : {}),
    ...(overrides?.overrides !== null && overrides?.overrides !== undefined
      ? { component_overrides: overrides.overrides } : {}),
  }
  const signature = JSON.stringify(payload)
  const preview = simulated?.signature === signature ? simulated : null
  const dateIssue = !effectiveFrom ? "Enter an effective date."
    : effectiveTo && effectiveTo < effectiveFrom ? "Choose a temporary end date on or after the effective date."
    : null
  const structureIssue = selected || !effectiveFrom || structures.loading || structures.error ? null
    : activeStructures.length
      ? structure ? `${structure} has no approved version effective on this date. Choose an approved structure.`
        : "Choose an approved salary structure."
      : "No approved salary structures are effective on this date."
  const amountIssue = !/^\d{1,16}(\.\d{1,2})?$/.test(basic) || Number(basic) <= 0
    ? "Enter a positive basic salary with up to two decimal places."
    : null
  const previewBlocked = !selected || Boolean(dateIssue || amountIssue || overrides?.pending || overrides?.error || structures.error)
  const targetsIssue = type === "GRADE_CHANGE" && !grade ? "Choose the new employment grade."
    : (type === "PROMOTION" || type === "DEMOTION") && !grade && !position ? "Choose a new position or employment grade."
    : null
  const draftIssue = targetsIssue ?? (!title.trim() || !reason.trim() ? "Enter a title and reason to save the draft." : null)
  const money = preview?.currency ?? selected?.currency ?? current.currency

  const calculate = async (token: string) => {
    const result = await employeeSalaryApi.preview(token, employeeId, payload)
    const estimate = { signature, gross: result.breakdown.gross_pay, deductions: result.breakdown.total_deductions,
      net: result.breakdown.net_pay, currency: result.currency }
    setSimulated(estimate)
    return estimate
  }
  const simulate = async () => {
    if (previewBlocked) return
    setActionError(null)
    await run("preview", calculate, { onError: setActionError, failure: "The salary preview could not be calculated." })
  }

  const save = async () => {
    if (previewBlocked || draftIssue) return
    setActionError(null)
    const result = await run("save", async (token) => {
      const estimate = preview ?? await calculate(token)
      const data: AdminRecord = {
        employee_id: employeeId,
        movement_type: type,
        title: title.trim(),
        reason: reason.trim(),
        effective_date: effectiveFrom,
        ...(grade ? { new_grade_id: Number(grade) } : {}),
        ...(position && type !== "GRADE_CHANGE" ? { new_position_id: Number(position) } : {}),
        metadata: { ...record(existing?.metadata), salary_adjustment: true },
        salary_revision: {
          salary_structure_code: payload.salary_structure_code,
          base_salary: payload.base_salary,
          salary_step_number: payload.salary_step_number,
          currency: estimate.currency,
          justification: reason.trim(),
          effective_to: effectiveTo || null,
          ...(payload.component_overrides !== undefined ? { component_overrides: payload.component_overrides } : {}),
        },
      }
      return existing ? updateEmployeeMovement(token, Number(existing.id), data) : createEmployeeMovement(token, data)
    }, { success: "Salary adjustment draft saved", failure: "The salary adjustment draft could not be saved.", onError: setActionError })
    if (result) onSaved(Number(existing?.id ?? record(result).id))
  }

  return (
    <AppDrawer open size="lg" title={existing ? "Edit salary adjustment" : "New salary adjustment"}
      description="Prepare a change for Employee Movements approval."
      onOpenChange={(open) => { if (!open) onClose() }} busy={busy !== null}
      dirty={Boolean(title || reason || amount !== current.baseSalary)}
      footer={<div className="space-y-2">
        {actionError ? <p role="alert" className="text-sm text-destructive">{actionError}</p> : null}
        {!previewBlocked && draftIssue ? <p className="text-sm text-muted-foreground">{draftIssue}</p> : null}
        <div className="flex flex-wrap gap-2">
          <Button appearance="secondary" onClick={() => void simulate()} disabled={previewBlocked || busy !== null}>{busy === "preview" ? "Calculating…" : "Preview salary"}</Button>
          <Button appearance="primary" onClick={() => void save()} disabled={previewBlocked || Boolean(draftIssue) || busy !== null}>
            {busy === "save" ? "Saving…" : "Save draft"}
          </Button>
        </div>
      </div>}>
      <fieldset disabled={busy !== null} className="grid min-w-0 gap-4 sm:grid-cols-2">
        <FormField label="Adjustment type"><FluentSelect value={type} options={MOVEMENT_OPTIONS} onChange={(value) => {
          setType(value); setEffectiveTo(""); setGrade(""); setPosition("")
        }} /></FormField>
        <FormField label="Title" required><Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} /></FormField>
        <FormField label="Effective date" required error={!effectiveFrom ? dateIssue : null}>
          <Input type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} />
        </FormField>
        {type === "SALARY_REVISION" ? <FormField label="Temporary end date" error={effectiveTo && effectiveFrom ? dateIssue : null}>
          <Input type="date" min={effectiveFrom} value={effectiveTo} onChange={(e) => setEffectiveTo(e.target.value)} />
        </FormField> : null}
        {type === "PROMOTION" || type === "DEMOTION" ? <FormField label="New position">
          <FluentSelect value={position} onChange={setPosition} options={[{ value: "", label: "Keep current position" },
            ...(jobs.data?.rows ?? []).map((row) => ({ value: text(row.id), label: text(row.name ?? row.title ?? row.code) }))]} />
        </FormField> : null}
        {type !== "SALARY_REVISION" ? <FormField label="New employment grade" required={type === "GRADE_CHANGE"}>
          <FluentSelect value={grade} onChange={setGrade} options={[{ value: "", label: "Select grade" },
            ...(grades.data ?? []).map((row) => ({ value: text(row.id), label: text(row.name ?? row.code) }))]} />
        </FormField> : null}
        <FormField label="Salary structure" required error={structureIssue}>
          <FluentSelect value={selected?.code ?? ""} onChange={setStructure} disabled={structures.loading || busy !== null}
            placeholder="Choose a salary structure"
            options={activeStructures.map((item) => ({ value: item.code, label: `${item.code} · ${item.name}` }))} />
        </FormField>
        {structures.error ? <div className="sm:col-span-2">
          <ProfileErrorState message={structures.error} onRetry={() => void structures.reload()} />
        </div> : null}
        {gradeOptions.data?.conflict ? (
          <p className="text-sm text-destructive sm:col-span-2">Choose a position, employment grade and salary structure with compatible payroll grades.</p>
        ) : scale && !scale.steps.length ? <p className="text-sm text-muted-foreground">Payroll grade {scale.code} · {scale.name}</p> : null}
        {scale?.steps.length ? <FormField label={`Salary step for ${scale.code}`}>
          <FluentSelect value={salaryStep} ariaLabel="Salary step" options={[{ value: "", label: "Individual salary" },
            ...scale.steps.map((salary, index) => ({ value: String(index + 1), label: `Step ${index + 1} · ${formatMoney(salary, scale.currency)}` })),
          ]} onChange={(value) => {
            setSalaryStep(value)
            if (value) setAmount(scale.steps[Number(value) - 1])
          }} />
        </FormField> : null}
        <FormField label="Proposed basic salary" required error={amountIssue}>
          <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} readOnly={!!salaryStep && !!scale?.steps.length} />
        </FormField>
        <FormField className="sm:col-span-2" label="Reason" required>
          <Textarea formatting={false} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={2000} />
        </FormField>
        {selected ? <MovementSalaryOverridesEditor employeeId={String(employeeId)} targetStructureCode={selected.code} effectiveDate={effectiveFrom}
          structures={structures.data ?? []} initialOverrides={initialOverrides} onChange={setOverrides} /> : null}
        <div className="space-y-2 sm:col-span-2">
          <PayComparison previous={current.baseSalary} proposed={basic} currency={money} />
          {preview ? <p className="text-sm">Estimated gross {formatMoney(preview.gross, money)} · Deductions {formatMoney(preview.deductions, money)} · Estimated net {formatMoney(preview.net, money)}</p> : null}
        </div>
      </fieldset>
    </AppDrawer>
  )
}

function PayComparison({ previous, proposed, currency }: { previous: string; proposed: string; currency: string }) {
  const before = Number(previous)
  const after = Number(proposed)
  const valid = Boolean(previous && proposed) && Number.isFinite(before) && Number.isFinite(after)
  return <dl className="grid grid-cols-2 gap-3 rounded-md border border-border p-3 text-sm sm:grid-cols-3">
    <div><dt className="text-muted-foreground">Previous basic</dt><dd>{formatMoney(previous, currency)}</dd></div>
    <div><dt className="text-muted-foreground">Proposed basic</dt><dd>{formatMoney(proposed, currency)}</dd></div>
    <div><dt className="text-muted-foreground">Change</dt><dd>{valid ? formatMoney(after - before, currency) : "—"}{valid && before > 0 ? ` (${((after - before) / before * 100).toFixed(2)}%)` : ""}</dd></div>
  </dl>
}

type SalaryDocument = { id: number; title: string; original_file_name: string }

function AdjustmentReview({ id, employeeId, current, onClose, onChanged }: {
  id: number; employeeId: number; current: SalaryVersion | null; onClose: () => void; onChanged: () => void
}) {
  const actor = useDashboardActor()
  const has = (permission: string) => canPerformPermission(actor.permissionLabels, permission)
  const { busy, run } = useSetupAction()
  const detail = useSetupData((token) => getEmployeeMovement(token, id))
  const path = `/api/employee-movements/${id}/salary-documents`
  const docs = useSetupData((token) => adminRequest<SalaryDocument[]>(path, { token }))
  const [editing, setEditing] = React.useState(false)
  const row = detail.data
  const status = text(row?.status)
  const editable = EDITABLE.includes(status)
  const metadata = record(row?.metadata)
  const completed = Array.isArray(metadata.completed_approval_steps) ? metadata.completed_approval_steps : []
  const next = (Array.isArray(metadata.approval_steps) ? metadata.approval_steps : ["PRIMARY", "FINANCE"]).find((step) => !completed.includes(step))
  const canApprove = status === "PENDING_APPROVAL" && has("employee_movements:approve") &&
    (next === "FINANCE" ? has("employee_movements:finance-approve") : next !== "MANAGEMENT" || has("employee_movements:management-approve"))
  const canOverrideAll = row?.canOverrideSalaryApproval === true
  const overrideLabel = canOverrideAll ? "Override salary approval" : "Approve primary as HR"
  const overrideApproval = canOverrideAll ? overrideSalaryApproval : overridePrimarySalaryApproval
  const change = row ? salaryChange(row) : undefined
  const before = record(change?.oldValue)
  const after = record(change?.newValue)

  const refresh = () => { void detail.reload(); onChanged() }
  const act = async (action: "submit" | "approve" | "override" | "return" | "reject" | "apply") => {
    let reason = ""
    if (action === "return" || action === "reject") {
      reason = (await fluentPrompt("Enter a reason for the requester.", "", { title: "Salary adjustment decision", confirmLabel: action === "return" ? "Return" : "Reject" }))?.trim() ?? ""
      if (!reason) return
    }
    if (action === "override") {
      const decision = await fluentForm(
        [{ name: "comments", label: "Comments (optional)", type: "textarea" }],
        {
          title: overrideLabel,
          message: canOverrideAll ? "Approve all remaining steps for this salary adjustment." : "Finance review follows this approval.",
          confirmLabel: canOverrideAll ? "Approve movement" : "Approve primary",
        },
      )
      if (!decision) return
      reason = decision.comments
    }
    const result = await run(action, (token) => ({
      submit: () => submitEmployeeMovement(token, id),
      approve: () => approveEmployeeMovement(token, id),
      override: () => overrideApproval(token, id, reason || undefined),
      return: () => returnEmployeeMovement(token, id, { comments: reason }),
      reject: () => rejectEmployeeMovement(token, id, { comments: reason }),
      apply: () => applyEmployeeMovement(token, id),
    })[action](), action === "override" ? {
      success: canOverrideAll ? "Salary movement approved." : "Primary approval recorded. Waiting for Finance review.",
    } : undefined)
    if (result) refresh()
  }

  if (editing && row && current) return <AdjustmentForm employeeId={employeeId} current={current} existing={row}
    onClose={() => setEditing(false)} onSaved={() => { setEditing(false); refresh() }} />

  return (
    <AppDrawer open size="lg" title={text(row?.title) || "Salary adjustment"} onOpenChange={(open) => { if (!open) onClose() }}
      busy={busy !== null} headerAside={status ? <RecordStatusTag status={status} /> : null}
      footer={row ? <div className="flex flex-wrap gap-2">
        {editable && current && has("employee_movements:create") ? <Button appearance="secondary" onClick={() => setEditing(true)}>Edit draft</Button> : null}
        {editable && has("employee_movements:submit") ? <Button appearance="primary" onClick={() => void act("submit")}>Submit for approval</Button> : null}
        {canApprove ? <>
          <Button appearance="secondary" onClick={() => void act("return")}>Return for correction</Button>
          <Button appearance="secondary" onClick={() => void act("reject")}>Reject</Button>
          <Button appearance="primary" onClick={() => void act("approve")}>Approve</Button>
        </> : null}
        {canOverrideAll || row.canOverrideSalaryPrimary === true ? (
          <Button appearance={canApprove ? "secondary" : "primary"} onClick={() => void act("override")}>{overrideLabel}</Button>
        ) : null}
        {["APPROVED", "APPLICATION_FAILED"].includes(status) && has("employee_movements:apply") ? <Button appearance="primary" onClick={() => void act("apply")}>Apply adjustment</Button> : null}
      </div> : null}>
      {detail.error ? <ProfileErrorState message={detail.error} onRetry={() => void detail.reload()} />
        : !row ? <ProfileLoadingState label="Loading salary adjustment…" /> : (
          <div className="space-y-4 text-sm">
            <PayComparison previous={text(before.amount)} proposed={text(after.amount)} currency={text(after.currency) || current?.currency || "TZS"} />
            <p>{formatDate(text(row.effectiveDate))}{after.effective_to ? ` – ${formatDate(text(after.effective_to))}` : ""}</p>
            <p>{text(row.reason)}</p>
            {next && status === "PENDING_APPROVAL" ? <p>Waiting for {text(next).toLowerCase()} approval</p> : null}
            {Array.isArray(metadata.approval_history) && metadata.approval_history.length ? <ol className="divide-y divide-border">
              {metadata.approval_history.map((event, index) => {
                const item = record(event)
                return <li className="py-2" key={index}>
                  {text(item.step)} approved{item.approved_via === "HR_OVERRIDE" ? " by HR override" : ""} · {formatDate(text(item.approved_at))}
                </li>
              })}
            </ol> : null}
            <div className="space-y-2 border-t border-border pt-3">
              <h3 className="font-medium">Supporting documents</h3>
              {docs.error ? <ProfileErrorState message={docs.error} onRetry={() => void docs.reload()} /> : null}
              {docs.data?.map((document) => (
                <Button key={document.id} appearance="secondary" onClick={() => void run("download", (token) =>
                  downloadAdminBlob(`${path}/${document.id}`, token, document.original_file_name))}>{document.title}</Button>
              ))}
              {editable && has("employee_movements:create") ? (
                <FormField label="Attach a document"><Input type="file" accept="application/pdf,image/jpeg,image/png" disabled={busy !== null}
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0]
                    event.currentTarget.value = ""
                    if (file) void run("upload", async (token) => adminRequest(path, {
                      token, method: "POST", body: { title: file.name, file: await fileToBase64UploadDto(file) },
                    }), { success: "Supporting document attached" }).then(() => docs.reload())
                  }} /></FormField>
              ) : null}
            </div>
          </div>
        )}
    </AppDrawer>
  )
}
