"use client"

import { useEffect, useState, useSyncExternalStore } from "react"
import { usePathname } from "next/navigation"

import { DashboardSectionTabs } from "@/components/dashboard/dashboard-section-tabs"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { getServerSessionSnapshot, getSessionSnapshot, subscribeSession } from "@/lib/auth-session-store"
import { loadAttendanceReviewCounts, onAttendanceReviewChanged } from "@/lib/attendance-review"
import { attendanceWorkspaceSectionTabGroups } from "@/lib/dashboard-sections"
import { readStoredSessionTokens } from "@/lib/session-client"

const REVIEW_PAGE = "/dashboard/attendance/correction-requests"

export function AttendanceSectionTabs() {
  const pathname = usePathname() ?? ""
  const activePath = pathname === "/dashboard/attendance/punch-action"
    ? "/dashboard/attendance/attendance-history"
    : pathname
  const group = attendanceWorkspaceSectionTabGroups.find(({ items }) =>
    items.some(({ url }) => activePath === url || activePath.startsWith(`${url}/`)),
  )
  const counts = useReviewCounts(Boolean(group?.items.some(({ url }) => url === REVIEW_PAGE)), activePath)

  if (!group) return null

  return (
    <DashboardSectionTabs
      groups={[group]}
      activePath={activePath}
      ariaLabel={`${group.title} pages`}
      hideSingleTab
      counts={counts}
    />
  )
}

/** Counts again when another queue is opened or something is decided. */
function useReviewCounts(enabled: boolean, path: string) {
  const { ready, permissionLabels } = useDashboardActor()
  const { user } = useSyncExternalStore(subscribeSession, getSessionSnapshot, getServerSessionSnapshot)
  const employeeLinked = user?.employeeLinked ?? Boolean(user?.employeeId)
  const [counts, setCounts] = useState<Record<string, number>>()
  const permissions = permissionLabels.join("|")

  useEffect(() => {
    if (!enabled || !ready) return
    let current = true
    const load = () => {
      const token = readStoredSessionTokens().accessToken
      if (!token) return
      void loadAttendanceReviewCounts({
        token,
        permissionLabels: permissions.split("|"),
        employeeLinked,
      }).then((next) => { if (current) setCounts(next) })
    }
    load()
    const stop = onAttendanceReviewChanged(load)
    return () => { current = false; stop() }
  }, [employeeLinked, enabled, path, permissions, ready])

  return enabled ? counts : undefined
}
