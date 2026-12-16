"use client"

import { useState } from "react"
import { ArrowUpload20Regular } from "@fluentui/react-icons"

import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { adminRequest } from "@/lib/admin-api"
import { readStoredSessionTokens } from "@/lib/session-client"

type Preview = { sha256: string; valid_rows: number; errors: { row: number; message: string }[] }
type Result = { imported: number; duplicates: number }
const path = "/api/attendance/punch-imports"
const template = "data:text/csv;charset=utf-8,employee_no%2Cattendance_date%2Cevent_time%2Cdirection%0A"

/** Adds punches from a file: check it first, then import it. */
export function AttendancePunchImportDrawer({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
  const [file, setFile] = useState<File>()
  const [preview, setPreview] = useState<Preview>()
  const [result, setResult] = useState<Result>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function upload(confirm: boolean) {
    if (!file) return
    const body = new FormData()
    body.append("file", file)
    const token = readStoredSessionTokens().accessToken ?? undefined
    setError("")
    setBusy(true)
    try {
      if (confirm && preview) {
        body.append("sha256", preview.sha256)
        setResult(await adminRequest<Result>(path, { token, body, method: "POST" }))
        onImported()
      } else {
        setPreview(await adminRequest<Preview>(`${path}/preview`, { token, body, method: "POST" }))
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not read the attendance import.")
    } finally {
      setBusy(false)
    }
  }

  return <AppDrawer
    open
    onOpenChange={(open) => { if (!open) onClose() }}
    size="sm"
    busy={busy}
    icon={<ArrowUpload20Regular />}
    title="Import punches"
    footer={result
      ? <Button onClick={onClose}>Done</Button>
      : <>
        <Button variant="outline" disabled={!file || busy} onClick={() => void upload(false)}>Check file</Button>
        <Button disabled={!preview || preview.errors.length > 0 || busy} onClick={() => void upload(true)}>Import punches</Button>
      </>}
  >
    <div className="space-y-4 text-sm">
      <p className="text-muted-foreground">Use a CSV or XLSX file. Write each time with its timezone, such as 2026-12-10T08:15:00+03:00, and IN, OUT, BREAK_IN or BREAK_OUT as the direction.</p>
      <a href={template} download="attendance-punch-template.csv" className="text-primary underline">Download the CSV template</a>
      <label className="grid gap-2">Attendance file
        <Input type="file" accept=".csv,.xlsx" disabled={busy} onChange={(event) => { setFile(event.target.files?.[0]); setPreview(undefined); setResult(undefined); setError("") }} />
      </label>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {preview && <div aria-live="polite" className="space-y-2">
        <p>{preview.valid_rows} valid rows · {preview.errors.length} rows to correct</p>
        {preview.errors.length > 0 && <ul className="max-h-72 overflow-auto rounded border px-3 py-2">
          {preview.errors.map(({ row, message }) => <li key={row}>Row {row} · {message}</li>)}
        </ul>}
      </div>}
      {result && <p role="status">{result.imported} punches imported. {result.duplicates} duplicates skipped. The days are being recalculated.</p>}
    </div>
  </AppDrawer>
}
