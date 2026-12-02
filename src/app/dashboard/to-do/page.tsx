"use client"

import Link from "next/link"
import {
  ChevronRight16Regular,
  ClipboardTaskListLtr20Regular,
  ClockArrowDownload20Regular,
  PersonEdit20Regular,
  PeopleTeam20Regular,
  TaskListLtr20Regular,
} from "@fluentui/react-icons"
import { toDoQueues } from "@/lib/dashboard-sections"
import { canSeeDashboardPage } from "@/lib/forbidden-routes"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { useForbiddenRouteGuard } from "@/hooks/use-forbidden-route-guard"
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell"
import { IconBadge } from "@/components/ui/icon-badge"

const QUEUE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  "/dashboard/me/requests/actions": ClipboardTaskListLtr20Regular,
  "/dashboard/attendance/correction-requests": ClockArrowDownload20Regular,
  "/dashboard/employees/profile-update-approvals": PersonEdit20Regular,
  "/dashboard/to-do/recommendations": PeopleTeam20Regular,
}

export default function ToDoPage() {
  const actor = useDashboardActor()
  const allowed = actor.ready && actor.scope === "company"
  useForbiddenRouteGuard(allowed)
  if (!allowed) return null
  const queues = toDoQueues.filter((item) =>
    canSeeDashboardPage(item.url, actor.permissionLabels, actor.accessMode, {
      scope: actor.scope,
      roleNames: actor.roleNames,
    })
  )
  return (
    <PageShell surface="plain">
      <PageShellHeader
        title="To do"
        description="Approval and review queues assigned to you."
        icon={TaskListLtr20Regular}
        stats={[{ label: "Queues", value: queues.length }]}
      />
      <PageShellBody>
        <nav aria-label="To do queues" className="grid gap-4 sm:grid-cols-2">
          {queues.map((q) => {
            const Icon = QUEUE_ICONS[q.url] ?? ClipboardTaskListLtr20Regular
            return (
              <Link
                key={q.url}
                href={q.url}
                className="group flex items-center gap-3 rounded-lg border border-border bg-card p-4 font-medium text-foreground transition-colors hover:border-primary/35 hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-primary"
              >
                <IconBadge icon={Icon} size="md" />
                <span className="min-w-0 flex-1">{q.title}</span>
                <ChevronRight16Regular
                  aria-hidden="true"
                  className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                />
              </Link>
            )
          })}
        </nav>
        {!queues.length && (
          <p className="text-sm text-muted-foreground">No queues are available for your account.</p>
        )}
      </PageShellBody>
    </PageShell>
  )
}
