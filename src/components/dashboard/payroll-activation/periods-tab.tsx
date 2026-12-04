"use client"

import * as React from "react"
import { CalendarLtr20Regular } from "@fluentui/react-icons"

import {
  ProfileErrorState,
  ProfileLoadingState,
  ProfileNotice,
} from "@/components/dashboard/employee-profile/profile-kit"
import {
  SetupEmptyState,
  SetupStatusTag,
  SetupTable,
  StepSection,
  formatDate,
  formatDateTime,
  type SetupColumn,
} from "@/components/dashboard/payroll-setup/payroll-setup-kit"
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
export function PeriodsTab({ permissions }: { permissions: PayrollActivationPermissions }) {
  const calendars = useKeyedData(loadCalendars, "calendars", permissions.ready && permissions.canReadPeriods)
  const [picked, setPicked] = React.useState<string | null>(null)
  const [selected, setSelected] = React.useState<PeriodReadinessSummary | null>(null)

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
  const next = rows.find((row) => row.status === "SCHEDULED") ?? null

  const columns: SetupColumn<PeriodReadinessSummary>[] = [
    { key: "sequence", header: "#", numeric: true, cell: (row) => row.sequence },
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
    { key: "payment", header: "Payment", cell: (row) => <span className="whitespace-nowrap">{formatDate(row.paymentDate)}</span> },
    { key: "status", header: "Status", cell: (row) => <SetupStatusTag status={row.status} /> },
    {
      key: "opened",
      header: "Opened",
      cell: (row) => <span className="whitespace-nowrap text-muted-foreground">{row.openedAt ? formatDateTime(row.openedAt) : "—"}</span>,
    },
  ]

  return (
    <StepSection
      title="Payroll periods"
      description="A period opens only when payroll setup is complete and every active, not-on-hold enrollment passes validation. Open a period to see its readiness."
      actions={
        <div className="w-full sm:w-72">
          <FluentSelect
            value={calendarValue}
            onChange={(value) => setPicked(value)}
            options={options}
            ariaLabel="Payroll calendar"
            disabled={calendars.loading || !calendarList.length}
          />
        </div>
      }
    >
      {!permissions.canActivate ? (
        <ProfileNotice tone="info">Read only: you need the payroll activation permission to open periods.</ProfileNotice>
      ) : null}
      {calendar && calendar.status !== "ACTIVE" ? (
        <ProfileNotice>
          This calendar is {calendar.status.toLowerCase()}. Activate it in Payroll → Setup → Calendars before opening its periods.
        </ProfileNotice>
      ) : null}
      {open ? (
        <ProfileNotice tone="info">
          {open.name} is open{open.openedAt ? ` since ${formatDateTime(open.openedAt)}` : ""}. Only one period of a calendar can be open at a time.
        </ProfileNotice>
      ) : next ? (
        <ProfileNotice tone="info">Next to open: {next.name}. Select it to check readiness.</ProfileNotice>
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
    </StepSection>
  )
}
