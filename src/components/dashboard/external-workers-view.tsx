"use client"

import * as React from "react"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { adminRequest, downloadAdminBlob, fileToBase64FileDto, listAllEmployees, listBranches, listDepartments, type AdminRecord } from "@/lib/admin-api"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { EXTERNAL_WORKER_TYPES } from "@/lib/employment-classification"
import { readStoredToken } from "./employee-profile/profile-shared"

type WorkerType = keyof typeof EXTERNAL_WORKER_TYPES
type Engagement = {
  id: number
  workerType: WorkerType
  fullName: string
  email: string | null
  phone: string | null
  startDate: string
  endDate: string | null
  branchId: number | null
  departmentId: number | null
  supervisorId: number | null
  relationshipBasis: string
  paymentTerms: string | null
  updatedAt: string
}
type Register = { asOf: string; headcount: Partial<Record<WorkerType, number>>; records: Engagement[] }
type WorkerDocument = { id: number; title: string; original_file_name: string }
const ENDPOINT = "/api/external-workers"
const ASSIGNMENT_FIELDS = [
  { key: "branchId", label: "Branch" },
  { key: "departmentId", label: "Department" },
  { key: "supervisorId", label: "Supervisor" },
] as const
type AssignmentKey = typeof ASSIGNMENT_FIELDS[number]["key"]
type AssignmentOption = { id: number; label: string }

function assignmentOptions(rows: AdminRecord[]): AssignmentOption[] {
  return rows.flatMap((row) => {
    const id = Number(row.id)
    const label = String(row.name ?? row.fullName ?? row.full_name ?? row.employeeNo ?? "").trim()
    return Number.isSafeInteger(id) && id > 0 && label ? [{ id, label }] : []
  })
}

export function ExternalWorkersView() {
  const actor = useDashboardActor()
  const canRead = canPerformPermission(actor.permissionLabels, "external_workers:read")
  const canManage = canPerformPermission(actor.permissionLabels, "external_workers:manage")
  const [report, setReport] = React.useState<Register>()
  const [filterType, setFilterType] = React.useState("")
  const [asOf, setAsOf] = React.useState("")
  const [error, setError] = React.useState("")
  const [selection, setSelection] = React.useState<Engagement | "new" | null>(null)
  const [documents, setDocuments] = React.useState<WorkerDocument[]>([])
  const [busy, setBusy] = React.useState(false)
  const [drawerError, setDrawerError] = React.useState("")
  const [assignments, setAssignments] = React.useState<Record<AssignmentKey, AssignmentOption[]>>({
    branchId: [], departmentId: [], supervisorId: [],
  })
  const token = readStoredToken()
  const existing = selection && selection !== "new" ? selection : null
  const existingId = existing?.id
  const drawerOpen = selection !== null

  const load = React.useCallback(async (signal?: AbortSignal) => {
    if (!canRead || !token) return
    const query = new URLSearchParams()
    if (filterType) query.set("workerType", filterType)
    if (asOf) query.set("asOf", asOf)
    try {
      const next = await adminRequest<Register>(`${ENDPOINT}?${query}`, { token, signal })
      if (!signal?.aborted) {
        setReport(next)
        setError("")
      }
    } catch (cause) {
      if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "Could not load engagements.")
    }
  }, [asOf, canRead, filterType, token])

  React.useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load])

  React.useEffect(() => {
    if (!existingId || !token) return
    const controller = new AbortController()
    adminRequest<WorkerDocument[]>(`${ENDPOINT}/${existingId}/documents`, { token, signal: controller.signal })
      .then((rows) => { if (!controller.signal.aborted) setDocuments(rows) })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setDrawerError(cause instanceof Error ? cause.message : "Could not load agreements.")
      })
    return () => controller.abort()
  }, [existingId, token])

  React.useEffect(() => {
    if (!drawerOpen || !token) return
    const controller = new AbortController()
    const page = { page: 1, limit: 200 }
    const requestOptions = { signal: controller.signal }
    void Promise.allSettled([
      listBranches(token, page, requestOptions).then(({ rows }) => rows),
      listDepartments(token, page, requestOptions).then(({ rows }) => rows),
      listAllEmployees(token, {}, { ...requestOptions, pageSize: 200, maxPages: 10 }),
    ]).then((results) => {
      if (controller.signal.aborted) return
      const options = results.map((result) => result.status === "fulfilled" ? assignmentOptions(result.value) : [])
      setAssignments({ branchId: options[0], departmentId: options[1], supervisorId: options[2] })
    })
    return () => controller.abort()
  }, [drawerOpen, token])

  function open(item: Engagement | "new" | null) {
    setDocuments([])
    setDrawerError("")
    setSelection(item)
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canManage || !token || busy) return
    const input = new FormData(event.currentTarget)
    const value = (key: string) => String(input.get(key) ?? "").trim()
    const assignmentId = (key: AssignmentKey) => value(key) ? Number(value(key)) : null
    const form = {
      workerType: value("workerType"), fullName: value("fullName"),
      email: value("email") || null, phone: value("phone") || null,
      startDate: value("startDate"), endDate: value("endDate") || null,
      relationshipBasis: value("relationshipBasis"), paymentTerms: value("paymentTerms") || null,
      branchId: assignmentId("branchId"), departmentId: assignmentId("departmentId"), supervisorId: assignmentId("supervisorId"),
    }
    setBusy(true)
    setDrawerError("")
    try {
      await adminRequest(existing ? `${ENDPOINT}/${existing.id}` : ENDPOINT, {
        token,
        method: existing ? "PATCH" : "POST",
        body: existing ? { ...form, expectedUpdatedAt: existing.updatedAt, reason: value("reason") } : form,
      })
      open(null)
      await load()
    } catch (cause) {
      setDrawerError(cause instanceof Error ? cause.message : "Could not save the engagement.")
    } finally {
      setBusy(false)
    }
  }

  async function upload(file: File) {
    if (!existing || !token || !canManage) return
    setBusy(true)
    setDrawerError("")
    try {
      const document = await adminRequest<WorkerDocument>(`${ENDPOINT}/${existing.id}/documents`, {
        token, method: "POST", body: { title: file.name, file: await fileToBase64FileDto(file) },
      })
      setDocuments((previous) => [document, ...previous])
    } catch (cause) {
      setDrawerError(cause instanceof Error ? cause.message : "Could not upload the agreement.")
    } finally {
      setBusy(false)
    }
  }

  async function download(document: WorkerDocument) {
    if (!existing || !token) return
    try {
      const result = await downloadAdminBlob(`${ENDPOINT}/${existing.id}/documents/${document.id}`, token, document.original_file_name)
      const url = URL.createObjectURL(result.blob)
      const link = window.document.createElement("a")
      link.href = url
      link.download = result.filename
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (cause) {
      setDrawerError(cause instanceof Error ? cause.message : "Could not download the agreement.")
    }
  }

  if (!actor.ready) return <p role="status">Loading…</p>
  if (!canRead) return <p>You do not have access to external worker engagements.</p>
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap gap-3">
          <label className="space-y-1 text-sm">Worker type
            <select className="block h-9 rounded-md border bg-background px-2" value={filterType} onChange={(event) => setFilterType(event.target.value)}>
              <option value="">All worker types</option>
              {Object.entries(EXTERNAL_WORKER_TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm">Headcount as of
            <Input type="date" value={asOf || report?.asOf || ""} onChange={(event) => setAsOf(event.target.value)} />
          </label>
        </div>
        {canManage && <Button onClick={() => open("new")}>Add engagement</Button>}
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : !report ? <p role="status">Loading engagements…</p> : <>
        <p className="text-sm text-muted-foreground">Active engagements on {report.asOf} · {Object.values(report.headcount).reduce((sum, count) => sum + count, 0)}</p>
        {report.records.length ? <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b bg-muted/40">
              {["Name", "Worker type", "Start date", "End date", "Status"].map((label) => <th key={label} scope="col" className="p-3">{label}</th>)}
            </tr></thead>
            <tbody>{report.records.map((record) => (
              <tr key={record.id} className="border-b last:border-0">
                <td className="p-3"><Button variant="link" className="h-auto p-0" onClick={() => open(record)}>{record.fullName}</Button></td>
                <td className="p-3">{EXTERNAL_WORKER_TYPES[record.workerType]}</td>
                <td className="p-3">{record.startDate}</td>
                <td className="p-3">{record.endDate ?? "Open-ended"}</td>
                <td className="p-3">{record.startDate > report.asOf ? "Scheduled" : record.endDate && record.endDate < report.asOf ? "Ended" : "Active"}</td>
              </tr>
            ))}</tbody>
          </table>
        </div> : <p className="text-sm text-muted-foreground">No external worker engagements match this filter.</p>}
      </>}
      <AppDrawer open={drawerOpen} onOpenChange={(next) => { if (!next) open(null) }} title={existing?.fullName ?? "Add external engagement"} busy={busy}>
        {selection && <form key={existingId ?? "new"} className="space-y-3" onSubmit={(event) => void save(event)}>
          <fieldset disabled={!canManage || busy} className="grid gap-3 sm:grid-cols-2">
            <label>Worker name<Input name="fullName" defaultValue={existing?.fullName} required maxLength={200} /></label>
            <label>Worker type<select name="workerType" className="h-9 w-full rounded-md border bg-background px-2" defaultValue={existing?.workerType ?? ""} required>
              <option value="">Select worker type</option>
              {Object.entries(EXTERNAL_WORKER_TYPES).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
            </select></label>
            <label>Email<Input name="email" type="email" defaultValue={existing?.email ?? ""} /></label>
            <label>Phone<Input name="phone" type="tel" defaultValue={existing?.phone ?? ""} maxLength={40} /></label>
            <label>Start date<Input name="startDate" type="date" defaultValue={existing?.startDate} required /></label>
            <label>End date<Input name="endDate" type="date" defaultValue={existing?.endDate ?? ""} /></label>
            {ASSIGNMENT_FIELDS.map(({ key, label }) => {
              const selectedId = existing?.[key]
              const options = assignments[key]
              return <label key={key}>{label}<select name={key} className="h-9 w-full rounded-md border bg-background px-2" defaultValue={selectedId ?? ""}>
                <option value="">Not assigned</option>
                {selectedId && !options.some(({ id }) => id === selectedId) && <option value={selectedId}>{label} #{selectedId}</option>}
                {options.map(({ id, label: optionLabel }) => <option key={id} value={id}>{optionLabel}</option>)}
              </select></label>
            })}
            <div className="sm:col-span-2">
              <label htmlFor="external-worker-relationship">Facts supporting this classification</label>
              <Textarea id="external-worker-relationship" formatting={false} name="relationshipBasis" defaultValue={existing?.relationshipBasis} required maxLength={2500} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="external-worker-payment">Payment terms</label>
              <Textarea id="external-worker-payment" formatting={false} name="paymentTerms" defaultValue={existing?.paymentTerms ?? ""} maxLength={2500} />
            </div>
            {existing && canManage && <label className="sm:col-span-2">Reason for change<Input name="reason" required maxLength={500} /></label>}
          </fieldset>
          {canManage && <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save engagement"}</Button>}
        </form>}
        {existing && <section className="mt-5 space-y-3">
          <h3 className="font-medium">Agreements</h3>
          {documents.map((document) => <Button key={document.id} variant="outline" onClick={() => void download(document)}>{document.title}</Button>)}
          {documents.length === 0 && <p className="text-sm text-muted-foreground">No agreements uploaded.</p>}
          {canManage && <label className="block text-sm">Upload agreement
            <Input type="file" accept="application/pdf" disabled={busy} onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) void upload(file)
            }} />
          </label>}
        </section>}
        {drawerError && <p role="alert" className="mt-3 text-sm text-destructive">{drawerError}</p>}
      </AppDrawer>
    </section>
  )
}
