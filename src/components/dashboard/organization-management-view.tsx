"use client"

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type FormEvent,
} from "react"
import { Building2 } from "lucide-react"
import Link from "next/link"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PageHeader } from "@/components/ui/page-header"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useAuth } from "@/hooks/useAuth"
import { ApiError } from "@/services/api"
import { PublishOperationalDefaults } from "./organization-operational-settings"
import {
  listOrganizationCompanies,
  type OrganizationCompany,
} from "@/services/organization-access"
import {
  organizationManagementApi,
  type AppointmentCandidate,
  type OrganizationAppointment,
  type OrganizationProfile,
} from "@/services/organization-management"

const profileFields = [
  ["name", "Organization name", "text", 120],
  ["legal_name", "Legal name", "text", 120],
  ["registration_number", "Registration number", "text", 80],
  ["contact_email", "Contact email", "email", 254],
  ["contact_phone", "Contact phone", "tel", 40],
  ["address", "Address", "text", 250],
] as const

type Drawer = "company" | "grant" | OrganizationAppointment
type Workspace = {
  profile: OrganizationProfile
  companies: OrganizationCompany[]
  appointments: OrganizationAppointment[]
}

function Field({
  label,
  ...props
}: ComponentProps<typeof Input> & { label: string }) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm font-medium">
      {label}
      <Input {...props} />
    </label>
  )
}

function messageFor(error: unknown) {
  return error instanceof Error
    ? error.message
    : "The request could not be completed."
}

export function OrganizationManagementView({
  organizationId,
}: {
  organizationId: number
}) {
  const { tokens, user } = useAuth()
  const token = tokens?.accessToken
  if (!token) return null
  return (
    <OrganizationManagementPanel
      key={`${organizationId}:${user?.id}:${user?.companyId}:${token}`}
      token={token}
      organizationId={organizationId}
    />
  )
}

function OrganizationManagementPanel({
  token,
  organizationId,
}: {
  token: string
  organizationId: number
}) {
  const api = useMemo(
    () => organizationManagementApi(organizationId, token),
    [organizationId, token]
  )
  const lifetime = useRef<AbortController | null>(null)
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  const [drawer, setDrawer] = useState<Drawer | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [loadError, setLoadError] = useState("")
  const [reload, setReload] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    lifetime.current = controller
    const { signal } = controller
    void Promise.all([
      api.profile(signal),
      listOrganizationCompanies(token, organizationId, signal),
      api.appointments(signal),
    ]).then(
      ([profile, companies, appointments]) => {
        if (!signal.aborted) setWorkspace({ profile, companies, appointments })
      },
      (failure: unknown) => {
        if (!signal.aborted) setLoadError(messageFor(failure))
      }
    )
    return () => controller.abort()
  }, [api, organizationId, reload, token])

  function showError(failure: unknown) {
    const message = messageFor(failure)
    if (failure instanceof ApiError && [401, 403].includes(failure.status)) {
      setWorkspace(null)
      setDrawer(null)
      setLoadError(message)
      return
    }
    setError(message)
  }

  async function submit(
    event: FormEvent<HTMLFormElement>,
    action: (fields: FormData, signal: AbortSignal) => Promise<string>
  ) {
    event.preventDefault()
    const signal = lifetime.current?.signal
    if (!signal || signal.aborted || busy) return
    setBusy(true)
    setError("")
    setNotice("")
    try {
      const result = await action(new FormData(event.currentTarget), signal)
      if (!signal.aborted) {
        setNotice(result)
        setDrawer(null)
      }
    } catch (failure) {
      if (!signal.aborted) showError(failure)
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }

  function open(next: Drawer | null) {
    setError("")
    setDrawer(next)
  }

  function refresh() {
    setWorkspace(null)
    setLoadError("")
    setError("")
    setReload((previous) => previous + 1)
  }

  if (!workspace) {
    return (
      <div className="space-y-4 p-3 sm:p-6">
        <PageHeader title="Manage organization" icon={Building2} />
        {loadError ? (
          <div className="space-y-2">
            <p role="alert" className="text-sm text-destructive">
              {loadError}
            </p>
            <Button variant="outline" onClick={refresh}>
              Reload workspace
            </Button>
          </div>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            Loading organization…
          </p>
        )}
      </div>
    )
  }

  const { profile, companies, appointments } = workspace
  const centralHr = appointments.filter(
    (appointment) => appointment.role === "CENTRAL_HR"
  )
  const companyNames = new Map(companies.map(({ id, name }) => [id, name]))
  const today = new Date().toISOString().slice(0, 10)
  const active = profile.status === "active"

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 p-3 sm:p-6">
      <PageHeader
        title={profile.name}
        description="Organization administration"
        icon={Building2}
        actions={<Link className="rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted" href={`/dashboard/organizations/${organizationId}/manage/templates`}>Publish HR templates</Link>}
      />
      {!active && (
        <p className="text-sm text-muted-foreground">
          This organization is suspended.
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      <section
        className="space-y-4 rounded-lg border bg-card p-4 sm:p-5"
        aria-labelledby="organization-profile"
      >
        <h2 id="organization-profile" className="text-base font-semibold">
          Organization profile
        </h2>
        <form
          key={profile.version}
          onSubmit={(event) =>
            void submit(event, async (fields, signal) => {
              const values = Object.fromEntries(
                profileFields.map(([name]) => [name, text(fields, name)])
              ) as Pick<OrganizationProfile, (typeof profileFields)[number][0]>
              const saved = await api.saveProfile(
                { ...values, version: profile.version },
                signal
              )
              if (!signal.aborted)
                setWorkspace(
                  (previous) => previous && { ...previous, profile: saved }
                )
              return "Organization profile saved."
            })
          }
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {profileFields.map(([name, label, type, maxLength]) => (
              <Field
                key={name}
                name={name}
                label={label}
                type={type}
                defaultValue={profile[name]}
                maxLength={maxLength}
                required={name === "name"}
              />
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button type="submit" disabled={busy}>
              Save profile
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={refresh}
            >
              Reload workspace
            </Button>
          </div>
        </form>
        {!drawer && error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </section>

      {profile.workforce_reporting_enabled !== undefined && <section className="space-y-3 rounded-lg border bg-card p-4 sm:p-5" aria-labelledby="workforce-reporting-settings">
        <h2 id="workforce-reporting-settings" className="text-base font-semibold">Workforce reporting</h2>
        <p className="text-sm text-muted-foreground">
          {profile.workforce_reporting_enabled ? "Enabled for eligible Central HR appointments." : "Reporting is paused for this organization."}
        </p>
        <form key={profile.version} className="flex flex-wrap items-end gap-3" onSubmit={(event) => void submit(event, async (fields, signal) => {
          const enabled = !profile.workforce_reporting_enabled
          const updated = await api.setWorkforce({ version: profile.version, enabled, reason: text(fields, "reason") }, signal)
          if (!signal.aborted) setWorkspace((previous) => previous && { ...previous, profile: updated })
          return enabled ? "Workforce reporting enabled." : "Workforce reporting paused."
        })}>
          <Field name="reason" label="Approval reference or reason" type="text" minLength={3} maxLength={250} required />
          <Button type="submit" variant="outline" disabled={busy || (!active && !profile.workforce_reporting_enabled)}>
            {profile.workforce_reporting_enabled ? "Pause workforce reporting" : "Enable workforce reporting"}
          </Button>
        </form>
      </section>}

      {active && <PublishOperationalDefaults organizationId={organizationId} token={token} />}

      <section
        className="space-y-4 rounded-lg border bg-card p-4 sm:p-5"
        aria-labelledby="organization-companies"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="organization-companies" className="text-base font-semibold">
            Active companies
          </h2>
          <Button
            variant="outline"
            disabled={busy || !active}
            onClick={() => open("company")}
          >
            Add company
          </Button>
        </div>
        {companies.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Company</TableHead>
                <TableHead>Slug</TableHead>
                <TableHead>Your company access</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {companies.map((company) => (
                <TableRow key={company.id}>
                  <TableCell>{company.name}</TableCell>
                  <TableCell>{company.slug}</TableCell>
                  <TableCell>
                    {company.canEnter ? "Member" : "No membership"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="text-sm text-muted-foreground">
            This organization has no active companies.
          </p>
        )}
      </section>

      <section
        className="space-y-4 rounded-lg border bg-card p-4 sm:p-5"
        aria-labelledby="central-hr-appointments"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="central-hr-appointments" className="text-base font-semibold">
            Central HR appointments
          </h2>
          <Button
            variant="outline"
            disabled={busy || !active || !companies.length}
            onClick={() => open("grant")}
          >
            Appoint Central HR
          </Button>
        </div>
        {centralHr.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Member</TableHead>
                <TableHead>Company scope</TableHead>
                <TableHead>Validity</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {centralHr.map((appointment) => (
                <TableRow key={appointment.id}>
                  <TableCell>
                    {appointment.user_name || `Account ${appointment.user_id}`}
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    {appointment.all_companies
                      ? "All companies"
                      : appointment.company_ids
                          .map((id) => companyNames.get(id) ?? `Company ${id}`)
                          .join(", ")}
                  </TableCell>
                  <TableCell>
                    {appointment.valid_from} to{" "}
                    {appointment.valid_to ?? "open-ended"}
                  </TableCell>
                  <TableCell>
                    {appointment.revoked_at
                      ? "Revoked"
                      : appointment.valid_to && appointment.valid_to < today
                        ? "Expired"
                        : appointment.valid_from > today
                          ? "Scheduled"
                          : "Active"}
                  </TableCell>
                  <TableCell className="text-right">
                    {!appointment.revoked_at &&
                      (!appointment.valid_to ||
                        appointment.valid_to >= today) && (
                        <Button
                          variant="ghost"
                          disabled={busy}
                          onClick={() => open(appointment)}
                        >
                          Revoke
                        </Button>
                      )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="text-sm text-muted-foreground">
            No Central HR appointments yet.
          </p>
        )}
      </section>

      {drawer === "company" && (
        <AppDrawer
          open
          busy={busy}
          onOpenChange={(isOpen) => {
            if (!isOpen) open(null)
          }}
          title="Add company"
          description="Create a company and a sign-in for its first administrator."
        >
          <form
            className="grid gap-4"
            onSubmit={(event) =>
              void submit(event, async (fields, signal) => {
                const company = await api.provisionCompany(
                  {
                    company_name: text(fields, "company_name"),
                    company_slug: text(fields, "company_slug") || undefined,
                    admin_first_name: text(fields, "admin_first_name"),
                    admin_last_name: text(fields, "admin_last_name"),
                    admin_email: text(fields, "admin_email"),
                    admin_phone: text(fields, "admin_phone"),
                    admin_password: text(fields, "admin_password"),
                  },
                  signal
                )
                if (!signal.aborted)
                  setWorkspace(
                    (previous) =>
                      previous && {
                        ...previous,
                        companies: [
                          ...previous.companies,
                          { ...company, canEnter: false },
                        ].sort(
                          (a, b) => a.name.localeCompare(b.name) || a.id - b.id
                        ),
                      }
                  )
                return `${company.name} and its first administrator were created.`
              })
            }
          >
            <Field
              name="company_name"
              label="Company name"
              required
              maxLength={120}
            />
            <Field
              name="company_slug"
              label="Company slug (optional)"
              maxLength={120}
            />
            <Field
              name="admin_first_name"
              label="Administrator first name"
              required
              autoComplete="off"
            />
            <Field
              name="admin_last_name"
              label="Administrator last name"
              required
              autoComplete="off"
            />
            <Field
              name="admin_email"
              label="Administrator email"
              type="email"
              required
              autoComplete="off"
            />
            <Field
              name="admin_phone"
              label="Administrator phone"
              type="tel"
              required
              placeholder="+255 or +256"
              autoComplete="off"
            />
            <Field
              name="admin_password"
              label="Initial password"
              type="password"
              minLength={8}
              required
              autoComplete="new-password"
            />
            <p className="text-sm text-muted-foreground">
              Use at least eight characters, including uppercase, lowercase, a
              number and a symbol.
            </p>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" disabled={busy}>
              Create company
            </Button>
          </form>
        </AppDrawer>
      )}

      {drawer === "grant" && (
        <AppDrawer
          open
          busy={busy}
          onOpenChange={(isOpen) => {
            if (!isOpen) open(null)
          }}
          title="Appoint Central HR"
        >
          <GrantForm
            companies={companies}
            search={api.candidates}
            onSearchStart={() => setError("")}
            onSearchError={showError}
            busy={busy}
            error={error}
            onGrant={(event, member, companyIds, allCompanies) =>
              void submit(event, async (fields, signal) => {
                const appointment = await api.grantCentralHr(
                  {
                    user_id: member.id,
                    all_companies: allCompanies,
                    company_ids: allCompanies ? [] : companyIds,
                    valid_from: text(fields, "valid_from") || undefined,
                    valid_to: text(fields, "valid_to") || undefined,
                    reason: text(fields, "reason"),
                  },
                  signal
                )
                if (!signal.aborted)
                  setWorkspace(
                    (previous) =>
                      previous && {
                        ...previous,
                        appointments: [
                          { ...appointment, user_name: member.name },
                          ...previous.appointments,
                        ],
                      }
                  )
                return "Central HR appointment saved."
              })
            }
          />
        </AppDrawer>
      )}

      {drawer && typeof drawer === "object" && (
        <AppDrawer
          open
          busy={busy}
          onOpenChange={(isOpen) => {
            if (!isOpen) open(null)
          }}
          title="Revoke Central HR appointment"
          description={drawer.user_name}
        >
          <form
            className="grid gap-4"
            onSubmit={(event) =>
              void submit(event, async (fields, signal) => {
                const revoked = await api.revoke(
                  drawer.id,
                  text(fields, "reason"),
                  signal
                )
                if (!signal.aborted)
                  setWorkspace(
                    (previous) =>
                      previous && {
                        ...previous,
                        appointments: previous.appointments.map(
                          (appointment) =>
                            appointment.id === revoked.id
                              ? { ...appointment, ...revoked }
                              : appointment
                        ),
                      }
                  )
                return "Central HR appointment revoked."
              })
            }
          >
            <Field
              label="Reason for revocation"
              name="reason"
              minLength={3}
              maxLength={300}
              required
            />
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" variant="destructive" disabled={busy}>
              Revoke appointment
            </Button>
          </form>
        </AppDrawer>
      )}
    </div>
  )
}

function text(fields: FormData, key: string) {
  return String(fields.get(key) ?? "")
}

function GrantForm({
  companies,
  search,
  onSearchStart,
  onSearchError,
  onGrant,
  busy,
  error,
}: {
  companies: OrganizationCompany[]
  search: (
    value: string,
    signal: AbortSignal
  ) => Promise<AppointmentCandidate[]>
  onSearchStart: () => void
  onSearchError: (error: unknown) => void
  onGrant: (
    event: FormEvent<HTMLFormElement>,
    candidate: AppointmentCandidate,
    ids: number[],
    allCompanies: boolean
  ) => void
  busy: boolean
  error: string
}) {
  const request = useRef<AbortController | null>(null)
  const [matches, setMatches] = useState<AppointmentCandidate[] | null>(null)
  const [member, setMember] = useState<AppointmentCandidate | null>(null)
  const [searching, setSearching] = useState(false)
  const [allCompanies, setAllCompanies] = useState(false)
  const [companyIds, setCompanyIds] = useState<number[]>([])
  useEffect(() => () => request.current?.abort(), [])

  async function findCandidates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const query = text(new FormData(event.currentTarget), "search").trim()
    if (query.length < 2) return
    onSearchStart()
    request.current?.abort()
    request.current = new AbortController()
    const { signal } = request.current
    setMatches(null)
    setMember(null)
    setSearching(true)
    try {
      const candidates = await search(query, signal)
      if (!signal.aborted) setMatches(candidates)
    } catch (failure) {
      if (!signal.aborted) onSearchError(failure)
    } finally {
      if (!signal.aborted) setSearching(false)
    }
  }

  return (
    <div className="grid gap-5">
      <form
        className="grid gap-2"
        onSubmit={(event) => void findCandidates(event)}
      >
        <Field
          label="Find a company member"
          name="search"
          minLength={2}
          maxLength={120}
          required
          placeholder="Name or email"
        />
        <Button type="submit" variant="outline" disabled={busy || searching}>
          {searching ? "Searching…" : "Search"}
        </Button>
      </form>
      {matches && !matches.length && (
        <p role="status" className="text-sm text-muted-foreground">
          No eligible organization members found.
        </p>
      )}
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (member && (allCompanies || companyIds.length)) {
            onGrant(event, member, companyIds, allCompanies)
          }
        }}
      >
        {matches && matches.length > 0 && (
          <fieldset className="grid gap-2 text-sm">
            <legend className="mb-2 font-medium">Eligible members</legend>
            {matches.map((candidate) => (
              <label
                key={candidate.id}
                className="flex items-start gap-2 break-all"
              >
                <input
                  type="radio"
                  name="member"
                  checked={member?.id === candidate.id}
                  onChange={() => setMember(candidate)}
                />
                <span>
                  {candidate.name}{" "}
                  <span className="text-muted-foreground">
                    ({candidate.email})
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        <fieldset className="grid gap-2 text-sm">
          <legend className="mb-2 font-medium">Company scope</legend>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={allCompanies}
              onChange={(event) => setAllCompanies(event.target.checked)}
            />
            All current and future companies in this organization
          </label>
          {!allCompanies &&
            companies.map((company) => (
              <label key={company.id} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={companyIds.includes(company.id)}
                  onChange={(event) => {
                    const checked = event.target.checked
                    setCompanyIds((previous) =>
                      checked
                        ? [...previous, company.id]
                        : previous.filter((id) => id !== company.id)
                    )
                  }}
                />
                {company.name}
              </label>
            ))}
        </fieldset>
        <Field
          label="Start date (defaults to today)"
          name="valid_from"
          type="date"
        />
        <Field label="End date (optional)" name="valid_to" type="date" />
        <Field
          label="Reason for appointment"
          name="reason"
          minLength={3}
          maxLength={300}
          required
        />
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button
          type="submit"
          disabled={busy || !member || (!allCompanies && !companyIds.length)}
        >
          Grant appointment
        </Button>
      </form>
    </div>
  )
}
