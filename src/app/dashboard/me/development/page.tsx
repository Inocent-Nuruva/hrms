"use client"

import * as React from "react"
import Link from "next/link"
import { ArrowClockwise16Regular, ArrowUpRight16Regular, CalendarLtr20Regular, Gauge20Regular, Target20Regular, Trophy20Regular } from "@fluentui/react-icons"
import { PageShell, PageShellHeader } from "@/components/dashboard/page-shell"
import { Button } from "@/components/ui/button"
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

function DevelopmentArea({
  icon: Icon,
  title,
  description,
  value,
  unit,
  links,
}: {
  icon: React.ComponentType<{ className?: string }>
  title: string
  description: string
  value: number | null | undefined
  unit: string
  links: { label: string; href: string }[]
}) {
  return <section className="grid min-w-0 gap-3 px-4 py-4 sm:px-6 md:grid-cols-[minmax(0,1fr)_minmax(10rem,auto)_minmax(0,1fr)] md:items-center md:gap-5">
    <div className="flex min-w-0 items-start gap-3">
      <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
      <div className="min-w-0"><h2 className="text-sm font-semibold text-foreground">{title}</h2><p className="mt-0.5 text-xs text-muted-foreground">{description}</p></div>
    </div>
    <div aria-live="polite" className="pl-8 md:pl-0">
      <p className="text-xl font-semibold leading-tight tabular-nums text-foreground">{value === undefined ? "…" : value === null ? "—" : value}</p>
      <p className="text-xs text-muted-foreground">{value === undefined ? "Loading" : value === null ? "Summary unavailable" : unit}</p>
    </div>
    <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-2 pl-8 md:justify-end md:pl-0">
      {links.map(({ label, href }) => <Link key={href} href={href} className="inline-flex min-h-8 items-center gap-1 text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary">{label}<ArrowUpRight16Regular aria-hidden="true" /></Link>)}
    </div>
  </section>
}

export default function MyDevelopmentPage() {
  const actor = useDashboardActor()
  const token = actor.ready ? readKpiToken() : ""
  const performance = canPerformPermission(actor.permissionLabels, "kpi:self-service")
  const training = canPerformPermission(actor.permissionLabels, "training:own")
  const engagement = canPerformPermission(actor.permissionLabels, "engagement:own")
  const [totals, setTotals] = React.useState<DevelopmentTotals>({})
  const [refreshKey, setRefreshKey] = React.useState(0)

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
  }, [token, performance, training, engagement, refreshKey])

  return <PageShell spacing="tight" className="overflow-hidden">
    <PageShellHeader
      title="My Development"
      description="Performance, learning and recognition in one place."
      icon={Gauge20Regular}
      dense
      actions={<Button type="button" variant="outline" size="sm" onClick={() => { setTotals({}); setRefreshKey((key) => key + 1) }}><ArrowClockwise16Regular data-icon="inline-start" />Refresh</Button>}
    />
    <div className="divide-y divide-border">
      {performance && <DevelopmentArea icon={Target20Regular} title="Performance" description="Your active KPIs and evaluation plans" value={totals.assignments} unit="active KPI assignments" links={[{ label: "My KPIs", href: "/dashboard/me/kpi" }, { label: "My Evaluations", href: "/dashboard/me/evaluations" }]} />}
      {training && <DevelopmentArea icon={CalendarLtr20Regular} title="Training and credentials" description="Sessions confirmed for the next 30 days" value={totals.upcomingTraining} unit="confirmed sessions" links={[{ label: "My Training", href: "/dashboard/me/training" }, { label: "Training history", href: "/dashboard/me/profile" }]} />}
      {engagement && <DevelopmentArea icon={Trophy20Regular} title="Recognition and rewards" description="Recognition, awards and rewards on your record" value={totals.engagement} unit="visible records" links={[{ label: "My Recognition", href: "/dashboard/me/engagement" }]} />}
      {!performance && !training && !engagement && actor.ready && <p className="px-4 py-6 text-sm text-muted-foreground sm:px-6">No development areas are available for this account.</p>}
    </div>
  </PageShell>
}
