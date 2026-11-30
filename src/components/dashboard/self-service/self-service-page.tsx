"use client"

import * as React from "react"
import Link from "next/link"
import { ArrowLeft16Regular } from "@fluentui/react-icons"

import { PageShell, PageShellBody, PageShellTabs, type PageShellTab } from "@/components/dashboard/page-shell"
import { ProfileFact, ProfileFactRow } from "@/components/dashboard/employee-profile/employee-profile-hero"

export type SelfServiceFact = {
  icon: React.ReactNode
  label: string
  value: string
  hint?: string | null
}

/**
 * Page frame for every /dashboard/me page, built from the same parts as
 * /dashboard/me/profile: the full-width PageShell card, the profile header
 * (icon, title, status badges, actions), the facts strip, underline tabs and
 * the padded body. Change the look here and every self-service page follows.
 */
export function SelfServicePage<T extends string = string>({
  icon: Icon,
  title,
  description,
  badges,
  actions,
  facts,
  back,
  tabs,
  activeTab,
  onTabChange,
  idPrefix = "self-service",
  flush = false,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>
  title: React.ReactNode
  description?: React.ReactNode
  /** Status badges shown next to the title. */
  badges?: React.ReactNode
  /** Header buttons (right side on desktop, below the title on phones). */
  actions?: React.ReactNode
  facts?: SelfServiceFact[]
  /** Back link shown above the title (detail pages). */
  back?: { href: string; label: string }
  tabs?: ReadonlyArray<PageShellTab<T>>
  activeTab?: T
  onTabChange?: (tab: T) => void
  idPrefix?: string
  /** No body padding (edge-to-edge content). */
  flush?: boolean
  children: React.ReactNode
}) {
  return (
    <PageShell>
      <div className={tabs ? undefined : "border-b border-border"}>
        {back ? (
          <div className="flex items-center border-b border-border px-4 py-2.5 sm:px-6">
            <Link
              href={back.href}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            >
              <ArrowLeft16Regular />
              {back.label}
            </Link>
          </div>
        ) : null}
        <div className="flex flex-col gap-4 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex min-w-0 items-center gap-4">
            <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Icon className="size-6" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-semibold break-words text-foreground">{title}</h1>
                {badges}
              </div>
              {description ? <p className="mt-0.5 text-sm text-muted-foreground">{description}</p> : null}
            </div>
          </div>
          {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
        {facts?.length ? (
          <ProfileFactRow columns={facts.length >= 4 ? 4 : facts.length === 3 ? 3 : 2}>
            {facts.map((fact) => (
              <ProfileFact key={fact.label} icon={fact.icon} label={fact.label} value={fact.value} hint={fact.hint} />
            ))}
          </ProfileFactRow>
        ) : null}
      </div>
      {tabs && activeTab && onTabChange ? (
        <div className="border-t border-border">
          <PageShellTabs tabs={tabs} active={activeTab} onChange={onTabChange} ariaLabel="Page sections" idPrefix={idPrefix} />
        </div>
      ) : null}
      <PageShellBody flush={flush} idPrefix={tabs ? idPrefix : undefined} tabId={tabs ? activeTab : undefined}>
        {children}
      </PageShellBody>
    </PageShell>
  )
}

/** Vertical stack with the profile's section spacing. */
export function SelfServiceStack({ children }: { children: React.ReactNode }) {
  return <div className="flex min-w-0 flex-col gap-8">{children}</div>
}
