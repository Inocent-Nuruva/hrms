"use client"

import * as React from "react"
import { DownloadIcon, EyeIcon, PencilIcon, RefreshCwIcon, Trash2Icon } from "lucide-react"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { useRecordForm, type RecordFormField } from "@/components/dashboard/profile-records/record-form-dialog"
import {
  ExpiryTag,
  ProfileAddButton,
  ProfileRecordCollection,
  ProfileRecordEmpty,
  ProfileSectionHeader,
  RecordActionButton,
  RecordBadges,
  RecordTag,
  useProfileRecordView,
  type ProfileRecordDisplay,
} from "@/components/dashboard/employee-profile/profile-record-views"
import { adminRequest, buildUrl, fileToBase64UploadDto, type AdminRecord } from "@/lib/admin-api"
import { toast } from "@/components/ui/fluent-toast-store"

// Employee's own documents. The server resolves the employee from the session
// and only lists that employee's documents; edit/replace/delete are allowed
// only on documents the employee uploaded (`can_modify`). HR-added documents
// and HR-issued documents, including letters, are read-only here.

// Same fields and inputs as HR's document form: "type" renders the document
// type select and "expiry_date" the date picker (via renderEntryInput). The
// expiry date is stored in the document's metadata.
const DOCUMENT_FIELDS: RecordFormField[] = [
  { name: "title", label: "Title", required: true },
  { name: "type", label: "Document type", required: true },
  { name: "expiry_date", label: "Expiry date" },
  { name: "notes", label: "Notes" },
]

const ACCEPTED_FILES = ".pdf,.png,.jpg,.jpeg,.doc,.docx"
const PREVIEWABLE = /\.(pdf|png|jpe?g|gif|webp)$/i

export type MyDocumentCategory = "all" | "profile" | "records" | "letters"

const CATEGORY_COPY: Record<MyDocumentCategory, { title: string; empty: string }> = {
  all: { title: "All documents", empty: "Upload your first document or check files issued by HR." },
  profile: { title: "Profile files", empty: "Upload copies of your ID, certificates and other supporting files." },
  records: { title: "Employee records", empty: "No employee record documents are available yet." },
  letters: { title: "Issued letters", empty: "No letters have been issued to you yet." },
}

function belongsToCategory(record: AdminRecord, category: MyDocumentCategory) {
  if (category === "all") return true
  const lifecycle = record.lifecycle_document === true
  if (category === "profile") return !lifecycle
  if (category === "letters") return lifecycle && record.is_employee_letter === true
  return lifecycle && record.is_employee_letter !== true
}

function expiryOf(record: AdminRecord) {
  const metadata = record.metadata as { expiry_date?: unknown } | null | undefined
  const value = record.expiry_date ?? metadata?.expiry_date
  return typeof value === "string" && value ? value.slice(0, 10) : ""
}

function documentPayload(values: Record<string, string>, editing: boolean): AdminRecord {
  const { expiry_date: expiry = "", ...rest } = values
  const out = cleanForm(rest, editing)
  if (editing) out.expiry_date = expiry.trim()
  else if (expiry.trim()) out.metadata = { expiry_date: expiry.trim() }
  return out
}

function unwrapList(payload: unknown): AdminRecord[] {
  if (Array.isArray(payload)) return payload as AdminRecord[]
  const inner = (payload as { data?: unknown } | null)?.data
  return Array.isArray(inner) ? (inner as AdminRecord[]) : []
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again."
}

function cleanForm(values: Record<string, string>, editing: boolean): AdminRecord {
  const out: AdminRecord = {}
  for (const [key, raw] of Object.entries(values)) {
    const value = raw.trim()
    if (value) out[key] = value
    else if (editing) out[key] = ""
  }
  return out
}

function listMyDocuments(token: string) {
  return adminRequest<unknown>(`/api/employees/me/documents`, { token }).then(unwrapList)
}

async function uploadMyDocument(token: string, file: File, meta: AdminRecord) {
  return adminRequest<unknown>(`/api/employees/me/documents`, {
    method: "POST",
    token,
    body: { ...meta, file: await fileToBase64UploadDto(file) },
  })
}

async function replaceMyDocumentFile(token: string, id: number, file: File) {
  return adminRequest<unknown>(`/api/employees/me/documents/${id}/replace`, {
    method: "POST",
    token,
    body: { file: await fileToBase64UploadDto(file) },
  })
}

function updateMyDocument(token: string, id: number, data: AdminRecord) {
  return adminRequest<unknown>(`/api/employees/me/documents/${id}`, { method: "PATCH", token, body: data })
}

function deleteMyDocument(token: string, id: number) {
  return adminRequest<unknown>(`/api/employees/me/documents/${id}`, { method: "DELETE", token })
}

async function fetchMyDocumentBlob(token: string, id: number, isLifecycleDocument = false) {
  const path = isLifecycleDocument ? `/api/me/documents/${id}/download` : `/api/employees/me/documents/${id}/download`
  const response = await fetch(buildUrl(path), {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  })
  if (!response.ok) throw new Error("Could not download this document.")
  return response.blob()
}

async function downloadMyDocument(token: string, id: number, fileName: string, isLifecycleDocument = false) {
  const url = URL.createObjectURL(await fetchMyDocumentBlob(token, id, isLifecycleDocument))
  const link = document.createElement("a")
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

/** Opens the file in a new tab; PDFs and images preview in the browser. */
async function previewMyDocument(token: string, id: number, isLifecycleDocument = false) {
  // Open the tab during the click so pop-up blockers allow it.
  const tab = window.open("", "_blank")
  try {
    const url = URL.createObjectURL(await fetchMyDocumentBlob(token, id, isLifecycleDocument))
    if (tab) tab.location.href = url
    else window.location.assign(url)
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (error) {
    tab?.close()
    throw error
  }
}

export function MyDocumentsSection({
  token,
  onCountChange,
  category = "all",
}: {
  token: string
  /** Reports the number of documents after each load (tab and overview counts). */
  onCountChange?: (count: number) => void
  category?: MyDocumentCategory
}) {
  const [documents, setDocuments] = React.useState<AdminRecord[]>([])
  const [loading, setLoading] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [view, setView] = useProfileRecordView()
  const form = useRecordForm()
  const countRef = React.useRef(onCountChange)
  React.useEffect(() => {
    countRef.current = onCountChange
  }, [onCountChange])

  const load = React.useCallback(async () => {
    if (!token) return
    setLoading(true)
    try {
      const profileDocuments = await listMyDocuments(token)
      let lifecycleDocuments: AdminRecord[] = []
      try {
        lifecycleDocuments = unwrapList(await adminRequest<unknown>("/api/me/documents", { token }))
      } catch {
        toast.error("Could not load employee record documents.")
      }
      const hrDocuments = lifecycleDocuments.map((record) => ({
        ...record,
        type: record.document_type,
        uploaded_at: record.created_at,
        can_modify: false,
        lifecycle_document: true,
      }))
      const next = [...profileDocuments, ...hrDocuments]
      setDocuments(next)
      countRef.current?.(next.length)
    } catch (error) {
      toast.error(errorText(error))
    } finally {
      setLoading(false)
    }
  }, [token])

  React.useEffect(() => {
    void load()
  }, [load])

  const run = async (work: () => Promise<unknown>, success: string) => {
    setBusy(true)
    try {
      await work()
      toast.success(success)
      await load()
    } catch (error) {
      toast.error(errorText(error))
    } finally {
      setBusy(false)
    }
  }

  const handleAdd = async () => {
    const result = await form.open(DOCUMENT_FIELDS, {
      title: "Upload document",
      description: "Fill in the details and choose the file to upload.",
      confirmLabel: "Upload",
      file: { label: "Attachment", accept: ACCEPTED_FILES, hint: "PDF, image or Word file." },
    })
    if (!result?.file) return
    const file = result.file
    await run(() => uploadMyDocument(token, file, documentPayload(result.values, false)), "Document uploaded.")
  }

  const handleEdit = async (record: AdminRecord, id: number) => {
    const result = await form.open(
      DOCUMENT_FIELDS.map((field) => ({
        ...field,
        defaultValue: field.name === "expiry_date" ? expiryOf(record) : String(record[field.name] ?? ""),
      })),
      { title: "Edit document details", description: "Update the details of this document.", confirmLabel: "Save" },
    )
    if (!result) return
    await run(() => updateMyDocument(token, id, documentPayload(result.values, true)), "Document updated.")
  }

  const handleReplace = async (record: AdminRecord, id: number) => {
    const result = await form.open([], {
      title: `Replace file: ${String(record.title ?? "document")}`,
      description: "Choose the new file. The details stay the same and the old file is kept in your record history.",
      confirmLabel: "Replace file",
      file: { label: "New file", accept: ACCEPTED_FILES, hint: "PDF, image or Word file." },
    })
    if (!result?.file) return
    const file = result.file
    await run(() => replaceMyDocumentFile(token, id, file), "File replaced.")
  }

  const handleDelete = async (record: AdminRecord, id: number) => {
    const ok = await fluentConfirm(`"${String(record.title ?? "This document")}" will be removed from your profile.`, {
      title: "Delete document?",
      confirmLabel: "Delete",
    })
    if (!ok) return
    await run(() => deleteMyDocument(token, id), "Document removed.")
  }

  const reportError = (error: unknown) => toast.error(errorText(error))

  const records: ProfileRecordDisplay[] = documents.filter((record) => belongsToCategory(record, category)).flatMap((record) => {
    const id = Number(record.id)
    if (!Number.isFinite(id) || id <= 0) return []
    const isLifecycleDocument = record.lifecycle_document === true
    const isLetter = record.is_employee_letter === true
    const name = String(record.title ?? record.original_file_name ?? "Document")
    const fileName = String(record.original_file_name ?? name)
    const expiry = expiryOf(record)
    const canPreview = isLetter || PREVIEWABLE.test(fileName)
    const fields = [
      record.type ? { label: "Type", value: String(record.type).replace(/_/g, " ").toLowerCase() } : null,
      record.original_file_name ? { label: "File", value: String(record.original_file_name) } : null,
      expiry ? { label: "Expiry date", value: new Date(expiry).toLocaleDateString() } : null,
      record.uploaded_at ? { label: "Uploaded", value: new Date(String(record.uploaded_at)).toLocaleDateString() } : null,
      record.notes ? { label: "Notes", value: String(record.notes) } : null,
    ].filter((entry): entry is { label: string; value: string } => entry !== null)
    const download = () => void downloadMyDocument(token, id, fileName, isLifecycleDocument).catch(reportError)
    return [
      {
        key: `${isLifecycleDocument ? "lifecycle" : "profile"}-${id}`,
        heading: (
          <button type="button" title="Download" className="max-w-full text-left break-words" onClick={download}>
            {name}
          </button>
        ),
        searchText: [name, ...fields.map((entry) => entry.value)].join(" "),
        badges: (
          <RecordBadges inline>
            {record.can_modify ? (
              <RecordTag tone="primary">Uploaded by you</RecordTag>
            ) : (
              <RecordTag>{isLetter ? "Issued letter" : isLifecycleDocument ? "Employee record" : "Added by HR"}</RecordTag>
            )}
            <ExpiryTag date={expiry || null} />
          </RecordBadges>
        ),
        fields,
        actions: (
          <span className="inline-flex flex-wrap items-center gap-0.5">
            {canPreview ? (
              <RecordActionButton
                label="Preview"
                icon={<EyeIcon className="size-3.5" />}
                onClick={() => void previewMyDocument(token, id, isLifecycleDocument).catch(reportError)}
                iconOnly
              />
            ) : null}
            <RecordActionButton label="Download" icon={<DownloadIcon className="size-3.5" />} onClick={download} iconOnly />
            {record.can_modify ? (
              <>
                <RecordActionButton
                  label="Replace file"
                  icon={<RefreshCwIcon className="size-3.5" />}
                  disabled={busy}
                  onClick={() => void handleReplace(record, id)}
                  iconOnly
                />
                <RecordActionButton
                  label="Edit"
                  ariaLabel="Edit document"
                  icon={<PencilIcon className="size-3.5" />}
                  disabled={busy}
                  onClick={() => void handleEdit(record, id)}
                  iconOnly
                />
                <RecordActionButton
                  label="Delete"
                  ariaLabel="Delete document"
                  tone="danger"
                  icon={<Trash2Icon className="size-3.5" />}
                  disabled={busy}
                  onClick={() => void handleDelete(record, id)}
                  iconOnly
                />
              </>
            ) : null}
          </span>
        ),
      },
    ]
  })

  const copy = CATEGORY_COPY[category]
  const canUpload = category === "all" || category === "profile"

  return (
    <section className="min-w-0">
      {form.dialog}
      <ProfileSectionHeader
        title={copy.title}
        count={loading ? undefined : records.length}
        description={loading ? "Loading…" : undefined}
        view={view}
        onViewChange={setView}
        actions={token && canUpload ? <ProfileAddButton label="Upload" onClick={() => void handleAdd()} /> : null}
      />
      {loading ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
          Loading documents…
        </p>
      ) : records.length ? (
        <ProfileRecordCollection title={copy.title} view={view} records={records} />
      ) : (
        <ProfileRecordEmpty
          title={copy.title}
          message={copy.empty}
          actionLabel={canUpload ? "Upload document" : undefined}
          onAction={canUpload ? () => void handleAdd() : undefined}
        />
      )}
    </section>
  )
}
