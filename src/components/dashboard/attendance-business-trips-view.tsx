"use client"

import { FluentLoadingIndicator } from "@/components/common/FluentLoadingIndicator"
import * as React from "react"
import Link from "next/link"
import { Input } from "@/components/ui/input"
import { AccessSkeleton } from "@/components/ui/access-skeleton"
import { Check, Pencil } from "lucide-react";
import { Airplane20Regular, AirplaneTakeOff20Regular, CheckmarkCircle20Regular } from "@fluentui/react-icons"
import { AppDrawer } from "@/components/ui/app-drawer"
import { LeaveCatalogFrame } from "@/components/dashboard/leave-catalog-frame"
import { WorkflowChoiceCard, WorkflowSelect } from "@/components/dashboard/leave-workflow-ui"
import { DatePickerPresets } from "@/components/ui/date-picker-presets"
import { Textarea } from "@/components/ui/textarea"
import {
  approveAttendanceBusinessTrip,
  cancelAttendanceBusinessTrip,
  createAttendanceBusinessTrip,
  listAllAttendanceBusinessTrips,
  listAllEmployees,
  getCurrentEmployee,
  rejectAttendanceBusinessTrip,
  submitAttendanceBusinessTrip,
  updateAttendanceBusinessTrip,
  type AdminRecord,
} from "@/lib/admin-api"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import {
  ATTENDANCE_BUSINESS_TRIPS_ROUTE_PERMISSION,
  canPerformPermission,
} from "@/lib/dashboard-permissions"
import { showErrorAlert } from "@/lib/error-alert"
import { showSuccessAlert } from "@/lib/success-alert"
import { cn } from "@/lib/utils"
import { readStoredSessionTokens } from "@/lib/session-client"


type EmployeeOption = {
  id: number
  label: string
}

export const OFFICIAL_DUTY_TYPES = [
  { value: "BUSINESS_TRIP", label: "Business Trip" },
  { value: "FIELD_VISIT", label: "Field Visit" },
  { value: "TRAINING", label: "Training" },
  { value: "CONFERENCE", label: "Conference" },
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

type TripActionKind = "submit" | "approve" | "reject" | "cancel"
type TripStatus = "draft" | "submitted" | "approved" | "rejected" | "cancelled"
type TripWizardStep = "who" | "when" | "review"

const TRIP_WIZARD_STEPS: Array<{ key: TripWizardStep; number: string; label: string }> = [
  { key: "who", number: "01", label: "Who" },
  { key: "when", number: "02", label: "Dates" },
  { key: "review", number: "03", label: "Review" },
]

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

function getTripStatus(row: AdminRecord | null): TripStatus | "" {
  const raw = readString(row, ["status"], "").toLowerCase()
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

function getEmployeeLabel(row: AdminRecord | null) {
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
  return employeeId === null ? "Employee" : `Employee #${employeeId}`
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
}: {
  initialType?: string
  createInitially?: boolean
}) {
  const actor = useDashboardActor()
  const [trips, setTrips] = React.useState<AdminRecord[]>([])
  const [employees, setEmployees] = React.useState<AdminRecord[]>([])
  const [selectedTrip, setSelectedTrip] = React.useState<AdminRecord | null>(null)
  const [detailsOpen, setDetailsOpen] = React.useState(false)

  const [statusFilter, setStatusFilter] = React.useState("all")
  const [typeFilter, setTypeFilter] = React.useState(initialType ? activityType(initialType) as string : "all")
  const [ownEmployeeId, setOwnEmployeeId] = React.useState<number | null>(null)
  const [dateFrom, setDateFrom] = React.useState("")
  const [dateTo, setDateTo] = React.useState("")
  const [searchInput, setSearchInput] = React.useState("")
  const [employeeFilterId, setEmployeeFilterId] = React.useState<number | null>(null)

  const [loading, setLoading] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const [dialogOpen, setDialogOpen] = React.useState(createInitially)
  const [dialogStep, setDialogStep] = React.useState<TripWizardStep>("who")
  const [editingTripId, setEditingTripId] = React.useState<string | null>(null)
  const [form, setForm] = React.useState<TripFormState>({ ...EMPTY_FORM, activityType: activityType(initialType) })
  const [actionDialogOpen, setActionDialogOpen] = React.useState(false)
  const [pendingAction, setPendingAction] = React.useState<TripActionKind | null>(null)
  const [actionTrip, setActionTrip] = React.useState<AdminRecord | null>(null)
  const [actionNote, setActionNote] = React.useState("")

  const canView =
    actor.ready &&
    canPerformPermission(
      actor.permissionLabels,
      ATTENDANCE_BUSINESS_TRIPS_ROUTE_PERMISSION,
    )
  const canRead = canPerformPermission(actor.permissionLabels, "attendance_business_trips:read")
  const canCreate = canPerformPermission(
    actor.permissionLabels,
    "attendance_business_trips:create",
  )
  const canUpdate = canPerformPermission(
    actor.permissionLabels,
    "attendance_business_trips:update",
  )
  const canApprove = canPerformPermission(
    actor.permissionLabels,
    "attendance_business_trips:approve",
  )
  const canCancel = canPerformPermission(
    actor.permissionLabels,
    "attendance_business_trips:cancel",
  )

  const employeeOptions = React.useMemo(() => buildEmployeeOptions(employees), [employees])
  const employeeSelectOptions = React.useMemo(
    () => employeeOptions.map((option) => ({ value: String(option.id), label: option.label })),
    [employeeOptions],
  )

  const statusCounts = React.useMemo(() => {
    return {
      draft: trips.filter((row) => getTripStatus(row) === "draft").length,
      submitted: trips.filter((row) => getTripStatus(row) === "submitted").length,
      approved: trips.filter((row) => getTripStatus(row) === "approved").length,
    }
  }, [trips])

  const visibleTrips = React.useMemo(() => {
    const query = searchInput.trim().toLowerCase()
    return trips.filter((row) => {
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
        getEmployeeLabel(row),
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
  }, [dateFrom, dateTo, employeeFilterId, searchInput, statusFilter, trips, typeFilter])

  const dialogStepIndex = TRIP_WIZARD_STEPS.findIndex((item) => item.key === dialogStep)
  const canContinueWho = form.employeeId != null
  const fieldVisit = form.activityType === "FIELD_VISIT"
  const organizerRequired = form.activityType !== "BUSINESS_TRIP"
  const canContinueWhen = Boolean(form.startDate && form.endDate && form.endDate >= form.startDate &&
    (!fieldVisit || (form.startDate === form.endDate && form.fieldStart && form.fieldEnd > form.fieldStart)))
  const selfOnly = actor.permissionLabels.includes("data_scope:self") &&
    !actor.permissionLabels.some((label) => ["data_scope:company", "data_scope:team", "data_scope:department", "data_scope:branch"].includes(label))
  const selectedEmployeeLabel =
    employeeOptions.find((option) => option.id === form.employeeId)?.label || "Not selected"

  const loadTrips = React.useCallback(async () => {
    if (!canRead) { setTrips([]); return }
    const token = readStoredToken()
    if (!token) {
      const message = "Authentication required. Please log in again."
      setError(message)
      setTrips([])
      return
    }

    setLoading(true)
    setError(null)
    try {
      const result = await listAllAttendanceBusinessTrips(token, {
        page: 1,
        limit: 100,
        activity_type: typeFilter === "all" ? undefined : typeFilter,
      }, { unified: true })
      setTrips(result.rows)
      setSelectedTrip((current) => {
        if (!current) {
          return current
        }
        return result.rows.find((row) => getTripId(row) === getTripId(current)) ?? current
      })
    } catch (errorObject) {
      const message =
        errorObject instanceof Error ? errorObject.message : "Failed to load activity requests."
      setError(message)
      showErrorAlert(message)
    } finally {
      setLoading(false)
    }
  }, [canRead, typeFilter])

  React.useEffect(() => {
    if (!canView) {
      return
    }
    void loadTrips()
  }, [canView, loadTrips])

  React.useEffect(() => {
    if (!canView) {
      return
    }
    const token = readStoredToken()
    if (!token) {
      return
    }

    let cancelled = false
    const self = getCurrentEmployee(token).catch(() => null)
    void self.then((employee) => {
      if (cancelled || !employee) return
      const id = readNumber(employee, ["id", "employee_id"])
      setOwnEmployeeId(id)
      if (id) setForm((current) => current.employeeId == null ? { ...current, employeeId: id } : current)
    })
    const scoped = selfOnly ? Promise.resolve<AdminRecord[]>([]) :
      listAllEmployees(token, {}).catch(() => [])
    void Promise.all([scoped, self]).then(([rows, employee]) => {
      if (cancelled) return
      const id = readNumber(employee, ["id", "employee_id"])
      setEmployees(employee && id && !rows.some((row) => readNumber(row, ["id", "employee_id"]) === id)
        ? [...rows, employee]
        : rows)
    })

    return () => {
      cancelled = true
    }
  }, [canView, selfOnly])

  function openCreateDialog() {
    setEditingTripId(null)
    setForm({ ...EMPTY_FORM, activityType: activityType(typeFilter), employeeId: ownEmployeeId ?? (employeeOptions.length === 1 ? employeeOptions[0].id : null) })
    setDialogStep("who")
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
    setDialogStep("who")
    setDetailsOpen(false)
    setDialogOpen(true)
  }

  function openDetails(row: AdminRecord) {
    setSelectedTrip(row)
    setDetailsOpen(true)
  }

  async function handleSave() {
    const token = readStoredToken()
    if (!token) {
      showErrorAlert("Authentication required. Please log in again.")
      return
    }
    if (!form.employeeId) {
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

    if (!form.location.trim() || !form.reason.trim() || (organizerRequired && !form.organizer.trim()) ||
        (fieldVisit && (!form.organizer.trim() || !canContinueWhen))) {
      showErrorAlert(fieldVisit ? "Enter the client, location, purpose, and visit times." : organizerRequired ? "Enter the organizer, location, and purpose." : "Enter the location and purpose.")
      return
    }
    setSaving(true)
    try {
      const payload = {
        activity_type: form.activityType,
        location: form.location.trim(),
        organizer: form.organizer.trim(),
        ...(fieldVisit ? {
          field_start_at: new Date(`${form.startDate}T${form.fieldStart}`).toISOString(),
          field_end_at: new Date(`${form.startDate}T${form.fieldEnd}`).toISOString(),
        } : {}),
        employee_id: form.employeeId,
        start_date: form.startDate,
        end_date: form.endDate,
        reason: form.reason.trim() || undefined,
        submit: form.submit,
      }
      if (editingTripId) {
        await updateAttendanceBusinessTrip(token, editingTripId, payload, true)
        showSuccessAlert("Activity updated.")
      } else {
        await createAttendanceBusinessTrip(token, payload, true)
        showSuccessAlert(form.submit ? "Activity sent for approval." : "Draft saved.")
      }
      setDialogOpen(false)
      setForm(EMPTY_FORM)
      setDialogStep("who")
      setEditingTripId(null)
      await loadTrips()
    } catch (errorObject) {
      showErrorAlert(
        errorObject instanceof Error
          ? errorObject.message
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
    setActionNote(action === "cancel" ? "Cancelled by admin" : action === "reject" ? "" : "")
    setActionDialogOpen(true)
  }

  async function handleTripAction() {
    const token = readStoredToken()
    const tripId = getTripId(actionTrip)
    if (!token || !tripId || !pendingAction) {
      return
    }
    if ((pendingAction === "reject" || pendingAction === "cancel") && !actionNote.trim()) {
      showErrorAlert(pendingAction === "cancel" ? "Enter a cancellation reason." : "Enter a rejection reason.")
      return
    }

    setSaving(true)
    try {
      if (pendingAction === "submit") {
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
      showErrorAlert(errorObject instanceof Error ? errorObject.message : "Failed to update the activity.")
    } finally {
      setSaving(false)
    }
  }

  const selectedStatus = getTripStatus(selectedTrip)
  const selectedMeta = getStatusMeta(selectedStatus || selectedTrip?.status)

  if (!actor.ready || !canView) {
    return <AccessSkeleton />
  }

  return (
    <div className="space-y-2">
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}

      <LeaveCatalogFrame
        title="Activity requests"
        subtitle={`${trips.length} ${trips.length === 1 ? "request" : "requests"}${
          trips.length
            ? ` · ${statusCounts.submitted} awaiting · ${statusCounts.approved} approved`
            : ""
        }`}
        search={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="Search activity requests"
        searchAriaLabel="Search activity requests"
        filterAriaLabel="Filter activity requests"
        filtersActive={
          typeFilter !== "all" || statusFilter !== "all" || employeeFilterId != null || Boolean(dateFrom) || Boolean(dateTo)
        }
        filterGroups={[
          { key: "type", label: "Activity type", value: typeFilter, options: [{ value: "all", label: "All types" }, ...OFFICIAL_DUTY_TYPES] },
          {
            key: "status",
            label: "Status",
            value: statusFilter,
            options: [
              { value: "all", label: "All" },
              { value: "draft", label: "Draft" },
              { value: "submitted", label: "Awaiting" },
              { value: "approved", label: "Approved" },
              { value: "rejected", label: "Rejected" },
              { value: "cancelled", label: "Cancelled" },
            ],
          },
        ]}
        onFilterChange={(key, value) => key === "type" ? setTypeFilter(value) : setStatusFilter(value)}
        filterExtra={
          <div className="space-y-3">
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-500">Employee</p>
              <WorkflowSelect
                value={employeeFilterId != null ? String(employeeFilterId) : ""}
                options={employeeSelectOptions}
                placeholder="All employees"
                allLabel="All employees"
                onValueChange={(next) => setEmployeeFilterId(next ? Number(next) : null)}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <p className="text-[11px] font-semibold text-slate-500">From</p>
                <DatePickerPresets value={dateFrom} onChange={setDateFrom} placeholder="From" />
              </div>
              <div className="space-y-1">
                <p className="text-[11px] font-semibold text-slate-500">To</p>
                <DatePickerPresets value={dateTo} onChange={setDateTo} placeholder="To" />
              </div>
            </div>
          </div>
        }
        onRefresh={() => void loadTrips()}
        loading={loading}
        createLabel="New activity"
        onCreate={openCreateDialog}
        canCreate={canCreate}
        emptyTitle="No activity requests"
        emptyDescription={
          trips.length === 0 ? "Create an official duty request." : "Nothing matches these filters."
        }
        isEmpty={visibleTrips.length === 0}
        showSkeleton={loading && trips.length === 0}
      >
        <ul className="divide-y divide-slate-100 dark:divide-border">
          {visibleTrips.map((row) => {
            const status = getTripStatus(row)
            const meta = getStatusMeta(status || row.status)
            const editable = !row.field_managed && canUpdate && (status === "draft" || status === "submitted" || status === "rejected")
            return (
              <li key={getTripId(row) || getEmployeeLabel(row)}>
                <div className="flex items-center gap-3 px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-muted/40">
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => openDetails(row)}>
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {getEmployeeLabel(row)}
                      </span>
                      <span className={cn("shrink-0 text-[11px] font-semibold", meta.className)}>{meta.label}</span>
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-slate-500">
                      {[activityLabel(row.activity_type), tripDateRange(row), readString(row, ["reason", "notes", "description"], "") || "No purpose"]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </button>
                  {editable ? (
                    <button
                      type="button"
                      className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-white hover:text-slate-700"
                      onClick={() => openEditDialog(row)}
                      aria-label={`Edit activity for ${getEmployeeLabel(row)}`}
                    >
                      <Pencil className="size-3.5" />
                    </button>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ul>
      </LeaveCatalogFrame>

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
            <button
              type="button"
              className="inline-flex h-8 items-center justify-center rounded-md border border-slate-300 px-3 text-xs font-medium text-slate-700"
              onClick={() => setDetailsOpen(false)}
            >
              Close
            </button>
            {selectedTrip && !selectedTrip.field_managed && canUpdate && (selectedStatus === "draft" || selectedStatus === "submitted") ? (
              <button
                type="button"
                className="inline-flex h-8 items-center justify-center rounded-md border border-slate-300 px-3 text-xs font-medium text-slate-700"
                onClick={() => openEditDialog(selectedTrip)}
              >
                Edit
              </button>
            ) : null}
            {selectedTrip && !selectedTrip.field_managed && canUpdate && ["draft", "rejected"].includes(selectedStatus) ? (
              <button
                type="button"
                className="inline-flex h-8 items-center justify-center rounded-md bg-primary px-3 text-xs font-medium !text-white"
                disabled={saving}
                onClick={() => openActionDialog(selectedTrip, "submit")}
              >
                Send for approval
              </button>
            ) : null}
            {selectedTrip && !selectedTrip.field_managed && canApprove && selectedStatus === "submitted" ? (
              <>
                <button
                  type="button"
                  className="inline-flex h-8 items-center justify-center rounded-md border border-emerald-300 px-3 text-xs font-medium text-emerald-700"
                  disabled={saving}
                  onClick={() => openActionDialog(selectedTrip, "approve")}
                >
                  Approve
                </button>
                <button
                  type="button"
                  className="inline-flex h-8 items-center justify-center rounded-md border border-amber-300 px-3 text-xs font-medium text-amber-700"
                  disabled={saving}
                  onClick={() => openActionDialog(selectedTrip, "reject")}
                >
                  Reject
                </button>
              </>
            ) : null}
            {selectedTrip && !selectedTrip.field_managed && canCancel && ["draft", "submitted", "approved", "rejected"].includes(selectedStatus) ? (
              <button
                type="button"
                className="inline-flex h-8 items-center justify-center rounded-md border border-rose-300 px-3 text-xs font-medium text-rose-700"
                disabled={saving}
                onClick={() => openActionDialog(selectedTrip, "cancel")}
              >
                Cancel request
              </button>
            ) : null}
          
          </>
        }
      >

          {selectedTrip ? (
            <div className="space-y-3">
              <p className="rounded-md border border-slate-200 bg-slate-50/80 px-2.5 py-2 text-sm text-slate-700">
                {readString(selectedTrip, ["reason", "notes", "description"], "No purpose recorded.")}
                {selectedTrip?.location ? <span className="mt-1 block">Location: {String(selectedTrip.location)}</span> : null}
                {selectedTrip?.organizer ? <span className="block">Organizer or client: {String(selectedTrip.organizer)}</span> : null}
                {selectedTrip?.field_plan_status ? <span className="block">Visit progress: {String(selectedTrip.field_plan_status).toLowerCase().replaceAll("_", " ")}</span> : null}
                {Boolean(selectedTrip?.field_plan_id) ? <Link className="mt-2 block text-primary underline" href={readNumber(selectedTrip, ["employee_id"]) === ownEmployeeId
                  ? `/dashboard/official-duty/my-field/${["APPROVED", "IN_PROGRESS", "COMPLETED", "LOCKED"].includes(String(selectedTrip?.field_plan_status)) ? "visits" : "plans"}?plan=${selectedTrip?.field_plan_id}`
                  : `/dashboard/official-duty/field/visits?plan=${selectedTrip?.field_plan_id}`}>Open field visit</Link> : null}
              </p>
              <dl className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-md border border-border/60 px-2.5 py-2">
                  <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Start</dt>
                  <dd className="mt-0.5 font-medium">
                    {formatDateOnly(selectedTrip.start_date ?? selectedTrip.startDate)}
                  </dd>
                </div>
                <div className="rounded-md border border-border/60 px-2.5 py-2">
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
        open={dialogOpen && canCreate || dialogOpen && Boolean(editingTripId)}
        onOpenChange={(open) => {
          setDialogOpen(open)
          if (!open) {
            setForm(EMPTY_FORM)
            setDialogStep("who")
            setEditingTripId(null)
          }
        }}
        size="lg"
        busy={saving}
        icon={<AirplaneTakeOff20Regular />}
        title={editingTripId ? "Edit activity request" : "New activity request"}
        description={dialogStep === "who"
            ? "Choose who is assigned."
            : dialogStep === "when"
              ? "Set the activity date and duration."
              : "Add the purpose, then send for approval or save a draft."}
        footer={
          <>
            {dialogStep !== "who" ? (
              <button
                type="button"
                className="rounded-md border border-slate-300 px-4 py-2 text-sm"
                onClick={() => setDialogStep(dialogStep === "review" ? "when" : "who")}
                disabled={saving}
              >
                Back
              </button>
            ) : null}
            <button
              type="button"
              className="rounded-md border border-slate-300 px-4 py-2 text-sm"
              onClick={() => setDialogOpen(false)}
              disabled={saving}
            >
              Cancel
            </button>
            {dialogStep === "who" ? (
              <button
                type="button"
                className="rounded-md bg-primary px-4 py-2 text-sm font-medium !text-white disabled:cursor-not-allowed disabled:opacity-50"
                disabled={!canContinueWho || saving}
                onClick={() => setDialogStep("when")}
              >
                Next: Dates
              </button>
            ) : dialogStep === "when" ? (
              <button
                type="button"
                className="rounded-md bg-primary px-4 py-2 text-sm font-medium !text-white disabled:cursor-not-allowed disabled:opacity-50"
                disabled={!canContinueWhen || saving}
                onClick={() => setDialogStep("review")}
              >
                Next: Review
              </button>
            ) : (
              <button
                type="button"
                className="rounded-md bg-primary px-4 py-2 text-sm font-medium !text-white disabled:opacity-60"
                onClick={() => void handleSave()}
                disabled={saving}
              >
                {saving
                  ? "Saving..."
                  : editingTripId
                    ? "Save changes"
                    : form.submit
                      ? "Create and send"
                      : "Save draft"}
              </button>
            )}
          
          </>
        }
      >
        <div className="grid gap-4">
          <nav className="grid grid-cols-3 gap-2" aria-label="Activity request steps">
            {TRIP_WIZARD_STEPS.map((item, index) => {
              const active = item.key === dialogStep
              const done = dialogStepIndex > index
              const unlocked =
                item.key === "who" ||
                (item.key === "when" && canContinueWho) ||
                (item.key === "review" && canContinueWho && canContinueWhen)
              return (
                <button
                  key={item.key}
                  type="button"
                  disabled={!unlocked || saving}
                  aria-current={active ? "step" : undefined}
                  onClick={() => unlocked && setDialogStep(item.key)}
                  className={cn(
                    "flex min-w-0 items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30",
                    active
                      ? "border-primary bg-primary text-white"
                      : done
                        ? "border-primary/20 bg-primary/5 text-primary"
                        : unlocked
                          ? "border-slate-200 bg-white text-slate-600 hover:border-primary/40"
                          : "cursor-not-allowed border-slate-100 bg-slate-50 text-slate-400",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
                      active ? "bg-white/20" : done ? "bg-primary text-white" : "bg-slate-100",
                    )}
                  >
                    {done ? <Check className="size-3.5" strokeWidth={3} /> : item.number}
                  </span>
                  <span className="min-w-0 truncate text-xs font-semibold">{item.label}</span>
                </button>
              )
            })}
          </nav>
          <div className="space-y-5">
            {dialogStep === "who" ? (
              <section className="space-y-3">
                <label className="block space-y-1">
                  <span className="text-sm font-semibold">Activity type</span>
                  <select className="block w-full rounded-md border bg-background p-2" value={form.activityType} disabled={Boolean(editingTripId)} onChange={(event) => setForm((current) => ({
                    ...current, activityType: activityType(event.target.value),
                    endDate: event.target.value === "FIELD_VISIT" ? current.startDate : current.endDate,
                  }))}>
                    {OFFICIAL_DUTY_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                  </select>
                </label>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Who is the activity for?</h3>
                  <p className="mt-0.5 text-xs text-slate-500">Choose the activity type and employee.</p>
                </div>
                <div className="max-w-lg">
                  <p className="mb-1 text-sm font-semibold text-slate-800">Employee</p>
                  <WorkflowSelect
                    value={form.employeeId != null ? String(form.employeeId) : ""}
                    options={employeeSelectOptions}
                    placeholder="Select employee"
                    onValueChange={(next) =>
                      setForm((prev) => ({ ...prev, employeeId: next ? Number(next) : null }))
                    }
                  />
                </div>
              </section>
            ) : null}

            {dialogStep === "when" ? (
              <section className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">When is the activity?</h3>
                  <p className="mt-0.5 text-xs text-slate-500">{selectedEmployeeLabel}</p>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-800">Start date</p>
                    <DatePickerPresets
                      value={form.startDate}
                      onChange={(value) => setForm((prev) => ({ ...prev, startDate: value, ...(fieldVisit ? { endDate: value } : {}) }))}
                      placeholder="Start date"
                    />
                  </div>
                  {fieldVisit ? null : <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-800">End date</p>
                    <DatePickerPresets
                      value={form.endDate}
                      onChange={(value) => setForm((prev) => ({ ...prev, endDate: value }))}
                      placeholder="End date"
                    />
                  </div>}
                </div>
                {fieldVisit ? <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-sm">Visit start time<Input type="time" aria-label="Visit start time" value={form.fieldStart} onChange={(e) => setForm((prev) => ({ ...prev, fieldStart: e.target.value }))} /></label>
                  <label className="space-y-1 text-sm">Visit end time<Input type="time" aria-label="Visit end time" value={form.fieldEnd} onChange={(e) => setForm((prev) => ({ ...prev, fieldEnd: e.target.value }))} /></label>
                </div> : null}
                {form.startDate && form.endDate && form.endDate < form.startDate ? (
                  <p className="text-xs text-rose-600">End date must be on or after the start date.</p>
                ) : null}
              </section>
            ) : null}

            {dialogStep === "review" ? (
              <section className="space-y-4">
                <div className="grid gap-2 sm:grid-cols-2">
                  {[
                    { label: "Employee", value: selectedEmployeeLabel },
                    { label: "Start", value: formatDateOnly(form.startDate) },
                    { label: "End", value: formatDateOnly(form.endDate) },
                    {
                      label: "Action",
                      value: editingTripId
                        ? "Save changes"
                        : form.submit
                          ? "Send for approval"
                          : "Save as draft",
                    },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-border dark:bg-muted/30"
                    >
                      <p className="text-xs font-medium text-slate-500">{item.label}</p>
                      <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">{item.value}</p>
                    </div>
                  ))}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-sm">Location<Input required maxLength={250} value={form.location} onChange={(e) => setForm((prev) => ({ ...prev, location: e.target.value }))} /></label>
                  <label className="space-y-1 text-sm">{fieldVisit ? "Client or contact" : form.activityType === "TRAINING" ? "Training provider" : "Organizer"}<Input required={organizerRequired} maxLength={200} value={form.organizer} onChange={(e) => setForm((prev) => ({ ...prev, organizer: e.target.value }))} /></label>
                </div>
                <p className="text-sm text-muted-foreground">{fieldVisit
                  ? "Approval makes the visit available for field check-in and checkout."
                  : "Approval covers scheduled working days in this date range."}</p>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-800">Purpose</p>
                  <Textarea
                    aria-label="Purpose"
                    className="min-h-24 rounded-md border border-slate-300 px-3 py-2 text-sm"
                    placeholder="e.g. Client visit in Arusha"
                    value={form.reason}
                    onChange={(event) => setForm((prev) => ({ ...prev, reason: event.target.value }))}
                    disabled={saving}
                  />
                </div>
                {editingTripId ? null : (
                  <div className="space-y-1.5">
                    <p className="text-sm font-semibold text-slate-800">What should happen next?</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <WorkflowChoiceCard
                        active={form.submit}
                        layoutId="business-trip-submit-choice"
                        onClick={() => setForm((prev) => ({ ...prev, submit: true }))}
                      >
                        <span className={cn("block text-sm font-semibold", form.submit ? "text-white" : "text-slate-900")}>
                          Send for approval
                        </span>
                        <span className={cn("mt-0.5 block text-xs", form.submit ? "text-white/80" : "text-slate-500")}>
                          Submit the request for review.
                        </span>
                      </WorkflowChoiceCard>
                      <WorkflowChoiceCard
                        active={!form.submit}
                        layoutId="business-trip-submit-choice"
                        onClick={() => setForm((prev) => ({ ...prev, submit: false }))}
                      >
                        <span className={cn("block text-sm font-semibold", !form.submit ? "text-white" : "text-slate-900")}>
                          Save as draft
                        </span>
                        <span className={cn("mt-0.5 block text-xs", !form.submit ? "text-white/80" : "text-slate-500")}>
                          Keep it until you are ready to send.
                        </span>
                      </WorkflowChoiceCard>
                    </div>
                  </div>
                )}
              </section>
            ) : null}
          </div>
        </div>
      </AppDrawer>

      <AppDrawer
        open={actionDialogOpen} onOpenChange={setActionDialogOpen}
        size="sm"
        busy={saving}
        icon={<CheckmarkCircle20Regular />}
        title={pendingAction === "submit"
            ? "Send for approval"
            : pendingAction === "approve"
              ? "Approve activity"
              : pendingAction === "reject"
                ? "Reject activity"
                : "Cancel request"}
        description={actionTrip ? getEmployeeLabel(actionTrip) : "Activity request"}
        footer={
          <>
            <button
              type="button"
              className="rounded-md border border-slate-300 px-4 py-2 text-sm"
              onClick={() => setActionDialogOpen(false)}
              disabled={saving}
            >
              Close
            </button>
            <button
              type="button"
              className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium !text-white disabled:opacity-60"
              onClick={() => void handleTripAction()}
              disabled={saving}
            >
              {saving ? <FluentLoadingIndicator className="mr-1 size-3.5 animate-spin" /> : null}
              {pendingAction === "submit"
                ? "Send"
                : pendingAction === "approve"
                  ? "Approve"
                  : pendingAction === "reject"
                    ? "Reject"
                    : "Cancel request"}
            </button>
          
          </>
        }
      >
          {pendingAction === "submit" ? (
            <p className="text-sm text-slate-600">This activity will move to awaiting approval.</p>
          ) : (
            <label className="grid gap-1">
              <span className="text-xs text-slate-500">
                {pendingAction === "approve" ? "Note (optional)" : "Reason"}
              </span>
              <Textarea
                className="min-h-20 rounded-md border border-slate-300 px-3 py-2 text-sm"
                value={actionNote}
                onChange={(event) => setActionNote(event.target.value)}
                disabled={saving}
              />
            </label>
          )}
      </AppDrawer>
    </div>
  )
}

export default AttendanceBusinessTripsView
