"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import {
  CalendarCheckmark16Regular,
  CalendarLtr16Regular,
  ClockAlarm16Regular,
  DataTrending20Regular,
  DocumentBulletList16Regular,
} from "@fluentui/react-icons"

import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { useForbiddenRouteGuard } from "@/hooks/use-forbidden-route-guard"
import { adminRequest } from "@/lib/admin-api"
import { readStoredSessionTokens } from "@/lib/session-client"
import { SelfServicePage, SelfServiceStack } from "@/components/dashboard/self-service/self-service-page"
import { ProfileSectionHeader } from "@/components/dashboard/employee-profile/profile-record-views"
import {
  ProfileErrorState,
  ProfileLoadingState,
  ProfileStatGrid,
} from "@/components/dashboard/employee-profile/profile-kit"
import { formatProfileDate } from "@/components/dashboard/employee-profile/profile-shared"

type Insights = {
  attendance: {
    from_date: string
    to_date: string
    total_days: number
    present_days: number
    absent_days: number
    half_days: number
    late_days: number
    leave_days: number
  }
  leave: {
    approved: number
    returned_for_correction: number
    pending_total: number
    draft: number
  }
}

const LINK_CLASS =
  "inline-flex h-9 items-center rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground hover:bg-muted"

function percent(part: number, total: number) {
  return total > 0 ? `${Math.round((part / total) * 100)}%` : "—"
}

/** Share of recorded days per attendance outcome, as one stacked bar. */
function AttendanceBreakdown({ attendance }: { attendance: Insights["attendance"] }) {
  const total = attendance.total_days
  const parts = [
    { label: "Present", value: attendance.present_days, color: "bg-emerald-500" },
    { label: "Half day", value: attendance.half_days, color: "bg-sky-500" },
    { label: "On leave", value: attendance.leave_days, color: "bg-violet-500" },
    { label: "Absent", value: attendance.absent_days, color: "bg-rose-500" },
  ].filter((part) => part.value > 0)
  if (!total || !parts.length) return null
  return (
    <div className="rounded-lg border border-border bg-background p-4">
      <p className="text-[11px] font-medium text-muted-foreground">How your recorded days were spent</p>
      <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={parts.map((part) => `${part.label} ${percent(part.value, total)}`).join(", ")}>
        {parts.map((part) => (
          <span key={part.label} className={part.color} style={{ width: `${(part.value / total) * 100}%` }} />
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {parts.map((part) => (
          <li key={part.label} className="inline-flex items-center gap-1.5">
            <span className={`size-2 rounded-full ${part.color}`} aria-hidden="true" />
            {part.label} · <span className="font-semibold tabular-nums text-foreground">{part.value}</span> ({percent(part.value, total)})
          </li>
        ))}
      </ul>
    </div>
  )
}

export function MyInsightsView() {
  const actor = useDashboardActor()
  const allowed = actor.ready && actor.scope === "company"
  useForbiddenRouteGuard(allowed)
  const [data, setData] = useState<Insights | null>(null)
  const [error, setError] = useState("")
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!allowed) return
    const controller = new AbortController()
    adminRequest<Insights>("/api/me/insights", {
      token: readStoredSessionTokens().accessToken,
      signal: controller.signal,
      cacheTtlMs: 0,
    })
      .then(setData)
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Could not load your insights.")
      })
    return () => controller.abort()
  }, [allowed, attempt])
  if (!allowed) return null
  const a = data?.attendance
  const l = data?.leave
  const awaitingReview = l ? Math.max(0, l.pending_total - l.returned_for_correction) : 0

  return (
    <SelfServicePage
      icon={DataTrending20Regular}
      title="My insights"
      description="Your attendance over the last 30 days and the state of your leave requests."
      facts={
        a && l
          ? [
              {
                icon: <CalendarLtr16Regular />,
                label: "Period",
                value: `${formatProfileDate(a.from_date)} – ${formatProfileDate(a.to_date)}`,
                hint: `${a.total_days} recorded day${a.total_days === 1 ? "" : "s"}`,
              },
              {
                icon: <CalendarCheckmark16Regular />,
                label: "Attendance rate",
                value: percent(a.present_days + a.half_days * 0.5, a.total_days),
                hint: `${a.present_days} present`,
              },
              { icon: <ClockAlarm16Regular />, label: "Days late", value: String(a.late_days), hint: percent(a.late_days, a.total_days) + " of recorded days" },
              { icon: <DocumentBulletList16Regular />, label: "Leave awaiting review", value: String(awaitingReview), hint: `${l.approved} approved in total` },
            ]
          : undefined
      }
    >
      {error ? (
        <ProfileErrorState
          message={error}
          onRetry={() => {
            setError("")
            setAttempt((x) => x + 1)
          }}
        />
      ) : null}
      {!data && !error ? <ProfileLoadingState label="Loading your insights…" rows={2} /> : null}
      {a && l ? (
        <SelfServiceStack>
          <section className="min-w-0" aria-labelledby="attendance-insights">
            <ProfileSectionHeader
              title="Attendance"
              description={`Last 30 days · ${formatProfileDate(a.from_date)} to ${formatProfileDate(a.to_date)}`}
              actions={
                <Link href="/dashboard/attendance/attendance-history" className={LINK_CLASS}>
                  Attendance history
                </Link>
              }
            />
            <h2 id="attendance-insights" className="sr-only">Attendance over the last 30 days</h2>
            {a.total_days ? (
              <div className="flex flex-col gap-3">
                <ProfileStatGrid
                  columns={6}
                  items={[
                    { label: "Recorded days", value: a.total_days },
                    { label: "Present", value: a.present_days, tone: "success" },
                    { label: "Half days", value: a.half_days, tone: a.half_days ? "warning" : "neutral" },
                    { label: "On leave", value: a.leave_days, tone: "primary" },
                    { label: "Absent", value: a.absent_days, tone: a.absent_days ? "danger" : "neutral" },
                    { label: "Days late", value: a.late_days, tone: a.late_days ? "warning" : "neutral" },
                  ]}
                />
                <AttendanceBreakdown attendance={a} />
              </div>
            ) : (
              <p className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-6 text-center text-sm text-muted-foreground">
                No attendance summaries were recorded for this period.
              </p>
            )}
          </section>
          <section className="min-w-0" aria-labelledby="leave-insights">
            <ProfileSectionHeader
              title="Leave requests"
              description="Request counts across all dates"
              actions={
                <Link href="/dashboard/me/leave/requests" className={LINK_CLASS}>
                  My leave requests
                </Link>
              }
            />
            <h2 id="leave-insights" className="sr-only">My leave requests</h2>
            <ProfileStatGrid
              items={[
                { label: "Draft", value: l.draft },
                { label: "Awaiting review", value: awaitingReview, tone: awaitingReview ? "warning" : "neutral" },
                { label: "Returned for correction", value: l.returned_for_correction, tone: l.returned_for_correction ? "danger" : "neutral" },
                { label: "Approved", value: l.approved, tone: "success" },
              ]}
            />
          </section>
        </SelfServiceStack>
      ) : null}
    </SelfServicePage>
  )
}
