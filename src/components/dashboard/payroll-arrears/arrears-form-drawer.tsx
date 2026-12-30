"use client"

import * as React from "react"
import { ArrowDownload16Regular, Money20Regular } from "@fluentui/react-icons"

import { ProfileErrorState, ProfileNotice } from "@/components/dashboard/employee-profile/profile-kit"
import { FormGrid, SelectField, readToken, useSetupData } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { ServerSearchSelect, searchLocalOptions, type ServerSearchFn } from "@/components/ui/server-search-select"
import { Textarea } from "@/components/ui/textarea"
import { adminRequest, downloadAdminBlob } from "@/lib/admin-api"
import { saveBlob } from "@/lib/contracts-api"

import { PayrollDocumentField, type PayrollDocument } from "../payroll-document-field"
import {
  ARREARS_PATH,
  ARREARS_SOURCES,
  MONEY_PATTERN,
  errorText,
  sourceLabel,
  type Arrears,
  type ArrearsFormMode,
  type ArrearsOptions,
  type Lookup,
} from "./arrears-kit"

const TITLES: Record<ArrearsFormMode, string> = {
  manual: "New arrears",
  correction: "Correct a locked earning",
  generate: "Generate salary arrears",
  batch: "Queue salary adjustment generation",
  "verify-source": "Verify source evidence",
}

const DESCRIPTIONS: Record<ArrearsFormMode, string> = {
  manual: "Record back pay owed for a closed payroll period. It is saved as a draft for approval.",
  correction: "Reconcile an earning on a locked payroll with its approved source record.",
  generate: "Compare an approved salary change with what closed payrolls paid.",
  batch: "Queue generation for several approved salary versions; results appear under Generation jobs.",
  "verify-source": "Check a source document uploaded by another preparer.",
}

const SUBMIT_LABELS: Record<ArrearsFormMode, string> = {
  manual: "Create draft",
  correction: "Reconcile correction",
  generate: "Generate for review",
  batch: "Queue jobs",
  "verify-source": "Verify evidence",
}

const lookupValue = (option: Lookup) => String(option.id)
const lookupLabel = (option: Lookup) => option.label

type ChoiceName = "source_period_id" | "source_module" | "start_period_id" | "component_code" | "compensation_id" |
  "recovery_category_id" | "review_document"

export function ArrearsFormDrawer({ mode, close, saved }: {
  mode: ArrearsFormMode; close: () => void; saved: (message: string) => void;
}) {
  const formId = React.useId()
  const [employee, setEmployee] = React.useState<Lookup | null>(null)
  const employeeId = employee ? String(employee.id) : ""
  const [choices, setChoices] = React.useState<Partial<Record<ChoiceName, string>>>({})
  const [batchIds, setBatchIds] = React.useState<string[]>([])
  const [uploaded, setUploaded] = React.useState<PayrollDocument[]>([])
  const [busy, setBusy] = React.useState(false)
  const [dirty, setDirty] = React.useState(false)
  const [error, setError] = React.useState("")
  const params = new URLSearchParams({ search: "" })
  if (employeeId) params.set("employee_id", employeeId)
  const options = useSetupData((token) => adminRequest<ArrearsOptions>(`${ARREARS_PATH}/options?${params}`, { token }), true, String(params))
  const data = options.data
  const correction = mode === "correction"
  const verifySource = mode === "verify-source"
  const manual = mode === "manual" || correction
  const choice = (name: ChoiceName) => choices[name] ?? ""
  const reviewDocument = choice("review_document")
  const evidencePath = `${ARREARS_PATH}/source-evidence/${employeeId}/${reviewDocument}`

  const searchEmployees = React.useCallback<ServerSearchFn<Lookup>>(async (query, { signal }) => {
    const result = await adminRequest<ArrearsOptions>(`${ARREARS_PATH}/options?${new URLSearchParams({ search: query })}`,
      { token: readToken(), signal })
    return { items: result.employees ?? [], hasMore: false }
  }, [])
  const compensation = React.useMemo(() => data?.compensation ?? [], [data])
  const searchCompensation = React.useMemo(() => searchLocalOptions(compensation, lookupLabel), [compensation])

  function setChoice(name: ChoiceName, value: string) {
    setDirty(true)
    setChoices((current) => ({ ...current, [name]: value }))
  }

  const requiredChoices: { name: ChoiceName; label: string }[] = verifySource
    ? [{ name: "review_document", label: "the source evidence" }]
    : [
        ...(manual ? [{ name: "source_period_id" as const, label: "the original period" }, { name: "source_module" as const, label: "the source module" }] : []),
        ...(mode === "generate" ? [{ name: "compensation_id" as const, label: "the approved compensation" }] : []),
        { name: "start_period_id", label: "the starting payroll period" },
        { name: "component_code", label: "the arrears component" },
      ]

  async function downloadSource() {
    setError("")
    try {
      const file = await downloadAdminBlob(evidencePath, readToken(), "earning-source-evidence")
      saveBlob(file.blob, file.filename)
    } catch (cause) {
      setError(errorText(cause, "Could not download source evidence."))
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!employeeId) {
      setError("Choose the employee.")
      return
    }
    const missing = requiredChoices.find(({ name }) => !choice(name))
    if (missing) {
      setError(`Choose ${missing.label}.`)
      return
    }
    if (mode === "batch" && !batchIds.length) {
      setError("Choose at least one approved compensation version.")
      return
    }
    const values = new FormData(event.currentTarget)
    const value = (field: string) => String(values.get(field) ?? "").trim()
    const common = { start_period_id: Number(value("start_period_id")), component_code: value("component_code") }
    setBusy(true)
    setError("")
    try {
      if (verifySource) {
        await adminRequest(`${evidencePath}/verify`, { token: readToken(), method: "POST" })
        saved("Source evidence verified.")
      } else if (manual) {
        const category = value("recovery_category_id")
        const result = await adminRequest<{ id: number; arrears_id?: number; recovery_id?: number }>(
          correction ? `${ARREARS_PATH}/source-corrections` : ARREARS_PATH,
          { token: readToken(), method: "POST", body: {
            ...common, employee_id: Number(employeeId), source_period_id: Number(value("source_period_id")),
            source_module: value("source_module"), source_reference: value("source_reference"),
            earning_code: value("earning_code"), corrected: value("corrected"), reason: value("reason"),
            evidence_id: Number(value("evidence_id")), ...(value("installment") && { installment: value("installment") }),
            ...(correction && value("earned_on") && { earned_on: value("earned_on") }),
            ...(correction && category && { recovery_category_id: Number(category) }),
          } })
        saved(correction ? result.arrears_id ? `Arrears #${result.arrears_id} submitted for review.`
          : result.recovery_id ? `Recovery proposal #${result.recovery_id} is in Employee Deductions.`
          : `Source correction #${result.id} recorded. The entitlement matches the payroll record.` : "Arrears draft created.")
      } else if (mode === "batch") {
        const category = value("recovery_category_id")
        const jobs = values.getAll("compensation_id").map((compensationId) => ({
          ...common, compensation_id: Number(compensationId), ...(category && { recovery_category_id: Number(category) }),
        }))
        const result = await adminRequest<{ jobs: { id: number }[] }>(`${ARREARS_PATH}/jobs`, {
          token: readToken(), method: "POST", body: { jobs },
        })
        saved(result.jobs.length ? `${result.jobs.length} adjustment jobs queued.` : "These adjustments are already in Generation jobs.")
      } else {
        const category = value("recovery_category_id")
        const result = await adminRequest<{ created: Arrears[]; requires_review: number[]; recovery_proposals: number[] }>(`${ARREARS_PATH}/generate`, {
          token: readToken(), method: "POST", body: { ...common, compensation_id: Number(value("compensation_id")),
            ...(category && { recovery_category_id: Number(category) }) },
        })
        saved(`${result.created.length} arrears records submitted. ${result.recovery_proposals.length} recovery proposals created. ${result.requires_review.length} periods require manual review.`)
      }
    } catch (cause) {
      setError(errorText(cause, "Could not save arrears."))
    } finally {
      setBusy(false)
    }
  }

  const select = (name: ChoiceName, label: string, items: { id: number | string; label: string }[], {
    required = true, placeholder, hint,
  }: { required?: boolean; placeholder?: string; hint?: React.ReactNode } = {}) => (
    <SelectField label={label} required={required} value={choice(name)} onChange={(next) => setChoice(name, next)}
      placeholder={placeholder ?? `Select ${label.toLowerCase()}`} hint={hint} disabled={busy}
      options={[...(required ? [] : [{ value: "", label: placeholder ?? "None" }]),
        ...items.map((item) => ({ value: String(item.id), label: item.label }))]} />
  )

  const recoveryPolicy = (label: string, placeholder: string) => data?.recovery_categories.length
    ? select("recovery_category_id", label, data.recovery_categories, { required: false, placeholder })
    : null

  return (
    <AppDrawer
      open
      onOpenChange={(open) => { if (!open) close() }}
      busy={busy}
      dirty={dirty}
      icon={<Money20Regular />}
      title={TITLES[mode]}
      description={DESCRIPTIONS[mode]}
      footer={
        <>
          <Button type="button" variant="outline" disabled={busy} onClick={close}>Cancel</Button>
          <Button type="submit" form={formId} disabled={busy || !employeeId || options.loading || (verifySource && !reviewDocument)}>
            {busy ? "Saving…" : SUBMIT_LABELS[mode]}
          </Button>
        </>
      }
    >
      <form id={formId} className="flex flex-col gap-4" onSubmit={submit} onChange={() => setDirty(true)}>
        {error || options.error ? <ProfileErrorState message={error || options.error || ""} /> : null}
        {/* Fluent pickers have no form value; mirror them so the submitted fields stay the same. */}
        {Object.entries(choices).map(([name, value]) => value ? <input key={name} type="hidden" name={name} value={value} /> : null)}
        {batchIds.map((id) => <input key={id} type="hidden" name="compensation_id" value={id} />)}

        <ServerSearchSelect<Lookup>
          label="Employee"
          required
          minChars={0}
          placeholder="Search by name or employee number"
          value={employeeId}
          selectedOption={employee}
          search={searchEmployees}
          getOptionValue={lookupValue}
          getOptionLabel={lookupLabel}
          disabled={busy}
          onChange={(_value, option) => {
            setDirty(true)
            setUploaded([])
            setChoices({})
            setBatchIds([])
            setEmployee(option)
          }}
        />

        {verifySource ? (
          <div className="flex flex-col gap-3">
            {select("review_document", "Source evidence",
              (data?.documents ?? []).filter((document) => !document.is_verified).map((document) => ({ id: document.id, label: document.title })),
              { hint: employeeId ? "Documents not yet verified for this employee." : "Choose the employee first." })}
            <div>
              <Button type="button" variant="outline" disabled={!reviewDocument} onClick={() => void downloadSource()}>
                <ArrowDownload16Regular aria-hidden="true" />Download for review
              </Button>
            </div>
          </div>
        ) : (
          <div key={employeeId} className="flex flex-col gap-4">
            {manual ? (
              <>
                <FormGrid>
                  {select("source_period_id", "Original period", data?.periods.filter((period) => period.historical) ?? [],
                    { hint: employeeId ? undefined : "Closed periods appear after you choose the employee." })}
                  {select("source_module", "Source module", ARREARS_SOURCES.map((source) => ({ id: source, label: sourceLabel(source) })))}
                  <FormField label="Source reference" required><Input name="source_reference" maxLength={100} required /></FormField>
                  <FormField label="Original earning code" required>
                    <Input name="earning_code" pattern="[A-Z][A-Z0-9_]{0,79}" placeholder="BASIC" required />
                  </FormField>
                  {correction ? (
                    <FormField label="Original earning date" hint="Use the date shown on the approved source record, within the original period." className="sm:col-span-2">
                      <Input type="date" name="earned_on" />
                    </FormField>
                  ) : null}
                  <FormField label="Corrected entitlement" required><Input name="corrected" inputMode="decimal" pattern={MONEY_PATTERN} required /></FormField>
                  <FormField label="Amount per payroll" hint="Leave blank to pay it in one payroll.">
                    <Input name="installment" inputMode="decimal" pattern={MONEY_PATTERN} />
                  </FormField>
                  <PayrollDocumentField name="evidence_id" label="Supporting evidence" required uploadPath={`${ARREARS_PATH}/evidence`}
                    documents={[...uploaded, ...(data?.documents ?? []).filter(({ id }) => !uploaded.some((item) => item.id === id))]}
                    employeeId={employeeId} onError={setError} onUploaded={(document) => setUploaded((current) => [document, ...current])} />
                </FormGrid>
                <FormField label="Reason" required>
                  <Textarea formatting={false} name="reason" rows={3} maxLength={1000} required />
                </FormField>
                {correction ? (
                  <>
                    <ProfileNotice tone="info">
                      Any newly uploaded evidence needs verification by a different payroll reviewer before you submit this correction.
                    </ProfileNotice>
                    {recoveryPolicy("Recovery policy for an overpayment", "Choose if the correction is an overpayment")}
                  </>
                ) : null}
              </>
            ) : (
              <>
                {mode === "batch" ? (
                  <ServerSearchSelect<Lookup>
                    multiple
                    label="Approved compensation versions"
                    required
                    minChars={0}
                    debounceMs={0}
                    placeholder={employeeId ? "Select one or more versions" : "Choose the employee first"}
                    disabled={!employeeId || busy}
                    value={batchIds}
                    selectedOptions={compensation.filter((item) => batchIds.includes(String(item.id)))}
                    search={searchCompensation}
                    getOptionValue={lookupValue}
                    getOptionLabel={lookupLabel}
                    onChange={(values) => { setDirty(true); setBatchIds(values) }}
                  />
                ) : select("compensation_id", "Approved compensation", compensation,
                  { hint: employeeId ? undefined : "Choose the employee first." })}
                {recoveryPolicy("Overpayment proposal policy", "Skip recovery detection")}
              </>
            )}
            <FormGrid>
              {select("start_period_id", "Starting payroll period", data?.periods.filter((period) => !period.historical) ?? [])}
              {select("component_code", "Arrears component", data?.components.map(({ code, name }) => ({ id: code, label: name })) ?? [])}
            </FormGrid>
          </div>
        )}
      </form>
    </AppDrawer>
  )
}
