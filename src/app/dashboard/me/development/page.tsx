"use client"

import * as React from "react"
import Link from "next/link"
import { KpiPage } from "@/components/dashboard/kpi/kpi-page-elements"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { adminRequest } from "@/lib/admin-api"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { kpiApi } from "@/lib/kpi-api"
import { readKpiToken, readKpiWorkspace } from "@/lib/kpi-session"

type DevelopmentTotals = {
  assignments?: number | null
  upcomingTraining?: number | null
  engagement?: number | null
}

export default function MyDevelopmentPage() {
  const actor = useDashboardActor()
  const token = actor.ready ? readKpiToken() : ""
  const performance = canPerformPermission(actor.permissionLabels, "kpi:self-service")
  const training = canPerformPermission(actor.permissionLabels, "training:own")
  const engagement = canPerformPermission(actor.permissionLabels, "engagement:own")
  const [totals, setTotals] = React.useState<DevelopmentTotals>({})

  React.useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    const format = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Dar_es_Salaam" })
    const today = format.format(new Date())
    const until = format.format(new Date(Date.now() + 30 * 86_400_000))
    const query = new URLSearchParams({ from: today, to: until, status: "SCHEDULED", assigned: "true" })
    void readKpiWorkspace(token, () => Promise.allSettled([
      performance ? kpiApi.mine(token).then((rows) => rows.filter(({ status }) => status === "active").length) : null,
      training ? adminRequest<Array<{ participants: Array<{ status: string }> }>>("/api/hr/training/my-calendar?" + query, { token, signal: controller.signal })
        .then((rows) => rows.filter(({ participants }) => participants.some(({ status }) => status === "CONFIRMED")).length) : null,
      engagement ? adminRequest<{ total: number }>("/api/hr/engagement/my-cases", { token, signal: controller.signal })
        .then(({ total }) => total) : null,
    ]), controller.signal).then(([assignments, upcomingTraining, engagementCount]) => {
      if (!controller.signal.aborted) setTotals({
        assignments: assignments.status === "fulfilled" ? assignments.value : null,
        upcomingTraining: upcomingTraining.status === "fulfilled" ? upcomingTraining.value : null,
        engagement: engagementCount.status === "fulfilled" ? engagementCount.value : null,
      })
    }).catch(() => {
      if (!controller.signal.aborted) setTotals({ assignments: null, upcomingTraining: null, engagement: null })
    })
    return () => controller.abort()
  }, [token, performance, training, engagement])

  const count = (value: number | null | undefined, unit: string) =>
    value === undefined ? "Loading…" : value === null ? "Summary unavailable" : value + " " + unit
  return <KpiPage title="My development" personal>
    <div className="grid gap-3 md:grid-cols-3">
      {performance && <section className="rounded-lg border p-4">
        <h2 className="font-semibold">Performance</h2>
        <p className="my-2">{count(totals.assignments, "active KPI assignments")}</p>
        <div className="flex flex-wrap gap-3 text-sm">
          <Link className="text-primary underline" href="/dashboard/me/kpi">My KPIs</Link>
          <Link className="text-primary underline" href="/dashboard/me/evaluations">Evaluations and development plans</Link>
        </div>
      </section>}
      {training && <section className="rounded-lg border p-4">
        <h2 className="font-semibold">Training and credentials</h2>
        <p className="my-2">{count(totals.upcomingTraining, "confirmed sessions in the next 30 days")}</p>
        <div className="flex flex-wrap gap-3 text-sm">
          <Link className="text-primary underline" href="/dashboard/me/training">My training</Link>
          <Link className="text-primary underline" href="/dashboard/me/profile">Training history and credentials</Link>
        </div>
      </section>}
      {engagement && <section className="rounded-lg border p-4">
        <h2 className="font-semibold">Recognition and rewards</h2>
        <p className="my-2">{count(totals.engagement, "visible engagement records")}</p>
        <Link className="text-sm text-primary underline" href="/dashboard/me/engagement">Recognition, awards and rewards</Link>
      </section>}
    </div>
  </KpiPage>
}
