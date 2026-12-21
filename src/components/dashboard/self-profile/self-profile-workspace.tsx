"use client"

import { FamilyContactsSection } from "@/components/dashboard/employee-profile/family-contacts-section"
import { ProfileTrainingHistory } from "@/components/dashboard/employee-profile/training-history"
import { getContactFilter, type ContactRequirements } from "@/lib/family-contacts"

import * as React from "react"
import Link from "next/link"
import { Button as FluentButton } from "@fluentui/react-components"
import {
  Briefcase20Regular,
  DocumentText20Regular,
  Grid20Regular,
  HatGraduation20Regular,
  History20Regular,
  Person20Regular,
  Wallet20Regular,
} from "@fluentui/react-icons"
import { EyeIcon, PencilIcon, RotateCcwIcon, SendIcon, Trash2Icon, XIcon } from "lucide-react"

import { PageShell, PageShellBody, PageShellTabs } from "@/components/dashboard/page-shell"
import { EmployeeProfileHero } from "@/components/dashboard/employee-profile/employee-profile-hero"
import { ProfileSidePanel } from "@/components/dashboard/employee-profile/profile-side-panel"
import { ProfileSectionTabs } from "@/components/dashboard/employee-profile/profile-section-tabs"
import {
  ExpiryTag,
  ProfileAddButton,
  ProfileCompletenessBar,
  ProfileGroupCard,
  ProfileOverviewGrid,
  ProfileRecordCollection,
  ProfileRecordEmpty,
  ProfileSectionHeader,
  RecordActionButton,
  RecordBadges,
  RecordFieldGrid,
  RecordTag,
  useProfileRecordView,
  type ProfileRecordDisplay,
  type RecordFieldEntry,
} from "@/components/dashboard/employee-profile/profile-record-views"
import {
  asRecord,
  asRecordArray,
  employeeDisplayName,
  formatDateTime,
  formatLabelValue,
  formatProfileDate,
  readString,
} from "@/components/dashboard/employee-profile/profile-shared"
import {
  AwaitingHrTag,
  MyProfileRecordHistory,
  RECORD_LABELS,
  SENSITIVE_RECORD_TYPES,
  listMyRecordChanges,
  recordIdOf,
  useMyProfileRecordEditor,
  type ProfileRecordType,
} from "@/components/dashboard/profile-records/profile-records"
import {
  ProfileInfoCard,
  ProfileReadOnlyCollection,
  ProfileReadOnlyNote,
} from "@/components/dashboard/employee-profile/profile-kit"
import { SelfServiceStack } from "@/components/dashboard/self-service/self-service-page"
import { MyDocumentsSection } from "@/components/dashboard/profile-records/my-documents-section"
import type { AdminRecord } from "@/lib/admin-api"
import { cn } from "@/lib/utils"

export type SelfProfileTab =
  | "overview"
  | "personal"
  | "employment"
  | "qualifications"
  | "financial"
  | "documents"
  | "requests"

export const SELF_PROFILE_TABS: SelfProfileTab[] = [
  "overview",
  "personal",
  "employment",
  "qualifications",
  "financial",
  "documents",
  "requests",
]

const SELF_PROFILE_SECTIONS = {
  personal: [
    { id: "personal-details", label: "Personal details" },
    { id: "contacts", label: "Contacts" },
    { id: "addresses", label: "Addresses" },
    { id: "family-contacts", label: "Family & Contacts" },
    { id: "identifications", label: "Identifications" },
  ],
  employment: [
    { id: "employment-details", label: "Employment details" },
    { id: "departments", label: "Departments" },
    { id: "positions", label: "Positions" },
    { id: "work-schedule", label: "Work schedule" },
  ],
  qualifications: [
    { id: "academic-qualifications", label: "Academic Qualifications" },
    { id: "professional-qualifications", label: "Professional Qualifications" },
    { id: "experience-details", label: "Experience Details" },
  ],
  financial: [
    { id: "bank-accounts", label: "Bank Accounts" },
    { id: "tax-and-social-security", label: "Tax and social security" },
  ],
  requests: [
    { id: "profile-requests", label: "Profile requests" },
    { id: "record-change-history", label: "Record change history" },
  ],
} as const

export type SelfProfileSection = (typeof SELF_PROFILE_SECTIONS)[keyof typeof SELF_PROFILE_SECTIONS][number]["id"]

function normalizeSelfProfileSection(value?: string | null) {
  const key = value?.trim().toLowerCase().replaceAll("_", "-")
  if (getContactFilter(key) !== "all") return "family-contacts"
  if (key === "change-history") return "record-change-history"
  return key
}

/** Old ?tab= / ?section= links (dashboard cards, bookmarks) → new tab. */
export function resolveSelfProfileTab(tab: string | null | undefined, section?: string | null): SelfProfileTab {
  const value = (tab ?? "").trim()
  if ((SELF_PROFILE_TABS as string[]).includes(value)) return value as SelfProfileTab
  if (value === "assignments") return "employment"
  if (value === "updates") return "requests"
  if (section === "documents") return "documents"
  const key = normalizeSelfProfileSection(section ?? tab)
  const group = Object.entries(SELF_PROFILE_SECTIONS).find(([, sections]) => sections.some((item) => item.id === key))
  return (group?.[0] as SelfProfileTab | undefined) ?? (value === "records" ? "qualifications" : "overview")
}

/** Personal-details request kinds the parent's section editor understands. */
export type SelfProfileEditorTarget = "personal-details" | "profile-photo"

const TAX_ID_TYPES = new Set(["tax_id", "social_security"])

// ───────────────────────────── helpers ─────────────────────────────

function present(value: string | null | undefined) {
  return Boolean(value && value.trim() && value !== "-")
}

function field(label: string, value: string | null | undefined): RecordFieldEntry | null {
  return present(value) ? { label, value: String(value) } : null
}

function fields(...entries: Array<RecordFieldEntry | null>) {
  return entries.filter((entry): entry is RecordFieldEntry => entry !== null)
}

function dateField(label: string, value: unknown) {
  return field(label, formatProfileDate(value))
}

function joinParts(...parts: string[]) {
  return parts.filter(present).join(", ")
}

function nameOf(value: unknown, keys = ["name", "position_name", "department_name", "branch_name"]) {
  const record = asRecord(value)
  return record ? readString(record, keys) : "-"
}

function lower(value: unknown) {
  return String(value ?? "").trim().toLowerCase()
}

function isYes(value: unknown) {
  return value === true || value === "true" || value === 1
}

function requestStatusTone(status: string): "neutral" | "success" | "warning" | "danger" | "primary" {
  const key = status.toLowerCase()
  if (key.includes("approv") || key.includes("applied") || key.includes("complete")) return "success"
  if (key.includes("reject") || key.includes("denied")) return "danger"
  if (key.includes("cancel") || key.includes("draft")) return "neutral"
  if (key.includes("correction")) return "warning"
  return "warning"
}

function isOpenRequestStatus(status: string) {
  const key = status.toLowerCase()
  return !["approved", "rejected", "cancelled", "canceled", "completed", "applied"].some((closed) => key.includes(closed))
}

// ───────────────────────────── record config ─────────────────────────────

type RecordSectionConfig = {
  type: ProfileRecordType
  title: string
  /** Expected on a complete profile; empty shows "Needs attention". */
  expected?: boolean
  emptyMessage: string
  heading: (record: AdminRecord) => string
  fields: (record: AdminRecord) => RecordFieldEntry[]
  badges?: (record: AdminRecord) => React.ReactNode
  /** Limits which records of this type the section shows. */
  filter?: (record: AdminRecord) => boolean
  addDefaults?: Record<string, string>
}

const CONTACTS: RecordSectionConfig = {
  type: "contact",
  title: "Contacts",
  expected: true,
  emptyMessage: "Add a personal phone number or email address.",
  heading: (record) => formatLabelValue(readString(record, ["contact_type"])) || "Contact",
  fields: (record) =>
    fields(
      field("Phone", readString(record, ["phone_number", "phone"])),
      field("Email", readString(record, ["email"])),
      field("Notes", readString(record, ["notes"])),
    ),
  badges: (record) => <RecordBadges inline isPrimary={isYes(record.is_primary)} verified={isYes(record.is_verified) ? "Yes" : undefined} />,
}

const ADDRESSES: RecordSectionConfig = {
  type: "address",
  title: "Addresses",
  expected: true,
  emptyMessage: "Add your home or postal address.",
  heading: (record) => formatLabelValue(readString(record, ["address_type", "type"])) || "Address",
  fields: (record) =>
    fields(
      field("Address", joinParts(readString(record, ["address_line_1", "address_line", "address"]), readString(record, ["address_line_2"]))),
      field("City", readString(record, ["city"])),
      field("State / region", readString(record, ["state", "region", "province"])),
      field("Postal code", readString(record, ["postal_code"])),
      field("Country", readString(record, ["country"])),
    ),
  badges: (record) => <RecordBadges inline isPrimary={isYes(record.is_primary)} />,
}

const RELATIVES: RecordSectionConfig = {
  type: "relative",
  title: "Next of kin and emergency contacts",
  expected: true,
  emptyMessage: "Add someone HR can contact in an emergency.",
  heading: (record) => readString(record, ["full_name", "name"]),
  fields: (record) =>
    fields(
      field("Relationship", formatLabelValue(readString(record, ["relationship"]))),
      field("Phone", readString(record, ["phone_number", "phone"])),
      field("Email", readString(record, ["email"])),
      field("Address", readString(record, ["address"])),
      field("Occupation", readString(record, ["occupation"])),
    ),
}

const IDENTIFICATIONS: RecordSectionConfig = {
  type: "identification",
  title: "Identifications",
  expected: true,
  emptyMessage: "Add your national ID, passport or work permit.",
  heading: (record) => formatLabelValue(readString(record, ["identification_type", "type"])) || "ID",
  fields: (record) =>
    fields(
      field("Number", readString(record, ["identification_number", "number", "id_number"])),
      field("Issuing country", readString(record, ["issued_country"])),
      field("Issuing authority", readString(record, ["issuing_authority"])),
      dateField("Issue date", record.issue_date),
      dateField("Expiry date", record.expiry_date),
    ),
  badges: (record) => <RecordBadges inline><ExpiryTag date={typeof record.expiry_date === "string" ? record.expiry_date : null} /></RecordBadges>,
  filter: (record) => !TAX_ID_TYPES.has(lower(record.identification_type)),
}

const TAX_IDS: RecordSectionConfig = {
  ...IDENTIFICATIONS,
  title: "Tax and social security numbers",
  expected: false,
  emptyMessage: "Add your TIN or social security (pension) number.",
  filter: (record) => TAX_ID_TYPES.has(lower(record.identification_type)),
  addDefaults: { identification_type: "tax_id" },
}

const BANK_ACCOUNTS: RecordSectionConfig = {
  type: "bank_account",
  title: "Bank accounts",
  expected: true,
  emptyMessage: "Add the account your salary is paid into.",
  heading: (record) => readString(record, ["bank_name"]),
  fields: (record) =>
    fields(
      field("Account name", readString(record, ["account_name"])),
      field("Account number", readString(record, ["account_number"])),
      field("Branch", readString(record, ["branch_name"])),
      field("Currency", readString(record, ["account_currency", "currency"])),
      field("SWIFT code", readString(record, ["swift_code"])),
    ),
  badges: (record) => {
    const status = readString(record, ["verification_status"])
    return (
      <RecordBadges inline isPrimary={isYes(record.is_primary)}>
        <RecordTag tone={lower(status) === "verified" ? "success" : "warning"}>
          {present(status) ? formatLabelValue(status) : "Pending verification"}
        </RecordTag>
      </RecordBadges>
    )
  },
}

const ACADEMIC: RecordSectionConfig = {
  type: "academic_qualification",
  title: "Academic qualifications",
  expected: true,
  emptyMessage: "Add your degrees, diplomas and certificates.",
  heading: (record) => readString(record, ["degree_or_certificate", "qualification", "name"]),
  fields: (record) =>
    fields(
      field("Level", formatLabelValue(readString(record, ["education_level"]))),
      field("Institution", readString(record, ["institution_name", "institution"])),
      field("Field of study", readString(record, ["field_of_study"])),
      field("Country", readString(record, ["country_of_residence"])),
      dateField("Started", record.start_date),
      dateField("Completed", record.end_date),
    ),
}

const PROFESSIONAL: RecordSectionConfig = {
  type: "professional_qualification",
  title: "Professional certifications",
  emptyMessage: "Add professional certificates and memberships.",
  heading: (record) => readString(record, ["programme_name", "qualification", "name"]),
  fields: (record) =>
    fields(
      field("Issuer", readString(record, ["issuing_organization", "issuer"])),
      field("Institution", readString(record, ["institution_name"])),
      field("Country", readString(record, ["country_of_residence"])),
      dateField("Issued", record.issue_date),
      dateField("Expires", record.expiry_date),
    ),
  badges: (record) => <RecordBadges inline><ExpiryTag date={typeof record.expiry_date === "string" ? record.expiry_date : null} /></RecordBadges>,
}

const EXPERIENCE: RecordSectionConfig = {
  type: "experience",
  title: "Work experience",
  emptyMessage: "Add your previous employers and roles.",
  heading: (record) => readString(record, ["company_name", "company"]),
  fields: (record) =>
    fields(
      field("Job title", readString(record, ["job_title", "role", "position"])),
      dateField("Started", record.start_date),
      field("Ended", record.end_date ? formatProfileDate(record.end_date) : "Present"),
      field("Responsibilities", readString(record, ["responsibilities_description"])),
    ),
}

const RECORD_SOURCE: Record<ProfileRecordType, string[]> = {
  contact: ["contacts"],
  address: ["addresses"],
  relative: ["relatives"],
  identification: ["identifications"],
  bank_account: ["bank_accounts"],
  academic_qualification: ["academic_qualifications"],
  professional_qualification: ["professional_qualifications"],
  experience: ["experience_details"],
}

function recordsFor(employee: AdminRecord, config: RecordSectionConfig) {
  const list = RECORD_SOURCE[config.type].flatMap((key) => asRecordArray(employee[key]))
  return config.filter ? list.filter(config.filter) : list
}

// ───────────────────────────── pending state ─────────────────────────────

type PendingState = {
  /** `${type}:${id}` of records with a request waiting for HR. */
  records: Set<string>
  /** New records waiting for HR, per type. */
  creates: Map<ProfileRecordType, AdminRecord[]>
  count: number
  rejected: AdminRecord[]
}

function buildPendingState(changes: AdminRecord[]): PendingState {
  const records = new Set<string>()
  const creates = new Map<ProfileRecordType, AdminRecord[]>()
  let count = 0
  for (const change of changes) {
    if (change.status !== "PENDING_HR") continue
    count += 1
    const type = String(change.record_type) as ProfileRecordType
    if (change.record_id != null) records.add(`${type}:${String(change.record_id)}`)
    else if (change.action === "CREATE") creates.set(type, [...(creates.get(type) ?? []), change])
  }
  const weekAgo = Date.now() - 14 * 86_400_000
  const rejected = changes.filter(
    (change) => change.status === "REJECTED" && new Date(String(change.reviewed_at ?? change.created_at ?? 0)).getTime() >= weekAgo,
  )
  return { records, creates, count, rejected }
}

// ───────────────────────────── building blocks ─────────────────────────────

type ViewPanelState = { title: string; heading: string; fields: RecordFieldEntry[]; note?: string } | null




function RecordSection({
  config,
  employee,
  editor,
  pending,
  onView,
}: {
  config: RecordSectionConfig
  employee: AdminRecord
  editor: ReturnType<typeof useMyProfileRecordEditor>
  pending: PendingState
  onView: (state: ViewPanelState) => void
}) {
  const [view, setView] = useProfileRecordView()
  const items = recordsFor(employee, config)
  const sensitive = SENSITIVE_RECORD_TYPES.includes(config.type)
  const waiting = (pending.creates.get(config.type) ?? []).filter((change) => {
    if (!config.filter) return true
    const values = asRecord(change.requested_values) ?? {}
    return config.filter(values)
  })
  const label = RECORD_LABELS[config.type]

  const records: ProfileRecordDisplay[] = items.map((record, index) => {
    const id = recordIdOf(record)
    const isPending = id !== null && pending.records.has(`${config.type}:${id}`)
    const heading = present(config.heading(record)) ? config.heading(record) : label
    const recordFields = config.fields(record)
    return {
      key: `${config.type}-${id ?? index}`,
      heading,
      badges: config.badges?.(record),
      fields: recordFields,
      meta: isPending ? "A change is waiting for HR approval" : undefined,
      actions: (
        <span className="inline-flex flex-wrap items-center gap-0.5">
          <RecordActionButton
            label="View"
            ariaLabel={`View ${heading}`}
            icon={<EyeIcon className="size-3.5" />}
            onClick={() => onView({ title: config.title, heading, fields: recordFields })}
            iconOnly
          />
          {id === null ? null : isPending ? (
            <AwaitingHrTag />
          ) : (
            <>
              <RecordActionButton
                label="Edit"
                ariaLabel={`Edit ${label}`}
                icon={<PencilIcon className="size-3.5" />}
                disabled={editor.busy}
                onClick={() => void editor.edit(config.type, record)}
                iconOnly
              />
              <RecordActionButton
                label="Delete"
                ariaLabel={`Delete ${label}`}
                tone="danger"
                icon={<Trash2Icon className="size-3.5" />}
                disabled={editor.busy}
                onClick={() => void editor.remove(config.type, record)}
                iconOnly
              />
            </>
          )}
        </span>
      ),
    }
  })

  const add = () => void editor.add(config.type, config.addDefaults)
  const isMissing = Boolean(config.expected) && items.length === 0 && waiting.length === 0

  return (
    <section className="min-w-0">
      <ProfileSectionHeader
        title={config.title}
        count={items.length}
        description={
          sensitive
            ? `${items.length ? `${items.length} record${items.length === 1 ? "" : "s"} · ` : ""}Changes need HR approval`
            : undefined
        }
        highlighted={isMissing}
        view={view}
        onViewChange={setView}
        actions={<ProfileAddButton onClick={add} />}
      />
      {waiting.length ? (
        <p className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
          {waiting.length} new {label.toLowerCase()} record{waiting.length === 1 ? " is" : "s are"} waiting for HR approval
          and will appear here once approved.
        </p>
      ) : null}
      {records.length ? (
        <ProfileRecordCollection title={config.title} view={view} records={records} />
      ) : (
        <ProfileRecordEmpty
          title={config.title}
          message={config.emptyMessage}
          actionLabel={`Add ${label.toLowerCase()}`}
          onAction={add}
        />
      )}
    </section>
  )
}

// ───────────────────────────── workspace ─────────────────────────────

export function SelfProfileWorkspace({
  employee,
  currentUser,
  token,
  photoUrl,
  activeTab,
  onTabChange,
  onRefresh,
  openEditor,
  profileUpdateRequests,
  onSubmitRequest,
  onCancelRequest,
  requestBusy,
  pendingLeaveCount,
  pendingCorrectionsCount,
  scheduleSummary,
  scheduleDays,
  requestedSection,
}: {
  employee: AdminRecord
  currentUser: AdminRecord | null
  token: string
  photoUrl: string
  activeTab: SelfProfileTab
  onTabChange: (tab: SelfProfileTab, section?: SelfProfileSection) => void
  onRefresh: () => Promise<void>
  openEditor: (target: SelfProfileEditorTarget) => void
  profileUpdateRequests: AdminRecord[]
  onSubmitRequest: (id: number | string, requestType?: string) => Promise<void>
  onCancelRequest: (id: number | string, requestType?: string) => Promise<void>
  requestBusy: boolean
  pendingLeaveCount: number
  pendingCorrectionsCount: number
  scheduleSummary: Array<{ label: string; value: string }>
  scheduleDays: AdminRecord[]
  requestedSection?: string | null
}) {
  const [changes, setChanges] = React.useState<AdminRecord[]>([])
  const [historyKey, setHistoryKey] = React.useState(0)
  const [documentCount, setDocumentCount] = React.useState(() => asRecordArray(employee.documents).length)
  const [viewing, setViewing] = React.useState<ViewPanelState>(null)

  const loadChanges = React.useCallback(async () => {
    if (!token) return
    try {
      setChanges(await listMyRecordChanges(token))
    } catch {
      setChanges([])
    }
  }, [token])

  React.useEffect(() => {
    void loadChanges()
  }, [loadChanges])

  const handleChanged = React.useCallback(async () => {
    await Promise.all([onRefresh(), loadChanges()])
    setHistoryKey((key) => key + 1)
  }, [loadChanges, onRefresh])

  const editor = useMyProfileRecordEditor({ token, onChanged: handleChanged })
  const pending = React.useMemo(() => buildPendingState(changes), [changes])

  // Hero reads contacts/manager from the record; fill name/email from the account when missing.
  const heroEmployee = React.useMemo<AdminRecord>(() => {
    const user = currentUser ?? {}
    return {
      ...employee,
      email: employee.email ?? user.email,
      phone: employee.phone ?? user.phone ?? user.phone_number,
      first_name: employee.first_name ?? user.first_name,
      last_name: employee.last_name ?? user.last_name,
    }
  }, [currentUser, employee])

  // ── profile completeness ──
  const familyRequirements = employee.family_contact_requirements as ContactRequirements | undefined
  const countWithPending = (config: RecordSectionConfig) => recordsFor(employee, config).length + (pending.creates.get(config.type)?.length ?? 0)
  const expectedSections = [
    { key: "photo", count: photoUrl ? 1 : 0 },
    { key: "contacts", count: countWithPending(CONTACTS) },
    { key: "addresses", count: countWithPending(ADDRESSES) },
    { key: "identifications", count: countWithPending(IDENTIFICATIONS) },
    ...(familyRequirements?.include_in_profile_completion ? [{ key: "family-contacts", count: familyRequirements.complete ? 1 : 0 }] : []),
    { key: "bank-accounts", count: countWithPending(BANK_ACCOUNTS) },
    { key: "academic-qualifications", count: recordsFor(employee, ACADEMIC).length },
    { key: "documents", count: documentCount },
  ]
  const missing = expectedSections.filter((section) => section.count === 0)
  const completeness = Math.round(((expectedSections.length - missing.length) / expectedSections.length) * 100)

  const openLegacyRequests = profileUpdateRequests.filter((row) => isOpenRequestStatus(readString(row, ["status"])))
  const pendingTotal = pending.count + openLegacyRequests.length
  const rejectedLegacy = profileUpdateRequests.filter((row) => lower(row.status).includes("reject"))

  const tabs = [
    { id: "overview" as const, label: "Overview", icon: Grid20Regular },
    { id: "personal" as const, label: "Personal", icon: Person20Regular },
    { id: "employment" as const, label: "Employment", icon: Briefcase20Regular },
    { id: "qualifications" as const, label: "Qualifications", icon: HatGraduation20Regular },
    { id: "financial" as const, label: "Financial", icon: Wallet20Regular },
    { id: "documents" as const, label: "Documents", icon: DocumentText20Regular, count: documentCount },
    { id: "requests" as const, label: "Requests", icon: History20Regular, count: pendingTotal },
  ]

  const sectionProps = { employee, editor, pending, onView: setViewing }

  // ── personal details (single-record, HR-approved) ──
  const personalFields = fields(
    field("Full name", employeeDisplayName(employee)),
    field("Preferred name", readString(employee, ["preferred_name"])),
    field("Gender", formatLabelValue(readString(employee, ["gender"]))),
    dateField("Date of birth", employee.date_of_birth),
    field("Marital status", formatLabelValue(readString(employee, ["marital_status"]))),
    field("Nationality", readString(employee, ["nationality"])),
    field("Work email", readString(heroEmployee, ["email"])),
    field("Phone", readString(heroEmployee, ["phone", "phone_number"])),
  )
  const personalRequestOpen = openLegacyRequests.length > 0

  const departments = [...asRecordArray(employee.departments), ...asRecordArray(employee.department_assignments)]
  const positions = asRecordArray(employee.position_assignments)
  const manager = asRecord(employee.manager)
  const employmentFields = fields(
    field("Employee number", readString(employee, ["employee_no", "user_no"])),
    field("Company", nameOf(employee.company, ["name", "company_name"])),
    field("Branch", nameOf(employee.primary_branch ?? employee.branch)),
    field("Department", nameOf(employee.primary_department ?? employee.department)),
    field("Position", nameOf(employee.primary_position ?? employee.position)),
    field("Grade", nameOf(employee.grade, ["name", "code"])),
    field("Reports to", manager ? employeeDisplayName(manager) : readString(employee, ["manager_name"])),
    field("Employment type", formatLabelValue(readString(employee, ["employment_type"]))),
    field("Status", formatLabelValue(readString(employee, ["employment_status"]))),
    dateField("Hire date", employee.hire_date),
    dateField("Probation ends", employee.probation_end_date),
    dateField("Confirmation due", employee.confirmation_due_date),
    dateField("Confirmed on", employee.confirmation_date),
  )

  const renderOverview = () => (
    <SelfServiceStack>
      <div className="flex flex-col gap-4">
        <ProfileCompletenessBar
          percent={completeness}
          missingCount={missing.length}
          missingLabel="profile item"
          completeMessage="Your profile is complete. Thank you!"
        />
        {pendingTotal || rejectedLegacy.length || pending.rejected.length ? (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-background" aria-label="Needs your attention">
            {pendingTotal ? (
              <AttentionRow
                tone="warning"
                text={`${pendingTotal} change request${pendingTotal === 1 ? " is" : "s are"} waiting for HR approval.`}
                actionLabel="Track requests"
                onAction={() => onTabChange("requests")}
              />
            ) : null}
            {rejectedLegacy.length + pending.rejected.length ? (
              <AttentionRow
                tone="danger"
                text={`${rejectedLegacy.length + pending.rejected.length} request${rejectedLegacy.length + pending.rejected.length === 1 ? " was" : "s were"} rejected by HR. See the reason and resubmit if needed.`}
                actionLabel="View"
                onAction={() => onTabChange("requests")}
              />
            ) : null}
          </ul>
        ) : null}
      </div>

      <ProfileOverviewGrid label="Profile overview sections">
        <ProfileGroupCard
          label="Personal"
          description="Contacts, addresses, family and IDs"
          icon={Person20Regular}
          onOpen={() => onTabChange("personal")}
          sections={[CONTACTS, ADDRESSES, RELATIVES, IDENTIFICATIONS].map((config) => {
            const count = recordsFor(employee, config).length
            return config.type === "relative"
              ? { key: config.type, label: "Family & Contacts", count, missing: Boolean(familyRequirements?.include_in_profile_completion && !familyRequirements.complete) }
              : { key: config.type, label: RECORD_LABELS[config.type].split(" / ")[0], count, missing: count === 0 }
          })}
        />
        <ProfileGroupCard
          label="Employment"
          description="Placement, manager, dates and schedule"
          icon={Briefcase20Regular}
          onOpen={() => onTabChange("employment")}
          sections={[
            { key: "departments", label: "Departments", count: departments.length },
            { key: "positions", label: "Positions", count: positions.length },
          ]}
          footerText="Managed by HR"
        />
        <ProfileGroupCard
          label="Qualifications"
          description="Education, certifications and experience"
          icon={HatGraduation20Regular}
          onOpen={() => onTabChange("qualifications")}
          sections={[ACADEMIC, PROFESSIONAL, EXPERIENCE].map((config) => {
            const count = recordsFor(employee, config).length
            return { key: config.type, label: config.title.split(" ")[0], count, missing: Boolean(config.expected) && count === 0 }
          })}
        />
        <ProfileGroupCard
          label="Financial"
          description="Salary bank account, tax and pension numbers"
          icon={Wallet20Regular}
          onOpen={() => onTabChange("financial")}
          sections={[
            { key: "bank", label: "Bank", count: recordsFor(employee, BANK_ACCOUNTS).length, missing: recordsFor(employee, BANK_ACCOUNTS).length === 0 },
            { key: "tax", label: "Tax / pension", count: recordsFor(employee, TAX_IDS).length },
          ]}
        />
        <ProfileGroupCard
          label="Documents"
          description="Uploaded files and issued letters"
          icon={DocumentText20Regular}
          onOpen={() => onTabChange("documents")}
          sections={[{ key: "documents", label: "Files", count: documentCount, missing: documentCount === 0 }]}
        />
        <ProfileGroupCard
          label="Requests"
          description="Profile changes and their approval status"
          icon={History20Regular}
          onOpen={() => onTabChange("requests")}
          sections={[
            { key: "pending", label: "Awaiting HR", count: pendingTotal },
            { key: "leave", label: "Leave pending", count: pendingLeaveCount },
            { key: "corrections", label: "Corrections", count: pendingCorrectionsCount },
          ]}
          footerText={pendingTotal ? `${pendingTotal} waiting for HR` : "Nothing waiting for HR"}
        />
      </ProfileOverviewGrid>
    </SelfServiceStack>
  )

  const renderPersonalDetails = () => (
    <ProfileInfoCard
      title="Personal details"
      description="Name and identity details on your HR file"
      actions={
        <ProfileAddButton
          label="Request change"
          icon={<PencilIcon className="size-4" aria-hidden="true" />}
          onClick={() => openEditor("personal-details")}
        />
      }
    >
      {personalRequestOpen ? (
        <p className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
          You have a change request waiting for HR. The details below are the approved ones.{" "}
          <button type="button" className="font-medium underline" onClick={() => onTabChange("requests")}>
            Track it
          </button>
        </p>
      ) : null}
      <RecordFieldGrid fields={personalFields} />
      <p className="mt-3 text-xs text-muted-foreground">
        Gender, date of birth, marital status and nationality are updated by HR. Contact HR if they are wrong.
      </p>
    </ProfileInfoCard>
  )

  const renderEmploymentDetails = () => (
    <ProfileInfoCard
      title="Employment details"
      description="Your current placement and key dates"
      actions={
        <span className="flex flex-wrap gap-2">
          <Link href="/dashboard/me/contracts" className="inline-flex h-9 items-center rounded-md border border-border bg-background px-3 text-sm font-medium hover:bg-muted">
            My contracts
          </Link>
          <Link href="/dashboard/me/probation" className="inline-flex h-9 items-center rounded-md border border-border bg-background px-3 text-sm font-medium hover:bg-muted">
            Probation
          </Link>
        </span>
      }
    >
      <ProfileReadOnlyNote>Employment details are managed by HR. Contact HR if something here is not right.</ProfileReadOnlyNote>
      <RecordFieldGrid fields={employmentFields} />
    </ProfileInfoCard>
  )

  const renderDepartments = () => (
    <ProfileReadOnlyCollection
      title="Departments"
      emptyMessage="No department has been assigned yet."
      records={departments.map((entry, index) => {
        const department = asRecord(entry.department) ?? entry
        const name = nameOf(department)
        return {
          key: `department-${String(entry.id ?? index)}`,
          heading: present(name) ? name : "Department",
          badges: <RecordBadges inline isPrimary={isYes(entry.is_primary)} />,
          fields: fields(
            field("Code", readString(department, ["code"])),
            field("Branch", nameOf(department.branch)),
            dateField("From", entry.start_date),
          ),
        }
      })}
    />
  )

  const renderPositions = () => (
    <ProfileReadOnlyCollection
      title="Positions"
      emptyMessage="No position has been assigned yet."
      records={positions.map((entry, index) => {
        const name = nameOf(entry.position)
        const status = readString(entry, ["status"])
        return {
          key: `position-${String(entry.id ?? index)}`,
          heading: present(name) ? name : "Position",
          badges: (
            <RecordBadges inline isPrimary={isYes(entry.is_primary)}>
              {present(status) ? <RecordTag tone={lower(status) === "active" ? "success" : "neutral"}>{formatLabelValue(status)}</RecordTag> : null}
            </RecordBadges>
          ),
          fields: fields(
            field("Assignment", formatLabelValue(readString(entry, ["assignment_type"]))),
            dateField("Start", entry.start_date),
            dateField("End", entry.end_date),
            field("Notes", readString(entry, ["notes"])),
          ),
        }
      })}
    />
  )

  const renderWorkSchedule = () => (
    <section className="min-w-0">
      <ProfileSectionHeader title="Work schedule" description="Your shift, timetable and the next published days" />
      {scheduleSummary.length ? (
        <dl className="mb-3 grid grid-cols-2 gap-3 rounded-lg border border-border bg-background p-4 sm:grid-cols-3 lg:grid-cols-5">
          {scheduleSummary.map((row) => (
            <div key={row.label} className="min-w-0">
              <dt className="text-[11px] font-medium text-muted-foreground">{row.label}</dt>
              <dd className="mt-0.5 truncate text-sm font-semibold text-foreground">{row.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <ProfileReadOnlyCollection
        title="Schedule"
        hideHeader
        emptyMessage="No schedule has been published yet."
        records={scheduleDays.slice(0, 7).map((day, index) => {
          const shift = asRecord(day.shift)
          const off = isYes(day.is_off_day)
          return {
            key: `day-${String(day.date ?? index)}`,
            heading: formatProfileDate(day.date),
            badges: off ? <RecordBadges inline><RecordTag tone="primary">Off day</RecordTag></RecordBadges> : null,
            fields: off
              ? []
              : fields(
                  field("Shift", shift ? readString(shift, ["name", "code"]) : "-"),
                  field("Start", shift ? readString(shift, ["start_time"]).slice(0, 5) : "-"),
                  field("End", shift ? readString(shift, ["end_time"]).slice(0, 5) : "-"),
                  field("Timetable", nameOf(day.timetable, ["name", "code"])),
                ),
          }
        })}
      />
    </section>
  )

  const legacyRecords: ProfileRecordDisplay[] = profileUpdateRequests.map((row, index) => {
    const id = row.id as number | string | undefined
    const status = readString(row, ["status"])
    const statusKey = lower(status)
    const requestType = readString(row, ["request_type"])
    const reason = readString(row, ["rejection_reason", "correction_instructions", "review_comment"])
    const canSubmit = id != null && statusKey === "draft"
    const canCancel = id != null && isOpenRequestStatus(status)
    const rejected = statusKey.includes("reject")
    return {
      key: `request-${String(id ?? index)}`,
      heading: present(requestType)
        ? formatLabelValue(requestType)
        : present(readString(row, ["title", "reason"]))
          ? readString(row, ["title", "reason"])
          : "Profile update",
      badges: (
        <RecordBadges inline>
          <RecordTag tone={requestStatusTone(status)}>{formatLabelValue(status)}</RecordTag>
        </RecordBadges>
      ),
      fields: fields(
        field("Reference", readString(row, ["reference_number", "request_no", "reference_no"])),
        field("Submitted", formatDateTime(row.submitted_at ?? row.created_at)),
        field(rejected ? "HR reason" : "HR comment", reason),
      ),
      actions:
        canSubmit || canCancel || rejected ? (
          <span className="inline-flex flex-wrap items-center gap-0.5">
            {canSubmit ? (
              <RecordActionButton label="Submit" icon={<SendIcon className="size-3.5" />} disabled={requestBusy} onClick={() => void onSubmitRequest(id, present(requestType) ? requestType : "")} />
            ) : null}
            {canCancel ? (
              <RecordActionButton label="Cancel" tone="danger" icon={<XIcon className="size-3.5" />} disabled={requestBusy} onClick={() => void onCancelRequest(id, present(requestType) ? requestType : "")} />
            ) : null}
            {rejected ? (
              <RecordActionButton label="Request again" icon={<RotateCcwIcon className="size-3.5" />} onClick={() => openEditor(requestType.includes("PHOTO") ? "profile-photo" : "personal-details")} />
            ) : null}
          </span>
        ) : undefined,
    }
  })

  const renderProfileRequests = () => (
    <section className="min-w-0">
      <ProfileSectionHeader
        title="Personal details and photo requests"
        count={legacyRecords.length}
        description={legacyRecords.length ? `${openLegacyRequests.length} open · ${legacyRecords.length} recent` : "No requests yet"}
        actions={<ProfileAddButton label="New request" onClick={() => openEditor("personal-details")} />}
      />
      {legacyRecords.length ? (
        <ProfileRecordCollection title="Requests" view="list" records={legacyRecords} />
      ) : (
        <ProfileRecordEmpty
          title="Requests"
          message="Ask HR to correct your name, work email, phone or photo."
          actionLabel="Request a change"
          onAction={() => openEditor("personal-details")}
        />
      )}
    </section>
  )

  const renderRecordHistory = () => (
    <section className="min-w-0">
      <ProfileSectionHeader
        title="Record change history"
        description="Every add, edit and delete of your records. Cancel a pending request or ask HR to roll back a change."
        actions={
          <Link href="/dashboard/me/requests/profile-changes" className="inline-flex h-9 items-center rounded-md border border-border bg-background px-3 text-sm font-medium hover:bg-muted">
            Full history
          </Link>
        }
      />
      <div className="overflow-hidden rounded-lg border border-border bg-background">
        <MyProfileRecordHistory token={token} refreshKey={historyKey} onChanged={handleChanged} />
      </div>
    </section>
  )

  const renderRequestLinks = () => (
    <p className="text-xs text-muted-foreground">
      Leave and attendance corrections are tracked in{" "}
      <Link href="/dashboard/me/leave/requests" className="font-medium text-primary hover:underline">My leave</Link>
      {" "}({pendingLeaveCount} pending) and{" "}
      <Link href="/dashboard/me/requests/timeline" className="font-medium text-primary hover:underline">My request history</Link>
      {" "}({pendingCorrectionsCount} corrections).
    </p>
  )

  const content: Record<SelfProfileSection, () => React.ReactNode> = {
    "personal-details": renderPersonalDetails,
    contacts: () => <RecordSection config={CONTACTS} {...sectionProps} />,
    addresses: () => <RecordSection config={ADDRESSES} {...sectionProps} />,
    "family-contacts": () => <FamilyContactsSection token={token} initialFilter={getContactFilter(requestedSection)} onChanged={handleChanged}
      fallback={!familyRequirements ? <RecordSection config={RELATIVES} {...sectionProps} /> : undefined} />,
    identifications: () => <RecordSection config={IDENTIFICATIONS} {...sectionProps} />,
    "employment-details": renderEmploymentDetails,
    departments: renderDepartments,
    positions: renderPositions,
    "work-schedule": renderWorkSchedule,
    "academic-qualifications": () => <RecordSection config={ACADEMIC} {...sectionProps} />,
    "professional-qualifications": () => <><RecordSection config={PROFESSIONAL} {...sectionProps} /><ProfileTrainingHistory token={token} /></>,
    "experience-details": () => <RecordSection config={EXPERIENCE} {...sectionProps} />,
    "bank-accounts": () => <RecordSection config={BANK_ACCOUNTS} {...sectionProps} />,
    "tax-and-social-security": () => <RecordSection config={TAX_IDS} {...sectionProps} />,
    "profile-requests": renderProfileRequests,
    "record-change-history": renderRecordHistory,
  }

  const sectionTabs = activeTab === "overview" || activeTab === "documents" ? [] : SELF_PROFILE_SECTIONS[activeTab]
  const sectionKey = normalizeSelfProfileSection(requestedSection)
  const activeSection = sectionTabs.find((section) => section.id === sectionKey) ?? sectionTabs[0]
  const groupLabel = tabs.find((tab) => tab.id === activeTab)?.label
  const sectionCounts: Partial<Record<SelfProfileSection, number>> = {
    contacts: recordsFor(employee, CONTACTS).length,
    addresses: recordsFor(employee, ADDRESSES).length,
    "family-contacts": recordsFor(employee, RELATIVES).length,
    identifications: recordsFor(employee, IDENTIFICATIONS).length,
    departments: departments.length,
    positions: positions.length,
    "academic-qualifications": recordsFor(employee, ACADEMIC).length,
    "professional-qualifications": recordsFor(employee, PROFESSIONAL).length,
    "experience-details": recordsFor(employee, EXPERIENCE).length,
    "bank-accounts": recordsFor(employee, BANK_ACCOUNTS).length,
    "tax-and-social-security": recordsFor(employee, TAX_IDS).length,
    "profile-requests": legacyRecords.length,
  }

  return (
    <PageShell>
      {editor.dialog}
      <EmployeeProfileHero
        employee={heroEmployee}
        showNavigation={false}
        photoOverride={photoUrl || null}
        actions={
          <>
            <span
              className={cn(
                "inline-flex h-8 items-center rounded-full border px-2.5 text-xs font-medium tabular-nums",
                completeness === 100
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300"
                  : "border-border bg-muted/40 text-muted-foreground",
              )}
              title="Profile completeness"
            >
              {completeness}% complete
            </span>
            <FluentButton appearance="secondary" onClick={() => openEditor("profile-photo")}>
              Change photo
            </FluentButton>
            <FluentButton appearance="primary" onClick={() => openEditor("personal-details")}>
              Request change
            </FluentButton>
          </>
        }
      />
      <PageShellTabs tabs={tabs} active={activeTab} onChange={onTabChange} ariaLabel="Profile sections" idPrefix="self-profile" />
      <PageShellBody idPrefix="self-profile" tabId={activeTab} flush={Boolean(activeSection)}>
        {activeSection ? (
          <>
            <ProfileSectionTabs
              tabs={sectionTabs.map((section) => ({ ...section, count: sectionCounts[section.id], missing: missing.some((item) => item.key === section.id) }))}
              active={activeSection.id}
              onChange={(section) => onTabChange(activeTab, section)}
              ariaLabel={`${groupLabel} records`}
              idPrefix="self-profile-records"
            />
            <PageShellBody idPrefix="self-profile-records" tabId={activeSection.id}>
              {content[activeSection.id]()}
              {activeTab === "requests" ? <div className="mt-4">{renderRequestLinks()}</div> : null}
            </PageShellBody>
          </>
        ) : activeTab === "documents" ? (
          <MyDocumentsSection token={token} onCountChange={setDocumentCount} />
        ) : renderOverview()}
      </PageShellBody>
      <ProfileSidePanel
        open={viewing !== null}
        onOpenChange={(open) => (!open ? setViewing(null) : undefined)}
        title={viewing?.heading ?? ""}
        description={viewing?.title}
      >
        {viewing ? (
          viewing.fields.length ? (
            <RecordFieldGrid fields={viewing.fields} />
          ) : (
            <p className="text-sm text-muted-foreground">No further details.</p>
          )
        ) : null}
      </ProfileSidePanel>
    </PageShell>
  )
}

function AttentionRow({
  tone,
  text,
  actionLabel,
  onAction,
}: {
  tone: "warning" | "danger" | "neutral"
  text: string
  actionLabel: string
  onAction: () => void
}) {
  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <span className="flex min-w-0 items-start gap-2 text-sm text-foreground">
        <span
          className={cn(
            "mt-1.5 size-2 shrink-0 rounded-full",
            tone === "warning" ? "bg-amber-500" : tone === "danger" ? "bg-rose-500" : "bg-muted-foreground/50",
          )}
          aria-hidden="true"
        />
        {text}
      </span>
      <button
        type="button"
        onClick={onAction}
        className="inline-flex h-8 shrink-0 items-center self-start rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-muted sm:self-auto"
      >
        {actionLabel}
      </button>
    </li>
  )
}

