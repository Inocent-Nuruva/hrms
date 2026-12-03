"use client"

import Link from "next/link"
import { motion } from "framer-motion"
import { QuestionCircle20Regular } from "@fluentui/react-icons"

import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { useForbiddenPrefixes } from "@/hooks/use-forbidden-route-guard"
import { canSeeDashboardPage } from "@/lib/forbidden-routes"
import { useDashboardMotion } from "@/lib/dashboard-motion"

const SHORTCUTS = [
  { keys: "Ctrl K", label: "Open global search" },
  { keys: "↑ ↓", label: "Move through search results" },
  { keys: "Enter", label: "Open the selected search result" },
]

type HelpDestination = { title: string; url: string; hint: string }

const SELF_PAGES: HelpDestination[] = [
  { title: "My Employee Profile", url: "/dashboard/me/profile", hint: "Name, photo, and contact details" },
  { title: "My Attendance History", url: "/dashboard/attendance/attendance-history", hint: "Today’s state and punch history" },
  { title: "My Leave Requests", url: "/dashboard/me/leave/requests", hint: "Requests, balances, and holidays" },
  { title: "My Payroll", url: "/dashboard/me/finance/payroll", hint: "Payslips and payment details" },
  { title: "My Probation", url: "/dashboard/me/probation", hint: "Your confirmation case" },
  { title: "My Field Visits", url: "/dashboard/official-duty/my-field/visits", hint: "Visits, plans, and follow-ups" },
  { title: "My Finance", url: "/dashboard/me/finance/payroll", hint: "Payroll, loans, and advances" },
  { title: "My Movements", url: "/dashboard/me/movements", hint: "Transfers and role changes" },
  { title: "My Team Overview", url: "/dashboard/me/team/overview", hint: "People who report to you" },
  { title: "Requests Awaiting My Action", url: "/dashboard/me/requests/actions", hint: "Things waiting on you" },
  { title: "My Onboarding", url: "/dashboard/me/onboarding", hint: "Your joining checklist" },
  { title: "My Offboarding", url: "/dashboard/me/offboarding", hint: "Your exit checklist" },
  { title: "Settings", url: "/dashboard/settings", hint: "Password, 2FA, and devices" },
]

const COMPANY_PAGES: HelpDestination[] = [
  { title: "Access control", url: "/dashboard/access-control", hint: "Roles, devices, and doors" },
  { title: "Attendance", url: "/dashboard/attendance", hint: "Summaries, shifts, and setup" },
  { title: "Employees", url: "/dashboard/employees/all", hint: "Directory and employee records" },
  { title: "Leave management", url: "/dashboard/leave-management", hint: "Types, requests, and balances" },
  { title: "Probation", url: "/dashboard/probation/overview", hint: "Confirmation cases and policies" },
  { title: "Field management", url: "/dashboard/official-duty/field/overview", hint: "Visits, map, and parties" },
  { title: "Finance", url: "/dashboard/finance/overview", hint: "Products, applications, and accounts" },
  { title: "Movements", url: "/dashboard/movements/overview", hint: "Transfers and promotions" },
  { title: "Structure", url: "/dashboard/structure/cost-centers", hint: "Cost centers, grades, and numbering" },
  { title: "Invite and register", url: "/dashboard/employees/invite", hint: "Invites and new hires" },
  { title: "Payroll setup & operations", url: "/dashboard/operations/payroll", hint: "Runs, inputs, and configuration" },
  { title: "Reports", url: "/dashboard/operations/reports", hint: "Attendance downloads and analytics jobs" },
  { title: "Notifications", url: "/dashboard/operations/notifications", hint: "Company alerts" },
  { title: "SMS", url: "/dashboard/sms/overview", hint: "Templates and message logs" },
  { title: "Insights", url: "/dashboard/insights/hr", hint: "HR and management dashboards" },
  { title: "Settings", url: "/dashboard/settings", hint: "Password, 2FA, and devices" },
]

export function HelpView() {
  const motionPreset = useDashboardMotion()
  const actor = useDashboardActor()
  useForbiddenPrefixes()
  const catalog = actor.accessMode === "admin" ? COMPANY_PAGES : SELF_PAGES
  const visiblePages = actor.ready
    ? catalog.filter((item) => canSeeDashboardPage(item.url, actor.permissionLabels, actor.accessMode))
    : []

  return (
    <PageShell>
      <PageShellHeader
        icon={QuestionCircle20Regular}
        title="How to get around"
        description="Search, shortcuts, and the pages you can open with your current access."
      />
      <PageShellBody>
    <motion.div className="flex flex-col gap-8" variants={motionPreset.container} initial="hidden" animate="show">

      <div className="grid gap-8 lg:grid-cols-2">
        <div className="space-y-3">
          <h2 className="text-sm font-semibold">Keyboard</h2>
          <ul className="divide-y divide-border/80">
            {SHORTCUTS.map((item) => (
              <li key={item.keys} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span className="text-muted-foreground">{item.label}</span>
                <kbd className="rounded-md border border-border bg-muted/50 px-2 py-0.5 text-xs font-medium">
                  {item.keys}
                </kbd>
              </li>
            ))}
          </ul>
        </div>
        <div className="space-y-3">
          <h2 className="text-sm font-semibold">Sign-in</h2>
          <p className="text-sm text-muted-foreground">
            Use your work email and password, or choose <strong>Sign in with SSO</strong> and enter your company code after linking your identity. Complete any authenticator challenge.
          </p>
          <Link className="text-sm text-primary underline" href="/dashboard/settings?section=security&tab=devices">Manage sign-in and devices</Link>
        </div>
      </div>

      <div className="space-y-3">
        <h2 className="text-sm font-semibold">Pages you can open</h2>
        {visiblePages.length === 0 ? (
          <p className="text-sm text-muted-foreground">No other pages are available for your access.</p>
        ) : (
          <ul className="divide-y divide-border/80">
            {visiblePages.map((item) => (
              <li key={item.url} className="py-2.5">
                <Link href={item.url} className="group flex flex-col gap-0.5">
                  <span className="text-sm font-medium text-primary group-hover:underline">{item.title}</span>
                  <span className="text-xs text-muted-foreground">{item.hint}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </motion.div>
      </PageShellBody>
    </PageShell>
  )
}
