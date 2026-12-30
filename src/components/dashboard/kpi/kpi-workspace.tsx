"use client"
import { kpiIdentifierFromName, kpiNumericCodeFromName } from "./kpi-identifier"

import { Button, Dropdown, Option, Menu, MenuButton, MenuItem, MenuList, MenuPopover, MenuTrigger, Table, TableHeader, TableBody, TableRow, TableHeaderCell, TableCell } from "@fluentui/react-components";
import { Add20Regular, Archive16Regular, Archive20Regular, ArrowClockwise20Regular, CalendarLtr20Regular, CheckmarkCircle20Regular, Dismiss16Regular, Delete16Regular, DocumentAdd48Color, DocumentCopy20Regular, DocumentEdit20Regular, Edit16Regular, ErrorCircle48Color, Eye16Regular, Library20Color, Library20Regular, MoreHorizontal20Regular, PeopleTeam20Regular, PersonAdd16Regular, SearchSparkle48Color, Send16Regular, Target20Regular, TargetArrow20Regular } from "@fluentui/react-icons";
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { KpiFluentInput } from "./kpi-fluent-fields";
import * as React from "react"
import { KpiFluentButton } from "./kpi-fluent-button"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { KPI_PERMISSIONS, kpiCan } from "@/lib/kpi-permissions"
import { listBranches, listDepartments, listEmployees, type AdminRecord } from "@/lib/admin-api"
import { kpiApi, type KpiAssignment, type KpiDefinition, type KpiDefinitionForm, type KpiPeriod, type KpiProposal, type KpiTemplate } from "@/lib/kpi-api"
import { kpiEnabled, readKpiToken } from "@/lib/kpi-session"
import { FluentSearchBox } from "@/components/common/fluent-search-box"
import { FluentSelect as FluentDropdownSelect } from "@/components/ui/fluent-select"
import { KpiFeedback, KpiLoading, KpiPageHeader, KpiStatusBadge } from "./kpi-page-elements"
import { KpiCreationWizard } from "./kpi-creation-wizard"
import { kpiEmployeeLabel } from "./kpi-employee-label"
import { KpiDefinitionDetail } from "./kpi-definition-detail"
import { KpiDefinitionEditDialog } from "./kpi-definition-edit-dialog"
import { validateKpiDefinition } from "./kpi-definition-validation"
import { targetFor } from "./kpi-target-input"
import type { KpiEntryMode } from "./kpi-guided-flow"
import { KpiAssignmentWizard, KpiPeriodWizard, KpiTemplateWizard } from "./kpi-setup-wizards"
import { KpiWorkflowGuidancePanel } from "./kpi-workflow-guidance"
import { PageShell, PageShellBody } from "@/components/dashboard/page-shell"
import { AppDrawer } from "@/components/ui/app-drawer"
import type { KpiWorkflowGuidance } from "@/lib/kpi-workflow-api"
import overviewStyles from "./kpi-library-overview.module.css"
import { ReportingPeriodsWorkspace } from "./reporting-periods-workspace"
import { PositionKpiSuggestions } from "./position-kpi-suggestions"

const fields: KpiDefinitionForm = { code: "", name: "", description: "", category: "", strategicObjective: "", measurementType: "numeric", measurementUnit: "", direction: "higher", frequency: "monthly" }
const pageCopy: Record<string, { title: string; description: string }> = {
  library: { title: "KPI Library", description: "Define measures once, then publish a version before assigning it." },
  create: { title: "Create KPI", description: "Configure a reusable measure. Drafts can be edited before publication." },
  templates: { title: "KPI Templates", description: "Create reusable KPI setups to make new KPIs faster. Set targets when assigning a KPI." },
  periods: { title: "Reporting Periods", description: "Set the dates used by KPI assignments and scorecards." },
  assignments: { title: "KPI Assignments", description: "Assign published definitions to permitted employees or organizational subjects." },
  targets: { title: "Target Revisions", description: "Change an assigned target with a reason while keeping its revision history." },
}
const inputClass = "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
const buttonClass = "rounded-md bg-[var(--primary)] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"

function KpiLibraryOverview({ definitions, unavailable }: { definitions: KpiDefinition[]; unavailable: boolean }) {
  const total = definitions.length
  const published = definitions.filter((item) => item.status === "published" && !!item.currentVersion?.publishedAt).length
  const drafts = definitions.filter((item) => item.status !== "archived" && !item.currentVersion?.publishedAt).length
  const archived = definitions.filter((item) => item.status === "archived").length
  const percentage = (count: number) => total > 0 ? count / total * 100 : 0
  const percentLabel = (count: number) => `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(percentage(count))}%`
  const metrics = [
    { label: "Total KPIs", value: total, icon: <Library20Regular aria-hidden="true" />, share: null },
    { label: "Published", value: published, icon: <CheckmarkCircle20Regular aria-hidden="true" />, share: percentLabel(published) },
    { label: "Drafts", value: drafts, icon: <DocumentEdit20Regular aria-hidden="true" />, share: percentLabel(drafts) },
    { label: "Archived", value: archived, icon: <Archive20Regular aria-hidden="true" />, share: percentLabel(archived) },
  ]
  return <section aria-label="Library overview" className={`${overviewStyles.overview} border-b border-border pb-4 text-foreground`}>
    <dl className="grid grid-cols-2 gap-y-3 lg:grid-cols-4 lg:gap-y-0">
      {metrics.map((metric, index) => <div key={metric.label} className={`min-w-0 px-2 sm:px-4 ${index % 2 === 1 ? "border-l border-border" : ""} ${index === 2 ? "lg:border-l lg:border-border" : ""} ${index >= 2 ? "border-t border-border pt-3 lg:border-t-0 lg:pt-0" : ""}`}>
        <dt className={`${overviewStyles.metricLabel} flex items-center gap-2 font-medium text-muted-foreground`}><span className={`${overviewStyles.accentIcon} shrink-0`} aria-hidden="true">{metric.icon}</span>{metric.label}</dt>
        <dd className="mt-1 flex items-baseline gap-2 pl-7"><span className={`${overviewStyles.metricValue} font-semibold tabular-nums`}>{unavailable ? "—" : metric.value}</span>{metric.share !== null && <span className="text-xs tabular-nums text-muted-foreground">{unavailable ? "—" : metric.share}</span>}</dd>
      </div>)}
    </dl>
  </section>
}

function KpiLibraryEmptyState({ kind, canCreate, onCreate, onClear }: {
  kind: "empty" | "no-match" | "error"
  canCreate: boolean
  onCreate: () => void
  onClear: () => void
}) {
  const content = {
    empty: { icon: DocumentAdd48Color, title: "No KPI definitions yet", description: canCreate ? "Create a KPI draft to start building your library. Publish it when it is ready to assign." : "Published KPIs and drafts will appear here when they are available." },
    "no-match": { icon: SearchSparkle48Color, title: "No KPIs match your filters", description: "Try another name or code, or clear the filters to see the full library." },
    error: { icon: ErrorCircle48Color, title: "KPI definitions are unavailable", description: "The library could not be loaded. Refresh to try again." },
  }[kind]
  const EmptyIcon = content.icon
  return <div className="flex min-h-60 flex-col items-center justify-center px-5 py-8 text-center" role={kind === "error" ? "alert" : "status"}>
    <div className="relative h-16 w-20" aria-hidden="true">
      <EmptyIcon className="absolute left-0 top-0 size-14" />
      {kind !== "error" && <Library20Color className="absolute bottom-0 right-0 size-7" />}
    </div>
    <h3 className="mt-3 text-lg font-semibold text-foreground">{content.title}</h3>
    <p className="mt-1 max-w-md text-sm text-muted-foreground">{content.description}</p>
    {kind === "empty" && canCreate ? <Button type="button" appearance="primary" icon={<Add20Regular aria-hidden="true" />} onClick={onCreate} className="mt-4" data-hrms-button-tone="brand" style={{ backgroundColor: "var(--primary)", color: "var(--primary-foreground)" }}>Create KPI</Button> : null}
    {kind === "no-match" ? <Button type="button" appearance="secondary" icon={<Dismiss16Regular aria-hidden="true" />} onClick={onClear} className="mt-4">Clear filters</Button> : null}
  </div>
}

function errorMessage(error: unknown) { return error instanceof Error ? error.message : "Request failed" }
function targetText(target: Record<string, unknown> | undefined) { return target ? Object.entries(target).map(([key, value]) => `${key}: ${String(value)}`).join(" · ") : "—" }
function assignmentTargetText(assignment: KpiAssignment) {
  const target = assignment.currentTarget?.target
  if (!target) return "—"
  const unit = assignment.definitionVersion?.measurementUnit?.trim()
  const suffix = unit ? `${unit === "%" ? "" : " "}${unit}` : ""
  const display = (value: unknown) => typeof value === "boolean" ? value ? "Yes" : "No" : String(value)
  if (target.value !== undefined && target.value !== null) return `${display(target.value)}${suffix}`
  if (target.min !== undefined && target.max !== undefined) return `${display(target.min)}–${display(target.max)}${suffix}`
  if (typeof target.description === "string" && target.description.trim()) return target.description
  return targetText(target)
}
function assignmentSubjectParts(subject: string) {
  const match = subject.match(/^(.*) \(([^()]+@[^()]+)\)$/)
  return match ? { name: match[1], detail: match[2] } : { name: subject, detail: "" }
}
function targetInputValue(assignment: KpiAssignment) {
  const target = assignment.currentTarget?.target
  if (!target) return ""
  if (assignment.definitionVersion.direction === "range" && target.min !== undefined && target.max !== undefined) return `${target.min},${target.max}`
  if (target.value !== undefined) return String(target.value)
  return String(target.description ?? "")
}
function Field({ label, value, onChange, required = false, type = "text" }: { label: string; value: string; onChange: (value: string) => void; required?: boolean; type?: string }) {
  return <FormField label={label} required={required} className="w-full">
    {type === "date"
      ? <KpiFluentInput className={inputClass} value={value} type="date" required={required} onChange={(event) => onChange(event.target.value)} />
      : <Input className="w-full" aria-label={label} value={value} type={type === "number" ? "number" : "text"} required={required} onChange={(event) => onChange(event.target.value)} />}
  </FormField>
}
function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: string[] }) {
  return <FluentDropdownSelect
    label={label}
    value={value}
    onChange={onChange}
    options={options.map((option) => ({
      value: option,
      label: option.replaceAll("_", " ").replace(/^\w/, (letter) => letter.toUpperCase()),
    }))}
    size="medium"
  />
}
function assignmentSubjectLabel(row: AdminRecord, type: string) {
  const read = (...keys: string[]) => {
    for (const key of keys) {
      const value = row[key]
      if (typeof value === "string" && value.trim()) return value.trim()
    }
    return ""
  }
  if (type === "employee") {
    return kpiEmployeeLabel(row)
  }
  return read("name", "department_name", "departmentName", "branch_name", "branchName", "title")
}

function assignmentSubjectName(row: KpiAssignment, labels: Record<string, string>) {
  const embedded = row as KpiAssignment & { subjectName?: string; employeeName?: string; subject?: AdminRecord }
  const organizationalSubject = row.organizationSnapshot as { subjectName?: string } | undefined
  return embedded.subjectName || organizationalSubject?.subjectName || embedded.employeeName ||
    (embedded.subject ? assignmentSubjectLabel(embedded.subject, row.subjectType) : "") ||
    labels[`${row.subjectType}:${row.subjectId}`] || `${row.subjectType.replaceAll("_", " ")} #${row.subjectId}`
}

export function KpiWorkspace({ view = "library" }: { view?: string }) {
  const router = useRouter()
  const actor = useDashboardActor()
  const canDefine = kpiCan(actor.permissionLabels, KPI_PERMISSIONS.administer)
  const legacyCanAssign = kpiCan(actor.permissionLabels, KPI_PERMISSIONS.manage)
  const canCreateDefinition = legacyCanAssign || actor.permissionLabels.includes("kpi_definitions:create")
  const canAssign = legacyCanAssign || actor.permissionLabels.includes("kpi_assignments:create")
  const canUpdateAssignment = legacyCanAssign || actor.permissionLabels.includes("kpi_assignments:update")
  const hasLegacyManagementRole = kpiCan(actor.permissionLabels, KPI_PERMISSIONS.read)
  const canReadAssignments = hasLegacyManagementRole || actor.permissionLabels.includes("kpi_assignments:read")
  const canRead = hasLegacyManagementRole || actor.permissionLabels.includes("kpi_assignments:read") || canCreateDefinition
  const [definitions, setDefinitions] = React.useState<KpiDefinition[]>([])
  const [assignableDefinitions, setAssignableDefinitions] = React.useState<KpiDefinition[]>([])
  const [selectedDefinitionId, setSelectedDefinitionId] = React.useState<number | null>(null)
  const [selectedDefinitionTitle, setSelectedDefinitionTitle] = React.useState<{ id: number; name: string } | null>(null)
  const [editingDefinitionId, setEditingDefinitionId] = React.useState<number | null>(null)
  const [templates, setTemplates] = React.useState<KpiTemplate[]>([])
  const [periods, setPeriods] = React.useState<KpiPeriod[]>([])
  const [assignments, setAssignments] = React.useState<KpiAssignment[]>([])
  const [proposals, setProposals] = React.useState<(KpiProposal & { employeeName: string })[]>([])
  const [reviewProposal, setReviewProposal] = React.useState<(KpiProposal & { employeeName: string }) | null>(null)
  const [proposalReason, setProposalReason] = React.useState("")
  const [proposalTarget, setProposalTarget] = React.useState("")
  const [workflowGuidance, setWorkflowGuidance] = React.useState<KpiWorkflowGuidance | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")
  const [notice, setNotice] = React.useState("")
  const [search, setSearch] = React.useState("")
  const [statusFilter, setStatusFilter] = React.useState("all")
  const [categoryFilter, setCategoryFilter] = React.useState("")
  const [showTemplateForm, setShowTemplateForm] = React.useState(false)
  const [showPeriodForm, setShowPeriodForm] = React.useState(false)
  const [showAssignmentForm, setShowAssignmentForm] = React.useState(false)
  const [showTargetRevisionDialog, setShowTargetRevisionDialog] = React.useState(false)
  const [viewTemplateId, setViewTemplateId] = React.useState<number | null>(null)
  const [useTemplateId, setUseTemplateId] = React.useState<number | null>(null)
  const [newKpiCode, setNewKpiCode] = React.useState("")
  const [newTemplatePeriodId, setNewTemplatePeriodId] = React.useState("")
  const [creationMode, setCreationMode] = React.useState<"guided" | "manual">("guided")
  const [createDialogOpen, setCreateDialogOpen] = React.useState(false)
  const [setupMode, setSetupMode] = React.useState<KpiEntryMode>("choose")
  const [form, setForm] = React.useState<KpiDefinitionForm>(fields)
  const [editingId, setEditingId] = React.useState<number | null>(null)
  const [classification, setClassification] = React.useState("")
  const [assignmentPrefill, setAssignmentPrefill] = React.useState({ definitionId: "", periodId: "" })
  const [targetForm, setTargetForm] = React.useState({ assignmentId: "", target: "", reason: "" })
  const [assignmentSubjectNames, setAssignmentSubjectNames] = React.useState<Record<string, string>>({})
  const [assignmentSearch, setAssignmentSearch] = React.useState("")
  const [assignmentStatus, setAssignmentStatus] = React.useState("all")
  const [assignmentPeriod, setAssignmentPeriod] = React.useState("all")
  const token = readKpiToken()
  const load = React.useCallback(async (options?: { silent?: boolean }) => {
    if (!kpiEnabled || !canRead || !token) { setLoading(false); return }
    if (!options?.silent) setLoading(true)
    setError("")
    try {
      const definitions = await kpiApi.definitions(token)
      setDefinitions(definitions)
      const [templates, periods, assignments, assignable] = await Promise.all([
        canDefine ? kpiApi.templates(token) : Promise.resolve([]),
        kpiApi.periods(token),
        canReadAssignments && ["assignments", "targets"].includes(view) ? kpiApi.assignments(token) : Promise.resolve([]),
        canAssign ? kpiApi.definitions(token, "", "assignment") : Promise.resolve([]),
      ])
      setTemplates(templates); setPeriods(periods); setAssignments(assignments.filter((row) => !["pending_approval", "rejected"].includes(row.status))); setAssignableDefinitions(assignable)
      if (view === "assignments" && canAssign) {
        try { setProposals(await kpiApi.proposals(token)) }
        catch { setProposals([]) }
      }
    } catch (err) {
      if (!(err instanceof Error && err.name === "AbortError")) setError(errorMessage(err))
    } finally { if (!options?.silent) setLoading(false) }
  }, [canRead, canDefine, canReadAssignments, canAssign, token, view, setError, setAssignments, setDefinitions, setTemplates, setPeriods, setLoading])
  React.useEffect(() => { void load() }, [load])
  React.useEffect(() => {
    if (view !== "assignments") return
    const params = new URLSearchParams(window.location.search)
    const definitionId = Number(params.get("definition"))
    if (Number.isInteger(definitionId) && definitionId > 0) {
      const periodId = Number(params.get("period"))
      setAssignmentPrefill({ definitionId: String(definitionId), periodId: Number.isInteger(periodId) && periodId > 0 ? String(periodId) : "" })
      setShowAssignmentForm(true)
    }
  }, [view])
  React.useEffect(() => {
    if (view !== "targets") return
    const assignmentId = Number(new URLSearchParams(window.location.search).get("assignment"))
    if (Number.isInteger(assignmentId) && assignmentId > 0) {
      setTargetForm((current) => ({ ...current, assignmentId: String(assignmentId) }))
    }
  }, [view])
  React.useEffect(() => {
    if (!canRead || !token || !["assignments", "targets"].includes(view)) return
    let active = true
    void Promise.allSettled([listEmployees(token, { limit: 100 }), listDepartments(token, { limit: 100 }), listBranches(token, { limit: 100 })]).then((results) => {
      if (!active) return
      const labels: Record<string, string> = {}
      for (const [index, result] of results.entries()) {
        if (result.status !== "fulfilled") continue
        const type = index === 0 ? "employee" : index === 1 ? "department" : "branch"
        for (const row of result.value.rows) {
          const id = Number(row.id ?? row.employee_id ?? row.department_id ?? row.branch_id)
          if (!Number.isInteger(id)) continue
          labels[`${type}:${id}`] = assignmentSubjectLabel(row, type) || `${type === "employee" ? "Employee" : type === "department" ? "Department" : "Branch"} #${id}`
        }
      }
      setAssignmentSubjectNames(labels)
    })
    return () => { active = false }
  }, [canRead, token, view])
  React.useEffect(() => {
    if (view !== "create" || !canCreateDefinition || !token) return
    const params = new URLSearchParams(window.location.search)
    const id = Number(params.get("edit"))
    if (params.get("mode") === "guided") setCreationMode("guided")
    if (params.get("mode") === "manual" || (Number.isInteger(id) && id > 0)) setCreationMode("manual")
    if (!Number.isInteger(id) || id <= 0) return
    void kpiApi.definition(token, id).then((definition) => {
      const draft = definition.versions?.[0]
      if (!draft || draft.publishedAt) throw new Error("This KPI has no editable draft")
      setEditingId(id)
      setForm({ code: definition.code, name: draft.name, description: draft.description ?? "", category: draft.category, strategicObjective: draft.strategicObjective ?? "", measurementType: draft.measurementType, measurementUnit: draft.measurementUnit ?? "", direction: draft.direction, frequency: draft.frequency, preferredPeriodId: draft.preferredPeriodId ?? undefined })
    }).catch((err: unknown) => setError(errorMessage(err)))
  }, [view, canCreateDefinition, canDefine, token])
  async function action(task: () => Promise<unknown>, success: string) {
    setBusy(true); setError(""); setNotice("")
    try { await task(); setNotice(success); await load({ silent: true }); window.dispatchEvent(new Event("hrms:refresh-page-data")); return true } catch (err) { setError(errorMessage(err)); return false } finally { setBusy(false) }
  }
  async function createKpiFromTemplate(publish: boolean) {
    const template = templates.find((row) => row.id === useTemplateId)
    if (!template || !newKpiCode.trim()) { setError("Enter a new KPI identifier before continuing."); return }
    if (publish && !newTemplatePeriodId) { setError("Choose a reporting period before publishing."); return }
    const saved = await action(async () => {
      const draft = await kpiApi.createFromTemplate(token, template.id, newKpiCode.trim(), newTemplatePeriodId ? Number(newTemplatePeriodId) : undefined)
      return publish ? kpiApi.publishDefinition(token, draft.id) : draft
    }, publish ? "KPI created and published. It is ready to be assigned." : "KPI saved as a draft. You can review and publish it later.")
    if (saved) { setUseTemplateId(null); setNewKpiCode(""); setNewTemplatePeriodId("") }
  }
  function setField<K extends keyof KpiDefinitionForm>(key: K, value: KpiDefinitionForm[K]) { setForm((current) => ({ ...current, [key]: value })) }
  const filteredDefinitions = definitions.filter((row) =>
    (statusFilter === "all" || row.status === statusFilter || (statusFilter === "draft" && row.status !== "archived" && (!!row.draftVersion || !row.currentVersion?.publishedAt))) &&
    (!categoryFilter || ((row.currentVersion?.category ?? row.draftVersion?.category ?? "").trim() || "Uncategorized").toLocaleLowerCase() === categoryFilter.toLocaleLowerCase()) &&
    `${row.code} ${row.currentVersion?.name ?? ""} ${row.currentVersion?.category ?? ""} ${row.draftVersion?.name ?? ""} ${row.draftVersion?.category ?? ""}`.toLowerCase().includes(search.toLowerCase()))
  const selectedDefinition = definitions.find((row) => row.id === selectedDefinitionId)
  const selectedDefinitionName = selectedDefinitionTitle?.id === selectedDefinitionId
    ? selectedDefinitionTitle.name
    : selectedDefinition?.draftVersion?.name ?? selectedDefinition?.currentVersion?.name ?? "KPI"
  const filteredTemplates = templates.filter((row) => `${row.code} ${row.name}`.toLowerCase().includes(search.toLowerCase()))
  const assignmentSearchTerm = assignmentSearch.trim().toLocaleLowerCase()
  const filteredAssignments = assignments.filter((row) =>
    (assignmentStatus === "all" || row.status === assignmentStatus) &&
    (assignmentPeriod === "all" || String(row.periodId) === assignmentPeriod) &&
    (!assignmentSearchTerm || `${row.definitionVersion?.name ?? ""} ${assignmentSubjectName(row, assignmentSubjectNames)} ${row.period?.label ?? ""} ${row.creatorName ?? ""}`.toLocaleLowerCase().includes(assignmentSearchTerm)))
  const assignmentPeriods = [...new Map(assignments.filter((row) => row.period).map((row) => [row.periodId, row.period])).values()]
  const selectedAssignment = assignments.find((row) => row.id === Number(targetForm.assignmentId))
  const targetPrefillId = React.useRef<number | null>(null)
  const targetHistoryRequestIds = React.useRef(new Set<number>())
  const targetRevisionDialogOpen = view === "targets" || (view === "assignments" && showTargetRevisionDialog)
  React.useEffect(() => {
    if (!targetRevisionDialogOpen || !selectedAssignment) return
    if (targetPrefillId.current !== selectedAssignment.id) {
      targetPrefillId.current = selectedAssignment.id
      setTargetForm((current) => ({ ...current, target: targetInputValue(selectedAssignment) }))
    }
    if (selectedAssignment.targetHistory !== undefined || targetHistoryRequestIds.current.has(selectedAssignment.id)) return
    const assignmentId = selectedAssignment.id
    targetHistoryRequestIds.current.add(assignmentId)
    void kpiApi.assignment(token, assignmentId).then((detail) => {
      setAssignments((rows) => rows.map((row) => row.id === detail.id ? detail : row))
    }).catch((err: unknown) => {
      targetHistoryRequestIds.current.delete(assignmentId)
      setError(errorMessage(err))
    })
  }, [targetRevisionDialogOpen, selectedAssignment, token])
  const canReviseTarget = legacyCanAssign || actor.permissionLabels.includes("kpi_targets:revise")
  const blockedAssignment = workflowGuidance?.actions.find((item) => item.id === "create-assignment" && item.blocked)
  if (!kpiEnabled) return <p className="p-6 text-sm">KPI Phase 1A is disabled in this environment.</p>
  if (!actor.ready) return <p className="p-6 text-sm">Checking access…</p>
  if (view === "create" && !canCreateDefinition) return <p className="p-6 text-sm" role="alert">KPI creation is not assigned to your role in the active company. Ask your administrator for access.</p>
  if (!canRead) return <p className="p-6 text-sm" role="alert">You do not have KPI management access.</p>
  const page = pageCopy[view] ?? pageCopy.library
  const isDefinitionForm = view === "create" || view === "library"
  const openCreateDialog = () => { setForm(fields); setEditingId(null); setCreationMode("guided"); setError(""); setCreateDialogOpen(true) }
  const manualForm = <form aria-label={isDefinitionForm ? "Create KPI definition" : "Create KPI template"} className={`grid gap-x-6 gap-y-5 rounded-xl border border-border bg-card p-5 shadow-sm sm:p-6 md:grid-cols-2 ${isDefinitionForm ? "max-w-5xl" : ""}`} onSubmit={(event) => { event.preventDefault(); const problem = validateKpiDefinition(form); if (problem) { setError(problem); return } void action(() => isDefinitionForm ? editingId ? kpiApi.updateDefinition(token, editingId, form) : kpiApi.createDefinition(token, form) : editingId ? kpiApi.updateTemplate(token, editingId, { ...form, departmentClassification: classification }) : kpiApi.createTemplate(token, { ...form, departmentClassification: classification }), isDefinitionForm ? "KPI definition saved" : "Template saved").then((saved) => { if (saved && isDefinitionForm && view === "library") setCreateDialogOpen(false) }) }}>
      <Field label={isDefinitionForm ? "KPI code" : "Identifier"} value={form.code} onChange={(v) => setField("code", isDefinitionForm && !editingId ? v.replace(/\D/g, "").slice(0, 5) : v)} required /><Field label="Name" value={form.name} onChange={(v) => setForm((current) => ({ ...current, name: v, code: !current.code || current.code === (isDefinitionForm ? kpiNumericCodeFromName(current.name) : kpiIdentifierFromName(current.name)) ? (isDefinitionForm ? kpiNumericCodeFromName(v) : kpiIdentifierFromName(v)) : current.code }))} required />
      <Field label="Description" value={form.description ?? ""} onChange={(v) => setField("description", v)} /><Field label="Category" value={form.category} onChange={(v) => setField("category", v)} required />
      <Field label="Strategic objective" value={form.strategicObjective ?? ""} onChange={(v) => setField("strategicObjective", v)} />
      {!isDefinitionForm && <Field label="Department classification" value={classification} onChange={setClassification} />}
      <Select label="Measurement type" value={form.measurementType} onChange={(v) => setForm((current) => ({ ...current, measurementType: v, direction: ["binary", "milestone", "qualitative"].includes(v) ? "not_applicable" : "higher", measurementUnit: v === "percentage" ? "%" : "" }))} options={["numeric", "percentage", "currency", "duration", "binary", "milestone", "qualitative"]} />
      <Field label="Unit (ISO currency / duration unit when applicable)" value={form.measurementUnit ?? ""} onChange={(v) => setField("measurementUnit", v)} />
      <Select label="Direction" value={form.direction} onChange={(v) => setField("direction", v)} options={["higher", "lower", "exact", "range", "not_applicable"]} />
      <Select label="Frequency" value={form.frequency} onChange={(v) => setForm((current) => ({ ...current, frequency: v, preferredPeriodId: undefined }))} options={["monthly", "quarterly", "semiannual", "annual"]} />
      {isDefinitionForm && <label className="space-y-1 text-sm"><span className="font-medium">Reporting period</span><Dropdown aria-label="Reporting period" className="w-full" value={periods.find((period) => period.id === form.preferredPeriodId)?.label ?? "Choose later"} selectedOptions={[form.preferredPeriodId ? String(form.preferredPeriodId) : ""]} onOptionSelect={(_, data) => setField("preferredPeriodId", data.optionValue ? Number(data.optionValue) : undefined)}><Option value="">Choose later</Option>{periods.filter((period) => period.frequency === form.frequency).map((period) => <Option key={period.id} value={String(period.id)}>{period.label}</Option>)}</Dropdown></label>}
      {isDefinitionForm && <Field label="Owner employee ID (optional)" type="number" value={form.ownerEmployeeId?.toString() ?? ""} onChange={(v) => setField("ownerEmployeeId", v ? Number(v) : undefined)} />}
      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-5 md:col-span-2"><KpiFluentButton className={buttonClass} disabled={busy}>{busy ? "Saving…" : editingId ? "Save draft" : isDefinitionForm ? "Create draft KPI" : "Create draft template"}</KpiFluentButton>{editingId && <KpiFluentButton type="button" className="text-sm underline" onClick={() => { setEditingId(null); setForm(fields) }}>Cancel edit</KpiFluentButton>}</div>
    </form>
  const definitionActions = (row: KpiDefinition) => <Menu><MenuTrigger disableButtonEnhancement><MenuButton appearance="subtle" size="small" icon={<MoreHorizontal20Regular aria-hidden="true" />} aria-label={`Actions for ${row.code}`} /></MenuTrigger><MenuPopover><MenuList><MenuItem icon={<Eye16Regular aria-hidden="true" />} onClick={() => setSelectedDefinitionId(row.id)}>View & history</MenuItem>{canCreateDefinition && row.status !== "archived" && (!!row.draftVersion || !row.currentVersion?.publishedAt) && <><MenuItem icon={<Edit16Regular aria-hidden="true" />} onClick={() => setEditingDefinitionId(row.id)}>Edit draft</MenuItem>{(row.draftVersion ?? row.currentVersion)?.preferredPeriodId && <MenuItem icon={<Send16Regular aria-hidden="true" />} disabled={busy} onClick={() => void action(() => kpiApi.publishDefinition(token, row.id), "KPI published. You can now assign it.")}>Publish</MenuItem>}</>}{canDefine && row.status === "published" && <MenuItem icon={<Archive16Regular aria-hidden="true" />} disabled={busy} onClick={() => { void fluentConfirm(`Archive ${row.code}? Existing assignments and history will remain.`).then((confirmed) => { if (confirmed) void action(() => kpiApi.archiveDefinition(token, row.id), "KPI archived") }) }}>Archive</MenuItem>}{canAssign && row.status === "published" && !!row.currentVersion?.publishedAt && <MenuItem icon={<PersonAdd16Regular aria-hidden="true" />} onClick={() => router.push(`/dashboard/kpi/assignments?definition=${row.id}`)}>Assign</MenuItem>}{canCreateDefinition && row.status !== "archived" && <MenuItem icon={<Delete16Regular aria-hidden="true" />} disabled={busy} onClick={() => { void fluentConfirm(`Delete ${row.code}? This is only possible when it has never been assigned or used by a scorecard template.`).then((confirmed) => { if (confirmed) void action(() => kpiApi.deleteUnassignedDefinition(token, row.id), "Unassigned KPI deleted") }) }}>Delete unassigned KPI</MenuItem>}</MenuList></MenuPopover></Menu>
  const pageIcon = ({ library: Library20Regular, create: Library20Regular, templates: DocumentCopy20Regular, periods: CalendarLtr20Regular, assignments: PeopleTeam20Regular, targets: TargetArrow20Regular } as Record<string, typeof Library20Regular>)[view] ?? Target20Regular
  return <PageShell surface="plain" spacing={view === "library" ? "tight" : "default"}>
    {view === "library"
      ? <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Library20Regular aria-hidden="true" className="size-6 shrink-0 text-primary" />
            <div className="min-w-0">
              <h1 className="text-xl font-semibold tracking-tight text-foreground">KPI Library</h1>
              <p className="text-sm text-muted-foreground">{page.description}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" appearance="secondary" icon={<ArrowClockwise20Regular aria-hidden="true" />} aria-label="Refresh KPI Library" disabled={loading || busy} onClick={() => void load({ silent: true })}>Refresh</Button>
            {canCreateDefinition && <Button type="button" appearance="primary" icon={<Add20Regular aria-hidden="true" />} onClick={openCreateDialog} data-hrms-button-tone="brand" style={{ backgroundColor: "var(--primary)", color: "var(--primary-foreground)" }}>Create KPI</Button>}
          </div>
        </header>
      : <KpiPageHeader title={page.title} description={page.description} icon={pageIcon} actions={<>
        {view === "templates" && canDefine && <KpiFluentButton type="button" className={buttonClass} onClick={() => { if (showTemplateForm) { setShowTemplateForm(false); setSetupMode("choose"); return } setEditingId(null); setForm(fields); setSetupMode("guided"); setShowTemplateForm(true) }}>{showTemplateForm ? "Close form" : "Create template"}</KpiFluentButton>}
        {view === "periods" && canDefine && <KpiFluentButton type="button" className={buttonClass} onClick={() => setShowPeriodForm((value) => !value)}>{showPeriodForm ? "Close form" : "Create period"}</KpiFluentButton>}
        {view === "assignments" && canAssign && <Button type="button" appearance="primary" icon={<Add20Regular aria-hidden="true" />} disabled={!!blockedAssignment} title={blockedAssignment?.reason} onClick={() => setShowAssignmentForm(true)} data-hrms-button-tone="brand" style={{ backgroundColor: "var(--primary)", color: "var(--primary-foreground)" }}>Assign a KPI</Button>}
        {view === "assignments" && canReviseTarget && <Button type="button" icon={<TargetArrow20Regular aria-hidden="true" />} onClick={() => { setTargetForm({ assignmentId: "", target: "", reason: "" }); setShowTargetRevisionDialog(true) }} appearance="secondary">Revise a target</Button>}
        {view === "targets" && <Button as="a" href="/dashboard/kpi/assignments" appearance="secondary">View assignments</Button>}
        {view !== "library" && view !== "templates" && view !== "assignments" && <Button as="a" href="/dashboard/kpi" appearance="secondary">KPI Library</Button>}
    </>} />}
    <PageShellBody><div className="flex min-w-0 flex-col gap-4">
    {view === "assignments" && <KpiWorkflowGuidancePanel guidanceOnly onGuidance={setWorkflowGuidance} />}
    {view === "assignments" && blockedAssignment && assignments.length > 0 && <KpiFeedback intent="warning">{blockedAssignment.reason} Responsible: {blockedAssignment.owner}.</KpiFeedback>}
    {error && <KpiFeedback intent="error">{error}</KpiFeedback>}
    {notice && <KpiFeedback intent="success">{notice}</KpiFeedback>}
    {loading && view !== "periods" && view !== "library" ? <KpiLoading label="Loading KPI data…" /> : null}
    {view === "create" && canCreateDefinition && !editingId && creationMode === "guided" && <KpiCreationWizard token={token} periods={periods} onCancel={() => router.push("/dashboard/kpi")} />}
    {view === "templates" && canDefine && <AppDrawer open={showTemplateForm && !editingId && setupMode === "guided"} onOpenChange={(open) => { if (!open) { setShowTemplateForm(false); setSetupMode("choose") } }} busy={busy} size="lg" icon={<DocumentCopy20Regular />} title="Create KPI template" description="Save a reusable KPI setup. Set targets when you assign it."><div className="flex min-w-0 flex-col gap-4">{error && <KpiFeedback intent="error">{error}</KpiFeedback>}<KpiTemplateWizard token={token} definitions={definitions} onCancel={() => { setShowTemplateForm(false); setSetupMode("choose") }} onDone={() => { setShowTemplateForm(false); setSetupMode("choose"); void load() }} /></div></AppDrawer>}
    {view === "periods" && canDefine && <AppDrawer open={showPeriodForm} onOpenChange={(open) => { if (!open) setShowPeriodForm(false) }} busy={busy} size="lg" icon={<CalendarLtr20Regular />} title="Create reporting period" description="Set the dates used by KPI assignments and scorecards."><div className="flex min-w-0 flex-col gap-4">{error && <KpiFeedback intent="error">{error}</KpiFeedback>}<KpiPeriodWizard token={token} onCreated={(period) => setPeriods((rows) => [period, ...rows.filter((row) => row.id !== period.id)].sort((a, b) => b.startDate.localeCompare(a.startDate)))} onCancel={() => setShowPeriodForm(false)} onDone={() => setShowPeriodForm(false)} /></div></AppDrawer>}
    {(view === "assignments" || (view === "library" && showAssignmentForm)) && canAssign && !blockedAssignment && <AppDrawer open={showAssignmentForm} onOpenChange={(open) => { if (!open) setShowAssignmentForm(false) }} busy={busy} size="lg" icon={<PersonAdd16Regular />} title="Assign a KPI" description="Choose the KPI, who it applies to, the reporting period and the target."><div className="flex min-w-0 flex-col gap-4">{error && <KpiFeedback intent="error">{error}</KpiFeedback>}<KpiAssignmentWizard token={token} companyInitiatives={canDefine} definitions={assignableDefinitions} periods={periods} initialDefinitionId={assignmentPrefill.definitionId} initialPeriodId={assignmentPrefill.periodId} onCancel={() => setShowAssignmentForm(false)} onDone={() => { setShowAssignmentForm(false); void load({ silent: view === "library" }); window.dispatchEvent(new Event("hrms:refresh-page-data")) }} /></div></AppDrawer>}
    {view === "library" && canCreateDefinition && <AppDrawer open={createDialogOpen} onOpenChange={setCreateDialogOpen} size="lg" icon={<Add20Regular />} title="Create KPI" description="Configure a reusable measure. Drafts can be edited before publication."><div className="flex min-w-0 flex-col gap-4">{error && <KpiFeedback intent="error">{error}</KpiFeedback>}{notice && <KpiFeedback intent="success">{notice}</KpiFeedback>}<KpiCreationWizard token={token} periods={periods} onCancel={() => setCreateDialogOpen(false)} onCreated={(definition) => { const currentVersion = definition.currentVersion ?? definition.versions?.find((version) => !!version.publishedAt) ?? definition.versions?.[0] ?? null; const updatedDefinition = { ...definition, currentVersion, draftVersion: definition.draftVersion ?? definition.versions?.find((version) => !version.publishedAt) ?? null }; setDefinitions((rows) => [updatedDefinition, ...rows.filter((row) => row.id !== definition.id)]); if (definition.status === "published") setAssignableDefinitions((rows) => [updatedDefinition, ...rows.filter((row) => row.id !== definition.id)]); setCreateDialogOpen(false); setNotice(definition.status === "published" ? "KPI published and ready to assign." : "KPI draft saved."); void load({ silent: true }) }} /></div></AppDrawer>}
    <AppDrawer open={selectedDefinitionId !== null} onOpenChange={(open) => { if (!open) { setSelectedDefinitionId(null); void load({ silent: true }) } }} size="lg" icon={<Library20Regular />} title={selectedDefinitionName} footer={<Button appearance="secondary" icon={<Dismiss16Regular aria-hidden="true" />} onClick={() => { setSelectedDefinitionId(null); void load({ silent: true }) }}>Close</Button>}>
      {selectedDefinitionId !== null && <KpiDefinitionDetail key={selectedDefinitionId} id={selectedDefinitionId} embedded onTitleChange={(name) => setSelectedDefinitionTitle({ id: selectedDefinitionId, name })} onAssign={canAssign ? (definitionId) => { const selected = definitions.find((row) => row.id === definitionId); setAssignmentPrefill({ definitionId: String(definitionId), periodId: selected?.currentVersion?.preferredPeriodId ? String(selected.currentVersion.preferredPeriodId) : "" }); setSelectedDefinitionId(null); setShowAssignmentForm(true) } : undefined} />}
    </AppDrawer>
    <KpiDefinitionEditDialog definitionId={editingDefinitionId} onClose={() => setEditingDefinitionId(null)} onSaved={() => { setEditingDefinitionId(null); void load({ silent: true }) }} />
    {view === "library" && <>
      <KpiLibraryOverview definitions={definitions} unavailable={loading || (!!error && definitions.length === 0)} />
      <section className="overflow-hidden rounded-xl border border-border bg-card" aria-label="KPI definitions">
        <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-foreground">Definitions</h2>
            {!loading && !error && <p className="text-xs tabular-nums text-muted-foreground" aria-live="polite">{filteredDefinitions.length} of {definitions.length} shown</p>}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
            <FluentSearchBox size="medium" aria-label="Search KPI definitions" placeholder="Search KPIs" value={search} onChange={(_, data) => setSearch(data.value)} className="min-w-0 w-full sm:!w-64" />
            <Dropdown aria-label="Filter KPI status" value={{ all: "All statuses", draft: "Draft", published: "Published", archived: "Archived" }[statusFilter]} selectedOptions={[statusFilter]} onOptionSelect={(_, data) => setStatusFilter(data.optionValue ?? "all")} className="w-full sm:!w-40"><Option value="all">All statuses</Option><Option value="draft">Draft</Option><Option value="published">Published</Option><Option value="archived">Archived</Option></Dropdown>
            {categoryFilter && <Button appearance="subtle" size="small" icon={<Dismiss16Regular />} onClick={() => setCategoryFilter("")}>Category: {categoryFilter}</Button>}
          </div>
        </div>
        {loading ? <KpiLoading label="Loading KPI definitions…" /> : error && definitions.length === 0 ? <KpiLibraryEmptyState kind="error" canCreate={canCreateDefinition} onCreate={openCreateDialog} onClear={() => { setSearch(""); setStatusFilter("all"); setCategoryFilter("") }} /> : filteredDefinitions.length === 0 ? <KpiLibraryEmptyState kind={definitions.length === 0 && !search.trim() && statusFilter === "all" && !categoryFilter ? "empty" : "no-match"} canCreate={canCreateDefinition} onCreate={openCreateDialog} onClear={() => { setSearch(""); setStatusFilter("all"); setCategoryFilter("") }} /> : <>
          <div className="hidden overflow-x-auto md:block">
            <Table aria-label="KPI definitions" size="medium" className="min-w-[760px] w-full text-left text-sm" style={{ tableLayout: "fixed" }}>
              <colgroup><col style={{ width: "36%" }} /><col style={{ width: "20%" }} /><col style={{ width: "10%" }} /><col style={{ width: "22%" }} /><col style={{ width: "12%" }} /></colgroup>
              <TableHeader><TableRow className="bg-muted/35">
                <TableHeaderCell className="px-5 py-3">KPI</TableHeaderCell>
                <TableHeaderCell className="px-4 py-3">Measurement</TableHeaderCell>
                <TableHeaderCell className="px-4 py-3">Version</TableHeaderCell>
                <TableHeaderCell className="px-4 py-3">Status</TableHeaderCell>
                <TableHeaderCell className="px-4 py-3 text-center">Actions</TableHeaderCell>
              </TableRow></TableHeader>
              <TableBody>{filteredDefinitions.map((row) => {
                const version = row.currentVersion ?? row.draftVersion
                const category = version?.category?.trim() || "Uncategorized"
                return <TableRow key={row.id} className="cursor-pointer border-t border-border/70 hover:bg-primary/5 focus-within:bg-primary/5" onClick={(event) => {
                  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                  if (event.target instanceof Element && event.target.closest("a, button, [role='button'], [role='menuitem']")) return
                  setSelectedDefinitionId(row.id)
                }}>
                  <TableCell className="min-w-0 px-5 py-3 align-middle">
                    <div className="flex min-w-0 items-center gap-3">
                      <Library20Color aria-hidden="true" className="size-5 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <button type="button" onClick={() => setSelectedDefinitionId(row.id)} className="block max-w-full truncate text-left font-semibold text-foreground hover:text-primary hover:underline focus-visible:underline" title={version?.name ?? "Unnamed KPI"}>{version?.name ?? "Unnamed KPI"}</button>
                        <div className="mt-1 flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
                          <span className="min-w-0 max-w-[65%] truncate font-mono" title={row.code}>{row.code}</span>
                          <span aria-hidden="true">·</span>
                          <button type="button" className="min-w-0 truncate text-primary hover:underline focus-visible:underline" onClick={(event) => { event.stopPropagation(); setCategoryFilter(category) }} aria-label={`Filter KPIs by category ${category}`} title={category}>{category}</button>
                        </div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="px-4 py-3 align-middle capitalize text-muted-foreground">{version?.measurementType?.replaceAll("_", " ") ?? "—"}{version?.measurementUnit ? ` · ${version.measurementUnit}` : ""}</TableCell>
                  <TableCell className="whitespace-nowrap px-4 py-3 align-middle text-muted-foreground">{version?.version ? `v${version.version}` : "—"}</TableCell>
                  <TableCell className="whitespace-nowrap px-4 py-3 align-middle"><KpiStatusBadge status={row.status === "published" && (!!row.draftVersion || !row.currentVersion?.publishedAt) ? "draft_revision" : row.status} /></TableCell>
                  <TableCell className="px-4 py-3 align-middle text-center">{definitionActions(row)}</TableCell>
                </TableRow>
              })}</TableBody>
            </Table>
          </div>
          <div className="md:hidden">{filteredDefinitions.map((row) => {
            const version = row.currentVersion ?? row.draftVersion
            const category = version?.category?.trim() || "Uncategorized"
            return <div key={row.id} className="border-t border-border px-4 py-3 first:border-t-0">
              <div className="flex min-w-0 items-start gap-3">
                <Library20Color aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <button type="button" onClick={() => setSelectedDefinitionId(row.id)} className="block w-full break-words text-left text-sm font-semibold text-foreground hover:text-primary hover:underline">{version?.name ?? "Unnamed KPI"}</button>
                  <p className="mt-1 truncate font-mono text-xs text-muted-foreground" title={row.code}>{row.code}</p>
                </div>
                {definitionActions(row)}
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pl-8">
                <span className="text-xs capitalize text-muted-foreground">{version?.measurementType?.replaceAll("_", " ") ?? "—"}{version?.measurementUnit ? ` · ${version.measurementUnit}` : ""}{version?.version ? ` · v${version.version}` : ""}</span>
                <KpiStatusBadge status={row.status === "published" && (!!row.draftVersion || !row.currentVersion?.publishedAt) ? "draft_revision" : row.status} />
              </div>
              <button type="button" className="mt-2 pl-8 text-xs text-primary hover:underline focus-visible:underline" onClick={() => setCategoryFilter(category)} aria-label={`Filter KPIs by category ${category}`}>{category}</button>
            </div>
          })}</div>
        </>}
      </section>
    </>}
    {((view === "create" && creationMode === "manual" && canCreateDefinition) || (view === "templates" && editingId !== null && canDefine)) && manualForm}
    {view === "templates" && <section className="space-y-3" aria-label="KPI templates"><div className="w-full md:w-1/4"><Field label="Search templates" value={search} onChange={setSearch} /></div>{loading ? <KpiLoading label="Loading KPI templates…" /> : filteredTemplates.length === 0 ? <div className="rounded-lg border border-border px-4 py-10 text-center text-sm text-muted-foreground">No templates found.</div> : <div className="overflow-x-auto rounded-lg border border-border"><Table aria-label="KPI templates" size="small" className="w-full table-fixed text-left text-sm" style={{ tableLayout: "fixed" }}><TableHeader><TableRow><TableHeaderCell className="w-[18%] px-2 py-1.5">Template code</TableHeaderCell><TableHeaderCell className="w-[23%] px-2 py-1.5">Template name</TableHeaderCell><TableHeaderCell className="w-[20%] px-2 py-1.5">Category</TableHeaderCell><TableHeaderCell className="w-[21%] px-2 py-1.5">Status</TableHeaderCell><TableHeaderCell className="w-[18%] px-2 py-1.5 text-left">Actions</TableHeaderCell></TableRow></TableHeader><TableBody>{filteredTemplates.map((row) => <React.Fragment key={row.id}><TableRow><TableCell className="px-2 py-1.5 font-mono text-xs">{row.code}</TableCell><TableCell className="px-2 py-1.5 font-medium">{row.name}</TableCell><TableCell className="px-2 py-1.5">{row.category || "—"}</TableCell><TableCell className="px-2 py-1.5"><KpiStatusBadge status={row.status} /></TableCell><TableCell className="px-2 py-1.5 text-left"><div className="flex justify-start"><Menu><MenuTrigger disableButtonEnhancement><MenuButton appearance="subtle" size="small" icon={<MoreHorizontal20Regular aria-hidden />} aria-label={`Actions for template ${row.code}`} /></MenuTrigger><MenuPopover><MenuList><MenuItem onClick={() => setViewTemplateId(row.id)}>View details</MenuItem>{row.status === "draft" && <><MenuItem onClick={() => { setEditingId(row.id); setShowTemplateForm(true); setSetupMode("manual"); setForm(row); setClassification(row.departmentClassification ?? "") }}>Edit</MenuItem><MenuItem disabled={busy} onClick={() => void action(() => kpiApi.publishTemplate(token, row.id), "Template published")}>Publish</MenuItem></>}{row.status === "published" && <MenuItem disabled={busy} onClick={() => { setError(""); setNewKpiCode(kpiIdentifierFromName(row.name)); setNewTemplatePeriodId(""); setUseTemplateId(row.id) }}>Use template</MenuItem>}</MenuList></MenuPopover></Menu></div></TableCell></TableRow></React.Fragment>)}</TableBody></Table></div>}</section>}
    {view === "templates" && <AppDrawer open={viewTemplateId !== null} onOpenChange={(open) => { if (!open) setViewTemplateId(null) }} icon={<DocumentCopy20Regular />} title={templates.find((row) => row.id === viewTemplateId)?.name ?? "KPI template details"} footer={<Button appearance="secondary" onClick={() => setViewTemplateId(null)}>Close</Button>}><div className="flex min-w-0 flex-col gap-4">{(() => { const template = templates.find((row) => row.id === viewTemplateId); if (!template) return null; return <><p className="text-sm text-muted-foreground">Review the reusable KPI settings below.</p><div className="overflow-x-auto"><Table aria-label="KPI template details" className="w-full text-left text-sm"><TableHeader><TableRow><TableHeaderCell className="w-1/3">Setting</TableHeaderCell><TableHeaderCell>Value</TableHeaderCell></TableRow></TableHeader><TableBody>{[["Template code", template.code], ["Category", template.category], ["Measurement", `${template.measurementType.replaceAll("_", " ")}${template.measurementUnit ? ` · ${template.measurementUnit}` : ""}`], ["Direction", template.direction.replaceAll("_", " ")], ["Frequency", template.frequency], ["Department", template.departmentClassification || "Not set"], ["Description", template.description || "No description provided."], ["Strategic objective", template.strategicObjective || "Not set"]].map(([label, value]) => <TableRow key={label}><TableCell className="font-medium">{label}</TableCell><TableCell>{value}</TableCell></TableRow>)}</TableBody></Table></div></> })()}</div></AppDrawer>}
    {view === "templates" && <AppDrawer open={useTemplateId !== null} onOpenChange={(open) => { if (!open) { setUseTemplateId(null); setNewKpiCode(""); setNewTemplatePeriodId(""); setError("") } }} busy={busy} icon={<DocumentCopy20Regular />} title="Review KPI from template" footer={<><Button appearance="subtle" disabled={busy} onClick={() => { setUseTemplateId(null); setNewKpiCode(""); setNewTemplatePeriodId(""); setError("") }}>Cancel</Button><Button appearance="secondary" disabled={busy} onClick={() => void createKpiFromTemplate(false)}>{busy ? "Saving…" : "Save as draft"}</Button>{newTemplatePeriodId && <Button appearance="primary" disabled={busy} onClick={() => void createKpiFromTemplate(true)}>{busy ? "Saving…" : "Publish KPI"}</Button>}</>}><div className="flex min-w-0 flex-col gap-4">{(() => { const template = templates.find((row) => row.id === useTemplateId); if (!template) return null; return <><div><h2 className="font-semibold">Check the copied KPI details</h2><p className="text-sm text-muted-foreground">Review what will be copied, then save it for later or publish it for use.</p></div><dl className="grid gap-3 rounded-lg border border-border p-4 text-sm sm:grid-cols-2">{[["Template", `${template.name} · ${template.code}`], ["Category", template.category], ["Measurement", `${template.measurementType.replaceAll("_", " ")}${template.measurementUnit ? ` · ${template.measurementUnit}` : ""}`], ["Direction", template.direction.replaceAll("_", " ")], ["Frequency", template.frequency], ["Department", template.departmentClassification || "Not set"], ["Description", template.description || "No description provided."], ["Strategic objective", template.strategicObjective || "Not set"]].map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 font-medium">{value}</dd></div>)}</dl><Field label="New KPI identifier" value={newKpiCode} onChange={setNewKpiCode} required /><FluentDropdownSelect label="Reporting period" value={newTemplatePeriodId} onChange={setNewTemplatePeriodId} options={[{ value: "", label: "Choose a period" }, ...periods.filter((period) => period.frequency === template.frequency).map((period) => ({ value: String(period.id), label: period.label }))]} />{error && <KpiFeedback intent="error">{error}</KpiFeedback>}</> })()}</div></AppDrawer>}
    {view === "periods" && canDefine && <ReportingPeriodsWorkspace periods={periods} loading={loading} error={error} token={token} onUpdated={(updated) => setPeriods((rows) => rows.map((item) => item.id === updated.id ? updated : item))} />}
    {view === "assignments" && canAssign && <PositionKpiSuggestions token={token} canConfigure={canDefine} periods={periods} definitions={assignableDefinitions} onSubmitted={() => void load()} />}
    {view === "assignments" && canAssign && proposals.length > 0 && (
      <section className="space-y-3 border border-border p-4" aria-label="KPI proposals">
        <h2 className="font-semibold">KPI proposals awaiting approval</h2>
        <div className="overflow-x-auto">
          <Table aria-label="KPI proposals" size="small" className="min-w-[40rem] w-full">
            <TableHeader><TableRow>
              <TableHeaderCell>KPI</TableHeaderCell><TableHeaderCell>Assigned to</TableHeaderCell>
              <TableHeaderCell>Period</TableHeaderCell><TableHeaderCell>Target</TableHeaderCell><TableHeaderCell>Review</TableHeaderCell>
            </TableRow></TableHeader>
            <TableBody>{proposals.map((proposal) => <TableRow key={proposal.id}>
              <TableCell>{proposal.definitionVersion?.name ?? "?"}</TableCell>
              <TableCell>{proposal.employeeName}</TableCell>
              <TableCell>{proposal.period?.label ?? "?"}</TableCell>
              <TableCell>{targetText(proposal.currentTarget?.target)}</TableCell>
              <TableCell><Button size="small" disabled={busy} onClick={() => {
                setProposalReason(""); setProposalTarget(""); setError(""); setReviewProposal(proposal);
              }}>Review proposal</Button></TableCell>
            </TableRow>)}</TableBody>
          </Table>
        </div>
      </section>
    )}
    {reviewProposal && <AppDrawer
      open
      onOpenChange={(open) => { if (!open) setReviewProposal(null) }}
      busy={busy}
      title={reviewProposal.definitionVersion?.name ?? "Review KPI proposal"}
      description={reviewProposal.employeeName}
      footer={<>
        <Button disabled={busy} onClick={() => setReviewProposal(null)}>Cancel</Button>
        <Button disabled={busy || !proposalReason.trim()} onClick={() => void action(
          () => kpiApi.rejectProposal(token, reviewProposal.id, reviewProposal.proposalRevision, proposalReason.trim()),
          "KPI proposal rejected",
        ).then((saved) => { if (saved) setReviewProposal(null) })}>Reject proposal</Button>
        <Button disabled={busy} appearance="primary" onClick={() => void action(
          async () => kpiApi.approveProposal(token, reviewProposal.id, reviewProposal.proposalRevision, proposalTarget.trim()
            ? targetFor(reviewProposal.definitionVersion.measurementType, reviewProposal.definitionVersion.direction, proposalTarget) : undefined),
          "KPI approved and activated",
        ).then((saved) => { if (saved) setReviewProposal(null) })}>Approve proposal</Button>
      </>}
    >
      <div className="space-y-4">
        <p><strong>Reporting period:</strong> {reviewProposal.period?.label ?? "?"}</p>
        <p><strong>Target:</strong> {targetText(reviewProposal.currentTarget?.target)}</p>
        {reviewProposal.organizationSnapshot?.generation && (
          <p>{reviewProposal.organizationSnapshot.generation.responsibility} · {reviewProposal.organizationSnapshot.generation.deliverable}</p>
        )}
        {reviewProposal.organizationSnapshot?.replacesAssignmentId && (
          <div className="rounded border p-3 text-sm">
            <p>Replaces assignment #{reviewProposal.organizationSnapshot.replacesAssignmentId} on approval.</p>
            <p>{reviewProposal.organizationSnapshot.replacementReason}</p>
          </div>
        )}
        {(reviewProposal.organizationSnapshot?.generation || reviewProposal.organizationSnapshot?.assignmentProposal) &&
          <FormField label="Revised target" hint="Leave empty to approve the proposed target.">
            <Input value={proposalTarget} onChange={(event) => setProposalTarget(event.target.value)} />
          </FormField>
        }
        {reviewProposal.definitionVersion?.description && <p className="whitespace-pre-wrap">{reviewProposal.definitionVersion.description}</p>}
        <FormField label="Rejection reason" hint="Required to reject. The employee can read this reason.">
          <Textarea formatting={false} maxLength={2000} rows={4} value={proposalReason} onChange={(event) => setProposalReason(event.target.value)} />
        </FormField>
        {error && <KpiFeedback intent="error">{error}</KpiFeedback>}
      </div>
    </AppDrawer>}

    {view === "assignments" && canRead && !loading && <section aria-label="KPI assignments" className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-foreground">Assignments</h2>
          {!error && <p className="text-xs tabular-nums text-muted-foreground" aria-live="polite">{filteredAssignments.length} of {assignments.length} shown</p>}
        </div>
        {assignments.length > 0 && <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap lg:justify-end" aria-label="Filter KPI assignments">
          <FluentSearchBox aria-label="Search KPI assignments" placeholder="Search assignments" value={assignmentSearch} onChange={(_, value) => setAssignmentSearch(value.value)} className="w-full sm:!w-64" />
          <Dropdown aria-label="Filter assignment status" value={assignmentStatus === "all" ? "All statuses" : assignmentStatus === "active" ? "Active" : "Inactive"} selectedOptions={[assignmentStatus]} onOptionSelect={(_, value) => setAssignmentStatus(value.optionValue ?? "all")} className="w-full sm:!w-36"><Option value="all">All statuses</Option><Option value="active">Active</Option><Option value="inactive">Inactive</Option></Dropdown>
          <Dropdown aria-label="Filter assignment period" value={assignmentPeriod === "all" ? "All periods" : assignmentPeriods.find((period) => String(period.id) === assignmentPeriod)?.label ?? "All periods"} selectedOptions={[assignmentPeriod]} onOptionSelect={(_, value) => setAssignmentPeriod(value.optionValue ?? "all")} className="w-full sm:!w-48"><Option value="all">All periods</Option>{assignmentPeriods.map((period) => <Option key={period.id} value={String(period.id)}>{period.label}</Option>)}</Dropdown>
          {(assignmentSearch || assignmentStatus !== "all" || assignmentPeriod !== "all") && <Button appearance="subtle" size="small" icon={<Dismiss16Regular aria-hidden="true" />} onClick={() => { setAssignmentSearch(""); setAssignmentStatus("all"); setAssignmentPeriod("all") }}>Clear</Button>}
        </div>}
      </div>
      {error && assignments.length === 0 ? <div className="flex min-h-52 flex-col items-center justify-center px-5 py-8 text-center" role="alert"><ErrorCircle48Color aria-hidden="true" className="size-14" /><h3 className="mt-3 text-lg font-semibold">Assignments are unavailable</h3><p className="mt-1 text-sm text-muted-foreground">Refresh to try loading the assignments again.</p><Button className="mt-4" appearance="secondary" icon={<ArrowClockwise20Regular aria-hidden="true" />} onClick={() => void load()}>Retry</Button></div>
      : assignments.length === 0 ? <div className="flex min-h-52 flex-col items-center justify-center px-5 py-8 text-center" role="status"><DocumentAdd48Color aria-hidden="true" className="size-14" /><h3 className="mt-3 text-lg font-semibold">No KPI assignments yet</h3><p className="mt-1 max-w-md text-sm text-muted-foreground">{!definitions.some((definition) => definition.status === "published" && definition.currentVersion?.publishedAt) ? "Publish a KPI before assigning it." : periods.length === 0 ? "Create a reporting period before assigning a KPI." : blockedAssignment ? blockedAssignment.reason : canAssign ? "Choose a published KPI, the employee or team, a reporting period and a target." : "Your company has not assigned a KPI yet."}</p>{!definitions.some((definition) => definition.status === "published" && definition.currentVersion?.publishedAt) && canCreateDefinition && <Link className="mt-4 text-sm font-medium text-primary underline" href="/dashboard/kpi">Open KPI Library</Link>}{definitions.some((definition) => definition.status === "published" && definition.currentVersion?.publishedAt) && periods.length === 0 && canDefine && <Link className="mt-4 text-sm font-medium text-primary underline" href="/dashboard/kpi/periods">Create reporting period</Link>}{blockedAssignment?.resolveHref && <Link className="mt-4 text-sm font-medium text-primary underline" href={blockedAssignment.resolveHref}>Resolve prerequisite</Link>}{canAssign && !blockedAssignment && definitions.some((definition) => definition.status === "published" && definition.currentVersion?.publishedAt) && periods.length > 0 && <Button className="mt-4" appearance="primary" icon={<Add20Regular aria-hidden="true" />} onClick={() => setShowAssignmentForm(true)}>Assign a KPI</Button>}</div>
      : filteredAssignments.length === 0 ? <div className="flex min-h-52 flex-col items-center justify-center px-5 py-8 text-center" role="status"><SearchSparkle48Color aria-hidden="true" className="size-14" /><h3 className="mt-3 text-lg font-semibold">No assignments match your filters</h3><p className="mt-1 text-sm text-muted-foreground">Try a different KPI, employee, period or status.</p><Button className="mt-4" appearance="secondary" icon={<Dismiss16Regular aria-hidden="true" />} onClick={() => { setAssignmentSearch(""); setAssignmentStatus("all"); setAssignmentPeriod("all") }}>Clear filters</Button></div>
      : <>
        <div className="hidden overflow-x-auto md:block">
          <Table aria-label="KPI assignments" size="medium" className="min-w-[840px] w-full text-left text-sm" style={{ tableLayout: "fixed" }}>
            <colgroup><col style={{ width: "27%" }} /><col style={{ width: "22%" }} /><col style={{ width: "25%" }} /><col style={{ width: "11%" }} /><col style={{ width: "9%" }} /><col style={{ width: "6%" }} /></colgroup>
            <TableHeader><TableRow className="bg-muted/35"><TableHeaderCell className="px-4 py-3">KPI</TableHeaderCell><TableHeaderCell className="px-4 py-3">Assigned to</TableHeaderCell><TableHeaderCell className="px-4 py-3">Reporting period</TableHeaderCell><TableHeaderCell className="px-4 py-3">Target</TableHeaderCell><TableHeaderCell className="px-4 py-3">Status</TableHeaderCell><TableHeaderCell className="px-2 py-3 text-center">Actions</TableHeaderCell></TableRow></TableHeader>
            <TableBody>{filteredAssignments.map((row) => {
              const subject = assignmentSubjectParts(assignmentSubjectName(row, assignmentSubjectNames))
              return <TableRow key={row.id} className="border-t border-border/70 hover:bg-primary/5">
                <TableCell className="px-4 py-3 align-middle"><span className="block break-words font-semibold text-foreground">{row.definitionVersion?.name ?? "—"}</span><span className="mt-1 block text-xs text-muted-foreground">Assignment #{row.id}</span></TableCell>
                <TableCell className="min-w-0 px-4 py-3 align-middle"><span className="block truncate font-medium" title={subject.name}>{subject.name}</span>{subject.detail && <span className="mt-1 block truncate text-xs text-muted-foreground" title={subject.detail}>{subject.detail}</span>}</TableCell>
                <TableCell className="min-w-0 px-4 py-3 align-middle"><span className="block line-clamp-2" title={row.period?.label ?? ""}>{row.period?.label ?? "—"}</span><span className="mt-1 block truncate text-xs text-muted-foreground" title={row.creatorName ?? ""}>{row.creatorName ?? (row.createdBy ? `User #${row.createdBy}` : "—")}{row.createdAt ? ` · ${new Date(row.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}` : ""}</span></TableCell>
                <TableCell className="px-4 py-3 align-middle font-semibold tabular-nums">{assignmentTargetText(row)}</TableCell>
                <TableCell className="px-4 py-3 align-middle"><KpiStatusBadge status={row.status} /></TableCell>
                <TableCell className="px-2 py-3 text-center align-middle">{(canReviseTarget || (row.status === "active" && canUpdateAssignment)) && <Menu><MenuTrigger disableButtonEnhancement><MenuButton appearance="subtle" size="small" icon={<MoreHorizontal20Regular aria-hidden="true" />} aria-label={`Actions for assignment ${row.id}`} /></MenuTrigger><MenuPopover><MenuList>{canReviseTarget && <MenuItem icon={<TargetArrow20Regular aria-hidden="true" />} onClick={() => { setTargetForm({ assignmentId: String(row.id), target: targetInputValue(row), reason: "" }); setShowTargetRevisionDialog(true) }}>Revise target</MenuItem>}{row.status === "active" && canUpdateAssignment && <MenuItem disabled={busy} onClick={() => { void fluentConfirm("Deactivate this KPI assignment? The employee will no longer be able to record results for it.").then((confirmed) => { if (confirmed) void action(() => kpiApi.updateAssignment(token, row.id, { status: "inactive" }), "Assignment deactivated") }) }}>Deactivate</MenuItem>}</MenuList></MenuPopover></Menu>}</TableCell>
              </TableRow>
            })}</TableBody>
          </Table>
        </div>
        <div className="md:hidden">{filteredAssignments.map((row) => {
          const subject = assignmentSubjectParts(assignmentSubjectName(row, assignmentSubjectNames))
          return <div key={row.id} className="border-t border-border px-4 py-3 first:border-t-0">
            <div className="flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="break-words text-sm font-semibold">{row.definitionVersion?.name ?? "—"}</h3><p className="mt-1 truncate text-sm" title={subject.name}>{subject.name}</p>{subject.detail && <p className="truncate text-xs text-muted-foreground" title={subject.detail}>{subject.detail}</p>}</div>{(canReviseTarget || (row.status === "active" && canUpdateAssignment)) && <Menu><MenuTrigger disableButtonEnhancement><MenuButton appearance="subtle" size="small" icon={<MoreHorizontal20Regular aria-hidden="true" />} aria-label={`Actions for assignment ${row.id}`} /></MenuTrigger><MenuPopover><MenuList>{canReviseTarget && <MenuItem onClick={() => { setTargetForm({ assignmentId: String(row.id), target: targetInputValue(row), reason: "" }); setShowTargetRevisionDialog(true) }}>Revise target</MenuItem>}{row.status === "active" && canUpdateAssignment && <MenuItem disabled={busy} onClick={() => { void fluentConfirm("Deactivate this KPI assignment? The employee will no longer be able to record results for it.").then((confirmed) => { if (confirmed) void action(() => kpiApi.updateAssignment(token, row.id, { status: "inactive" }), "Assignment deactivated") }) }}>Deactivate</MenuItem>}</MenuList></MenuPopover></Menu>}</div>
            <p className="mt-2 break-words text-xs text-muted-foreground">{row.period?.label ?? "—"}</p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-semibold tabular-nums">Target: {assignmentTargetText(row)}</span><KpiStatusBadge status={row.status} /></div>
            <p className="mt-2 text-xs text-muted-foreground">{row.creatorName ?? (row.createdBy ? `User #${row.createdBy}` : "—")}{row.createdAt ? ` · ${new Date(row.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}` : ""}</p>
          </div>
        })}</div>
      </>}
    </section>}
    {(view === "targets" || (view === "assignments" && showTargetRevisionDialog)) && canReviseTarget && <AppDrawer open onOpenChange={(open) => { if (!open) { if (view === "targets") router.push("/dashboard/kpi/assignments"); else setShowTargetRevisionDialog(false) } }} busy={busy} size="lg" icon={<TargetArrow20Regular />} title="Revise KPI target" description="Change an assigned target with a reason. Each change is kept in the revision history." footer={<><Button appearance="secondary" disabled={busy} onClick={() => { if (view === "targets") router.push("/dashboard/kpi/assignments"); else setShowTargetRevisionDialog(false) }}>Close</Button><Button type="submit" form="kpi-target-revision-form" appearance="primary" disabled={busy || !selectedAssignment || selectedAssignment.status !== "active"}>{busy ? "Saving…" : "Save target revision"}</Button></>}><section className="space-y-3" aria-label="Target revision">
      <form id="kpi-target-revision-form" className="grid gap-3 md:grid-cols-2" onSubmit={(event) => { event.preventDefault(); if (!selectedAssignment) return; let target: Record<string, unknown>; try { target = targetFor(selectedAssignment.definitionVersion.measurementType, selectedAssignment.definitionVersion.direction, targetForm.target) } catch (err) { setError(errorMessage(err)); return } const assignmentId = selectedAssignment.id; void action(() => kpiApi.reviseTarget(token, assignmentId, target, targetForm.reason), "Target revision saved").then(async (saved) => { if (!saved) return; try { const detail = await kpiApi.assignment(token, assignmentId); setAssignments((rows) => rows.map((row) => row.id === detail.id ? detail : row)) } catch (err) { setError(errorMessage(err)) } }) }}>
        <label className="space-y-1 text-sm md:col-span-2"><span className="font-medium">Assignment</span><Dropdown aria-label="Assignment" className="w-full" button={{ className: "!w-full" }} value={selectedAssignment ? `${selectedAssignment.definitionVersion?.name ?? "KPI"} · ${assignmentSubjectNames[`${selectedAssignment.subjectType}:${selectedAssignment.subjectId}`] || selectedAssignment.subjectType.replaceAll("_", " ")} · ${selectedAssignment.period?.label ?? "Period"}` : "Select an assignment"} selectedOptions={targetForm.assignmentId ? [targetForm.assignmentId] : []} onOptionSelect={(_, data) => { const assignmentId = data.optionValue ?? ""; const assignment = assignments.find((item) => item.id === Number(assignmentId)); setTargetForm((current) => ({ ...current, assignmentId, target: assignment ? targetInputValue(assignment) : "", reason: "" })) }}><Option value="" text="Select an assignment">Select an assignment</Option>{assignments.map((assignment) => { const lookup = assignmentSubjectNames[`${assignment.subjectType}:${assignment.subjectId}`]; const employee = assignment.subjectType === "employee" ? lookup || "Employee" : `${assignment.subjectType.replaceAll("_", " ")} · ${lookup || "Unassigned"}`; const label = `${assignment.definitionVersion?.name ?? "KPI"} · ${employee} · ${assignment.period?.label ?? "Period"}`; return <Option key={assignment.id} value={String(assignment.id)} text={label}><span className="flex w-full items-center justify-between gap-3"><span className="min-w-0 truncate">{label}</span><span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${assignment.status === "active" ? "bg-green-100 text-green-800" : "bg-gray-100 text-gray-700"}`}>{assignment.status === "active" ? "Active" : "Inactive"}</span></span></Option> })}</Dropdown></label>
        {selectedAssignment && <div className="grid gap-x-5 gap-y-2 border-y border-border py-3 text-sm sm:grid-cols-2 md:col-span-2"><div><span className="text-[var(--primary)]">KPI</span><p className="font-medium">{selectedAssignment.definitionVersion?.name ?? "—"}</p></div><div><span className="text-[var(--primary)]">Assigned to</span><p className="font-medium">{assignmentSubjectNames[`${selectedAssignment.subjectType}:${selectedAssignment.subjectId}`] || selectedAssignment.subjectType.replaceAll("_", " ")}</p></div><div><span className="text-[var(--primary)]">Reporting period</span><p className="font-medium">{selectedAssignment.period?.label ?? "—"}</p></div><div><span className="text-[var(--primary)]">Current target</span><p className="font-medium">{targetText(selectedAssignment.currentTarget?.target)}</p></div></div>}
        {selectedAssignment?.status !== "active" && selectedAssignment && <p className="text-sm text-muted-foreground md:col-span-2">This assignment is inactive, so its target can’t be revised.</p>}
        <FormField label={`New target${selectedAssignment?.definitionVersion.measurementUnit ? ` (${selectedAssignment.definitionVersion.measurementUnit})` : ""}`} htmlFor="kpi-new-target" required hint={selectedAssignment?.definitionVersion.direction === "range" ? "Enter the minimum and maximum, separated by a comma (for example, 10,20)." : selectedAssignment?.definitionVersion.measurementType === "binary" ? "Enter true or false." : ["numeric", "percentage", "currency", "duration"].includes(selectedAssignment?.definitionVersion.measurementType ?? "") ? "Enter the new numeric target." : "Describe the new target."}><Input id="kpi-new-target" className="w-full" aria-label="New target" value={targetForm.target} required disabled={selectedAssignment?.status !== "active"} onChange={(event) => setTargetForm((current) => ({ ...current, target: event.target.value }))} /></FormField>
        <FormField label="Reason" htmlFor="kpi-target-reason" required><Textarea id="kpi-target-reason" formatting={false} className="w-full" aria-label="Reason for target change" value={targetForm.reason} required disabled={selectedAssignment?.status !== "active"} rows={3} onChange={(event) => setTargetForm((current) => ({ ...current, reason: event.target.value }))} placeholder="Explain why this target is changing" /></FormField>
      </form>
      {selectedAssignment && <div className="space-y-3 rounded-lg border border-border bg-card p-4 sm:p-5"><div><h2 className="font-semibold">Target revision history</h2><p className="text-sm text-muted-foreground">Changes are recorded with the reason provided.</p></div>{selectedAssignment.targetHistory?.length ? <div className="overflow-x-auto"><Table aria-label="Target revision history" size="small" className="w-full text-left text-sm"><TableHeader><TableRow><TableHeaderCell>Revision</TableHeaderCell><TableHeaderCell>Target</TableHeaderCell><TableHeaderCell>Reason</TableHeaderCell><TableHeaderCell>Changed</TableHeaderCell></TableRow></TableHeader><TableBody>{selectedAssignment.targetHistory.map((revision) => <TableRow key={`${revision.revision}-${revision.changedAt}`}><TableCell className="font-medium">{revision.revision}</TableCell><TableCell>{targetText(revision.target)}</TableCell><TableCell>{revision.reason}</TableCell><TableCell>{new Date(revision.changedAt).toLocaleString()}</TableCell></TableRow>)}</TableBody></Table></div> : <p className="text-sm text-muted-foreground">No previous target revisions.</p>}<Button appearance="subtle" size="small" onClick={() => { void kpiApi.assignment(token, selectedAssignment.id).then((detail) => setAssignments((rows) => rows.map((row) => row.id === detail.id ? detail : row))).catch((err: unknown) => setError(errorMessage(err))) }}>Refresh history</Button></div>}
    </section></AppDrawer>}
    </div></PageShellBody>
  </PageShell>
}
