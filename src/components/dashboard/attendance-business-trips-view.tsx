"use client"

import { FluentLoadingIndicator } from "@/components/common/FluentLoadingIndicator"
import * as React from "react"
import Link from "next/link"
import { Input } from "@/components/ui/input"
import { AccessSkeleton } from "@/components/ui/access-skeleton"
import { Add16Regular, ArrowClockwise16Regular } from "@fluentui/react-icons"
import { Airplane20Regular, AirplaneTakeOff20Regular, CheckmarkCircle20Regular } from "@fluentui/react-icons"
import { AppDrawer } from "@/components/ui/app-drawer"
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell"
import { ProfileRecordViewToggle, type ProfileRecordView } from "@/components/dashboard/employee-profile/profile-record-views"
import { DutyFieldTools, DutyManageMenu } from "@/components/dashboard/official-duty-menus"
import { StatusChip } from "@/components/dashboard/talent-visuals"
import { Button } from "@/components/ui/button"
import { DateInput } from "@/components/ui/date-input"
import { FluentSelect } from "@/components/ui/fluent-select"
import { FormField } from "@/components/ui/form-field"
import { ResizableTable, type Column } from "@/components/ui/resizable-table"
import { DatePickerPresets } from "@/components/ui/date-picker-presets"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import {
  approveAttendanceBusinessTrip,
  cancelAttendanceWorkFromHomeRequest,
  cancelManagedAttendanceWorkFromHomeRequest,
  createAttendanceWorkFromHomeRequest,
  listAttendanceWorkFromHomeRequests,
  listTeamAttendanceWorkFromHomeRequests,
  reviewAttendanceWorkFromHomeRequest,
  cancelAttendanceBusinessTrip,
  createAttendanceBusinessTrip,
  listAllAttendanceBusinessTrips,
  listAllEmployees,
  listManagerFieldVisitPlans,
  getCurrentEmployee,
  rejectAttendanceBusinessTrip,
  reviewManagerFieldVisitPlan,
  submitAttendanceBusinessTrip,
  updateAttendanceBusinessTrip,
  type AdminRecord,
} from "@/lib/admin-api"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import {
  WORK_FROM_HOME_TEAM_PERMISSION,
  canAccessDashboardRoute,
  canReviewDutyRequests,
  canReviewFieldVisitPlans,
  canReviewWorkFromHomeRequests,
  canPerformPermission,
} from "@/lib/dashboard-permissions"
import {
  getOfficialDutySessionEmployeeId,
  readWorkFromHomeRequests,
  workFromHomeError,
  workFromHomeStatusLabel,
  workFromHomeUsage,
  type WorkFromHomeRequest,
} from "@/lib/official-duty-requests"
import { showErrorAlert } from "@/lib/error-alert"
import { showSuccessAlert } from "@/lib/success-alert"
import { readStoredSessionTokens } from "@/lib/session-client"


type EmployeeOption = {
  id: number
  label: string
}

const OFFICIAL_DUTY_TYPES = [
  { value: "BUSINESS_TRIP", label: "Business Trip" },
  { value: "FIELD_VISIT", label: "Field Visit" },
  { value: "TRAINING", label: "Training" },
  { value: "CONFERENCE", label: "Conference" },
  { value: "WORK_FROM_HOME", label: "Work from Home" },
] as const

type ActivityType = (typeof OFFICIAL_DUTY_TYPES)[number]["value"]

function activityType(value: unknown): ActivityType {
  return OFFICIAL_DUTY_TYPES.find((type) => type.value === value)?.value ?? "BUSINESS_TRIP"
}

function activityLabel(value: unknown) {
  return OFFICIAL_DUTY_TYPES.find((type) => type.value === activityType(value))?.label
}

function localTime(value: unknown) {
  if (typeof value !== "string") return ""
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  return [date.getHours(), date.getMinutes()].map((part) => String(part).padStart(2, "0")).join(":")
}

type TripFormState = {
  activityType: ActivityType
  location: string
  organizer: string
  fieldStart: string
  fieldEnd: string
  employeeId: number | null
  startDate: string
  endDate: string
  reason: string
  submit: boolean
}

type TripActionKind = "submit" | "approve" | "reject" | "return" | "cancel"
type TripStatus = "draft" | "submitted" | "approved" | "rejected" | "cancelled"

const TRIP_ACTION_LABELS = {
  submit: { title: "Send for approval", button: "Send" },
  approve: { title: "Approve activity", button: "Approve" },
  reject: { title: "Reject activity", button: "Reject" },
  return: { title: "Return for changes", button: "Return for changes" },
  cancel: { title: "Cancel request", button: "Cancel request" },
}

const EMPTY_FORM: TripFormState = {
  activityType: "BUSINESS_TRIP",
  location: "",
  organizer: "",
  fieldStart: "",
  fieldEnd: "",
  employeeId: null,
  startDate: "",
  endDate: "",
  reason: "",
  submit: true,
}

function asRecord(value: unknown): AdminRecord | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as AdminRecord)
    : null
}

function readStoredToken() {
  return readStoredSessionTokens().accessToken
}

function readString(row: AdminRecord | null, keys: string[], fallback = "-") {
  if (!row) {
    return fallback
  }
  for (const key of keys) {
    const value = row[key]
    if (typeof value === "string" && value.trim()) {
      return value.trim()
    }
    if (typeof value === "number" && Number.isFinite(value)) {
      return String(value)
    }
  }
  return fallback
}

function readNumber(row: AdminRecord | null, keys: string[]) {
  if (!row) {
    return null
  }
  for (const key of keys) {
    const value = row[key]
    if (typeof value === "number" && Number.isFinite(value)) {
      return value
    }
    if (typeof value === "string" && value.trim() && !Number.isNaN(Number(value))) {
      return Number(value)
    }
  }
  return null
}

function getTripId(row: AdminRecord | null) {
  const id = readNumber(row, ["id", "business_trip_id"])
  return id === null ? "" : String(id)
}

function isRemoteRequest(row: AdminRecord | null) {
  return row?.activity_type === "WORK_FROM_HOME"
}

function requestKey(row: AdminRecord) {
  if (isRemoteRequest(row)) return "remote:" + getTripId(row)
  return row.field_managed && row.field_plan_id
    ? "plan:" + String(row.field_plan_id)
    : "duty:" + getTripId(row)
}

function remoteRecord(row: AdminRecord | null): WorkFromHomeRequest | null {
  return isRemoteRequest(row) ? row as unknown as WorkFromHomeRequest : null
}

function fieldVisitHref(row: AdminRecord, own: boolean) {
  const plan = readNumber(row, ["field_plan_id"])
  if (!plan) return undefined
  if (!own) return "/dashboard/official-duty/field/visits?plan=" + plan
  const approved = ["APPROVED", "IN_PROGRESS", "COMPLETED", "LOCKED"].includes(String(row.field_plan_status))
  return "/dashboard/official-duty/my-field/" + (approved ? "visits" : "plans") + "?plan=" + plan
}

function getTripStatus(row: AdminRecord | null): TripStatus | "" {
  const raw = readString(row, ["status"], "").toLowerCase()
  if (isRemoteRequest(row) && raw === "pending") return "submitted"
  if (
    raw === "draft" ||
    raw === "submitted" ||
    raw === "approved" ||
    raw === "rejected" ||
    raw === "cancelled"
  ) {
    return raw
  }
  return ""
}

function formatDateOnly(value: unknown) {
  if (typeof value !== "string" || !value.trim()) {
    return "-"
  }
  const trimmed = value.trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const datePart = trimmed.slice(0, 10)
    const [year, month, day] = datePart.split("-").map(Number)
    const date = new Date(year, month - 1, day)
    if (!Number.isNaN(date.getTime())) {
      return new Intl.DateTimeFormat("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }).format(date)
    }
  }
  const date = new Date(trimmed)
  if (Number.isNaN(date.getTime())) {
    return trimmed
  }
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date)
}

function getStatusMeta(value: unknown) {
  const raw = typeof value === "string" ? value.trim() : ""
  const normalized = raw.toLowerCase()

  if (normalized === "approved") {
    return { label: "Approved", className: "text-emerald-700" }
  }
  if (normalized === "rejected") {
    return { label: "Rejected", className: "text-rose-700" }
  }
  if (normalized === "cancelled") {
    return { label: "Cancelled", className: "text-slate-500" }
  }
  if (normalized === "submitted") {
    return { label: "Awaiting approval", className: "text-amber-700" }
  }
  if (normalized === "draft") {
    return { label: "Draft", className: "text-slate-600" }
  }

  return { label: raw || "—", className: "text-slate-700" }
}

function getEmployeeLabel(row: AdminRecord | null, employeeLabels: Map<number, string>) {
  const nestedEmployee = asRecord(row?.employee)
  const nestedUser = asRecord(nestedEmployee?.user) ?? asRecord(row?.user)
  const explicit =
    readString(row, ["employee_name", "full_name", "employee_full_name"], "") ||
    readString(nestedEmployee, ["full_name", "name"], "") ||
    readString(nestedUser, ["full_name", "name"], "")
  if (explicit && explicit !== "-") {
    return explicit
  }

  const firstName =
    readString(row, ["first_name", "firstName"], "") ||
    readString(nestedEmployee, ["first_name", "firstName"], "") ||
    readString(nestedUser, ["first_name", "firstName"], "")
  const lastName =
    readString(row, ["last_name", "lastName"], "") ||
    readString(nestedEmployee, ["last_name", "lastName"], "") ||
    readString(nestedUser, ["last_name", "lastName"], "")
  const composed = [firstName, lastName].filter((part) => part && part !== "-").join(" ").trim()
  if (composed) {
    return composed
  }

  const employeeId = readNumber(row, ["employee_id", "user_id"])
  return employeeId === null ? "Employee" : employeeLabels.get(employeeId) ?? `Employee #${employeeId}`
}

function buildEmployeeOptions(rows: AdminRecord[]): EmployeeOption[] {
  return rows
    .map<EmployeeOption | null>((row) => {
      const id = readNumber(row, ["id", "employee_id", "employeeId"])
      if (id === null) {
        return null
      }
      const fullName =
        readString(row, ["employee_name", "full_name", "fullName", "display_name", "displayName"], "") ||
        [readString(row, ["first_name", "firstName"], ""), readString(row, ["last_name", "lastName"], "")]
          .filter((part) => part && part !== "-")
          .join(" ")
          .trim()
      return { id, label: fullName || `Employee ${id}` }
    })
    .filter((option): option is EmployeeOption => option !== null)
}

function tripDateRange(row: AdminRecord) {
  const start = formatDateOnly(row.start_date ?? row.startDate ?? row.from_date)
  const end = formatDateOnly(row.end_date ?? row.endDate ?? row.to_date)
  return start === end ? start : `${start} – ${end}`
}

export function AttendanceBusinessTripsView({
  initialType,
  createInitially = false,
  approvals = false,
  initialView = "mine",
  initialRequest,
}: {
  initialType?: string
  createInitially?: boolean
  approvals?: boolean
  initialView?: "mine" | "team"
  initialRequest?: string
}) {
  const actor = useDashboardActor()
  const [trips, setTrips] = React.useState<AdminRecord[]>([])
  const [employees, setEmployees] = React.useState<AdminRecord[]>([])
  const [selectedTrip, setSelectedTrip] = React.useState<AdminRecord | null>(null)
  const [detailsOpen, setDetailsOpen] = React.useState(false)

  const [statusFilter, setStatusFilter] = React.useState("all")
  const [typeFilter, setTypeFilter] = React.useState(initialType ? activityType(initialType) as string : "all")
  const [ownEmployeeId, setOwnEmployeeId] = React.useState<number | null>(null)
  const [identityLoaded, setIdentityLoaded] = React.useState(false)
  const [requestView, setRequestView] = React.useState(initialView)
  const openedInitialRequest = React.useRef(false)
  const loadGeneration = React.useRef(0)
  const [dateFrom, setDateFrom] = React.useState("")
  const [dateTo, setDateTo] = React.useState("")
  const [searchInput, setSearchInput] = React.useState("")
  const [employeeFilterId, setEmployeeFilterId] = React.useState<number | null>(null)

  const [loading, setLoading] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const [dialogOpen, setDialogOpen] = React.useState(createInitially)
  const [recordView, setRecordView] = React.useState<ProfileRecordView>("list")
  const [editingTripId, setEditingTripId] = React.useState<string | null>(null)
  const [form, setForm] = React.useState<TripFormState>({ ...EMPTY_FORM, activityType: activityType(initialType) })
  const [actionDialogOpen, setActionDialogOpen] = React.useState(false)
  const [pendingAction, setPendingAction] = React.useState<TripActionKind | null>(null)
  const [actionTrip, setActionTrip] = React.useState<AdminRecord | null>(null)
  const [actionNote, setActionNote] = React.useState("")

  const permissions = actor.permissionLabels
  const canRead = canPerformPermission(permissions, "attendance_business_trips:read")
  const canCreateDuty = canPerformPermission(permissions, "attendance_business_trips:create")
  const canUpdate = canPerformPermission(permissions, "attendance_business_trips:update")
  const canApprove = canReviewDutyRequests(permissions)
  const canCancel = canPerformPermission(permissions, "attendance_business_trips:cancel")
  const canReadRemoteCompany = canPerformPermission(permissions, "attendance_processing:read")
  const canReviewRemoteCompany = canReadRemoteCompany &&
    canPerformPermission(permissions, "attendance_processing:execute")
  const canReadRemoteTeam = canPerformPermission(permissions, WORK_FROM_HOME_TEAM_PERMISSION)
  const canReviewRemote = canReviewWorkFromHomeRequests(permissions)
  const canReviewField = canReviewFieldVisitPlans(permissions)
  const canViewTeamField = canAccessDashboardRoute("/dashboard/official-duty/field/visits", permissions, actor.accessMode)
  const hasDutyTeamScope = permissions.some((label) =>
    ["data_scope:company", "data_scope:team", "data_scope:direct_reports", "data_scope:department", "data_scope:branch"].includes(label),
  )
  const canView = actor.ready && (!approvals || canApprove || canReviewRemote || canReviewField)
  const canRequestRemote = ownEmployeeId !== null || actor.accessMode === "employee"
  const canViewTeam = (canRead && hasDutyTeamScope) || canReadRemoteCompany || canReadRemoteTeam || canViewTeamField
  const teamView = approvals || (requestView === "team" && canViewTeam)
  const loadingIdentity = actor.ready && !identityLoaded
  const canAssignDuty = !approvals && teamView && canCreateDuty && hasDutyTeamScope
  const canCreate = !approvals && identityLoaded && (canRequestRemote || (canCreateDuty && (ownEmployeeId !== null || canAssignDuty)))
  const requestTypes = OFFICIAL_DUTY_TYPES.filter((type) =>
    type.value === "WORK_FROM_HOME" ? canRequestRemote && !editingTripId :
      (canCreateDuty && (ownEmployeeId !== null || canAssignDuty)) || Boolean(editingTripId),
  )
  const defaultType = requestTypes.some((type) => type.value === form.activityType)
    ? form.activityType
    : requestTypes[0]?.value ?? "BUSINESS_TRIP"
  const requestFormId = React.useId()

  const employeeOptions = React.useMemo(() => buildEmployeeOptions(employees), [employees])
  const employeeLabels = React.useMemo(() => new Map(employeeOptions.map(({ id, label }) => [id, label])), [employeeOptions])
  const employeeSelectOptions = React.useMemo(
    () => employeeOptions.map((option) => ({ value: String(option.id), label: option.label })),
    [employeeOptions],
  )

  const statusCounts = React.useMemo(() => {
    return {
      submitted: trips.filter((row) => getTripStatus(row) === "submitted").length,
      approved: trips.filter((row) => getTripStatus(row) === "approved").length,
    }
  }, [trips])

  const visibleTrips = React.useMemo(() => {
    const query = searchInput.trim().toLowerCase()
    return trips.filter((row) => {
      const own = isRemoteRequest(row) ? Boolean(row.remote_own) :
        ownEmployeeId !== null && readNumber(row, ["employee_id"]) === ownEmployeeId
      if (teamView === own) return false
      const status = getTripStatus(row)
      if (typeFilter !== "all" && activityType(row.activity_type) !== typeFilter) return false
      if (statusFilter !== "all" && status !== statusFilter) return false
      if (employeeFilterId != null) {
        const nestedEmployee = asRecord(row.employee)
        const id =
          readNumber(row, ["employee_id", "employeeId"]) ??
          readNumber(nestedEmployee, ["id", "employee_id"])
        if (id !== employeeFilterId) return false
      }
      const start = readString(row, ["start_date", "startDate", "from_date"], "").slice(0, 10)
      const end = readString(row, ["end_date", "endDate", "to_date"], "").slice(0, 10)
      if (dateFrom && end && end < dateFrom) return false
      if (dateTo && start && start > dateTo) return false
      if (!query) return true
      return [
        getEmployeeLabel(row, employeeLabels),
        activityLabel(row.activity_type),
        readString(row, ["location", "organizer"], ""),
        readString(row, ["reason", "notes", "description"], ""),
        status,
        tripDateRange(row),
      ]
        .join(" ")
        .toLowerCase()
        .includes(query)
    })
  }, [dateFrom, dateTo, employeeFilterId, employeeLabels, searchInput, statusFilter, trips, typeFilter, ownEmployeeId, teamView])

  const workFromHome = defaultType === "WORK_FROM_HOME"
  const canContinueWho = workFromHome ? canRequestRemote : form.employeeId != null
  const fieldVisit = defaultType === "FIELD_VISIT"
  const organizerRequired = !workFromHome && defaultType !== "BUSINESS_TRIP"
  const canContinueWhen = Boolean(form.startDate && form.endDate && form.endDate >= form.startDate &&
    (!fieldVisit || (form.startDate === form.endDate && form.fieldStart && form.fieldEnd > form.fieldStart)))
  const selectedEmployeeLabel =
    workFromHome ? "Me" : employeeOptions.find((option) => option.id === form.employeeId)?.label || (form.employeeId ? "Me" : "Not selected")

  const loadTrips = React.useCallback(async () => {
    const generation = ++loadGeneration.current
    const token = readStoredToken()
    if (!token) {
      setError("Sign in again to load requests.")
      setTrips([])
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    const includeDuty = canRead && typeFilter !== "WORK_FROM_HOME" &&
      (approvals ? canApprove : teamView ? hasDutyTeamScope : ownEmployeeId !== null)
    const includeRemote = typeFilter === "all" || typeFilter === "WORK_FROM_HOME"
    const includePlans = approvals && canReviewField && (typeFilter === "all" || typeFilter === "FIELD_VISIT")
    const results = await Promise.allSettled([
      includeDuty ? listAllAttendanceBusinessTrips(token, {
        page: 1,
        limit: 100,
        employee_id: teamView ? undefined : ownEmployeeId ?? undefined,
        status: approvals ? "submitted" : undefined,
        activity_type: typeFilter === "all" ? undefined : typeFilter,
      }, { unified: true }) : Promise.resolve({ rows: [] }),
      includeRemote && canRequestRemote ? listAttendanceWorkFromHomeRequests(token, true) : [],
      includeRemote && teamView && canReadRemoteCompany && (!approvals || canReviewRemoteCompany)
        ? listAttendanceWorkFromHomeRequests(token, false) : [],
      includeRemote && teamView && canReadRemoteTeam && !canReviewRemoteCompany
        ? listTeamAttendanceWorkFromHomeRequests(token) : [],
      includePlans ? listManagerFieldVisitPlans(token, "SUBMITTED") : [],
    ])
    if (generation !== loadGeneration.current) return
    const [duty, mine, company, team, plans] = results

    const personal = readWorkFromHomeRequests(mine.status === "fulfilled" ? mine.value : [])
    const companyRows = readWorkFromHomeRequests(company.status === "fulfilled" ? company.value : [])
    const teamRows = readWorkFromHomeRequests(team.status === "fulfilled" ? team.value : [])
    const ownIds = new Set(personal.map((row) => row.id))
    const reviewableIds = new Set(teamRows.map((row) => row.id))
    const remoteRows = Array.from(new Map(
      [...companyRows, ...teamRows, ...personal].map((row) => [row.id, row]),
    ).values()).flatMap((row) => {
      const own = ownIds.has(row.id) || row.employee_id === ownEmployeeId
      const reviewable = !own && (canReviewRemoteCompany || reviewableIds.has(row.id))
      if ((teamView && own) || (!teamView && !own) ||
          (approvals && (!reviewable || row.status !== "PENDING"))) return []
      return [{ ...row, activity_type: "WORK_FROM_HOME", remote_own: own, remote_reviewable: reviewable }]
    })
    const dutyRows = duty.status === "fulfilled" ? duty.value.rows.filter((row) => {
      const own = ownEmployeeId !== null && readNumber(row, ["employee_id"]) === ownEmployeeId
      // Legacy field plans are mirrored in duty records and reviewed through the field manager API.
      if (approvals && (row.field_managed || getTripStatus(row) !== "submitted")) return false
      return teamView ? !own : own
    }) : []
    const planRows = plans.status === "fulfilled" ? plans.value.flatMap((plan) => {
      const employeeId = readNumber(plan, ["employeeId", "employee_id"])
      if (plan.managedFromDuty || plan.managed_from_duty || employeeId === ownEmployeeId ||
          readString(plan, ["status"], "").toUpperCase() !== "SUBMITTED") return []
      const date = readString(plan, ["visitDate", "visit_date"], "")
      return [{
        ...plan,
        activity_type: "FIELD_VISIT",
        employee_id: employeeId,
        field_plan_id: plan.id,
        field_plan_status: plan.status,
        field_managed: true,
        start_date: date,
        end_date: date,
        reason: readString(plan, ["planSummary", "plan_summary"], "Field visit plan"),
      }]
    }) : []
    const rows = [...dutyRows, ...remoteRows, ...planRows].sort((a, b) =>
      readString(b, ["start_date", "startDate"], "").localeCompare(readString(a, ["start_date", "startDate"], "")),
    )

    setTrips(rows)
    setSelectedTrip((current) => current ? rows.find((row) => requestKey(row) === requestKey(current)) ?? current : null)
    if (initialRequest && !openedInitialRequest.current) {
      const match = rows.find((row) => getTripId(row) === initialRequest &&
        (!initialType || activityType(row.activity_type) === activityType(initialType)))
      if (match) {
        openedInitialRequest.current = true
        setSelectedTrip(match)
        setDetailsOpen(true)
      }
    }
    if (results.some((result) => result.status === "rejected")) {
      setError("Some requests could not be loaded. Refresh to try again.")
    }
    setLoading(false)
  }, [approvals, canApprove, canRead, canReadRemoteCompany, canReadRemoteTeam, canRequestRemote,
    canReviewField, canReviewRemoteCompany, hasDutyTeamScope, initialRequest, initialType, ownEmployeeId, teamView, typeFilter])

  React.useEffect(() => {
    if (canView && identityLoaded) void loadTrips()
    return () => { loadGeneration.current++ }
  }, [canView, identityLoaded, loadTrips])

  React.useEffect(() => {
    if (!canView) return
    const token = readStoredToken()
    let cancelled = false
    const self = token ? getCurrentEmployee(token).catch(() => null) : Promise.resolve(null)
    void self.then((employee) => {
      if (cancelled) return
      const id = readNumber(employee, ["id", "employee_id"]) ?? getOfficialDutySessionEmployeeId()
      setOwnEmployeeId(id)
      setIdentityLoaded(true)
      if (id && !canAssignDuty) setForm((current) => current.employeeId == null ? { ...current, employeeId: id } : current)
    })
    const scoped = token && teamView && hasDutyTeamScope ? listAllEmployees(token, {}).catch(() => []) : Promise.resolve<AdminRecord[]>([])
    void Promise.all([scoped, self]).then(([rows, employee]) => {
      if (cancelled) return
      const id = readNumber(employee, ["id", "employee_id"])
      setEmployees(employee && id && !rows.some((row) => readNumber(row, ["id", "employee_id"]) === id)
        ? [...rows, employee]
        : rows)
    })
    return () => { cancelled = true }
  }, [canView, canAssignDuty, teamView, hasDutyTeamScope])

  function openCreateDialog() {
    setEditingTripId(null)
    setForm({ ...EMPTY_FORM, activityType: activityType(typeFilter), employeeId: canAssignDuty ? null : ownEmployeeId })
    setDialogOpen(true)
  }

  function openEditDialog(row: AdminRecord) {
    const id = getTripId(row)
    if (!id) {
      return
    }
    const nestedEmployee = asRecord(row.employee)
    const employeeId =
      readNumber(row, ["employee_id", "employeeId"]) ??
      readNumber(nestedEmployee, ["id", "employee_id"])
    setEditingTripId(id)
    setForm({
      employeeId,
      activityType: activityType(row.activity_type),
      location: readString(row, ["location"], ""),
      organizer: readString(row, ["organizer"], ""),
      fieldStart: localTime(row.field_start_at),
      fieldEnd: localTime(row.field_end_at),
      startDate: readString(row, ["start_date", "startDate", "from_date"], "").slice(0, 10),
      endDate: readString(row, ["end_date", "endDate", "to_date"], "").slice(0, 10),
      reason: readString(row, ["reason", "notes", "description"], ""),
      submit: getTripStatus(row) !== "draft",
    })
    setDetailsOpen(false)
    setDialogOpen(true)
  }

  function openDetails(row: AdminRecord) {
    setSelectedTrip(row)
    setDetailsOpen(true)
  }

  async function handleSave(submit = form.submit) {
    const token = readStoredToken()
    if (!token) {
      showErrorAlert("Authentication required. Please log in again.")
      return
    }
    if (!workFromHome && !form.employeeId) {
      showErrorAlert("Select who is assigned.")
      return
    }
    if (!form.startDate || !form.endDate) {
      showErrorAlert("Start date and end date are required.")
      return
    }
    if (form.endDate < form.startDate) {
      showErrorAlert("End date must be on or after the start date.")
      return
    }

    if (!form.reason.trim() || (!workFromHome && (!form.location.trim() ||
        (organizerRequired && !form.organizer.trim()) || (fieldVisit && !canContinueWhen)))) {
      showErrorAlert(workFromHome ? "Enter the reason for working from home." : fieldVisit ? "Enter the client, location, purpose, and visit times." : organizerRequired ? "Enter the organizer, location, and purpose." : "Enter the location and purpose.")
      return
    }
    setSaving(true)
    try {
      const payload = {
        activity_type: defaultType,
        location: form.location.trim(),
        organizer: form.organizer.trim(),
        ...(fieldVisit ? {
          field_start_at: new Date(`${form.startDate}T${form.fieldStart}`).toISOString(),
          field_end_at: new Date(`${form.startDate}T${form.fieldEnd}`).toISOString(),
        } : {}),
        employee_id: form.employeeId ?? 0,
        start_date: form.startDate,
        end_date: form.endDate,
        reason: form.reason.trim() || undefined,
        submit,
      }
      if (workFromHome) {
        await createAttendanceWorkFromHomeRequest(token, {
          start_date: form.startDate, end_date: form.endDate, reason: form.reason.trim(),
        })
        showSuccessAlert("Request submitted for approval.")
      } else if (editingTripId) {
        await updateAttendanceBusinessTrip(token, editingTripId, payload, true)
        showSuccessAlert("Activity updated.")
      } else {
        await createAttendanceBusinessTrip(token, payload, true)
        showSuccessAlert(submit ? "Activity sent for approval." : "Draft saved.")
      }
      setDialogOpen(false)
      setForm(EMPTY_FORM)
      setEditingTripId(null)
      const switchToMine = teamView && (workFromHome || form.employeeId === ownEmployeeId)
      const updateTypeFilter = typeFilter !== "all" && typeFilter !== defaultType
      if (switchToMine) {
        setRequestView("mine")
        setEmployeeFilterId(null)
      }
      if (updateTypeFilter) setTypeFilter(defaultType)
      if (!switchToMine && !updateTypeFilter) await loadTrips()
    } catch (errorObject) {
      showErrorAlert(
        errorObject instanceof Error
          ? (workFromHome ? workFromHomeError(errorObject) : errorObject.message)
          : editingTripId
            ? "Failed to update activity request."
            : "Failed to create activity request."
      )
    } finally {
      setSaving(false)
    }
  }

  function openActionDialog(trip: AdminRecord, action: TripActionKind) {
    setActionTrip(trip)
    setPendingAction(action)
    setActionNote(action === "cancel" ? "Cancelled by admin" : "")
    setActionDialogOpen(true)
  }

  async function handleTripAction() {
    const token = readStoredToken()
    const tripId = getTripId(actionTrip)
    if (!token || !tripId || !pendingAction) {
      return
    }
    const remote = isRemoteRequest(actionTrip)
    const planId = actionTrip?.field_managed ? readNumber(actionTrip, ["field_plan_id"]) : null
    if ((planId || pendingAction === "reject" || (pendingAction === "cancel" && !remote)) && !actionNote.trim()) {
      showErrorAlert(planId ? "Enter review comments." : pendingAction === "cancel" ? "Enter a cancellation reason." : "Enter a rejection reason.")
      return
    }

    setSaving(true)
    try {
      if (remote) {
        if (pendingAction === "approve" || pendingAction === "reject") {
          await reviewAttendanceWorkFromHomeRequest(token, Number(tripId), {
            decision: pendingAction === "approve" ? "APPROVE" : "REJECT",
            comment: actionNote.trim() || undefined,
          })
          showSuccessAlert(pendingAction === "approve" ? "Request approved." : "Request rejected.")
        } else if (pendingAction === "cancel") {
          if (actionTrip?.remote_own) await cancelAttendanceWorkFromHomeRequest(token, Number(tripId))
          else await cancelManagedAttendanceWorkFromHomeRequest(token, Number(tripId))
          showSuccessAlert(getTripStatus(actionTrip) === "approved" ? "Return to office recorded." : "Request withdrawn.")
        }
      } else if (planId) {
        await reviewManagerFieldVisitPlan(token, planId, {
          decision: pendingAction.toUpperCase(),
          comments: actionNote.trim(),
        })
        showSuccessAlert("Visit plan reviewed.")
      } else if (pendingAction === "submit") {
        await submitAttendanceBusinessTrip(token, tripId, true)
        showSuccessAlert("Activity submitted for approval.")
      } else if (pendingAction === "approve") {
        await approveAttendanceBusinessTrip(token, tripId, actionNote, true)
        showSuccessAlert("Activity approved.")
      } else if (pendingAction === "reject") {
        await rejectAttendanceBusinessTrip(token, tripId, actionNote, true)
        showSuccessAlert("Activity rejected.")
      } else {
        await cancelAttendanceBusinessTrip(token, tripId, actionNote, true)
        showSuccessAlert("Activity cancelled.")
      }
      setActionDialogOpen(false)
      setPendingAction(null)
      setActionTrip(null)
      setActionNote("")
      setDetailsOpen(false)
      await loadTrips()
    } catch (errorObject) {
      showErrorAlert(remote ? workFromHomeError(errorObject) : errorObject instanceof Error ? errorObject.message : "Failed to update the activity.")
    } finally {
      setSaving(false)
    }
  }

  const selectedStatus = getTripStatus(selectedTrip)
  const selectedMeta = getStatusMeta(selectedStatus || selectedTrip?.status)
  const selectedRemote = remoteRecord(selectedTrip)
  const selectedUsage = selectedRemote?.status === "CANCELLED" ? workFromHomeUsage(selectedRemote) : null
  const selectedPlanItems = Array.isArray(selectedTrip?.items) ? selectedTrip.items.map(asRecord) : []
  const fieldHref = selectedTrip && fieldVisitHref(selectedTrip, readNumber(selectedTrip, ["employee_id"]) === ownEmployeeId)
  const canReviewSelected = selectedTrip && teamView && selectedStatus === "submitted" &&
    (selectedRemote ? Boolean(selectedTrip.remote_reviewable) : selectedTrip.field_managed
      ? canReviewField && Boolean(selectedTrip.field_plan_id) : canApprove)
  const remoteCancellation = pendingAction === "cancel" && isRemoteRequest(actionTrip)
  const returnToOffice = getTripStatus(actionTrip) === "approved"
  const remoteAction = returnToOffice ? "Return to office" : "Withdraw request"
  const actionLabels = remoteCancellation ? { title: remoteAction, button: remoteAction }
    : TRIP_ACTION_LABELS[pendingAction ?? "cancel"]

  if (!actor.ready) return <AccessSkeleton />
  if (!canView) return <p role="status" className="py-6 text-sm text-muted-foreground">You do not have access to activity approvals.</p>

  const columns: Column<AdminRecord>[] = [
    {
      key: "reason",
      label: "Request",
      defaultWidth: 300,
      render: (row) => (
        <Button type="button" variant="ghost" size="sm" className="!h-auto !min-w-0 !whitespace-normal !px-0 text-left"
          onClick={(event) => { event.stopPropagation(); openDetails(row) }}>
          {readString(row, ["reason", "notes", "description"], activityLabel(row.activity_type) ?? "Activity request")}
        </Button>
      ),
    },
    { key: "activity_type", label: "Type", defaultWidth: 130, render: (row) => activityLabel(row.activity_type) },
    { key: "employee_id", label: "Employee", defaultWidth: 180, render: (row) => getEmployeeLabel(row, employeeLabels) },
    { key: "start_date", label: "Dates", defaultWidth: 170, render: tripDateRange },
    { key: "status", label: "Status", defaultWidth: 140, render: (row) => <StatusChip value={getStatusMeta(getTripStatus(row) || row.status).label} /> },
  ]
  const activeFilters = Number(typeFilter !== "all") + Number(statusFilter !== "all") +
    Number(employeeFilterId !== null) + Number(Boolean(dateFrom)) + Number(Boolean(dateTo))

  return (
    <PageShell className="overflow-hidden">
      <PageShellHeader
        icon={approvals ? CheckmarkCircle20Regular : Airplane20Regular}
        title={approvals ? "Awaiting approval" : "Activity requests"}
        stats={approvals ? [{ label: "Awaiting approval", value: trips.length, tone: "warning" }] : [
          { label: "Requests", value: trips.length },
          { label: "Awaiting approval", value: statusCounts.submitted, tone: "warning" },
          { label: "Approved", value: statusCounts.approved, tone: "success" },
        ]}
        actions={!approvals ? <>
          <DutyFieldTools team={teamView} />
          <DutyManageMenu />
          {canCreate ? <Button icon={<Add16Regular />} onClick={openCreateDialog}>New request</Button> : null}
        </> : undefined}
      />
      {error ? <p role="alert" className="border-b border-border px-4 py-3 text-sm text-destructive sm:px-6">{error}</p> : null}
      <PageShellBody flush>
        <ResizableTable
          title="Activity requests"
          data={visibleTrips}
          columns={columns}
          getRowId={requestKey}
          onRowSelect={(_, row) => row && openDetails(row)}
          loading={loading || loadingIdentity}
          storageKey={approvals ? "official-duty-approvals" : "official-duty-requests"}
          itemsPerPage={20}
          layout={recordView === "cards" ? "cards" : "auto"}
          fluent
          modern
          compact
          showExport={false}
          frameClassName="rounded-none border-0 shadow-none"
          toolbarClassName="mb-0 border-b border-border bg-muted/[0.12] px-4 py-2 sm:px-6"
          emptyContent={<p className="px-4 py-7 text-center text-sm text-muted-foreground">
            {activeFilters || searchInput ? "No requests match your filters." : approvals ? "No requests awaiting approval" : "No activity requests"}
          </p>}
          toolbarStart={<div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
            {!approvals && canViewTeam ? (
              <FluentSelect ariaLabel="Request scope" size="small" className="sm:!w-40"
                value={teamView ? "team" : "mine"}
                onChange={(view) => { setRequestView(view === "team" ? "team" : "mine"); setEmployeeFilterId(null); setDetailsOpen(false) }}
                options={[{ label: "My Requests", value: "mine" }, { label: "Team Requests", value: "team" }]} />
            ) : null}
            <Input aria-label="Search activity requests" placeholder="Search requests" value={searchInput}
              className="w-full sm:w-48" onChange={(event) => setSearchInput(event.target.value)} />
          </div>}
          toolbarActions={<>
            <ProfileRecordViewToggle view={recordView} onChange={setRecordView} label="Activity requests" />
            <Button variant="outline" size="icon-sm" icon={<ArrowClockwise16Regular />}
              aria-label="Refresh activity requests" title="Refresh activity requests" disabled={loading || loadingIdentity} onClick={() => void loadTrips()} />
          </>}
          filterCount={activeFilters}
          filterContent={<div className="grid gap-3 sm:grid-cols-2">
            <FluentSelect label="Activity type" value={typeFilter} onChange={setTypeFilter}
              options={[{ value: "all", label: "All types" }, ...OFFICIAL_DUTY_TYPES]} />
            {!approvals ? <FluentSelect label="Status" value={statusFilter} onChange={setStatusFilter} options={[
              { value: "all", label: "All statuses" }, { value: "draft", label: "Draft" },
              { value: "submitted", label: "Awaiting approval" }, { value: "approved", label: "Approved" },
              { value: "rejected", label: "Rejected" }, { value: "cancelled", label: "Cancelled" },
            ]} /> : null}
            {teamView && employeeSelectOptions.length ? <FluentSelect label="Employee"
              value={employeeFilterId == null ? "all" : String(employeeFilterId)}
              options={[{ value: "all", label: "All employees" }, ...employeeSelectOptions]}
              onChange={(next) => setEmployeeFilterId(next === "all" ? null : Number(next))} /> : null}
            <FormField label="From"><DatePickerPresets value={dateFrom} onChange={setDateFrom} placeholder="From" /></FormField>
            <FormField label="To"><DatePickerPresets value={dateTo} onChange={setDateTo} placeholder="To" /></FormField>
            {activeFilters > 0 ? <Button variant="outline" size="sm" onClick={() => {
              setTypeFilter("all"); setStatusFilter("all"); setEmployeeFilterId(null); setDateFrom(""); setDateTo("")
            }}>Clear filters</Button> : null}
          </div>}
        />
      </PageShellBody>

      <AppDrawer
        open={detailsOpen}
        onOpenChange={(open) => {
          setDetailsOpen(open)
          if (!open) {
            setSelectedTrip(null)
          }
        }}
        size="md"
        icon={<Airplane20Regular />}
        title={selectedTrip ? activityLabel(selectedTrip.activity_type) : "Activity request"}
        description={selectedTrip
            ? `${selectedMeta.label} · ${tripDateRange(selectedTrip)}`
            : "Activity details"}
        footer={
          <>
            <Button variant="outline" size="sm"
              onClick={() => setDetailsOpen(false)}
            >
              Close
            </Button>
            {!approvals && !selectedRemote && selectedTrip && !selectedTrip.field_managed && canUpdate && ["draft", "submitted", "rejected"].includes(selectedStatus) ? (
              <Button variant="outline" size="sm"
                onClick={() => openEditDialog(selectedTrip)}
              >
                Edit
              </Button>
            ) : null}
            {!approvals && !selectedRemote && selectedTrip && !selectedTrip.field_managed && canUpdate && ["draft", "rejected"].includes(selectedStatus) ? (
              <Button size="sm"
                disabled={saving}
                onClick={() => openActionDialog(selectedTrip, "submit")}
              >
                Send for approval
              </Button>
            ) : null}
            {canReviewSelected && selectedTrip ? (
              <>
                <Button variant="outline" size="sm"
                  disabled={saving}
                  onClick={() => openActionDialog(selectedTrip, "approve")}
                >
                  Approve
                </Button>
                <Button variant="outline" size="sm"
                  disabled={saving}
                  onClick={() => openActionDialog(selectedTrip, "reject")}
                >
                  Reject
                </Button>
                {selectedTrip.field_managed ? (
                  <Button variant="outline" size="sm" disabled={saving}
                    onClick={() => openActionDialog(selectedTrip, "return")}>
                    Return for changes
                  </Button>
                ) : null}
              </>
            ) : null}
            {!approvals && selectedTrip && !selectedTrip.field_managed && (selectedRemote
              ? (selectedTrip.remote_own || canReviewRemoteCompany) && ["submitted", "approved"].includes(selectedStatus)
              : canCancel && ["draft", "submitted", "approved", "rejected"].includes(selectedStatus)) ? (
              <Button variant="outline" size="sm"
                disabled={saving}
                onClick={() => openActionDialog(selectedTrip, "cancel")}
              >
                {selectedRemote ? (selectedStatus === "approved" ? "Return to office" : "Withdraw request") : "Cancel request"}
              </Button>
            ) : null}
          
          </>
        }
      >

          {selectedTrip ? (
            <div className="space-y-3">
              <p className="text-sm leading-6 text-foreground">
                {readString(selectedTrip, ["reason", "notes", "description"], "No purpose recorded.")}
                {selectedTrip?.location ? <span className="mt-1 block">Location: {String(selectedTrip.location)}</span> : null}
                {selectedTrip?.organizer ? <span className="block">Organizer or client: {String(selectedTrip.organizer)}</span> : null}
                {selectedTrip?.field_plan_status ? <span className="block">Visit progress: {String(selectedTrip.field_plan_status).toLowerCase().replaceAll("_", " ")}</span> : null}
                {fieldHref && canAccessDashboardRoute(fieldHref, permissions, actor.accessMode) ? (
                  <Link className="mt-2 block font-medium text-primary underline" href={fieldHref}>Open field visit</Link>
                ) : null}
              </p>
              {selectedRemote?.status === "PENDING" ? <p className="text-sm text-muted-foreground">Waiting for {selectedRemote.waiting_on || selectedRemote.approval_stage || "an attendance or HR reviewer"}</p> : null}
              {selectedRemote?.review_comment ? <p className="text-sm">Review note: {selectedRemote.review_comment}</p> : null}
              {selectedUsage && selectedRemote ? (
                <p className="text-sm text-muted-foreground">
                  {workFromHomeStatusLabel(selectedRemote)} · {selectedUsage.used} of {selectedUsage.requested} days used · {selectedUsage.unused} unused
                </p>
              ) : null}
              {selectedPlanItems.length ? (
                <ul className="space-y-2 text-sm">
                  {selectedPlanItems.map((item, index) => (
                    <li key={readString(item, ["id"], String(index))} className="rounded-md border px-3 py-2">
                      <p className="font-medium">{readString(item, ["visitName", "visit_name", "purpose"], "Field visit")}</p>
                      {readString(item, ["expectedOutcome", "expected_outcome"], "") ? (
                        <p className="text-muted-foreground">{readString(item, ["expectedOutcome", "expected_outcome"])}</p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
              <dl className="grid grid-cols-2 gap-4 border-t border-border pt-4 text-sm">
                <div className="space-y-1">
                  <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Start</dt>
                  <dd className="mt-0.5 font-medium">
                    {formatDateOnly(selectedTrip.start_date ?? selectedTrip.startDate)}
                  </dd>
                </div>
                <div className="space-y-1">
                  <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">End</dt>
                  <dd className="mt-0.5 font-medium">
                    {formatDateOnly(selectedTrip.end_date ?? selectedTrip.endDate)}
                  </dd>
                </div>
              </dl>
            </div>
          ) : null}

      </AppDrawer>

      <AppDrawer
        open={dialogOpen && (canCreate || Boolean(editingTripId))}
        onOpenChange={(open) => {
          setDialogOpen(open)
          if (!open) { setForm(EMPTY_FORM); setEditingTripId(null) }
        }}
        size="md"
        busy={saving}
        icon={<AirplaneTakeOff20Regular />}
        title={editingTripId ? "Edit activity request" : "New activity request"}
        footer={<>
          <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
          {!editingTripId && !workFromHome ? (
            <Button variant="outline" onClick={() => void handleSave(false)} disabled={!canContinueWho || !canContinueWhen || saving}>Save draft</Button>
          ) : null}
          <Button onClick={() => void handleSave(editingTripId ? form.submit : true)} disabled={!canContinueWho || !canContinueWhen || saving}>
            {saving ? "Saving…" : editingTripId ? "Save changes" : "Submit request"}
          </Button>
        </>}
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField label="Activity type" htmlFor={`${requestFormId}-type`} required>
            <Select
              value={defaultType}
              disabled={Boolean(editingTripId) || saving}
              required
              onValueChange={(next) => setForm((current) => ({
                ...current,
                activityType: activityType(next),
                endDate: next === "FIELD_VISIT" ? current.startDate : current.endDate,
              }))}
            >
              <SelectTrigger id={`${requestFormId}-type`} aria-label="Activity type" className="w-full" controlClassName="border border-solid">
                <SelectValue placeholder="Select activity type" />
              </SelectTrigger>
              <SelectContent>
                {requestTypes.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label="Employee" htmlFor={`${requestFormId}-employee`} required={canAssignDuty && !workFromHome}>
            {canAssignDuty && !workFromHome ? (
              <Select
                value={form.employeeId == null ? "" : String(form.employeeId)}
                disabled={saving}
                required
                onValueChange={(next) => setForm((current) => ({ ...current, employeeId: next ? Number(next) : null }))}
              >
                <SelectTrigger id={`${requestFormId}-employee`} aria-label="Employee" className="w-full" controlClassName="border border-solid">
                  <SelectValue placeholder="Select employee" />
                </SelectTrigger>
                <SelectContent>
                  {employeeSelectOptions.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                </SelectContent>
              </Select>
            ) : <Input id={`${requestFormId}-employee`} value={selectedEmployeeLabel} readOnly />}
          </FormField>
          <FormField label="Start date" htmlFor={`${requestFormId}-start-date`} required className={fieldVisit ? "sm:col-span-2" : undefined}>
            <DateInput id={`${requestFormId}-start-date`} aria-label="Start date" className="max-w-none" value={form.startDate} placeholder="Start date"
              onValueChange={(value) => setForm((current) => ({ ...current, startDate: value, ...(fieldVisit ? { endDate: value } : {}) }))} />
          </FormField>
          {!fieldVisit ? (
            <FormField label="End date" htmlFor={`${requestFormId}-end-date`} required error={form.startDate && form.endDate && form.endDate < form.startDate ? "End date must be on or after the start date." : undefined}>
              <DateInput id={`${requestFormId}-end-date`} aria-label="End date" className="max-w-none" value={form.endDate} placeholder="End date" onValueChange={(value) => setForm((current) => ({ ...current, endDate: value }))} />
            </FormField>
          ) : <>
            <FormField label="Visit start time" required>
              <Input type="time" aria-label="Visit start time" value={form.fieldStart} onChange={(event) => setForm((current) => ({ ...current, fieldStart: event.target.value }))} />
            </FormField>
            <FormField label="Visit end time" required error={form.fieldStart && form.fieldEnd && form.fieldEnd <= form.fieldStart ? "End time must be after the start time." : undefined}>
              <Input type="time" aria-label="Visit end time" value={form.fieldEnd} onChange={(event) => setForm((current) => ({ ...current, fieldEnd: event.target.value }))} />
            </FormField>
          </>}
          {!workFromHome ? <>
            <FormField label="Location" required>
              <Input required maxLength={250} value={form.location} onChange={(event) => setForm((current) => ({ ...current, location: event.target.value }))} />
            </FormField>
            <FormField label={fieldVisit ? "Client or contact" : defaultType === "TRAINING" ? "Training provider" : "Organizer"} required={organizerRequired}>
              <Input required={organizerRequired} maxLength={200} value={form.organizer} onChange={(event) => setForm((current) => ({ ...current, organizer: event.target.value }))} />
            </FormField>
          </> : null}
          <FormField className="sm:col-span-2" label={workFromHome ? "Reason" : "Purpose"} required
            hint={fieldVisit ? "An approved visit is available for field check-in and checkout." :
              workFromHome ? "Approval is required before recording remote attendance." : undefined}>
            <Textarea aria-label={workFromHome ? "Reason" : "Purpose"} formatting={workFromHome ? false : undefined}
              maxLength={workFromHome ? 2000 : 3000} value={form.reason} disabled={saving} className="min-h-24"
              onChange={(event) => setForm((current) => ({ ...current, reason: event.target.value }))} />
          </FormField>
        </div>
      </AppDrawer>

      <AppDrawer
        open={actionDialogOpen} onOpenChange={setActionDialogOpen}
        size="sm"
        busy={saving}
        icon={<CheckmarkCircle20Regular />}
        title={actionLabels.title}
        description={actionTrip ? getEmployeeLabel(actionTrip, employeeLabels) : "Activity request"}
        footer={
          <>
            <Button variant="outline"
              onClick={() => setActionDialogOpen(false)}
              disabled={saving}
            >
              Close
            </Button>
            <Button
              onClick={() => void handleTripAction()}
              disabled={saving}
            >
              {saving ? <FluentLoadingIndicator className="mr-1 size-3.5 animate-spin" /> : null}
              {actionLabels.button}
            </Button>
          
          </>
        }
      >
          {remoteCancellation ? (
            <p className="text-sm text-muted-foreground">{returnToOffice ? "End the approved remote-work arrangement?" : "Withdraw the remote-work request?"}</p>
          ) : pendingAction === "submit" ? (
            <p className="text-sm text-slate-600">This activity will move to awaiting approval.</p>
          ) : (
            <label className="grid gap-1">
              <span className="text-xs text-slate-500">
                {actionTrip?.field_managed ? "Review comments" : pendingAction === "approve" ? "Note (optional)" : "Reason"}
              </span>
              <Textarea
                formatting={false}
                className="min-h-20 rounded-md border border-slate-300 px-3 py-2 text-sm"
                value={actionNote}
                onChange={(event) => setActionNote(event.target.value)}
                disabled={saving}
              />
            </label>
          )}
      </AppDrawer>
    </PageShell>
  )
}

export default AttendanceBusinessTripsView
