"use client"

import * as React from "react"
import {
  ARRIVAL_STATUS,
  DEPARTURE_STATUS,
  PRIMARY_STATUS,
  PUNCH_STATUS,
  dimensionDef,
  primaryStatusLabel,
  readAttendanceDimensions,
} from "@/lib/attendance-status"
import { ArrowDownload16Regular } from "@fluentui/react-icons"

import { PageShellHeader } from "@/components/dashboard/page-shell"
import type { PageShellToolbarAction } from "@/components/dashboard/page-shell-toolbar"
import type { PageStat } from "@/components/ui/page-header"
import { cn } from "@/lib/utils"

/**
 * Shared building blocks for the attendance list pages (daily attendance,
 * punch problems, recalculation jobs, mobile punches, device sync logs,
 * exemptions). The data table, toolbar,
 * filters, pagination and phone card layout come from ResizableTable; these
 * pieces add the page head, clickable status counters, status badges and the
 * shift timeline so every attendance page looks the same.
 */

export type AttendanceTone = "neutral" | "ok" | "late" | "warn" | "bad" | "info"

const TONE: Record<AttendanceTone, { dot: string; text: string; badge: string; bar: string }> = {
  neutral: {
    dot: "bg-muted-foreground",
    text: "text-foreground",
    badge: "bg-muted text-muted-foreground",
    bar: "bg-muted-foreground",
  },
  ok: {
    dot: "bg-emerald-600 dark:bg-emerald-400",
    text: "text-emerald-700 dark:text-emerald-400",
    badge: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400",
    bar: "bg-emerald-600 dark:bg-emerald-400",
  },
  late: {
    dot: "bg-violet-600 dark:bg-violet-400",
    text: "text-violet-700 dark:text-violet-400",
    badge: "bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300",
    bar: "bg-violet-600 dark:bg-violet-400",
  },
  warn: {
    dot: "bg-amber-600 dark:bg-amber-400",
    text: "text-amber-700 dark:text-amber-400",
    badge: "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
    bar: "bg-amber-600 dark:bg-amber-400",
  },
  bad: {
    dot: "bg-rose-600 dark:bg-rose-400",
    text: "text-rose-700 dark:text-rose-400",
    badge: "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
    bar: "bg-rose-600 dark:bg-rose-400",
  },
  info: {
    dot: "bg-sky-600 dark:bg-sky-400",
    text: "text-sky-700 dark:text-sky-400",
    badge: "bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300",
    bar: "bg-sky-600 dark:bg-sky-400",
  },
}

/** Maps any attendance / job / review status string to a tone. */
export function attendanceStatusTone(status: unknown): AttendanceTone {
  const key = String(status ?? "").trim().toUpperCase().replace(/[\s-]+/g, "_")
  if (!key) return "neutral"
  if (/^(PRESENT|ON_TIME|APPROVED|RESOLVED|COMPLETED|SUCCESS|SUCCEEDED|DONE|SYNCED|ACTIVE|MATCHED)$/.test(key)) return "ok"
  if (/LATE/.test(key)) return "late"
  if (/(EARLY|HALF_DAY|PARTIAL|PENDING|OPEN|QUEUED|RUNNING|PROCESSING|MISSING|REVIEW|INCOMPLETE|WARNING)/.test(key)) return "warn"
  if (/(ABSENT|REJECTED|FAILED|ERROR|IGNORED|CANCELLED|CANCELED|EXPIRED|INVALID|DUPLICATE)/.test(key)) return "bad"
  if (/(LEAVE|HOLIDAY|OFF|WEEKEND|EXEMPT|WFH|WORK_FROM_HOME|TRIP|FIELD)/.test(key)) return "info"
  return "neutral"
}

export function prettifyStatus(status: unknown) {
  const raw = String(status ?? "").trim()
  if (!raw) return "—"
  return raw
    .replace(/[_-]+/g, " ")
    .toLowerCase()
    .replace(/^\w/, (letter) => letter.toUpperCase())
}

export function AttendanceStatusBadge({
  status,
  label,
  tone,
  className,
}: {
  status: unknown
  label?: React.ReactNode
  tone?: AttendanceTone
  className?: string
}) {
  const resolved = TONE[tone ?? attendanceStatusTone(status)]
  if (status == null || String(status).trim() === "" || String(status).trim() === "—") {
    return <span className="text-muted-foreground">—</span>
  }
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold",
        resolved.badge,
        className,
      )}
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {label ?? prettifyStatus(status)}
    </span>
  )
}

/**
 * One grouped cell for the four independent status dimensions: primary
 * badge, then arrival / departure / completeness as small toned labels.
 * Falls back to the legacy status badge for rows not yet classified.
 */
export function AttendanceStatusStack({
  row,
  fallbackStatus,
  compact = false,
}: {
  row: Record<string, unknown> | null | undefined
  fallbackStatus?: unknown
  compact?: boolean
}) {
  const dims = readAttendanceDimensions(row)
  if (!dims) return <AttendanceStatusBadge status={fallbackStatus} />
  const primary = PRIMARY_STATUS[dims.primary ?? ""]
  const arrival = dimensionDef(ARRIVAL_STATUS, dims.arrival)
  const departure = dimensionDef(DEPARTURE_STATUS, dims.departure)
  const punch = dimensionDef(PUNCH_STATUS, dims.punch)
  const item = (label: string, def: { label: string; tone: AttendanceTone }) => (
    <span className="whitespace-nowrap">
      <span className="text-muted-foreground">{label} </span>
      <span className={cn("font-medium", TONE[def.tone].text)}>{def.label}</span>
    </span>
  )
  return (
    <div className="flex min-w-0 flex-col items-start gap-1">
      <AttendanceStatusBadge
        status={dims.primary}
        label={primaryStatusLabel(dims)}
        tone={primary?.tone ?? "neutral"}
      />
      <div className={cn("flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] leading-tight", compact && "hidden sm:flex")}>
        {item("In:", arrival)}
        {item("Out:", departure)}
        {dims.punch && dims.punch !== "COMPLETE" && dims.punch !== "NOT_REQUIRED" ? item("Record:", punch) : null}
      </div>
    </div>
  )
}

/**
 * Page title, description, inline counts and the page's main action, in the
 * dense `PageShellHeader`. Sits at the top of a `PageShell spacing="tight-top"`
 * (see "Full-height list pages" in `docs/ui-standard.md`).
 */
export function AttendancePageHead({
  title,
  description,
  icon,
  stats,
  actions,
  withTabs,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  icon?: React.ComponentProps<typeof PageShellHeader>["icon"]
  stats?: PageStat[]
  actions?: React.ReactNode
  withTabs?: boolean
}) {
  return (
    <PageShellHeader
      title={title}
      description={description}
      icon={icon}
      stats={stats}
      withTabs={withTabs}
      actions={actions}
      dense
    />
  )
}

export type AttendanceCounter = {
  /** Value passed to onChange; use "" for the "All" counter. */
  key: string
  label: string
  count: number
  tone?: AttendanceTone
}

/**
 * One row of clickable counts between the header and the toolbar; the pressed
 * one narrows the list to that status. Scrolls sideways when it does not fit.
 */
export function AttendanceStatusCounters({
  items,
  value,
  onChange,
  ariaLabel = "Filter by status",
  children,
}: {
  items: (AttendanceCounter & { title?: string })[]
  value: string
  onChange: (key: string) => void
  ariaLabel?: string
  /** Extra content under the chips, such as a distribution bar. */
  children?: React.ReactNode
}) {
  return (
    <div className="min-w-0 border-b border-border px-4 py-2 sm:px-6">
      <div
        role="group"
        aria-label={ariaLabel}
        className="flex gap-1.5 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((item) => {
          const pressed = value === item.key
          const tone = TONE[item.tone ?? "neutral"]
          return (
            <button
              key={item.key || "all"}
              type="button"
              aria-pressed={pressed}
              title={item.title}
              onClick={() => onChange(pressed && item.key ? "" : item.key)}
              className={cn(
                "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium whitespace-nowrap transition-colors",
                "focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary",
                pressed
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-muted-foreground hover:text-foreground",
              )}
            >
              {item.tone && item.tone !== "neutral" ? (
                <span aria-hidden="true" className={cn("size-1.5 rounded-full", pressed ? "bg-current" : tone.dot)} />
              ) : null}
              {item.label}
              <span className={cn("font-semibold tabular-nums", pressed ? "text-primary-foreground" : "text-foreground")}>{item.count.toLocaleString()}</span>
            </button>
          )
        })}
      </div>
      {children}
    </div>
  )
}

/** Daily summaries use primary statuses for the distribution; exception dimensions remain filters only. */
export function AttendanceDailySummaryRibbon({
  items,
  value,
  onChange,
  loading = false,
  available = true,
  hasPrimaryDimensions = false,
  note,
  allLabel = "All employees",
}: {
  items: AttendanceCounter[]
  value: string
  onChange: (key: string) => void
  loading?: boolean
  available?: boolean
  hasPrimaryDimensions?: boolean
  note?: React.ReactNode
  /** Label of the "all" tab; a multi-day range counts employee-days, not employees. */
  allLabel?: string
}) {
  const total = items.find((item) => item.key === "")?.count ?? 0
  const primaryItems = items.filter((item) => item.key.startsWith("primary:"))
  const legacyExclusive = new Set(["PRESENT", "ABSENT", "ON_LEAVE", "LEAVE", "PENDING", "NOT_YET_CHECKED_IN", "HALF_DAY", "OFFICIAL_DUTY", "OFF_DAY", "HOLIDAY", "NO_SHIFT_SCHEDULE", "UNDETERMINED", "NOT_APPLICABLE"])
  const distributionItems = (hasPrimaryDimensions
    ? primaryItems
    : items.filter((item) => legacyExclusive.has(item.key)))
    .filter((item) => item.count > 0)
  const distributionTotal = distributionItems.reduce((sum, item) => sum + item.count, 0)
  const distributionAvailable = available && total > 0 && distributionTotal === total

  if (!available) {
    return (
      <div role="status" className="flex min-h-11 items-center border-b border-border px-4 text-xs text-muted-foreground sm:px-6">
        {loading ? "Loading attendance statistics…" : "Attendance statistics are unavailable."}
      </div>
    )
  }

  const percent = (count: number) => `${((count / total) * 100).toFixed(1)}%`

  return (
    <AttendanceStatusCounters
      ariaLabel="Attendance overview"
      value={value}
      onChange={onChange}
      items={items.map((item) => ({
        ...item,
        label: item.key ? item.label : allLabel,
        title: item.key && total > 0 ? `${item.label}: ${percent(item.count)} of ${total.toLocaleString()}` : undefined,
      }))}
    >
      {distributionAvailable ? (
        <div
          role="img"
          aria-label={distributionItems.map((item) => `${item.label} ${percent(item.count)}`).join(", ")}
          className="mt-2 flex h-1 w-full overflow-hidden rounded-full bg-muted"
        >
          {distributionItems.map((item) => (
            <span
              key={item.key}
              title={`${item.label} ${percent(item.count)}`}
              className={TONE[item.tone ?? "neutral"].bar}
              style={{ width: `${(item.count / total) * 100}%` }}
            />
          ))}
        </div>
      ) : null}
      {note ? <p className="mt-1.5 text-[11px] text-muted-foreground">{note}</p> : null}
    </AttendanceStatusCounters>
  )
}

/** Builds counters from rows: an "All" box plus one box per status present. */
export function buildStatusCounters<T>(
  rows: T[],
  readStatus: (row: T) => unknown,
  options: { order?: string[]; labels?: Record<string, string>; allLabel?: string } = {},
): AttendanceCounter[] {
  const counts = new Map<string, number>()
  rows.forEach((row) => {
    const key = normalizeStatusKey(readStatus(row))
    if (!key) return
    counts.set(key, (counts.get(key) ?? 0) + 1)
  })
  const order = options.order ?? []
  const keys = [
    ...order.filter((key) => counts.has(key) || order.length <= 6),
    ...[...counts.keys()].filter((key) => !order.includes(key)).sort(),
  ]
  return [
    { key: "", label: options.allLabel ?? "All", count: rows.length },
    ...keys.map((key) => ({
      key,
      label: options.labels?.[key] ?? prettifyStatus(key),
      count: counts.get(key) ?? 0,
      tone: attendanceStatusTone(key),
    })),
  ]
}

export function normalizeStatusKey(status: unknown) {
  return String(status ?? "").trim().toUpperCase().replace(/[\s-]+/g, "_")
}

const TIMELINE_START = 6 * 60
const TIMELINE_END = 20 * 60

function parseClock(value: unknown): number | null {
  if (value == null) return null
  const text = String(value).trim()
  if (!text || text === "—") return null
  const iso = /^\d{4}-\d{2}-\d{2}T/.test(text) ? new Date(text) : null
  if (iso && !Number.isNaN(iso.getTime())) return iso.getHours() * 60 + iso.getMinutes()
  const match = text.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?/)
  if (!match) return null
  let hours = Number(match[1])
  const minutes = Number(match[2])
  const meridiem = match[3]?.toUpperCase()
  if (meridiem === "PM" && hours < 12) hours += 12
  if (meridiem === "AM" && hours === 12) hours = 0
  return hours * 60 + minutes
}

const pct = (minutes: number) =>
  `${(((Math.min(Math.max(minutes, TIMELINE_START), TIMELINE_END) - TIMELINE_START) / (TIMELINE_END - TIMELINE_START)) * 100).toFixed(2)}%`

/**
 * A 06:00–20:00 bar showing the scheduled shift (dashed box) and the time
 * actually worked. An open span (checked in, no check out) is hatched when
 * the row is for today.
 */
export function AttendanceShiftTimeline({
  checkIn,
  checkOut,
  shiftStart,
  shiftEnd,
  status,
  isToday = false,
  showScale = false,
  className,
}: {
  checkIn: unknown
  checkOut: unknown
  shiftStart?: unknown
  shiftEnd?: unknown
  status?: unknown
  isToday?: boolean
  showScale?: boolean
  className?: string
}) {
  const [now, setNow] = React.useState<number | null>(null)
  React.useEffect(() => {
    if (!isToday) return
    const tick = () => {
      const date = new Date()
      setNow(date.getHours() * 60 + date.getMinutes())
    }
    tick()
    const id = window.setInterval(tick, 60_000)
    return () => window.clearInterval(id)
  }, [isToday])

  const inMin = parseClock(checkIn)
  const outMin = parseClock(checkOut)
  const startMin = parseClock(shiftStart) ?? 8 * 60
  const endMin = parseClock(shiftEnd) ?? 17 * 60
  const open = inMin != null && outMin == null
  const spanEnd = outMin ?? (open && isToday && now != null ? now : null)
  const tone = TONE[attendanceStatusTone(status)]
  const fmt = (minutes: number) =>
    `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`
  const label =
    inMin == null
      ? `${prettifyStatus(status)}, no punches`
      : `In ${fmt(inMin)}, ${outMin != null ? `out ${fmt(outMin)}` : isToday ? "still in" : "no check out"}`

  return (
    <div className={cn("w-[110px] lg:w-[140px] xl:w-[170px]", className)}>
      <div className="relative h-[22px]" role="img" aria-label={label} title={label}>
        <div className="absolute inset-x-0 top-2 bottom-2 rounded bg-muted/70" />
        <div
          className="absolute top-2 bottom-2 border-x border-dashed border-muted-foreground/60 bg-muted"
          style={{ left: pct(startMin), right: `calc(100% - ${pct(endMin)})` }}
        />
        {inMin != null && spanEnd != null ? (
          <div
            className={cn("absolute top-1.5 bottom-1.5 rounded-[5px]", tone.bar, open && "opacity-70")}
            style={{ left: pct(inMin), width: `calc(${pct(spanEnd)} - ${pct(inMin)})` }}
          />
        ) : inMin != null ? (
          <div className={cn("absolute top-1.5 bottom-1.5 w-1 rounded-full", tone.bar)} style={{ left: pct(inMin) }} />
        ) : null}
        {isToday && now != null ? (
          <div className="absolute top-0.5 bottom-0.5 w-0.5 rounded bg-foreground/60" style={{ left: pct(now) }} />
        ) : null}
      </div>
      {showScale ? (
        <div className="flex justify-between text-[10.5px] font-semibold text-muted-foreground">
          <span>06:00</span>
          <span>12:00</span>
          <span>20:00</span>
        </div>
      ) : null}
    </div>
  )
}

/** Strip shown above the table while rows are selected. */
export function AttendanceBulkBar({
  count,
  onClear,
  children,
}: {
  count: number
  onClear: () => void
  children?: React.ReactNode
}) {
  if (count <= 0) return null
  return (
    <div className="flex items-center gap-2 rounded-xl bg-primary py-2 pr-2 pl-3.5 text-sm font-bold text-primary-foreground">
      <span>{count} selected</span>
      <span className="flex-1" />
      {children}
      <button
        type="button"
        aria-label="Clear selection"
        onClick={onClear}
        className="inline-flex h-8 items-center rounded-lg bg-white/15 px-2.5 text-xs font-semibold"
      >
        Clear
      </button>
    </div>
  )
}

export type AttendanceExportColumn<T> = { label: string; value: (row: T) => unknown }

/** Downloads the given rows as a CSV file (opens in Excel). */
export function downloadAttendanceCsv<T>(filename: string, columns: AttendanceExportColumn<T>[], rows: T[]) {
  const cell = (value: unknown) => {
    const text =
      value == null
        ? ""
        : typeof value === "object"
          ? JSON.stringify(value)
          : String(value)
    const safe = typeof value !== "number" && /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(text)
      ? `'${text}`
      : text
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
  }
  const lines = [
    columns.map((column) => cell(column.label)).join(","),
    ...rows.map((row) => columns.map((column) => cell(column.value(row))).join(",")),
  ]
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename.endsWith(".csv") ? filename : `${filename}.csv`
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Toolbar action that downloads the listed rows. */
export function attendanceExportAction(onExport: () => void, count: number, disabled = false): PageShellToolbarAction {
  return {
    id: "export",
    label: "Export",
    icon: <ArrowDownload16Regular />,
    title: `Export ${count} row${count === 1 ? "" : "s"} to CSV`,
    onClick: onExport,
    disabled: disabled || count === 0,
    showFrom: "wide",
  }
}

/** Edge-to-edge table that fills the page under a `PageShellToolbar`. */
export const ATTENDANCE_TABLE_PROPS = {
  compact: true,
  modern: true,
  fluent: true,
  fillHeight: true,
  pinFirstColumn: true,
  showToolbar: false,
  showExport: false,
  frameClassName: "rounded-none border-0 shadow-none",
  className: "[&>div:last-child]:mb-2 [&>div:last-child:not(:has(table))]:px-4 sm:[&>div:last-child:not(:has(table))]:px-6",
} as const

/** Load error above the table. */
export function AttendanceListError({ children }: { children: React.ReactNode }) {
  if (!children) return null
  return (
    <div role="alert" className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700 sm:px-6 dark:border-rose-900/60 dark:bg-rose-950/25 dark:text-rose-300">
      {children}
    </div>
  )
}

/**
 * Vertical rhythm inside an attendance page body (`PageShellBody`): sections
 * are separated by `gap-6`, the standard spacing. `PageShell` supplies the
 * outer padding.
 */
export const ATTENDANCE_PAGE_STACK = "flex min-w-0 flex-col gap-6"

const AVATAR_TONES = [
  "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  "bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300",
  "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  "bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300",
  "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
  "bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300",
]

function avatarTone(seed: string) {
  let hash = 0
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) | 0
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length]
}

/** Initials avatar + name + a muted second line (employee number, department). */
export function AttendanceEmployeeCell({
  name,
  meta,
  className,
}: {
  name: string
  meta?: React.ReactNode
  className?: string
}) {
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "?"
  return (
    <div className={cn("flex min-w-0 items-center gap-2.5", className)}>
      <span
        aria-hidden="true"
        className={cn("grid size-8 shrink-0 place-items-center rounded-full text-xs font-extrabold", avatarTone(name))}
      >
        {initials}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[13.5px] font-bold text-foreground">{name}</span>
        {meta ? <span className="block truncate text-xs font-normal text-muted-foreground">{meta}</span> : null}
      </span>
    </div>
  )
}

/** 515 → "8h 35m". */
export function formatWorkedMinutes(minutes: number | null | undefined) {
  if (minutes == null || !Number.isFinite(minutes)) return "—"
  const safe = Math.max(0, Math.round(minutes))
  return `${Math.floor(safe / 60)}h ${String(safe % 60).padStart(2, "0")}m`
}
