"use client"

import * as React from "react"
import { Button, Combobox, Dropdown, Field, Input, Option, TeachingPopover, TeachingPopoverBody, TeachingPopoverSurface, TeachingPopoverTitle, TeachingPopoverTrigger, Textarea } from "@fluentui/react-components"
import { InfoRegular, TargetAdd20Regular } from "@fluentui/react-icons"
import { AppDrawer } from "@/components/ui/app-drawer"
import { kpiApi, type KpiDefinitionForm, type KpiPeriod, type KpiProposal } from "@/lib/kpi-api"
import { readKpiToken } from "@/lib/kpi-session"
import { kpiNumericCodeFromName } from "./kpi-identifier"
import { validateKpiDefinition } from "./kpi-definition-validation"
import { targetFor } from "./kpi-target-input"
import primaryButtonStyles from "./kpi-primary-button.module.css"

const blank: KpiDefinitionForm = { code: "", name: "", category: "", description: "", strategicObjective: "", measurementType: "numeric", measurementUnit: "", direction: "higher", frequency: "monthly" }
const measurementLabels: Record<string, string> = { numeric: "Number", percentage: "Percentage", currency: "Currency", duration: "Duration", binary: "Yes or no", milestone: "Milestone", qualitative: "Qualitative" }
const directionLabels: Record<string, string> = { higher: "Higher is better", lower: "Lower is better", exact: "Exact target", range: "Acceptable range" }
const frequencyLabels: Record<string, string> = { monthly: "Monthly", quarterly: "Quarterly", semiannual: "Twice a year", annual: "Yearly" }

function HelpLabel({ text, explanation, mountNode }: { text: string; explanation: string; mountNode: HTMLDivElement | null }) {
  return <span className="inline-flex items-center gap-1">
    <span>{text}</span>
    <TeachingPopover mountNode={mountNode ?? undefined} positioning="after">
      <TeachingPopoverTrigger>
        <Button type="button" appearance="subtle" size="small" icon={<InfoRegular />} aria-label={`About ${text}`} title={`About ${text}`} onClick={(event) => event.stopPropagation()} />
      </TeachingPopoverTrigger>
      <TeachingPopoverSurface className="!max-w-[min(20rem,calc(100vw-2rem))]">
        <TeachingPopoverBody>
          <TeachingPopoverTitle>{text}</TeachingPopoverTitle>
          <p>{explanation}</p>
        </TeachingPopoverBody>
      </TeachingPopoverSurface>
    </TeachingPopover>
  </span>
}

export function EmployeeKpiProposalDialog({ open, proposal, onClose, onCreated }: {
  open: boolean
  proposal?: KpiProposal
  onClose: () => void
  onCreated: () => void
}) {
  const version = proposal?.definitionVersion
  const resubmit = proposal?.status === "rejected"
  const [form, setForm] = React.useState<KpiDefinitionForm>(() => version ? {
    code: proposal?.definitionCode ?? "", name: version.name, category: version.category,
    description: version.description ?? "", strategicObjective: version.strategicObjective ?? "",
    measurementType: version.measurementType, measurementUnit: version.measurementUnit ?? "",
    direction: version.direction, frequency: version.frequency,
  } : blank)
  const [periods, setPeriods] = React.useState<KpiPeriod[]>([])
  const [periodId, setPeriodId] = React.useState(() => proposal ? String(proposal.periodId) : "")
  const [periodSearch, setPeriodSearch] = React.useState("")
  const [periodLoading, setPeriodLoading] = React.useState(false)
  const [periodError, setPeriodError] = React.useState("")
  const [target, setTarget] = React.useState(() => {
    const saved = proposal?.currentTarget?.target
    if (!saved) return ""
    if (version?.direction === "range") return `${saved.min},${saved.max}`
    return String(saved.value ?? saved.description ?? "")
  })
  const [error, setError] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [dialogSurface, setDialogSurface] = React.useState<HTMLDivElement | null>(null)
  React.useEffect(() => {
    if (!open) return
    const token = readKpiToken()
    if (!token) return
    let active = true
    setPeriodLoading(true)
    setPeriodError("")
    void kpiApi.periods(token)
      .then((rows) => { if (active) setPeriods(rows) })
      .catch((cause) => { if (active) setPeriodError(cause instanceof Error ? cause.message : "Could not load reporting periods") })
      .finally(() => { if (active) setPeriodLoading(false) })
    return () => { active = false }
  }, [open])
  async function retryPeriods() {
    const token = readKpiToken()
    if (!token) { setPeriodError("Sign in again to load reporting periods."); return }
    setPeriodLoading(true)
    setPeriodError("")
    try { setPeriods(await kpiApi.periods(token)) }
    catch (cause) { setPeriodError(cause instanceof Error ? cause.message : "Could not load reporting periods") }
    finally { setPeriodLoading(false) }
  }
  const change = (key: keyof KpiDefinitionForm, value: string) => setForm((current) => ({ ...current, [key]: value }))
  const close = () => { if (busy) return; setForm(blank); setPeriodId(""); setPeriodSearch(""); setTarget(""); setError(""); setPeriodError(""); onClose() }
  async function submit() {
    const token = readKpiToken()
    const issue = validateKpiDefinition(form)
    if (issue) { setError(issue); return }
    if (!token || !periodId) { setError("Choose a reporting period."); return }
    try {
      const targetValue = targetFor(form.measurementType, form.direction, target)
      setBusy(true); setError("")
      const body = { ...form, periodId: Number(periodId), preferredPeriodId: Number(periodId), target: targetValue }
      if (proposal) await kpiApi.reviseMyProposal(token, proposal.id, resubmit, { ...body, expectedRevision: proposal.proposalRevision })
      else await kpiApi.createMyProposal(token, body)
      setForm(blank); setPeriodId(""); setTarget(""); onCreated(); onClose()
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not send KPI to your manager") }
    finally { setBusy(false) }
  }
  const availablePeriods = periods.filter((row) => row.frequency === form.frequency && (!periodSearch || row.label.toLowerCase().includes(periodSearch.toLowerCase())))
  const selectedPeriod = periods.find((row) => String(row.id) === periodId)
  const targetHint = form.direction === "range"
    ? "Enter the acceptable minimum and maximum separated by a comma, for example 5,10."
    : form.measurementType === "binary"
      ? "Choose Yes or No for the outcome you expect during this period."
      : ["milestone", "qualitative"].includes(form.measurementType)
        ? "Describe the result you expect. Make it specific enough for your manager to review."
        : `Enter the number you aim to reach in this period${form.measurementUnit ? `, measured in ${form.measurementUnit}` : ""}. The unit is recorded separately.`
  return <AppDrawer
    open={open}
    onOpenChange={(next) => { if (!next) close() }}
    busy={busy}
    icon={<TargetAdd20Regular />}
    title={resubmit ? "Revise and resubmit KPI" : proposal ? "Edit KPI proposal" : "Propose a KPI"}
    description="Set your target. Your manager reviews it before the KPI becomes active."
    footer={<><Button appearance="secondary" onClick={close} disabled={busy}>Cancel</Button><Button appearance="primary" className={primaryButtonStyles.button} onClick={() => void submit()} disabled={busy || periodLoading || Boolean(periodError)}>{busy ? "Saving…" : resubmit ? "Resubmit for approval" : proposal ? "Save proposal" : "Send for manager approval"}</Button></>}
  >
        <div ref={setDialogSurface} className="relative min-w-0">
          {proposal?.rejectionReason && <p className="mb-4 whitespace-pre-wrap text-sm">Rejection reason: {proposal.rejectionReason}</p>}
          <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={<HelpLabel text="KPI name" explanation="Name the result you will track. Use a clear, specific outcome, such as Incidents resolved on time." mountNode={dialogSurface} />} required className="min-w-0 sm:col-span-2"><Input className="!w-full" value={form.name} maxLength={160} onChange={(_, data) => setForm((current) => ({ ...current, name: data.value, code: !proposal && (!current.code || current.code === kpiNumericCodeFromName(current.name)) ? kpiNumericCodeFromName(data.value) : current.code }))} /></Field>
            <Field label={<HelpLabel text="KPI code" explanation="A five-digit reference is generated from the name. Use a different five-digit code if that reference is already taken." mountNode={dialogSurface} />} required className="min-w-0"><Input className="!w-full" inputMode="numeric" maxLength={5} value={form.code} readOnly={Boolean(proposal)} onChange={(_, data) => change("code", data.value.replace(/\D/g, "").slice(0, 5))} /></Field>
            <Field label={<HelpLabel text="Category" explanation="Group related KPIs under a shared topic, such as IT operations, service quality, or security." mountNode={dialogSurface} />} required className="min-w-0"><Input className="!w-full" value={form.category} onChange={(_, data) => change("category", data.value)} /></Field>
            <Field label={<HelpLabel text="Description" explanation="Explain what counts toward this KPI, how the result will be measured, and any important exclusions." mountNode={dialogSurface} />} className="min-w-0 sm:col-span-2"><Textarea className="!w-full" value={form.description ?? ""} rows={3} onChange={(_, data) => change("description", data.value)} /></Field>
            <Field label={<HelpLabel text="Measurement" explanation="Choose the kind of result: a number, percentage, money, time, yes/no outcome, milestone, or descriptive assessment." mountNode={dialogSurface} />} required className="min-w-0"><Dropdown className="!w-full" value={measurementLabels[form.measurementType]} selectedOptions={[form.measurementType]} onOptionSelect={(_, data) => setForm((current) => ({ ...current, measurementType: data.optionValue ?? "numeric", measurementUnit: data.optionValue === "percentage" ? "%" : "", direction: ["binary", "milestone", "qualitative"].includes(data.optionValue ?? "") ? "not_applicable" : "higher" }))}>{Object.entries(measurementLabels).map(([value, label]) => <Option key={value} value={value}>{label}</Option>)}</Dropdown></Field>
            <Field label={<HelpLabel text="Unit" explanation={form.measurementType === "percentage" ? "Percent is set automatically for percentage KPIs." : "Name the unit shown with the target and result, such as tickets, hours, or TZS. Leave blank if none applies."} mountNode={dialogSurface} />} className="min-w-0"><Input className="!w-full" value={form.measurementUnit ?? ""} disabled={form.measurementType === "percentage"} onChange={(_, data) => change("measurementUnit", data.value)} /></Field>
            {!["binary", "milestone", "qualitative"].includes(form.measurementType) && <Field label={<HelpLabel text="Performance direction" explanation="Choose whether a higher or lower result is better, whether the target must be exact, or whether a result within a range is acceptable." mountNode={dialogSurface} />} required className="min-w-0"><Dropdown className="!w-full" value={directionLabels[form.direction]} selectedOptions={[form.direction]} onOptionSelect={(_, data) => change("direction", data.optionValue ?? "higher")}>{Object.entries(directionLabels).map(([value, label]) => <Option key={value} value={value}>{label}</Option>)}</Dropdown></Field>}
            <Field label={<HelpLabel text="Reporting frequency" explanation="Choose how often this KPI is measured. The period list will show only periods with this frequency." mountNode={dialogSurface} />} required className="min-w-0"><Dropdown className="!w-full" value={frequencyLabels[form.frequency]} selectedOptions={[form.frequency]} onOptionSelect={(_, data) => { change("frequency", data.optionValue ?? "monthly"); setPeriodId(""); setPeriodSearch("") }}>{Object.entries(frequencyLabels).map(([value, label]) => <Option key={value} value={value}>{label}</Option>)}</Dropdown></Field>
            <Field label={<HelpLabel text="Reporting period" explanation="Choose the dates for this target. Your work and submitted result will be reviewed for this period." mountNode={dialogSurface} />} required className="min-w-0" validationState={periodError ? "error" : undefined} validationMessage={periodError ? "Could not load periods. Try again below." : undefined}>
              <Combobox className="!w-full" aria-label="Reporting period" placeholder={periodLoading ? "Loading periods…" : "Search reporting periods"} value={periodSearch || selectedPeriod?.label || ""} selectedOptions={periodId ? [periodId] : []} disabled={periodLoading} onChange={(event) => { setPeriodSearch(event.target.value); setPeriodId("") }} onOptionSelect={(_, data) => { setPeriodId(data.optionValue ?? ""); setPeriodSearch("") }} positioning="above" mountNode={dialogSurface ?? undefined} listbox={{ style: { maxHeight: 220, overflowY: "auto", zIndex: 100000 } }}>{availablePeriods.map((row) => <Option key={row.id} value={String(row.id)} text={row.label}>{row.label}</Option>)}</Combobox>
              {periodError && <Button appearance="subtle" size="small" onClick={() => void retryPeriods()}>Retry loading periods</Button>}
              {!periodLoading && !periodError && periods.length > 0 && availablePeriods.length === 0 && <span className="text-xs text-muted-foreground">No periods match this frequency or search.</span>}
            </Field>
            <Field label={<HelpLabel text={form.direction === "range" ? "Target range (minimum, maximum)" : "Your target"} explanation={targetHint} mountNode={dialogSurface} />} required className="min-w-0">{form.measurementType === "binary" ? <Dropdown className="!w-full" value={target === "true" ? "Yes" : target === "false" ? "No" : "Select"} selectedOptions={target ? [target] : []} onOptionSelect={(_, data) => setTarget(data.optionValue ?? "")}><Option value="true">Yes</Option><Option value="false">No</Option></Dropdown> : <Input className="!w-full" type={["numeric", "percentage", "currency", "duration"].includes(form.measurementType) && form.direction !== "range" ? "number" : "text"} value={target} onChange={(_, data) => setTarget(data.value)} />}</Field>
            {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
          </div>
        </div>
  </AppDrawer>
}
