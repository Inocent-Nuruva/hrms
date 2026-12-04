"use client"

/**
 * Payroll → Setup → Step 7: payroll policies.
 *
 * The catalog of policies is fixed by the server (`GET /policies` returns
 * `{ definition, policy }` for each); a company picks a treatment, sets the
 * policy's numeric parameters and the date it applies from.
 */
import * as React from "react"
import { Checkmark20Regular, DocumentBulletList20Regular, Options20Regular } from "@fluentui/react-icons"

import {
  ProfileErrorState,
  ProfileLoadingState,
  ProfileNotice,
  RecordStatusTag,
} from "@/components/dashboard/employee-profile/profile-kit"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { DateInput } from "@/components/ui/date-input"
import { toast } from "@/components/ui/fluent-toast-store"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  payrollSetupApi,
  type PayrollPolicy,
  type PayrollPolicyDefinition,
  type PayrollPolicyEntry,
  type SavePayrollPolicyInput,
} from "@/lib/payroll-setup-api"

import {
  DetailGrid,
  FormGrid,
  SelectField,
  SetupEmptyState,
  SetupStatusTag,
  SetupTable,
  StepSection,
  ToggleRow,
  errorMessage,
  formatDate,
  formatDateTime,
  isConflict,
  readToken,
  todayIso,
  useSetupData,
  type FieldErrors,
  type SetupColumn,
  type StepProps,
} from "./payroll-setup-kit"

type Parameter = NonNullable<PayrollPolicyDefinition["parameters"]>[number]

function treatmentLabel(definition: PayrollPolicyDefinition, value: string | null | undefined) {
  if (!value) return "—"
  return definition.treatments.find((item) => item.value === value)?.label ?? value
}

function parameterValue(policy: PayrollPolicy | null, parameter: Parameter): number {
  const raw = policy?.parameters?.[parameter.key]
  const value = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN
  return Number.isFinite(value) ? value : parameter.default
}

function formatNumber(value: number) {
  return value.toLocaleString(undefined, { maximumFractionDigits: 4 })
}

function rangeHint(parameter: Parameter) {
  const parts: string[] = []
  if (parameter.min !== undefined && parameter.max !== undefined)
    parts.push(`Between ${formatNumber(parameter.min)} and ${formatNumber(parameter.max)}.`)
  else if (parameter.min !== undefined) parts.push(`At least ${formatNumber(parameter.min)}.`)
  else if (parameter.max !== undefined) parts.push(`At most ${formatNumber(parameter.max)}.`)
  parts.push(`Default ${formatNumber(parameter.default)}.`)
  return parts.join(" ")
}

export function PoliciesStep({ permissions, onChanged }: StepProps) {
  const enabled = permissions.ready && permissions.canRead
  const { data, error, loading, reload } = useSetupData((token) => payrollSetupApi.listPolicies(token), enabled)
  const [selectedKey, setSelectedKey] = React.useState<string | null>(null)
  const entries = React.useMemo(() => data ?? [], [data])
  const selected = entries.find((entry) => entry.definition.key === selectedKey) ?? null
  const configured = entries.filter((entry) => entry.policy).length

  const columns: SetupColumn<PayrollPolicyEntry>[] = [
    {
      key: "policy",
      header: "Policy",
      className: "!whitespace-normal min-w-[16rem] max-w-[28rem]",
      cell: ({ definition }) => (
        <div className="min-w-0">
          <div className="font-medium text-foreground">{definition.label}</div>
          <div className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{definition.description}</div>
        </div>
      ),
    },
    {
      key: "treatment",
      header: "Treatment",
      className: "!whitespace-normal min-w-[12rem]",
      cell: ({ definition, policy }) =>
        policy ? (
          treatmentLabel(definition, policy.treatment)
        ) : (
          <span className="text-muted-foreground">Default: {treatmentLabel(definition, definition.defaultTreatment)}</span>
        ),
    },
    {
      key: "parameters",
      header: "Key parameters",
      className: "!whitespace-normal min-w-[12rem]",
      cell: ({ definition, policy }) =>
        definition.parameters?.length ? (
          <ul className="flex flex-col gap-0.5 text-xs">
            {definition.parameters.map((parameter) => (
              <li key={parameter.key}>
                <span className="text-muted-foreground">{parameter.label}:</span>{" "}
                <span className="font-medium tabular-nums">{formatNumber(parameterValue(policy, parameter))}</span>
              </li>
            ))}
          </ul>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    { key: "from", header: "Effective from", cell: ({ policy }) => formatDate(policy?.effectiveFrom) },
    {
      key: "status",
      header: "Status",
      cell: ({ policy }) =>
        policy ? (
          <SetupStatusTag status={policy.isActive ? "ACTIVE" : "INACTIVE"} />
        ) : (
          <RecordStatusTag status="not-configured" label="Not configured" tone="warning" />
        ),
    },
  ]

  if (!permissions.ready || (enabled && loading && !data)) {
    return (
      <StepSection title="Payroll policies">
        <ProfileLoadingState label="Loading payroll policies…" />
      </StepSection>
    )
  }

  if (!permissions.canRead) {
    return (
      <StepSection title="Payroll policies">
        <ProfileNotice tone="info">You do not have access to view payroll configuration.</ProfileNotice>
      </StepSection>
    )
  }

  return (
    <StepSection
      title="Payroll policies"
      description={
        entries.length
          ? `How joining, leaving, leave, attendance and pay changes affect payroll. ${configured} of ${entries.length} configured.`
          : "How joining, leaving, leave, attendance and pay changes affect payroll."
      }
    >
      {error && !data ? (
        <ProfileErrorState message={error} onRetry={() => void reload()} />
      ) : (
        <>
          {error ? <ProfileErrorState message={error} onRetry={() => void reload()} /> : null}
          {!permissions.canWrite ? (
            <ProfileNotice tone="info">You can view these policies. Changing them needs payroll configuration access.</ProfileNotice>
          ) : null}
          <SetupTable
            rows={entries}
            columns={columns}
            rowKey={(entry) => entry.definition.key}
            onRowClick={(entry) => setSelectedKey(entry.definition.key)}
            ariaLabel="Payroll policies"
            empty={
              <SetupEmptyState
                icon={<DocumentBulletList20Regular />}
                title="No payroll policies"
                description="The policy catalog is empty. Contact support if this persists."
              />
            }
          />
        </>
      )}

      {selected ? (
        <PolicyDrawer
          key={`${selected.definition.key}-${selected.policy?.version ?? "new"}`}
          entry={selected}
          canWrite={permissions.canWrite}
          onClose={() => setSelectedKey(null)}
          onSaved={async () => {
            setSelectedKey(null)
            await reload()
            onChanged()
          }}
        />
      ) : null}
    </StepSection>
  )
}

type PolicyForm = {
  treatment: string
  parameters: Record<string, string>
  notes: string
  effectiveFrom: string
  isActive: boolean
}

function initialForm({ definition, policy }: PayrollPolicyEntry): PolicyForm {
  return {
    treatment: policy?.treatment ?? definition.defaultTreatment,
    parameters: Object.fromEntries(
      (definition.parameters ?? []).map((parameter) => [parameter.key, String(parameterValue(policy, parameter))]),
    ),
    notes: policy?.notes ?? "",
    effectiveFrom: policy?.effectiveFrom ?? todayIso(),
    isActive: policy?.isActive ?? true,
  }
}

function PolicyDrawer({
  entry,
  canWrite,
  onClose,
  onSaved,
}: {
  entry: PayrollPolicyEntry
  canWrite: boolean
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const { definition, policy } = entry
  const [initial] = React.useState(() => initialForm(entry))
  const [form, setForm] = React.useState<PolicyForm>(initial)
  const [errors, setErrors] = React.useState<FieldErrors>({})
  const [busy, setBusy] = React.useState(false)
  const [serverError, setServerError] = React.useState<string | null>(null)
  const dirty = canWrite && JSON.stringify(form) !== JSON.stringify(initial)
  const readOnly = !canWrite

  const setParameter = (key: string, value: string) => {
    setForm((previous) => ({ ...previous, parameters: { ...previous.parameters, [key]: value } }))
    setErrors((previous) => ({ ...previous, [`parameter.${key}`]: undefined }))
  }

  async function save() {
    const found: FieldErrors = {}
    if (!form.treatment) found.treatment = "Choose a treatment."
    if (!form.effectiveFrom) found.effectiveFrom = "Choose the date this policy applies from."
    const parameters: Record<string, number> = {}
    for (const parameter of definition.parameters ?? []) {
      const raw = (form.parameters[parameter.key] ?? "").trim()
      const value = Number(raw)
      if (raw === "" || !Number.isFinite(value)) {
        found[`parameter.${parameter.key}`] = "Enter a number."
        continue
      }
      if ((parameter.min !== undefined && value < parameter.min) || (parameter.max !== undefined && value > parameter.max)) {
        found[`parameter.${parameter.key}`] = rangeHint(parameter)
        continue
      }
      parameters[parameter.key] = value
    }
    setErrors(found)
    if (Object.values(found).some(Boolean)) return

    const body: SavePayrollPolicyInput = {
      expected_version: policy?.version,
      treatment: form.treatment,
      notes: form.notes.trim() || null,
      effective_from: form.effectiveFrom,
      is_active: form.isActive,
      ...(definition.parameters?.length ? { parameters } : {}),
    }
    const token = readToken()
    if (!token) {
      toast.error("Your session has ended. Sign in again.")
      return
    }
    setBusy(true)
    setServerError(null)
    try {
      await payrollSetupApi.savePolicy(token, definition.key, body)
      toast.success(`${definition.label} saved`)
      await onSaved()
    } catch (cause) {
      const message = isConflict(cause)
        ? "Someone else changed this policy. Close the drawer to reload it, then apply your change again."
        : errorMessage(cause, "The policy could not be saved")
      setServerError(message)
      toast.error(message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AppDrawer
      open
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      size="md"
      icon={<Options20Regular />}
      title={definition.label}
      description={definition.description}
      headerAside={
        policy ? (
          <SetupStatusTag status={policy.isActive ? "ACTIVE" : "INACTIVE"} />
        ) : (
          <RecordStatusTag status="not-configured" label="Not configured" tone="warning" />
        )
      }
      busy={busy}
      dirty={dirty}
      footer={
        canWrite ? (
          <>
            <Button variant="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button icon={<Checkmark20Regular />} onClick={() => void save()} disabled={busy}>
              {busy ? "Saving…" : "Save policy"}
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        )
      }
    >
      <form
        className="flex flex-col gap-5"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          if (canWrite) void save()
        }}
      >
        {serverError ? <ProfileNotice tone="danger">{serverError}</ProfileNotice> : null}
        {!policy ? (
          <ProfileNotice tone="info">This policy has not been saved yet; the defaults below apply until it is.</ProfileNotice>
        ) : null}
        {readOnly ? <ProfileNotice tone="info">Read only: changing payroll policies needs payroll configuration access.</ProfileNotice> : null}

        <SelectField
          label="Treatment"
          required
          value={form.treatment}
          error={errors.treatment}
          disabled={readOnly}
          options={definition.treatments.map((item) => ({ value: item.value, label: item.label }))}
          hint={definition.treatments.length === 1 ? "This is the only treatment the payroll engine supports for this policy." : undefined}
          onChange={(value) => {
            setForm((previous) => ({ ...previous, treatment: value }))
            setErrors((previous) => ({ ...previous, treatment: undefined }))
          }}
        />

        {definition.parameters?.length ? (
          <fieldset className="flex min-w-0 flex-col gap-3">
            <legend className="mb-3 text-sm font-semibold text-foreground">Parameters</legend>
            <FormGrid>
              {definition.parameters.map((parameter) => (
                <FormField
                  key={parameter.key}
                  label={parameter.label}
                  required
                  error={errors[`parameter.${parameter.key}`]}
                  hint={rangeHint(parameter)}
                >
                  <Input
                    type="number"
                    inputMode="decimal"
                    min={parameter.min}
                    max={parameter.max}
                    disabled={readOnly}
                    value={form.parameters[parameter.key] ?? ""}
                    onChange={(_, data) => setParameter(parameter.key, data.value)}
                  />
                </FormField>
              ))}
            </FormGrid>
          </fieldset>
        ) : null}

        <FormGrid>
          <FormField label="Effective from" required error={errors.effectiveFrom} hint="The first date payroll applies this setting.">
            <DateInput
              className="max-w-none"
              value={form.effectiveFrom}
              disabled={readOnly}
              aria-label="Effective from"
              onValueChange={(value) => {
                setForm((previous) => ({ ...previous, effectiveFrom: value }))
                setErrors((previous) => ({ ...previous, effectiveFrom: undefined }))
              }}
            />
          </FormField>
        </FormGrid>

        <ToggleRow
          label="Policy active"
          description="Inactive policies are ignored by payroll."
          checked={form.isActive}
          disabled={readOnly}
          onChange={(value) => setForm((previous) => ({ ...previous, isActive: value }))}
        />

        <FormField label="Notes" hint="Optional. For example, the company policy or legal basis for this choice.">
          <Textarea
            formatting={false}
            value={form.notes}
            maxLength={2000}
            disabled={readOnly}
            onChange={(_, data) => setForm((previous) => ({ ...previous, notes: data.value }))}
          />
        </FormField>

        {policy ? (
          <div className="border-t border-border pt-4">
            <DetailGrid
              items={[
                { label: "Last saved", value: formatDateTime(policy.updatedAt) },
                { label: "Record version", value: policy.version },
              ]}
            />
          </div>
        ) : null}
      </form>
    </AppDrawer>
  )
}
