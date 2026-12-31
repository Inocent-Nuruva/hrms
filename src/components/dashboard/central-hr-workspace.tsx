"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { BriefcaseBusiness } from "lucide-react"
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
import {
  centralHrApi,
  centralHrAreaLabels,
  type CentralHrApproval,
  type CentralHrEmployee,
  type CentralHrOverview,
} from "@/services/central-hr"
import { CompanyHrTemplates } from "./central-hr-template-workspace"
import { CentralHrReport } from "./central-hr-report"

const tabs = [
  ["overview", "Group views"],
  ["reports", "Detailed reports"],
  ["employees", "Employee directory"],
  ["approvals", "Approvals inbox"],
  ["templates", "Shared templates"],
] as const
const workflows = {
  leave: { label: "Leave", path: "/dashboard/me/requests/actions" },
  onboarding: { label: "Onboarding", path: "/dashboard/me/requests/actions" },
  offboarding: { label: "Offboarding", path: "/dashboard/me/requests/actions" },
  kpi: { label: "KPI", path: "/dashboard/kpi/reviews" },
  recruitment: {
    label: "Recruitment",
    path: "/dashboard/operations/recruitment",
  },
  training: { label: "Training", path: "/dashboard/training" },
  recognition: { label: "Recognition", path: "/dashboard/engagement" },
}

const companyViewPaths = {
  ...workflows,
  kpi: { label: "KPIs", path: "/dashboard/kpi/analytics" },
}
type Api = ReturnType<typeof centralHrApi>
type WorkflowLink = (companyId: number, path: string) => void
type RecordsPage<T> = { rows: T[]; page: number; hasMore: boolean }

function reviewPath(review: CentralHrApproval) {
  const path = workflows[review.area].path
  if (
    review.area === "leave" ||
    review.area === "onboarding" ||
    review.area === "offboarding"
  ) {
    return `${path}?action_item=${review.id}`
  }
  if (review.area === "kpi" && /^[1-9]\d{0,9}$/.test(review.reference)) {
    if (review.kind === "evaluation")
      return `/dashboard/kpi/evaluations/${review.reference}`
    if (review.kind === "achievement") return `${path}/${review.reference}`
  }
  return path
}

function readable(value: string) {
  const words = value.toLowerCase().replace(/_/g, " ")
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export function CentralHrWorkspace({
  organizationId,
}: {
  organizationId: number
}) {
  const { tokens, user, switchCompany } = useAuth()
  const router = useRouter()
  const token = tokens?.accessToken
  if (!token) return null

  return (
    <Workspace
      key={`${organizationId}:${user?.id}:${user?.companyId}:${token}`}
      token={token}
      organizationId={organizationId}
      openCompany={async (companyId, path) => {
        if (companyId === user?.companyId) {
          router.push(path)
          return
        }
        await switchCompany(companyId)
        window.location.replace(path)
      }}
    />
  )
}

function Workspace({
  token,
  organizationId,
  openCompany,
}: {
  token: string
  organizationId: number
  openCompany: (companyId: number, path: string) => Promise<void>
}) {
  const api = useMemo(
    () => centralHrApi(organizationId, token),
    [organizationId, token]
  )
  const [summary, setSummary] = useState<CentralHrOverview | null>(null)
  const [tab, setTab] = useState<(typeof tabs)[number][0]>("overview")
  const [selected, setSelected] = useState<number | undefined>()
  const [error, setError] = useState("")
  const [switchError, setSwitchError] = useState("")
  const [switching, setSwitching] = useState(false)
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    void api.overview(controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setSummary(result)
      },
      (failure: unknown) => {
        if (!controller.signal.aborted) setError(message(failure))
      }
    )
    return () => controller.abort()
  }, [api, refresh])

  async function follow(companyId: number, path: string) {
    setSwitchError("")
    setSwitching(true)
    try {
      await openCompany(companyId, path)
    } catch (failure) {
      setSwitchError(message(failure))
    } finally {
      setSwitching(false)
    }
  }

  const companyId = summary?.companies.some(({ id }) => id === selected)
    ? selected
    : undefined
  const companyNames = new Map(
    summary?.companies.map(({ id, name }) => [id, name])
  )
  return (
    <main className="mx-auto w-full max-w-7xl space-y-5 p-3 sm:p-6">
      <PageHeader
        title="Central HR workspace"
        description={summary?.name}
        icon={BriefcaseBusiness}
        actions={summary && <Button variant="outline" render={<Link href={`/dashboard/organizations/${organizationId}/portfolio`} />}>
          Group reporting and imports
        </Button>}
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!error && !summary && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading Central HR workspace…
        </p>
      )}
      {switchError && (
        <p role="alert" className="text-sm text-destructive">
          {switchError}
        </p>
      )}
      {summary && !error && (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <nav aria-label="Central HR views" className="flex flex-wrap gap-2">
              {tabs.map(([key, label]) => (
                <Button
                  key={key}
                  variant={tab === key ? "default" : "outline"}
                  aria-pressed={tab === key}
                  onClick={() => setTab(key)}
                >
                  {label}
                </Button>
              ))}
            </nav>
            <div className="flex flex-wrap items-end gap-2">
              <label className="grid gap-1 text-sm font-medium">
                Company
                <select
                  className="h-9 rounded-md border bg-background px-2.5"
                  aria-label="Company"
                  value={companyId ?? ""}
                  onChange={(event) =>
                    setSelected(Number(event.target.value) || undefined)
                  }
                >
                  <option value="">All appointed companies</option>
                  {summary.companies.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <Button
                variant="outline"
                onClick={() => {
                  setSummary(null)
                  setError("")
                  setRefresh((current) => current + 1)
                }}
              >
                Refresh
              </Button>
            </div>
          </div>
          {tab === "overview" && (
            <GroupViews
              summary={summary}
              companyId={companyId}
              follow={follow}
              switching={switching}
            />
          )}
          {tab === "reports" && (
            <CentralHrReport
              key={companyId ?? "all"}
              api={api}
              companyId={companyId}
              areas={summary.visibility.filter(({ companyIds }) => companyId === undefined ? companyIds.length : companyIds.includes(companyId)).map(({ area }) => area)}
            />
          )}
          {tab === "employees" && (
            <EmployeeDirectory
              key={companyId ?? "all"}
              api={api}
              companyId={companyId}
              companyNames={companyNames}
            />
          )}
          {tab === "approvals" && (
            <ApprovalsInbox
              key={companyId ?? "all"}
              api={api}
              companyId={companyId}
              companyNames={companyNames}
              follow={follow}
              switching={switching}
            />
          )}
          {tab === "templates" && (
            <CompanyHrTemplates
              key={companyId ?? "all"}
              api={api}
              companyId={companyId}
            />
          )}
        </>
      )}
    </main>
  )
}

function GroupViews({
  summary,
  companyId,
  follow,
  switching,
}: {
  summary: CentralHrOverview
  companyId?: number
  follow: WorkflowLink
  switching: boolean
}) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {summary.visibility.map(({ area, companyIds }) => {
        const companies = summary.companies.filter(
          ({ id }) =>
            companyIds.includes(id) && (!companyId || id === companyId)
        )
        const totals = new Map<string, number>()
        const counts = summary.counts.filter(
          (row) =>
            row.area === area && (!companyId || row.companyId === companyId)
        )
        for (const { status, count } of counts)
          totals.set(status, (totals.get(status) ?? 0) + count)
        return (
          <section
            key={area}
            className="space-y-3 rounded-lg border bg-card p-4"
            aria-label={centralHrAreaLabels[area]}
          >
            <h2 className="font-semibold">{centralHrAreaLabels[area]}</h2>
            {companies.length ? (
              <>
                <ul
                  aria-label="Group totals by status"
                  className="flex flex-wrap gap-2 text-sm"
                >
                  {totals.size ? (
                    Array.from(totals, ([status, count]) => (
                      <li
                        className="rounded-md bg-muted px-2 py-1"
                        key={status}
                      >
                        {readable(status)} {count}
                      </li>
                    ))
                  ) : (
                    <li>0 records</li>
                  )}
                </ul>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Company</TableHead>
                      <TableHead>Records by status</TableHead>
                      <TableHead>Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {companies.map((company) => {
                      const values = counts.filter(
                        (row) => row.companyId === company.id
                      )
                      return (
                        <TableRow key={company.id}>
                          <TableCell>{company.name}</TableCell>
                          <TableCell className="whitespace-normal">
                            {values.length
                              ? values
                                  .map(
                                    ({ status, count }) =>
                                      `${readable(status)} ${count}`
                                  )
                                  .join(", ")
                              : "0 records"}
                          </TableCell>
                          <TableCell>
                            <Button
                              variant="ghost"
                              disabled={switching || !company.canEnter}
                              onClick={() =>
                                follow(company.id, companyViewPaths[area].path)
                              }
                            >
                              Open company view
                            </Button>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                Company-wide {centralHrAreaLabels[area]} access is required.
              </p>
            )}
          </section>
        )
      })}
    </div>
  )
}

function EmployeeDirectory({
  api,
  companyId,
  companyNames,
}: {
  api: Api
  companyId?: number
  companyNames: Map<number, string>
}) {
  const [query, setQuery] = useState({ search: "", page: 1 })
  const [result, setResult] = useState<RecordsPage<CentralHrEmployee> | null>(
    null
  )
  const [error, setError] = useState("")
  useEffect(() => {
    const controller = new AbortController()
    void api
      .employees(companyId, query.page, query.search, controller.signal)
      .then(
        (value) => {
          if (!controller.signal.aborted) setResult(value)
        },
        (failure: unknown) => {
          if (!controller.signal.aborted) setError(message(failure))
        }
      )
    return () => controller.abort()
  }, [api, companyId, query])

  function load(search: string, page: number) {
    setError("")
    setResult(null)
    setQuery({ search, page })
  }

  return (
    <section
      className="space-y-4 rounded-lg border bg-card p-4"
      aria-label="Employee directory"
    >
      <h2 className="font-semibold">Employee directory</h2>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          load(
            String(
              new FormData(event.currentTarget).get("search") ?? ""
            ).trim(),
            1
          )
        }}
      >
        <label className="grid gap-1 text-sm">
          Employee name or number
          <Input name="search" maxLength={120} />
        </label>
        <Button type="submit">Search</Button>
      </form>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : !result ? (
        <LoadingRecords />
      ) : (
        <>
          {result.rows.length ? (
            <Table aria-label="Employees across companies">
              <TableHeader>
                <TableRow>
                  <TableHead>Employee</TableHead>
                  <TableHead>Number</TableHead>
                  <TableHead>Company</TableHead>
                  <TableHead>Position</TableHead>
                  <TableHead>Department</TableHead>
                  <TableHead>Branch</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.rows.map((row) => (
                  <TableRow key={`${row.companyId}:${row.id}`}>
                    <TableCell>{row.name}</TableCell>
                    <TableCell>{row.employeeNo}</TableCell>
                    <TableCell>{companyNames.get(row.companyId)}</TableCell>
                    <TableCell>{row.position ?? "—"}</TableCell>
                    <TableCell>{row.department ?? "—"}</TableCell>
                    <TableCell>{row.branch ?? "—"}</TableCell>
                    <TableCell>{readable(row.status)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="text-sm text-muted-foreground">
              No employees match your search and company access.
            </p>
          )}
          <PageControls
            result={result}
            move={(page) => load(query.search, page)}
          />
        </>
      )}
    </section>
  )
}

function ApprovalsInbox({
  api,
  companyId,
  companyNames,
  follow,
  switching,
}: {
  api: Api
  companyId?: number
  companyNames: Map<number, string>
  follow: WorkflowLink
  switching: boolean
}) {
  const [page, setPage] = useState(1)
  const [result, setResult] = useState<RecordsPage<CentralHrApproval> | null>(
    null
  )
  const [error, setError] = useState("")
  useEffect(() => {
    const controller = new AbortController()
    void api.approvals(companyId, page, controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) setResult(value)
      },
      (failure: unknown) => {
        if (!controller.signal.aborted) setError(message(failure))
      }
    )
    return () => controller.abort()
  }, [api, companyId, page])

  return (
    <section
      className="space-y-4 rounded-lg border bg-card p-4"
      aria-label="Approvals inbox"
    >
      <h2 className="font-semibold">Approvals inbox</h2>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : !result ? (
        <LoadingRecords />
      ) : (
        <>
          {result.rows.length ? (
            <Table aria-label="Pending company reviews">
              <TableHeader>
                <TableRow>
                  <TableHead>Workflow</TableHead>
                  <TableHead>Company</TableHead>
                  <TableHead>Reference</TableHead>
                  <TableHead>Priority</TableHead>
                  <TableHead>Due</TableHead>
                  <TableHead>Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.rows.map((row) => {
                  const workflow = workflows[row.area]
                  return (
                    <TableRow key={`${row.companyId}:${row.area}:${row.id}`}>
                      <TableCell>{workflow.label}</TableCell>
                      <TableCell>{companyNames.get(row.companyId)}</TableCell>
                      <TableCell>{row.reference}</TableCell>
                      <TableCell>{readable(row.priority)}</TableCell>
                      <TableCell>
                        {row.dueAt
                          ? new Date(row.dueAt).toLocaleDateString()
                          : "—"}
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="outline"
                          disabled={switching}
                          onClick={() => follow(row.companyId, reviewPath(row))}
                        >
                          Open company review
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          ) : (
            <p className="text-sm text-muted-foreground">
              You have no pending reviews for these companies.
            </p>
          )}
          <PageControls
            result={result}
            move={(next) => {
              setResult(null)
              setPage(next)
            }}
          />
        </>
      )}
    </section>
  )
}

function LoadingRecords() {
  return (
    <p role="status" className="text-sm text-muted-foreground">
      Loading records…
    </p>
  )
}

function PageControls({
  result,
  move,
}: {
  result: { page: number; hasMore: boolean }
  move: (page: number) => void
}) {
  if (result.page === 1 && !result.hasMore) return null
  return (
    <div className="flex items-center justify-end gap-2 text-sm">
      <Button
        variant="outline"
        disabled={result.page === 1}
        onClick={() => move(result.page - 1)}
      >
        Previous
      </Button>
      <span>Page {result.page}</span>
      <Button
        variant="outline"
        disabled={!result.hasMore}
        onClick={() => move(result.page + 1)}
      >
        Next
      </Button>
    </div>
  )
}

function message(failure: unknown) {
  return failure instanceof Error
    ? failure.message
    : "The Central HR request could not be completed."
}
