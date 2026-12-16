"use client"

import * as React from "react"
import { ArrowClockwise20Regular, CalendarLtr20Regular } from "@fluentui/react-icons"

import {
  ProfileErrorState,
  ProfileLoadingState,
} from "@/components/dashboard/employee-profile/profile-kit"
import {
  SetupEmptyState,
  SetupStatusTag,
  SetupTable,
  formatDate,
  type SetupColumn,
} from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { Button } from "@/components/ui/button"
import { FluentSelect } from "@/components/ui/fluent-select"
import { payrollActivationApi, type PeriodReadinessSummary } from "@/lib/payroll-activation-api"
import { payrollSetupApi, type PayrollCalendar } from "@/lib/payroll-setup-api"

import { useKeyedData, type PayrollActivationPermissions } from "./activation-kit"
import { PeriodReadinessDrawer } from "./period-readiness-drawer"

const DEFAULT_CALENDAR = "default"

/** Calendars for the picker; null when the user cannot read payroll setup. */
async function loadCalendars(token: string): Promise<PayrollCalendar[] | null> {
  try {
    return await payrollSetupApi.listCalendars(token)
  } catch {
    return null
  }
}

/**
 * Periods tab: the periods of one payroll calendar with their status. A row
 * opens the live readiness check, where a SCHEDULED period is opened.
 */
export function PeriodsTab({ permissions, linkedPeriodId }: {
  permissions: PayrollActivationPermissions
  linkedPeriodId?: number
}) {
  const calendars = useKeyedData(loadCalendars, "calendars", permissions.ready && permissions.canReadPeriods)
  const [picked, setPicked] = React.useState<string | null>(null)
  const [selected, setSelected] = React.useState<PeriodReadinessSummary | null>(null)
  const openedLink = React.useRef<number>(0)
  const linked = useKeyedData(
    token => payrollActivationApi.periodReadiness(token, Number(linkedPeriodId)),
    "linked-period:" + linkedPeriodId,
    permissions.ready && permissions.canReadPeriods && !!linkedPeriodId,
  )
  React.useEffect(() => {
    if (linked.data?.id === linkedPeriodId && linked.data && openedLink.current !== linkedPeriodId) {
      openedLink.current = linked.data.id
      setSelected(linked.data)
    }
  }, [linked.data, linkedPeriodId])

  const calendarList = React.useMemo(() => calendars.data ?? [], [calendars.data])
  const fallback = calendarList.find((calendar) => calendar.isDefault) ?? calendarList.find((calendar) => calendar.status === "ACTIVE") ?? null
  const calendarValue = picked ?? (fallback ? String(fallback.id) : DEFAULT_CALENDAR)
  const calendarId = calendarValue === DEFAULT_CALENDAR ? undefined : Number(calendarValue)
  const calendar = calendarList.find((item) => item.id === calendarId) ?? null

  const periods = useKeyedData(
    (token) => payrollActivationApi.listPeriods(token, calendarId),
    `periods:${calendarValue}`,
    permissions.ready && permissions.canReadPeriods && !calendars.loading,
  )

  const options = calendarList.length
    ? calendarList.map((item) => ({
        value: String(item.id),
        label: `${item.name}${item.isDefault ? " (default)" : ""}`,
        description: `${item.code} · ${formatDate(item.startDate)} – ${formatDate(item.endDate)} · ${item.status.toLowerCase()}`,
      }))
    : [{ value: DEFAULT_CALENDAR, label: "Default calendar" }]

  const rows = React.useMemo(
    () => [...(periods.data ?? [])].sort((a, b) => a.sequence - b.sequence),
    [periods.data],
  )
  const open = rows.find((row) => row.status === "OPEN") ?? null
  const next = rows.find((row) => row.status === "SCHEDULED" && !row.beforeOpeningPeriod) ?? null
  const highlighted = open ?? next

  const columns: SetupColumn<PeriodReadinessSummary>[] = [
    { key: "name", header: "Period", className: "min-w-40", cell: (row) => <span className="font-medium">{row.name}</span> },
    {
      key: "dates",
      header: "Dates",
      cell: (row) => (
        <span className="whitespace-nowrap">
          {formatDate(row.startDate)} – {formatDate(row.endDate)}
        </span>
      ),
    },
    { key: "cutoff", header: "Cut-off", cell: (row) => <span className="whitespace-nowrap">{formatDate(row.cutoffDate)}</span> },
    { key: "processing", header: "Processing", cell: (row) => <span className="whitespace-nowrap">{formatDate(row.processingDate)}</span> },
    { key: "payment", header: "Payment", cell: (row) => <span className="whitespace-nowrap">{formatDate(row.paymentDate)}</span> },
    { key: "status", header: "Status", cell: (row) => row.beforeOpeningPeriod ? <span>Before opening</span> : <SetupStatusTag status={row.status} /> },
  ]

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {highlighted ? <>{open ? "Open" : "Next to open"}: <span className="font-medium text-foreground">{highlighted.name}</span></>
            : "Select a period to view its details."}
        </p>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="min-w-52 flex-1 sm:w-72 sm:flex-none">
            <FluentSelect
              value={calendarValue}
              onChange={(value) => setPicked(value)}
              options={options}
              ariaLabel="Payroll calendar"
              disabled={calendars.loading || !calendarList.length}
            />
          </div>
          <Button
            appearance="secondary"
            size="small"
            icon={<ArrowClockwise20Regular />}
            disabled={periods.loading || calendars.loading}
            onClick={() => {
              void calendars.reload()
              void periods.reload()
            }}
          >
            Refresh
          </Button>
        </div>
      </div>
      {!permissions.canActivate ? <p className="text-xs text-muted-foreground">Read only: payroll activation permission is required to open a period.</p> : null}
      {calendar && calendar.status !== "ACTIVE" ? (
        <p className="text-xs text-amber-700 dark:text-amber-300">
          This calendar is {calendar.status.toLowerCase()}. Activate it in Payroll → Setup → Calendars before opening its periods.
        </p>
      ) : null}

      {(periods.loading || calendars.loading) && !periods.data ? (
        <ProfileLoadingState label="Loading periods…" />
      ) : periods.error && !periods.data ? (
        <ProfileErrorState message={periods.error} onRetry={() => void periods.reload()} />
      ) : (
        <SetupTable
          ariaLabel="Payroll periods"
          rows={rows}
          columns={columns}
          rowKey={(row) => row.id}
          onRowClick={(row) => setSelected(row)}
          empty={
            <SetupEmptyState
              icon={<CalendarLtr20Regular />}
              title="No periods"
              description="Create and activate a payroll calendar in Payroll → Setup to generate its periods."
            />
          }
        />
      )}

      {selected ? (
        <PeriodReadinessDrawer
          key={selected.id}
          period={selected}
          permissions={permissions}
          onClose={() => setSelected(null)}
          onChanged={() => void periods.reload()}
        />
      ) : null}
    </div>
  )
}
