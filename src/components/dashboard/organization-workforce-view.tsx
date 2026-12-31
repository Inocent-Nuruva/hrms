"use client"

import { useEffect, useRef, useState } from "react"
import { Building2, ChevronDown, Download } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { PageHeader } from "@/components/ui/page-header"
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useAuth } from "@/hooks/useAuth"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { saveBlob } from "@/lib/contracts-api"
import { canAccessDashboardRoute } from "@/lib/dashboard-permissions"
import { ApiError } from "@/services/api"
import {
  downloadOrganizationWorkforceReport,
  getOrganizationWorkforceReport,
  type WorkforceExportFormat,
  type WorkforceFilters,
  type WorkforceReport,
} from "@/services/organization-access"

const metrics = [
  ["closingHeadcount", "Period-end headcount"],
  ["joiners", "Joiners"],
  ["completedExits", "Completed exits"],
  ["attendanceDays", "Attendance records"],
  ["presentDays", "Days marked present"],
  ["approvedLeaveRequests", "Approved leave requests"],
] as const
const formats = [
  ["csv", "CSV"],
  ["xlsx", "Excel"],
  ["pdf", "PDF"],
] as const
const number = new Intl.NumberFormat()
const companyReportsPath = "/dashboard/operations/scheduled-reporting"

function initialFilters(): WorkforceFilters {
  const today = new Date()
  const first = new Date(today)
  first.setUTCDate(today.getUTCDate() - 29)
  return {
    from: first.toISOString().slice(0, 10),
    to: today.toISOString().slice(0, 10),
    companyIds: null,
  }
}

export function OrganizationWorkforceView({
  organizationId,
}: {
  organizationId: number
}) {
  const { tokens, user, switchCompany } = useAuth()
  const actor = useDashboardActor()
  const token = tokens?.accessToken
  if (!token) return null
  return (
    <WorkforceReportPanel
      key={`${organizationId}:${user?.id}:${user?.companyId}:${token}`}
      organizationId={organizationId}
      token={token}
      activeCompanyId={user?.companyId}
      switchCompany={switchCompany}
      canOpenCompanySchedules={
        actor.ready &&
        canAccessDashboardRoute(
          companyReportsPath,
          actor.permissionLabels,
          actor.accessMode,
        )
      }
    />
  )
}

function WorkforceReportPanel({
  organizationId,
  token,
  activeCompanyId,
  switchCompany,
  canOpenCompanySchedules,
}: {
  organizationId: number
  token: string
  activeCompanyId?: number
  switchCompany: (id: number) => Promise<unknown>
  canOpenCompanySchedules: boolean
}) {
  const [draft, setDraft] = useState(initialFilters)
  const [query, setQuery] = useState(draft)
  const [result, setResult] = useState<{
    query: WorkforceFilters
    report?: WorkforceReport
    error?: string
    accessDenied?: boolean
  }>()
  const [downloadFormat, setDownloadFormat] = useState<WorkforceExportFormat>()
  const [switching, setSwitching] = useState<number>()
  const [actionError, setActionError] = useState("")
  const download = useRef<AbortController>(null)
  const current = result?.query === query ? result : null
  const report = current?.report
  const companies = result?.report?.availableCompanies ?? []

  useEffect(() => {
    const controller = new AbortController()
    void getOrganizationWorkforceReport(
      token,
      organizationId,
      query,
      AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]),
    ).then(
      (report) => {
        if (!controller.signal.aborted) setResult({ query, report })
      },
      (failure: unknown) => {
        if (controller.signal.aborted) return
        const accessDenied =
          failure instanceof ApiError &&
          (failure.status === 401 || failure.status === 403)
        setResult({
          query,
          accessDenied,
          error: accessDenied
            ? "This report is unavailable for the selected organization or companies."
            : failure instanceof Error
              ? failure.message
              : "Could not load the workforce report.",
        })
      },
    )
    return () => controller.abort()
  }, [organizationId, query, token])
  useEffect(() => () => download.current?.abort(), [])

  async function exportReport(format: WorkforceExportFormat) {
    if (!report?.rows.length || download.current) return
    const controller = new AbortController()
    download.current = controller
    setDownloadFormat(format)
    setActionError("")
    try {
      const blob = await downloadOrganizationWorkforceReport(
        token,
        report,
        format,
        AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]),
      )
      if (!controller.signal.aborted) {
        saveBlob(
          blob,
          `workforce-${organizationId}-${report.period.from}-${report.period.to}.${format}`,
        )
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        if (
          error instanceof ApiError &&
          (error.status === 401 || error.status === 403)
        ) {
          setResult({
            query,
            accessDenied: true,
            error:
              "Report access changed. Refresh the report before downloading.",
          })
        } else {
          setActionError("Could not download the report. Try again.")
        }
      }
    } finally {
      download.current = null
      if (!controller.signal.aborted) setDownloadFormat(undefined)
    }
  }

  async function enterCompany(id: number) {
    if (switching) return
    setSwitching(id)
    setActionError("")
    try {
      await switchCompany(id)
      window.location.replace("/dashboard")
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Could not switch company.",
      )
      setSwitching(undefined)
    }
  }

  if (current?.accessDenied && query.companyIds === null) {
    return (
      <section className="grid gap-4 p-4 sm:p-6">
        <PageHeader title="Organization workforce" icon={Building2} />
        <p role="alert" className="text-sm text-destructive">
          {current.error}
        </p>
        <Button
          className="w-fit"
          variant="outline"
          onClick={() => setQuery({ ...query })}
        >
          Refresh report
        </Button>
      </section>
    )
  }

  return (
    <section className="grid content-start gap-6 p-4 sm:p-6">
      <PageHeader
        title="Organization workforce"
        icon={Building2}
        description={
          report &&
          `${report.organization.name} · ${report.period.from} through ${report.period.to}`
        }
        actions={
          <>
            {canOpenCompanySchedules &&
            report?.rows.some(({ id }) => id === activeCompanyId) ? (
              <Link
                href={companyReportsPath}
                className="rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-muted"
              >
                Company report schedules
              </Link>
            ) : null}
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button variant="outline" type="button" />}
                disabled={!report?.rows.length || !!downloadFormat}
              >
                <Download className="size-4" aria-hidden="true" />
                {downloadFormat ? "Downloading…" : "Export"}
                <ChevronDown className="size-3.5" aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {formats.map(([format, label]) => (
                  <DropdownMenuItem
                    key={format}
                    onClick={() => void exportReport(format)}
                  >
                    {label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      <form
        className="flex flex-wrap items-end gap-3 border-b pb-4"
        aria-label="Workforce report filters"
        onSubmit={(event) => {
          event.preventDefault()
          setActionError("")
          setQuery({ ...draft })
        }}
      >
        <label className="grid gap-1.5 text-sm font-medium">
          From
          <Input
            required
            type="date"
            value={draft.from}
            max={draft.to || undefined}
            onChange={(event) =>
              setDraft({ ...draft, from: event.target.value })
            }
          />
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          Through
          <Input
            required
            type="date"
            value={draft.to}
            min={draft.from || undefined}
            onChange={(event) => setDraft({ ...draft, to: event.target.value })}
          />
        </label>
        <div className="grid gap-1.5 text-sm font-medium">
          <span id="workforce-company-label">Companies</span>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="outline" type="button" />}
              aria-labelledby="workforce-company-label workforce-company-selection"
              disabled={companies.length === 0 && draft.companyIds === null}
            >
              <span id="workforce-company-selection">
                {draft.companyIds === null
                  ? "All authorized companies"
                  : `${draft.companyIds.length} selected`}
              </span>
              <ChevronDown className="size-3.5" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem
                onClick={() => setDraft({ ...draft, companyIds: null })}
              >
                All authorized companies
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {companies.map(({ id, name }) => (
                <DropdownMenuCheckboxItem
                  key={id}
                  closeOnClick={false}
                  checked={
                    draft.companyIds === null || draft.companyIds.includes(id)
                  }
                  onCheckedChange={(checked) =>
                    setDraft((previous) => {
                      const selected =
                        previous.companyIds ?? companies.map(({ id }) => id)
                      return {
                        ...previous,
                        companyIds: checked
                          ? [...selected, id]
                          : selected.filter((value) => value !== id),
                      }
                    })
                  }
                >
                  {name}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <Button
          type="submit"
          disabled={draft.companyIds?.length === 0 || !!downloadFormat}
        >
          Apply filters
        </Button>
      </form>

      {actionError ? (
        <p role="alert" className="text-sm text-destructive">
          {actionError}
        </p>
      ) : null}
      {!current ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading workforce report…
        </p>
      ) : null}
      {current?.error ? (
        <p role="alert" className="text-sm text-destructive">
          {current.error}
        </p>
      ) : null}
      {report?.rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No authorized companies are available for this report.
        </p>
      ) : null}
      {report?.rows.length ? (
        <>
          <div className="grid grid-cols-2 gap-y-3 border-b pb-4 sm:grid-cols-3">
            {metrics.slice(0, 3).map(([metric, label]) => (
              <div key={metric} className="grid gap-1">
                <span className="text-sm text-muted-foreground">{label}</span>
                <strong className="text-2xl font-semibold tabular-nums">
                  {number.format(report.totals[metric])}
                </strong>
              </div>
            ))}
          </div>
          <div className="rounded-md border">
            <Table aria-label="Workforce by company">
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Company</TableHead>
                  {metrics.map(([metric, label]) => (
                    <TableHead key={metric} scope="col" className="text-right">
                      {label}
                    </TableHead>
                  ))}
                  <TableHead scope="col">
                    <span className="sr-only">Company workspace</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.rows.map((company) => (
                  <TableRow key={company.id}>
                    <TableCell className="font-medium">
                      {company.name}
                    </TableCell>
                    {metrics.map(([metric]) => (
                      <TableCell
                        key={metric}
                        className="text-right tabular-nums"
                      >
                        {number.format(company[metric])}
                      </TableCell>
                    ))}
                    <TableCell className="text-right">
                      {company.canEnter ? (
                        company.id === activeCompanyId ? (
                          <Link
                            href="/dashboard"
                            className="text-sm text-primary hover:underline"
                            aria-label={`Open ${company.name} dashboard`}
                          >
                            Open dashboard
                          </Link>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={switching !== undefined}
                            onClick={() => void enterCompany(company.id)}
                            aria-label={`Open ${company.name} dashboard`}
                          >
                            {switching === company.id
                              ? "Switching…"
                              : "Open dashboard"}
                          </Button>
                        )
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell>Selected companies total</TableCell>
                  {metrics.map(([metric]) => (
                    <TableCell key={metric} className="text-right tabular-nums">
                      {number.format(report.totals[metric])}
                    </TableCell>
                  ))}
                  <TableCell />
                </TableRow>
              </TableFooter>
            </Table>
          </div>
          <p className="text-sm text-muted-foreground">
            Headcount counts employments as of the end date. Attendance uses
            recorded business dates. Leave counts approved requests overlapping
            the period.
          </p>
        </>
      ) : null}
    </section>
  )
}
