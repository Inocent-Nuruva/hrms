"use client"

import * as React from "react"
import { Checkbox, Menu, MenuItem, MenuList, MenuPopover, MenuTrigger } from "@fluentui/react-components"
import { Ellipsis, History, Settings2, Users } from "lucide-react"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { FileDropzone } from "@/components/ui/file-dropzone"
import { ServerSearchSelect, searchLocalOptions } from "@/components/ui/server-search-select"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { toast } from "@/components/ui/fluent-toast-store"
import {
  createEmployeeDocument,
  createMyEmployeeDocument,
  downloadEmployeeDocument,
  downloadMyEmployeeProfileDocument,
  fileToBase64FileDto,
} from "@/lib/admin-api"
import { saveBlob } from "@/lib/contracts-api"
import {
  CONTACT_DESIGNATIONS,
  familyContactPath,
  familyContactRequest,
  type ContactChange,
  type ContactFilter,
  type Designation,
  type FamilyContact,
  type FamilyContactWorkspace,
} from "@/lib/family-contacts"
import { FamilyContactPolicyDrawer } from "./family-contact-policy-drawer"
import {
  ProfileAddButton,
  ProfileRecordCollection,
  ProfileRecordEmpty,
  ProfileSectionHeader,
  RecordTag,
  useProfileRecordView,
} from "./profile-record-views"
import { renderEntryInput } from "./profile-shared"

const filters: Array<{ id: ContactFilter; label: string }> = [
  { id: "all", label: "All Contacts" },
  { id: "relative", label: "Relatives" },
  { id: "next_of_kin", label: "Next of Kin" },
  { id: "emergency_contact", label: "Emergency Contacts" },
]
const statuses = {
  PENDING_HR: "Awaiting HR",
  APPLIED: "Approved",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
} as const
const actions = {
  CREATE: "Contact addition",
  UPDATE: "Contact change",
  DELETE: "Contact deactivation",
  ROLLBACK: "Rollback request",
} as const

const fieldLabels = {
  full_name: "Full name",
  relationship: "Relationship",
  phone: "Primary phone",
  alternative_phone: "Alternative phone",
  email: "Email",
  address: "Residential address",
  occupation: "Occupation",
  gender: "Gender",
  date_of_birth: "Date of birth",
  notes: "Notes",
} as const
type TextField = keyof typeof fieldLabels
type ContactForm = Record<TextField, string> & {
  designations: Designation[]
  primary: boolean
  priority: string
  nationalId: string
  documentId: number | null
}

function newForm(contact?: FamilyContact, designations: Designation[] = []): ContactForm {
  const fields = Object.fromEntries(
    Object.keys(fieldLabels).map((key) => [key, contact?.[key as TextField] ?? ""])
  ) as Record<TextField, string>
  return {
    ...fields,
    designations: contact?.designations ?? designations,
    primary: contact?.is_primary_next_of_kin ?? false,
    priority: contact?.emergency_priority?.toString() ?? "",
    nationalId: "",
    documentId: contact?.supporting_document_id ?? null,
  }
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "The family contact request could not be completed."
}

function contactFields(contact: FamilyContact, detail = false) {
  const keys: TextField[] = detail
    ? [
        "relationship",
        "phone",
        "alternative_phone",
        "email",
        "address",
        "occupation",
        "gender",
        "date_of_birth",
        "notes",
      ]
    : ["relationship", "phone", "alternative_phone", "email"]
  return keys.flatMap((key) => (contact[key] ? [{ label: fieldLabels[key], value: contact[key] }] : []))
}

function ContactBadges({ contact, pending }: { contact: FamilyContact; pending?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1">
      {contact.designations.map((role) => (
        <RecordTag key={role}>{CONTACT_DESIGNATIONS[role]}</RecordTag>
      ))}
      {contact.is_primary_next_of_kin ? <RecordTag tone="primary">Primary next of kin</RecordTag> : null}
      {contact.emergency_priority ? <RecordTag tone="primary">Priority {contact.emergency_priority}</RecordTag> : null}
      {contact.review_required ? <RecordTag tone="warning">Needs review</RecordTag> : null}
      {pending ? <RecordTag tone="warning">Awaiting HR</RecordTag> : null}
    </div>
  )
}

function ContactHistory({ changes, showFields = false }: { changes: ContactChange[]; showFields?: boolean }) {
  if (!changes.length) return <p className="text-sm text-muted-foreground">No contact changes recorded.</p>
  return (
    <ul className="divide-y divide-border rounded-md border border-border">
      {changes.map((change) => {
        const changed = (Object.keys(fieldLabels) as TextField[]).filter(
          (key) => change.before?.[key] !== change.after?.[key]
        )
        return (
          <li key={change.id} className="space-y-1 px-3 py-2.5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">{actions[change.action]}</span>
              <RecordTag
                tone={change.status === "PENDING_HR" ? "warning" : change.status === "REJECTED" ? "danger" : "neutral"}
              >
                {change.status === "APPLIED" && !change.reviewed_at ? "Applied" : statuses[change.status]}
              </RecordTag>
            </div>
            <p className="text-xs text-muted-foreground">
              <time dateTime={change.created_at}>{new Date(change.created_at).toLocaleString()}</time>
            </p>
            {showFields && changed.length ? (
              <p className="text-xs text-muted-foreground">{changed.map((key) => fieldLabels[key]).join(", ")}</p>
            ) : null}
            {change.reason ? <p className="break-words text-xs text-muted-foreground">{change.reason}</p> : null}
            {change.review_comment ? (
              <p className="break-words text-xs text-muted-foreground">{change.review_comment}</p>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}

function ContactEditor({
  record,
  filter,
  workspace,
  employeeId,
  token,
  onClose,
  onSaved,
}: {
  record?: FamilyContact
  filter: ContactFilter
  workspace: FamilyContactWorkspace
  employeeId?: number
  token: string
  onClose: () => void
  onSaved: (pending: boolean) => void
}) {
  const { contacts, policy, capabilities } = workspace
  const suggested = filter === "all" ? ["relative" as const] : [filter]
  const [existing, setExisting] = React.useState(record)
  const [draft, setDraft] = React.useState(() => {
    const form = newForm(record, suggested)
    if (
      !record &&
      filter === "next_of_kin" &&
      policy.require_primary_next_of_kin &&
      !contacts.some((contact) => contact.is_primary_next_of_kin)
    )
      form.primary = true
    return form
  })
  const [file, setFile] = React.useState<File | null>(null)
  const [dirty, setDirty] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState("")
  const approval = employeeId === undefined && policy.require_hr_approval
  const isKin = draft.designations.includes("next_of_kin")
  const isEmergency = draft.designations.includes("emergency_contact")
  const addressRequired = draft.designations.some((role) => policy.address_required_for.includes(role))
  const nationalIdRequired = draft.designations.some((role) => policy.national_id_required_for.includes(role))
  const fileRequired = draft.designations.some((role) => policy.documents_required_for.includes(role))
  const update = <K extends keyof ContactForm>(key: K, value: ContactForm[K]) => {
    setDraft((current) => ({ ...current, [key]: value }))
    setDirty(true)
    setError("")
  }

  function toggleRole(role: Designation, checked: boolean) {
    const roles = checked
      ? policy.allow_multiple_designations
        ? [...draft.designations, role]
        : [role]
      : draft.designations.filter((current) => current !== role)
    setDraft({
      ...draft,
      designations: roles,
      primary:
        roles.includes("next_of_kin") &&
        (draft.primary ||
          (policy.require_primary_next_of_kin && !contacts.some((contact) => contact.is_primary_next_of_kin))),
    })
    setDirty(true)
    setError("")
  }

  async function save() {
    if (!draft.full_name.trim() || !draft.relationship.trim() || !draft.designations.length)
      return setError("Enter a full name and relationship and select at least one designation.")
    if ((isKin || isEmergency) && !draft.phone.trim())
      return setError("Enter a primary phone for next of kin and emergency contacts.")
    if (isEmergency && (!Number.isInteger(Number(draft.priority)) || Number(draft.priority) < 1))
      return setError("Enter a positive emergency priority.")
    if (addressRequired && !draft.address.trim()) return setError("Enter the residential address.")
    if (nationalIdRequired && !existing?.national_id_provided && !draft.nationalId.trim())
      return setError("Enter the contact’s national ID.")
    if (fileRequired && !file && !draft.documentId) return setError("Attach a supporting document.")
    setSaving(true)
    setError("")
    try {
      let documentId = draft.documentId
      if (fileRequired && file) {
        const document = {
          type: "family_contact_support",
          title: "Family contact supporting document",
          classification: "RESTRICTED",
          file: await fileToBase64FileDto(file),
        }
        const result = (
          employeeId === undefined
            ? await createMyEmployeeDocument(token, document)
            : await createEmployeeDocument(token, employeeId, document)
        ) as { id?: number; data?: { id?: number } }
        documentId = result.data?.id ?? result.id ?? null
        if (!documentId) throw new Error("The uploaded document could not be linked.")
        setDraft((current) => ({ ...current, documentId }))
        setFile(null)
      }
      const body: Record<string, unknown> = Object.fromEntries(
        (Object.keys(fieldLabels) as TextField[])
          .filter((key) => key !== "address" || policy.allow_address)
          .map((key) => [key, draft[key].trim() || null])
      )
      Object.assign(body, {
        designations: draft.designations,
        is_primary_next_of_kin: isKin && draft.primary,
        emergency_priority: isEmergency ? Number(draft.priority) : null,
        revision: existing?.revision,
        ...(nationalIdRequired && draft.nationalId.trim() ? { national_id: draft.nationalId.trim() } : {}),
        ...(fileRequired ? { supporting_document_id: documentId } : {}),
      })
      const result = await familyContactRequest<{ status: string }>(
        `${familyContactPath(employeeId)}${existing ? `/${existing.id}` : ""}`,
        { token, method: existing ? "PATCH" : "POST", body }
      )
      onSaved(result.status === "PENDING_HR")
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setSaving(false)
    }
  }

  const existingOptions = contacts.filter(
    (contact) => !workspace.changes.some((change) => change.record_id === contact.id && change.status === "PENDING_HR")
  )
  const field = (key: TextField, required = false) => (
    <FormField label={fieldLabels[key]} required={required} key={key}>
      {key === "phone" || key === "alternative_phone" ? (
        renderEntryInput({
          entry: { key: "phone", label: fieldLabels[key], value: "", kind: "text" },
          value: draft[key],
          onChange: (value) => update(key, value),
        })
      ) : (
        <Input
          value={draft[key]}
          type={key === "email" ? "email" : key === "date_of_birth" ? "date" : "text"}
          onChange={(event) => update(key, event.target.value)}
        />
      )}
    </FormField>
  )

  return (
    <AppDrawer
      open
      onOpenChange={(open) => !open && onClose()}
      title={existing ? "Edit contact" : "Add contact"}
      icon={<Users className="size-4" />}
      busy={saving}
      dirty={dirty}
      footer={
        <>
          <Button variant="outline" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={saving || (!existing && !capabilities.create)} onClick={() => void save()}>
            {approval ? "Submit for approval" : "Save contact"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {!record && capabilities.update && existingOptions.length ? (
          <ServerSearchSelect<FamilyContact>
            label="Use an existing contact"
            placeholder="Select a contact"
            minChars={0}
            debounceMs={0}
            value={existing?.id.toString() ?? ""}
            selectedOption={existing ?? null}
            search={searchLocalOptions(existingOptions, (item) => `${item.full_name} ${item.relationship}`)}
            getOptionValue={(item) => item.id.toString()}
            getOptionLabel={(item) => item.full_name}
            getOptionDescription={(item) => item.relationship}
            onChange={(value) => {
              const contact = contacts.find((item) => item.id.toString() === value)
              setExisting(contact)
              setDraft(contact ? newForm(contact) : newForm(undefined, suggested))
              setFile(null)
              setError("")
            }}
          />
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2">
          {field("full_name", true)}
          {field("relationship", true)}
          {field("phone", isKin || isEmergency)}
          {field("alternative_phone")}
          {field("email")}
        </div>
        <fieldset>
          <legend className="text-sm font-medium">Designations</legend>
          <div className="flex flex-wrap">
            {(Object.keys(CONTACT_DESIGNATIONS) as Designation[]).map((role) => (
              <Checkbox
                key={role}
                label={CONTACT_DESIGNATIONS[role]}
                checked={draft.designations.includes(role)}
                disabled={role !== "relative" && !capabilities[role]}
                onChange={(_, data) => toggleRole(role, data.checked === true)}
              />
            ))}
          </div>
          {isKin && capabilities.next_of_kin ? (
            <Checkbox
              label="Primary next of kin"
              checked={draft.primary}
              onChange={(_, data) => update("primary", data.checked === true)}
            />
          ) : null}
        </fieldset>
        {isEmergency ? (
          <FormField
            label="Emergency priority"
            required
            hint="Priority 1 is contacted first. Editing to an occupied priority swaps two existing contacts."
          >
            <Input
              type="number"
              min={1}
              value={draft.priority}
              disabled={!capabilities.emergency_contact}
              onChange={(event) => update("priority", event.target.value)}
            />
          </FormField>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2">
          {policy.allow_address ? field("address", addressRequired) : null}
          {field("occupation")}
          {field("gender")}
          {field("date_of_birth")}
          {nationalIdRequired ? (
            <FormField
              label="National ID"
              required={!existing?.national_id_provided}
              hint={existing?.national_id_provided ? "A national ID is already recorded." : undefined}
            >
              <Input
                value={draft.nationalId}
                type="password"
                autoComplete="off"
                onChange={(event) => update("nationalId", event.target.value)}
              />
            </FormField>
          ) : null}
        </div>
        {fileRequired ? (
          <FormField
            label="Supporting document"
            required={!draft.documentId}
            hint={draft.documentId ? "A supporting document is attached. Upload a file to replace it." : undefined}
          >
            <FileDropzone
              file={file}
              accept="application/pdf,image/jpeg,image/png"
              onFileChange={(next) => {
                setFile(next)
                setDirty(true)
              }}
              onError={setError}
            />
          </FormField>
        ) : null}
        <FormField label="Notes">
          <Textarea value={draft.notes} maxLength={2000} onChange={(event) => update("notes", event.target.value)} />
        </FormField>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </AppDrawer>
  )
}

export function FamilyContactsSection({
  token,
  employeeId,
  initialFilter = "all",
  onChanged,
  fallback,
}: {
  token: string
  employeeId?: number
  initialFilter?: ContactFilter
  onChanged?: () => Promise<void> | void
  fallback?: React.ReactNode
}) {
  const path = familyContactPath(employeeId)
  const [view, setView] = useProfileRecordView()
  const [filter, setFilter] = React.useState(initialFilter)
  const [workspace, setWorkspace] = React.useState<FamilyContactWorkspace>()
  const [editor, setEditor] = React.useState<{ contact?: FamilyContact }>()
  const [detail, setDetail] = React.useState<FamilyContact>()
  const [history, setHistory] = React.useState<ContactChange[] | null>(null)
  const [historyOpen, setHistoryOpen] = React.useState(false)
  const [policyOpen, setPolicyOpen] = React.useState(false)
  const [exceptionOpen, setExceptionOpen] = React.useState(false)
  const [exception, setException] = React.useState({ reason: "", expires_at: "" })
  const [error, setError] = React.useState("")
  const [legacy, setLegacy] = React.useState(false)
  React.useEffect(() => setFilter(initialFilter), [initialFilter])

  const load = React.useCallback(
    async (signal?: AbortSignal) => {
      if (!token) return
      try {
        const result = await familyContactRequest<FamilyContactWorkspace>(path, { token, signal })
        if (!Array.isArray(result?.contacts) || !result.policy) {
          setLegacy(true)
          return
        }
        if (!signal?.aborted) {
          setWorkspace(result)
          setLegacy(false)
          setError("")
        }
      } catch (failure) {
        if (signal?.aborted) return
        if ((failure as { status?: number })?.status === 404) setLegacy(true)
        else setError(errorMessage(failure))
      }
    },
    [path, token]
  )

  React.useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load])

  async function saved(pending: boolean) {
    setEditor(undefined)
    toast.success(pending ? "Contact change sent for HR approval." : "Family contact saved.")
    await load()
    await onChanged?.()
  }

  async function remove(contact: FamilyContact) {
    if (
      !(await fluentConfirm(`Deactivate ${contact.full_name}? This removes the contact’s active designations.`, {
        title: "Deactivate contact",
        confirmLabel: "Deactivate",
        cancelLabel: "Keep contact",
      }))
    )
      return
    try {
      const result = await familyContactRequest<{ status: string }>(`${path}/${contact.id}`, {
        token,
        method: "DELETE",
      })
      await saved(result.status === "PENDING_HR")
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function openHistory() {
    setHistoryOpen(true)
    setHistory(null)
    try {
      setHistory(
        employeeId === undefined
          ? (workspace?.changes ?? [])
          : await familyContactRequest<ContactChange[]>(`${path}/history`, { token })
      )
    } catch (failure) {
      setError(errorMessage(failure))
      setHistory([])
    }
  }

  async function grantException() {
    setError("")
    try {
      if (!exception.reason.trim() || !exception.expires_at)
        throw new Error("Enter a reason and expiry for the exception.")
      await familyContactRequest(`${path}/exception`, {
        token,
        method: "POST",
        body: { reason: exception.reason, expires_at: new Date(exception.expires_at).toISOString() },
      })
      setExceptionOpen(false)
      setException({ reason: "", expires_at: "" })
      await load()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function downloadDocument(id: number) {
    try {
      const result =
        employeeId === undefined
          ? await downloadMyEmployeeProfileDocument(token, id)
          : await downloadEmployeeDocument(token, employeeId, id)
      saveBlob(result.blob, result.filename)
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  if (legacy && fallback) return fallback
  if (!workspace)
    return (
      <div id="family-contacts">
        <ProfileSectionHeader title="Family & Contacts" />
        {error || legacy ? (
          <p role="alert" className="text-sm text-destructive">
            {error || "Family & Contacts is unavailable."}
          </p>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            Loading contacts…
          </p>
        )}
      </div>
    )

  const { contacts, requirements, capabilities, changes } = workspace
  const visible = contacts.filter((contact) => filter === "all" || contact.designations.includes(filter))
  const pendingIds = new Set(
    changes.filter((change) => change.status === "PENDING_HR").map((change) => change.record_id)
  )
  return (
    <section id="family-contacts" className="min-w-0 scroll-mt-6" aria-label="Family & Contacts">
      <ProfileSectionHeader
        title="Family & Contacts"
        count={contacts.length}
        view={view}
        onViewChange={setView}
        actions={
          <>
            {capabilities.history ? (
              <ProfileAddButton
                onClick={() => void openHistory()}
                label="History"
                icon={<History className="size-4" />}
              />
            ) : null}
            {capabilities.manage_policy ? (
              <ProfileAddButton
                onClick={() => setPolicyOpen(true)}
                label="Requirements"
                icon={<Settings2 className="size-4" />}
              />
            ) : null}
            {capabilities.grant_exception && !workspace.exception ? (
              <ProfileAddButton onClick={() => setExceptionOpen(true)} label="Grant exception" />
            ) : null}
            {capabilities.create || capabilities.update ? (
              <ProfileAddButton
                onClick={() => setEditor({})}
                label={capabilities.create ? "Add contact" : "Assign designation"}
              />
            ) : null}
          </>
        }
      />
      {!requirements.complete ? (
        <div
          role="status"
          className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-sm"
        >
          <span>
            Required details missing:{" "}
            {Object.values(requirements.missing)
              .map(({ label, count }) => `${count} ${label}`)
              .join(", ")}
            .
          </span>
          {workspace.exception ? (
            <RecordTag tone="warning">
              Exception until {new Date(workspace.exception.expires_at).toLocaleDateString()}
            </RecordTag>
          ) : null}
        </div>
      ) : null}
      <div role="group" aria-label="Filter contacts" className="mb-4 flex flex-wrap gap-2">
        {filters.map((item) => (
          <Button
            key={item.id}
            size="sm"
            variant={filter === item.id ? "secondary" : "outline"}
            aria-pressed={filter === item.id}
            onClick={() => setFilter(item.id)}
          >
            {item.label}
          </Button>
        ))}
      </div>
      {error ? (
        <p role="alert" className="mb-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {visible.length ? (
        <ProfileRecordCollection
          title="Family contacts"
          view={view}
          records={visible.map((contact) => {
            const pending = pendingIds.has(contact.id)
            return {
              key: String(contact.id),
              heading: contact.full_name,
              fields: contactFields(contact),
              badges: <ContactBadges contact={contact} pending={pending} />,
              actions: (
                <Menu>
                  <MenuTrigger disableButtonEnhancement>
                    <Button variant="ghost" size="icon" aria-label={`Actions for ${contact.full_name}`}>
                      <Ellipsis className="size-4" />
                    </Button>
                  </MenuTrigger>
                  <MenuPopover>
                    <MenuList>
                      <MenuItem onClick={() => setDetail(contact)}>View contact</MenuItem>
                      {capabilities.update && !pending ? (
                        <MenuItem aria-label={`Edit ${contact.full_name}`} onClick={() => setEditor({ contact })}>
                          Edit contact
                        </MenuItem>
                      ) : null}
                      {capabilities.remove &&
                      !pending &&
                      (!contact.designations.includes("next_of_kin") || capabilities.next_of_kin) &&
                      (!contact.designations.includes("emergency_contact") || capabilities.emergency_contact) ? (
                        <MenuItem onClick={() => void remove(contact)}>Deactivate contact</MenuItem>
                      ) : null}
                    </MenuList>
                  </MenuPopover>
                </Menu>
              ),
            }
          })}
          pageSize={12}
        />
      ) : (
        <ProfileRecordEmpty
          title={filter === "all" ? "family contacts" : filters.find((item) => item.id === filter)!.label}
          message="Contacts assigned to this filter will appear here."
        />
      )}
      {changes.some((change) => change.status === "PENDING_HR") ? (
        <div className="mt-4">
          <ContactHistory changes={changes.filter((change) => change.status === "PENDING_HR")} />
        </div>
      ) : null}
      {editor ? (
        <ContactEditor
          record={editor.contact}
          filter={filter}
          workspace={workspace}
          employeeId={employeeId}
          token={token}
          onClose={() => setEditor(undefined)}
          onSaved={(pending) => void saved(pending)}
        />
      ) : null}
      {detail ? (
        <AppDrawer
          open
          onOpenChange={(open) => !open && setDetail(undefined)}
          title={detail.full_name}
          icon={<Users className="size-4" />}
        >
          <ContactBadges contact={detail} pending={pendingIds.has(detail.id)} />
          <dl className="mt-4 grid gap-4 sm:grid-cols-2">
            {contactFields(detail, true).map((field) => (
              <div key={field.label} className="min-w-0">
                <dt className="text-xs text-muted-foreground">{field.label}</dt>
                <dd className="break-words text-sm">{field.value}</dd>
              </div>
            ))}
          </dl>
          {detail.supporting_document_id ? (
            <Button
              className="mt-4"
              variant="outline"
              onClick={() => void downloadDocument(detail.supporting_document_id!)}
            >
              Download supporting document
            </Button>
          ) : null}
          {error ? (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </AppDrawer>
      ) : null}
      {historyOpen ? (
        <AppDrawer
          open
          onOpenChange={(open) => !open && setHistoryOpen(false)}
          title="Contact history"
          icon={<History className="size-4" />}
        >
          {history ? <ContactHistory changes={history} showFields /> : <p role="status">Loading history…</p>}
          {error ? (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </AppDrawer>
      ) : null}
      {policyOpen ? (
        <FamilyContactPolicyDrawer
          token={token}
          initialPolicy={workspace.policy}
          onClose={() => setPolicyOpen(false)}
          onSaved={() => {
            void load()
            void onChanged?.()
          }}
        />
      ) : null}
      {exceptionOpen ? (
        <AppDrawer
          open
          onOpenChange={(open) => !open && setExceptionOpen(false)}
          title="Grant contact requirements exception"
          footer={<Button onClick={() => void grantException()}>Grant exception</Button>}
        >
          <div className="space-y-3">
            <FormField label="Reason" required>
              <Textarea
                value={exception.reason}
                maxLength={500}
                onChange={(event) => setException({ ...exception, reason: event.target.value })}
              />
            </FormField>
            <FormField label="Expires at" required>
              <Input
                type="datetime-local"
                value={exception.expires_at}
                onChange={(event) => setException({ ...exception, expires_at: event.target.value })}
              />
            </FormField>
          </div>
          {error ? (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </AppDrawer>
      ) : null}
    </section>
  )
}
