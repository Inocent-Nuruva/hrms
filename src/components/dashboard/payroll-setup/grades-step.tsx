"use client"

import * as React from "react"
import Link from "next/link"
import {
  Add20Regular,
  CheckmarkCircle20Regular,
  DismissCircle20Regular,
  Ribbon20Regular,
} from "@fluentui/react-icons"

import {
  ProfileErrorState,
  ProfileLoadingState,
  ProfileNotice,
  ProfileReadOnlyNote,
} from "@/components/dashboard/employee-profile/profile-kit"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { DateInput } from "@/components/ui/date-input"
import { fluentConfirm, fluentPrompt } from "@/components/ui/fluent-dialog-service"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import {
  payrollSetupApi, type GradeImpact, type GradeMapping, type GradeReviewInput, type GradeTarget,
  type SalaryGrade, type GradeRevision, type SaveSalaryGradeInput,
} from "@/lib/payroll-setup-api"

import {
  FormGrid,
  SelectField,
  SetupEmptyState,
  SetupStatusTag,
  SetupTable,
  StepSection,
  decimalOrNull,
  formatDate,
  formatMoney,
  hasErrors,
  isDecimal,
  todayIso,
  useSetupAction,
  useSetupData,
  type FieldErrors,
  type SetupColumn,
  type StepProps,
} from "./payroll-setup-kit"

const CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]*$/

/** "1500000.00" → "1500000" for editing. */
function editableDecimal(value: string | null | undefined) {
  if (!value) return ""
  return value.includes(".") ? value.replace(/0+$/, "").replace(/\.$/, "") : value
}

function decimalNumber(value: string) {
  const cleaned = decimalOrNull(value)
  return cleaned !== null && isDecimal(cleaned) ? Number(cleaned) : null
}

type GradeForm = {
  code: string
  name: string
  currency: string
  minimum: string
  midpoint: string
  maximum: string
  sortOrder: string
  description: string
  effectiveFrom: string
  steps: string
  progressionMonths: string
  reason: string
}

function toForm(grade: SalaryGrade | null): GradeForm {
  return {
    code: grade?.code ?? "",
    name: grade?.name ?? "",
    currency: grade?.currency ?? "TZS",
    minimum: editableDecimal(grade?.minimumAmount),
    midpoint: editableDecimal(grade?.midpointAmount),
    maximum: editableDecimal(grade?.maximumAmount),
    sortOrder: grade ? String(grade.sortOrder) : "",
    description: grade?.description ?? "",
    effectiveFrom: todayIso(),
    steps: (grade?.steps ?? []).map(editableDecimal).join("\n"),
    progressionMonths: grade?.progressionMonths?.toString() ?? "",
    reason: "",
  }
}

function validate(form: GradeForm): FieldErrors {
  const errors: FieldErrors = {}
  const code = form.code.trim().toUpperCase()
  if (!code) errors.code = "Enter a code."
  else if (!CODE_PATTERN.test(code)) errors.code = 'Use capital letters, digits, "_" or "-".'
  else if (code.length > 20) errors.code = "Use at most 20 characters."
  if (form.name.trim().length < 2) errors.name = "Enter a name (at least 2 characters)."
  if (!/^[A-Za-z]{3}$/.test(form.currency.trim())) errors.currency = "Use a 3-letter currency code."
  for (const key of ["minimum", "midpoint", "maximum"] as const) {
    const value = decimalOrNull(form[key])
    if (value === null) errors[key] = "Enter an amount."
    else if (!isDecimal(value)) errors[key] = "Enter a positive number."
  }
  const min = decimalNumber(form.minimum)
  const mid = decimalNumber(form.midpoint)
  const max = decimalNumber(form.maximum)
  if (min !== null && mid !== null && min > mid) errors.midpoint = "The midpoint cannot be below the minimum."
  if (mid !== null && max !== null && mid > max) errors.maximum = "The maximum cannot be below the midpoint."
  else if (min !== null && max !== null && min > max) errors.maximum = "The maximum cannot be below the minimum."
  if (!form.effectiveFrom) errors.effectiveFrom = "Enter an effective date."
  const steps = form.steps.split(/\r?\n/).map(decimalOrNull).filter((value): value is string => value !== null)
  if (steps.length > 50 || steps.some((value, index) => !isDecimal(value) || Number(value) <= 0 ||
    (min !== null && Number(value) < min) || (max !== null && Number(value) > max) ||
    (index > 0 && Number(value) <= Number(steps[index - 1]))))
    errors.steps = "Enter up to 50 increasing salaries within the grade band."
  if (form.progressionMonths && (!/^\d+$/.test(form.progressionMonths) ||
    Number(form.progressionMonths) < 1 || Number(form.progressionMonths) > 120 || steps.length < 2))
    errors.progressionMonths = "Choose 1 to 120 months and add at least two steps."
  if (form.sortOrder.trim() && !/^\d+$/.test(form.sortOrder.trim())) errors.sortOrder = "Enter a whole number."
  return errors
}

/** Step 5: salary grades (pay bands) that structures are built on. */
export function GradesStep({ permissions, onChanged }: StepProps) {
  const query = useSetupData(payrollSetupApi.listGrades, permissions.ready && permissions.canRead)
  const [editing, setEditing] = React.useState<SalaryGrade | "new" | null>(null)

  const grades = query.data ?? []
  const actor = useDashboardActor()
  const canPrepareSteps = canPerformPermission(actor.permissionLabels, "employee_movements:create") &&
    (canPerformPermission(actor.permissionLabels, "employee_salary:read") ||
      canPerformPermission(actor.permissionLabels, "payroll:profiles-read"))

  const columns: SetupColumn<SalaryGrade>[] = [
    { key: "code", header: "Code", className: "min-w-20", cell: (row) => <span className="font-medium">{row.code}</span> },
    { key: "name", header: "Name", cell: (row) => row.name, className: "min-w-40" },
    { key: "min", header: "Minimum", numeric: true, cell: (row) => formatMoney(row.minimumAmount, row.currency) },
    { key: "mid", header: "Midpoint", numeric: true, cell: (row) => formatMoney(row.midpointAmount, row.currency) },
    { key: "max", header: "Maximum", numeric: true, cell: (row) => formatMoney(row.maximumAmount, row.currency) },
    { key: "steps", header: "Scale", cell: (row) => row.steps?.length ? `${row.steps.length} steps` : "Salary band" },
    { key: "status", header: "Status", cell: (row) => <SetupStatusTag status={row.status} /> },
  ]

  return (
    <StepSection
      title="Salary grades"
      description="Pay bands (minimum, midpoint, maximum basic salary). Salary structures sit inside a grade's band."
      actions={
        permissions.canWrite ? (
          <Button appearance="primary" icon={<Add20Regular />} onClick={() => setEditing("new")}>
            Add grade
          </Button>
        ) : null
      }
    >
      {grades.length ? (
        <ProfileNotice tone="warning">
          Illustrative bands — replace with approved company bands; they must meet the applicable minimum wage.
        </ProfileNotice>
      ) : null}

      {query.loading && !query.data ? (
        <ProfileLoadingState label="Loading salary grades…" />
      ) : query.error && !query.data ? (
        <ProfileErrorState message={query.error} onRetry={() => void query.reload()} />
      ) : (
        <SetupTable
          ariaLabel="Salary grades"
          rows={grades}
          columns={columns}
          rowKey={(row) => row.id}
          onRowClick={(row) => setEditing(row)}
          empty={
            <SetupEmptyState
              icon={<Ribbon20Regular />}
              title="No salary grades yet"
              description="Add the company's approved pay bands before building salary structures."
              action={
                permissions.canWrite ? (
                  <Button appearance="primary" icon={<Add20Regular />} onClick={() => setEditing("new")}>
                    Add grade
                  </Button>
                ) : undefined
              }
            />
          }
        />
      )}

      {editing ? (
        <GradeDrawer
          key={editing === "new" ? "new" : editing.id}
          grade={editing === "new" ? null : editing}
          canWrite={permissions.canWrite}
          canApprove={permissions.canApproveStructures}
          onClose={() => setEditing(null)}
          onChanged={() => { void query.reload(); onChanged() }}
          onSaved={(saved, close) => {
            query.setData((rows) => {
              const list = rows ?? []
              const exists = list.some((row) => row.id === saved.id)
              const next = exists ? list.map((row) => (row.id === saved.id ? saved : row)) : [...list, saved]
              return [...next].sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code))
            })
            onChanged()
            if (close) setEditing(null)
            else setEditing(saved)
          }}
        />
      ) : null}
      <PositionGradeAssignments grades={grades} permissions={permissions} onChanged={onChanged} />
      {canPrepareSteps ? <ProgressionQueue /> : null}
    </StepSection>
  )
}

function ImpactSummary({ impact }: { impact: GradeImpact }) {
  const affectedWithoutIssues = impact.employees.filter((employee) => !employee.problem)
  return (
    <ProfileNotice tone={impact.requiresReview || impact.structures.length ? "warning" : "info"}>
      <div className="space-y-1">
        <p>{impact.affectedCount} affected employees.</p>
        {impact.structures.length > 0 ? <p>Conflicting structures: {impact.structures.join(", ")}.</p> : null}
        {impact.employees.some((employee) => employee.problem) ? (
          <ul className="list-disc pl-4">
            {impact.employees.flatMap(({ employeeId, employeeNumber, issues, date, problem }) =>
              (issues ?? (problem ? [{ date, problem }] : [])).map((issue) => (
                <li key={`${employeeId}-${issue.date}-${issue.problem}`}>{employeeNumber} · {formatDate(issue.date)} · {issue.problem}</li>
              )))}
          </ul>
        ) : null}
        {affectedWithoutIssues.length ? (
          <details>
            <summary className="cursor-pointer">Other affected employees</summary>
            <ul className="list-disc pl-4">
              {affectedWithoutIssues.map(({ employeeId, employeeNumber, date }) => (
                <li key={employeeId}>{employeeNumber} · {formatDate(date)}</li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
    </ProfileNotice>
  )
}

async function gradeReviewChoice(approve: boolean, impact?: GradeImpact): Promise<GradeReviewInput | null> {
  if (!approve) {
    const reason = await fluentPrompt("Give the preparer a reason.", "", {
      title: "Reject grade change", confirmLabel: "Reject",
    })
    return reason?.trim() ? { approve: false, reason: reason.trim() } : null
  }
  if (!impact || impact.structures.length) return null
  const issues = impact.employees.filter((employee) => employee.problem)
    .map((employee) => `${employee.employeeNumber} · ${employee.problem}`)
  const approved = await fluentConfirm(
    [`${impact.affectedCount} affected employees.`, ...issues,
      impact.requiresReview ? "Approval acknowledges these impacts. Payroll will still validate the employee?s assignment and salary." : "",
    ].filter(Boolean).join("\n"),
    { title: "Approve grade change", confirmLabel: "Approve" },
  )
  return approved ? { approve: true, acknowledge_impact: impact.requiresReview } : null
}

function PositionGradeAssignments({ grades, permissions, onChanged }: StepProps & { grades: SalaryGrade[] }) {
  const [type, setType] = React.useState<GradeTarget>("positions")
  const query = useSetupData((token) => payrollSetupApi.gradeTargets(token, type), permissions.ready && permissions.canRead, type)
  const { busy, run } = useSetupAction()
  const [targetId, setTargetId] = React.useState("")
  const [selection, setSelection] = React.useState<string | null>(null)
  const [date, setDate] = React.useState(todayIso)
  const [reason, setReason] = React.useState("")
  const [impact, setImpact] = React.useState<GradeImpact | null>(null)
  const targets = query.data ?? []
  const target = targets.find((item) => String(item.id) === targetId)
  const currentGrade = target?.salaryGradeId ? String(target.salaryGradeId) : "none"
  const grade = selection ?? currentGrade
  const options = [
    { value: "none", label: "No assigned grade" },
    ...grades.map((item) => ({ value: String(item.id), label: `${item.code} · ${item.name}` })),
  ]
  const body = { salary_grade_id: grade === "none" ? null : Number(grade), effective_from: date, reason: reason.trim() || undefined }

  async function checkImpact() {
    if (!target) return
    const result = await run("mapping-impact", (token) => payrollSetupApi.gradeMappingImpact(token, type, target.id, body))
    if (result) setImpact(result)
  }

  async function save() {
    if (!target) return
    const result = await run("map-grade", (token) => payrollSetupApi.mapGrade(token, type, target.id, {
      ...body, ...(type === "positions" ? { expected_updated_at: target.updatedAt } : {}),
    }), { success: "Mapping submitted for approval." })
    if (result) {
      setSelection(null)
      setImpact(null)
      await query.reload()
      onChanged()
    }
  }

  async function review(mapping: GradeMapping, approve: boolean) {
    if (!target || mapping.id === null) return
    const result = approve ? await run("mapping-impact", (token) => payrollSetupApi.gradeMappingImpact(token, type, target.id, {
      salary_grade_id: mapping.gradeId, effective_from: mapping.effectiveFrom,
    })) : undefined
    if (result) setImpact(result)
    const decision = await gradeReviewChoice(approve, result)
    if (!decision) return
    const reviewed = await run("review-mapping", (token) => payrollSetupApi.reviewGradeMapping(token, mapping.id!, decision))
    if (reviewed) {
      setImpact(null)
      await query.reload()
      onChanged()
    }
  }

  return (
    <StepSection title="Grade mappings">
      <FormGrid>
        <SelectField label="Map by" value={type} options={[
          { value: "positions", label: "Job position" }, { value: "employment-grades", label: "Employment grade" },
        ]} onChange={(value) => { setType(value as GradeTarget); setTargetId(""); setSelection(null); setImpact(null) }} />
        <SelectField label={type === "positions" ? "Job position" : "Employment grade"} value={targetId}
          onChange={(value) => { setTargetId(value); setSelection(null); setImpact(null) }}
          options={targets.map((item) => ({ value: String(item.id), label: item.code ? `${item.name} (${item.code})` : item.name }))}
          placeholder="Select a record" disabled={!!busy || query.loading} />
      </FormGrid>
      {query.error ? <ProfileErrorState message={query.error} onRetry={() => void query.reload()} /> : null}
      {target ? (
        <>
          <FormGrid>
            <SelectField label="Payroll grade" value={grade} onChange={(value) => { setSelection(value); setImpact(null) }}
              options={options} disabled={!permissions.canWrite || !!busy || !!target.pending} />
            <FormField label="Effective from">
              <DateInput value={date} onValueChange={(value) => { setDate(value); setImpact(null) }}
                disabled={!permissions.canWrite || !!target.pending} />
            </FormField>
            <FormField label="Reason">
              <Input value={reason} disabled={!permissions.canWrite || !!target.pending}
                onChange={(_, data) => { setReason(data.value); setImpact(null) }} maxLength={500} />
            </FormField>
          </FormGrid>
          {impact ? <ImpactSummary impact={impact} /> : null}
          {target.pending ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm">Pending for {formatDate(target.pending.effectiveFrom)}</span>
              {permissions.canApproveStructures ? <>
                <Button disabled={!!busy} onClick={() => void review(target.pending!, true)}>Review and approve</Button>
                <Button appearance="secondary" disabled={!!busy} onClick={() => void review(target.pending!, false)}>Reject</Button>
              </> : null}
            </div>
          ) : permissions.canWrite ? (
            <div className="flex gap-2">
              <Button appearance="secondary" disabled={!!busy || !date || grade === currentGrade} onClick={() => void checkImpact()}>Check impact</Button>
              <Button disabled={!!busy || !impact || grade === currentGrade} onClick={() => void save()}>Submit mapping</Button>
            </div>
          ) : null}
          {target.history?.length ? (
            <details>
              <summary className="cursor-pointer text-sm font-medium">Mapping history</summary>
              <ul className="mt-2 space-y-1 text-sm">
                {target.history.map((item) => (
                  <li key={item.id}>{item.effectiveFrom === "0001-01-01" ? "Initial mapping" : formatDate(item.effectiveFrom)}
                    {" · "}{grades.find(({ id }) => id === item.gradeId)?.code ?? "No assigned grade"}{" · "}{item.state}
                    {item.reviewerNote ? ` · ${item.reviewerNote}` : ""}</li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
      ) : null}
    </StepSection>
  )
}

function ProgressionQueue() {
  const [open, setOpen] = React.useState(false)
  const [date, setDate] = React.useState(todayIso)
  const query = useSetupData((token) => payrollSetupApi.salaryProgressions(token, date), open && !!date, date)
  const { busy, run } = useSetupAction()
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer text-sm font-medium">Due step progressions</summary>
      <div className="mt-3 space-y-3">
        <FormField label="Proposed effective date">
          <DateInput value={date} onValueChange={setDate} />
        </FormField>
        {query.error ? <ProfileErrorState message={query.error} onRetry={() => void query.reload()} /> : null}
        {open && query.loading ? <ProfileLoadingState label="Checking eligible salary steps…" /> : null}
        {query.data?.length === 0 ? <p className="text-sm text-muted-foreground">No employees are due to advance on this date.</p> : null}
        {(query.data ?? []).map((row) => (
          <div key={row.employeeId} className="flex flex-wrap items-center justify-between gap-2 border-b py-2">
            <div className="text-sm">
              <p>{row.employeeNumber} · {row.gradeCode} · Step {row.currentStep} to {row.nextStep} · {formatMoney(row.amount, row.currency)}</p>
              {row.problem ? <p className="text-muted-foreground">{row.problem}</p> : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {row.movementId ? <Link href="/dashboard/movements/cases" className="text-sm text-primary underline">Movement #{row.movementId} · {row.movementStatus}</Link> : null}
              {!row.movementId || row.canRetry ? (
                <Button appearance="secondary" disabled={!!busy || !!row.problem || query.loading}
                  onClick={() => void run("progression", (token) => payrollSetupApi.prepareSalaryProgression(token, row.employeeId, row.effectiveFrom, row.canRetry),
                    { success: "Salary revision draft prepared." }).then(() => query.reload())}>
                  {row.canRetry ? "Retry progression" : "Prepare revision"}
                </Button>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </details>
  )
}

function GradeDrawer({
  grade,
  canWrite,
  canApprove,
  onClose,
  onChanged,
  onSaved,
}: {
  grade: SalaryGrade | null
  canWrite: boolean
  canApprove: boolean
  onClose: () => void
  onChanged: () => void
  onSaved: (grade: SalaryGrade, close: boolean) => void
}) {
  const initial = React.useMemo(() => toForm(grade), [grade])
  const [form, setForm] = React.useState<GradeForm>(initial)
  const [showErrors, setShowErrors] = React.useState(false)
  const [impact, setImpact] = React.useState<GradeImpact | null>(null)
  const versions = useSetupData((token) => payrollSetupApi.gradeVersions(token, grade!.id), !!grade, String(grade?.id))
  const pending = versions.data?.some((item) => item.state === "PENDING")
  const { busy, run } = useSetupAction()
  const errors = validate(form)
  const dirty = JSON.stringify(form) !== JSON.stringify(initial)
  const readOnly = !canWrite

  const set = <K extends keyof GradeForm>(key: K, value: GradeForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }))
    setImpact(null)
  }
  const fieldError = (key: string) => (showErrors ? errors[key] ?? null : null)

  function formBody(): SaveSalaryGradeInput {
    return {
      expected_version: grade?.version,
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      currency: form.currency.trim().toUpperCase(),
      minimum_amount: decimalOrNull(form.minimum) ?? "0",
      midpoint_amount: decimalOrNull(form.midpoint) ?? "0",
      maximum_amount: decimalOrNull(form.maximum) ?? "0",
      sort_order: form.sortOrder.trim() ? Number(form.sortOrder.trim()) : undefined,
      description: form.description.trim() || null,
      steps: form.steps.split(/\r?\n/).map((value) => decimalOrNull(value)).filter((value): value is string => value !== null),
      progression_months: form.progressionMonths ? Number(form.progressionMonths) : null,
      effective_from: form.effectiveFrom,
      reason: form.reason.trim() || undefined,
    }
  }

  async function checkImpact() {
    setShowErrors(true)
    if (!grade || hasErrors(errors)) return
    const result = await run("impact", (token) => payrollSetupApi.gradeImpact(token, grade.id, formBody()))
    if (result) setImpact(result)
  }

  async function save() {
    setShowErrors(true)
    if (hasErrors(errors)) return
    if (grade) {
      if (!impact || impact.structures.length) return
      const saved = await run("save", (token) => payrollSetupApi.updateGrade(token, grade.id, formBody()),
        { success: "Grade change submitted for approval." })
      if (saved) {
        setImpact(null)
        onChanged()
        onClose()
      }
    } else {
      const saved = await run("save", (token) => payrollSetupApi.createGrade(token, formBody()), { success: "Salary grade added." })
      if (saved) onSaved(saved, true)
    }
  }

  async function review(version: GradeRevision, approve: boolean) {
    if (!grade || version.id === null) return
    const band = version.band
    const result = approve ? await run("impact", (token) => payrollSetupApi.gradeImpact(token, grade.id, {
      code: grade.code, name: band.name, currency: band.currency,
      minimum_amount: band.minimumAmount, midpoint_amount: band.midpointAmount, maximum_amount: band.maximumAmount,
      steps: band.steps, progression_months: band.progressionMonths, effective_from: version.effectiveFrom,
    })) : undefined
    if (result) setImpact(result)
    const decision = await gradeReviewChoice(approve, result)
    if (!decision) return
    const saved = await run("review", (token) => payrollSetupApi.reviewGrade(token, version.id!, decision))
    if (saved) {
      onChanged()
      onClose()
    }
  }

  async function toggleStatus() {
    if (!grade) return
    const activating = grade.status !== "ACTIVE"
    const ok = await fluentConfirm(
      activating
        ? `Activate grade ${grade.code}? It becomes available for salary structures.`
        : `Deactivate grade ${grade.code}? It cannot be deactivated while a draft, pending or active structure uses it.`,
      { title: activating ? "Activate grade" : "Deactivate grade", confirmLabel: activating ? "Activate" : "Deactivate" },
    )
    if (!ok) return
    const saved = await run(
      "status",
      (token) => (activating ? payrollSetupApi.activateGrade(token, grade.id) : payrollSetupApi.deactivateGrade(token, grade.id)),
      { success: "Grade status change saved." },
    )
    if (saved) {
      onChanged()
      onClose()
    }
  }

  const midpointSuggestion = (() => {
    const min = decimalNumber(form.minimum)
    const max = decimalNumber(form.maximum)
    if (min === null || max === null || min > max) return null
    return String(Math.round(((min + max) / 2) * 100) / 100)
  })()

  return (
    <AppDrawer
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      size="md"
      icon={<Ribbon20Regular />}
      title={grade ? `${grade.code} · ${grade.name}` : "Add salary grade"}
      description={grade ? "Salary grade (pay band)" : "A pay band for basic salary: minimum ≤ midpoint ≤ maximum."}
      headerAside={grade ? <SetupStatusTag status={grade.status} /> : undefined}
      busy={busy !== null}
      dirty={canWrite && dirty}
      footer={
        <>
          <Button appearance="secondary" onClick={onClose} disabled={busy !== null}>
            {canWrite ? "Cancel" : "Close"}
          </Button>
          {canWrite && grade ? (
            <Button
              appearance="secondary"
              icon={grade.status === "ACTIVE" ? <DismissCircle20Regular /> : <CheckmarkCircle20Regular />}
              disabled={busy !== null || dirty}
              title={dirty ? "Save or discard your changes first" : undefined}
              onClick={() => void toggleStatus()}
            >
              {busy === "status" ? "Updating…" : grade.status === "ACTIVE" ? "Deactivate" : "Activate"}
            </Button>
          ) : null}
          {canWrite && !pending ? <>
            {grade ? <Button appearance="secondary" disabled={busy !== null || !dirty} onClick={() => void checkImpact()}>Check impact</Button> : null}
            <Button appearance="primary" disabled={busy !== null || (Boolean(grade) && (!dirty || !impact || !!impact.structures.length))}
              onClick={() => void save()}>
              {busy === "save" ? "Saving…" : grade ? "Submit change" : "Add grade"}
            </Button>
          </> : null}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {readOnly ? <ProfileReadOnlyNote>You can view salary grades but not change them.</ProfileReadOnlyNote> : null}
        <FormGrid>
          <FormField
            label="Code"
            required
            error={fieldError("code")}
            hint={grade ? "The code cannot change once the grade exists." : "For example G09."}
          >
            <Input
              value={form.code}
              disabled={readOnly || Boolean(grade)}
              maxLength={20}
              onChange={(_event, data) => set("code", data.value.toUpperCase())}
            />
          </FormField>
          <FormField label="Name" required error={fieldError("name")}>
            <Input value={form.name} disabled={readOnly} maxLength={150} onChange={(_event, data) => set("name", data.value)} />
          </FormField>
          <FormField label="Currency" required error={fieldError("currency")}>
            <Input
              value={form.currency}
              disabled={readOnly}
              maxLength={3}
              onChange={(_event, data) => set("currency", data.value.toUpperCase())}
            />
          </FormField>
          <FormField label="Sort order" error={fieldError("sortOrder")} hint="Lower numbers are listed first.">
            <Input
              value={form.sortOrder}
              disabled={readOnly}
              inputMode="numeric"
              onChange={(_event, data) => set("sortOrder", data.value)}
            />
          </FormField>
          <FormField label="Minimum basic" required error={fieldError("minimum")}>
            <Input
              value={form.minimum}
              disabled={readOnly}
              inputMode="decimal"
              contentBefore={<span className="text-xs text-muted-foreground">{form.currency || "TZS"}</span>}
              onChange={(_event, data) => set("minimum", data.value)}
            />
          </FormField>
          <FormField label="Maximum basic" required error={fieldError("maximum")}>
            <Input
              value={form.maximum}
              disabled={readOnly}
              inputMode="decimal"
              contentBefore={<span className="text-xs text-muted-foreground">{form.currency || "TZS"}</span>}
              onChange={(_event, data) => set("maximum", data.value)}
            />
          </FormField>
          <FormField
            label="Midpoint"
            required
            error={fieldError("midpoint")}
            hint={
              !readOnly && midpointSuggestion && decimalOrNull(form.midpoint) !== midpointSuggestion ? (
                <button type="button" className="text-primary underline-offset-2 hover:underline" onClick={() => set("midpoint", midpointSuggestion)}>
                  Use the middle of the band ({formatMoney(midpointSuggestion, form.currency || "TZS")})
                </button>
              ) : (
                "Usually the market rate for a fully competent employee."
              )
            }
          >
            <Input
              value={form.midpoint}
              disabled={readOnly}
              inputMode="decimal"
              contentBefore={<span className="text-xs text-muted-foreground">{form.currency || "TZS"}</span>}
              onChange={(_event, data) => set("midpoint", data.value)}
            />
          </FormField>
        </FormGrid>
        <FormGrid>
          <FormField label="Effective from" required error={fieldError("effectiveFrom")}>
            <DateInput value={form.effectiveFrom} onValueChange={(value) => set("effectiveFrom", value)} disabled={readOnly} />
          </FormField>
          <FormField label="Reason">
            <Input value={form.reason} disabled={readOnly} maxLength={500} onChange={(_, data) => set("reason", data.value)} />
          </FormField>
        </FormGrid>
        <details open={form.steps || form.progressionMonths ? true : undefined}>
          <summary className="cursor-pointer text-sm font-medium">Optional salary steps</summary>
          <div className="mt-3 space-y-3">
            <FormField label="Step salaries" hint="Enter one amount per line, starting with Step 1." error={fieldError("steps")}>
              <Textarea formatting={false} value={form.steps} disabled={readOnly}
                onChange={(_, data) => set("steps", data.value)} />
            </FormField>
            <FormField label="Months between steps" hint="Leave blank to turn off scheduled progression." error={fieldError("progressionMonths")}>
              <Input value={form.progressionMonths} inputMode="numeric" disabled={readOnly}
                onChange={(_, data) => set("progressionMonths", data.value)} />
            </FormField>
          </div>
        </details>
        <FormField label="Description">
          <Textarea
            formatting={false}
            value={form.description}
            disabled={readOnly}
            maxLength={2000}
            onChange={(_event, data) => set("description", data.value)}
          />
        </FormField>
        {impact ? <ImpactSummary impact={impact} /> : null}
        {grade ? <StepSection title="Grade versions">
          {versions.error ? <ProfileErrorState message={versions.error} onRetry={() => void versions.reload()} /> : null}
          {(versions.data ?? []).map((version) => (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b py-2" key={version.id ?? version.versionNumber}>
              <div className="text-sm">
                <p>Version {version.versionNumber} · {version.effectiveFrom === "0001-01-01" ? "Initial band" : formatDate(version.effectiveFrom)} · {version.state}
                  {version.band.status === "INACTIVE" ? " · Inactive" : ""}</p>
                <p className="text-muted-foreground">
                  {formatMoney(version.band.minimumAmount, version.band.currency)} – {formatMoney(version.band.maximumAmount, version.band.currency)}
                  {version.band.steps?.length ? ` · ${version.band.steps.length} steps` : ""}
                  {version.reason ? ` · ${version.reason}` : ""}
                </p>
                {version.reviewerNote ? <p className="text-muted-foreground">{version.reviewerNote}</p> : null}
              </div>
              {canApprove && version.state === "PENDING" ? <div className="flex gap-2">
                <Button disabled={!!busy} onClick={() => void review(version, true)}>Review and approve</Button>
                <Button appearance="secondary" disabled={!!busy} onClick={() => void review(version, false)}>Reject</Button>
              </div> : null}
            </div>
          ))}
        </StepSection> : null}
      </div>
    </AppDrawer>
  )
}
