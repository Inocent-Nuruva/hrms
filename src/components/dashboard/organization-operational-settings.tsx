"use client"

import { useEffect, useMemo, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { saveBlob } from "@/lib/contracts-api"
import {
  configurationFile, organizationOperationalApi, type ConfigurationPreview,
  type ConfigurationRow, type OperationalSettings, type SharedOperationalDefaults,
} from "@/services/organization-operational-settings"

const failureMessage = (failure: unknown) => failure instanceof Error ? failure.message : "The settings could not be loaded."
const fields = [
  ["employee_number_prefix", "Employee number prefix"],
  ["attendance_queue_retention_days", "Attendance queue retention (days)"],
  ["allow_hr_own_leave", "Allow HR to record their own leave"],
] as const

function display(value: string | number | boolean | null | undefined) {
  if (typeof value === "boolean") return value ? "Yes" : "No"
  return value ?? "—"
}

export function PublishOperationalDefaults({ organizationId, token }: { organizationId: number; token: string }) {
  const api = useMemo(() => organizationOperationalApi(organizationId, token), [organizationId, token])
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState<SharedOperationalDefaults | null>(null)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [pending, setPending] = useState(false)
  const [load, setLoad] = useState(0)

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    void api.defaults(controller.signal, true).then(
      (result) => { if (!controller.signal.aborted) setCurrent(result) },
      (failure: unknown) => { if (!controller.signal.aborted) setError(failureMessage(failure)) }
    )
    return () => controller.abort()
  }, [api, open, load])

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!current || pending) return
    const data = new FormData(event.currentTarget)
    const days = String(data.get("retention"))
    const leave = String(data.get("own_leave"))
    const settings: OperationalSettings = {}
    if (days) settings.attendance_queue_retention_days = Number(days)
    if (leave) settings.allow_hr_own_leave = leave === "yes"
    setPending(true)
    setError("")
    setNotice("")
    try {
      const result = await api.publish(current.revision, settings, String(data.get("reference")))
      setCurrent(result)
      setNotice(`Shared settings version ${result.revision} published.`)
    } catch (failure) {
      setError(failureMessage(failure))
    } finally {
      setPending(false)
    }
  }

  return <details className="rounded-lg border bg-card p-4 sm:p-5" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold">Shared operational settings</summary>
    {open && <div className="mt-3 space-y-3">
      <p className="text-sm text-muted-foreground">Company reviewers choose which companies adopt the published defaults from Configuration imports.</p>
      {current ? <form key={current.revision} className="space-y-3" onSubmit={publish}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">Attendance queue retention (days)
            <Input type="number" name="retention" min={7} max={3650} defaultValue={current.settings.attendance_queue_retention_days?.toString()} />
          </label>
          <label className="grid gap-1 text-sm">Allow HR to record their own leave
            <select name="own_leave" className="h-9 rounded-md border bg-background px-2" defaultValue={current.settings.allow_hr_own_leave === undefined ? "" : current.settings.allow_hr_own_leave ? "yes" : "no"}>
              <option value="">Keep each company’s rule</option><option value="no">No</option><option value="yes">Yes</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm">Approval reference
            <Input name="reference" required minLength={3} maxLength={250} />
          </label>
        </div>
        <Button type="submit" disabled={pending}>Publish shared settings</Button>
      </form> : !error && <p role="status" className="text-sm">Loading shared settings…</p>}
      {notice && <p role="status" className="text-sm">{notice}</p>}
      {error && <><p role="alert" className="text-sm text-destructive">{error}</p>
        <Button variant="outline" onClick={() => { setError(""); setCurrent(null); setLoad((value) => value + 1) }}>Reload shared settings</Button></>}
    </div>}
  </details>
}

export function CompanyConfigurationImport({ organizationId, token, companies }: {
  organizationId: number; token: string; companies: { id: number; name: string; slug: string }[];
}) {
  const api = useMemo(() => organizationOperationalApi(organizationId, token), [organizationId, token])
  const [shared, setShared] = useState<SharedOperationalDefaults | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [review, setReview] = useState<{ rows: ConfigurationPreview[]; revision?: number } | null>(null)
  const [error, setError] = useState("")
  const [sharedError, setSharedError] = useState("")
  const [notice, setNotice] = useState("")
  const [pending, setPending] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    void api.defaults(controller.signal).then(
      (result) => { if (!controller.signal.aborted) setShared(result) },
      (failure: unknown) => { if (!controller.signal.aborted) setSharedError(failureMessage(failure)) }
    )
    return () => controller.abort()
  }, [api])

  async function run(action: () => Promise<void>) {
    setError("")
    setNotice("")
    setPending(true)
    try { await action() } catch (failure) { setError(failureMessage(failure)) }
    finally { setPending(false) }
  }

  async function preview(rows: ConfigurationRow[], revision?: number) {
    const result = await api.preview(rows, revision)
    setReview({ rows: result.rows, revision })
  }

  return <section className="space-y-4">
    <div className="grid gap-4 lg:grid-cols-2">
      <form className="space-y-3 rounded-lg border p-4" onSubmit={(event) => {
        event.preventDefault()
        const file = new FormData(event.currentTarget).get("file")
        setReview(null)
        void run(async () => {
          if (!(file instanceof File) || file.size === 0 || file.size > 256_000) throw new Error("Choose a JSON file of up to 256 KB.")
          const parsed = configurationFile.safeParse(JSON.parse(await file.text()))
          if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Check the configuration template.")
          await preview(parsed.data.rows)
        })
      }}>
        <h2 className="font-semibold">Import a company configuration file</h2>
        <label className="grid gap-1 text-sm">Configuration JSON<Input type="file" name="file" accept=".json,application/json" required onChange={() => setReview(null)} /></label>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending}>Preview file</Button>
          <Button type="button" variant="outline" onClick={() => {
            const example = { rows: [{ company_slug: companies[0]?.slug ?? "company-slug", settings: { attendance_queue_retention_days: 30, allow_hr_own_leave: false } }] }
            saveBlob(new Blob([JSON.stringify(example, null, 2) + "\n"], { type: "application/json" }), "company-configuration-template.json")
          }}>Download template</Button>
        </div>
        <p className="text-sm text-muted-foreground">Set attendance queue retention, HR leave recording, or a company’s employee number prefix. Include only the fields you want to change.</p>
      </form>
      <section className="space-y-3 rounded-lg border p-4">
        <h2 className="font-semibold">Adopt shared operational settings</h2>
        {sharedError && <p role="alert" className="text-sm text-destructive">{sharedError}</p>}
        {shared && Object.keys(shared.settings).length > 0 ? <>
          <p className="text-sm">Version {shared.revision} · {shared.approval_reference}</p>
          <fieldset disabled={pending} className="flex flex-wrap gap-3">
            <legend className="mb-2 text-sm font-medium">Companies</legend>
            {companies.map(({ id, slug, name }) => <label key={id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={selected.includes(slug)} onChange={(event) => {
                setReview(null)
                setSelected(event.target.checked ? [...selected, slug] : selected.filter((item) => item !== slug))
              }} />{name}
            </label>)}
          </fieldset>
          <Button variant="outline" disabled={pending || !selected.length} onClick={() => {
            setReview(null)
            void run(() => preview(selected.map((company_slug) => ({ company_slug, settings: shared.settings })), shared.revision))
          }}>Preview adoption</Button>
        </> : shared && <p className="text-sm text-muted-foreground">No shared operational settings are published.</p>}
      </section>
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
    {review && <section className="space-y-3">
      <h2 className="font-semibold">Review company changes</h2>
      <div className="overflow-auto rounded-md border">
        <Table>
          <TableHeader><TableRow><TableHead>Company</TableHead><TableHead>Setting</TableHead><TableHead>Current</TableHead><TableHead>Proposed</TableHead></TableRow></TableHeader>
          <TableBody>{review.rows.flatMap((row) => fields.filter(([key]) => row.settings[key] !== undefined).map(([key, label]) =>
            <TableRow key={`${row.company_slug}:${key}`}><TableCell>{row.company_name}</TableCell><TableCell>{label}</TableCell><TableCell>{display(row.expected[key])}</TableCell><TableCell>{display(row.settings[key])}</TableCell></TableRow>
          ))}</TableBody>
        </Table>
      </div>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
        event.preventDefault()
        const reference = String(new FormData(event.currentTarget).get("reference"))
        void run(async () => {
          const result = await api.apply(review.rows, reference, review.revision)
          setReview(null)
          const count = result.changed_companies
          setNotice(count ? `Settings saved for ${count} ${count === 1 ? "company" : "companies"}.` : "The companies already have these settings.")
        })
      }}>
        <label className="grid gap-1 text-sm">Approval reference<Input name="reference" required minLength={3} maxLength={250} /></label>
        <Button type="submit" disabled={pending}>Apply reviewed settings</Button>
        <Button type="button" variant="outline" disabled={pending} onClick={() => setReview(null)}>Discard preview</Button>
      </form>
    </section>}
  </section>
}
