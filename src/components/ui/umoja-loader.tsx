"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import styles from "./umoja-loader.module.css"

export type UmojaLoaderVariant = "startup" | "content" | "action"

type UmojaLoaderProps = {
  variant?: UmojaLoaderVariant
  label?: string
  className?: string
  /** Keeps short requests from flashing a content loader. */
  delayMs?: number
  /** Action buttons often already have a visible label beside the loader. */
  showLabel?: boolean
  compact?: boolean
  "aria-hidden"?: boolean
}

export function UmojaMark({ monochrome = false }: { monochrome?: boolean }) {
  const id = React.useId().replaceAll(":", "")
  return <svg viewBox="0 0 100 100" fill="none" aria-hidden="true" focusable="false" className={styles.mark}>
    <defs>
      <linearGradient id={`${id}-body`} x1="15" y1="28" x2="80" y2="74" gradientUnits="userSpaceOnUse">
        <stop stopColor="#28216f" /><stop offset=".48" stopColor="#5543ad" /><stop offset="1" stopColor="#bd91f5" />
      </linearGradient>
      <linearGradient id={`${id}-fold`} x1="26" y1="31" x2="58" y2="78" gradientUnits="userSpaceOnUse">
        <stop stopColor="#4a3b99" /><stop offset="1" stopColor="#291d73" />
      </linearGradient>
      <linearGradient id={`${id}-light`} x1="78" y1="20" x2="53" y2="77" gradientUnits="userSpaceOnUse">
        <stop stopColor="#d6afff" /><stop offset="1" stopColor="#8669d5" />
      </linearGradient>
    </defs>
    {monochrome ? (
      <path d="M22 16c-6 0-9 4-8 10l5 30c3 18 15 29 31 29 17 0 29-12 32-30l4-30c1-6-2-9-8-9-5 0-8 3-9 9l-4 29c-2 10-7 16-15 16-7 0-13-6-15-16l-4-29c-1-6-4-9-9-9Z" fill="currentColor" />
    ) : (
      <>
        <path d="M22 16c-6 0-9 4-8 10l5 30c3 18 15 29 31 29 17 0 29-12 32-30l4-30c1-6-2-9-8-9-5 0-8 3-9 9l-4 29c-2 10-7 16-15 16-7 0-13-6-15-16l-4-29c-1-6-4-9-9-9Z" fill={`url(#${id}-body)`} />
        <path d="M15 26c1-6 4-10 9-10 6 0 9 4 10 10l4 28c2 11 7 16 15 16-8 7-17 10-25 7-5-5-8-12-9-21l-4-30Z" fill={`url(#${id}-fold)`} opacity=".78" />
        <path d="M69 54 73 26c1-7 5-10 13-10l-4 39C79 73 67 85 50 85c-5 0-10-1-14-3 17 1 29-8 33-28Z" fill={`url(#${id}-light)`} opacity=".94" />
      </>
    )}
  </svg>
}

function ProgressRing({ action = false }: { action?: boolean }) {
  return <svg className={cn(styles.ring, action && styles.actionRing)} viewBox="0 0 100 100" fill="none" aria-hidden="true" focusable="false">
    <circle cx="50" cy="50" r="45" className={styles.ringTrack} />
    <circle cx="50" cy="50" r="45" className={styles.ringArc} />
  </svg>
}

export function UmojaLoader({ variant = "content", label, className, delayMs, showLabel = true, compact = false, "aria-hidden": ariaHidden = false }: UmojaLoaderProps) {
  const resolvedLabel = label ?? (variant === "startup" ? "Preparing your workspace" : variant === "action" ? "Working…" : "Loading your information")
  const delay = delayMs ?? (variant === "startup" || variant === "action" ? 0 : 160)
  const [visible, setVisible] = React.useState(delay === 0)

  React.useEffect(() => {
    if (delay === 0) { setVisible(true); return }
    setVisible(false)
    const timer = window.setTimeout(() => setVisible(true), delay)
    return () => window.clearTimeout(timer)
  }, [delay])

  if (!visible) return null

  if (variant === "action") return <span className={cn(styles.action, className)} role={ariaHidden ? undefined : "status"} aria-live={ariaHidden ? undefined : "polite"} aria-label={ariaHidden || showLabel ? undefined : resolvedLabel} aria-hidden={ariaHidden || undefined}>
    <span className={styles.actionMark}><ProgressRing action /><UmojaMark monochrome /></span>
    {showLabel ? <span>{resolvedLabel}</span> : null}
  </span>

  return <div className={cn(variant === "startup" ? styles.startup : styles.content, compact && styles.compact, className)} role={ariaHidden ? undefined : "status"} aria-live={ariaHidden ? undefined : "polite"} aria-busy={ariaHidden ? undefined : true} aria-hidden={ariaHidden || undefined}>
    <span className={styles.logoFrame}>
      {variant === "content" ? <ProgressRing /> : <span className={styles.startupOrbit} aria-hidden="true" />}
      <UmojaMark />
    </span>
    {variant === "startup" ? <strong className={styles.brand}>Umoja HRMS</strong> : null}
    <span className={styles.message}>{resolvedLabel}</span>
    {variant === "startup" && !compact ? <svg className={styles.waves} viewBox="0 0 1200 140" preserveAspectRatio="none" aria-hidden="true"><path d="M0 53C182 20 263 124 465 93c162-26 229-71 419-56 120 10 211 69 316 38v65H0Z" fill="#f5edff"/><path d="M0 90c157-34 269 37 433 38 237 2 309-73 507-61 98 6 180 36 260 14v59H0Z" fill="#eadbff" fillOpacity=".85"/></svg> : null}
  </div>
}

type UmojaSpinnerProps = React.HTMLAttributes<HTMLSpanElement> & {
  size?: "extra-tiny" | "tiny" | "small" | "medium" | "large" | "huge"
  label?: string
  labelPosition?: "above" | "below" | "before" | "after"
  appearance?: "primary" | "inverted"
}

/** Drop-in visual adapter for existing Fluent Spinner loading sites. */
export function UmojaSpinner({ size = "medium", label, className, labelPosition: _labelPosition, appearance: _appearance, ...props }: UmojaSpinnerProps) {
  void _labelPosition
  void _appearance
  const inline = size === "extra-tiny" || size === "tiny" || !label
  return <span {...props} className={cn(inline ? styles.spinnerInline : styles.spinnerContent, className)}>
    <UmojaLoader variant={inline ? "action" : "content"} label={label} showLabel={Boolean(label)} compact delayMs={inline ? 0 : 160} aria-hidden={props["aria-hidden"] === true || props["aria-hidden"] === "true"} />
  </span>
}

/** Small animated mark for existing icon slots that have their own visible label. */
export function UmojaActivityIcon({ className }: { className?: string; "aria-hidden"?: boolean | "true" | "false" }) {
  return <span className={cn(styles.activityIcon, className?.replace(/\banimate-spin\b/g, ""))} aria-hidden="true">
    <ProgressRing action />
    <UmojaMark monochrome />
  </span>
}
