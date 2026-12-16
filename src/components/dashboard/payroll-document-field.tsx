"use client"

import * as React from "react"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { adminRequest, fileToBase64UploadDto } from "@/lib/admin-api"
import { readToken } from "./payroll-setup/payroll-setup-kit"

export type PayrollDocument = { id: number; title: string; file_name: string; is_verified: boolean }

const selectClass = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm"

/** Pick a file already added for this employee, or add one. */
export function PayrollDocumentField({
  name, label, required, documents, employeeId, initialId, uploadPath, uploadFields, onUploaded, onError,
}: {
  name: string
  label: string
  required?: boolean
  documents: PayrollDocument[]
  employeeId: string
  initialId?: number | null
  uploadPath: string
  uploadFields?: Record<string, string>
  onUploaded: (document: PayrollDocument) => void
  onError: (message: string) => void
}) {
  const [value, setValue] = React.useState(initialId ? String(initialId) : "")
  const [uploading, setUploading] = React.useState(false)

  async function upload(file: File) {
    setUploading(true)
    onError("")
    try {
      const saved = await adminRequest<PayrollDocument>(uploadPath, {
        token: readToken(),
        method: "POST",
        body: {
          ...uploadFields,
          employee_id: Number(employeeId),
          title: file.name.replace(/\.[^.]+$/, "").trim().slice(0, 255) || label,
          file: await fileToBase64UploadDto(file),
        },
      })
      onUploaded(saved)
      setValue(String(saved.id))
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : "Could not upload the document.")
    } finally {
      setUploading(false)
    }
  }

  return (
    <FormField label={label} required={required} className="sm:col-span-2"
      hint={!employeeId ? "Choose the employee first." : uploading ? "Uploading…" : "Choose a file already added, or upload a PDF or image."}>
      <div className="grid gap-2 sm:grid-cols-2">
        <select name={name} aria-label={label} className={selectClass} value={value} required={required} disabled={!employeeId || uploading}
          onChange={(event) => setValue(event.target.value)}>
          <option value="">No document</option>
          {documents.map((document) => <option key={document.id} value={document.id}>{document.title}{document.is_verified ? " · Verified" : ""}</option>)}
        </select>
        <Input type="file" aria-label={`Upload ${label.toLowerCase()}`} accept="application/pdf,image/jpeg,image/png" disabled={!employeeId || uploading}
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) void upload(file)
            event.target.value = ""
          }} />
      </div>
    </FormField>
  )
}
