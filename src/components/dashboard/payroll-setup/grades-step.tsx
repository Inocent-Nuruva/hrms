"use client"

import * as React from "react"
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
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { payrollSetupApi, type SalaryGrade, type SaveSalaryGradeInput } from "@/lib/payroll-setup-api"

import {
  FormGrid,
  SelectField,
  SetupEmptyState,
  SetupStatusTag,
  SetupTable,
  StepSection,
  decimalOrNull,
  formatMoney,
  hasErrors,
  isDecimal,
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
  if (form.sortOrder.trim() && !/^\d+$/.test(form.sortOrder.trim())) errors.sortOrder = "Enter a whole number."
  return errors
}

/** Step 5: salary grades (pay bands) that structures are built on. */
export function GradesStep({ permissions, onChanged }: StepProps) {
  const query = useSetupData(payrollSetupApi.listGrades, permissions.ready && permissions.canRead)
  const [editing, setEditing] = React.useState<SalaryGrade | "new" | null>(null)

  const grades = query.data ?? []

  const columns: SetupColumn<SalaryGrade>[] = [
    { key: "code", header: "Code", className: "min-w-20", cell: (row) => <span className="font-medium">{row.code}</span> },
    { key: "name", header: "Name", cell: (row) => row.name, className: "min-w-40" },
    { key: "min", header: "Minimum", numeric: true, cell: (row) => formatMoney(row.minimumAmount, row.currency) },
    { key: "mid", header: "Midpoint", numeric: true, cell: (row) => formatMoney(row.midpointAmount, row.currency) },
    { key: "max", header: "Maximum", numeric: true, cell: (row) => formatMoney(row.maximumAmount, row.currency) },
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
          onClose={() => setEditing(null)}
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
    </StepSection>
  )
}

function PositionGradeAssignments({ grades, permissions, onChanged }: StepProps & { grades: SalaryGrade[] }) {
  const query = useSetupData(payrollSetupApi.listPositionGrades, permissions.ready && permissions.canRead)
  const { busy, run } = useSetupAction()
  const [positionId, setPositionId] = React.useState("")
  const [selection, setSelection] = React.useState<string | null>(null)
  const positions = query.data ?? []
  const position = positions.find((item) => String(item.id) === positionId)
  const currentGrade = position?.salaryGradeId ? String(position.salaryGradeId) : "none"
  const grade = selection ?? currentGrade
  const options = [
    { value: "none", label: "No assigned grade" },
    ...grades.filter((item) => item.status === "ACTIVE").map((item) => ({
      value: String(item.id), label: `${item.code} · ${item.name}`,
    })),
  ]

  async function save() {
    if (!position) return
    const saved = await run("map-position", (token) => payrollSetupApi.mapPositionGrade(token, position.id, {
      salary_grade_id: grade === "none" ? null : Number(grade),
      expected_updated_at: position.updatedAt,
    }), { success: "Position salary grade saved." })
    if (!saved) {
      await query.reload()
      return
    }
    query.setData((rows) => (rows ?? []).map((item) => item.id === saved.id ? saved : item))
    setSelection(null)
    onChanged()
  }

  return (
    <StepSection title="Job position mapping" description="Employees inherit the salary grade assigned to their job position.">
      {query.loading && !query.data ? <ProfileLoadingState label="Loading job positions…" /> : null}
      {query.error ? <ProfileErrorState message={query.error} onRetry={() => void query.reload()} /> : null}
      {query.data && !positions.length ? <p className="text-sm text-muted-foreground">Add a job position in Organization Structure to assign its grade.</p> : null}
      {positions.length ? (
        <>
          <FormGrid>
            <SelectField label="Job position" value={positionId} onChange={(value) => { setPositionId(value); setSelection(null) }}
              options={positions.map((item) => ({ value: String(item.id), label: item.code ? `${item.name} (${item.code})` : item.name }))}
              placeholder="Select a position" disabled={!!busy} />
            <SelectField label="Grade for this position" value={grade} onChange={setSelection}
              options={options} disabled={!position || !permissions.canWrite || !!busy} />
          </FormGrid>
          {permissions.canWrite ? <div><Button onClick={() => void save()} disabled={!position || grade === currentGrade || !!busy}>Save position grade</Button></div> : null}
        </>
      ) : null}
    </StepSection>
  )
}

function GradeDrawer({
  grade,
  canWrite,
  onClose,
  onSaved,
}: {
  grade: SalaryGrade | null
  canWrite: boolean
  onClose: () => void
  onSaved: (grade: SalaryGrade, close: boolean) => void
}) {
  const initial = React.useMemo(() => toForm(grade), [grade])
  const [form, setForm] = React.useState<GradeForm>(initial)
  const [showErrors, setShowErrors] = React.useState(false)
  const { busy, run } = useSetupAction()
  const errors = validate(form)
  const dirty = JSON.stringify(form) !== JSON.stringify(initial)
  const readOnly = !canWrite

  const set = <K extends keyof GradeForm>(key: K, value: GradeForm[K]) => setForm((current) => ({ ...current, [key]: value }))
  const fieldError = (key: string) => (showErrors ? errors[key] ?? null : null)

  async function save() {
    setShowErrors(true)
    if (hasErrors(errors)) return
    const body: SaveSalaryGradeInput = {
      expected_version: grade?.version,
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      currency: form.currency.trim().toUpperCase(),
      minimum_amount: decimalOrNull(form.minimum) ?? "0",
      midpoint_amount: decimalOrNull(form.midpoint) ?? "0",
      maximum_amount: decimalOrNull(form.maximum) ?? "0",
      sort_order: form.sortOrder.trim() ? Number(form.sortOrder.trim()) : undefined,
      description: form.description.trim() || null,
    }
    const saved = await run(
      "save",
      (token) => (grade ? payrollSetupApi.updateGrade(token, grade.id, body) : payrollSetupApi.createGrade(token, body)),
      { success: grade ? "Salary grade saved" : "Salary grade added", failure: "The grade could not be saved" },
    )
    if (saved) onSaved(saved, true)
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
      { success: activating ? "Grade activated" : "Grade deactivated" },
    )
    if (saved) onSaved(saved, false)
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
          {canWrite ? (
            <Button appearance="primary" disabled={busy !== null || (Boolean(grade) && !dirty)} onClick={() => void save()}>
              {busy === "save" ? "Saving…" : grade ? "Save changes" : "Add grade"}
            </Button>
          ) : null}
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
        <FormField label="Description">
          <Textarea
            formatting={false}
            value={form.description}
            disabled={readOnly}
            maxLength={2000}
            onChange={(_event, data) => set("description", data.value)}
          />
        </FormField>
        {grade ? (
          <ProfileNotice tone="info">
            Changing the band is refused if a draft, pending or active salary structure on this grade would fall outside it.
          </ProfileNotice>
        ) : null}
      </div>
    </AppDrawer>
  )
}
