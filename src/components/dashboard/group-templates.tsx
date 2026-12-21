"use client"

import * as React from "react"
import { Button, Field, Input } from "@fluentui/react-components"
import { adminRequest } from "@/lib/admin-api"

type Source = { id: number; kind: "KPI" | "APPRAISAL"; code: string; name: string }
type Shared = Source & { version: number; sourceCompany: string; withdrawnAt: string | null; canWithdraw: boolean; adoptedCode: string | null }
type Library = { sources: Source[]; destinations: Array<{ companyId: number; companyName: string }>; templates: Shared[] }
const root = "/api/hr/development/templates"

export function GroupTemplates({ token }: { token: string }) {
  const [library, setLibrary] = React.useState<Library | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")
  const [message, setMessage] = React.useState("")
  const [adopting, setAdopting] = React.useState<Shared | null>(null)
  const [withdrawing, setWithdrawing] = React.useState<number | null>(null)
  const load = React.useCallback((signal?: AbortSignal) => adminRequest<Library>(root, { token, signal, dedupe: false }), [token])

  React.useEffect(() => {
    if (!token) return
    const request = new AbortController()
    void load(request.signal).then(value => { if (!request.signal.aborted) setLibrary(value) })
      .catch((cause: Error) => { if (!request.signal.aborted) setError(cause.message) })
    return () => request.abort()
  }, [load, token])

  async function save(path: string, body: unknown, feedback: string) {
    setBusy(true); setError(""); setMessage("")
    try {
      await adminRequest(root + path, { token, method: "POST", body, dedupe: false })
      setAdopting(null); setWithdrawing(null); setMessage(feedback)
      setLibrary(await load())
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update the template library.") }
    finally { setBusy(false) }
  }

  return <section className="space-y-4" aria-label="Group templates">
    <h2 className="text-xl font-semibold">Group templates</h2>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {message && <p role="status">{message}</p>}
    {!library && !error && <p role="status">Loading templates…</p>}
    {library && <>
      <section className="space-y-3 rounded-lg border bg-card p-4">
        <h3 className="font-semibold">Publish from this company</h3>
        {library.sources.length && library.destinations.length ? <form className="space-y-3" onSubmit={event => {
          event.preventDefault()
          const data = new FormData(event.currentTarget)
          const [kind, templateId] = String(data.get("source")).split(":")
          const companyIds = data.getAll("companies").map(Number)
          if (!companyIds.length) { setError("Select at least one destination company."); return }
          void save("", { kind, templateId: Number(templateId), companyIds }, "Shared template version published.")
        }}>
          <Field label="Published template" required><select aria-label="Published template" className="rounded border bg-background p-2" name="source" required defaultValue="">
            <option value="" disabled>Select a template</option>
            {library.sources.map(source => <option key={`${source.kind}:${source.id}`} value={`${source.kind}:${source.id}`}>{source.kind === "KPI" ? "KPI" : "Appraisal"} · {source.code} · {source.name}</option>)}
          </select></Field>
          <fieldset className="space-y-1"><legend className="mb-1 text-sm font-medium">Destination companies</legend>
            {library.destinations.map(company => <label key={company.companyId} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="companies" value={company.companyId} />{company.companyName}
            </label>)}
          </fieldset>
          <Button type="submit" appearance="primary" disabled={busy}>Publish shared version</Button>
        </form> : <p className="text-sm text-muted-foreground">Publishing requires a published local template and KPI administration access in a destination company.</p>}
      </section>
      <section className="space-y-3" aria-label="Shared templates">
        <h3 className="font-semibold">Shared templates</h3>
        {!library.templates.length && <p className="text-sm text-muted-foreground">No shared template versions are available.</p>}
        {library.templates.map(template => <article className="space-y-2 rounded-lg border bg-card p-4" key={template.id}>
          <h4 className="font-medium">{template.name}</h4>
          <p className="text-sm text-muted-foreground">{template.sourceCompany} · {template.kind === "KPI" ? "KPI" : "Appraisal"} · {template.code} · Version {template.version}
            {template.withdrawnAt ? " · Withdrawn" : ""}{template.adoptedCode ? ` · Adopted as ${template.adoptedCode}` : ""}</p>
          {!template.withdrawnAt && !template.canWithdraw && !template.adoptedCode && <Button disabled={busy} onClick={() => setAdopting(template)}>Adopt as local draft</Button>}
          {template.canWithdraw && !template.withdrawnAt && (withdrawing === template.id ? <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => void save(`/${template.id}/withdraw`, {}, "Template version withdrawn.")}>Confirm withdrawal</Button>
            <Button disabled={busy} onClick={() => setWithdrawing(null)}>Cancel</Button>
          </div> : <Button disabled={busy} onClick={() => setWithdrawing(template.id)}>Withdraw version</Button>)}
          {adopting?.id === template.id && <form key={template.id} className="space-y-2" onSubmit={event => {
            event.preventDefault()
            const data = new FormData(event.currentTarget)
            void save(`/${template.id}/adoptions`, { code: String(data.get("code")).trim().toUpperCase(), name: String(data.get("name")).trim() || undefined }, "Local draft created.")
          }}>
            <Field label="Local template code" required><Input name="code" required maxLength={80} defaultValue={template.code} /></Field>
            <Field label="Local template name"><Input name="name" maxLength={160} defaultValue={template.name} /></Field>
            <Button type="submit" appearance="primary" disabled={busy}>Create draft</Button>{" "}
            <Button disabled={busy} onClick={() => setAdopting(null)}>Cancel</Button>
          </form>}
        </article>)}
      </section>
    </>}
  </section>
}
