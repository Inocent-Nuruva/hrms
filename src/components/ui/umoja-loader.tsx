"use client"

import * as React from "react"
import { AppBrandName } from "@/components/app-brand-name"
import { UmojaMark } from "@/components/umoja-mark"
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
    <span className={styles.actionMark}><ProgressRing action /><UmojaMark tone="monochrome" /></span>
    {showLabel ? <span>{resolvedLabel}</span> : null}
  </span>

  return <div className={cn(variant === "startup" ? styles.startup : styles.content, compact && styles.compact, className)} role={ariaHidden ? undefined : "status"} aria-live={ariaHidden ? undefined : "polite"} aria-busy={ariaHidden ? undefined : true} aria-hidden={ariaHidden || undefined}>
    <span className={styles.logoFrame}>
      {variant === "content" ? <ProgressRing /> : <span className={styles.startupOrbit} aria-hidden="true" />}
      <UmojaMark loading />
    </span>
    {variant === "startup" ? <strong className={styles.brand}><AppBrandName /></strong> : null}
    <span className={styles.message}>{resolvedLabel}</span>
    {variant === "startup" && !compact ? <svg className={styles.waves} viewBox="0 0 1200 140" preserveAspectRatio="none" aria-hidden="true"><path d="M0 53C182 20 263 124 465 93c162-26 229-71 419-56 120 10 211 69 316 38v65H0Z" className={styles.waveBack}/><path d="M0 90c157-34 269 37 433 38 237 2 309-73 507-61 98 6 180 36 260 14v59H0Z" className={styles.waveFront}/></svg> : null}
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
    <UmojaMark tone="monochrome" />
  </span>
}
