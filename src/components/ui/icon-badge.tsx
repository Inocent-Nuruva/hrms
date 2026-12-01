import * as React from "react"

import { cn } from "@/lib/utils"

/**
 * The one circular icon container used across the app (page headers, section
 * headers, stat cards, drawer headers, list rows, empty states).
 *
 * Always fully round, square box, icon centred. Size and tone come from the
 * maps below — change them here and every icon tile in the app follows.
 *
 *   size    box     icon
 *   xs      24px    12px   inline list markers, timeline dots
 *   sm      32px    16px   drawer headers, list rows, compact cards
 *   md      40px    20px   stat / summary cards, section headers
 *   lg      48px    24px   page headers, hero cards
 *   xl      56px    28px   feature / landing tiles
 *   empty   64px    32px   empty, error and access-denied states
 *
 * Decorative by default (aria-hidden). Pass `label` when the icon carries
 * meaning that is not repeated in nearby text.
 */
export type IconBadgeSize = "xs" | "sm" | "md" | "lg" | "xl" | "empty"

export type IconBadgeTone =
  | "primary"
  | "muted"
  | "neutral"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "violet"
  | "none"

export const ICON_BADGE_SIZE: Record<IconBadgeSize, string> = {
  xs: "size-6 [&_svg]:size-3",
  sm: "size-8 [&_svg]:size-4",
  md: "size-10 [&_svg]:size-5",
  lg: "size-12 [&_svg]:size-6",
  xl: "size-14 [&_svg]:size-7",
  empty: "size-16 [&_svg]:size-8",
}

export const ICON_BADGE_TONE: Record<IconBadgeTone, string> = {
  primary: "bg-primary/10 text-primary",
  muted: "bg-muted text-primary",
  neutral: "bg-muted text-muted-foreground",
  success: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300",
  warning: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300",
  danger: "bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300",
  info: "bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300",
  violet: "bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300",
  none: "",
}

/** Class string for places that cannot render the component (e.g. a `className` map). */
export function iconBadgeClassName(size: IconBadgeSize = "md", tone: IconBadgeTone = "primary") {
  return cn(
    "inline-flex shrink-0 items-center justify-center rounded-full [&_svg]:shrink-0",
    ICON_BADGE_SIZE[size],
    ICON_BADGE_TONE[tone],
  )
}

export function IconBadge({
  icon: Icon,
  children,
  size = "md",
  tone = "primary",
  label,
  className,
}: {
  /** Icon component (lucide / Fluent). Alternatively pass the element as children. */
  icon?: React.ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" }>
  children?: React.ReactNode
  size?: IconBadgeSize
  tone?: IconBadgeTone
  /** Accessible name; omit for decorative icons. */
  label?: string
  /** Extra classes — use for a custom tone (bg/text) or margin, never for shape or size. */
  className?: string
}) {
  return (
    <span
      data-slot="icon-badge"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn(iconBadgeClassName(size, tone), className)}
    >
      {Icon ? <Icon aria-hidden="true" /> : children}
    </span>
  )
}
