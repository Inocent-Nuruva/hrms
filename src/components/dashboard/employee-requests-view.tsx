"use client"

import Link from "next/link"
import { MY_FAMILY_CONTACTS_URL } from "@/lib/family-contacts"

import { FluentLoadingIndicator } from "@/components/common/FluentLoadingIndicator"
import { DateInput } from "@/components/ui/date-input"
import * as React from "react"
import {
  Add20Regular,
  ArrowClockwise20Regular,
  Briefcase16Regular,
  Briefcase20Regular,
  CalendarLtr16Regular,
  CheckmarkCircle16Regular,
  Clock16Regular,
  DismissCircle16Regular,
  DocumentBulletList16Regular,
  DocumentFolder20Regular,
  DoorArrowLeft20Regular,
  History16Regular,
  History20Regular,
  PersonEdit20Regular,
  PersonFeedback20Regular,
  Send16Regular,
  Send20Regular,
  Warning16Regular,
} from "@fluentui/react-icons"
import { DownloadIcon, EyeIcon, InfoIcon, RotateCcwIcon, SendIcon, Trash2Icon, XIcon } from "lucide-react"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { SelfServicePage, SelfServiceStack, type SelfServiceFact } from "@/components/dashboard/self-service/self-service-page"
import { ProfileSidePanel } from "@/components/dashboard/employee-profile/profile-side-panel"
import {
  ExpiryTag,
  ProfileRecordEmpty,
  ProfileSectionHeader,
  RecordActionButton,
  RecordBadges,
  RecordFieldGrid,
  RecordTag,
  type ProfileRecordDisplay,
} from "@/components/dashboard/employee-profile/profile-record-views"
import {
  ProfileErrorState,
  ProfileInfoCard,
  ProfileLoadingState,
  ProfileNotice,
  ProfileReadOnlyCollection,
  RecordFilterChips,
  RecordStatusTag,
  StepTimeline,
  formatStatusLabel,
  type TimelineStep,
} from "@/components/dashboard/employee-profile/profile-kit"
import {
  Button as FluentButton,
} from "@fluentui/react-components"
import { toast } from "@/components/ui/fluent-toast-store"

import {
  formatDate,
  optionLabel,
  prettify,
  readString,
  rowId,
} from "@/components/dashboard/talent-visuals"
import { AppDrawer } from "@/components/ui/app-drawer"
import { RecordDetailsDialog } from "@/components/dashboard/admin-view-shared"
import {
  cancelMyProfileChangeRequest,
  createMyProfileChangeRequest,
  deleteMyProfileChangeRequest,
  downloadMyDocument,
  fileToBase64UploadDto,
  getMyProfileChangeRequest,
  listMyDocuments,
  listMyProfileChangeRequestHistory,
  listMyProfileChangeRequests,
  listMyRequests,
  listMyOffboardingRequests,
  previewMyProfileChangeRequestFile,
  submitMyProfileChangeRequest,
  submitMyResignation,
  uploadMyDocument,
  uploadMyProfileChangePhoto,
  validateMyProfileChangeRequest,
  type AdminRecord,
} from "@/lib/admin-api"
import { useLeaveIfForbidden } from "@/hooks/use-forbidden-route-guard"
import { readStoredSessionTokens } from "@/lib/session-client"
import { cn } from "@/lib/utils"
import { FluentSelect } from "@/components/ui/fluent-select"
import { RequestActionInbox } from "./request-action-inbox"
import { useRecordForm } from "@/components/dashboard/profile-records/record-form-dialog"
import { EMPLOYEE_LIFECYCLE_REQUESTS_CHANGED } from "@/lib/employee-lifecycle-events"
import { listAllMyActionItems } from "@/lib/admin-api"
import { resignationStage } from "./resignation-progress"
import { isEmployeeRequestAction, isOpenAction } from "./request-inbox-utils"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { PhoneInput, toE164 } from "@/components/ui/phone-input"

export type RequestsSelfTab = "actions" | "timeline" | "documents" | "profile-changes" | "resignation"

const TAB_COPY: Record<
  RequestsSelfTab,
  { title: string; description: string; empty: string; table: string }
> = {
  actions: {
    title: "Requests Awaiting My Action",
    description: "Approvals, tasks, and follow-ups that need your attention.",
    empty: "Nothing is waiting on you right now.",
    table: "Your to-do list",
  },
  timeline: {
    title: "My Request History",
    description: "Leave, documents, profile updates, and other requests you have sent.",
    empty: "You have not sent any requests yet.",
    table: "Your requests",
  },
  documents: {
    title: "My Documents",
    description: "Keep copies of your ID, certificates, and other files HR may need.",
    empty: "No documents uploaded yet.",
    table: "Uploaded files",
  },
  "profile-changes": {
    title: "My Profile Changes",
    description: "Ask HR to change your name, phone, address, or emergency contact.",
    empty: "You have not asked HR to change your details yet.",
    table: "Change requests",
  },
  resignation: {
    title: "My Resignation",
    description: "Tell HR your last working day. Someone will review this before it is final.",
    empty: "",
    table: "",
  },
}

const DOCUMENT_TYPES = [
  { value: "", label: "General" },
  { value: "ID", label: "National ID / passport" },
  { value: "CERTIFICATE", label: "Certificate" },
  { value: "CONTRACT", label: "Contract" },
  { value: "CV", label: "CV / resume" },
  { value: "OTHER", label: "Other" },
] as const

const PROFILE_CHANGE_FIELDS: Record<
  string,
  Array<{
    key: string
    label: string
    type?: React.ComponentProps<typeof Input>["type"]
  }>
> = {
  PERSONAL_INFORMATION: [
    { key: "first_name", label: "First name" },
    { key: "middle_name", label: "Middle name" },
    { key: "last_name", label: "Last name" },
    { key: "date_of_birth", label: "Date of birth", type: "date" },
    { key: "gender", label: "Gender" },
    { key: "nationality", label: "Nationality" },
  ],
  CONTACT_INFORMATION: [
    { key: "phone", label: "Phone" },
    { key: "alternative_phone", label: "Other phone" },
    { key: "email", label: "Email", type: "email" },
  ],
  ADDRESS_INFORMATION: [
    { key: "address_line_1", label: "Address" },
    { key: "city", label: "City" },
    { key: "region", label: "Region" },
    { key: "postal_code", label: "Postal code" },
    { key: "country", label: "Country" },
  ],
  EMERGENCY_CONTACT: [
    { key: "name", label: "Contact name" },
    { key: "relationship", label: "Relationship" },
    { key: "phone", label: "Phone" },
  ],
  PROFILE_PHOTO: [],
  OTHER_PROFILE_INFORMATION: [
    { key: "field", label: "What to change" },
    { key: "value", label: "New value" },
  ],
}

function readStoredToken() {
  return readStoredSessionTokens().accessToken.trim()
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

function profileChangeFiles(row: AdminRecord | null) {
  if (!row) return [] as Array<{ id: string; name: string }>
  const candidates = [row.files, row.pendingFiles, row.pending_files, row.attachments, row.file]
  const files: Array<{ id: string; name: string }> = []
  for (const candidate of candidates) {
    const list = Array.isArray(candidate) ? candidate : candidate ? [candidate] : []
    for (const item of list) {
      if (!item || typeof item !== "object") continue
      const record = item as AdminRecord
      const id = rowId(record)
      if (!id) continue
      files.push({
        id,
        name: readString(record, ["fileName", "file_name", "name", "originalName"], `File ${id}`),
      })
    }
  }
  return files
}

function collectChangePayload(requestType: string, form: Record<string, string>) {
  if (requestType === "OTHER_PROFILE_INFORMATION") {
    const field = form.field?.trim()
    const value = form.value?.trim()
    if (!field || !value) return {}
    return { [field]: value }
  }
  const payload: Record<string, string> = {}
  for (const field of PROFILE_CHANGE_FIELDS[requestType] ?? []) {
    const value = form[field.key]?.trim()
    if (value) payload[field.key] = value
  }
  return payload
}

const TANZANIA_PHONE_DIGITS = 9

function TanzaniaPhoneInput({
  ariaLabel,
  value,
  onChange,
}: {
  ariaLabel: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <PhoneInput
      aria-label={ariaLabel}
      value={value}
      countries={["TZ"]}
      defaultCountry="TZ"
      placeholder="712345678"
      onChange={(_value, details) => onChange(toE164("TZ", details.national.slice(0, TANZANIA_PHONE_DIGITS)))}
    />
  )
}

type StatusBucket = "" | "open" | "approved" | "rejected" | "closed"

/** Groups any request status for the filter chips and timeline markers. */
function statusBucket(status: string): Exclude<StatusBucket, ""> {
  const key = status.toLowerCase()
  if (/(reject|denied|declin)/.test(key)) return "rejected"
  if (/(approv|complete|done|applied|signed|closed)/.test(key)) return "approved"
  if (/(cancel|withdraw|draft|delet)/.test(key)) return "closed"
  return "open"
}

function requestTime(row: AdminRecord) {
  const value = row.updatedAt ?? row.updated_at ?? row.createdAt ?? row.created_at ?? row.submitted_at
  const time = value ? new Date(String(value)).getTime() : 0
  return Number.isFinite(time) ? time : 0
}

const PAGE_META: Record<
  Exclude<RequestsSelfTab, "actions">,
  { title: string; description: string; icon: React.ComponentType<{ className?: string }> }
> = {
  timeline: {
    title: "My request history",
    description: "Leave, documents, profile updates and other requests you have sent, and where each one is.",
    icon: History20Regular,
  },
  documents: {
    title: "My documents",
    description: "Keep copies of your ID, certificates and other files HR may need.",
    icon: DocumentFolder20Regular,
  },
  "profile-changes": {
    title: "My profile changes",
    description: "Ask HR to change your name, phone, address or emergency contact, and track each request.",
    icon: PersonEdit20Regular,
  },
  resignation: {
    title: "My resignation",
    description: "Tell HR your last working day. Someone will review this before it is final.",
    icon: DoorArrowLeft20Regular,
  },
}

export function EmployeeRequestsView({ activeTab, actionItemId }: { activeTab: RequestsSelfTab; actionItemId?: string }) {
  const leaveIfForbidden = useLeaveIfForbidden()
  const copy = TAB_COPY[activeTab]
  const [actions, setActions] = React.useState<AdminRecord[]>([])
  const documentForm = useRecordForm()
  const [resignations, setResignations] = React.useState<AdminRecord[]>([])
  const resignation = resignations.find((request) => {
    const type = readString(request, ["offboarding_type", "offboardingType"]).toLowerCase()
    const status = readString(request, ["status", "request_status", "state"]).toLowerCase()
    const submittedAt = request.submitted_at ?? request.submittedAt
    return type === "resignation" && (Boolean(submittedAt) || status !== "draft")
  })
  const resignationStatus = readString(resignation, ["status", "request_status", "state"]).toLowerCase()
  const stage = resignationStage(resignationStatus)
  const stopped = ["rejected", "cancelled"].includes(resignationStatus)
  const [timeline, setTimeline] = React.useState<AdminRecord[]>([])
  const [documents, setDocuments] = React.useState<AdminRecord[]>([])
  const [changes, setChanges] = React.useState<AdminRecord[]>([])
  const [loading, setLoading] = React.useState(true)
  const [mounted, setMounted] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [detail, setDetail] = React.useState<AdminRecord | null>(null)
  const [createOpen, setCreateOpen] = React.useState(false)
  const [createMode, setCreateMode] = React.useState<"document" | "change" | "resign">("document")
  const [form, setForm] = React.useState<Record<string, string>>({})
  const [file, setFile] = React.useState<File | null>(null)
  const [formError, setFormError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)
  const [busyId, setBusyId] = React.useState("")
  const profilePhotoInputRef = React.useRef<HTMLInputElement>(null)

  const load = React.useCallback(async () => {
    const token = readStoredToken()
    if (!token) {
      setError("Please log in again to see your requests.")
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    const tasks: Array<Promise<unknown>> = []
    if (activeTab === "actions") {
      tasks.push(
        listAllMyActionItems(token)
          .then(setActions)
          .catch((errorObject) => {
            setActions([])
            throw errorObject
          }),
      )
    }
    if (activeTab === "resignation") {
      tasks.push(listMyOffboardingRequests(token, { strict: true }).then(setResignations))
    }
    if (activeTab === "timeline") {
      tasks.push(
        listMyRequests(token, { limit: 50 })
          .then(setTimeline)
          .catch((errorObject) => {
            setTimeline([])
            throw errorObject
          }),
      )
    }
    if (activeTab === "documents") {
      tasks.push(
        listMyDocuments(token)
          .then(setDocuments)
          .catch((errorObject) => {
            setDocuments([])
            throw errorObject
          }),
      )
    }
    if (activeTab === "profile-changes") {
      tasks.push(
        listMyProfileChangeRequests(token, { limit: 50 })
          .then(setChanges)
          .catch((errorObject) => {
            setChanges([])
            throw errorObject
          }),
      )
    }
    const results = await Promise.allSettled(tasks)
    const first = results.find((result) => result.status === "rejected")
    if (first && first.status === "rejected") {
      if (leaveIfForbidden(first.reason)) {
        setLoading(false)
        return
      }
      setError(first.reason instanceof Error ? first.reason.message : "Could not load this page.")
    }
    setLoading(false)
  }, [activeTab, leaveIfForbidden])

  React.useEffect(() => {
    setMounted(true)
    void load()
  }, [load])

  React.useEffect(() => {
    if (activeTab !== "resignation") return
    const refresh = () => { if (document.visibilityState === "visible") void load() }
    const timer = window.setInterval(refresh, 30000)
    window.addEventListener("focus", refresh)
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh) }
  }, [activeTab, load])

  async function uploadDocument() {
    const result = await documentForm.open(
      [
        { name: "title", label: "Title", required: true },
        {
          name: "document_type_code",
          label: "Document type",
          required: true,
          options: DOCUMENT_TYPES.filter((type) => type.value).map((type) => ({ value: type.value, label: type.label })),
        },
        { name: "expiry_date", label: "Expiry date" },
        { name: "notes", label: "Notes" },
      ],
      {
        title: "Upload a document",
        description: "Give the file a clear name so HR can find it later.",
        confirmLabel: "Upload",
        file: { label: "Attachment" },
      },
    )
    const token = readStoredToken()
    if (!result?.file || !token) return
    const { values, file: chosen } = result
    try {
      await uploadMyDocument(token, {
        title: values.title.trim(),
        description: values.notes?.trim() || undefined,
        document_type_code: values.document_type_code || undefined,
        expiry_date: values.expiry_date || undefined,
        file: await fileToBase64UploadDto(chosen),
      })
      toast.success("Document uploaded.")
      await load()
    } catch (errorObject) {
      toast.error(errorObject instanceof Error ? errorObject.message : "Could not upload the document.")
    }
  }

  function openCreate(mode: "document" | "change" | "resign") {
    if (mode === "document") {
      void uploadDocument()
      return
    }
    setCreateMode(mode)
    setForm(mode === "change" ? { request_type: "CONTACT_INFORMATION" } : {})
    setFile(null)
    setFormError(null)
    setCreateOpen(true)
  }

  async function onSave(mode: "document" | "change" | "resign" = createMode) {
    const token = readStoredToken()
    if (!token) return
    setSaving(true)
    setFormError(null)
    try {
      if (mode === "change") {
        const requestType = form.request_type || "CONTACT_INFORMATION"
        if (requestType === "PROFILE_PHOTO") {
          if (!file) throw new Error("Choose a photo to send for HR approval.")
          await uploadMyProfileChangePhoto(token, file)
          toast.success("Photo sent to HR for review.")
        } else {
          const changesPayload = collectChangePayload(requestType, form)
          if (Object.keys(changesPayload).length === 0) {
            throw new Error("Fill in at least one new value.")
          }
          const payload = {
            request_type: requestType,
            changes: changesPayload,
            reason: form.reason || undefined,
          }
          await validateMyProfileChangeRequest(token, payload)
          await createMyProfileChangeRequest(token, payload)
          toast.success("Sent to HR for review.")
        }
      } else {
        if (!form.last_working_date || !form.reason) {
          throw new Error("Last working day and a short reason are required.")
        }
        await submitMyResignation(token, {
          last_working_date: form.last_working_date,
          reason: form.reason,
          notice_date: form.notice_date || undefined,
        })
        window.dispatchEvent(
          new Event(EMPLOYEE_LIFECYCLE_REQUESTS_CHANGED),
        )
        toast.success("Resignation sent to HR.")
      }
      setCreateOpen(false)
      setFile(null)
      await load()
    } catch (errorObject) {
      setFormError(errorObject instanceof Error ? errorObject.message : "Could not save.")
    } finally {
      setSaving(false)
    }
  }

  const requestActions = actions.filter(isEmployeeRequestAction)
  const pendingActions = requestActions.filter(isOpenAction).length
  const doneActions = requestActions.filter((row) => readString(row, ["status"]).toUpperCase() === "COMPLETED").length


  const [statusFilter, setStatusFilter] = React.useState<StatusBucket>("")
  const [now] = React.useState(() => Date.now())
  const [changePanel, setChangePanel] = React.useState<{ row: AdminRecord; detail: AdminRecord | null; history: AdminRecord[]; loading: boolean } | null>(null)

  React.useEffect(() => setStatusFilter(""), [activeTab])

  const runAction = React.useCallback(
    async (key: string, work: (token: string) => Promise<unknown>, success: string, failureText: string) => {
      const token = readStoredToken()
      if (!token) return
      setBusyId(key)
      try {
        await work(token)
        toast.success(success)
        await load()
      } catch (errorObject) {
        toast.error(errorObject instanceof Error ? errorObject.message : failureText)
      } finally {
        setBusyId("")
      }
    },
    [load],
  )

  const openChange = (row: AdminRecord) => {
    const token = readStoredToken()
    const id = rowId(row)
    setChangePanel({ row, detail: null, history: [], loading: true })
    if (!token || !id) {
      setChangePanel({ row, detail: null, history: [], loading: false })
      return
    }
    void Promise.allSettled([getMyProfileChangeRequest(token, id), listMyProfileChangeRequestHistory(token, id)]).then(
      ([detailResult, historyResult]) =>
        setChangePanel((current) =>
          current && rowId(current.row) === id
            ? {
                row,
                detail: detailResult.status === "fulfilled" ? detailResult.value : null,
                history: historyResult.status === "fulfilled" ? historyResult.value : [],
                loading: false,
              }
            : current,
        ),
    )
  }

  const openFile = (row: AdminRecord, fileId: string) =>
    void runAction(
      `file-${fileId}`,
      async (token) => {
        const result = await previewMyProfileChangeRequestFile(token, rowId(row), fileId)
        downloadBlob(result.blob, result.filename)
      },
      "File downloaded.",
      "Could not open file.",
    )

  const changeActions = (row: AdminRecord, inPanel = false) => {
    const id = rowId(row)
    const status = readString(row, ["status"]).toUpperCase()
    if (!id) return null
    return (
      <span className={cn("inline-flex flex-wrap items-center gap-0.5", inPanel && "gap-2")}>
        {inPanel ? null : (
          <RecordActionButton label="View" icon={<EyeIcon className="size-3.5" />} onClick={() => openChange(row)} iconOnly />
        )}
        {["DRAFT", "CORRECTION_REQUIRED"].includes(status) ? (
          <RecordActionButton
            label="Send to HR"
            icon={<SendIcon className="size-3.5" />}
            disabled={busyId === `sub-${id}`}
            onClick={() => void runAction(`sub-${id}`, (token) => submitMyProfileChangeRequest(token, id), "Sent to HR.", "Could not send.")}
          />
        ) : null}
        {["DRAFT", "SUBMITTED", "IN_REVIEW"].includes(status) ? (
          <RecordActionButton
            label="Cancel"
            tone="danger"
            icon={<XIcon className="size-3.5" />}
            disabled={busyId === `can-${id}`}
            onClick={() => {
              void fluentConfirm("HR will stop reviewing this request.", { title: "Cancel this request?", confirmLabel: "Cancel request" }).then((ok) => {
                if (ok) void runAction(`can-${id}`, (token) => cancelMyProfileChangeRequest(token, id), "Cancelled.", "Could not cancel.")
              })
            }}
          />
        ) : null}
        {status === "DRAFT" ? (
          <RecordActionButton
            label="Delete"
            tone="danger"
            icon={<Trash2Icon className="size-3.5" />}
            disabled={busyId === `del-${id}`}
            onClick={() => {
              void fluentConfirm("This draft will be removed.", { title: "Delete draft?", confirmLabel: "Delete" }).then((ok) => {
                if (ok) void runAction(`del-${id}`, (token) => deleteMyProfileChangeRequest(token, id), "Deleted.", "Could not delete.")
              })
            }}
          />
        ) : null}
        {status === "REJECTED" && !inPanel ? (
          <RecordActionButton label="Request again" icon={<RotateCcwIcon className="size-3.5" />} onClick={() => openCreate("change")} />
        ) : null}
      </span>
    )
  }

  // ── derived lists ──
  const filterBy = (list: AdminRecord[]) =>
    statusFilter ? list.filter((row) => statusBucket(readString(row, ["status"], "")) === statusFilter) : list
  const bucketOptions = (list: AdminRecord[]) => {
    const counts = { open: 0, approved: 0, rejected: 0, closed: 0 }
    for (const row of list) counts[statusBucket(readString(row, ["status"], ""))] += 1
    return [
      { value: "" as StatusBucket, label: "All", count: list.length },
      { value: "open" as StatusBucket, label: "In progress", count: counts.open },
      { value: "approved" as StatusBucket, label: "Approved / done", count: counts.approved },
      { value: "rejected" as StatusBucket, label: "Rejected", count: counts.rejected },
      { value: "closed" as StatusBucket, label: "Cancelled / draft", count: counts.closed },
    ].filter((option) => option.value === "" || option.count > 0)
  }

  const timelineGroups = (() => {
    const groups = new Map<string, AdminRecord[]>()
    const sorted = [...filterBy(timeline)].sort((a, b) => requestTime(b) - requestTime(a))
    for (const row of sorted) {
      const time = requestTime(row)
      const key = time ? new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" }).format(new Date(time)) : "Undated"
      groups.set(key, [...(groups.get(key) ?? []), row])
    }
    return [...groups.entries()]
  })()

  const documentRecords: ProfileRecordDisplay[] = documents.map((row, index) => {
    const id = rowId(row)
    const expiry = String(row.expiryDate ?? row.expiry_date ?? "")
    const type = prettify(readString(row, ["documentTypeCode", "document_type_code", "type"], "General"))
    const download = () => {
      const token = readStoredToken()
      if (!token || !id) return
      setBusyId(id)
      void downloadMyDocument(token, id)
        .then((result) => downloadBlob(result.blob, result.filename))
        .catch((errorObject) => toast.error(errorObject instanceof Error ? errorObject.message : "Could not download."))
        .finally(() => setBusyId(""))
    }
    const preview = () => {
      const token = readStoredToken()
      if (!token || !id) return
      const tab = window.open("", "_blank")
      void downloadMyDocument(token, id)
        .then((result) => {
          const url = URL.createObjectURL(result.blob)
          if (tab) tab.location.href = url
          else window.location.assign(url)
          window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
        })
        .catch((errorObject) => {
          tab?.close()
          toast.error(errorObject instanceof Error ? errorObject.message : "Could not open the document.")
        })
    }
    return {
      key: `document-${id || index}`,
      heading: optionLabel(row),
      badges: (
        <RecordBadges inline>
          <RecordTag>{type}</RecordTag>
          <ExpiryTag date={expiry || null} />
        </RecordBadges>
      ),
      fields: [
        { label: "Type", value: type },
        ...(expiry ? [{ label: "Expires", value: formatDate(expiry) }] : []),
        ...(row.createdAt ?? row.created_at ? [{ label: "Uploaded", value: formatDate(row.createdAt ?? row.created_at) }] : []),
        ...(readString(row, ["description", "notes"], "") ? [{ label: "Notes", value: readString(row, ["description", "notes"], "") }] : []),
      ],
      actions: id ? (
        <span className="inline-flex items-center gap-0.5">
          <RecordActionButton label="Preview" icon={<EyeIcon className="size-3.5" />} onClick={preview} iconOnly />
          <RecordActionButton label="Download" icon={<DownloadIcon className="size-3.5" />} disabled={busyId === id} onClick={download} iconOnly />
          <RecordActionButton label="Details" icon={<InfoIcon className="size-3.5" />} onClick={() => setDetail(row)} iconOnly />
        </span>
      ) : undefined,
    }
  })

  const changeRecords: ProfileRecordDisplay[] = filterBy(changes).map((row, index) => {
    const status = readString(row, ["status"], "DRAFT")
    const reason = readString(row, ["rejection_reason", "rejectionReason", "correction_instructions", "review_comment"], "")
    return {
      key: `change-${rowId(row) || index}`,
      heading: prettify(readString(row, ["requestType", "request_type"], "Details")),
      badges: (
        <RecordBadges inline>
          <RecordStatusTag status={status} />
        </RecordBadges>
      ),
      fields: [
        ...(readString(row, ["reference_number", "referenceNumber"], "") ? [{ label: "Reference", value: readString(row, ["reference_number", "referenceNumber"], "") }] : []),
        { label: "Sent", value: formatDate(row.submitted_at ?? row.submittedAt ?? row.created_at ?? row.createdAt) },
        ...(readString(row, ["reason"], "") ? [{ label: "Why", value: readString(row, ["reason"], "") }] : []),
        ...(reason ? [{ label: statusBucket(status) === "rejected" ? "HR reason" : "HR comment", value: reason }] : []),
      ],
      actions: changeActions(row),
    }
  })

  const openChanges = changes.filter((row) => statusBucket(readString(row, ["status"], "")) === "open").length
  const approvedChanges = changes.filter((row) => statusBucket(readString(row, ["status"], "")) === "approved").length
  const rejectedChanges = changes.filter((row) => statusBucket(readString(row, ["status"], "")) === "rejected").length
  const openTimeline = timeline.filter((row) => statusBucket(readString(row, ["status"], "")) === "open").length
  const lastTimeline = timeline.reduce((latest, row) => Math.max(latest, requestTime(row)), 0)
  const expiringDocuments = documents.filter((row) => {
    const value = row.expiryDate ?? row.expiry_date
    if (!value) return false
    const days = (new Date(String(value)).getTime() - now) / 86_400_000
    return days <= 30
  }).length
  const changeFields = PROFILE_CHANGE_FIELDS[form.request_type || "CONTACT_INFORMATION"] ?? []
  const progress = Math.min(100, Math.max(0, Number(resignation?.progress_percentage) || 0))

  const refreshButton = (
    <FluentButton
      appearance="secondary"
      icon={mounted && loading ? <FluentLoadingIndicator className="size-4 animate-spin" /> : <ArrowClockwise20Regular />}
      aria-label="Refresh"
      title="Refresh"
      onClick={() => void load()}
      disabled={mounted ? loading : undefined}
    />
  )

  const createDialog = (
    <AppDrawer
      open={createOpen} onOpenChange={setCreateOpen}
      size="md"
      busy={saving}
      title="Ask HR to update your details"
      description="Fill in only the fields that should change. HR will review before anything is updated."
      footer={
        <>
          <FluentButton appearance="secondary" onClick={() => setCreateOpen(false)}>
            Cancel
          </FluentButton>
          <FluentButton appearance="primary" onClick={() => void onSave("change")} disabled={saving}>
            {saving ? <FluentLoadingIndicator className="size-4 animate-spin" /> : "Send to HR"}
          </FluentButton>
        </>
      }
    >
        
        <div className="grid gap-3">
          <FormField label="What should change">
            <FluentSelect
              ariaLabel="What should change"
              className="w-full"
              value={form.request_type ?? "CONTACT_INFORMATION"}
              onChange={(value) => setForm((current) => ({ request_type: value, reason: current.reason ?? "" }))}
              options={[
                { value: "CONTACT_INFORMATION", label: "Phone or email" },
                { value: "PERSONAL_INFORMATION", label: "Name or personal details" },
                { value: "ADDRESS_INFORMATION", label: "Address" },
                ...(form.request_type === "EMERGENCY_CONTACT" ? [{ value: "EMERGENCY_CONTACT", label: "Emergency contact" }] : []),
                { value: "PROFILE_PHOTO", label: "Profile photo" },
                { value: "OTHER_PROFILE_INFORMATION", label: "Something else" },
              ]}
            />
          </FormField>
          <Link href={MY_FAMILY_CONTACTS_URL} className="text-sm text-primary underline underline-offset-4">Update Family & Contacts</Link>
          {form.request_type === "PROFILE_PHOTO" ? (
            <FormField label="Photo">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={profilePhotoInputRef}
                  className="sr-only"
                  tabIndex={-1}
                  aria-hidden="true"
                  type="file"
                  accept="image/*"
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                />
                <FluentButton appearance="secondary" onClick={() => profilePhotoInputRef.current?.click()}>
                  Choose photo
                </FluentButton>
                <span className="text-sm text-muted-foreground">{file?.name ?? "No photo selected"}</span>
              </div>
            </FormField>
          ) : (
            changeFields.map((field) => (
              <FormField key={field.key} label={field.label}>
                {field.key === "phone" || field.key === "alternative_phone" ? (
                  <TanzaniaPhoneInput
                    ariaLabel={field.label}
                    value={form[field.key] ?? ""}
                    onChange={(value) => setForm((current) => ({ ...current, [field.key]: value }))}
                  />
                ) : field.type === "date" ? (
                  <DateInput
                    className="max-w-none"
                    value={form[field.key] ?? ""}
                    onValueChange={(value) => setForm((current) => ({ ...current, [field.key]: value }))}
                    placeholder={`Select ${field.label.toLowerCase()}`}
                  />
                ) : (
                  <Input
                    type={field.type ?? "text"}
                    value={form[field.key] ?? ""}
                    onChange={(event) => setForm((current) => ({ ...current, [field.key]: event.target.value }))}
                  />
                )}
              </FormField>
            ))
          )}
          <FormField label="Why (optional)">
            <Textarea
              formatting={false}
              resize="vertical"
              value={form.reason ?? ""}
              onChange={(event) => setForm((current) => ({ ...current, reason: event.target.value }))}
              placeholder="A short note for HR"
            />
          </FormField>
          {formError ? <ProfileNotice tone="danger">{formError}</ProfileNotice> : null}
        </div>
    </AppDrawer>
  )

  if (activeTab === "actions") {
    return (
      <section className="flex w-full min-w-0 flex-col gap-4 px-3 pb-6 pt-4 sm:px-4">
        <header className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="mt-1 flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight text-foreground">My requests</h1>
            <span className="text-xs tabular-nums text-muted-foreground">
              {loading ? "Updating…" : `${pendingActions} pending · ${doneActions} completed`}
            </span>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {actionItemId && <Link className="text-sm underline" href="/dashboard/me/requests/actions">View all company requests</Link>}
            {refreshButton}
          </div>
        </header>
        {error ? <ProfileErrorState message={error} onRetry={() => void load()} /> : null}
        <RequestActionInbox actions={actions} loading={loading} onRefresh={load} actionItemId={actionItemId} />
      </section>
    )
  }

  const meta = PAGE_META[activeTab]
  const facts: SelfServiceFact[] | undefined =
    loading && !mounted
      ? undefined
      : activeTab === "timeline"
        ? [
            { icon: <History16Regular />, label: "Requests sent", value: String(timeline.length), hint: "Latest 50" },
            { icon: <Clock16Regular />, label: "In progress", value: String(openTimeline), hint: openTimeline ? "Waiting for a decision" : "Nothing waiting" },
            { icon: <CheckmarkCircle16Regular />, label: "Approved / done", value: String(timeline.filter((row) => statusBucket(readString(row, ["status"], "")) === "approved").length), hint: null },
            { icon: <CalendarLtr16Regular />, label: "Last update", value: lastTimeline ? formatDate(new Date(lastTimeline).toISOString()) : "—", hint: null },
          ]
        : activeTab === "documents"
          ? [
              { icon: <DocumentBulletList16Regular />, label: "Files uploaded", value: String(documents.length), hint: null },
              { icon: <Warning16Regular />, label: "Expired or expiring", value: String(expiringDocuments), hint: "Within 30 days" },
            ]
          : activeTab === "profile-changes"
            ? [
                { icon: <DocumentBulletList16Regular />, label: "Total requests", value: String(changes.length), hint: null },
                { icon: <Clock16Regular />, label: "Awaiting review", value: String(openChanges), hint: null },
                { icon: <CheckmarkCircle16Regular />, label: "Approved", value: String(approvedChanges), hint: null },
                { icon: <DismissCircle16Regular />, label: "Rejected", value: String(rejectedChanges), hint: rejectedChanges ? "See HR reason" : null },
              ]
            : [
                { icon: <Clock16Regular />, label: "Status", value: resignation ? formatStatusLabel(resignationStatus) : "Not submitted", hint: resignation ? String(resignation.offboarding_code ?? "") || null : null },
                { icon: <CalendarLtr16Regular />, label: "Last working day", value: resignation ? formatDate(resignation.last_working_date) : "—", hint: null },
                { icon: <Send16Regular />, label: "Sent to HR", value: resignation ? formatDate(resignation.submitted_at) : "—", hint: null },
                { icon: <Briefcase16Regular />, label: "Offboarding", value: resignation && stage >= 2 ? `${progress}%` : "—", hint: resignation?.completed_at ? `Completed ${formatDate(resignation.completed_at)}` : null },
              ]

  const resignationSteps: TimelineStep[] = [
    { key: "send", title: "Send to HR", description: "Submit your dates and reason", icon: Send20Regular },
    { key: "review", title: "HR review", description: "HR reviews your notice", icon: PersonFeedback20Regular },
    { key: "offboarding", title: "Offboarding", description: "Employment ends after completion", icon: Briefcase20Regular },
  ].map((step, index) => ({
    key: step.key,
    title: step.title,
    description: step.description,
    state: stopped && index === stage ? "stopped" : index < stage ? "done" : index === stage && !error ? "current" : "upcoming",
    badge: index === stage && !stopped && !error ? <RecordTag tone="primary">{loading ? "Checking…" : "You are here"}</RecordTag> : undefined,
  }))

  return (
    <SelfServicePage
      icon={meta.icon}
      title={meta.title}
      description={meta.description}
      facts={facts}
      badges={activeTab === "resignation" && resignation ? <RecordStatusTag status={resignationStatus} /> : null}
      actions={
        <>
          {refreshButton}
          {activeTab === "timeline" || activeTab === "profile-changes" ? (
            <FluentButton appearance="primary" icon={<Add20Regular />} onClick={() => openCreate("change")}>
              {activeTab === "timeline" ? "New request" : "Ask HR to update"}
            </FluentButton>
          ) : null}
          {activeTab === "documents" ? (
            <FluentButton appearance="primary" icon={<Add20Regular />} onClick={() => openCreate("document")}>
              Upload a file
            </FluentButton>
          ) : null}
        </>
      }
    >
      {documentForm.dialog}
      <SelfServiceStack>
        {error ? <ProfileErrorState message={error} onRetry={() => void load()} /> : null}

        {activeTab === "timeline" ? (
          <section className="min-w-0">
            <ProfileSectionHeader title="Request timeline" description="Newest first, grouped by month" />
            {timeline.length ? (
              <div className="mb-4">
                <RecordFilterChips<StatusBucket> ariaLabel="Filter by status" value={statusFilter} onChange={setStatusFilter} options={bucketOptions(timeline)} />
              </div>
            ) : null}
            {loading ? (
              <ProfileLoadingState label="Loading your requests…" />
            ) : timelineGroups.length ? (
              <div className="flex flex-col gap-6">
                {timelineGroups.map(([month, entries]) => (
                  <div key={month} className="min-w-0">
                    <h3 className="mb-3 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{month}</h3>
                    <div className="rounded-lg border border-border bg-background p-4">
                      <StepTimeline
                        ariaLabel={`Requests in ${month}`}
                        steps={entries.map((row, index) => {
                          const status = readString(row, ["status"], "OPEN")
                          const bucket = statusBucket(status)
                          return {
                            key: `${rowId(row) || index}`,
                            state: bucket === "approved" ? "done" : bucket === "rejected" ? "stopped" : bucket === "open" ? "current" : "upcoming",
                            title: (
                              <button type="button" className="text-left hover:underline" onClick={() => setDetail(row)}>
                                {readString(row, ["title", "summary", "name", "requestType", "request_type"], `Request #${rowId(row)}`)}
                              </button>
                            ),
                            badge: <RecordStatusTag status={status} />,
                            description: prettify(readString(row, ["sourceModule", "source_module", "module", "type", "kind"], "Request")),
                            meta: formatDate(row.updatedAt ?? row.updated_at ?? row.createdAt ?? row.created_at),
                          }
                        })}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <ProfileRecordEmpty
                title="Requests"
                message={timeline.length ? "No requests match this filter." : copy.empty}
                actionLabel={timeline.length ? undefined : "New request"}
                onAction={timeline.length ? undefined : () => openCreate("change")}
              />
            )}
          </section>
        ) : null}

        {activeTab === "documents" ? (
          loading ? (
            <ProfileLoadingState label="Loading your documents…" />
          ) : documentRecords.length ? (
            <ProfileReadOnlyCollection title="Uploaded files" emptyMessage={copy.empty} records={documentRecords} pageSize={24} />
          ) : (
            <ProfileRecordEmpty title="Documents" message={copy.empty} actionLabel="Upload a file" onAction={() => openCreate("document")} />
          )
        ) : null}

        {activeTab === "profile-changes" ? (
          loading ? (
            <ProfileLoadingState label="Loading your change requests…" />
          ) : changes.length ? (
            <ProfileReadOnlyCollection
              title="Change requests"
              description={`${openChanges} awaiting review`}
              emptyMessage="No requests match this filter."
              records={changeRecords}
              pageSize={24}
              toolbar={<RecordFilterChips<StatusBucket> ariaLabel="Filter by status" value={statusFilter} onChange={setStatusFilter} options={bucketOptions(changes)} />}
            />
          ) : (
            <ProfileRecordEmpty title="Change requests" message={copy.empty} actionLabel="Ask HR to update" onAction={() => openCreate("change")} />
          )
        ) : null}

        {activeTab === "resignation" ? (
          <>
            <ProfileNotice tone="info">
              Sending a resignation notifies HR. Your employment continues until HR completes offboarding.
            </ProfileNotice>
            <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(16rem,0.7fr)_minmax(0,1.3fr)]">
              <ProfileInfoCard title="Resignation progress" description="Where your resignation is now">
                <StepTimeline ariaLabel="Resignation process" steps={resignationSteps} />
              </ProfileInfoCard>
              {loading && !resignation ? (
                <ProfileLoadingState label="Checking your resignation…" rows={2} />
              ) : resignation ? (
                <ProfileInfoCard
                  title="Submitted resignation"
                  description="Track HR review and your final offboarding progress."
                  actions={<RecordStatusTag status={resignationStatus} />}
                >
                  <div aria-live="polite" className="flex flex-col gap-4">
                    {stopped ? (
                      <ProfileNotice tone="warning">This request was {resignationStatus}. Contact HR if you need clarification.</ProfileNotice>
                    ) : null}
                    <RecordFieldGrid
                      fields={[
                        { label: "Reference", value: String(resignation.offboarding_code ?? "Your resignation") },
                        { label: "Sent to HR", value: formatDate(resignation.submitted_at) },
                        { label: "Last working day", value: formatDate(resignation.last_working_date) },
                        { label: "Updated", value: formatDate(resignation.updated_at) },
                        ...(resignation.completed_at ? [{ label: "Completed", value: formatDate(resignation.completed_at) }] : []),
                        ...(readString(resignation, ["reason"], "") ? [{ label: "Reason", value: readString(resignation, ["reason"], "") }] : []),
                      ]}
                    />
                    {stage >= 2 && !stopped ? (
                      <div className="flex flex-col gap-2">
                        <p className="text-xs text-muted-foreground">Offboarding checklist · {progress}%</p>
                        <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Offboarding checklist progress" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
                          <div className="h-full rounded-full bg-primary" style={{ width: `${progress}%` }} />
                        </div>
                        {stage !== 3 ? <p className="text-xs text-muted-foreground">Employment continues until HR finalizes offboarding.</p> : null}
                      </div>
                    ) : null}
                  </div>
                </ProfileInfoCard>
              ) : !error ? (
                <ProfileInfoCard title="Submit your resignation" description="Provide your dates and a short explanation for HR.">
                  <form
                    className="flex min-w-0 flex-col gap-4"
                    onSubmit={(event) => {
                      event.preventDefault()
                      void onSave("resign")
                    }}
                  >
                    <div className="grid gap-4 sm:grid-cols-2">
                      <FormField label="Last working day" required>
                        <DateInput
                          id="resignation-last-working-date"
                          className="!max-w-none"
                          value={form.last_working_date ?? ""}
                          onChange={(event) => setForm((current) => ({ ...current, last_working_date: event.target.value }))}
                          disabled={saving}
                        />
                      </FormField>
                      <FormField label="Notice date (optional)">
                        <DateInput
                          id="resignation-notice-date"
                          className="!max-w-none"
                          value={form.notice_date ?? ""}
                          onChange={(event) => setForm((current) => ({ ...current, notice_date: event.target.value }))}
                          disabled={saving}
                        />
                      </FormField>
                    </div>
                    <FormField label="Reason" required hint="Share a short explanation for HR.">
                      <Textarea
                        formatting={false}
                        value={form.reason ?? ""}
                        onChange={(event) => setForm((current) => ({ ...current, reason: event.target.value }))}
                        placeholder="Enter your reason for resigning"
                        rows={4}
                        resize="vertical"
                        disabled={saving}
                      />
                    </FormField>
                    {formError ? <ProfileNotice tone="danger">{formError}</ProfileNotice> : null}
                    <div className="flex justify-end border-t border-border pt-3">
                      <FluentButton type="submit" appearance="primary" icon={saving ? <FluentLoadingIndicator /> : <Send20Regular />} disabled={saving}>
                        {saving ? "Sending…" : "Send to HR"}
                      </FluentButton>
                    </div>
                  </form>
                </ProfileInfoCard>
              ) : null}
            </div>
          </>
        ) : null}
      </SelfServiceStack>

      <RecordDetailsDialog open={Boolean(detail)} onOpenChange={(open) => !open && setDetail(null)} title={optionLabel(detail)} row={detail} />

      <ProfileSidePanel
        open={changePanel !== null}
        onOpenChange={(open) => (!open ? setChangePanel(null) : undefined)}
        title={changePanel ? prettify(readString(changePanel.row, ["requestType", "request_type"], "Profile change")) : ""}
        description={changePanel ? readString(changePanel.detail ?? changePanel.row, ["reference_number", "referenceNumber"], "Profile change request") : undefined}
        footer={changePanel ? changeActions(changePanel.detail ?? changePanel.row, true) : undefined}
      >
        {changePanel ? <ProfileChangeDetail state={changePanel} onOpenFile={openFile} /> : null}
      </ProfileSidePanel>

      {createDialog}
    </SelfServicePage>
  )
}

/** Current vs requested values, HR decision and audit history of one request. */
function ProfileChangeDetail({
  state,
  onOpenFile,
}: {
  state: { row: AdminRecord; detail: AdminRecord | null; history: AdminRecord[]; loading: boolean }
  onOpenFile: (row: AdminRecord, fileId: string) => void
}) {
  const record = state.detail ?? state.row
  const status = readString(record, ["status"], "DRAFT")
  const items = Array.isArray(record.items) ? (record.items as AdminRecord[]) : []
  const changesObject = record.changes && typeof record.changes === "object" ? (record.changes as AdminRecord) : null
  const reason = readString(record, ["rejection_reason", "rejectionReason", "correction_instructions", "review_comment"], "")
  const files = profileChangeFiles(record)
  const rows = items.length
    ? items.map((item) => ({
        key: String(item.id ?? item.field_name),
        label: readString(item, ["field_label", "field_name"], "Field"),
        before: readString(item, ["old_value"], "—"),
        after: readString(item, ["new_value"], "—"),
        comment: readString(item, ["review_comment"], ""),
        status: readString(item, ["status"], ""),
      }))
    : Object.entries(changesObject ?? {}).map(([key, value]) => ({
        key,
        label: prettify(key),
        before: "—",
        after: String(value ?? "—"),
        comment: "",
        status: "",
      }))

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <RecordStatusTag status={status} />
        <span className="text-xs text-muted-foreground">
          Sent {formatDate(record.submitted_at ?? record.submittedAt ?? record.created_at ?? record.createdAt)}
        </span>
      </div>
      {reason ? (
        <ProfileNotice tone={statusBucket(status) === "rejected" ? "danger" : "warning"}>
          <span className="font-semibold">HR {statusBucket(status) === "rejected" ? "reason" : "comment"}:</span> {reason}
        </ProfileNotice>
      ) : null}
      <section className="min-w-0">
        <ProfileSectionHeader title="Requested changes" description="Current value on your profile and the value you asked for" />
        {state.loading && !rows.length ? (
          <ProfileLoadingState rows={2} />
        ) : rows.length ? (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-background">
            {rows.map((row) => (
              <li key={row.key} className="grid gap-1 px-4 py-3 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
                <span className="text-[11px] font-medium text-muted-foreground">{row.label}</span>
                <span className="min-w-0 text-sm break-words">
                  <span className="text-muted-foreground line-through">{row.before}</span>
                  <span className="mx-1.5 text-muted-foreground">→</span>
                  <span className="font-medium text-foreground">{row.after}</span>
                  {row.status ? <span className="ml-2 align-middle"><RecordStatusTag status={row.status} /></span> : null}
                  {row.comment ? <span className="mt-1 block text-xs text-muted-foreground">HR: {row.comment}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No field details are available for this request.</p>
        )}
      </section>
      {files.length ? (
        <section className="min-w-0">
          <ProfileSectionHeader title="Attached files" count={files.length} />
          <ul className="flex flex-wrap gap-2">
            {files.map((fileItem) => (
              <li key={fileItem.id}>
                <button
                  type="button"
                  onClick={() => onOpenFile(record, fileItem.id)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-muted"
                >
                  <DownloadIcon className="size-3.5" aria-hidden="true" />
                  {fileItem.name}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section className="min-w-0">
        <ProfileSectionHeader title="Approval history" description="Every step this request has gone through" />
        {state.loading ? (
          <ProfileLoadingState rows={2} />
        ) : state.history.length ? (
          <StepTimeline
            ariaLabel="Approval history"
            steps={state.history.map((event, index) => {
              const action = readString(event, ["action", "event", "new_status", "status", "type"], "Update")
              const bucket = statusBucket(action)
              return {
                key: `${rowId(event) || index}`,
                title: prettify(action),
                description: readString(event, ["comment", "note", "message"], "") || undefined,
                meta: formatDate(event.createdAt ?? event.created_at),
                state: bucket === "rejected" ? "stopped" : index === state.history.length - 1 && bucket === "open" ? "current" : "done",
              }
            })}
          />
        ) : (
          <p className="text-sm text-muted-foreground">No history yet.</p>
        )}
      </section>
    </div>
  )
}
