"use client"

import * as React from "react"
import { HrEvidenceProvider } from "./hr-evidence-provider"
import { ManagementReportPreview } from "./management-report-preview"
import { Badge, Button, Field, Input, Popover, PopoverSurface, PopoverTrigger, Textarea } from "@fluentui/react-components"
import { ArrowDownload20Regular, BookOpen20Regular, CalendarAdd20Regular, CalendarLtr20Regular, CalendarLtr24Regular, CheckmarkCircle20Regular, Comment20Regular, Dismiss20Regular, Filter20Regular, Location20Regular, Open20Regular, Person20Regular } from "@fluentui/react-icons"
import { AppDrawer } from "@/components/ui/app-drawer"
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell"
import { DateInput } from "@/components/ui/date-input"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { adminRequest, downloadAdminBlob, listEmployees } from "@/lib/admin-api"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { readKpiToken, readKpiWorkspace } from "@/lib/kpi-session"
import { KpiFluentSelect } from "./kpi/kpi-fluent-fields"
import { KpiFeedback, KpiPage } from "./kpi/kpi-page-elements"
import { KpiSearchSelect } from "./kpi/kpi-search-select"

const api = "/api/hr/training"
const zone = "Africa/Dar_es_Salaam"
const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: zone })
const dateFormat = new Intl.DateTimeFormat("en-TZ", {
  timeZone: zone,
  dateStyle: "medium",
  timeStyle: "short",
})
const views = ["Month", "Week", "Day", "Agenda", "Upcoming", "Annual plan"] as const
type View = (typeof views)[number]
type PersonalSection = "browse" | "mine" | "calendar"
type NamedItem = { id: number; title: string }
type Program = NamedItem & {
  revision: number
  category: string
  mandatory: boolean
  passMark: number | null
}
type Budget = NamedItem & {
  startsOn: string
  endsOn: string
  currency: string
  limit?: string
  committed?: string
  spent?: string
}
type Certificate = {
  id: number
  expiresOn: string | null
  revokedAt: string | null
}
type Participant = {
  id: number
  employeeName: string
  status: string
  mandatory: boolean
  version: number
  managerFeedback: string | null
  learnerSatisfaction?: number | null
  baselineScore?: string | null
  followupScore?: string | null
  learnerFeedback: string | null
  hasManagerFeedback?: boolean
  hasLearnerFeedback?: boolean
  certificates: Certificate[]
}
type Session = {
  id: number
  startsAt: string
  endsAt: string
  capacity: number
  status: string
  version: number
  delivery: string
  venue: string
  trainer: string
  budgetId: number | null
  program?: Program
  participants: Participant[]
  metrics?: { participants: number; completed: number }
  estimatedCost?: string
  actualCost?: string
  meetingUrl?: string
  materialReference?: string
}
type Config = {
  programs: Program[]
  providers: { id: number; name: string }[]
  budgets: Budget[]
}
type TrainingNeed = {
  employeeId: number
  employeeName: string
  programId: number
  program: string
  status: string
  dueOn: string | null
  sourceKey?: string
  sourceType?: "KPI" | "COMPETENCY"
  sourceCode?: string
}
type Modal = {
  action: string
  title: string
  session?: Session
  person?: Participant
  certificate?: Certificate
  need?: TrainingNeed
}

function calendarRange(anchor: string, view: View) {
  const start = new Date(`${anchor}T12:00:00Z`)
  const end = new Date(start)
  if (view === "Month") {
    start.setUTCDate(1)
    end.setUTCMonth(end.getUTCMonth() + 1, 0)
  } else if (view === "Week") {
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7))
    end.setTime(start.getTime())
    end.setUTCDate(start.getUTCDate() + 6)
  } else if (view === "Annual plan") {
    start.setUTCMonth(0, 1)
    end.setUTCMonth(11, 31)
  } else if (view === "Agenda" || view === "Upcoming") {
    end.setUTCDate(end.getUTCDate() + 30)
  }
  return {
    from: start.toISOString().slice(0, 10),
    to: end.toISOString().slice(0, 10),
  }
}

const localInstant = (value: string | undefined) =>
  value ? new Date(`${value}+03:00`).toISOString() : undefined
const statusText = (status: string) => status.toLowerCase().replaceAll("_", " ")

export function TrainingWorkspace({
  personal = false,
}: {
  personal?: boolean
}) {
  const actor = useDashboardActor()
  const token = actor.ready ? readKpiToken() : ""
  const can = (permission: string) =>
    canPerformPermission(actor.permissionLabels, `training:${permission}`)
  const [view, setView] = React.useState<View>(personal ? "Upcoming" : "Month")
  const [personalSection, setPersonalSection] = React.useState<PersonalSection>("browse")
  const [filters, setFilters] = React.useState<Record<string, string>>({})
  const [filtersOpen, setFiltersOpen] = React.useState(false)
  const [anchor, setAnchor] = React.useState(() => dayFormat.format(new Date()))
  const [rows, setRows] = React.useState<Session[]>([])
  const [pagination, setPagination] = React.useState({ filters: "", page: 1 })
  const [hasNextPage, setHasNextPage] = React.useState(false)
  const [config, setConfig] = React.useState<Config>({
    programs: [],
    providers: [],
    budgets: [],
  })
  const [needs, setNeeds] = React.useState<TrainingNeed[]>([])
  const [modal, setModal] = React.useState<Modal | null>(null)
  const [values, setValues] = React.useState<Record<string, string>>({})
  const [employees, setEmployees] = React.useState<number[]>([])
  const [employee, setEmployee] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")
  const [loading, setLoading] = React.useState(true)
  const [notice, setNotice] = React.useState("")
  const [linkedParticipant, setLinkedParticipant] = React.useState(0)
  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const date = params.get("on")
    const participant = Number(params.get("participantId"))
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date) && participant > 0) {
      setAnchor(date); setView("Agenda"); setPersonalSection("mine"); setLinkedParticipant(participant)
    }
  }, [])
  React.useEffect(() => {
    if (linkedParticipant) document.getElementById(`training-participant-${linkedParticipant}`)?.scrollIntoView({ block: "center" })
  }, [linkedParticipant, rows])
  const range = calendarRange(anchor, view)
  const filterQuery = new URLSearchParams({
    ...range,
    ...(view === "Upcoming" ? { status: "SCHEDULED" } : {}),
    ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
    ...(personal && personalSection === "mine" ? { assigned: "true" } : {}),
  }).toString()
  const page = pagination.filters === filterQuery ? pagination.page : 1
  const query = `${filterQuery}&page=${page}&pageSize=40${linkedParticipant ? `&participantId=${linkedParticipant}` : ""}`
  const fullRoster = !personal && ["manage", "approve", "verify", "certify", "read-feedback", "export"].some(can)
  const canSeeNeeds = personal || can("manage")
  const load = React.useCallback(async (signal?: AbortSignal) => {
    if (!token) return
    const [sessions, settings, requirements] = await readKpiWorkspace(token, () => Promise.all([
      adminRequest<Session[] | { rows: Session[]; hasNext: boolean }>(
        `${api}/${personal ? "my-calendar" : "calendar"}?${query}`,
        { token, dedupe: false, signal },
      ),
      personal
        ? Promise.resolve(null)
        : adminRequest<Config>(`${api}/configuration`, {
            token,
            dedupe: false,
            signal,
          }),
      canSeeNeeds
        ? adminRequest<TrainingNeed[]>(
            `${api}/${personal ? "my-needs" : "needs"}`,
            { token, dedupe: false, signal },
          )
        : Promise.resolve([]),
    ]), signal)
    if (signal?.aborted) return
    setRows(Array.isArray(sessions) ? sessions : sessions.rows)
    setHasNextPage(!Array.isArray(sessions) && sessions.hasNext)
    if (settings) setConfig(settings)
    setNeeds(requirements)
  }, [token, personal, query, canSeeNeeds])
  React.useEffect(() => {
    const controller = new AbortController()
    if (!token) {
      setLoading(!actor.ready)
      return () => controller.abort()
    }
    setLoading(true)
    setError("")
    if (personal) setRows([])
    void load(controller.signal).catch((cause: Error) => {
      if (!controller.signal.aborted && cause.name !== "AbortError") setError(cause.message)
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [load, token, actor.ready, personal])
  const loadEmployees = React.useCallback(
    async (search: string) => {
      const data = await listEmployees(token, { search, limit: 20 })
      return data.rows.map((row) => ({
        id: Number(row.id),
        label: `${row.first_name} ${row.last_name} · ${row.employee_no ?? row.id}`,
      }))
    },
    [token],
  )

  const post = (path: string, body: unknown = {}) =>
    adminRequest(`${api}/${path}`, {
      token,
      method: "POST",
      body,
      dedupe: false,
    })
  async function save(task: () => Promise<unknown>) {
    setBusy(true)
    setError("")
    try {
      await task()
      await load()
      setNotice("Training record saved.")
      setModal(null)
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The training record could not be saved.",
      )
    } finally {
      setBusy(false)
    }
  }
  async function download(path: string, name: string) {
    try {
      const { blob, filename } = await downloadAdminBlob(
        `${api}/${path}`,
        token,
        name,
      )
      const link = document.createElement("a")
      link.href = URL.createObjectURL(blob)
      link.download = filename
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Download failed.")
    }
  }
  function open(
    action: string,
    title: string,
    session?: Session,
    person?: Participant,
    certificate?: Certificate,
  ) {
    setValues({
      effectiveFrom: anchor,
      startsOn: anchor,
      estimatedCost: "0",
      currency: "TZS",
      delivery: "CLASSROOM",
      minimumAttendance: "80",
    })
    setEmployees([])
    setEmployee("")
    setError("")
    setModal({ action, title, session, person, certificate })
  }
  const set = (name: string, value: string) =>
    setValues((current) => ({ ...current, [name]: value }))
  const field = (
    name: string,
    label: string,
    type: React.ComponentProps<typeof Input>["type"] = "text",
    required = true,
  ) => (
    <Field label={label} required={required}>
      <Input
        type={type}
        value={values[name] ?? ""}
        onChange={(_, data) => set(name, data.value)}
      />
    </Field>
  )
  const choice = (
    name: string,
    label: string,
    items: Array<{ value: string; label: string }>,
    required = true,
  ) => (
    <Field label={label} required={required}>
      <KpiFluentSelect
        aria-label={label}
        value={values[name] ?? ""}
        onChange={(event) => set(name, event.target.value)}
      >
        <option value="">Select</option>
        {items.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </KpiFluentSelect>
    </Field>
  )
  const selectRows = (
    name: string,
    label: string,
    items: NamedItem[],
    required = true,
  ) =>
    choice(
      name,
      label,
      items.map(({ id, title }) => ({ value: String(id), label: title })),
      required,
    )
  const reason = (label: string) => (
    <Field label={label} required>
      <Textarea
        value={values.reason ?? ""}
        onChange={(_, data) => set("reason", data.value)}
      />
    </Field>
  )
  const scheduleFields = () => (
    <>
      {field("startsAt", "Starts (EAT)", "datetime-local")}
      {field("endsAt", "Ends (EAT)", "datetime-local")}
      {field(
        "registrationDeadline",
        "Registration closes (EAT)",
        "datetime-local",
        false,
      )}
    </>
  )
  const numeric = (name: string) =>
    values[name] ? Number(values[name]) : undefined
  const scheduleBody = () => ({
    startsAt: localInstant(values.startsAt),
    endsAt: localInstant(values.endsAt),
    registrationDeadline: localInstant(values.registrationDeadline),
  })
  const decideSession = (row: Session, action: string) =>
    post(`sessions/${row.id}/decisions`, { action, version: row.version })
  const decidePerson = (person: Participant, action: string) =>
    post(`participants/${person.id}/decisions`, {
      action,
      version: person.version,
    })

  function submit() {
    if (!modal) return
    const { action, session, person, certificate } = modal
    const optional = (name: string) => values[name]?.trim() || undefined
    void save(() => {
      switch (action) {
        case "PROVIDER":
          return post("providers", {
            name: values.name,
            email: optional("email"),
            reference: optional("reference"),
          })
        case "PROGRAM":
          return post("programs", {
            code: values.code,
            title: values.title,
            category: values.category,
            objectives: values.objectives,
            providerId: numeric("providerId"),
            effectiveFrom: values.effectiveFrom,
            minimumAttendance: numeric("minimumAttendance"),
            passMark: numeric("passMark"),
            requiresCompletionApproval: values.requiresCompletionApproval === "yes",
            certificateMonths: numeric("certificateMonths"),
            targetPositionId: numeric("targetPositionId"),
            qualificationRequired: optional("qualificationRequired"),
            mandatory: values.mandatory === "yes",
            gapRules: [
              ...(values.kpiGapCode ? [{ type: "KPI", code: values.kpiGapCode.trim(), minimumPercent: numeric("kpiGapMinimum") }] : []),
              ...(values.competencyGapCode ? [{ type: "COMPETENCY", code: values.competencyGapCode.trim(), minimumPercent: numeric("competencyGapMinimum") }] : []),
            ],
          })
        case "GAP_REVIEW":
          return post("needs/decisions", {
            employeeId: modal.need!.employeeId, programId: modal.need!.programId, sourceKey: modal.need!.sourceKey,
            decision: values.gapDecision, reason: values.reason,
          })
        case "BUDGET":
          return post("budgets", {
            title: values.title,
            startsOn: values.startsOn,
            endsOn: values.endsOn,
            currency: values.currency,
            limit: values.limit,
          })
        case "SESSION":
          return post("sessions", {
            ...scheduleBody(),
            programId: numeric("programId"),
            delivery: values.delivery,
            trainer: values.trainer,
            venue: values.venue,
            capacity: numeric("capacity"),
            meetingUrl: optional("meetingUrl"),
            materialReference: optional("materialReference"),
            estimatedCost: optional("estimatedCost"),
            budgetId: numeric("budgetId"),
            occurrenceCount: numeric("occurrenceCount"),
            repeatEveryWeeks: numeric("repeatEveryWeeks"),
          })
        case "ASSIGN":
          return post(`sessions/${session!.id}/assignments`, {
            employeeIds: employees,
          })
        case "ISSUE":
          return post(`participants/${person!.id}/certificates`, {
            qualificationId: numeric("qualificationId"),
          })
        case "REVOKE":
          return post(`certificates/${certificate!.id}/revoke`, {
            reason: optional("reason"),
          })
        default:
          if (person)
            return post(`participants/${person.id}/decisions`, {
              action,
              version: person.version,
              reason: optional("reason"),
              verifiedFrom: localInstant(values.verifiedFrom),
              verifiedTo: localInstant(values.verifiedTo),
              score: numeric("score"),
              learnerSatisfaction: numeric("learnerSatisfaction"),
              baselineScore: numeric("baselineScore"),
              followupScore: numeric("followupScore"),
            })
          return post(`sessions/${session!.id}/decisions`, {
            action,
            version: session!.version,
            reason: optional("reason"),
            ...scheduleBody(),
            actualCost: optional("actualCost"),
          })
      }
    })
  }

  const group = new Map<string, Session[]>()
  for (const row of rows) {
    const key = dayFormat.format(new Date(row.startsAt))
    group.set(key, [...(group.get(key) ?? []), row])
  }
  const days =
    view === "Month" || view === "Week"
      ? Array.from(
          {
            length:
              Math.round(
                (Date.parse(range.to) - Date.parse(range.from)) / 86400000,
              ) + 1,
          },
          (_, index) =>
            new Date(Date.parse(range.from) + index * 86400000)
              .toISOString()
              .slice(0, 10),
        )
      : []
  const leadingDays =
    view === "Month"
      ? (new Date(`${range.from}T12:00:00Z`).getUTCDay() + 6) % 7
      : 0

  function selectPersonalSection(section: PersonalSection) {
    setPersonalSection(section)
    setLinkedParticipant(0)
    setFilters({})
    setFiltersOpen(false)
    setAnchor(dayFormat.format(new Date()))
    setView(section === "browse" ? "Upcoming" : section === "mine" ? "Annual plan" : "Month")
  }
  const personalTabs: Array<{ id: PersonalSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "browse", label: "Browse sessions", icon: BookOpen20Regular },
    { id: "mine", label: "My enrollments", icon: Person20Regular },
    { id: "calendar", label: "Calendar", icon: CalendarLtr20Regular },
  ]
  const emptyMessage = personalSection === "mine"
    ? "No enrollments found for this year. Browse sessions to request a place."
    : personalSection === "browse"
      ? "No upcoming sessions found. Try another date or adjust the filters."
      : "No training sessions in this calendar period."
  const filterForm = <form key={personal ? personalSection : "management"} className={personal ? "grid gap-3 sm:grid-cols-2" : "mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"} onSubmit={(event) => {
    event.preventDefault()
    setFilters(Object.fromEntries([...new FormData(event.currentTarget)].map(([key, value]) => [key, String(value).trim()])))
    if (personal) setFiltersOpen(false)
  }}>
    {fullRoster && [["employeeId","Employee ID"],["departmentId","Department ID"],["branchId","Branch ID"]].map(([name, label]) => (
      <Field key={name} label={label}><Input name={name} type="number" min="1" /></Field>
    ))}
    {[["category","Category"],["trainer","Trainer"],["venue","Location"]].map(([name, label]) => (
      <Field key={name} label={label}><Input name={name} /></Field>
    ))}
    {!personal && <Field label="Provider">
      <select name="providerId" className="h-9 w-full border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary"><option value="">All providers</option>{config.providers.map(provider => <option key={provider.id} value={provider.id}>{provider.name}</option>)}</select>
    </Field>}
    <Field label="Delivery method">
      <select name="delivery" className="h-9 w-full border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary"><option value="">All delivery methods</option>{["CLASSROOM","ONLINE","HYBRID","ON_THE_JOB","EXTERNAL"].map(method => <option key={method} value={method}>{statusText(method)}</option>)}</select>
    </Field>
    <Field label="Session status">
      <select name="status" className="h-9 w-full border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary"><option value="">All statuses</option>{(personal ? ["SCHEDULED","COMPLETED"] : ["DRAFT","PENDING_APPROVAL","SCHEDULED","COMPLETED","CANCELLED"]).map(status => <option key={status} value={status}>{statusText(status)}</option>)}</select>
    </Field>
    <Field label="Requirement">
      <select name="mandatory" className="h-9 w-full border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary"><option value="">All training</option><option value="true">Mandatory</option><option value="false">Optional</option></select>
    </Field>
    <div className={personal ? "flex items-end justify-end gap-2 sm:col-span-2" : "flex items-end gap-2"}><Button type="submit">Apply filters</Button><Button type="reset" onClick={() => setFilters({})}>Clear</Button></div>
  </form>

  const content = (
    <>
      {error && !modal && <div className={personal ? "px-4 pt-3 sm:px-6" : undefined}><KpiFeedback intent="error">{error}</KpiFeedback></div>}
      {notice && <div className={personal ? "px-4 pt-3 sm:px-6" : undefined}><KpiFeedback intent="success">{notice}</KpiFeedback></div>}
      {personal && <>
        <nav aria-label="My training sections" className="flex min-w-0 flex-wrap gap-1 border-b border-border px-3 sm:px-5">
          {personalTabs.map(({ id, label, icon: Icon }) => <button
            key={id}
            type="button"
            aria-pressed={personalSection === id}
            onClick={() => selectPersonalSection(id)}
            className={`inline-flex min-h-11 items-center gap-2 border-b-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-primary ${personalSection === id ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          ><Icon className="size-4" aria-hidden="true" />{label}</button>)}
        </nav>
        <div className="border-b border-border px-4 py-3 sm:px-6">
          <p className="text-sm font-medium text-foreground">{personalSection === "browse" ? "Find your next training" : personalSection === "mine" ? "Track your enrollment and certificates" : "Explore the training schedule"}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{personalSection === "browse" ? "Upcoming sessions for the next 30 days. Request a place in a session that interests you." : personalSection === "mine" ? "Your enrolled sessions for the selected year. Check the status, give feedback after training, and download certificates when issued." : "Choose a date and calendar view to inspect scheduled training."}</p>
        </div>
      </>}
      <div className={personal ? "flex flex-wrap items-end gap-3 border-b border-border px-4 py-3 sm:px-6" : "mb-4 flex flex-wrap items-end gap-2"}>
        {(!personal || personalSection !== "browse") && <Field className={personal ? "w-48 shrink-0" : undefined} label={personal && personalSection === "mine" ? "Date in training year" : "Calendar date"}>
          {personal ? <DateInput
            aria-label={personalSection === "mine" ? "Date in training year" : "Calendar date"}
            className="!max-w-48"
            value={anchor}
            onValueChange={(value) => { if (value) setAnchor(value) }}
          /> : <Input
            aria-label="Calendar date"
            type="date"
            value={anchor}
            onChange={(_, data) => { if (data.value) setAnchor(data.value) }}
          />}
        </Field>}
        {personal && personalSection === "browse" && <p className="py-2 text-xs text-muted-foreground">Showing {new Date(`${range.from}T12:00:00Z`).toLocaleDateString("en-TZ", { timeZone: zone, day: "numeric", month: "short" })} – {new Date(`${range.to}T12:00:00Z`).toLocaleDateString("en-TZ", { timeZone: zone, day: "numeric", month: "short", year: "numeric" })}</p>}
        {personal && personalSection === "calendar" && <Field className="w-40 shrink-0" label="View">
          <KpiFluentSelect aria-label="Calendar view" className="w-40" value={view} onChange={(event) => setView(event.target.value as View)}>
            {views.filter((option) => option !== "Upcoming").map((option) => <option key={option} value={option}>{option === "Agenda" ? "List" : option}</option>)}
          </KpiFluentSelect>
        </Field>}
        {!personal && <div className="flex min-w-0 flex-wrap items-center gap-1" role="group" aria-label="Calendar view">
        {views.map((option) => (
          <Button
            key={option}
            appearance={view === option ? "primary" : "secondary"}
            aria-pressed={view === option}
            onClick={() => {
              if (option === "Upcoming") setAnchor(dayFormat.format(new Date()))
              setView(option)
            }}
          >
            {option}
          </Button>
        ))}
        </div>}
        {personal && <div className="ml-auto self-end">
          <Popover open={filtersOpen} onOpenChange={(_, data) => setFiltersOpen(data.open)} positioning="below-end">
            <PopoverTrigger disableButtonEnhancement>
              <Button
                type="button"
                size="small"
                appearance="transparent"
                icon={<Filter20Regular />}
                aria-label="Filter sessions"
                title="Filter sessions"
                aria-expanded={filtersOpen}
                className="!border-0 !bg-transparent !shadow-none text-primary"
              />
            </PopoverTrigger>
            <PopoverSurface aria-label="Filter training sessions" className="!w-[min(42rem,calc(100vw-1.5rem))] !max-h-[min(32rem,calc(100vh-2rem))] overflow-y-auto !p-4">
              {filterForm}
            </PopoverSurface>
          </Popover>
        </div>}
      </div>
      {!personal && <details className="mb-3 rounded border p-3"><summary>Calendar filters</summary>{filterForm}</details>}
      {personal && !loading && !error && <dl className="grid grid-cols-2 divide-x divide-y divide-border border-b border-border sm:grid-cols-4 sm:divide-y-0">
        {[
          ["Sessions in view", rows.length],
          ["Confirmed", rows.filter(row => row.participants.some(person => person.status === "CONFIRMED")).length],
          ["Completed", rows.filter(row => row.participants.some(person => person.status === "COMPLETED")).length],
          ["Training needs", needs.length],
        ].map(([label, count]) => <div key={label} className="px-4 py-3 sm:px-6"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 text-xl font-semibold tabular-nums text-foreground">{count}</dd></div>)}
      </dl>}
      {!personal && rows.length > 0 && (
        <dl className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Sessions on this page", rows.length],
            ["Scheduled", rows.filter(row => row.status === "SCHEDULED").length],
            ["Participations", rows.reduce((total, row) => total + (row.metrics?.participants ?? row.participants.length), 0)],
            ["Completions", rows.reduce((total, row) => total + (row.metrics?.completed ?? row.participants.filter(person => person.status === "COMPLETED").length), 0)],
          ].map(([label, count]) => <div key={label} className="rounded border p-3"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-lg font-semibold">{count}</dd></div>)}
        </dl>
      )}
      {!personal && (
        <div className="mb-4 flex flex-wrap gap-2">
          {can("configure") && (
            <>
              <Button onClick={() => open("PROVIDER", "New provider")}>
                New provider
              </Button>
              <Button onClick={() => open("PROGRAM", "New program version")}>
                New program version
              </Button>
            </>
          )}
          {can("budget") && (
            <Button onClick={() => open("BUDGET", "New training budget")}>
              New budget
            </Button>
          )}
          {can("manage") && (
            <Button
              appearance="primary"
              onClick={() => open("SESSION", "Schedule training")}
            >
              Schedule training
            </Button>
          )}
          {can("export") &&
            ["csv", "xlsx", "pdf"].map((format) => (
              <Button
                key={format}
                onClick={() =>
                  void download(
                    `report/${format}?${filterQuery}`,
                    `training-register.${format}`,
                  )
                }
              >
                Export {format.toUpperCase()}
              </Button>
            ))}
        </div>
      )}
      {!personal && can("configure") && <HrEvidenceProvider token={token} purpose="CREDENTIAL" />}
      {!personal && can("export") && <ManagementReportPreview token={token} query={filterQuery} options={[
        { value: "compliance", label: "Mandatory training compliance", endpoint: api + "/report" },
        { value: "hours", label: "Verified training hours", endpoint: api + "/report" },
        ...(can("read-feedback") ? [{ value: "effectiveness", label: "Training effectiveness", endpoint: api + "/report" }] : []),
      ]} />}
      {!personal && can("budget") && config.budgets.length > 0 && (
        <details className="mb-4">
          <summary>Budget balances</summary>
          <ul className="mt-2 space-y-1">
            {config.budgets.map((item) => (
              <li key={item.id}>
                {item.title} · {item.currency} {item.limit} limit ·{" "}
                {item.committed} committed · {item.spent} spent
              </li>
            ))}
          </ul>
        </details>
      )}
      {needs.length > 0 && (!personal || personalSection === "mine") && (
        <details className={personal ? "border-b border-border px-4 py-3 sm:px-6" : "mb-4 rounded-lg border p-3"}>
          <summary className="cursor-pointer text-sm font-medium">
            {personal ? <><CheckmarkCircle20Regular className="mr-2 inline size-4 text-primary" aria-hidden="true" />Training needs and renewals ({needs.length})</> : "Training needs and certificate renewals"}
          </summary>
          <ul className="mt-2 divide-y">
            {needs.map((item, index) => (
              <li
                className="py-2 text-sm"
                key={`${item.employeeId}-${item.programId}-${item.status}-${index}`}
              >
                {!personal && `${item.employeeName} · `}
                {item.program} · {statusText(item.status)}
                {item.dueOn && ` · ${item.dueOn}`}
                {item.sourceType && " · " + item.sourceType + " gap " + item.sourceCode}
                {!personal && can("manage") && item.status === "GAP_REVIEW" && (
                  <Button size="small" className="ml-2" onClick={() => {
                    open("GAP_REVIEW", "Review training recommendation")
                    setModal({ action: "GAP_REVIEW", title: "Review training recommendation", need: item })
                  }}>Review recommendation</Button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      {days.length > 0 && (
        <div
          aria-label={`${view} calendar`}
          className={personal ? "grid grid-cols-7 gap-px border-b border-border bg-border p-px" : "mb-4 grid grid-cols-2 gap-1 sm:grid-cols-7"}
        >
          {personal && ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((weekday) => <span key={weekday} className="bg-card px-1 py-1 text-center text-[10px] font-medium text-muted-foreground sm:text-xs">{weekday}</span>)}
          {Array.from({ length: leadingDays }, (_, index) => (
            <span
              aria-hidden="true"
              className={personal ? "min-h-10 bg-card" : "hidden sm:block"}
              key={`leading-${index}`}
            />
          ))}
          {days.map((day) => (
            <button
              key={day}
              type="button"
              aria-label={personal ? `${new Date(`${day}T12:00:00Z`).toLocaleDateString("en-TZ", { timeZone: zone, weekday: "long", day: "numeric", month: "long", year: "numeric" })}${group.has(day) ? `, ${group.get(day)!.length} training sessions` : ", no training sessions"}` : undefined}
              className={personal ? `min-h-10 min-w-0 px-1 py-1 text-left text-xs hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary sm:min-h-12 sm:px-2 ${day === anchor ? "bg-primary/10 text-primary" : "bg-card"}` : "min-h-12 rounded border p-2 text-left text-sm hover:bg-muted"}
              onClick={() => {
                setAnchor(day)
                setView("Day")
              }}
            >
              <time dateTime={day}>
                {personal ? Number(day.slice(-2)) : new Date(`${day}T12:00:00Z`).toLocaleDateString("en-TZ", {
                  timeZone: zone,
                  weekday: "short",
                  day: "numeric",
                })}
              </time>
              {group.has(day) && (
                <span className={personal ? "block truncate text-[10px] font-medium text-primary sm:text-xs" : "block font-medium"}>
                  {personal ? `${group.get(day)!.length} session${group.get(day)!.length === 1 ? "" : "s"}` : <>{group.get(day)!.length} scheduled {group.get(day)!.length === 1 ? "item" : "items"}</>}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
      {(page > 1 || hasNextPage || linkedParticipant > 0) && (
        <nav aria-label="Training calendar pages" className={personal ? "flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 text-sm sm:px-6" : "my-3 flex flex-wrap items-center gap-3"}>
          {linkedParticipant > 0 ? <Button onClick={() => setLinkedParticipant(0)}>Show all sessions</Button> : <>
            <Button disabled={page === 1} onClick={() => setPagination({ filters: filterQuery, page: page - 1 })}>Previous page</Button>
            <span aria-live="polite">Page {page}</span>
            <Button disabled={!hasNextPage} onClick={() => setPagination({ filters: filterQuery, page: page + 1 })}>Next page</Button>
          </>}
        </nav>
      )}
      {loading && personal && <p role="status" className="px-4 py-8 text-sm text-muted-foreground sm:px-6">Loading training sessions…</p>}
      {!loading && !error && rows.length === 0 && (
        <p className={personal ? "px-4 py-8 text-sm text-muted-foreground sm:px-6" : "text-sm text-muted-foreground"}>
          {personal ? emptyMessage : "No training sessions in this period. Try another date or view."}
        </p>
      )}
      {personal && rows.length > 0 && <div className="flex items-baseline justify-between gap-3 border-b border-border px-4 py-3 sm:px-6"><h2 className="text-sm font-semibold text-foreground">{personalSection === "mine" ? "My enrolled sessions" : "Training sessions"}</h2><span className="text-xs text-muted-foreground">{rows.length} on this page</span></div>}
      <div className={personal ? "divide-y divide-border" : "grid gap-3"}>
        {rows.map((row) => (
          <article key={row.id} className={personal ? "px-4 py-4 sm:px-6" : "rounded-lg border bg-card p-4"}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="flex items-center gap-2 font-semibold text-foreground">
                  {personal && <BookOpen20Regular className="size-5 shrink-0 text-primary" aria-hidden="true" />}
                  {row.program?.title ?? `Training session ${row.id}`}
                </h2>
                <p className={personal ? "mt-1 flex items-center gap-1.5 text-sm text-muted-foreground" : "text-sm"}>
                  {personal && <CalendarLtr20Regular className="size-4 shrink-0" aria-hidden="true" />}
                  {dateFormat.format(new Date(row.startsAt))} –{" "}
                  {dateFormat.format(new Date(row.endsAt))}
                </p>
                {personal ? <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  {row.venue && <span className="inline-flex items-center gap-1"><Location20Regular className="size-4" aria-hidden="true" />{row.venue}</span>}
                  {row.trainer && <span className="inline-flex items-center gap-1"><Person20Regular className="size-4" aria-hidden="true" />{row.trainer}</span>}
                  <Badge appearance="outline" color={row.status === "SCHEDULED" ? "informative" : row.status === "COMPLETED" ? "success" : "subtle"}>{statusText(row.status)}</Badge>
                  {row.program?.mandatory && <Badge appearance="outline" color="warning">Mandatory</Badge>}
                </div> : <p className="text-sm text-muted-foreground">{row.venue} · {row.trainer} · {statusText(row.status)}{row.program?.mandatory ? " · Mandatory" : ""}</p>}
              </div>
              <div className="flex flex-wrap gap-1">
                {personal &&
                  row.status === "SCHEDULED" &&
                  new Date(row.startsAt) > new Date() &&
                  row.participants.every(
                    ({ status }) => status === "WITHDRAWN",
                  ) && (
                    <Button
                      size="small"
                      icon={<CalendarAdd20Regular />}
                      disabled={busy}
                      onClick={() =>
                        void save(() => post(`sessions/${row.id}/request`))
                      }
                    >
                      Request a place
                    </Button>
                  )}
                {row.meetingUrl && (
                  <a
                    className="inline-flex min-h-8 items-center gap-1 self-center text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
                    href={row.meetingUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {personal && <Open20Regular className="size-4" aria-hidden="true" />}
                    Join session
                  </a>
                )}
                {!personal && can("manage") && row.status === "DRAFT" && (
                  <Button
                    onClick={() =>
                      void save(() => decideSession(row, "SUBMIT"))
                    }
                  >
                    Submit
                  </Button>
                )}
                {!personal &&
                  can("approve") &&
                  row.status === "PENDING_APPROVAL" && (
                    <>
                      <Button
                        onClick={() =>
                          void save(() => decideSession(row, "APPROVE"))
                        }
                      >
                        Approve
                      </Button>
                      <Button
                        onClick={() =>
                          open("RETURN", "Return for changes", row)
                        }
                      >
                        Return
                      </Button>
                    </>
                  )}
                {!personal &&
                  can("manage") &&
                  ["DRAFT", "SCHEDULED"].includes(row.status) && (
                    <Button
                      onClick={() =>
                        open("RESCHEDULE", "Reschedule training", row)
                      }
                    >
                      Reschedule
                    </Button>
                  )}
                {!personal &&
                  can("manage") &&
                  !["COMPLETED", "CANCELLED"].includes(row.status) && (
                    <Button
                      onClick={() => open("CANCEL", "Cancel training", row)}
                    >
                      Cancel
                    </Button>
                  )}
                {!personal &&
                  can("manage") &&
                  row.status === "SCHEDULED" &&
                  (new Date(row.endsAt) > new Date() ? (
                    <Button
                      onClick={() => open("ASSIGN", "Assign participants", row)}
                    >
                      Assign employees
                    </Button>
                  ) : (
                    <Button
                      onClick={() =>
                        open("FINISH", "Close training session", row)
                      }
                    >
                      Complete session
                    </Button>
                  ))}
              </div>
            </div>
            {row.materialReference && (
              <p className="mt-1 text-sm">
                Materials reference {row.materialReference}
              </p>
            )}
            {row.participants.length > 0 && (
              <ul className="mt-3 divide-y border-t">
                {row.participants.map((person) => (
                  <li
                    key={person.id}
                    id={`training-participant-${person.id}`}
                    className={`flex flex-wrap items-center justify-between gap-2 py-2${linkedParticipant === person.id ? " bg-muted" : ""}`}
                  >
                    <div className="text-sm">
                      {personal ? <div className="flex flex-wrap items-center gap-2"><Badge appearance="outline" color={person.status === "CONFIRMED" || person.status === "COMPLETED" ? "success" : person.status === "REQUESTED" || person.status === "WAITLISTED" ? "warning" : "subtle"}>{statusText(person.status)}</Badge>{person.status === "REQUESTED" && <span className="text-xs text-muted-foreground">Awaiting a decision</span>}</div> : <p>{person.employeeName} · {statusText(person.status)}</p>}
                      {person.baselineScore != null && person.followupScore != null && (
                        <p className="text-muted-foreground">
                          Performance before training {person.baselineScore}% · Follow-up {person.followupScore}%
                        </p>
                      )}
                      {person.learnerSatisfaction != null && <p className="text-muted-foreground">Satisfaction {person.learnerSatisfaction}/5</p>}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {!personal &&
                        can("approve") &&
                        ["REQUESTED", "WAITLISTED"].includes(person.status) && (
                          <Button
                            size="small"
                            icon={<CheckmarkCircle20Regular />}
                            disabled={busy}
                            onClick={() =>
                              void save(() => decidePerson(person, "CONFIRM"))
                            }
                          >
                            Confirm place
                          </Button>
                        )}
                      {personal &&
                        !person.mandatory &&
                        ["REQUESTED", "WAITLISTED", "CONFIRMED"].includes(
                          person.status,
                        ) && (
                          <Button
                            size="small"
                            icon={<Dismiss20Regular />}
                            disabled={busy}
                            onClick={() =>
                              void save(() => decidePerson(person, "WITHDRAW"))
                            }
                          >
                            Withdraw
                          </Button>
                        )}
                      {!personal &&
                        can("approve") && person.status === "PENDING_COMPLETION" && (
                          <Button size="small" onClick={() => open("APPROVE_COMPLETION", "Approve training completion", row, person)}>
                            Approve completion
                          </Button>
                        )}
                      {!personal &&
                        can("verify") &&
                        row.status === "SCHEDULED" &&
                        new Date(row.endsAt) <= new Date() &&
                        person.status === "CONFIRMED" && (
                          <Button
                            size="small"
                            onClick={() =>
                              open(
                                "ATTENDANCE",
                                "Record verified attendance",
                                row,
                                person,
                              )
                            }
                          >
                            Attendance
                          </Button>
                        )}
                      {!personal &&
                        can("verify") &&
                        person.status === "ATTENDED" && (
                          <Button
                            size="small"
                            onClick={() =>
                              open("ASSESS", "Record assessment", row, person)
                            }
                          >
                            Assessment
                          </Button>
                        )}
                      {!personal &&
                        can("verify") &&
                        row.status === "SCHEDULED" &&
                        [
                          "ATTENDED",
                          "COMPLETED",
                          "PARTIAL",
                          "FAILED",
                          "ABSENT",
                          "PENDING_COMPLETION",
                        ].includes(person.status) && (
                          <Button
                            size="small"
                            onClick={() =>
                              open(
                                "CORRECT",
                                "Reopen attendance outcome",
                                row,
                                person,
                              )
                            }
                          >
                            Correct
                          </Button>
                        )}
                      {["COMPLETED", "PARTIAL", "FAILED"].includes(
                        person.status,
                      ) &&
                        (personal
                          ? !person.learnerFeedback
                          : can("verify") && !(person.hasManagerFeedback ?? person.managerFeedback)) && (
                          <Button
                            size="small"
                            icon={personal ? <Comment20Regular /> : undefined}
                            onClick={() =>
                              open(
                                personal
                                  ? "LEARNER_FEEDBACK"
                                  : "MANAGER_FEEDBACK",
                                "Training feedback",
                                row,
                                person,
                              )
                            }
                          >
                            Add feedback
                          </Button>
                        )}
                      {!personal &&
                        can("certify") &&
                        person.status === "COMPLETED" &&
                        !person.certificates.some(
                          ({ revokedAt }) => !revokedAt,
                        ) && (
                          <Button
                            size="small"
                            onClick={() =>
                              open(
                                "ISSUE",
                                "Issue training certificate",
                                row,
                                person,
                              )
                            }
                          >
                            Issue certificate
                          </Button>
                        )}
                      {person.certificates
                        .filter(({ revokedAt }) => !revokedAt)
                        .map((certificate) => (
                          <React.Fragment key={certificate.id}>
                            {(personal || can("certify")) && (
                              <Button
                                size="small"
                                icon={<ArrowDownload20Regular />}
                                onClick={() =>
                                  void download(
                                    `certificates/${certificate.id}/download`,
                                    `TRN-${certificate.id}.pdf`,
                                  )
                                }
                              >
                                Certificate
                                {certificate.expiresOn
                                  ? ` · ${certificate.expiresOn}`
                                  : ""}
                              </Button>
                            )}
                            {!personal && can("certify") && (
                              <Button
                                size="small"
                                onClick={() =>
                                  open(
                                    "REVOKE",
                                    "Revoke training certificate",
                                    row,
                                    person,
                                    certificate,
                                  )
                                }
                              >
                                Revoke
                              </Button>
                            )}
                          </React.Fragment>
                        ))}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </article>
        ))}
      </div>
      <AppDrawer
        open={modal !== null}
        title={modal?.title ?? "Training"}
        onOpenChange={(visible) => {
          if (!visible) setModal(null)
        }}
        busy={busy}
        size="lg"
      >
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          {error && modal && <KpiFeedback intent="error">{error}</KpiFeedback>}
          {modal?.action === "PROVIDER" && (
            <>
              {field("name", "Provider name")}
              {field("email", "Email", "email", false)}
              {field("reference", "Reference", "text", false)}
            </>
          )}
          {modal?.action === "PROGRAM" && (
            <>
              {field("code", "Program code")}
              {field("title", "Title")}
              {field("category", "Category")}
              {field("objectives", "Learning objectives")}
              {selectRows(
                "providerId",
                "Provider",
                config.providers.map(({ id, name }) => ({ id, title: name })),
              )}
              {field("effectiveFrom", "Effective from", "date")}
              {field("minimumAttendance", "Minimum attendance (%)", "number")}
              {field("passMark", "Pass mark (%)", "number", false)}
              {choice("requiresCompletionApproval", "Require an independent completion approver", [
                { value: "yes", label: "Yes" }, { value: "no", label: "No" },
              ], false)}
              {field(
                "certificateMonths",
                "Certificate validity (months)",
                "number",
                false,
              )}
              {field("targetPositionId", "Target position ID", "number", false)}
              {field("kpiGapCode", "KPI code for a training recommendation", "text", false)}
              {values.kpiGapCode && field("kpiGapMinimum", "Minimum KPI achievement (%)", "number")}
              {field("competencyGapCode", "Competency code for a training recommendation", "text", false)}
              {values.competencyGapCode && field("competencyGapMinimum", "Minimum competency achievement (%)", "number")}
              {field(
                "qualificationRequired",
                "Prerequisite qualification",
                "text",
                false,
              )}
              {choice(
                "mandatory",
                "Mandatory",
                [
                  { value: "yes", label: "Yes" },
                  { value: "no", label: "No" },
                ],
                false,
              )}
            </>
          )}
          {modal?.action === "BUDGET" && (
            <>
              {field("title", "Budget title")}
              {field("startsOn", "From", "date")}
              {field("endsOn", "Through", "date")}
              {field("currency", "Currency")}
              {field("limit", "Approved limit")}
            </>
          )}
          {modal?.action === "SESSION" && (
            <>
              {selectRows(
                "programId",
                "Program revision",
                config.programs.map((program) => ({
                  ...program,
                  title: `${program.title} (v${program.revision})`,
                })),
              )}
              {scheduleFields()}
              {choice(
                "delivery",
                "Delivery",
                ["CLASSROOM", "ONLINE", "HYBRID", "ON_THE_JOB", "EXTERNAL"].map(
                  (option) => ({ value: option, label: statusText(option) }),
                ),
              )}
              {field("venue", "Venue or platform")}
              {field("trainer", "Trainer")}
              {field("meetingUrl", "Meeting URL", "url", false)}
              {field("materialReference", "Materials reference", "text", false)}
              {field("capacity", "Capacity", "number")}
              {selectRows("budgetId", "Budget", config.budgets, false)}
              {field("estimatedCost", "Estimated cost")}
              {field(
                "occurrenceCount",
                "Number of occurrences",
                "number",
                false,
              )}
              {field(
                "repeatEveryWeeks",
                "Repeat every (weeks)",
                "number",
                false,
              )}
            </>
          )}
          {modal?.action === "RESCHEDULE" && (
            <>
              {scheduleFields()}
              {reason("Rescheduling reason")}
            </>
          )}
          {modal?.action === "ASSIGN" && (
            <>
              <KpiSearchSelect
                label="Employee"
                value={employee}
                load={loadEmployees}
                onChange={setEmployee}
                fluentDropdown
              />
              <Button
                type="button"
                disabled={!employee || employees.includes(Number(employee))}
                onClick={() => setEmployees([...employees, Number(employee)])}
              >
                Add employee
              </Button>
              <ul>
                {employees.map((id) => (
                  <li key={id} className="flex items-center gap-2">
                    Employee #{id}
                    <Button
                      type="button"
                      size="small"
                      onClick={() =>
                        setEmployees(employees.filter((value) => value !== id))
                      }
                    >
                      Remove
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {modal?.action === "ATTENDANCE" && (
            <>
              <p className="text-sm">
                Leave both times blank to record an absence.
              </p>
              {field(
                "verifiedFrom",
                "Verified arrival (EAT)",
                "datetime-local",
                false,
              )}
              {field(
                "verifiedTo",
                "Verified departure (EAT)",
                "datetime-local",
                false,
              )}
            </>
          )}
          {modal?.action === "ASSESS" &&
            field("score", "Assessment score (%)", "number")}
          {modal?.action === "FINISH" &&
            field(
              "actualCost",
              "Actual cost",
              "text",
              Boolean(modal.session?.budgetId),
            )}
          {modal?.action === "ISSUE" &&
            field(
              "qualificationId",
              "Related professional qualification ID",
              "number",
              false,
            )}
          {modal?.action === "GAP_REVIEW" && (
            <>
              <p>{modal.need?.employeeName} · {modal.need?.program}</p>
              {choice("gapDecision", "Decision", [
                { value: "APPROVED", label: "Approve recommendation" },
                { value: "DISMISSED", label: "Dismiss recommendation" },
              ])}
              {reason("Review reason")}
            </>
          )}
          {modal &&
            ["RETURN", "CANCEL", "CORRECT", "REVOKE"].includes(modal.action) &&
            reason("Reason")}
          {modal &&
            ["LEARNER_FEEDBACK", "MANAGER_FEEDBACK"].includes(modal.action) &&
            reason("Feedback")}
          {modal?.action === "LEARNER_FEEDBACK" &&
            field("learnerSatisfaction", "Satisfaction (1–5)", "number", false)}
          {modal?.action === "MANAGER_FEEDBACK" && (
            <>
              {field("baselineScore", "Pre-training performance (%)", "number", false)}
              {field("followupScore", "Follow-up performance (%)", "number", false)}
            </>
          )}
          <Button
            type="submit"
            appearance="primary"
            disabled={
              busy || (modal?.action === "ASSIGN" && employees.length === 0)
            }
          >
            Save
          </Button>
        </form>
      </AppDrawer>
    </>
  )
  if (personal) return <PageShell spacing="tight" className="overflow-hidden">
    <PageShellHeader title="My Training" description="Your sessions, training needs and certificates" icon={CalendarLtr20Regular} dense />
    <PageShellBody flush>{content}</PageShellBody>
  </PageShell>
  return <KpiPage title="Training and development" icon={CalendarLtr24Regular}>{content}</KpiPage>
}
