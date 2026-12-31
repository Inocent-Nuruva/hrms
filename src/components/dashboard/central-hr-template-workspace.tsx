"use client"

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react"
import Link from "next/link"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { PageHeader } from "@/components/ui/page-header"
import { useAuth } from "@/hooks/useAuth"
import {
  centralHrApi,
  centralHrAreaLabels,
  type CentralHrArea,
  type HrTemplate,
  type HrTemplateAdoption,
  type HrTemplateCatalog,
} from "@/services/central-hr"

type Api = ReturnType<typeof centralHrApi>
type TemplateChoice = { shared: HrTemplate; adopted?: HrTemplateAdoption }

function read(fields: FormData, name: string) {
  return String(fields.get(name) ?? "").trim()
}

function errorText(error: unknown) {
  return error instanceof Error
    ? error.message
    : "The template request could not be completed."
}

export function CompanyHrTemplates({
  api,
  companyId,
}: {
  api: Api
  companyId?: number
}) {
  const [catalog, setCatalog] = useState<HrTemplateCatalog | null>(null)
  const [choice, setChoice] = useState<TemplateChoice | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [feedback, setFeedback] = useState("")
  const request = useRef<AbortController | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    request.current = controller
    void api.catalog(companyId, controller.signal).then(
      (loaded) => {
        if (!controller.signal.aborted) setCatalog(loaded)
      },
      (failure: unknown) => {
        if (!controller.signal.aborted) setError(errorText(failure))
      }
    )
    return () => controller.abort()
  }, [api, companyId])

  async function adopt(
    event: FormEvent<HTMLFormElement>,
    selected: TemplateChoice
  ) {
    event.preventDefault()
    const signal = request.current?.signal
    if (!companyId || !signal || signal.aborted || busy) return
    const fields = new FormData(event.currentTarget)
    setBusy(true)
    setError("")
    setFeedback("")
    try {
      await api.adopt(
        companyId,
        {
          version_id: Number(read(fields, "version")),
          revision: selected.adopted?.revision ?? 0,
          approval_reference: read(fields, "approval"),
          title_override: read(fields, "title") || undefined,
          content_override: read(fields, "content") || undefined,
        },
        signal
      )
      const fresh = await api.catalog(companyId, signal)
      if (!signal.aborted) {
        setCatalog(fresh)
        setFeedback("Company template saved.")
        setChoice(null)
      }
    } catch (failure) {
      if (!signal.aborted) setError(errorText(failure))
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }

  async function copy(title: string, content: string) {
    setError("")
    setFeedback("")
    try {
      await navigator.clipboard.writeText(`${title}\n\n${content}`)
      setFeedback("Template copied.")
    } catch {
      setError("Select the template text to copy it manually.")
    }
  }

  return (
    <section
      aria-label="Shared templates"
      className="space-y-4 rounded-lg border bg-card p-4"
    >
      <h2 className="font-semibold">Shared templates</h2>
      {!companyId && (
        <p className="text-sm text-muted-foreground">
          Choose a company to view or manage its adopted versions.
        </p>
      )}
      {feedback && (
        <p role="status" className="text-sm">
          {feedback}
        </p>
      )}
      {!choice && error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!error && !catalog && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading templates…
        </p>
      )}
      {catalog?.templates.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No templates have been published.
        </p>
      )}
      <div className="grid gap-3 lg:grid-cols-2">
        {catalog?.templates.map((shared) => {
          const adopted = catalog.adoptions.find(
            (item) => item.area === shared.area && item.code === shared.code
          )
          const title =
            adopted?.title_override ?? adopted?.title ?? shared.title
          const content =
            adopted?.content_override ?? adopted?.content ?? shared.content
          return (
            <article
              key={shared.id}
              className="space-y-2 rounded-md border p-3"
            >
              <h3 className="font-medium">{title}</h3>
              <p className="text-sm text-muted-foreground">
                {centralHrAreaLabels[shared.area]} · {shared.code} · Version{" "}
                {adopted?.version ?? shared.version}
              </p>
              {adopted && (
                <p className="text-sm text-muted-foreground">
                  {adopted.title_override || adopted.content_override
                    ? "Company override"
                    : "Adopted by company"}
                  {adopted.version < shared.version
                    ? ` · Version ${shared.version} available`
                    : ""}
                </p>
              )}
              <p className="whitespace-pre-wrap break-words text-sm">
                {content}
              </p>
              <p className="text-sm text-muted-foreground">
                Approval {(adopted ?? shared).approval_reference}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  onClick={() => void copy(title, content)}
                >
                  Copy template
                </Button>
                {companyId && catalog.canAdopt.includes(shared.area) && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setError("")
                      setChoice({ shared, adopted })
                    }}
                  >
                    {adopted ? "Manage company version" : "Adopt for company"}
                  </Button>
                )}
              </div>
            </article>
          )
        })}
      </div>
      {choice && (
        <AppDrawer
          open
          title="Company template"
          description={choice.shared.code}
          busy={busy}
          onOpenChange={(open) => {
            if (!open) {
              setChoice(null)
              setError("")
            }
          }}
        >
          <form
            className="grid gap-4"
            onSubmit={(event) => void adopt(event, choice)}
          >
            <label className="grid gap-1 text-sm font-medium">
              Published version
              <select
                name="version"
                aria-label="Published version"
                defaultValue={choice.adopted?.id ?? choice.shared.id}
                className="h-9 rounded-md border bg-background px-2.5"
              >
                {choice.adopted && choice.adopted.id !== choice.shared.id && (
                  <option value={choice.adopted.id}>
                    Keep version {choice.adopted.version}
                  </option>
                )}
                <option value={choice.shared.id}>
                  Latest version {choice.shared.version}
                </option>
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Company title override (optional)
              <Input
                name="title"
                maxLength={150}
                defaultValue={choice.adopted?.title_override ?? ""}
              />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Company content override (optional)
              <Textarea
                name="content"
                formatting={false}
                rows={5}
                maxLength={2000}
                defaultValue={choice.adopted?.content_override ?? ""}
              />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Company approval reference
              <Input name="approval" minLength={3} maxLength={250} required />
            </label>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" disabled={busy}>
              Save company version
            </Button>
          </form>
        </AppDrawer>
      )}
    </section>
  )
}

export function PublishHrTemplates({
  organizationId,
}: {
  organizationId: number
}) {
  const { tokens, user } = useAuth()
  const token = tokens?.accessToken
  if (!token) return null
  return (
    <Publisher
      key={`${organizationId}:${user?.id}:${user?.companyId}:${token}`}
      token={token}
      organizationId={organizationId}
    />
  )
}

function Publisher({
  organizationId,
  token,
}: {
  organizationId: number
  token: string
}) {
  const api = useMemo(
    () => centralHrApi(organizationId, token),
    [organizationId, token]
  )
  const [templates, setTemplates] = useState<HrTemplate[] | null>(null)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState("")
  const request = useRef<AbortController | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    request.current = controller
    void api.templates(controller.signal).then(
      (loaded) => {
        if (!controller.signal.aborted) setTemplates(loaded)
      },
      (failure: unknown) => {
        if (!controller.signal.aborted) setError(errorText(failure))
      }
    )
    return () => controller.abort()
  }, [api])

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const signal = request.current?.signal
    if (!signal || signal.aborted || busy) return
    const form = event.currentTarget
    const fields = new FormData(form)
    setBusy(true)
    setNotice("")
    setError("")
    try {
      const version = await api.publish(
        {
          area: read(fields, "area") as CentralHrArea,
          code: read(fields, "code").toUpperCase(),
          title: read(fields, "title"),
          content: read(fields, "content"),
          approval_reference: read(fields, "approval"),
        },
        signal
      )
      if (signal.aborted) return
      form.reset()
      setTemplates(
        (previous) =>
          previous && [
            version,
            ...previous.filter(
              (item) => item.area !== version.area || item.code !== version.code
            ),
          ]
      )
      setNotice(`${version.code} version ${version.version} published.`)
    } catch (failure) {
      if (!signal.aborted) setError(errorText(failure))
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }

  return (
    <main className="mx-auto max-w-5xl space-y-5 p-3 sm:p-6">
      <PageHeader
        title="Publish HR templates"
        actions={
          <Link
            className="text-sm underline"
            href={`/dashboard/organizations/${organizationId}/manage`}
          >
            Manage organization
          </Link>
        }
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      {!templates && !error && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading templates…
        </p>
      )}
      {templates && (
        <>
          <section className="space-y-3 rounded-lg border bg-card p-4">
            <h2 className="font-semibold">Publish an approved version</h2>
            <form
              className="grid gap-4"
              onSubmit={(event) => void publish(event)}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-medium">
                  Area
                  <select
                    name="area"
                    aria-label="Area"
                    className="h-9 rounded-md border bg-background px-2.5"
                  >
                    {Object.entries(centralHrAreaLabels).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-sm font-medium">
                  Template code
                  <Input
                    name="code"
                    placeholder="Use the same code for a new version"
                    pattern="[A-Za-z0-9][A-Za-z0-9_\-]{1,39}"
                    maxLength={40}
                    required
                  />
                </label>
              </div>
              <label className="grid gap-1 text-sm font-medium">
                Title
                <Input name="title" maxLength={150} required />
              </label>
              <label className="grid gap-1 text-sm font-medium">
                Template content
                <Textarea
                  rows={5}
                  name="content"
                  formatting={false}
                  maxLength={2000}
                  required
                />
              </label>
              <label className="grid gap-1 text-sm font-medium">
                Organization approval reference
                <Input name="approval" minLength={3} maxLength={250} required />
              </label>
              <Button
                type="submit"
                disabled={busy}
                className="justify-self-start"
              >
                Publish version
              </Button>
            </form>
          </section>
          <section className="space-y-3 rounded-lg border bg-card p-4">
            <h2 className="font-semibold">Latest published versions</h2>
            {templates.length ? (
              <ul className="divide-y">
                {templates.map((item) => (
                  <li className="py-2 text-sm" key={item.id}>
                    {item.title} · {centralHrAreaLabels[item.area]} ·{" "}
                    {item.code} · Version {item.version}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                No templates have been published.
              </p>
            )}
          </section>
        </>
      )}
    </main>
  )
}
