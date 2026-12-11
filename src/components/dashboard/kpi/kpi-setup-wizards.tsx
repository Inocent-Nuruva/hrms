"use client"

import * as React from "react"
import { Button, Card, Field, Input, MessageBar, MessageBarBody, Option, Dropdown, Combobox, Textarea, Table, TableBody, TableCell, TableRow, ProgressBar, Tooltip } from "@fluentui/react-components"
import { Info16Regular, Target24Regular } from "@fluentui/react-icons"
import { toast } from "@/components/ui/fluent-toast-store"
import { DateInput } from "@/components/ui/date-input"
import { listBranches, listDepartments, listEmployees, type AdminRecord } from "@/lib/admin-api"
import { kpiApi, type KpiDefinition, type KpiDefinitionForm, type KpiPeriod, type KpiTemplate } from "@/lib/kpi-api"
import { KpiWizardControls, KpiWizardProgress, type KpiFlowStep } from "./kpi-guided-flow"
import { validateKpiDefinition } from "./kpi-definition-validation"
import { targetFor } from "./kpi-target-input"
import { kpiIdentifierFromName } from "./kpi-identifier"
import { kpiEmployeeLabel } from "./kpi-employee-label"

function Choice({ label, value, options, onChange, info }: { label: string; value: string; options: Array<[string, string]>; onChange: (value: string) => void; info?: string }) {
  return <Field label={info ? <span className="inline-flex items-center gap-1">{label}<Tooltip content={info} relationship="description"><Button type="button" appearance="subtle" size="small" icon={<Info16Regular aria-hidden />} aria-label={`About ${label}`} /></Tooltip></span> : label} required><Dropdown aria-label={label} value={options.find(([id]) => id === value)?.[1] ?? ""} selectedOptions={[value]} onOptionSelect={(_, data) => onChange(data.optionValue ?? "")}>{options.map(([id, name]) => <Option key={id} value={id}>{name}</Option>)}</Dropdown></Field>
}
function Summary({ rows }: { rows: Array<[string, string]> }) {
  return <Table aria-label="Review configuration"><TableBody>{rows.map(([label, value]) => <TableRow key={label}><TableCell className="font-semibold">{label}</TableCell><TableCell>{value || "—"}</TableCell></TableRow>)}</TableBody></Table>
}
function Saved({ text, onDone, error }: { text: string; onDone: () => void; error?: string }) {
  return <Card className="space-y-3 p-5"><MessageBar intent="success" role="status"><MessageBarBody>{text}</MessageBarBody></MessageBar>{error && <MessageBar intent="error" role="alert"><MessageBarBody>{error}</MessageBarBody></MessageBar>}<Button appearance="primary" onClick={onDone}>Return to list</Button></Card>
}
function subjectLabel(row: AdminRecord, subjectType: string) {
  const value = (...keys: string[]) => {
    for (const key of keys) {
      const item = row[key]
      if (typeof item === "string" && item.trim()) return item.trim()
    }
    return ""
  }
  if (subjectType === "employee") {
    return kpiEmployeeLabel(row)
  }
  return value("name", "department_name", "departmentName", "branch_name", "branchName", "title") || `#${row.id}`
}
function departmentIdForEmployee(row: AdminRecord | undefined) {
  if (!row) return undefined
  const asId = (value: unknown) => {
    const raw = value && typeof value === "object" ? (value as AdminRecord).id ?? (value as AdminRecord).department_id ?? (value as AdminRecord).departmentId : value
    const id = Number(raw)
    return Number.isInteger(id) && id > 0 ? id : undefined
  }
  const direct = asId(row.primary_department_id ?? row.primaryDepartmentId ?? row.department_id ?? row.departmentId ?? row.primary_department ?? row.primaryDepartment ?? row.department)
  if (direct) return direct
  const departments = Array.isArray(row.departments) ? row.departments as AdminRecord[] : []
  const primary = departments.find((item) => item.is_primary === true || item.isPrimary === true || item.is_primary === 1)
  return asId(primary) ?? asId(departments[0])
}

const templateInitial: KpiDefinitionForm = { code: "", name: "", description: "", category: "", strategicObjective: "", measurementType: "numeric", measurementUnit: "", direction: "higher", frequency: "monthly" }
const templateSteps: KpiFlowStep[] = [
  { title: "Template information", description: "A KPI template stores one reusable definition configuration." },
  { title: "Measurement", description: "Set the measurement rule without assigning a target." },
  { title: "Classification", description: "Select its department classification and frequency." },
  { title: "Review", description: "No employee or numerical target will be assigned." },
  { title: "Save or publish", description: "Create a draft or publish this reusable template." },
]

export function KpiTemplateWizard({ token, definitions, onDone, onCancel }: { token: string; definitions: KpiDefinition[]; onDone: () => void; onCancel: () => void }) {
  const [step, setStep] = React.useState(0), [form, setForm] = React.useState<KpiDefinitionForm>(templateInitial)
  const [sourceId, setSourceId] = React.useState("")
  const [classification, setClassification] = React.useState(""), [busy, setBusy] = React.useState(false), [error, setError] = React.useState("")
  const [saved, setSaved] = React.useState<KpiTemplate | null>(null)
  const savingRef = React.useRef(false)
  const [publish, setPublish] = React.useState(false)
  function update(key: keyof KpiDefinitionForm, value: string) { setForm((current) => ({ ...current, [key]: value })); setError("") }
  function next() {
    if (step === 0 && (!form.code.trim() || !form.name.trim() || !form.category.trim())) { setError("Enter the template code, name and category."); return }
    if (step === 1 && validateKpiDefinition(form)) { setError(validateKpiDefinition(form) ?? "Invalid measurement configuration."); return }
    setError(""); setStep((value) => value + 1)
  }
  async function submit() {
    if (savingRef.current || busy || saved) return
    const issue = validateKpiDefinition(form)
    if (issue) { setError(issue); return }
    savingRef.current = true; setBusy(true); setError("")
    try {
      const draft = await kpiApi.createTemplate(token, { ...form, code: form.code.trim().toUpperCase(), departmentClassification: classification.trim() })
      if (!publish) setSaved(draft)
      else { try { setSaved(await kpiApi.publishTemplate(token, draft.id)) } catch (cause) { setSaved(draft); setError(`Draft saved, but publication failed: ${cause instanceof Error ? cause.message : "Request failed"}`) } }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save template") }
    finally { savingRef.current = false; setBusy(false) }
  }
  if (saved) return <Saved text={`Template ${saved.code} ${saved.status === "published" ? "published" : "saved as draft"}.`} error={error} onDone={onDone} />
  return <div className="space-y-4"><KpiWizardProgress steps={templateSteps} step={step} />
    {step === 0 && <div className="grid gap-4 md:grid-cols-2"><div className="md:col-span-2"><Choice label="Start from a published KPI (optional)" value={sourceId} options={[["","Start empty"], ...definitions.filter((row) => row.status === "published" && row.currentVersion?.publishedAt).map((row) => [String(row.id), `${row.code} · ${row.currentVersion?.name ?? ""}`] as [string,string])]} onChange={(value) => { setSourceId(value); const source = definitions.find((row) => row.id === Number(value)); if (source?.currentVersion) { const version = source.currentVersion; setForm({ code: "", name: version.name, description: version.description ?? "", category: version.category, strategicObjective: version.strategicObjective ?? "", measurementType: version.measurementType, measurementUnit: version.measurementUnit ?? "", direction: version.direction, frequency: version.frequency }) } }} /></div><Field label="Template code" required><Input value={form.code} onChange={(_, data) => update("code", data.value.toUpperCase())} /></Field><Field label="Template name" required><Input value={form.name} onChange={(_, data) => setForm((current) => ({ ...current, name: data.value, code: !current.code || current.code === kpiIdentifierFromName(current.name) ? kpiIdentifierFromName(data.value) : current.code }))} /></Field><Field label="Category" required><Input value={form.category} onChange={(_, data) => update("category", data.value)} /></Field><Field label="Description"><Textarea value={form.description ?? ""} onChange={(_, data) => update("description", data.value)} /></Field></div>}
    {step === 1 && <Card className="grid gap-3 p-5 md:grid-cols-2"><Choice label="Measurement type" value={form.measurementType} options={[["numeric","Number"],["percentage","Percentage"],["currency","Currency"],["duration","Duration"],["binary","Binary"],["milestone","Milestone"],["qualitative","Qualitative"]]} onChange={(value) => setForm((current) => ({ ...current, measurementType: value, measurementUnit: value === "percentage" ? "%" : "", direction: ["binary","milestone","qualitative"].includes(value) ? "not_applicable" : "higher" }))} /><Field label="Measurement unit"><Input value={form.measurementUnit ?? ""} disabled={form.measurementType === "percentage"} onChange={(_, data) => update("measurementUnit", data.value)} /></Field>{!["binary","milestone","qualitative"].includes(form.measurementType) && <Choice label="Performance direction" value={form.direction} options={[["higher","Higher is better"],["lower","Lower is better"],["exact","Exact target"],["range","Acceptable range"]]} onChange={(value) => update("direction", value)} />}</Card>}
    {step === 2 && <Card className="grid gap-3 p-5 md:grid-cols-2"><Field label="Department classification"><Input value={classification} onChange={(_, data) => setClassification(data.value)} /></Field><Choice label="Reporting frequency" value={form.frequency} options={[["monthly","Monthly"],["quarterly","Quarterly"],["semiannual","Semiannual"],["annual","Annual"]]} onChange={(value) => update("frequency", value)} /><p className="text-sm md:col-span-2">This template does not contain scorecard entries or employee targets. Use Scorecard Templates for reusable multi-KPI structures.</p></Card>}
    {step >= 3 && <Card className="space-y-3 p-5"><Summary rows={[["Code",form.code],["Name",form.name],["Category",form.category],["Measurement",form.measurementType],["Unit",form.measurementUnit ?? ""],["Direction",form.direction],["Frequency",form.frequency],["Department",classification]]} />{step === 4 && <Choice label="Save action" value={publish ? "publish" : "draft"} options={[["draft","Save draft"],["publish","Save and publish"]]} onChange={(value) => setPublish(value === "publish")} />}</Card>}
    <KpiWizardControls step={step} steps={templateSteps} busy={busy} error={error} onBack={() => { setError(""); setStep((value) => value - 1) }} onNext={next} onCancel={onCancel} onFinish={() => void submit()} finishLabel={publish ? "Save and publish" : "Save draft"} confirmFinish={publish} />
  </div>
}

const periodSteps: KpiFlowStep[] = [
  { title: "Period information", description: "Choose a name and supported reporting frequency." },
  { title: "Date boundaries", description: "Set the dates and time zone used for this reporting period." },
  { title: "Review", description: "Confirm the range before creating a reporting period." },
]
export function KpiPeriodWizard({ token, onCreated, onDone, onCancel }: { token: string; onCreated: (period: KpiPeriod) => void; onDone: () => void; onCancel: () => void }) {
  const [step, setStep] = React.useState(0), [label, setLabel] = React.useState(""), [frequency, setFrequency] = React.useState("monthly")
  const [startDate, setStartDate] = React.useState(""), [endDate, setEndDate] = React.useState(""), [busy, setBusy] = React.useState(false), [error, setError] = React.useState("")
  const [timezone, setTimezone] = React.useState("Africa/Dar_es_Salaam")
  const savingRef = React.useRef(false)
  function next() { if (step === 0 && !label.trim()) { setError("Enter a period name."); return } if (step === 1) { if (!startDate || !endDate || endDate < startDate) { setError("Enter a valid start and end date."); return } try { new Intl.DateTimeFormat("en", { timeZone: timezone.trim() }) } catch { setError("Enter a valid IANA time zone, such as Africa/Dar_es_Salaam."); return } } setError(""); setStep((value) => value + 1) }
  async function submit() { if (savingRef.current || busy) return; savingRef.current = true; setBusy(true); setError(""); try { const period = await kpiApi.createPeriod(token, { label: label.trim(), frequency, startDate, endDate, timezone: timezone.trim() }); onCreated(period); onDone() } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save period") } finally { savingRef.current = false; setBusy(false) } }
  return <div className="space-y-5">
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-4">
        <div><h2 className="font-semibold">{periodSteps[step].title}</h2><p className="text-sm text-muted-foreground">{periodSteps[step].description}</p></div>
        <span className="shrink-0 text-sm text-muted-foreground">Step {step + 1} of {periodSteps.length}</span>
      </div>
      <ProgressBar value={(step + 1) / periodSteps.length} aria-label={`Step ${step + 1} of ${periodSteps.length}`} />
    </div>
    {step === 0 && <div className="grid gap-4 md:grid-cols-2">
      <Field label="Period name" required><Input value={label} onChange={(_, data) => setLabel(data.value)} /></Field>
      <Choice label="Frequency" value={frequency} options={[["monthly", "Monthly"], ["quarterly", "Quarterly"], ["semiannual", "Twice a year"], ["annual", "Yearly"]]} onChange={setFrequency} info="Frequency means how often results are reported: Monthly is every month; Quarterly is every 3 months; Twice a year is every 6 months; Yearly is once a year." />
    </div>}
    {step === 1 && <div className="grid gap-4 md:grid-cols-2"><Field label="Start date" required><DateInput value={startDate} onChange={(event) => setStartDate(event.target.value)} /></Field><Field label="End date" required><DateInput value={endDate} onChange={(event) => setEndDate(event.target.value)} /></Field><Field label="Time zone" required hint="Use an IANA time zone, such as Africa/Dar_es_Salaam."><Input value={timezone} list="kpi-timezones" onChange={(_, data) => setTimezone(data.value)} /></Field><datalist id="kpi-timezones"><option value="Africa/Dar_es_Salaam" /><option value="Africa/Nairobi" /><option value="Africa/Kampala" /><option value="UTC" /></datalist></div>}
    {step === 2 && <Summary rows={[["Name", label], ["Frequency", frequency.replace("semiannual", "twice a year").replace("annual", "yearly")], ["Start", startDate], ["End", endDate], ["Time zone", timezone]]} />}
    <KpiWizardControls step={step} steps={periodSteps} busy={busy} error={error} onBack={() => setStep((value) => value - 1)} onNext={next} onCancel={onCancel} onFinish={() => void submit()} finishLabel="Create period" confirmFinish />
  </div>
}

const assignmentSteps: KpiFlowStep[] = [
  { title: "Select subject", description: "Choose an existing employee or authorized organizational subject." },
  { title: "Select KPI", description: "Only published definitions can be assigned." },
  { title: "Reporting period", description: "The period must match the KPI reporting frequency." },
  { title: "Set target", description: "Choose the result expected for this assignment and reporting period." },
  { title: "Review assignment", description: "Check subject, KPI, period and target, then create the assignment." },
]
export function KpiAssignmentWizard({ token, definitions, periods, initialDefinitionId = "", initialPeriodId = "", companyInitiatives = false, onDone, onCancel }: { token: string; definitions: KpiDefinition[]; periods: KpiPeriod[]; initialDefinitionId?: string; initialPeriodId?: string; companyInitiatives?: boolean; onDone: () => void; onCancel: () => void }) {
  const [step, setStep] = React.useState(0), [subjectType, setSubjectType] = React.useState("employee"), [subjectId, setSubjectId] = React.useState("")
  const [subjectSearch, setSubjectSearch] = React.useState("")
  const [definitionSearch, setDefinitionSearch] = React.useState("")
  const [definitionId, setDefinitionId] = React.useState(initialDefinitionId), [periodId, setPeriodId] = React.useState(initialPeriodId), [target, setTarget] = React.useState("")
  const [rangeMin, setRangeMin] = React.useState(""), [rangeMax, setRangeMax] = React.useState("")
  const [managerId, setManagerId] = React.useState(""), [managerSearch, setManagerSearch] = React.useState(""), [managerOptions, setManagerOptions] = React.useState<AdminRecord[]>([]), [subjects, setSubjects] = React.useState<AdminRecord[]>([])
  const [busy, setBusy] = React.useState(false), [error, setError] = React.useState("")
  const savingRef = React.useRef(false)
  const selectedSubject = subjects.find((row) => String(row.id) === subjectId)
  const managerDepartmentId = subjectType === "department" && Number(subjectId) > 0 ? Number(subjectId) : subjectType === "employee" ? departmentIdForEmployee(selectedSubject) : undefined
  const orgSubjects: Array<[string, string]> = companyInitiatives ? [["company", "Company"], ["project", "Project"], ["objective", "Strategic objective"]] : []
  React.useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      const params = { limit: 100, search: subjectId ? "" : subjectSearch.trim() }
      const load = ["company", "project", "objective"].includes(subjectType)
        ? kpiApi.initiatives(token).then((rows) => rows.filter((row) => row.type === subjectType && `${row.name} ${row.code}`.toLowerCase().includes(params.search.toLowerCase())))
        : (subjectType === "department" ? listDepartments(token, params) : subjectType === "branch" ? listBranches(token, params) : listEmployees(token, params)).then(({ rows }) => rows)
      void load.then((rows) => { if (active) setSubjects(rows) }).catch(() => { if (active) setSubjects([]) })
    }, 200)
    return () => { active = false; clearTimeout(timer) }
  }, [token, subjectType, subjectSearch, subjectId])
  React.useEffect(() => { let active = true; const timer = setTimeout(() => { void listEmployees(token, { limit: 100, search: managerId ? "" : managerSearch.trim(), department_id: managerDepartmentId }).then((data) => { if (active) setManagerOptions(data.rows) }).catch(() => { if (active) setManagerOptions([]) }) }, 200); return () => { active = false; clearTimeout(timer) } }, [token, managerSearch, managerId, managerDepartmentId])
  const definition = definitions.find((row) => row.id === Number(definitionId))
  const matchingPeriods = periods.filter((row) => row.frequency === definition?.currentVersion?.frequency)
  const savedPeriodId = definition?.currentVersion?.preferredPeriodId
  const preferredPeriod = matchingPeriods.find((row) => row.id === savedPeriodId)
  React.useEffect(() => {
    if (preferredPeriod && !periodId) setPeriodId(String(preferredPeriod.id))
  }, [preferredPeriod, periodId])
  const measurement = definition?.currentVersion
  const unit = measurement?.measurementUnit?.trim() ?? ""
  const isRange = measurement?.direction === "range"
  const isNumeric = ["numeric", "percentage", "currency", "duration"].includes(measurement?.measurementType ?? "")
  const targetInput = isRange ? `${rangeMin},${rangeMax}` : target
  const targetSummary = isRange ? `${rangeMin || "—"}–${rangeMax || "—"}${unit ? ` ${unit}` : ""}` : measurement?.measurementType === "binary" ? target === "true" ? "Yes" : target === "false" ? "No" : "—" : `${target}${isNumeric && unit && target ? ` ${unit}` : ""}`
  const subjectName = selectedSubject ? subjectLabel(selectedSubject, subjectType) : "Selected subject"
  const periodName = periods.find((row) => row.id === Number(periodId))?.label ?? "Selected period"
  function next() {
    let issue = ""
    if (step === 0 && (!subjectId || !Number.isInteger(Number(subjectId)) || Number(subjectId) < 1)) issue = "Select an authorized subject."
    if (step === 1 && (!definition || definition.status !== "published" || !definition.currentVersion?.publishedAt)) issue = "Select a published KPI definition."
    if (step === 2 && !matchingPeriods.some((row) => row.id === Number(periodId))) issue = "Select a reporting period matching the KPI frequency."
    if (step === 3) {
      if (isRange && (!rangeMin.trim() || !rangeMax.trim())) issue = "Enter both the minimum and maximum target values."
      else try { targetFor(measurement?.measurementType ?? "", measurement?.direction ?? "", targetInput) } catch (cause) { issue = isRange ? "Enter a valid range with a minimum no greater than the maximum." : cause instanceof Error ? cause.message : "Enter a valid target." }
    }
    if (issue) { setError(issue); return } setError(""); setStep((value) => value === 1 && preferredPeriod && Number(periodId) === preferredPeriod.id ? 3 : value + 1)
  }
  async function submit() {
    if (savingRef.current || busy || !definition?.currentVersion) return
    savingRef.current = true; setBusy(true); setError("")
    try {
      const assignment = await kpiApi.createAssignment(token, { subjectType, subjectId: Number(subjectId), definitionId: definition.id, periodId: Number(periodId), managerEmployeeId: managerId ? Number(managerId) : undefined, target: targetFor(definition.currentVersion.measurementType, definition.currentVersion.direction, targetInput) })
      toast.success(`Assignment #${assignment.id} submitted for approval for ${assignment.definitionVersion?.name ?? definition.currentVersion.name}.`)
      onDone()
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not create assignment") }
    finally { savingRef.current = false; setBusy(false) }
  }
  return <div className="space-y-4"><KpiWizardProgress steps={assignmentSteps} step={step} compact />
    {step === 0 && <div className="grid gap-4 md:grid-cols-2"><Choice label="Subject type" value={subjectType} options={[["employee","Employee"],["department","Department"],["branch","Branch"],["manager_group","Manager reporting group"], ...orgSubjects]} onChange={(value) => { setSubjectType(value); setSubjectId(""); setSubjectSearch(""); setManagerId(""); setManagerSearch("") }} /><div className="md:col-span-2"><Field label="Authorized subject" hint="Search and select an existing subject. Results are limited to your permission scope."><div className="relative"><Combobox aria-label="Authorized subject" placeholder="Search by name" value={subjectSearch} selectedOptions={subjectId ? [subjectId] : []} onChange={(event) => { setSubjectSearch(event.target.value); setSubjectId(""); setManagerId(""); setManagerSearch("") }} onOptionSelect={(_, data) => { const selected = subjects.find((row) => String(row.id) === data.optionValue); if (selected) { setSubjectId(String(selected.id)); setSubjectSearch(subjectLabel(selected, subjectType)); setManagerId(""); setManagerSearch("") } }} className="!w-full">{subjects.map((row) => <Option key={String(row.id)} value={String(row.id)} text={subjectLabel(row, subjectType)}>{subjectLabel(row, subjectType)}</Option>)}</Combobox></div></Field></div><div className="md:col-span-2"><Field label="Responsible manager" hint={managerDepartmentId ? "Choose a manager from the selected employee’s department. Leave blank to use the employee’s reporting manager." : "Choose the manager who will oversee this assignment. Leave blank to use the employee’s reporting manager."}><div className="relative"><Combobox aria-label="Responsible manager" placeholder="Search by name" value={managerSearch} selectedOptions={managerId ? [managerId] : []} onChange={(event) => { setManagerSearch(event.target.value); setManagerId("") }} onOptionSelect={(_, data) => { const selected = managerOptions.find((row) => String(row.id) === data.optionValue); if (selected) { setManagerId(String(selected.id)); setManagerSearch(subjectLabel(selected, "employee")) } }} className="!w-full">{managerOptions.map((row) => <Option key={String(row.id)} value={String(row.id)} text={subjectLabel(row, "employee")}>{subjectLabel(row, "employee")}</Option>)}</Combobox></div>{managerDepartmentId && managerOptions.length === 0 && <p className="mt-1 text-sm text-muted-foreground">No manager is available in this department.</p>}</Field></div><p className="text-sm md:col-span-2">Can&apos;t find a subject? Ask HR to check that it is available to you.</p></div>}
    {step === 1 && <div className="max-w-2xl space-y-2 py-2"><Field label="Published KPI" hint="Search by KPI name or code, then select a definition." required><Combobox aria-label="Published KPI" placeholder="Search published KPIs" value={definitionSearch || (definition?.currentVersion?.name ?? "")} selectedOptions={definitionId ? [definitionId] : []} onChange={(event) => { setDefinitionSearch(event.target.value); setDefinitionId("") }} onOptionSelect={(_, data) => { const value = data.optionValue ?? ""; const selected = definitions.find((row) => row.id === Number(value)); setDefinitionId(value); setDefinitionSearch(""); setPeriodId(selected?.currentVersion?.preferredPeriodId ? String(selected.currentVersion.preferredPeriodId) : ""); setTarget(""); setRangeMin(""); setRangeMax("") }} positioning="below" mountNode={typeof document === "undefined" ? undefined : document.body} listbox={{ style: { maxHeight: 240, overflowY: "auto", zIndex: 100000 } }} className="w-full">{definitions.filter((row) => row.status === "published" && row.currentVersion?.publishedAt && (!definitionSearch || `${row.code} ${row.currentVersion.name}`.toLowerCase().includes(definitionSearch.toLowerCase()))).map((row) => <Option key={row.id} value={String(row.id)} text={`${row.currentVersion?.name ?? ""} · ${row.code}`}>{row.currentVersion?.name ?? row.code}<span className="ml-2 text-xs text-muted-foreground">{row.code}</span></Option>)}</Combobox></Field></div>}
    {step === 2 && <Card className="space-y-3 p-5"><Choice label="Reporting period" value={periodId} options={[["","Select a period"], ...matchingPeriods.map((row) => [String(row.id), row.label] as [string,string])]} onChange={setPeriodId} />{matchingPeriods.length === 0 && <MessageBar intent="info"><MessageBarBody>No matching period exists. Create a reporting period first.</MessageBarBody></MessageBar>}</Card>}
    {step === 3 && <section aria-labelledby="assignment-target-heading" className="space-y-5 border-y border-border py-5">
      <div className="flex items-start gap-3"><Target24Regular className="mt-0.5 shrink-0 text-primary" aria-hidden="true" /><div><h3 id="assignment-target-heading" className="text-lg font-semibold">What result should be achieved?</h3><p className="mt-1 text-sm text-muted-foreground">Set the goal for {subjectName} during {periodName}. <button type="button" className="text-primary underline" onClick={() => setStep(2)}>Change period</button></p></div></div>
      <dl className="grid gap-x-6 gap-y-3 border-y border-border py-4 text-sm sm:grid-cols-2"><div><dt className="text-muted-foreground">KPI</dt><dd className="mt-1 font-medium">{measurement?.name ?? "Selected KPI"}</dd></div><div><dt className="text-muted-foreground">Measured as</dt><dd className="mt-1 font-medium">{measurement?.measurementType === "percentage" ? "Percentage" : measurement?.measurementType === "numeric" ? "Number or count" : measurement?.measurementType === "currency" ? `Amount${unit ? ` in ${unit}` : ""}` : measurement?.measurementType === "duration" ? `Time${unit ? ` in ${unit}` : ""}` : measurement?.measurementType === "binary" ? "Yes or no" : "Descriptive result"}</dd></div></dl>
      {isRange ? <div className="grid gap-4 sm:grid-cols-2"><Field label={`Minimum acceptable${unit ? ` (${unit})` : ""}`} required><Input type="number" step="any" inputMode="decimal" value={rangeMin} placeholder="e.g. 80" onChange={(_, data) => { setRangeMin(data.value); setError("") }} /></Field><Field label={`Maximum acceptable${unit ? ` (${unit})` : ""}`} required><Input type="number" step="any" inputMode="decimal" value={rangeMax} placeholder="e.g. 100" onChange={(_, data) => { setRangeMax(data.value); setError("") }} /></Field><p className="text-sm text-muted-foreground sm:col-span-2">A result within this range meets the target.</p></div> : isNumeric ? <div className="max-w-sm"><Field label={`Expected result${unit ? ` (${unit})` : ""}`} required hint={measurement?.measurementType === "percentage" ? "Enter a percentage, for example 90 for 90%." : "Enter the number you expect to achieve in this period."}><Input type="number" step="any" inputMode="decimal" value={target} placeholder={measurement?.measurementType === "percentage" ? "e.g. 90" : "e.g. 20"} onChange={(_, data) => { setTarget(data.value); setError("") }} /></Field></div> : measurement?.measurementType === "binary" ? <div className="max-w-sm"><Choice label="Expected result" value={target} options={[["", "Select Yes or No"], ["true", "Yes"], ["false", "No"]]} onChange={(value) => { setTarget(value); setError("") }} /></div> : <div className="max-w-xl"><Field label="Expected outcome" required hint="Describe what completion looks like for this KPI."><Textarea value={target} rows={3} placeholder="Describe the expected result" onChange={(_, data) => { setTarget(data.value); setError("") }} /></Field></div>}
      <p className="flex items-start gap-2 border-t border-border pt-4 text-xs text-muted-foreground"><Info16Regular className="mt-0.5 shrink-0" aria-hidden="true" />You can revise this target later with a reason; previous values stay in the history.</p>
    </section>}
    {step === 4 && <Card className="space-y-3 p-5"><Summary rows={[["Subject",subjects.find((row) => String(row.id) === subjectId) ? subjectLabel(subjects.find((row) => String(row.id) === subjectId)!, subjectType) : subjectType],["KPI",definition?.currentVersion?.name ?? ""],["Period",periods.find((row) => row.id === Number(periodId))?.label ?? ""],["Target",targetSummary],["Manager",managerOptions.find((row) => String(row.id) === managerId) ? subjectLabel(managerOptions.find((row) => String(row.id) === managerId)!, "employee") : "Not specified"]]} /></Card>}
    <KpiWizardControls step={step} steps={assignmentSteps} busy={busy} error={error} onBack={() => setStep((value) => value === 3 && preferredPeriod && Number(periodId) === preferredPeriod.id ? 1 : value - 1)} onNext={next} onCancel={onCancel} onFinish={() => void submit()} finishLabel="Submit for approval" />
  </div>
}
