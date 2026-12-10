"use client"

import { useEffect, useState, type FormEvent } from "react"
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { adminRequest } from "@/lib/admin-api"
import { readStoredSessionTokens } from "@/lib/session-client"

type RequestRow = { id: number; employee_name: string; request_type: string; schedule_date: string; replacement_date: string | null; shift_id: number | null; status: string; reason: string; decision_note: string | null }
type Shift = { id: number; name: string }
const control = "h-9 rounded-md border bg-background px-3 text-sm"

export function AttendanceScheduleRequestsView({ mine }: { mine: boolean }) {
  const path = mine ? "/api/attendance/my-schedule-change-requests" : "/api/attendance/schedule-change-requests"
  const [shifts, setShifts] = useState<Shift[]>([])
  const [rows, setRows] = useState<RequestRow[]>([])
  const [type, setType] = useState("SHIFT_CHANGE")
  const [date, setDate] = useState("")
  const [replacement, setReplacement] = useState("")
  const [shift, setShift] = useState("")
  const [reason, setReason] = useState("")
  const [notes, setNotes] = useState<Record<number, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")

  useEffect(() => {
    const controller = new AbortController()
    const options = { token: readStoredSessionTokens().accessToken ?? undefined, signal: controller.signal }
    const loadRows = adminRequest<RequestRow[]>(path, options).then(setRows)
    const loadShifts = mine ? adminRequest<Shift[]>(`${path}/shifts`, options).then(setShifts) : Promise.resolve()
    void Promise.all([loadRows, loadShifts]).catch((reason: unknown) => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Could not load schedule requests.")
    })
    return () => controller.abort()
  }, [mine, path])

  async function update(body: unknown, requestId?: number) {
    const token = readStoredSessionTokens().accessToken ?? undefined
    setError("")
    setMessage("")
    setBusy(true)
    try {
      await adminRequest(requestId ? `${path}/${requestId}` : path, { token, method: requestId ? "PATCH" : "POST", body })
      setRows(await adminRequest<RequestRow[]>(path, { token, cacheTtlMs: 0 }))
      setMessage(requestId ? "Decision saved." : "Schedule request submitted.")
      setReason("")
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save a schedule request.")
    } finally {
      setBusy(false)
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    void update({ request_type: type, schedule_date: date, replacement_date: type === "SATURDAY_SWAP" ? replacement : undefined, shift_id: type === "SHIFT_CHANGE" ? Number(shift) : undefined, reason })
  }

  return <PageShell>
    <PageShellHeader title={mine ? "My schedule requests" : "Schedule change approvals"} />
    <PageShellBody className="space-y-4">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="text-sm">{message}</p>}
      {mine && <form className="grid gap-3 rounded border p-4 sm:grid-cols-2" onSubmit={submit}>
        <label className="grid gap-1 text-sm">Request<select className={control} value={type} onChange={(event) => setType(event.target.value)}><option value="SHIFT_CHANGE">Shift change</option><option value="SATURDAY_SWAP">Move a Saturday off</option></select></label>
        <label className="grid gap-1 text-sm">{type === "SHIFT_CHANGE" ? "Schedule date" : "Current Saturday off"}<Input type="date" required value={date} onChange={(event) => setDate(event.target.value)} /></label>
        {type === "SHIFT_CHANGE" ? <label className="grid gap-1 text-sm">Requested shift<select className={control} required value={shift} onChange={(event) => setShift(event.target.value)}><option value="">Select a shift</option>{shifts.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label> : <label className="grid gap-1 text-sm">Requested Saturday off<Input type="date" required value={replacement} onChange={(event) => setReplacement(event.target.value)} /></label>}
        <label className="grid gap-1 text-sm">Reason<Input required maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
        <div><Button type="submit" disabled={busy}>Submit request</Button></div>
      </form>}
      {rows.length ? <ul className="divide-y rounded border px-4">{rows.map((row) => <li key={row.id} className="space-y-2 py-3 text-sm">
        <p className="font-medium">{mine ? "" : `${row.employee_name} · `}{row.request_type === "SHIFT_CHANGE" ? "Shift change" : "Saturday off"} · {row.schedule_date}{row.replacement_date && ` to ${row.replacement_date}`} · {row.status.toLowerCase()}</p>
        <p>{row.reason}</p>
        {row.decision_note && <p className="text-muted-foreground">{row.decision_note}</p>}
        {!mine && row.status === "PENDING" && <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1">Decision note<Input value={notes[row.id] ?? ""} maxLength={1000} onChange={(event) => setNotes((current) => ({ ...current, [row.id]: event.target.value }))} /></label>
          <Button disabled={busy} onClick={() => void update({ status: "APPROVED", note: notes[row.id] }, row.id)}>Approve</Button>
          <Button variant="outline" disabled={busy || !notes[row.id]?.trim()} onClick={() => void update({ status: "REJECTED", note: notes[row.id] }, row.id)}>Reject</Button>
        </div>}
      </li>)}</ul> : <p className="text-sm text-muted-foreground">No schedule requests yet.</p>}
    </PageShellBody>
  </PageShell>
}
