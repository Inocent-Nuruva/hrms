"use client"

import * as React from "react"
import { CheckIcon, LockIcon, XIcon } from "lucide-react"

import {
  ProfileRecordCollection,
  ProfileSectionHeader,
  RecordTag,
  useProfileRecordView,
  type ProfileRecordDisplay,
} from "@/components/dashboard/employee-profile/profile-record-views"
import { cn } from "@/lib/utils"

// Shared building blocks of the self-service design: /dashboard/me/profile
// and every other /dashboard/me page use these, so cards, tags, stats,
// filters, timelines and loading/error states look the same everywhere.

export type RecordTone = "neutral" | "primary" | "success" | "warning" | "danger"

/** Status text → tag tone, the same mapping on every self-service page. */
export function recordStatusTone(status: string): RecordTone {
  const key = status.toLowerCase().replace(/[_-]+/g, " ")
  if (/(reject|denied|absent|terminat|expired|failed|error|overdue)/.test(key)) return "danger"
  if (/(cancel|withdraw|supersed|draft|inactive|archiv)/.test(key)) return "neutral"
  if (/(pend|submit|review|await|progress|open|return|correction|late|waiting|issued|verification|todo|required|half)/.test(key)) return "warning"
  if (/(approv|applied|complete|signed|active|verified|present|done|accepted|ready)/.test(key)) return "success"
  return "primary"
}

export function formatStatusLabel(status: string) {
  const text = status.replace(/[_-]+/g, " ").trim().toLowerCase()
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "—"
}

/** Status badge used for every request, record and document status. */
export function RecordStatusTag({ status, label, tone }: { status: string; label?: string; tone?: RecordTone }) {
  if (!status && !label) return null
  return <RecordTag tone={tone ?? recordStatusTone(status)}>{label ?? formatStatusLabel(status)}</RecordTag>
}

export type ProfileStat = {
  label: string
  value: React.ReactNode
  hint?: React.ReactNode
  tone?: RecordTone
}

const STAT_VALUE_TONE: Record<RecordTone, string> = {
  neutral: "text-foreground",
  primary: "text-primary",
  success: "text-emerald-700 dark:text-emerald-300",
  warning: "text-amber-700 dark:text-amber-300",
  danger: "text-rose-700 dark:text-rose-300",
}

const STAT_GRID: Record<2 | 3 | 4 | 6, string> = {
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-3",
  4: "sm:grid-cols-2 xl:grid-cols-4",
  6: "sm:grid-cols-3 xl:grid-cols-6",
}

/** Summary / statistic cards in the record-card style. */
export function ProfileStatGrid({ items, columns = 4 }: { items: ProfileStat[]; columns?: 2 | 3 | 4 | 6 }) {
  return (
    <dl className={cn("grid grid-cols-2 gap-3", STAT_GRID[columns])}>
      {items.map((item) => (
        <div key={item.label} className="min-w-0 rounded-lg border border-border bg-background p-4">
          <dt className="truncate text-[11px] font-medium text-muted-foreground">{item.label}</dt>
          <dd className={cn("mt-1 truncate text-2xl font-semibold tabular-nums", STAT_VALUE_TONE[item.tone ?? "neutral"])}>
            {item.value}
          </dd>
          {item.hint ? <dd className="mt-0.5 truncate text-xs text-muted-foreground">{item.hint}</dd> : null}
        </div>
      ))}
    </dl>
  )
}

/** Pill filter (status, type) shown above a record collection. */
export function RecordFilterChips<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: ReadonlyArray<{ value: T; label: string; count?: number }>
  value: T
  onChange: (value: T) => void
  ariaLabel: string
}) {
  return (
    <div role="group" aria-label={ariaLabel} className="flex flex-wrap gap-1.5">
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value || "all"}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
              active
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-background text-muted-foreground hover:text-foreground",
            )}
          >
            {option.label}
            {typeof option.count === "number" ? (
              <span className={cn("tabular-nums", active ? "text-primary-foreground/80" : "opacity-80")}>{option.count}</span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}

/** Bordered information card with the standard section header. */
export function ProfileInfoCard({
  title,
  description,
  actions,
  children,
}: {
  title: string
  description?: React.ReactNode
  actions?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className="min-w-0 rounded-lg border border-border bg-background p-4">
      <ProfileSectionHeader title={title} description={description} actions={actions} />
      {children}
    </section>
  )
}

export function ProfileReadOnlyNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-3 flex items-start gap-2 rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
      <LockIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  )
}

const NOTICE_TONE = {
  warning: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300",
  danger: "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300",
  info: "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-300",
}

/** Amber / red / blue workflow message line. */
export function ProfileNotice({ tone = "warning", children }: { tone?: keyof typeof NOTICE_TONE; children: React.ReactNode }) {
  return (
    <div role={tone === "danger" ? "alert" : undefined} className={cn("rounded-md border px-3 py-2 text-xs", NOTICE_TONE[tone])}>
      {children}
    </div>
  )
}

/** Loading placeholder: skeleton rows in the record-card shape. */
export function ProfileLoadingState({ label = "Loading…", rows = 3 }: { label?: string; rows?: number }) {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-3">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex animate-pulse items-start gap-3 rounded-lg border border-border bg-background p-4">
          <span className="size-9 shrink-0 rounded-full bg-muted" />
          <span className="flex min-w-0 flex-1 flex-col gap-2">
            <span className="h-3.5 w-1/3 rounded bg-muted" />
            <span className="h-3 w-2/3 rounded bg-muted/70" />
          </span>
        </div>
      ))}
    </div>
  )
}

export function ProfileErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 sm:flex-row sm:items-center sm:justify-between dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300"
    >
      <span>{message}</span>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex h-8 shrink-0 items-center self-start rounded-md border border-rose-300 bg-background px-3 text-xs font-medium text-rose-700 hover:bg-rose-100 sm:self-auto dark:border-rose-800 dark:text-rose-300"
        >
          Try again
        </button>
      ) : null}
    </div>
  )
}

/** Records with the shared Card/List switch, header and empty line. */
export function ProfileReadOnlyCollection({
  title,
  records,
  emptyMessage,
  hideHeader = false,
  description,
  actions,
  toolbar,
  pageSize,
}: {
  title: string
  records: ProfileRecordDisplay[]
  emptyMessage: string
  hideHeader?: boolean
  description?: React.ReactNode
  actions?: React.ReactNode
  /** Filters shown between the header and the records. */
  toolbar?: React.ReactNode
  pageSize?: number
}) {
  const [view, setView] = useProfileRecordView()
  return (
    <section className="min-w-0">
      {hideHeader ? null : (
        <ProfileSectionHeader
          title={title}
          count={records.length}
          description={description}
          view={view}
          onViewChange={setView}
          actions={actions}
        />
      )}
      {toolbar ? <div className="mb-3">{toolbar}</div> : null}
      {records.length ? (
        <ProfileRecordCollection title={title} view={view} records={records} pageSize={pageSize} />
      ) : (
        <p className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-6 text-center text-sm text-muted-foreground">
          {emptyMessage}
        </p>
      )}
    </section>
  )
}

export type TimelineStep = {
  key: string
  title: React.ReactNode
  description?: React.ReactNode
  /** Small right-aligned text, e.g. a date. */
  meta?: React.ReactNode
  state: "done" | "current" | "upcoming" | "stopped"
  badge?: React.ReactNode
}

/** Vertical approval / progress timeline shared by every workflow page. */
export function StepTimeline({ steps, ariaLabel }: { steps: TimelineStep[]; ariaLabel: string }) {
  return (
    <ol aria-label={ariaLabel} className="flex flex-col">
      {steps.map((step, index) => (
        <li key={step.key} aria-current={step.state === "current" ? "step" : undefined} className="relative pb-6 pl-10 last:pb-0">
          {index < steps.length - 1 ? (
            <span
              aria-hidden="true"
              className={cn("absolute top-7 bottom-0 left-[13px] w-px", step.state === "done" ? "bg-primary/50" : "bg-border")}
            />
          ) : null}
          <span
            aria-hidden="true"
            className={cn(
              "absolute top-0 left-0 flex size-7 items-center justify-center rounded-full border text-[11px] font-semibold",
              step.state === "done" && "border-primary bg-primary text-primary-foreground",
              step.state === "current" && "border-primary bg-background text-primary ring-4 ring-primary/10",
              step.state === "upcoming" && "border-border bg-background text-muted-foreground",
              step.state === "stopped" && "border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300",
            )}
          >
            {step.state === "done" ? <CheckIcon className="size-3.5" /> : step.state === "stopped" ? <XIcon className="size-3.5" /> : index + 1}
          </span>
          <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-1 pt-0.5">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                {step.title}
                {step.badge}
              </p>
              {step.description ? <div className="mt-0.5 text-xs break-words text-muted-foreground">{step.description}</div> : null}
            </div>
            {step.meta ? <span className="shrink-0 text-[11px] text-muted-foreground">{step.meta}</span> : null}
          </div>
        </li>
      ))}
    </ol>
  )
}
