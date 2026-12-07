"use client"

import * as React from "react"

import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
  type DrawerSurfaceSize,
} from "@/components/animate-ui/components/base/dialog"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { IconBadge } from "@/components/ui/icon-badge"
import { cn } from "@/lib/utils"

/**
 * The one right-side drawer used across Employees and Self-Service.
 *
 * It is built from the exact primitives behind the Profile Change modal
 * (Dialog → DialogPopup → Fluent OverlayDrawer, positioned at the end edge),
 * so width, overlay, animation, border, shadow and close button all come from
 * one place (`globals.css` → `.fui-OverlayDrawer[data-app-drawer]`).
 *
 * Layout: fixed header · scrolling body · fixed footer. Full height; full
 * width on phones (≤640px).
 *
 * Sizes (desktop width):
 *   sm   30rem — quick actions, single-field forms, confirmations with input
 *   md   38rem — standard add / edit forms, record details, approvals
 *   lg   68rem — multi-section forms, wide tables, side-by-side previews
 *   full 100vw — document workspaces / editors
 */
export type AppDrawerSize = "sm" | "md" | "lg" | "full"

const SIZE_MAP: Record<AppDrawerSize, DrawerSurfaceSize> = {
  sm: "compact",
  md: "medium",
  lg: "wide",
  full: "full",
}

export type AppDrawerProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: React.ReactNode
  description?: React.ReactNode
  /** Optional icon shown before the title. */
  icon?: React.ReactNode
  /** Extra content on the header's right side (e.g. a status badge). */
  headerAside?: React.ReactNode
  size?: AppDrawerSize
  footer?: React.ReactNode
  children: React.ReactNode
  /** While true the drawer cannot be dismissed (prevents losing an in-flight submit). */
  busy?: boolean
  /** When true, closing asks the user to confirm discarding unsaved changes. */
  dirty?: boolean
  discardMessage?: string
  bodyClassName?: string
  className?: string
}

export function AppDrawer({
  open,
  onOpenChange,
  title,
  description,
  icon,
  headerAside,
  size = "md",
  footer,
  children,
  busy = false,
  dirty = false,
  discardMessage = "You have unsaved changes. Close and discard them?",
  bodyClassName,
  className,
}: AppDrawerProps) {
  const confirming = React.useRef(false)

  const handleOpenChange = React.useCallback(
    (next: boolean) => {
      if (next) {
        onOpenChange(true)
        return
      }
      if (busy || confirming.current) return
      if (!dirty) {
        onOpenChange(false)
        return
      }
      confirming.current = true
      void fluentConfirm(discardMessage, {
        title: "Discard changes?",
        confirmLabel: "Discard",
        cancelLabel: "Keep editing",
      }).then((ok) => {
        confirming.current = false
        if (ok) onOpenChange(false)
      })
    },
    [busy, dirty, discardMessage, onOpenChange],
  )

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogPopup
        size={SIZE_MAP[size]}
        className={cn("app-drawer flex flex-col overflow-hidden", className)}
        bodyClassName="!h-full !max-h-none !overflow-hidden !gap-0 !p-0"
      >
        <DialogHeader className="!mb-0 shrink-0 border-b border-border !px-4 !py-4 !pr-14 sm:!px-6 sm:!pr-14">
          <div className="flex min-w-0 flex-wrap items-start gap-x-3 gap-y-2">
            {icon ? (
              <IconBadge size="sm" tone="muted" className="mt-0.5">
                {icon}
              </IconBadge>
            ) : null}
            <div className="min-w-0 flex-[1_1_12rem] wrap-anywhere">
              <DialogTitle>{title}</DialogTitle>
              {description ? <DialogDescription className="mt-1">{description}</DialogDescription> : null}
            </div>
            {headerAside ? <div className="min-w-0 max-w-full">{headerAside}</div> : null}
          </div>
        </DialogHeader>
        <div
          data-slot="app-drawer-body"
          className={cn(
            "@container/drawer min-h-0 min-w-0 w-full flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 py-5 wrap-anywhere [scrollbar-gutter:stable] sm:px-6",
            bodyClassName,
          )}
        >
          {children}
        </div>
        {footer ? (
          <DialogFooter
            data-slot="app-drawer-footer"
            className="!mt-0 shrink-0 flex-row flex-wrap items-center justify-end gap-2 border-t border-border bg-background px-4 py-3 sm:px-6"
          >
            {footer}
          </DialogFooter>
        ) : null}
      </DialogPopup>
    </Dialog>
  )
}
